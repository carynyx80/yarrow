import * as k from "./kit.js";
const tl = await (await fetch("./timeline.json")).json();
await Promise.all([`400 40px "Instrument Serif"`, `italic 400 40px "Instrument Serif"`, `500 40px "Plus Jakarta Sans"`, `500 40px "JetBrains Mono"`].map((f) => document.fonts.load(f)));
await document.fonts.ready;
const host = document.getElementById("scenes");
const only = new URLSearchParams(location.search).get("only"); // preview a single scene
const scenes = [];
for (const [i, s] of tl.scenes.entries()) {
  const root = k.div({}, host); root.className = "scene"; root.dataset.id = s.id;
  let mod = null;
  if (!only || only === s.id) {
    try { mod = (await import(`./scenes/${s.file}`)).default; }
    catch (e) { console.warn("scene missing", s.id, String(e)); }
  }
  if (mod) { root.style.display = "block"; await mod.mount(root, k, s); root.style.display = "none"; } // visible while mounting so text can be measured
  else { k.div({ position: "absolute", left: "96px", top: "96px", font: "500 28px 'JetBrains Mono'", color: "#7C7A74" }, root, `[${s.id}] ${s.label} — not built`); }
  scenes.push({ ...s, i, root, mod });
}

// static film grain, seeded; offset changes per frame deterministically
const g = document.getElementById("grain"), gx = g.getContext("2d"), img = gx.createImageData(512, 512), r = k.rng(7);
for (let i = 0; i < img.data.length; i += 4) { const v = r() * 255; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255; }
gx.putImageData(img, 0, 0);
g.style.width = "2048px"; g.style.height = "2048px"; g.style.imageRendering = "pixelated";
const glow = document.getElementById("glow"), chapter = document.getElementById("chapter"), bar = document.querySelector("#bar i"), barBox = document.getElementById("bar");

window.render = (t) => {
  const f = Math.round(t * tl.fps), gr = k.rng(f + 11);
  g.style.transform = `translate(${-Math.floor(gr() * 64)}px, ${-Math.floor(gr() * 64)}px)`;
  // slow ambient glow drifting behind everything
  const gx_ = 50 + Math.sin(t * 0.21) * 18, gy_ = 42 + Math.cos(t * 0.17) * 10;
  glow.style.background = `radial-gradient(900px 640px at ${gx_}% ${gy_}%, rgba(201,185,154,.07), rgba(201,185,154,0) 70%)`;
  let active = null;
  for (const s of scenes) {
    const on = t >= s.start && t < s.start + s.dur;
    s.root.style.display = on ? "block" : "none";
    if (on) { active = s; if (s.mod) s.mod.update(t - s.start, k, s); }
  }
  // chapter indicator + progress bar for the middle scenes only
  const mid = active && active.i > 0 && active.i < scenes.length - 1;
  const lt = active ? t - active.start : 0;
  const o = mid ? Math.min(k.seg(lt, 0.3, 0.9), 1 - k.seg(lt, active.dur - 0.6, active.dur - 0.2)) : 0;
  chapter.style.opacity = o.toFixed(3); barBox.style.opacity = (o * 0.9).toFixed(3);
  if (active) chapter.innerHTML = `<b>${String(active.i).padStart(2, "0")}</b> &nbsp;/&nbsp; 06 &nbsp;&nbsp; ${active.label}`;
  const a = tl.scenes[1].start, b = tl.scenes[tl.scenes.length - 1].start;
  bar.style.width = `${(k.clamp((t - a) / (b - a)) * 100).toFixed(3)}%`;
};
await document.fonts.ready;
window.render(0);
window.__ready = true;

// ?embed=1 — used by the website's scroll story: fit the 1920×1080 stage to the frame, take t from the parent page.
if (new URLSearchParams(location.search).get("embed")) {
  document.documentElement.style.overflow = "hidden";
  const stage = document.getElementById("stage");
  stage.style.transformOrigin = "0 0";
  const fit = () => { stage.style.transform = `scale(${innerWidth / 1920})`; };
  fit(); addEventListener("resize", fit);
  let want = 0, raf = 0;
  addEventListener("message", (e) => {
    if (e.origin !== location.origin || typeof e.data?.storyT !== "number") return;
    want = Math.max(0, Math.min(tl.duration ?? 68.4, e.data.storyT));
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; window.render(want); });
  });
  parent.postMessage({ storyReady: true }, location.origin);
}
