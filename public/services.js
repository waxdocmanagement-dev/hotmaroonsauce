async function call(path, body, token) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = "Bearer " + token;
  const response = await fetch(path,{method:body === undefined ? "GET" : "POST",headers,body:JSON.stringify(body)});
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Service unavailable.");
  return result;
}

const chat = document.querySelector("#support-panel");
if (chat) {
  for (const opener of document.querySelectorAll("[data-open-support]")) {
    opener.addEventListener("click", () => { if (!chat.open) chat.showModal(); });
  }
  chat.querySelector("[data-support]").addEventListener("submit",async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const output = chat.querySelector("[data-support-answer]");
    const button = form.querySelector("button");
    button.disabled = true;
    const question = form.elements.question.value.trim();
    if (!question) { button.disabled = false; return; }
    const userMessage = node("p",question);
    userMessage.className = "chat-question";
    const answerMessage = node("p","Checking…");
    answerMessage.className = "chat-answer";
    output.append(userMessage,answerMessage);
    form.reset();
    answerMessage.scrollIntoView({block:"nearest"});
    try {
      const answer = await call("/api/support",{question});
      const link = document.createElement("a");
      link.href = answer.href;
      link.textContent = answer.label;
      answerMessage.replaceChildren(document.createTextNode(answer.text + " "),link);
    } catch {
      answerMessage.textContent = "Support is temporarily unavailable. The FAQ link is below.";
    } finally {
      button.disabled = false;
    }
  });
}

const newsletter = document.querySelector("[data-newsletter]");
if (newsletter) newsletter.addEventListener("submit",async event => {
  event.preventDefault();
  const output = newsletter.querySelector("[role=status]");
  const button = newsletter.querySelector("button");
  button.disabled = true;
  try {
    const result = await call("/api/newsletter",{email:newsletter.elements.email.value});
    output.textContent = result.message;
    newsletter.reset();
  } catch (error) {
    output.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

const admin = document.querySelector("[data-admin]");
const templates = {
  inventory:{id:"",sku:"",price:0,stockDelta:0,active:false},
  products:{id:"",description:"",flavor:"",ingredients:"",nutrition:"",allergens:"",size:"",pairings:"",seoDescription:""},
  content:{id:"",title:"",body:""},
  shipments:{id:"",status:"processing",carrier:"",trackingNumber:""},
  refunds:{id:"",confirm:false},
  campaigns:{id:"",title:"",announcement:"",startsAt:"",endsAt:"",enabled:false},
  discounts:{id:"",campaignId:"",code:null,kind:"percent",amount:0,minimum:0,stackable:false,targets:[]}
};
const fieldLabels = {
  id:"Record ID", sku:"SKU", price:"Regular price (cents)", stockDelta:"Stock adjustment", active:"Available for sale",
  startsAt:"Start date and time (ISO 8601)", endsAt:"End date and time (ISO 8601)", campaignId:"Campaign ID",
  amount:"Discount amount (cents or basis points)", minimum:"Minimum spend (cents)", targets:"Discount targets (JSON array)",
  seoDescription:"Search description", trackingNumber:"Tracking number"
};

function adminField(key,value) {
  const label = node("label",fieldLabels[key] || key[0].toUpperCase() + key.slice(1));
  const multiline = ["description","ingredients","nutrition","allergens","pairings","body","targets"].includes(key);
  const control = document.createElement(multiline ? "textarea" : "input");
  control.name = key;
  if (multiline) control.rows = 3;
  else if (typeof value === "boolean") { control.type = "checkbox"; control.checked = value; }
  else if (typeof value === "number") { control.type = "number"; control.step = "1"; }
  control.value = Array.isArray(value) ? JSON.stringify(value) : value ?? "";
  control.required = key === "id";
  label.append(control);
  return label;
}

if (admin) {
  admin.innerHTML = '<form class="filters"><label>Admin token<input name="token" type="password" required autocomplete="off"></label><label>Area<select name="area"><option>inventory</option><option>products</option><option>campaigns</option><option>discounts</option><option>orders</option><option>shipments</option><option>refunds</option><option>content</option><option>customers</option><option>analytics</option><option>audit</option></select></label><button class="gold">Load records</button></form><p role="status"></p><div class="admin-records"></div><form data-save hidden><h2>Edit record</h2><div class="admin-fields"></div><button class="gold">Save record</button></form>';
  const load = admin.querySelector("form");
  const save = admin.querySelector("[data-save]");
  const output = admin.querySelector("[role=status]");
  const records = admin.querySelector(".admin-records");
  const fields = save.querySelector(".admin-fields");

  function showRows(data) {
    records.replaceChildren();
    if (!data.length) { records.append(node("p","No records.")); return; }
    const columns = Object.keys(data[0]);
    const table = document.createElement("table");
    const head = table.createTHead().insertRow();
    for (const key of columns) {
      const cell = node("th",key.replaceAll("_"," "));
      cell.scope = "col";
      head.append(cell);
    }
    const body = table.createTBody();
    for (const record of data) {
      const row = body.insertRow();
      for (const key of columns) row.insertCell().textContent = record[key] ?? "—";
    }
    records.append(table);
  }

  async function read() {
    const area = load.elements.area.value;
    const data = await call("/api/admin/" + area,undefined,load.elements.token.value);
    if (area !== load.elements.area.value) return;
    save.hidden = !Object.hasOwn(templates,area);
    fields.replaceChildren(...Object.entries(templates[area] || {}).map(([key,value])=>adminField(key,value)));
    showRows(data);
  }
  load.elements.area.addEventListener("change", () => {
    save.hidden = true;
    records.textContent = "";
  });
  load.addEventListener("submit",async event => {
    event.preventDefault();
    try { await read(); output.textContent = "Records loaded."; }
    catch (error) { save.hidden = true; records.textContent = ""; output.textContent = error.message; }
  });
  save.addEventListener("submit",async event => {
    event.preventDefault();
    const button = save.querySelector("button");
    button.disabled = true;
    try {
      const area = load.elements.area.value;
      const data = Object.fromEntries(Object.entries(templates[area]).map(([key,initial]) => {
        const control = save.elements.namedItem(key);
        const value = typeof initial === "boolean" ? control.checked :
          typeof initial === "number" ? control.valueAsNumber :
          Array.isArray(initial) ? JSON.parse(control.value) : control.value;
        return [key,value];
      }));
      await call("/api/admin/" + area,data,load.elements.token.value);
      await read();
      output.textContent = "Record saved.";
    } catch (error) { output.textContent = error.message; }
    finally { button.disabled = false; }
  });
}

const accountStatus = document.querySelector("[data-account-status]");
const signIn = document.querySelector("[data-sign-in]");
if (signIn) signIn.addEventListener("submit",async event => {
  event.preventDefault();
  const button = signIn.querySelector("button");
  button.disabled = true;
  try {
    const result = await call("/api/account/start",{email:signIn.elements.email.value});
    accountStatus.textContent = result.message;
  } catch (error) { accountStatus.textContent = error.message; }
  finally { button.disabled = false; }
});

const verify = document.querySelector("[data-verify]");
if (verify) {
  const token = location.hash.slice(1);
  history.replaceState(null,"",location.pathname);
  verify.addEventListener("click",async () => {
    verify.disabled = true;
    try { await call("/api/account/verify",{token}); location.replace("/account"); }
    catch (error) { accountStatus.textContent = error.message; verify.disabled = false; }
  });
}

for (const wishlist of document.querySelectorAll("[data-save-product]")) wishlist.addEventListener("click",async () => {
  wishlist.disabled = true;
  try {
    await call("/api/account/wishlist",{id:wishlist.dataset.saveProduct,saved:true});
    wishlist.textContent = "Saved to wishlist";
  } catch {
    wishlist.disabled = false;
    const link = document.createElement("a");
    link.href = "/login";
    link.textContent = "Sign in to save this product";
    wishlist.replaceWith(link);
  }
});

function node(tag,text) {
  const element = document.createElement(tag);
  element.textContent = text;
  return element;
}

const accountPanel = document.querySelector("[data-account]");
if (accountPanel) {
  async function profile() {
    accountPanel.replaceChildren();
    const data = await call("/api/account/profile");
    const logout = node("button","Sign out");
    logout.className = "outline";
    logout.addEventListener("click",async () => {
      try { await call("/api/account/logout",{}); location.assign("/login"); }
      catch (error) { accountStatus.textContent = error.message; }
    });
    accountPanel.append(node("p",data.email),logout,node("h2","Orders"));
    if (!data.orders.length) accountPanel.append(node("p","You have no orders."));
    for (const order of data.orders) {
      const link = node("a",new Date(order.created_at).toLocaleDateString() + " · " + order.status + " · " + order.id);
      link.href = "/track-order?order=" + order.id;
      accountPanel.append(node("p",""));
      accountPanel.lastElementChild.append(link);
    }
    accountPanel.append(node("h2","Saved addresses"));
    for (const address of data.addresses) {
      const row = node("p",[address.name,address.street,address.city,address.region,address.postalCode,address.country].join(", ") + " ");
      const remove = node("button","Remove");
      remove.className = "outline";
      remove.addEventListener("click",async () => {
        try { await call("/api/account/address",{remove:address.id}); await profile(); }
        catch (error) { accountStatus.textContent = error.message; }
      });
      row.append(remove);
      accountPanel.append(row);
    }
    const addressForm = document.createElement("form");
    addressForm.className = "filters";
    const fields = {name:"Full name",street:"Street address",city:"City",region:"State or region",postalCode:"Postal code",country:"Country"};
    for (const [field,label] of Object.entries(fields)) {
      const wrapper = node("label",label);
      const input = document.createElement("input");
      input.name = field;
      input.required = true;
      input.maxLength = 120;
      wrapper.append(input);
      addressForm.append(wrapper);
    }
    const save = node("button","Save address");
    save.className = "gold";
    addressForm.append(save);
    addressForm.addEventListener("submit",async event => {
      event.preventDefault();
      save.disabled = true;
      try { await call("/api/account/address",Object.fromEntries(new FormData(addressForm))); await profile(); }
      catch (error) { accountStatus.textContent = error.message; save.disabled = false; }
    });
    accountPanel.append(addressForm,node("h2","Wishlist"));
    if (!data.wishlist.length) accountPanel.append(node("p","No products saved yet."));
    const catalog = await call("/api/catalog");
    for (const id of data.wishlist) {
      const product = catalog.find(item=>item.id===id);
      if (!product) continue;
      const row = node("p","");
      const link = node("a",product.name + " · " + product.heat);
      link.href = "/products/" + id;
      const remove = node("button","Remove");
      remove.className = "outline";
      remove.addEventListener("click",async () => {
        try { await call("/api/account/wishlist",{id,saved:false}); await profile(); }
        catch (error) { accountStatus.textContent = error.message; }
      });
      row.append(link," ",remove);
      accountPanel.append(row);
    }
  }
  profile().catch(error => {
    accountStatus.textContent = error.message;
    const link = node("a","Sign in");
    link.href = "/login";
    accountPanel.append(link);
  });
}
