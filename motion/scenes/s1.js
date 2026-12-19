// s1 — Cold open: a single dot grows into the yarrow mark, then the wordmark and tagline.
// Local time t = seconds since scene start (scene starts at global 0.0, lasts 7.2s).
let L;
export default {
  async mount(root, k) {
    const { svg, layer, yarrow, words, C, W } = k;
    const s = layer(root);
    const defs = svg("defs", {}, s);
    const rg = svg("radialGradient", { id: "s1glow" }, defs);
    svg("stop", { offset: "0", "stop-color": C.accent, "stop-opacity": 0.35 }, rg);
    svg("stop", { offset: "1", "stop-color": C.accent, "stop-opacity": 0 }, rg);
    const all = svg("g", {}, s);
    const glow = svg("circle", { cx: 960, cy: 470, r: 380, fill: "url(#s1glow)", opacity: 0 }, all);
    const markG = svg("g", {}, all);
    const ring = svg("circle", { cx: 960, cy: 470, r: 250, fill: "none", stroke: C.accent, "stroke-opacity": 0.4, "stroke-width": 1.5 }, markG);
    const drawRing = k.drawable(ring);
    const ticks = Array.from({ length: 48 }, (_, i) => {
      const a = (i / 48) * Math.PI * 2 - Math.PI / 2, r1 = 262, r2 = i % 4 === 0 ? 286 : 274;
      return svg("line", { x1: 960 + Math.cos(a) * r1, y1: 470 + Math.sin(a) * r1, x2: 960 + Math.cos(a) * r2, y2: 470 + Math.sin(a) * r2, stroke: C.accent, "stroke-opacity": i % 4 === 0 ? 0.6 : 0.3, "stroke-width": 1.5, opacity: 0 }, markG);
    });
    const plant = yarrow(markG, { x: 960, y: 470, scale: 6.2 });
    const dot = svg("circle", { cx: 960, cy: 470 + (59 - 34) * 6.2, r: 0, fill: C.accent }, markG);
    const word = svg("g", {}, all);
    const letters = "Yarrow".split("").map((ch, i) => {
      const el = svg("text", { x: 0, y: 0, "font-family": k.F.display, "font-size": 210, fill: C.text, "text-anchor": "middle" }, word);
      el.textContent = ch; return el;
    });
    // measure letter widths once fonts are ready, lay them out centred
    const widths = letters.map((el) => el.getComputedTextLength());
    const total = widths.reduce((a, b) => a + b, 0) - 6 * 3;
    let x = 960 - total / 2;
    const xs = widths.map((w) => { const c = x + w / 2; x += w - 3; return c; });
    const tagline = words(root, "Private cash. A vault that fights back.", { x: 960, y: 838, size: 44, font: k.F.ui, color: C.muted, weight: 400, align: "center", maxWidth: 1400, stagger: 0.06, letterSpacing: "0" });
    L = { all, glow, markG, drawRing, ticks, plant, dot, letters, xs, tagline };
  },
  update(t, k) {
    const { seg, tw, ease, lerp, set, place, clamp } = k;
    // 0.3 dot appears, holds, then becomes the stem base
    set(L.dot, { r: (6 * ease.outBack(seg(t, 0.3, 0.55), 3)) * (1 - seg(t, 0.9, 1.3)) });
    L.plant.update({ stem: tw(t, 0.6, 1.2, ease.inOutCubic), leaf: seg(t, 1.6, 2.4), branches: seg(t, 1.8, 2.4), florets: Math.max(0, (t - 2.4) * 0.9) });
    L.drawRing(tw(t, 2.3, 1.2, ease.inOutCubic));
    L.ticks.forEach((el, i) => el.setAttribute("opacity", tw(t, 2.5 + i * 0.012, 0.3).toFixed(3)));
    // 3.6 chime: glow flash, mark lifts and shrinks to make room for the wordmark
    const flash = tw(t, 3.55, 0.25) * (1 - tw(t, 3.8, 1.6, ease.outQuad));
    set(L.glow, { opacity: (0.35 * tw(t, 2.4, 1.0) + flash * 0.9).toFixed(3) });
    const lift = tw(t, 3.4, 1.0, ease.inOutCubic);
    place(L.markG, { x: 0, y: lerp(0, -175, lift), s: lerp(1, 0.52, lift), ox: 960, oy: 470 });
    // wordmark letters rise in, tracking tightens
    L.letters.forEach((el, i) => {
      const p = ease.outCubic(seg(t, 3.6 + i * 0.06, 4.4 + i * 0.06));
      set(el, { x: L.xs[i] + (i - 2.5) * 22 * (1 - p), y: 690 + 40 * (1 - p), opacity: p.toFixed(3) });
      el.style.filter = p < 1 ? `blur(${((1 - p) * 10).toFixed(2)}px)` : "none";
    });
    // outro: lift away
    const out = tw(t, 6.6, 0.6, ease.inCubic);
    L.tagline.update(t - 4.8, out);
    place(L.all, { y: -60 * out, o: 1 - out });
    L.all.style.filter = out > 0 ? `blur(${(out * 12).toFixed(2)}px)` : "none";
  },
};
