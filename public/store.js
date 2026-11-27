const money = cents => new Intl.NumberFormat("en-US", {style:"currency", currency:"USD"}).format(cents / 100);
const bag = document.querySelector("#bag");
const status = document.querySelector("[data-status]");
const key = "hot-maroon-bag";
let items;
try {
  const saved = JSON.parse(localStorage.getItem(key) || "{}");
  items = Object.assign(Object.create(null), saved);
} catch {
  items = Object.create(null);
}

function selectHeat(selected) {
  document.querySelectorAll("[data-select]").forEach(button => {
    button.setAttribute("aria-pressed", String(button.dataset.select === selected));
  });
  document.querySelectorAll(".selection [data-heat]").forEach(card => {
    card.hidden = card.dataset.heat !== selected;
  });
}

selectHeat("Hot");
if ("IntersectionObserver" in window) {
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) entry.target.classList.toggle("motion-paused",!entry.isIntersecting);
  });
  document.querySelectorAll(".hero-art").forEach(art => observer.observe(art));
}
document.querySelectorAll("[data-select]").forEach(button => {
  button.addEventListener("click", () => selectHeat(button.dataset.select));
});
document.querySelectorAll("[data-image]").forEach(button => {
  button.addEventListener("click", () => {
    const link = document.querySelector("[data-image-link]");
    const image = link.querySelector("img");
    link.href = button.dataset.image;
    image.src = button.dataset.image + "?format=750w";
    image.alt = document.querySelector("h1").textContent + " — " + button.textContent;
    document.querySelectorAll("[data-image]").forEach(option => option.setAttribute("aria-pressed", String(option === button)));
  });
});
const gallery = document.querySelector("[data-image-link]");
if (gallery) {
  const zoom = document.querySelector("#product-zoom");
  gallery.addEventListener("click", event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const image = zoom.querySelector("img");
    image.src = gallery.href + "?format=1500w";
    image.alt = gallery.querySelector("img").alt;
    zoom.showModal();
  });
}
document.querySelector("[data-open-cart]").addEventListener("click", () => bag.showModal());

function element(tag, value) {
  const node = document.createElement(tag);
  node.textContent = value;
  return node;
}

function productThumbnail(product) {
  if (product.heat === "Hot" && product.collection !== "bundles") {
    const frame = element("span","");
    frame.className = "bag-bottle-frame";
    const bottle = element("span","");
    bottle.className = "bottle studio-bottle studio-bottle--" + product.collection;
    frame.append(bottle);
    frame.setAttribute("aria-hidden","true");
    return frame;
  }
  const image = document.createElement("img");
  image.src = product.front + "?format=300w";
  image.alt = "";
  return image;
}

function cartLine(product, quantity, update) {
  const row = document.createElement("article");
  row.className = "cart-line";
  const info = document.createElement("div");
  const link = element("a", product.name + " · " + product.heat);
  link.href = "/products/" + product.id;
  const controls = document.createElement("div");
  controls.className = "quantity";
  for (const [label, value] of [["−", quantity-1], ["+", quantity+1], ["Remove", 0]]) {
    const button = element("button", label);
    button.type = "button";
    button.setAttribute("aria-label", (label === "−" ? "Decrease" : label === "+" ? "Increase" : "Remove") + " " + product.name + " " + product.heat);
    button.disabled = value > 99;
    button.addEventListener("click", () => update(product.id, value));
    controls.append(button);
    if (label === "−") controls.append(element("span", quantity));
  }
  info.append(link, element("p", money(product.price * quantity)), controls);
  row.append(productThumbnail(product), info);
  return row;
}

async function setupCart() {
  const [response, savedBag] = await Promise.all([
    fetch("/api/catalog"),
    fetch("/api/account/cart").catch(() => null)
  ]);
  if (!response.ok) throw new Error("Catalog unavailable");
  const catalog = await response.json();
  const lines = () => catalog.map(product => [product, items[product.id]])
    .filter(([, quantity]) => Number.isInteger(quantity) && quantity > 0 && quantity <= 99);
  const payload = entries => entries.map(([product, quantity]) => ({id:product.id,quantity}));
  const ownerKey = key + "-owner";
  let owner = null;
  let revision = null;
  let writes = Promise.resolve();
  function remember() {
    try { localStorage.setItem(key,JSON.stringify(items)); } catch {}
  }
  function useSavedBag(saved) {
    items = Object.assign(Object.create(null),Object.fromEntries(saved.items.map(({id,quantity})=>[id,quantity])));
    revision = saved.revision;
    remember();
  }
  function saveBag() {
    remember();
    if (revision === null) return;
    const snapshot = payload(lines());
    writes = writes.then(async () => {
      const response = await fetch("/api/account/cart",{
        method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({items:snapshot,revision,owner})
      });
      const result = await response.json();
      if (response.status === 409) {
        useSavedBag(result);
        render();
        status.textContent = result.error;
      } else if (response.ok) {
        revision = result.revision;
      } else {
        status.textContent = "Could not sync your saved bag.";
      }
    }).catch(() => { status.textContent = "Could not sync your saved bag."; });
  }
  if (savedBag?.ok) {
    const saved = await savedBag.json();
    owner = saved.owner;
    let previousOwner;
    try {
      previousOwner = localStorage.getItem(ownerKey);
      localStorage.setItem(ownerKey,saved.owner);
    } catch {}
    const guestItems = !previousOwner ? payload(lines()) : [];
    useSavedBag(saved);
    if (guestItems.length) {
      for (const item of guestItems) items[item.id] = Math.min(99,(items[item.id] || 0) + item.quantity);
      saveBag();
    }
  } else if (savedBag?.status === 401) {
    try {
      if (localStorage.getItem(ownerKey)) {
        items = Object.create(null);
        remember();
      }
      localStorage.removeItem(ownerKey);
    } catch {}
  }

  function render() {
    const entries = lines();
    document.querySelector("[data-count]").textContent = entries.reduce((sum, [, quantity]) => sum + quantity, 0);
    for (const container of document.querySelectorAll("[data-cart]")) {
      container.replaceChildren();
      if (!entries.length) {
        container.append(element("p", "Your bag is empty."));
        continue;
      }
      container.append(...entries.map(([product, quantity]) => cartLine(product, quantity, update)));
      const total = entries.reduce((sum, [product, quantity]) => sum + product.price * quantity, 0);
      container.append(element("p", "Listed subtotal " + money(total)));
      const promotion = document.createElement("form");
      promotion.className = "bag-promotion";
      const label = element("label","Discount code");
      const code = document.createElement("input");
      code.maxLength = 32;
      try { code.value = sessionStorage.getItem(key + "-coupon") || ""; } catch {}
      label.append(code);
      const check = element("button", "Check stock and price");
      check.className = "outline";
      const quoteStatus = element("p", "");
      quoteStatus.setAttribute("role", "status");
      promotion.addEventListener("submit", async event => {
        event.preventDefault();
        check.disabled = true;
        quoteStatus.textContent = "Checking stock and price…";
        try {
          const response = await fetch("/api/cart/quote", {
            method:"POST",
            headers:{"Content-Type":"application/json"},
            body:JSON.stringify({items:payload(entries),coupon:code.value.trim()})
          });
          const result = await response.json();
          try {
            if (response.ok) sessionStorage.setItem(key + "-coupon",code.value.trim().toUpperCase());
            else sessionStorage.removeItem(key + "-coupon");
          } catch {}
          quoteStatus.textContent = response.ok ?
            "Verified subtotal " + money(result.merchandiseTotal) + (result.discountTotal ? " · Savings " + money(result.discountTotal) : "") :
            result.error;
        } catch {
          quoteStatus.textContent = "Stock and pricing could not be checked.";
        } finally {
          check.disabled = false;
        }
      });
      promotion.append(label,check);
      container.append(promotion, quoteStatus);
      const checkout = element("a", "Continue to checkout");
      checkout.href = "/checkout";
      checkout.className = "gold";
      container.append(checkout);
      const continueShopping = element("a", "Continue shopping");
      continueShopping.href = "/shop";
      continueShopping.className = "bag-continue";
      container.append(continueShopping);
    }
  }

  function update(id, quantity) {
    if (quantity <= 0) delete items[id];
    else items[id] = Math.min(quantity, 99);
    saveBag();
    render();
  }

  document.querySelectorAll("[data-add]").forEach(button => {
    button.addEventListener("click", () => {
      const input = button.closest(".detail")?.querySelector("[data-quantity]");
      if (input && !input.reportValidity()) return;
      const previous = Number.isInteger(items[button.dataset.add]) ? items[button.dataset.add] : 0;
      update(button.dataset.add, previous + (input?.valueAsNumber || 1));
      status.textContent = "Shopping bag updated.";
      if (!bag.open) bag.showModal();
    });
  });
  render();
  if (document.querySelector("[data-track]")) document.addEventListener("store:paid-order",event => {
    for (const {id,quantity} of event.detail) {
      if (items[id] > quantity) items[id] -= quantity;
      else delete items[id];
    }
    saveBag();
    render();
  });
  const checkout = document.querySelector("[data-checkout]");
  if (checkout) renderCheckout(checkout, () => payload(lines()), catalog);
}

function renderCheckout(container, getItems, catalog) {
  const summary = document.querySelector("[data-checkout-summary]");
  const demo = container.dataset.demo === "true";
  const selection = getItems();
  if (summary) {
    let total = 0;
    for (const item of selection) {
      const product = catalog.find(entry => entry.id === item.id);
      total += product.price * item.quantity;
      const row = document.createElement("div");
      row.className = "cart-line";
      row.append(productThumbnail(product),element("p",product.name + " · " + product.heat + " × " + item.quantity + " · " + money(product.price * item.quantity)));
      summary.append(row);
    }
    summary.append(element("p","Listed subtotal " + money(total)));
  }
  if (container.dataset.available !== "true" || !getItems().length) {
    container.textContent = getItems().length ? "Stripe test checkout is unavailable." : "Your bag is empty.";
    return;
  }
  const form = document.createElement("form");
  form.className = "filters";
  const label = element("label", "Discount code");
  const coupon = document.createElement("input");
  coupon.maxLength = 32;
  try { coupon.value = sessionStorage.getItem(key + "-coupon") || ""; } catch {}
  label.append(coupon);
  const submit = element("button", demo ? "Place simulated order" : "Continue to Stripe test payment");
  submit.className = "gold";
  const apply = element("button","Apply code");
  apply.className = "outline";
  apply.type = "button";
  const message = element("p", "");
  message.setAttribute("role", "status");
  const quoteSummary = element("p","");
  quoteSummary.setAttribute("role","status");
  summary?.append(quoteSummary);
  apply.addEventListener("click", async () => {
    apply.disabled = true;
    try {
      const response = await fetch("/api/cart/quote",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({items:getItems(),coupon:coupon.value.trim().toUpperCase()})
      });
      const result = await response.json();
      quoteSummary.textContent = response.ok ?
        "Savings " + money(result.discountTotal) + " · Merchandise total " + money(result.merchandiseTotal) : result.error;
    } catch { quoteSummary.textContent = "The quote is temporarily unavailable."; }
    finally { apply.disabled = false; }
  });
  form.append(label, submit, apply);
  container.append(element("p", demo ? "Demonstration checkout. No payment or personal details are collected. Use DEMO10 to test a discount." : "Stripe collects the delivery address and billing details. Use test payment details only."), form, message);
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const items = getItems();
    if (!items.length) {
      message.textContent = "Your bag is empty.";
      return;
    }
    submit.disabled = true;
    message.textContent = "Preparing test checkout…";
    const body = JSON.stringify({items,coupon:coupon.value.trim().toUpperCase()});
    const storageKey = key + "-checkout";
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey) || "null");
      const id = saved?.body === body ? saved.id : crypto.randomUUID();
      sessionStorage.setItem(storageKey,JSON.stringify({body,id}));
      const response = await fetch("/api/checkout",{
        method:"POST",
        headers:{"Content-Type":"application/json","Idempotency-Key":id},
        body
      });
      const result = await response.json();
      if (response.ok) window.location.assign(result.url);
      else {
        message.textContent = result.error;
        if (result.restart) {
          sessionStorage.removeItem(storageKey);
          message.append(" Submit again to start a new checkout.");
        } else if (result.order) {
          const track = element("a","Check order status");
          track.href = "/track-order?order=" + encodeURIComponent(result.order);
          message.append(" ",track);
        }
      }
    } catch {
      message.textContent = "Checkout could not connect. Try again to continue the same order.";
    } finally {
      submit.disabled = false;
    }
  });
}

const tracking = document.querySelector("[data-track]");
const cartReady = setupCart().catch(() => {
  for (const container of document.querySelectorAll("[data-cart]")) {
    container.textContent = "The shopping bag is temporarily unavailable.";
  }
  document.querySelectorAll("[data-add]").forEach(button => { button.disabled = true; });
  status.textContent = "The shopping bag is temporarily unavailable.";
});
if (tracking) {
  const input = tracking.elements.order;
  const output = document.querySelector("[data-order-status]");
  async function track() {
    try {
      const response = await fetch("/api/orders/" + encodeURIComponent(input.value.trim()));
      const result = await response.json();
      output.textContent = response.ok ? ["Order status: " + result.status,result.fulfillment,result.carrier,result.trackingNumber].filter(Boolean).join(" · ") : result.error;
      if (result.status === "demo complete") {
        output.textContent = "Simulated order confirmed. Demo total " + money(result.total) + ". No payment was collected.";
      }
      if (["paid","demo complete"].includes(result.status) && location.pathname === "/checkout/success") {
        const saved = JSON.parse(sessionStorage.getItem(key + "-checkout") || "null");
        if (saved?.id === input.value) {
          await cartReady;
          if (!sessionStorage.getItem(key + "-checkout")) return;
          document.dispatchEvent(new CustomEvent("store:paid-order",{detail:JSON.parse(saved.body).items}));
          sessionStorage.removeItem(key + "-checkout");
          sessionStorage.removeItem(key + "-coupon");
        }
      }
    } catch {
      output.textContent = "Order status could not be checked.";
    }
  }
  tracking.addEventListener("submit", event => { event.preventDefault(); track(); });
  input.value = new URLSearchParams(location.search).get("order") || "";
  if (input.value) track();
}
