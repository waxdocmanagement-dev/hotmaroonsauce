import {catalog} from "./catalog.mjs";
import {calculateDiscounts} from "./promotions.mjs";

const ids = new Set(catalog.map(product => product.id));
const reply = (body, status = 200) => Response.json(body, {
  status,
  headers: {"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"}
});

export async function quote(request, db, internal = false) {
  if (request.method !== "POST") return new Response(null, {status:405, headers:{Allow:"POST"}});
  if (!request.headers.get("Content-Type")?.toLowerCase().startsWith("application/json")) {
    return reply({error:"Expected a JSON request."}, 415);
  }
  const reader = request.body?.getReader();
  const bytes = new Uint8Array(4096);
  let used = 0;
  let input;
  try {
    while (reader) {
      const {done, value} = await reader.read();
      if (done) break;
      if (used + value.length > bytes.length) {
        await reader.cancel();
        return reply({error:"Request is too large."}, 413);
      }
      bytes.set(value, used);
      used += value.length;
    }
    input = JSON.parse(new TextDecoder().decode(bytes.subarray(0, used)));
  } catch {
    return reply({error:"Invalid JSON."}, 400);
  }
  const items = input?.items;
  const coupon = typeof input?.coupon === "string" ? input.coupon.trim().toUpperCase() : "";
  if (coupon && !/^[A-Z0-9_-]{1,32}$/.test(coupon)) return reply({error:"Invalid coupon format."},400);
  if (!Array.isArray(items) || items.length < 1 || items.length > ids.size) {
    return reply({error:"Select at least one product."}, 400);
  }
  const requested = new Set();
  for (const item of items) {
    if (!ids.has(item?.id) || requested.has(item.id) || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 99) {
      return reply({error:"Cart items must have valid product IDs and quantities."}, 400);
    }
    requested.add(item.id);
  }
  if (!db) return reply({error:"Live inventory is currently unavailable."}, 503);

  const now = Date.now();
  const [variants, components, discounts, targets] = await db.batch([
    db.prepare("SELECT id, price_minor, available_quantity FROM sellable_variants WHERE active = 1"),
    db.prepare("SELECT bundle_id, component_id, quantity FROM bundle_components"),
    db.prepare("SELECT d.* FROM discounts d JOIN campaigns c ON c.id = d.campaign_id WHERE c.enabled = 1 AND c.starts_at <= ? AND c.ends_at > ? AND (d.code IS NULL OR d.code = ?)").bind(now,now,coupon),
    db.prepare("SELECT discount_id, kind, target FROM discount_targets")
  ]);
  const inventory = new Map(variants.results.map(variant => [variant.id, variant]));
  const requirements = new Map();
  const lines = [];
  for (const item of items) {
    const variant = inventory.get(item.id);
    const product = catalog.find(product => product.id === item.id);
    const bundle = components.results.filter(component => component.bundle_id === item.id);
    if (!variant || (product.collection === "bundles" && !bundle.length)) {
      return reply({error:"A product in your bag is unavailable.", id:item.id}, 409);
    }
    const parts = bundle.length ? bundle : [{component_id:item.id,quantity:1}];
    for (const part of parts) {
      requirements.set(part.component_id, (requirements.get(part.component_id) || 0) + item.quantity * part.quantity);
    }
    lines.push({id:item.id,quantity:item.quantity,unitPrice:variant.price_minor});
  }
  for (const [id, quantity] of requirements) {
    if ((inventory.get(id)?.available_quantity ?? 0) < quantity) {
      return reply({error:"There is insufficient stock for the items in your bag.", id}, 409);
    }
  }
  const subtotal = lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0);
  const promotion = calculateDiscounts(lines,discounts.results,targets.results,coupon,subtotal);
  if (coupon && !promotion.couponApplied) return reply({error:"This coupon is unavailable for your bag."},422);
  const result = {currency:"USD",subtotal,lines,...promotion,merchandiseTotal:subtotal - promotion.discountTotal};
  return internal ? {...result,requirements:Object.fromEntries(requirements)} : reply(result);
}
