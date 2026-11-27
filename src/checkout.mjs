import {catalog} from "./catalog.mjs";
import {quote} from "./quote.mjs";
import {customer} from "./account.mjs";

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const sessionId = /^cs_test_[A-Za-z0-9]+$/;
const encoder = new TextEncoder();
const response = (body, status = 200) => Response.json(body, {
  status, headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}
});
const findOrder = (db,id) => db.prepare("SELECT * FROM orders WHERE id = ?").bind(id).first();

export function checkoutEnabled(env) {
  return Boolean(env.DB && env.STRIPE_TEST_SECRET?.startsWith("sk_test_") && env.STRIPE_WEBHOOK_SECRET?.startsWith("whsec_"));
}

function checkoutForm(orderId, origin, cart, shipping, now) {
  const data = new URLSearchParams({
    mode:"payment",
    expires_at:String(Math.floor(now / 1000) + 45 * 60),
    "payment_method_types[0]":"card",
    "billing_address_collection":"required",
    "shipping_address_collection[allowed_countries][0]":"US",
    "shipping_options[0][shipping_rate_data][type]":"fixed_amount",
    "shipping_options[0][shipping_rate_data][display_name]":"Standard shipping (test)",
    "shipping_options[0][shipping_rate_data][fixed_amount][currency]":"usd",
    "shipping_options[0][shipping_rate_data][fixed_amount][amount]":String(shipping),
    "metadata[order_id]":orderId,
    success_url:origin + "/checkout/success?order=" + orderId,
    cancel_url:origin + "/checkout"
  });
  for (const [index,line] of cart.lines.entries()) {
    const product = catalog.find(product => product.id === line.id);
    const base = "line_items[" + index + "]";
    data.set(base + "[price_data][currency]","usd");
    data.set(base + "[price_data][product_data][name]",product.name + " · " + product.heat);
    data.set(base + "[price_data][unit_amount]",String(line.unitPrice));
    data.set(base + "[quantity]",String(line.quantity));
  }
  return data;
}

async function provider(env, path, options = {}) {
  const result = await fetch("https://api.stripe.com/v1/" + path,{
    ...options, headers:{Authorization:"Bearer " + env.STRIPE_TEST_SECRET,...options.headers},
    signal:AbortSignal.timeout(12000)
  });
  return {ok:result.ok,data:await result.json()};
}

export async function refundOrder(env,id) {
  if (!checkoutEnabled(env)) return {status:503,error:"Stripe test refunds are unavailable."};
  const order = await findOrder(env.DB,id);
  if (order?.status !== "paid" || !/^pi_[A-Za-z0-9]+$/.test(order.provider_payment_intent || "")) {
    return {status:409,error:"This order has no refundable test payment."};
  }
  const previous = await env.DB.prepare("SELECT id FROM refunds WHERE order_id=?").bind(id).first();
  const refund = previous ? await provider(env,"refunds/" + encodeURIComponent(previous.id)) :
    await provider(env,"refunds",{
      method:"POST",headers:{"Idempotency-Key":"full-test-refund-" + id},
      body:new URLSearchParams({payment_intent:order.provider_payment_intent,amount:String(order.payment_total_minor)})
    });
  if (!refund.ok || !/^re_[A-Za-z0-9]+$/.test(refund.data.id || "") || refund.data.amount !== order.payment_total_minor) {
    return {status:502,error:"Stripe could not confirm the sandbox refund."};
  }
  await env.DB.batch([
    env.DB.prepare("INSERT INTO refunds VALUES (?,?,?,?,?) ON CONFLICT(order_id) DO UPDATE SET status=excluded.status,updated_at=excluded.updated_at")
      .bind(refund.data.id,id,refund.data.amount,String(refund.data.status),Date.now()),
    env.DB.prepare("INSERT INTO admin_audit_logs (action,target,occurred_at) VALUES ('refund',?,?)").bind(id,Date.now())
  ]);
  return {status:200,saved:true,refund:refund.data.status};
}

export async function startCheckout(request, env) {
  if (request.method !== "POST") return response({error:"Method not allowed."},405);
  const origin = new URL(request.url).origin;
  if (request.headers.get("Origin") !== origin) return response({error:"Invalid origin."},403);
  if (!checkoutEnabled(env)) return response({error:"Stripe test checkout is unavailable."},503);
  const id = request.headers.get("Idempotency-Key");
  if (!uuid.test(id || "")) return response({error:"Invalid checkout key."},400);
  const user = await customer(request,env.DB);
  let order = await findOrder(env.DB,id);
  if (!order) {
    const cart = await quote(request,env.DB,true);
    if (cart instanceof Response) return cart;
    if (cart.merchandiseTotal < 50) return response({error:"The test payment must be at least $0.50."},422);
    const shipping = cart.freeShipping ? 0 : Number(env.TEST_SHIPPING_MINOR ?? 0);
    if (!Number.isSafeInteger(shipping) || shipping < 0 || shipping > 100000) {
      return response({error:"Test shipping is unavailable."},503);
    }
    const now = Date.now();
    const form = checkoutForm(id,origin,cart,shipping,now);
    if (user) form.set("customer_email",user.email);
    try {
      await env.DB.prepare("INSERT INTO orders (id, created_at, merchandise_minor, shipping_minor, order_lines, stock_requirements, checkout_form, customer_id) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING")
        .bind(id,now,cart.merchandiseTotal,shipping,JSON.stringify(cart),JSON.stringify(cart.requirements),form.toString(),user?.id ?? null).run();
    } catch (error) {
      if (String(error).includes("Insufficient inventory")) return response({error:"Stock changed. Please review your bag."},409);
      throw error;
    }
    order = await findOrder(env.DB,id);
  }
  if (order.customer_id && order.customer_id !== user?.id) {
    return response({error:"This checkout belongs to another account.",restart:true},403);
  }
  if (order.status !== "pending") {
    return response({error:"This checkout has already ended.",order:id,restart:order.status === "expired"},409);
  }
  if (Date.now() - order.created_at > 23 * 60 * 60 * 1000 && !order.provider_session) {
    return response({error:"This checkout requires reconciliation."},409);
  }
  const snapshot = JSON.parse(order.order_lines);
  const form = new URLSearchParams(order.checkout_form);
  if (!order.provider_session && snapshot.discountTotal) {
    const coupon = await provider(env,"coupons",{
      method:"POST",body:new URLSearchParams({amount_off:String(snapshot.discountTotal),currency:"usd",duration:"once",max_redemptions:"1"}),
      headers:{"Idempotency-Key":"coupon-" + id}
    });
    if (!coupon.ok) return response({error:"Test checkout could not apply the discount."},502);
    form.set("discounts[0][coupon]",coupon.data.id);
  }
  const session = order.provider_session
    ? await provider(env,"checkout/sessions/" + encodeURIComponent(order.provider_session))
    : await provider(env,"checkout/sessions",{method:"POST",body:form,headers:{"Idempotency-Key":"checkout-" + id}});
  if (!session.ok || !sessionId.test(session.data.id || "") || session.data.livemode !== false) {
    return response({error:"Test checkout could not start. Retry to continue the same order."},502);
  }
  await env.DB.prepare("UPDATE orders SET provider_session = ? WHERE id = ? AND (provider_session IS NULL OR provider_session = ?)")
    .bind(session.data.id,id,session.data.id).run();
  if (session.data.status !== "open" || !session.data.url?.startsWith("https://checkout.stripe.com/")) {
    return response({error:"The payment session has ended. Check your order status.",order:id},409);
  }
  return response({url:session.data.url,order:id});
}

async function verifiedEvent(request, secret) {
  const signature = request.headers.get("Stripe-Signature") || "";
  const fields = signature.split(",").map(field => field.trim().split("="));
  const timestamp = fields.find(([key]) => key === "t")?.[1];
  if (!/^\d{1,12}$/.test(timestamp || "") || Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  const bytes = new Uint8Array(131072);
  let length = 0;
  for (;;) {
    const {value,done} = await reader.read();
    if (done) break;
    if (length + value.byteLength > bytes.length) {
      await reader.cancel();
      return null;
    }
    bytes.set(value,length);
    length += value.byteLength;
  }
  const prefix = encoder.encode(timestamp + ".");
  const signed = new Uint8Array(prefix.length + length);
  signed.set(prefix);
  signed.set(bytes.subarray(0,length),prefix.length);
  const key = await crypto.subtle.importKey("raw",encoder.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
  for (const [kind,hex] of fields) {
    if (kind !== "v1" || !/^[a-f0-9]{64}$/.test(hex || "")) continue;
    const digest = Uint8Array.from(hex.match(/../g),byte=>parseInt(byte,16));
    if (await crypto.subtle.verify("HMAC",key,digest,signed)) {
      try { return JSON.parse(new TextDecoder().decode(bytes.subarray(0,length))); }
      catch { return null; }
    }
  }
  return null;
}

export async function stripeWebhook(request,env) {
  if (request.method !== "POST") return response({error:"Method not allowed."},405);
  if (!checkoutEnabled(env)) return response({error:"Test payments are unavailable."},503);
  const event = await verifiedEvent(request,env.STRIPE_WEBHOOK_SECRET);
  if (!event || event.livemode !== false) return response({error:"Invalid signature or event."},400);
  if (!["checkout.session.completed","checkout.session.expired"].includes(event.type)) return response({received:true});
  const session = event.data?.object;
  const id = session?.metadata?.order_id;
  if (!uuid.test(id || "") || !sessionId.test(session?.id || "")) return response({received:true});
  const order = await findOrder(env.DB,id);
  if (!order || (order.provider_session && order.provider_session !== session.id)) return response({received:true});
  const paid = event.type === "checkout.session.completed";
  if (paid && (session.payment_status !== "paid" || session.currency !== "usd" ||
      session.amount_total !== order.merchandise_minor + order.shipping_minor)) {
    return response({error:"Payment details require reconciliation."},409);
  }
  const now = Date.now();
  const writes = [
    env.DB.prepare("INSERT INTO payment_events VALUES (?,?,?) ON CONFLICT(id) DO NOTHING").bind(event.id,id,Date.now()),
    env.DB.prepare("UPDATE orders SET status = ?, provider_session = ?, payment_total_minor = ?, provider_payment_intent = ? WHERE id = ? AND status = 'pending' AND (provider_session IS NULL OR provider_session = ?)")
      .bind(paid ? "paid" : "expired",session.id,paid ? session.amount_total : null,
        paid && /^pi_[A-Za-z0-9]+$/.test(session.payment_intent || "") ? session.payment_intent : null,id,session.id)
  ];
  if (paid) {
    writes.push(env.DB.prepare("INSERT INTO shipments (order_id,status,updated_at) SELECT id,'processing',? FROM orders WHERE id=? AND status='paid' ON CONFLICT DO NOTHING")
      .bind(now,id));
    const recipient = session.customer_details?.email;
    if (env.SEND_TEST_ORDER_EMAILS === "true" && typeof recipient === "string" && recipient.length <= 254 &&
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
      writes.push(env.DB.prepare("INSERT INTO email_outbox (order_id,recipient,available_at) SELECT id,?,? FROM orders WHERE id=? AND status='paid' ON CONFLICT DO NOTHING")
        .bind(recipient,now,id));
    }
  }
  await env.DB.batch(writes);
  return response({received:true});
}

export async function orderStatus(request,env,id) {
  if (request.method !== "GET") return response({error:"Method not allowed."},405);
  if (!env.DB || !uuid.test(id)) return response({error:"Order not found."},404);
  const order = await env.DB.prepare("SELECT o.status,s.status AS fulfillment,s.carrier,s.tracking_number FROM orders o LEFT JOIN shipments s ON s.order_id=o.id WHERE o.id = ?").bind(id).first();
  if (!order) return response({error:"Order not found."},404);
  return response({status:order.status,...(order.fulfillment ? {fulfillment:order.fulfillment,carrier:order.carrier,trackingNumber:order.tracking_number} : {})});
}
