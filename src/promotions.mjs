import {catalog} from "./catalog.mjs";

const collections = new Map(catalog.map(product => [product.id, product.collection]));

export function calculateDiscounts(lines, discounts, targets, coupon, subtotal) {
  const remaining = lines.map(line => line.unitPrice * line.quantity);
  const applied = [];
  let freeShipping = false;
  let couponApplied = false;
  const eligible = discounts.filter(discount =>
    subtotal >= discount.minimum_minor && (!discount.code || discount.code === coupon)
  );
  eligible.sort((a,b) => Number(Boolean(b.code)) - Number(Boolean(a.code)) || a.id.localeCompare(b.id));

  for (const discount of eligible) {
    if (applied.length && (!discount.stackable || applied.some(item => !item.stackable))) continue;
    const scope = targets.filter(target => target.discount_id === discount.id);
    const indexes = lines.flatMap((line, index) => !scope.length || scope.some(target =>
      target.target === (target.kind === "product" ? line.id : collections.get(line.id))
    ) ? [index] : []);
    const eligibleAmount = indexes.reduce((sum, index) => sum + remaining[index], 0);
    if (!eligibleAmount) continue;
    let amount = 0;
    if (discount.kind === "free_shipping") {
      if (freeShipping) continue;
      freeShipping = true;
    } else {
      amount = discount.kind === "percent"
        ? Math.floor(eligibleAmount * discount.amount / 10000)
        : Math.min(eligibleAmount, discount.amount);
      if (!amount) continue;
      let allocated = 0;
      let processed = 0;
      for (const index of indexes) {
        processed += remaining[index];
        const share = Math.floor(processed * amount / eligibleAmount) - allocated;
        remaining[index] -= share;
        allocated += share;
      }
    }
    applied.push({id:discount.id,kind:discount.kind,amount,stackable:Boolean(discount.stackable)});
    if (discount.code) couponApplied = true;
  }
  return {
    discountTotal:subtotal - remaining.reduce((sum, amount) => sum + amount, 0),
    freeShipping,
    couponApplied,
    applied:applied.map(({id,kind,amount}) => ({id,kind,amount}))
  };
}

export async function activeCampaign(db, now = Date.now()) {
  if (!db) return null;
  return db.prepare("SELECT title, announcement, ends_at FROM campaigns WHERE enabled = 1 AND starts_at <= ? AND ends_at > ? ORDER BY starts_at DESC, id LIMIT 1")
    .bind(now,now).first();
}

export async function storefrontOffers(products,db,now = Date.now()) {
  if (!db) return products;
  const [discounts,targets] = await db.batch([
    db.prepare("SELECT d.* FROM discounts d JOIN campaigns c ON c.id = d.campaign_id WHERE c.enabled = 1 AND c.starts_at <= ? AND c.ends_at > ? AND d.code IS NULL").bind(now,now),
    db.prepare("SELECT discount_id,kind,target FROM discount_targets")
  ]);
  return products.map(product => {
    if (!product.available) return product;
    const result = calculateDiscounts([{id:product.id,quantity:1,unitPrice:product.price}],discounts.results,targets.results,"",product.price);
    return result.discountTotal ? {...product,salePrice:product.price - result.discountTotal} : product;
  });
}
