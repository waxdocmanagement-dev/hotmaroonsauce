import {catalog,collections} from "./catalog.mjs";
import {refundOrder} from "./checkout.mjs";

const response = (body,status = 200) => Response.json(body,{
  status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}
});

async function authorized(request,secret) {
  const received = request.headers.get("Authorization");
  if (!secret || secret.length < 32 || !received || received.length > 300) return false;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw",encoder.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
  const expected = await crypto.subtle.sign("HMAC",key,encoder.encode("Bearer " + secret));
  return crypto.subtle.verify("HMAC",key,expected,encoder.encode(received));
}

const slug = /^[a-z0-9][a-z0-9-]{0,63}$/;
const integer = (value,min,max) => Number.isInteger(value) && value >= min && value <= max;
const productIds = new Set(catalog.map(item=>item.id));
const testBundles = {
  "all-six":catalog.filter(p=>p.collection !== "bundles").map(p=>p.id),
  "all-three-hot":catalog.filter(p=>p.collection !== "bundles" && p.heat === "Hot").map(p=>p.id),
  "all-three-mild":catalog.filter(p=>p.collection !== "bundles" && p.heat === "Mild").map(p=>p.id)
};

export async function admin(request,env,area) {
  if (!await authorized(request,env.ADMIN_TOKEN)) return response({error:"Unauthorized."},401);
  const db = env.DB;
  if (!db) return response({error:"Database unavailable."},503);
  if (request.method === "GET") {
    const queries = {
      inventory:"SELECT * FROM sellable_variants ORDER BY id",
      products:"SELECT * FROM product_content ORDER BY variant_id",
      campaigns:"SELECT * FROM campaigns ORDER BY starts_at DESC LIMIT 100",
      discounts:"SELECT * FROM discounts ORDER BY campaign_id,id LIMIT 100",
      orders:"SELECT id,status,created_at,merchandise_minor,shipping_minor,payment_total_minor FROM orders ORDER BY created_at DESC LIMIT 100",
      shipments:"SELECT * FROM shipments ORDER BY updated_at DESC LIMIT 100",
      refunds:"SELECT * FROM refunds ORDER BY updated_at DESC LIMIT 100",
      content:"SELECT * FROM content_entries ORDER BY id",
      analytics:"SELECT COUNT(*) AS order_count, SUM(CASE WHEN status='paid' THEN 1 ELSE 0 END) AS paid_count, COALESCE(SUM(payment_total_minor),0) AS sandbox_revenue_minor FROM orders",
      customers:"SELECT id,email,created_at FROM customers ORDER BY created_at DESC LIMIT 100",
      audit:"SELECT * FROM admin_audit_logs ORDER BY id DESC LIMIT 100"
    };
    if (!Object.hasOwn(queries,area)) return response({error:"Not found."},404);
    return response((await db.prepare(queries[area]).all()).results);
  }
  if (request.method !== "POST") return response({error:"Method not allowed."},405);
  if (request.headers.get("Origin") !== new URL(request.url).origin) return response({error:"Invalid origin."},403);
  const reader = request.body?.getReader();
  if (!reader) return response({error:"Missing request body."},400);
  let input;
  try {
    const decoder = new TextDecoder();
    let body = "";
    let size = 0;
    for (;;) {
      const {done,value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 49152) {
        await reader.cancel();
        return response({error:"Request too large."},413);
      }
      body += decoder.decode(value,{stream:true});
    }
    input = JSON.parse(body + decoder.decode());
  } catch { return response({error:"Invalid JSON."},400); }
  if (!slug.test(input?.id || "")) return response({error:"Invalid ID."},400);
  const id = input.id;
  if (area === "refunds") {
    if (input.confirm !== true) return response({error:"Confirm the full sandbox refund."},400);
    const {status,...result} = await refundOrder(env,id);
    return response(result,status);
  }
  let statements;
  if (area === "inventory") {
    if (!productIds.has(id) || typeof input.sku !== "string" || !/^[A-Za-z0-9_.-]{1,64}$/.test(input.sku) ||
        !integer(input.price,0,1000000) || !integer(input.stockDelta,-1000000,1000000) ||
        typeof input.active !== "boolean") return response({error:"Invalid inventory fields."},400);
    statements = [
      db.prepare("INSERT INTO sellable_variants VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET sku=excluded.sku, price_minor=excluded.price_minor, available_quantity=sellable_variants.available_quantity+?, active=excluded.active")
        .bind(id,input.sku,input.price,Math.max(0,input.stockDelta),Number(input.active),input.stockDelta),
      ...(Object.hasOwn(testBundles,id) ? testBundles[id].map(component =>
        db.prepare("INSERT INTO bundle_components VALUES (?,?,1) ON CONFLICT DO NOTHING").bind(id,component)) : [])
    ];
  } else if (area === "products") {
    const keys = ["description","flavor","ingredients","nutrition","allergens","size","pairings","seoDescription"];
    if (!productIds.has(id) || keys.some(key=>input[key] !== undefined &&
        (typeof input[key] !== "string" || input[key].length > (key === "seoDescription" ? 160 : 1500)))) {
      return response({error:"Invalid product details."},400);
    }
    const details = Object.fromEntries(keys.filter(key=>input[key]?.trim()).map(key=>[key,input[key].trim()]));
    statements = [db.prepare("INSERT INTO product_content VALUES (?,?,?) ON CONFLICT(variant_id) DO UPDATE SET details=excluded.details,updated_at=excluded.updated_at")
      .bind(id,JSON.stringify(details),Date.now())];
  } else if (area === "campaigns") {
    const start = Date.parse(input.startsAt);
    const end = Date.parse(input.endsAt);
    if (typeof input.title !== "string" || !input.title.trim() || input.title.length > 100 ||
        typeof input.announcement !== "string" || input.announcement.length > 180 ||
        !Number.isFinite(start) || !Number.isFinite(end) || start >= end || typeof input.enabled !== "boolean") {
      return response({error:"Invalid campaign fields."},400);
    }
    statements = [db.prepare("INSERT INTO campaigns VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title, announcement=excluded.announcement, starts_at=excluded.starts_at, ends_at=excluded.ends_at, enabled=excluded.enabled")
      .bind(id,input.title.trim(),input.announcement.trim(),start,end,Number(input.enabled))];
  } else if (area === "discounts") {
    const kind = input.kind;
    const validAmount = kind === "percent" ? integer(input.amount,1,10000) :
      kind === "fixed" ? integer(input.amount,1,100000000) : kind === "free_shipping" && input.amount === 0;
    const code = input.code === null || input.code === "" ? null : typeof input.code === "string" ? input.code.toUpperCase() : false;
    const targets = input.targets;
    if (!slug.test(input.campaignId || "") || !validAmount || !integer(input.minimum,0,100000000) ||
        (code !== null && !/^[A-Z0-9_-]{1,32}$/.test(code || "")) || typeof input.stackable !== "boolean" ||
        !Array.isArray(targets) || targets.length > 20 || targets.some(target =>
          !(target?.kind === "product" ? productIds.has(target.target) :
            target?.kind === "collection" && (Object.hasOwn(collections,target.target) || target.target === "bundles")))) {
      return response({error:"Invalid discount fields."},400);
    }
    statements = [
      db.prepare("INSERT INTO discounts VALUES (?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET campaign_id=excluded.campaign_id, code=excluded.code, kind=excluded.kind, amount=excluded.amount, minimum_minor=excluded.minimum_minor, stackable=excluded.stackable")
        .bind(id,input.campaignId,code,kind,input.amount,input.minimum,Number(input.stackable)),
      db.prepare("DELETE FROM discount_targets WHERE discount_id = ?").bind(id),
      ...targets.map(target => db.prepare("INSERT INTO discount_targets VALUES (?,?,?) ON CONFLICT DO NOTHING").bind(id,target.kind,target.target))
    ];
  } else if (area === "content") {
    if (!["shipping-returns","privacy","terms","food-pairings","home-banner","announcement"].includes(id) ||
        typeof input.title !== "string" || !input.title.trim() || input.title.length > 120 ||
        typeof input.body !== "string" || input.body.length > 12000) {
      return response({error:"Invalid content fields."},400);
    }
    statements = [db.prepare("INSERT INTO content_entries VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title,body=excluded.body,updated_at=excluded.updated_at")
      .bind(id,input.title.trim(),input.body.trim(),Date.now())];
  } else if (area === "shipments") {
    if (!/^[a-f0-9-]{36}$/.test(id) || !["processing","shipped","delivered"].includes(input.status) ||
        typeof input.carrier !== "string" || input.carrier.length > 80 ||
        typeof input.trackingNumber !== "string" || !/^[A-Za-z0-9-]{0,80}$/.test(input.trackingNumber) ||
        (input.status !== "processing" && (!input.carrier.trim() || !input.trackingNumber))) {
      return response({error:"Invalid shipment fields."},400);
    }
    if (!await db.prepare("SELECT order_id FROM shipments WHERE order_id=?").bind(id).first()) {
      return response({error:"Shipment not found."},404);
    }
    statements = [db.prepare("UPDATE shipments SET status=?,carrier=?,tracking_number=?,updated_at=? WHERE order_id=?")
      .bind(input.status,input.carrier.trim() || null,input.trackingNumber || null,Date.now(),id)];
  } else {
    return response({error:"Not found."},404);
  }
  try {
    await db.batch([...statements,db.prepare("INSERT INTO admin_audit_logs (action,target,occurred_at) VALUES (?,?,?)").bind(area,id,Date.now())]);
    return response({saved:true});
  } catch {
    return response({error:"The update conflicts with an existing record or inventory constraint."},409);
  }
}
