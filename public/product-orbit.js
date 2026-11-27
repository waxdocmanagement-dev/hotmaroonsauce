const step = 2 * Math.PI / 3;
const dwell = 4000;
const travel = 1500;
const count = 3;
const wrap = index => (index % count + count) % count;
const smooth = t => t * t * (3 - 2 * t);

export function startProductOrbit(hero, slides, motion) {
  const scenes = slides.map(slide => ({
    positions:[...slide.querySelectorAll(".orbit-position")],
    controls:slide.querySelector(".orbit-controls"),
    toggle:slide.querySelector("[data-orbit-toggle]"),
    dots:[...slide.querySelectorAll("[data-orbit-select]")]
  }));
  let scene = scenes[0];
  let angle = 0;
  let featured = 0;
  let target = 0;
  let transition = null;
  let held = 0;
  let paused = false;
  let visible = false;
  let last = null;
  let frame = 0;

  function paint() {
    const points = scene.positions.map((_,index) => {
      const point = angle - index * step;
      return {x:Math.sin(point),depth:(1 + Math.cos(point)) / 2};
    });
    scene.positions.forEach((position,index) => {
      const {x,depth} = points[index];
      // Ease the perspective squeeze at projected crossings so rear caps stay visible.
      const separation = Math.min(...points.filter((_,i) => i !== index).map(point => Math.abs(point.x - x)));
      const compression = .76 * smooth(Math.max(0,1 - separation / .46));
      const projectedDepth = depth + (.5 - depth) * compression;
      position.style.setProperty("--orbit-x", x.toFixed(4));
      position.style.setProperty("--orbit-y", (depth - 1).toFixed(4));
      position.style.setProperty("--orbit-scale", (.73 + .39 * projectedDepth).toFixed(4));
      position.style.zIndex = String(Math.round(depth * 1000));
    });
  }

  function updateControls() {
    const stopped = paused || motion.matches;
    scene.toggle.disabled = motion.matches;
    scene.toggle.textContent = stopped ? "Play" : "Pause";
    scene.toggle.setAttribute("aria-label", stopped ? "Play product orbit" : "Pause product orbit");
    scene.dots.forEach((dot,index) => dot.setAttribute("aria-pressed",String(index === target)));
  }

  function move(index,direction) {
    target = wrap(index);
    const nearest = Math.round(angle / step);
    const base = nearest + wrap(target - nearest + 1) - 1;
    const offset = base * step - angle;
    const goal = base * step + (
      direction > 0 && offset < -1e-6 ? count * step :
      direction < 0 && offset > 1e-6 ? -count * step : 0
    );
    held = 0;
    if (motion.matches || Math.abs(goal - angle) < 1e-6) {
      angle = target * step;
      featured = target;
      transition = null;
      paint();
    } else {
      transition = {from:angle,to:goal,time:0,manual:direction === undefined || paused};
    }
    updateControls();
    schedule();
  }

  function schedule() {
    if (!frame && visible && !document.hidden && !motion.matches && (!paused || transition?.manual)) {
      frame = requestAnimationFrame(tick);
    }
  }

  function tick(now) {
    frame = 0;
    const elapsed = last === null ? 0 : Math.min(now - last,64);
    last = now;
    if (transition) {
      transition.time += elapsed;
      const progress = Math.min(transition.time / travel,1);
      angle = transition.from + (transition.to - transition.from) * smooth(progress);
      if (progress === 1) {
        featured = target;
        angle = target * step;
        transition = null;
      }
      paint();
    } else if (!scene.controls.matches(":hover")) {
      held += elapsed;
      if (held >= dwell) move(featured+1,1);
    }
    schedule();
  }

  function resetClock() {
    cancelAnimationFrame(frame);
    frame = 0;
    last = null;
    schedule();
  }

  for (const item of scenes) {
    item.controls.addEventListener("click",event => {
      const control = event.target.closest("button");
      if (!control) return;
      if (control.hasAttribute("data-orbit-toggle")) {
        paused = !paused;
        if (paused && transition) transition.manual = false;
        resetClock();
        updateControls();
      } else if (control.hasAttribute("data-orbit-step")) {
        move(target + Number(control.dataset.orbitStep));
      } else {
        move(Number(control.dataset.orbitSelect));
      }
    });
  }

  if ("IntersectionObserver" in window) {
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      resetClock();
    },{threshold:.1}).observe(hero);
  } else {
    visible = true;
  }
  document.addEventListener("visibilitychange",resetClock);
  motion.addEventListener("change",() => {
    if (motion.matches) {
      featured = target;
      angle = target * step;
      transition = null;
      held = 0;
      paint();
    }
    updateControls();
    resetClock();
  });
  updateControls();
  paint();
  schedule();
  return {show(index) {
    scene = scenes[index];
    paint();
    updateControls();
  }};
}
