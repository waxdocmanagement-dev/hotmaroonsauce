import {startProductOrbit} from "./product-orbit.js";

const header = document.querySelector(".gourmet-header");
const syncHeader = () => header.classList.toggle("gourmet-scrolled",scrollY > 24);
addEventListener("scroll",syncHeader,{passive:true});
syncHeader();

const panels = [...document.querySelectorAll("[data-slide]")];
const controls = [...document.querySelectorAll("[data-slide-button]")];
const carousel = document.querySelector(".gourmet-hero");
const toggle = document.querySelector("[data-slide-toggle]");
const motion = matchMedia("(prefers-reduced-motion:reduce)");
const orbit = startProductOrbit(carousel, panels, motion);
let active = 0;
let paused = motion.matches;
function showSlide(index) {
  active = index;
  panels.forEach((panel,i) => { panel.hidden = index !== i; });
  controls.forEach((control,i) => control.setAttribute("aria-pressed",String(index === i)));
  orbit.show(index);
}
function updateToggle() {
  toggle.textContent = paused ? "Play" : "Pause";
  toggle.setAttribute("aria-label", paused ? "Play automatic slides" : "Pause automatic slides");
}
updateToggle();
toggle.addEventListener("click", () => { paused = !paused; updateToggle(); });
motion.addEventListener("change",event => { if (event.matches) { paused = true; updateToggle(); } });
setInterval(() => {
  if (paused || document.hidden || !document.hasFocus() || carousel.matches(":hover, :focus-within")) return;
  if (carousel.getBoundingClientRect().bottom < 0) return;
  showSlide((active+1)%panels.length);
},10500);
controls.forEach((control,index) => {
  control.addEventListener("click",()=>showSlide(index));
  control.addEventListener("keydown",event => {
    if (!["ArrowLeft","ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    const next = (index + (event.key === "ArrowLeft" ? -1 : 1) + controls.length) % controls.length;
    showSlide(next);
    controls[next].focus();
  });
});

for (const card of document.querySelectorAll("[data-variant-card]")) {
  const buttons = card.querySelectorAll("[data-variant]");
  for (const button of buttons) button.addEventListener("click",()=>{
    const {variant} = button.dataset;
    for (const candidate of buttons) candidate.setAttribute("aria-pressed",String(candidate === button));
    for (const art of card.querySelectorAll("[data-variant-art]")) art.hidden = art.dataset.variantArt !== variant;
    for (const purchase of card.querySelectorAll("[data-variant-purchase]")) purchase.hidden = purchase.dataset.variantPurchase !== variant;
  });
}

if (matchMedia("(pointer:fine) and (prefers-reduced-motion:no-preference)").matches) {
  for (const panel of panels) {
    panel.addEventListener("pointermove",event=>{
      const rect = panel.getBoundingClientRect();
      panel.style.setProperty("--g-x", ((event.clientX-rect.left)/rect.width-.5)*16+"px");
      panel.style.setProperty("--g-y", ((event.clientY-rect.top)/rect.height-.5)*10+"px");
    });
    panel.addEventListener("pointerleave",()=>{
      panel.style.removeProperty("--g-x");
      panel.style.removeProperty("--g-y");
    });
  }
}
