// Yarrow motion kit: deterministic helpers shared by every scene.
// RULES: no Date, no Math.random, no CSS transitions/animations, no requestAnimationFrame.
// Every visual property must be a pure function of time t.

export const W = 1920, H = 1080, FPS = 30;
export const BPM = 100, BEAT = 60 / BPM, BAR = BEAT * 4;

export const C = {
  bg: "#0B0B0D", surface: "#121215", raised: "#19191D", overlay: "#202026",
  line: "#2A2A31", lineStrong: "#3A3A44",
  text: "#F4F1EA", muted: "#A19E97", faint: "#7C7A74",
  accent: "#C9B99A", accentStrong: "#E2D4B7",
  safe: "#7FB89A", warn: "#E0A458", danger: "#E0604F", info: "#8FA8C8",
};
export const F = {
  display: "'Instrument Serif', serif",
  ui: "'Plus Jakarta Sans', sans-serif",
  mono: "'JetBrains Mono', monospace",
};

// ---------- math ----------
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, p) => a + (b - a) * p;
/** progress 0..1 of t across [a, b] */
export const seg = (t, a, b) => clamp((t - a) / (b - a));
export const ease = {
  linear: (p) => p,
  inQuad: (p) => p * p,
  outQuad: (p) => 1 - (1 - p) * (1 - p),
  inOutQuad: (p) => (p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2),
  inCubic: (p) => p * p * p,
  outCubic: (p) => 1 - Math.pow(1 - p, 3),
  inOutCubic: (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2),
  outQuart: (p) => 1 - Math.pow(1 - p, 4),
  outExpo: (p) => (p >= 1 ? 1 : 1 - Math.pow(2, -10 * p)),
  inExpo: (p) => (p <= 0 ? 0 : Math.pow(2, 10 * p - 10)),
  inOutExpo: (p) => p <= 0 ? 0 : p >= 1 ? 1 : p < 0.5 ? Math.pow(2, 20 * p - 10) / 2 : (2 - Math.pow(2, -20 * p + 10)) / 2,
  outBack: (p, s = 1.70158) => 1 + (s + 1) * Math.pow(p - 1, 3) + s * Math.pow(p - 1, 2),
  /** damped spring settle, overshoots once */
  spring: (p, k = 7, d = 5) => (p >= 1 ? 1 : 1 - Math.exp(-d * p) * Math.cos(k * p)),
};
/** eased progress over [a, a+d] */
export const tw = (t, a, d, fn = ease.outCubic) => fn(seg(t, a, a + d));
/** fade in over [a, a+din], out over [b-dout, b] */
export const window_ = (t, a, b, din = 0.4, dout = 0.4) => Math.min(tw(t, a, din, ease.outCubic), 1 - tw(t, b - dout, dout, ease.inCubic));
/** seeded RNG (mulberry32) */
export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ---------- DOM ----------
const NS = "http://www.w3.org/2000/svg";
/** create SVG element: svg("circle", {cx, cy, r, fill}, parent) */
export function svg(tag, attrs = {}, parent) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (parent) parent.appendChild(el);
  return el;
}
/** create HTML element with inline style object */
export function div(style = {}, parent, text) {
  const el = document.createElement("div");
  Object.assign(el.style, style);
  if (text != null) el.textContent = text;
  if (parent) parent.appendChild(el);
  return el;
}
export const set = (el, attrs) => { for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); return el; };
export const css = (el, style) => { Object.assign(el.style, style); return el; };
/** full-frame SVG layer in a scene root */
export const layer = (root) => svg("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, style: "position:absolute;inset:0;overflow:visible" }, root);

// ---------- brand geometry (64x64 mark space, same as the app logo) ----------
export const MARK = {
  stem: { x: 32, top: 30, bottom: 59 },
  branchFrom: { x: 32, y: 36 },
  florets: [
    { x: 12.2, y: 26.2, r: 5.3, o: 0.78 }, { x: 21.8, y: 20.8, r: 5.8, o: 0.9 }, { x: 32, y: 18.4, r: 6, o: 1 },
    { x: 42.2, y: 20.8, r: 5.8, o: 0.9 }, { x: 51.8, y: 26.2, r: 5.3, o: 0.78 },
    { x: 17, y: 13.6, r: 4.1, o: 0.62 }, { x: 27, y: 9.4, r: 4.3, o: 0.72 }, { x: 37, y: 9.4, r: 4.3, o: 0.72 }, { x: 47, y: 13.6, r: 4.1, o: 0.62 },
  ],
  leaf: "M32 51 C 27 48, 22 46.5, 16 47 M24.5 47.6 L22.4 44.2 M28.4 49.2 L27 45.6 M20.4 47.1 L17.8 44.4",
};
/**
 * Build an animatable yarrow mark inside an SVG parent. Returns update(p) where
 * p.stem, p.branches, p.leaf, p.florets are 0..1 growth values (florets staggered internally).
 */
export function yarrow(parent, { x, y, scale = 4, color = C.accent }) {
  const g = svg("g", { transform: `translate(${x} ${y}) scale(${scale}) translate(-32 -34)` }, parent);
  const stem = svg("line", { x1: 32, y1: MARK.stem.bottom, x2: 32, y2: MARK.stem.bottom, stroke: color, "stroke-width": 3, "stroke-linecap": "round" }, g);
  const leaf = svg("path", { d: MARK.leaf, stroke: color, "stroke-width": 2.2, "stroke-linecap": "round", "stroke-opacity": 0.7, fill: "none", pathLength: 1, "stroke-dasharray": "1 1", "stroke-dashoffset": 1 }, g);
  const branches = MARK.florets.slice(0, 5).map((f) => svg("line", { x1: 32, y1: 36, x2: 32, y2: 36, stroke: color, "stroke-width": 2, "stroke-linecap": "round", "stroke-opacity": 0.75 }, g));
  const florets = MARK.florets.map((f) => svg("circle", { cx: f.x, cy: f.y, r: 0, fill: color, "fill-opacity": f.o }, g));
  function update({ stem: s = 1, leaf: l = 1, branches: b = 1, florets: fl = 1 } = {}) {
    set(stem, { y2: lerp(MARK.stem.bottom, MARK.stem.top, ease.outCubic(clamp(s))), opacity: s > 0.001 ? 1 : 0 });
    set(leaf, { "stroke-dashoffset": 1 - clamp(l), opacity: l > 0.001 ? 1 : 0 });
    branches.forEach((el, i) => { const f = MARK.florets[i]; const p = ease.outCubic(seg(b, i * 0.08, i * 0.08 + 0.6)); set(el, { x2: lerp(32, f.x, p), y2: lerp(36, f.y, p), opacity: p > 0.001 ? 1 : 0 }); });
    florets.forEach((el, i) => { const p = seg(fl, i * 0.09, i * 0.09 + 0.28); set(el, { r: MARK.florets[i].r * clamp(ease.outBack(p, 2.2), 0, 1.3) }); });
  }
  update({ stem: 0, leaf: 0, branches: 0, florets: 0 });
  return { g, update };
}

// ---------- text ----------
/**
 * Word-by-word reveal text block. Returns update(t) — call with seconds since reveal start.
 * Each word rises 18px, unblurs and fades in, staggered by `stagger`.
 */
export function words(parent, text, { x, y, size = 64, font = F.display, color = C.text, weight = 400, stagger = 0.07, dur = 0.7, maxWidth = 1500, align = "left", italicWords = [], letterSpacing = "-0.01em", lineHeight = 1.05 }) {
  const box = div({ position: "absolute", left: `${x}px`, top: `${y}px`, width: `${maxWidth}px`, font: `${weight} ${size}px/${lineHeight} ${font}`, color, letterSpacing, textAlign: align, transform: align === "center" ? `translateX(-50%)` : "" }, parent);
  const spans = text.split(" ").map((w, i, arr) => {
    const s = document.createElement("span");
    s.textContent = w + (i < arr.length - 1 ? " " : "");
    s.style.display = "inline-block"; s.style.whiteSpace = "pre";
    if (italicWords.includes(w.replace(/[.,]/g, ""))) { s.style.fontStyle = "italic"; s.style.color = C.accent; }
    box.appendChild(s); return s;
  });
  function update(t, out = 0) {
    spans.forEach((s, i) => {
      const p = ease.outCubic(seg(t, i * stagger, i * stagger + dur));
      const o = p * (1 - out);
      s.style.opacity = o.toFixed(3);
      s.style.transform = `translateY(${((1 - p) * 18 - out * 10).toFixed(2)}px)`;
      s.style.filter = p < 1 ? `blur(${((1 - p) * 8).toFixed(2)}px)` : "none";
    });
  }
  update(-1);
  return { box, update };
}
/** small uppercase mono label */
export function eyebrow(parent, text, { x, y, color = C.muted, size = 20 }) {
  return div({ position: "absolute", left: `${x}px`, top: `${y}px`, font: `600 ${size}px ${F.mono}`, letterSpacing: "0.22em", textTransform: "uppercase", color, whiteSpace: "nowrap" }, parent, text);
}
/** plain positioned text (svg text) */
export function stext(parent, str, { x, y, size = 22, font = F.ui, color = C.muted, anchor = "start", weight = 500, ls = 0 }) {
  const el = svg("text", { x, y, "font-size": size, "font-family": font, fill: color, "text-anchor": anchor, "font-weight": weight, "letter-spacing": ls }, parent);
  el.textContent = str; return el;
}
/** rounded card (svg) */
export function card(parent, { x, y, w, h, r = 22, fill = C.surface, stroke = C.lineStrong, sw = 1.5 }) {
  return svg("rect", { x, y, width: w, height: h, rx: r, fill, stroke, "stroke-width": sw }, parent);
}
/** set opacity+transform on a svg group cheaply */
export function place(el, { x = 0, y = 0, s = 1, r = 0, o = 1, ox = 0, oy = 0 }) {
  el.setAttribute("transform", `translate(${x} ${y}) translate(${ox} ${oy}) rotate(${r}) scale(${s}) translate(${-ox} ${-oy})`);
  el.setAttribute("opacity", clamp(o).toFixed(3));
}
/** typewriter: visible substring of str at progress p */
export const typed = (str, p) => str.slice(0, Math.round(clamp(p) * str.length));
/** stroke draw: set pathLength=1 and dasharray 1 1, then dashoffset 1-p */
/** (round caps are hidden while p == 0 so undrawn strokes don't leave dots) */
export function drawable(el) {
  el.setAttribute("pathLength", 1); el.setAttribute("stroke-dasharray", "1 1"); el.setAttribute("stroke-dashoffset", 1); el.setAttribute("visibility", "hidden");
  return (p) => { el.setAttribute("stroke-dashoffset", (1 - clamp(p)).toFixed(4)); el.setAttribute("visibility", p > 0.0005 ? "visible" : "hidden"); };
}
