import {catalog} from "./catalog.mjs";

const tokenPattern = /^[a-f0-9]{64}$/;
const cookieName = "__Host-hms_session";
const response = (body,status = 200,headers = {}) => Response.json(body,{status,headers:{"Cache-Control":"no-store",...headers}});
const hex = bytes => Array.from(bytes,byte=>byte.toString(16).padStart(2,"0")).join("");
const digest = async token => hex(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token))));
const token = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const cookie = (value,age) => cookieName + "=" + value + "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=" + age;

function sessionToken(request) {
  return (request.headers.get("Cookie") || "").split("; ").find(value=>value.startsWith(cookieName + "="))?.slice(cookieName.length + 1);
}

export async function customer(request,db) {
  const value = sessionToken(request);
  if (!db || !tokenPattern.test(value || "")) return null;
  return db.prepare("SELECT c.id,c.email FROM customers c JOIN customer_sessions s ON s.customer_id=c.id WHERE s.digest=? AND s.expires_at>?")
    .bind(await digest(value),Date.now()).first();
}

async function readInput(request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let size = 0;
  let body = "";
  for (;;) {
    const {value,done} = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 4096) {
      await reader.cancel();
      return null;
    }
    body += decoder.decode(value,{stream:true});
  }
  try { return JSON.parse(body + decoder.decode()); }
  catch { return null; }
}

export async function account(request,env,action) {
  const db = env.DB;
  if (!db) return response({error:"Customer accounts are unavailable."},503);
  const origin = new URL(request.url).origin;
  if (request.method === "GET" && action === "cart") {
    const user = await customer(request,db);
    if (!user) return response({error:"Sign in to view your saved bag."},401);
    const row = await db.prepare("SELECT items,revision FROM customer_carts WHERE customer_id=?").bind(user.id).first();
    return response({owner:user.id,items:row ? JSON.parse(row.items) : [],revision:row?.revision ?? 0});
  }
  if (request.method === "GET" && action === "profile") {
    const user = await customer(request,db);
    if (!user) return response({error:"Sign in to view your account."},401);
    const [orders,addresses,wishlist] = await db.batch([
      db.prepare("SELECT id,status,created_at,payment_total_minor FROM orders WHERE customer_id=? ORDER BY created_at DESC LIMIT 100").bind(user.id),
      db.prepare("SELECT id,details FROM saved_addresses WHERE customer_id=? LIMIT 20").bind(user.id),
      db.prepare("SELECT product_id FROM wishlist_items WHERE customer_id=?").bind(user.id)
    ]);
    return response({email:user.email,orders:orders.results,addresses:addresses.results.map(row=>({id:row.id,...JSON.parse(row.details)})),
      wishlist:wishlist.results.map(row=>row.product_id)});
  }
  if (request.method !== "POST") return response({error:"Method not allowed."},405);
  if (request.headers.get("Origin") !== origin) return response({error:"Invalid origin."},403);
  const input = await readInput(request);
  if (!input) return response({error:"Invalid request."},400);
  if (action === "start") {
    if (!env.RESEND_API_KEY || !env.ACCOUNT_FROM_EMAIL || !env.ACCOUNT_LIMITER) return response({error:"Email sign-in is unavailable."},503);
    const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return response({error:"Enter a valid email address."},400);
    const [addressLimit,ipLimit] = await Promise.all([
      env.ACCOUNT_LIMITER.limit({key:"email:" + await digest(email)}),
      env.ACCOUNT_LIMITER.limit({key:"ip:" + (request.headers.get("CF-Connecting-IP") || "preview")})
    ]);
    if (!addressLimit.success || !ipLimit.success) return response({error:"Too many requests. Try again shortly."},429);
    const value = token();
    await db.batch([
      db.prepare("DELETE FROM login_tokens WHERE expires_at<=?").bind(Date.now()),
      db.prepare("INSERT INTO login_tokens VALUES (?,?,?)").bind(await digest(value),email,Date.now()+15*60*1000)
    ]);
    const sent = await fetch("https://api.resend.com/emails",{
      method:"POST",headers:{Authorization:"Bearer " + env.RESEND_API_KEY,"Content-Type":"application/json"},
      body:JSON.stringify({from:env.ACCOUNT_FROM_EMAIL,to:[email],subject:"Sign in to Hot Maroon Sauce",
        text:"Use this link within 15 minutes to sign in: " + origin + "/verify-email#" + value}),
      signal:AbortSignal.timeout(10000)
    });
    return sent.ok ? response({message:"Check your email for the sign-in link."}) : response({error:"Email could not be sent."},502);
  }
  if (action === "verify") {
    if (!tokenPattern.test(input.token || "")) return response({error:"This sign-in link is invalid."},400);
    const login = await db.prepare("DELETE FROM login_tokens WHERE digest=? AND expires_at>? RETURNING email")
      .bind(await digest(input.token),Date.now()).first();
    if (!login) return response({error:"This sign-in link has expired or already been used."},400);
    await db.prepare("INSERT INTO customers VALUES (?,?,?) ON CONFLICT(email) DO NOTHING").bind(crypto.randomUUID(),login.email,Date.now()).run();
    const user = await db.prepare("SELECT id FROM customers WHERE email=?").bind(login.email).first();
    const value = token();
    const age = 7 * 24 * 60 * 60;
    await db.batch([
      db.prepare("DELETE FROM customer_sessions WHERE expires_at<=?").bind(Date.now()),
      db.prepare("INSERT INTO customer_sessions VALUES (?,?,?)").bind(await digest(value),user.id,Date.now()+age*1000)
    ]);
    return response({signedIn:true},200,{"Set-Cookie":cookie(value,age)});
  }
  const user = await customer(request,db);
  if (!user) return response({error:"Sign in to update your account."},401);
  if (action === "logout") {
    await db.prepare("DELETE FROM customer_sessions WHERE digest=?").bind(await digest(sessionToken(request))).run();
    return response({signedOut:true},200,{"Set-Cookie":cookie("",0)});
  }
  if (action === "wishlist") {
    if (!catalog.some(product=>product.id===input.id) || typeof input.saved !== "boolean") return response({error:"Invalid product."},400);
    const sql = input.saved ? "INSERT INTO wishlist_items VALUES (?,?) ON CONFLICT DO NOTHING" :
      "DELETE FROM wishlist_items WHERE customer_id=? AND product_id=?";
    await db.prepare(sql).bind(user.id,input.id).run();
    return response({saved:input.saved});
  }
  if (action === "cart") {
    if (user.id !== input.owner) return response({error:"The active account has changed. Refresh your bag."},403);
    const requested = new Set();
    if (!Number.isSafeInteger(input.revision) || input.revision < 0 || !Array.isArray(input.items) || input.items.length > catalog.length ||
        input.items.some(item => {
          if (!catalog.some(product=>product.id===item?.id) || !Number.isInteger(item.quantity) ||
              item.quantity < 1 || item.quantity > 99 || requested.has(item.id)) return true;
          requested.add(item.id);
          return false;
        })) return response({error:"Invalid bag contents."},400);
    const contents = JSON.stringify(input.items.map(({id,quantity})=>({id,quantity})));
    const query = input.revision === 0
      ? db.prepare("INSERT INTO customer_carts (customer_id,items) VALUES (?,?) ON CONFLICT DO NOTHING RETURNING revision").bind(user.id,contents)
      : db.prepare("UPDATE customer_carts SET items=?, revision=revision+1 WHERE customer_id=? AND revision=? RETURNING revision")
        .bind(contents,user.id,input.revision);
    const updated = await query.first();
    if (!updated) {
      const current = await db.prepare("SELECT items,revision FROM customer_carts WHERE customer_id=?").bind(user.id).first();
      return response({error:"Saved bag changed on another device.",items:current ? JSON.parse(current.items) : [],revision:current?.revision ?? 0},409);
    }
    return response({revision:updated.revision});
  }
  if (action === "address") {
    if (typeof input.remove === "string") {
      await db.prepare("DELETE FROM saved_addresses WHERE id=? AND customer_id=?").bind(input.remove,user.id).run();
      return response({removed:true});
    }
    const keys = ["name","street","city","region","postalCode","country"];
    if (keys.some(key=>typeof input[key] !== "string" || !input[key].trim() || input[key].length > 120)) return response({error:"Complete every address field."},400);
    const address = Object.fromEntries(keys.map(key=>[key,input[key].trim()]));
    const result = await db.prepare("INSERT INTO saved_addresses SELECT ?,?,? WHERE (SELECT COUNT(*) FROM saved_addresses WHERE customer_id=?)<20 RETURNING id")
      .bind(crypto.randomUUID(),user.id,JSON.stringify(address),user.id).first();
    return result ? response({saved:true}) : response({error:"Address limit reached."},409);
  }
  return response({error:"Not found."},404);
}
