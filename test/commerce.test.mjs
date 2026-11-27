import {test} from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync,readdirSync} from "node:fs";
import {createHmac} from "node:crypto";
import worker from "../src/worker.mjs";
import {calculateDiscounts} from "../src/promotions.mjs";

function fixture() {
  const sqlite = new DatabaseSync(":memory:");
  const migrations = new URL("../migrations/", import.meta.url);
  for (const file of readdirSync(migrations).sort()) sqlite.exec(readFileSync(new URL(file,migrations),"utf8"));
  const DB = {
    prepare(sql) {
      const statement = sqlite.prepare(sql);
      let values = [];
      return {
        bind(...args) { values = args; return this; },
        first: async () => statement.get(...values) ?? null,
        all: () => ({results:statement.all(...values)}),
        run: () => statement.run(...values),
        execute: () => /^SELECT\b/i.test(sql) ? {results:statement.all(...values)} : statement.run(...values)
      };
    },
    batch(statements) {
      sqlite.exec("BEGIN");
      try {
        const results = statements.map(statement=>statement.execute());
        sqlite.exec("COMMIT");
        return results;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    }
  };
  return {sqlite,DB};
}

test("stock reservations are atomic and retries do not double-decrement", () => {
  const {sqlite} = fixture();
  sqlite.exec("INSERT INTO sellable_variants VALUES ('the-geechee-hot','SKU',1199,2,1)");
  const reserve = sqlite.prepare("INSERT INTO orders (id,created_at,merchandise_minor,shipping_minor,order_lines,stock_requirements,checkout_form) VALUES (?,0,1199,0,'[]',?,'') ON CONFLICT(id) DO NOTHING");
  const stock = () => sqlite.prepare("SELECT available_quantity FROM sellable_variants").get().available_quantity;
  reserve.run("a",JSON.stringify({"the-geechee-hot":1}));
  reserve.run("a",JSON.stringify({"the-geechee-hot":1}));
  assert.equal(stock(),1);
  assert.throws(() => reserve.run("b",JSON.stringify({"the-geechee-hot":2})),/Insufficient inventory/);
  assert.equal(stock(),1);
  sqlite.exec("UPDATE orders SET status='expired' WHERE id='a'");
  sqlite.exec("UPDATE orders SET status='expired' WHERE id='a'");
  assert.equal(stock(),2);
});

test("demo checkout is isolated to loopback and applies the server quote only once", async () => {
  const {DB,sqlite} = fixture();
  sqlite.exec("INSERT INTO sellable_variants VALUES ('the-geechee-hot','DEMO',1199,2,1)");
  sqlite.exec("INSERT INTO campaigns VALUES ('demo','Demo','Local offer',0,4102444800000,1)");
  sqlite.exec("INSERT INTO discounts VALUES ('demo','demo','DEMO10','percent',1000,0,0)");
  const id = "70000000-0000-4000-8000-000000000000";
  const checkout = (origin,enabled) => worker.fetch(new Request(origin + "/api/checkout",{
    method:"POST",headers:{Origin:origin,"Content-Type":"application/json","Idempotency-Key":id},
    body:JSON.stringify({items:[{id:"the-geechee-hot",quantity:1,price:1}],coupon:"DEMO10"})
  }),{DB,LOCAL_DEMO:enabled});
  assert.equal((await checkout("https://example.test","true")).status,503);
  assert.equal((await checkout("http://localhost","false")).status,503);
  assert.equal((await checkout("http://localhost","true")).status,200);
  assert.equal((await checkout("http://localhost","true")).status,200);
  const status = await worker.fetch(new Request("http://localhost/api/orders/" + id),{DB,LOCAL_DEMO:"true"});
  assert.deepEqual(await status.json(),{status:"demo complete",total:1080});
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM orders").get().count,0);
  assert.equal(sqlite.prepare("SELECT available_quantity FROM sellable_variants").get().available_quantity,2);
});

test("signed Stripe events confirm payment once; invalid signatures leave orders pending", async () => {
  const {sqlite,DB} = fixture();
  const id = "10000000-0000-4000-8000-000000000000";
  sqlite.prepare("INSERT INTO orders (id,created_at,merchandise_minor,shipping_minor,order_lines,stock_requirements,checkout_form) VALUES (?,0,1199,100,'[]','{}','')").run(id);
  const env = {DB,STRIPE_TEST_SECRET:"sk_test_fixture",STRIPE_WEBHOOK_SECRET:"whsec_fixture"};
  const body = JSON.stringify({id:"evt_fixture",livemode:false,type:"checkout.session.completed",data:{object:{
    id:"cs_test_fixture",metadata:{order_id:id},currency:"usd",amount_total:1299,payment_status:"paid"
  }}});
  const timestamp = Math.floor(Date.now()/1000);
  const digest = createHmac("sha256",env.STRIPE_WEBHOOK_SECRET).update(timestamp + "." + body).digest("hex");
  const webhook = signature => worker.fetch(new Request("https://preview.example/api/payments/stripe",{
    method:"POST",body,headers:{"Stripe-Signature":"t=" + timestamp + ",v1=" + signature}
  }),env);
  assert.equal((await webhook("0".repeat(64))).status,400);
  assert.equal(sqlite.prepare("SELECT status FROM orders").get().status,"pending");
  assert.equal((await webhook(digest)).status,200);
  assert.equal((await webhook(digest)).status,200);
  assert.equal(sqlite.prepare("SELECT status FROM orders").get().status,"paid");
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM payment_events").get().count,1);
  const result = await worker.fetch(new Request("https://preview.example/api/orders/" + id),env);
  assert.deepEqual(await result.json(),{status:"paid",fulfillment:"processing",carrier:null,trackingNumber:null});
});

test("coupon targets and stacking determine savings", () => {
  const lines = [{id:"quilombo-hot",quantity:2,unitPrice:1000},{id:"the-carib-hot",quantity:1,unitPrice:1000}];
  const discounts = [
    {id:"one",code:"SAVE",kind:"percent",amount:1000,minimum_minor:2000,stackable:0},
    {id:"two",kind:"fixed",amount:400,minimum_minor:0,stackable:1}
  ];
  const result = calculateDiscounts(lines,discounts,[{discount_id:"one",kind:"collection",target:"quilombo"}],"SAVE",3000);
  assert.equal(result.discountTotal,200);
  assert.equal(result.couponApplied,true);
  assert.equal(calculateDiscounts(lines,discounts,[],"",3000).discountTotal,400);
});

test("active campaign offers appear in the catalog and disappear at expiry", async () => {
  const {sqlite,DB} = fixture();
  const now = Date.now();
  sqlite.exec("INSERT INTO sellable_variants VALUES ('quilombo-hot','QH',1200,3,1)");
  sqlite.prepare("INSERT INTO campaigns VALUES ('seasonal','Seasonal offer','Selected sauces',?,?,1)").run(now-10000,now+10000);
  sqlite.exec("INSERT INTO discounts VALUES ('public-sale','seasonal',NULL,'percent',1000,0,0)");
  const shop = () => worker.fetch(new Request("https://preview.example/shop?sale=1"),{DB});
  let response = await shop();
  assert.match(await response.text(),/\$10\.80/);
  sqlite.prepare("UPDATE campaigns SET ends_at=? WHERE id='seasonal'").run(now-1);
  response = await shop();
  assert.match(await response.text(),/No products found/);
});

test("admin rejects unauthenticated requests and records authorized changes", async () => {
  const {DB,sqlite} = fixture();
  const token = "a".repeat(40);
  const url = "https://preview.example/api/admin/inventory";
  const options = {method:"POST",body:JSON.stringify({id:"quilombo-hot",sku:"QH",price:1199,stockDelta:10,active:true}),
    headers:{Origin:"https://preview.example"}};
  assert.equal((await worker.fetch(new Request(url,options),{DB,ADMIN_TOKEN:token})).status,401);
  options.headers.Authorization = "Bearer " + token;
  assert.equal((await worker.fetch(new Request(url,options),{DB,ADMIN_TOKEN:token})).status,200);
  assert.equal(sqlite.prepare("SELECT available_quantity FROM sellable_variants").get().available_quantity,10);
  assert.equal(sqlite.prepare("SELECT target FROM admin_audit_logs").get().target,"quilombo-hot");
});

test("checkout uses actual catalog prices and resumes the same Stripe test session", async context => {
  const {sqlite,DB} = fixture();
  sqlite.exec("INSERT INTO sellable_variants VALUES ('the-geechee-hot','SKU',1200,2,1)");
  const id = "20000000-0000-4000-8000-000000000000";
  const env = {DB,STRIPE_TEST_SECRET:"sk_test_fixture",STRIPE_WEBHOOK_SECRET:"whsec_fixture",TEST_SHIPPING_MINOR:"250"};
  const stripe = context.mock.method(globalThis,"fetch",async (url,options) => {
    if (options.method === "POST") {
      assert.equal(options.headers["Idempotency-Key"],"checkout-" + id);
      assert.equal(options.body.get("line_items[0][price_data][unit_amount]"),"1200");
      assert.equal(options.body.get("shipping_options[0][shipping_rate_data][fixed_amount][amount]"),"250");
      assert.equal(url,"https://api.stripe.com/v1/checkout/sessions");
    } else {
      assert.equal(url,"https://api.stripe.com/v1/checkout/sessions/cs_test_fixture");
    }
    return Response.json({id:"cs_test_fixture",livemode:false,status:"open",url:"https://checkout.stripe.com/c/pay/test"});
  });
  const checkout = () => worker.fetch(new Request("https://preview.example/api/checkout",{
    method:"POST",
    headers:{Origin:"https://preview.example","Content-Type":"application/json","Idempotency-Key":id},
    body:JSON.stringify({items:[{id:"the-geechee-hot",quantity:1,price:1}]})
  }),env);
  assert.equal((await checkout()).status,200);
  assert.equal((await checkout()).status,200);
  assert.equal(stripe.mock.callCount(),2);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM orders").get().count,1);
  assert.equal(sqlite.prepare("SELECT available_quantity FROM sellable_variants").get().available_quantity,1);
});

test("admin can issue and refresh one full sandbox refund", async context => {
  const {sqlite,DB} = fixture();
  const id = "30000000-0000-4000-8000-000000000000";
  sqlite.prepare("INSERT INTO orders (id,status,created_at,merchandise_minor,shipping_minor,order_lines,stock_requirements,checkout_form,payment_total_minor,provider_payment_intent) VALUES (?,'paid',0,1199,0,'[]','{}','',1199,'pi_fixture')")
    .run(id);
  const token = "a".repeat(40);
  const env = {DB,ADMIN_TOKEN:token,STRIPE_TEST_SECRET:"sk_test_fixture",STRIPE_WEBHOOK_SECRET:"whsec_fixture"};
  const stripe = context.mock.method(globalThis,"fetch",async (url,options) => {
    if (options.method === "POST") {
      assert.equal(url,"https://api.stripe.com/v1/refunds");
      assert.equal(options.body.get("payment_intent"),"pi_fixture");
      assert.equal(options.headers["Idempotency-Key"],"full-test-refund-" + id);
    } else {
      assert.equal(url,"https://api.stripe.com/v1/refunds/re_fixture");
    }
    return Response.json({id:"re_fixture",amount:1199,status:"succeeded"});
  });
  const refund = confirm => worker.fetch(new Request("https://preview.example/api/admin/refunds",{
    method:"POST",headers:{Origin:"https://preview.example",Authorization:"Bearer " + token},
    body:JSON.stringify({id,confirm})
  }),env);
  assert.equal((await refund(false)).status,400);
  assert.equal((await refund(true)).status,200);
  assert.equal((await refund(true)).status,200);
  assert.equal(stripe.mock.callCount(),2);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM refunds").get().count,1);
});

test("email verification tokens can be used once and account data requires a session", async () => {
  const {sqlite,DB} = fixture();
  const token = "b".repeat(64);
  const hash = (await import("node:crypto")).createHash("sha256").update(token).digest("hex");
  sqlite.prepare("INSERT INTO login_tokens VALUES (?,?,?)").run(hash,"sandbox@example.test",Date.now()+10000);
  const account = (action,body,cookie) => worker.fetch(new Request("https://preview.example/api/account/" + action,{
    method:body ? "POST" : "GET",body:body ? JSON.stringify(body) : undefined,
    headers:{Origin:"https://preview.example",...(cookie ? {Cookie:cookie} : {})}
  }),{DB});
  assert.equal((await account("profile")).status,401);
  const result = await account("verify",{token});
  assert.equal(result.status,200);
  assert.match(result.headers.get("Set-Cookie"),/HttpOnly; Secure; SameSite=Lax/);
  const cookie = result.headers.get("Set-Cookie").split(";")[0];
  assert.equal((await account("verify",{token})).status,400);
  assert.equal((await (await account("profile",null,cookie)).json()).email,"sandbox@example.test");
  assert.equal((await account("wishlist",{id:"quilombo-hot",saved:true},cookie)).status,200);
  assert.deepEqual((await (await account("profile",null,cookie)).json()).wishlist,["quilombo-hot"]);
  const savedCart = await (await account("cart",null,cookie)).json();
  const cartChange = {owner:savedCart.owner,revision:0,items:[{id:"quilombo-hot",quantity:2}]};
  assert.equal((await account("cart",cartChange,cookie)).status,200);
  assert.equal((await account("cart",cartChange,cookie)).status,409);
  assert.deepEqual((await (await account("cart",null,cookie)).json()).items,cartChange.items);
  assert.equal((await account("logout",{},cookie)).status,200);
  assert.equal((await account("profile",null,cookie)).status,401);
});
