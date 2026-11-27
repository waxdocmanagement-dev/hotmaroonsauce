const hero = document.querySelector(".flagship-hero");
if (hero) {
  const header = document.querySelector(".site-header");
  header.classList.add("over-hero");
  const onScroll = () => header.classList.toggle("scrolled", scrollY > 40);
  addEventListener("scroll", onScroll, {passive:true});
  onScroll();
  if (!sessionStorage.getItem("hms-intro")) {
    hero.classList.add("first-reveal");
    header.classList.add("first-reveal");
    sessionStorage.setItem("hms-intro","seen");
  }
  if (matchMedia("(pointer:fine) and (prefers-reduced-motion:no-preference)").matches) {
    hero.addEventListener("pointermove", event => {
      const rect = hero.getBoundingClientRect();
      hero.style.setProperty("--pointer-x", ((event.clientX-rect.left)/rect.width-.5)*22 + "px");
      hero.style.setProperty("--pointer-y", ((event.clientY-rect.top)/rect.height-.5)*14 + "px");
    });
    hero.addEventListener("pointerleave", () => {
      hero.style.removeProperty("--pointer-x");
      hero.style.removeProperty("--pointer-y");
    });
  }
}

const quickView = document.createElement("dialog");
quickView.className = "quick-panel";
quickView.setAttribute("aria-labelledby","quick-title");
quickView.innerHTML = '<div class="bag-head"><h2 id="quick-title">Quick view</h2><form method="dialog"><button>Close</button></form></div><div data-quick-content></div>';
document.body.append(quickView);
for (const control of document.querySelectorAll("[data-quick]")) {
  control.addEventListener("click", () => {
    const card = control.closest(".card");
    const name = card.querySelector("h3").textContent;
    quickView.querySelector("h2").textContent = name;
    const details = document.createElement("p");
    details.textContent = card.dataset.heat + " · " + card.querySelector(".card-price").textContent;
    const image = card.querySelector(".product-image").cloneNode(true);
    const purchase = card.querySelector("[data-add]");
    const add = document.createElement("button");
    add.textContent = purchase.textContent;
    add.disabled = purchase.disabled;
    add.className = "gold";
    add.addEventListener("click", () => { quickView.close(); purchase.click(); });
    quickView.querySelector("[data-quick-content]").replaceChildren(image,details,add);
    quickView.showModal();
  });
}

const search = document.querySelector("#search-panel");
document.querySelector("[data-open-search]")?.addEventListener("click", () => {
  search.showModal();
  search.querySelector("input").focus();
});

const chat = document.querySelector("[data-support]");
for (const button of document.querySelectorAll("[data-prompt]")) {
  button.addEventListener("click", () => {
    chat.elements.question.value = button.dataset.prompt;
    chat.requestSubmit();
  });
}

const heatContext = document.querySelector("[data-heat-context]");
for (const button of document.querySelectorAll("[data-select]")) {
  button.addEventListener("click", () => {
    heatContext.textContent = "Explore the " + button.dataset.select + " editions of our three sauces.";
  });
}
