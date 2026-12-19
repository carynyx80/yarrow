// Yarrow motion kit: deterministic helpers shared by every scene.
// RULES: no Date, no Math.random, no CSS transitions/animations, no requestAnimationFrame.
// Every visual property must be a pure function of time t.

export const W = 1920, H = 1080, FPS = 30;
export const BPM = 120, BEAT = 60 / BPM, BAR = BEAT * 4; // beat 0.5s, bar 2.0s

// Raycast-style dark palette, same values as the website (packages/shared/src/brand.ts).
export const C = {
  bg: "#070708", surface: "#0E0E10", raised: "#151517", overlay: "#1C1C1F",
  line: "#1F1F23", lineStrong: "#2F2F35",
  text: "#FFFFFF", muted: "#9C9C9D", faint: "#6B6B70",
  accent: "#FF6363", accentStrong: "#FF8585", accentDeep: "#E5484D",
  safe: "#59D499", warn: "#FFC531", danger: "#FF4F4F", info: "#56C2FF", violet: "#A78BFA",
};
export const F = {
  display: "'Plus Jakarta Sans', sans-serif", // weight 600-700, tight tracking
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

// ---------- brand mark ----------
/** The Yarrow logo: one filled path in a 100x100 box (flower of four petals, curved stem, one leaf). */
export const LOGO = "M 42.07 3.43 C 39.21 3.81 37.05 4.96 35.46 6.94 C 34.1 8.62 33.57 11.31 34.09 13.84 C 34.46 15.6 34.42 15.63 33.24 14.49 C 28.58 10 21.96 8.97 16.92 11.94 C 11.34 15.23 10.3 22.16 14.71 26.64 C 15.2 27.15 15 27.37 14.2 27.19 C 9.33 26.1 2.11 30.42 0.75 35.24 C 0.69 35.47 0.52 36.03 0.38 36.48 C 0.04 37.61 -0.01 40.96 0.3 42.11 C 1.28 45.76 3.72 49.49 6.09 50.97 C 8.47 52.46 10.26 53.15 13.05 53.66 C 15.19 54.05 15.89 54.15 17.03 54.22 C 17.7 54.27 18.49 54.34 18.79 54.38 C 19.09 54.41 19.69 54.45 20.12 54.45 C 20.55 54.45 21.45 54.51 22.13 54.57 C 22.81 54.63 24.04 54.72 24.85 54.76 C 25.67 54.81 26.49 54.88 26.67 54.92 C 26.86 54.96 27.45 55.03 27.98 55.08 C 28.51 55.12 29.14 55.21 29.37 55.27 C 29.61 55.34 29.92 55.39 30.07 55.39 C 30.22 55.39 30.63 55.46 30.97 55.54 C 31.32 55.62 31.92 55.75 32.3 55.82 C 32.69 55.89 33.51 56.11 34.11 56.3 C 34.72 56.49 35.28 56.64 35.35 56.64 C 35.42 56.64 36.12 56.89 36.9 57.2 C 43.14 59.68 47.59 63.64 49.97 68.83 C 50.51 70.01 51.41 72.69 51.41 73.12 C 51.41 73.23 51.48 73.6 51.56 73.95 C 51.65 74.29 51.72 74.78 51.72 75.04 C 51.72 75.3 51.77 75.82 51.83 76.21 C 51.97 77.03 51.99 79.3 51.87 79.93 C 51.83 80.16 51.76 80.73 51.72 81.19 C 51.65 82.02 51.52 82.79 51.27 83.83 C 51.21 84.11 51.11 84.56 51.05 84.83 C 50.91 85.48 50.44 87.04 50.1 88.01 C 49.84 88.75 49.59 89.36 48.95 90.86 C 48.42 92.08 46.8 95.08 46.12 96.09 C 45.91 96.38 45.89 96.66 46.04 96.79 C 46.24 96.95 52.14 96.92 52.4 96.75 C 53.61 95.96 56.11 90.18 56.87 86.41 C 56.97 85.96 57.11 85.27 57.19 84.88 C 57.33 84.21 57.41 83.57 57.59 81.8 C 57.72 80.51 57.64 75.84 57.47 74.92 C 57.4 74.51 57.27 73.76 57.18 73.24 C 56.97 71.99 56.94 71.85 56.62 70.62 C 56.22 69.12 55.43 66.94 55.11 66.45 C 55.05 66.36 54.9 66.02 54.77 65.7 C 54.53 65.12 54.42 64.93 53.39 63.2 C 52.25 61.28 50.79 59.25 48.65 56.61 C 46.61 54.1 41.88 49.37 39.44 47.41 C 38.96 47.01 38.22 46.4 37.8 46.06 C 36.91 45.31 35.9 44.53 34.73 43.69 C 34.25 43.36 33.62 42.9 33.32 42.68 C 32.68 42.21 31.18 41.27 28.38 39.59 C 26.81 38.65 22.51 36.58 20.51 35.8 C 18.89 35.18 16.07 34.22 15.47 34.1 C 15.14 34.03 14.61 33.77 14.61 33.68 C 14.61 33.49 16.12 33.52 17.46 33.75 C 17.72 33.79 18.09 33.83 18.28 33.83 C 18.47 33.83 18.9 33.9 19.22 33.98 C 19.54 34.07 19.9 34.14 20.02 34.14 C 20.3 34.14 21.78 34.52 23.2 34.95 C 28.24 36.48 32.96 38.88 37.42 42.18 C 39.37 43.62 40.86 44.91 42.83 46.87 C 45.23 49.26 45.28 49.26 44.71 46.91 C 44.65 46.66 44.57 46.08 44.53 45.62 C 44.49 45.17 44.4 44.47 44.33 44.05 C 44.16 43.02 44.21 37.38 44.4 36.52 C 44.47 36.22 44.53 35.84 44.53 35.66 C 44.53 35.49 44.6 35.04 44.68 34.65 C 44.83 33.96 44.87 33.75 45.12 32.62 C 45.39 31.41 46.45 28.38 46.92 27.5 C 46.97 27.39 47.26 26.83 47.54 26.25 C 48.03 25.27 48.24 24.92 49.34 23.24 C 50.69 21.2 51.44 20.72 50.94 22.23 C 50.53 23.44 50.05 25.41 49.8 26.88 C 49.75 27.2 49.67 27.67 49.62 27.93 C 49.35 29.44 49.15 33.45 49.28 34.91 C 49.65 39.03 50.45 42.68 51.72 46.05 C 51.9 46.53 52.15 47.18 52.26 47.5 C 52.57 48.33 52.77 48.81 53.24 49.88 C 54.72 53.2 54.54 53.13 56 50.94 C 57.23 49.09 59.8 46.07 61.01 45.05 C 61.21 44.88 61.38 44.73 61.41 44.7 C 62.11 43.79 67.08 40.03 68.95 38.99 C 69.2 38.84 69.71 38.54 70.08 38.32 C 72.22 37.01 75.61 35.41 78.32 34.4 C 78.84 34.21 79.53 33.95 79.87 33.82 C 81.02 33.39 81.28 33.6 80.35 34.22 C 79.84 34.57 78.72 35.33 77.89 35.9 C 77.53 36.15 77.03 36.52 76.8 36.72 C 76.56 36.92 76.18 37.21 75.95 37.37 C 74.23 38.59 71.01 41.68 68.7 44.34 C 66.66 46.69 64.07 50.86 63.15 53.27 C 62.55 54.85 62.15 56.19 61.89 57.46 C 61.31 60.31 61.41 61.21 62.19 60.06 C 64.85 56.11 69.07 53.4 74.8 51.97 C 76.53 51.53 77.44 51.33 77.62 51.33 C 77.7 51.33 78.09 51.26 78.48 51.18 C 78.86 51.09 79.62 50.95 80.16 50.86 C 80.69 50.77 81.38 50.65 81.68 50.58 C 81.98 50.52 82.4 50.45 82.62 50.43 C 83.18 50.37 84.7 50.09 85.39 49.92 C 85.71 49.85 86.33 49.7 86.76 49.61 C 92.92 48.22 96.72 45.5 98.96 40.86 C 99.39 39.97 99.58 39.44 99.98 37.97 C 100.2 37.14 100.21 34.3 100 33.25 C 98.73 27.1 93.01 22.69 86.94 23.19 C 85.11 23.34 82.77 24.16 81.56 25.08 C 80.81 25.65 80.73 25.4 81.27 24.24 C 83.54 19.39 82.2 13.63 78.04 10.43 C 75.8 8.7 71.68 7.62 69.06 8.09 C 68.7 8.15 68.22 8.2 68 8.2 C 67.76 8.2 67.18 8.33 66.56 8.52 C 65.99 8.69 65.49 8.83 65.45 8.83 C 65.32 8.83 63.57 9.63 63.03 9.94 C 60.63 11.3 58.35 13.71 57.07 16.25 C 56.53 17.32 56.41 17.12 56.41 15.22 C 56.4 7.96 49.67 2.42 42.07 3.43 M 15.04 61.72 C 14.82 61.75 14.3 61.82 13.87 61.87 C 12.04 62.08 10.91 62.25 9.69 62.48 C 7.66 62.86 7.6 63 8.72 64.43 C 12.28 68.93 16.11 71.6 20.61 72.73 C 22.25 73.14 22.49 73.19 22.97 73.24 C 23.25 73.27 23.6 73.33 23.75 73.37 C 23.9 73.41 24.74 73.49 25.62 73.56 C 26.51 73.62 27.31 73.69 27.42 73.71 C 27.53 73.73 28.99 73.79 30.66 73.83 C 32.34 73.87 33.93 73.94 34.19 73.98 C 34.46 74.03 35.09 74.1 35.6 74.13 C 36.65 74.21 37.78 74.39 38.75 74.62 C 42.18 75.45 44.23 76.47 46.79 78.61 C 48.2 79.79 48.18 79.32 46.69 76.86 C 46.51 76.57 46.17 76.01 45.94 75.62 C 45.53 74.94 44.73 73.84 43.78 72.64 C 39.81 67.64 33.64 63.91 26.88 62.43 C 25.57 62.15 24.37 61.96 23.32 61.88 C 22.76 61.83 22.09 61.76 21.84 61.72 C 21.31 61.63 15.64 61.63 15.04 61.72";
let logoN = 0;
/**
 * Animatable logo inside an SVG parent, centred at (x, y), `size` px tall.
 * update(grow, o = 1): grow 0..1 reveals it from the stem up (clip), with a slight scale settle.
 */
export function logo(parent, { x, y, size = 300, color = C.accent }) {
  const id = `logoclip${++logoN}`;
  const s = size / 100;
  const g = svg("g", { transform: `translate(${x - size / 2} ${y - size / 2}) scale(${s})` }, parent);
  const cp = svg("clipPath", { id }, g);
  const r = svg("rect", { x: -5, y: 105, width: 110, height: 0 }, cp);
  const inner = svg("g", { "clip-path": `url(#${id})` }, g);
  const path = svg("path", { d: LOGO, fill: color, "fill-rule": "evenodd" }, inner);
  function update(grow = 1, o = 1) {
    const p = clamp(grow), e = ease.inOutCubic(p);
    set(r, { y: (105 - 110 * e).toFixed(2), height: (110 * e).toFixed(2) });
    const sc = 0.94 + 0.06 * ease.outBack(seg(p, 0.55, 1), 2);
    inner.setAttribute("transform", `translate(50 100) scale(${sc.toFixed(4)}) translate(-50 -100)`);
    g.setAttribute("opacity", clamp(o).toFixed(3));
  }
  update(0);
  return { g, path, update };
}

// ---------- shared surfaces (defs live in film.html: #glassFill, #glassStroke, #coralFade, #beamGrad) ----------
/** Glass card: dark translucent gradient fill, hairline border that is brighter at the top. */
export function glass(parent, { x, y, w, h, r = 20 }) {
  const g = svg("g", {}, parent);
  svg("rect", { x, y, width: w, height: h, rx: r, fill: "url(#glassFill)" }, g);
  svg("rect", { x: x + 0.5, y: y + 0.5, width: w - 1, height: h - 1, rx: r - 0.5, fill: "none", stroke: "url(#glassStroke)", "stroke-width": 1.2 }, g);
  return g;
}
/**
 * Keycap (HTML, Raycast style). Returns { el, update(press) }: press 0..1 pushes it down and lights it.
 */
export function keycap(parent, label, { x, y, w = 96, h = 96, size = 40, font = F.ui, weight = 600 }) {
  const el = div({ position: "absolute", left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px`, borderRadius: `${Math.round(h * 0.22)}px`,
    display: "flex", alignItems: "center", justifyContent: "center", font: `${weight} ${size}px ${font}`, color: C.text,
    background: "linear-gradient(180deg, #2A2A2F 0%, #18181B 100%)", border: "1px solid #35353C", boxSizing: "border-box",
    boxShadow: "0 1px 0 rgba(255,255,255,.12) inset, 0 -3px 0 rgba(0,0,0,.45) inset, 0 10px 24px rgba(0,0,0,.5)" }, parent, label);
  function update(press = 0) {
    const p = clamp(press);
    el.style.transform = `translateY(${(p * 4).toFixed(2)}px)`;
    el.style.color = p > 0.5 ? C.accentStrong : C.text;
    el.style.boxShadow = `0 1px 0 rgba(255,255,255,${(0.12 - p * 0.06).toFixed(3)}) inset, 0 -${(3 - p * 2).toFixed(2)}px 0 rgba(0,0,0,.45) inset, 0 ${(10 - p * 6).toFixed(1)}px 24px rgba(0,0,0,.5), 0 0 ${(p * 40).toFixed(1)}px rgba(255,99,99,${(p * 0.45).toFixed(3)})`;
  }
  update(0);
  return { el, update };
}
/**
 * Diagonal light beams (the website hero). Group of `count` rotated slats. update(t, o) drifts them.
 */
export function beams(parent, { x = 1150, y = -200, count = 13, angle = 24, width = 46, gap = 30, height = 2600, o = 1 }) {
  const g = svg("g", {}, parent);
  const slats = Array.from({ length: count }, (_, i) =>
    svg("rect", { x: i * (width + gap), y: -700, width, height, rx: width / 2, fill: "url(#beamGrad)", opacity: (0.35 + 0.05 * i).toFixed(3) }, g));
  function update(t, oo = 1) {
    g.setAttribute("transform", `translate(${x + Math.sin(t * 0.35) * 24} ${y}) rotate(${angle})`);
    g.setAttribute("opacity", clamp(oo * o).toFixed(3));
    slats.forEach((el, i) => el.setAttribute("y", (-700 + Math.sin(t * 0.6 + i * 0.7) * 40).toFixed(1)));
  }
  update(0);
  return { g, update };
}

// ---------- text ----------
/**
 * Word-by-word reveal text block. Returns update(t) — call with seconds since reveal start.
 * Each word rises 18px, unblurs and fades in, staggered by `stagger`.
 */
export function words(parent, text, { x, y, size = 64, font = F.display, color = C.text, weight = 650, stagger = 0.07, dur = 0.7, maxWidth = 1500, align = "left", italicWords = [], accentWords = [], letterSpacing = "-0.035em", lineHeight = 1.05 }) {
  const box = div({ position: "absolute", left: `${x}px`, top: `${y}px`, width: `${maxWidth}px`, font: `${weight} ${size}px/${lineHeight} ${font}`, color, letterSpacing, textAlign: align, transform: align === "center" ? `translateX(-50%)` : "" }, parent);
  const spans = text.split(" ").map((w, i, arr) => {
    const s = document.createElement("span");
    s.textContent = w + (i < arr.length - 1 ? " " : "");
    s.style.display = "inline-block"; s.style.whiteSpace = "pre";
    if ([...accentWords, ...italicWords].includes(w.replace(/[.,!?]/g, ""))) { s.style.color = C.accent; }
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
export function eyebrow(parent, text, { x, y, color = C.accent, size = 24 }) {
  return div({ position: "absolute", left: `${x}px`, top: `${y}px`, font: `600 ${size}px ${F.ui}`, letterSpacing: "-0.005em", color, whiteSpace: "nowrap" }, parent, text);
}
/** plain positioned text (svg text) */
export function stext(parent, str, { x, y, size = 22, font = F.ui, color = C.muted, anchor = "start", weight = 500, ls = 0 }) {
  const el = svg("text", { x, y, "font-size": size, "font-family": font, fill: color, "text-anchor": anchor, "font-weight": weight, "letter-spacing": ls }, parent);
  el.textContent = str; return el;
}
/** rounded card (svg) */
export function card(parent, { x, y, w, h, r = 20, fill = C.surface, stroke = C.line, sw = 1.2 }) {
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
