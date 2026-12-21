// Wind tunnel guide: the moving air on the front page, step ticks, 3D buttons. No libraries.
"use strict";

// ---- Menu: open beside the page on wide screens, folded away on small ones ----
const details = document.querySelector(".menu details");
if (details) {
  const wide = matchMedia("(min-width: 60.01rem)");
  const fit = () => { details.open = wide.matches; };
  fit();
  wide.addEventListener("change", fit);
}

// ---- Steps: a tick per step, remembered on this device ----
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { v ? localStorage.setItem(k, "1") : localStorage.removeItem(k); } catch { /* private window */ } },
};
const steps = [...document.querySelectorAll(".steps > li")];
const page = location.pathname.split("/").pop().replace(".html", "");
const boxes = steps.map((li) => {
  // Key on the words, so adding a step later doesn't move everyone's ticks.
  let h = 0;
  const words = li.textContent.trim();
  for (const c of words) h = (h * 31 + c.charCodeAt(0)) | 0;
  const key = `step:${page}:${h}`;
  const box = document.createElement("input");
  box.type = "checkbox";
  box.setAttribute("aria-label", `Done: ${words.slice(0, 60)}`);
  box.checked = store.get(key) === "1";
  const show = () => li.classList.toggle("done", box.checked);
  box.addEventListener("change", () => { store.set(key, box.checked); show(); next(); });
  li.append(box);
  show();
  return box;
});
// Gold marks the first step not ticked yet: you are here.
function next() {
  const here = boxes.findIndex((b) => !b.checked);
  steps.forEach((li, i) => {
    li.classList.toggle("here", i === here);
    i === here ? li.setAttribute("aria-current", "step") : li.removeAttribute("aria-current");
  });
}
next();
if (boxes.length) {
  const clear = document.createElement("button");
  clear.type = "button";
  clear.className = "reset";
  clear.textContent = "Clear the ticks on this page";
  clear.addEventListener("click", () => boxes.forEach((b) => {
    if (b.checked) { b.checked = false; b.dispatchEvent(new Event("change")); }
  }));
  document.querySelector(".turn").before(clear);
}

// ---- 3D view of a part: loaded only when asked for ----
document.addEventListener("click", async (e) => {
  const b = e.target.closest(".spin");
  if (!b) return;
  b.disabled = true;
  b.textContent = "Loading…";
  try {
    const { view } = await import("./viewer.js");
    await view(b.closest(".pic"), b.dataset.stl);
    b.remove();
  } catch (err) {
    console.error(err);
    b.textContent = "This browser can't show it. Use the download.";
  }
});

// ---- Front page: air through the tunnel ----
const scene = document.querySelector(".scene");
if (scene) air(scene);

function air(el) {
  const canvas = el.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  const readout = document.querySelector(".controls output");
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const [X0, Y0, W] = [-810, -315, 1760];           // the drawing's viewBox
  const FROM = -768, TO = 900, SLOW = 25;
  const HIDE = [[730, -52, 92, 104], [752, -118, 16, 236], [505, -22, 80, 40]];   // hub, blades, airspeed display
  const prof = JSON.parse(el.dataset.profile);

  // Half-height of the tunnel at x, and how fast the air is there as a share of the test speed.
  const half = (x) => {
    if (x <= -420) return 250;
    if (x >= 0) return x < 540 ? 100 : Math.min(124.5, 100 + (x - 540) * 24.5 / 120);
    let i = prof.findIndex((p) => p[0] >= x);
    if (i < 1) i = 1;
    const [a, b] = [prof[i - 1], prof[i]];
    return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]);
  };
  const share = (x) => {
    if (x >= 660) return 40000 / (Math.PI * 124.5 ** 2);
    return (100 / half(x)) ** 2;                    // square duct: same air, smaller hole, faster
  };
  // Time to reach each x at 1 mm/s in the test section, so streaks speed up as the duct narrows.
  const T = [], N = 600;
  let sum = 0;
  for (let i = 0; i <= N; i++) {
    const x = FROM + (TO - FROM) * i / N;
    T.push(sum);
    sum += (TO - FROM) / N / share(x);
  }
  const at = (t) => {
    let lo = 0, hi = N;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; T[m] <= t ? lo = m : hi = m; }
    return FROM + (TO - FROM) * (lo + (t - T[lo]) / (T[hi] - T[lo])) / N;
  };

  const lines = [];
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = -5; k <= 5; k++) for (let n = 0; n < 7; n++) lines.push({ y: k * 44, t: (n + rnd() * 0.8) / 7 * sum });

  const SPEED = { 0: 0, 1: 6, 2: 8, 3: 10 };
  const WORDS = {
    0: "Fan off. Take readings back to zero now.",
    1: "Test section: about 6 m/s (our estimate). Inlet: about 1 m/s. Best for smoke.",
    2: "Test section: not measured yet, drawn here at 8 m/s.",
    3: "Test section: about 10 m/s. Inlet: about 1.6 m/s.",
  };
  let target = 10, now = 0, last = 0, moved = 0, seen = true, frame = 0;

  function draw() {
    const w = canvas.clientWidth, h = canvas.clientHeight, d = Math.min(devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * d)) { canvas.width = Math.round(w * d); canvas.height = Math.round(h * d); }
    const k = canvas.width / W;
    ctx.setTransform(k, 0, 0, k, -X0 * k, -Y0 * k);
    ctx.clearRect(X0, Y0, W, 700);
    ctx.lineCap = "round";
    ctx.lineWidth = Math.max(3.2, 1.3 / (k / d));
    ctx.strokeStyle = "rgba(255,255,255,.92)";
    if (now < 0.05) return;
    const len = now * 1000 / SLOW * 0.3;            // each streak is 0.3 s of travel
    for (const p of lines) {
      const t = (p.t + moved) % sum;
      if (t + len > sum) continue;
      ctx.beginPath();
      for (let i = 0; i <= 8; i++) {
        const x = at(t + len * i / 8);
        const y = p.y * half(x) / 250;
        i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.stroke();
    }
    for (const r of HIDE) ctx.clearRect(...r);
  }
  function tick(ms) {
    frame = 0;
    const dt = Math.min(0.05, (ms - last) / 1000 || 0);
    last = ms;
    now += (target - now) * Math.min(1, dt * 1.8);
    if (Math.abs(target - now) < 0.02) now = target;
    moved = (moved + dt * now * 1000 / SLOW) % sum;
    draw();
    if (seen && !still.matches && (now > 0 || target > 0)) go();
  }
  const go = () => { if (!frame) frame = requestAnimationFrame(tick); };
  function set(v) {
    target = SPEED[v];
    readout.textContent = WORDS[v];
    if (still.matches) { now = target; draw(); } else go();
  }
  document.querySelectorAll(".controls input").forEach((i) => i.addEventListener("change", () => set(i.value)));
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) { last = performance.now(); still.matches ? draw() : go(); } }).observe(el);
  addEventListener("resize", draw);
  set(document.querySelector(".controls input:checked").value);
}
