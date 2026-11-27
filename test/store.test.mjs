import {test} from "node:test";
import assert from "node:assert/strict";
import worker from "../src/worker.mjs";

const request = (path, method = "GET") =>
  worker.fetch(new Request("https://preview.example" + path, {method}));

test("homepage and storefront routes render server-side", async () => {
  for (const path of ["/","/shop","/bundles","/collections/the-geechee","/collections/mild","/cart","/our-story","/faq"]) {
    const response = await request(path);
    assert.equal(response.status, 200, path);
    assert.match(await response.text(), /<main id="main">/);
  }
});

test("catalog returns unique products with valid storefront asset references", async () => {
  const catalog = await (await request("/api/catalog")).json();
  assert.equal(catalog.length, 9);
  assert.equal(new Set(catalog.map(p => p.id)).size, catalog.length);
  for (const product of catalog) {
    assert.equal(new URL(product.front).hostname, "images.squarespace-cdn.com");
    assert.equal(new URL(product.source).hostname, "www.hotmaroonsauce.com");
    assert.ok(Number.isInteger(product.price) && product.price > 0);
    assert.equal((await request("/products/" + product.id)).status, 200);
  }
});

test("catalog filters by heat and search, and safely renders user input", async () => {
  const page = await (await request("/shop?q=quilombo&heat=Mild")).text();
  assert.match(page, /data-add="quilombo-mild"/);
  assert.doesNotMatch(page, /data-add="quilombo-hot"|data-add="the-carib-mild"/);
  const hostile = await (await request("/shop?q=%3Cscript%3E")).text();
  assert.match(hostile, /&lt;script&gt;/);
  assert.doesNotMatch(hostile, /<script>/);
});

test("invalid routes and methods return expected statuses", async () => {
  assert.equal((await request("/products/missing")).status, 404);
  assert.equal((await request("/api/missing")).status, 404);
  assert.equal((await request("/api/catalog","POST")).status, 405);
  assert.equal(await (await request("/api/catalog","HEAD")).text(), "");
});

function quote(items, DB) {
  return worker.fetch(new Request("https://preview.example/api/cart/quote", {
    method:"POST",
    headers:{"Content-Type":"application/json"},
    body:JSON.stringify({items})
  }), {DB});
}

test("cart quote uses database prices and aggregates bundle and individual demand", async () => {
  const db = {
    prepare: () => ({bind() { return this; }}),
    batch: async () => [
      {results:[
        {id:"all-three-hot",price_minor:2500,available_quantity:0},
        {id:"the-geechee-hot",price_minor:1200,available_quantity:2},
        {id:"the-carib-hot",price_minor:1200,available_quantity:2},
        {id:"quilombo-hot",price_minor:1200,available_quantity:2}
      ]},
      {results:["the-geechee-hot","the-carib-hot","quilombo-hot"].map(component_id =>
        ({bundle_id:"all-three-hot",component_id,quantity:1}))},
      {results:[]},
      {results:[]}
    ]
  };
  const bundle = {id:"all-three-hot",quantity:1,price:1};
  const bottle = {id:"the-geechee-hot",quantity:1,price:1};
  assert.equal((await (await quote([bundle,bottle],db)).json()).subtotal, 3700);
  assert.equal((await quote([bundle,{...bottle,quantity:2}],db)).status, 409);
  assert.equal((await quote([bottle,bottle],db)).status, 400);
  assert.equal((await quote([bottle])).status, 503);
});
