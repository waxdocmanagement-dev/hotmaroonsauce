import {quote} from "./quote.mjs";

const referencePattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const reply = (body,status = 200) => Response.json(body,{status,headers:{"Cache-Control":"no-store"}});

export function demoEnabled(url,env) {
  return env.LOCAL_DEMO === "true" && Boolean(env.DB) && ["127.0.0.1","localhost","[::1]"].includes(url.hostname);
}

export async function demoCheckout(request,db) {
  if (request.method !== "POST") return reply({error:"Method not allowed."},405);
  if (request.headers.get("Origin") !== new URL(request.url).origin) return reply({error:"Invalid origin."},403);
  const id = request.headers.get("Idempotency-Key");
  if (!referencePattern.test(id || "")) return reply({error:"Invalid checkout reference."},400);
  const destination = "/checkout/success?order=" + id;
  if (await db.prepare("SELECT id FROM demo_orders WHERE id=?").bind(id).first()) return reply({url:destination});
  const cart = await quote(request,db,true);
  if (cart instanceof Response) return cart;
  await db.prepare("INSERT INTO demo_orders VALUES (?,?,?) ON CONFLICT DO NOTHING").bind(id,Date.now(),cart.merchandiseTotal).run();
  return reply({url:destination});
}

export async function demoStatus(db,id) {
  if (!referencePattern.test(id)) return null;
  const row = await db.prepare("SELECT total_minor FROM demo_orders WHERE id=?").bind(id).first();
  return row ? reply({status:"demo complete",total:row.total_minor}) : null;
}
