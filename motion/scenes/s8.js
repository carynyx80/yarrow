// s8 — Outro: bloom, wordmark, URL, footer, fade to black. Global 60.0–68.4 (local 0–8.4).
let L;
export default {
  async mount(root, k) {
    const { svg, layer, yarrow, words, C } = k;
    const s = layer(root);
    const defs = svg("defs", {}, s);
    const rg = svg("radialGradient", { id: "s8glow" }, defs);
    svg("stop", { offset: "0", "stop-color": C.accent, "stop-opacity": 0.3 }, rg);
    svg("stop", { offset: "1", "stop-color": C.accent, "stop-opacity": 0 }, rg);
    const glow = svg("circle", { cx: 960, cy: 300, r: 360, fill: "url(#s8glow)", opacity: 0 }, s);
    const plant = yarrow(s, { x: 960, y: 300, scale: 4.2 });
    const word = words(root, "Yarrow", { x: 960, y: 420, size: 190, align: "center", maxWidth: 1200, stagger: 0.05 });
    const tag = words(root, "Private cash. A vault that fights back.", { x: 960, y: 640, size: 42, font: k.F.ui, color: C.muted, align: "center", maxWidth: 1400, stagger: 0.05, letterSpacing: "0" });
    const url = svg("text", { x: 960, y: 790, "font-family": k.F.mono, "font-size": 46, fill: C.accent, "text-anchor": "middle", "letter-spacing": 2, "font-weight": 500 }, s);
    url.textContent = "www.yarrow.ink";
    const ul = svg("line", { x1: 780, y1: 816, x2: 1140, y2: 816, stroke: C.accent, "stroke-width": 2, "stroke-linecap": "round" }, s);
    const drawUl = k.drawable(ul);
    const foot = k.div({ position: "absolute", left: "0", right: "0", top: "930px", textAlign: "center", font: `500 18px ${k.F.mono}`, letterSpacing: "0.2em", textTransform: "uppercase", color: C.faint }, root, "Robinhood Chain  ·  Custodial  ·  Unaudited");
    const legal = k.div({ position: "absolute", left: "0", right: "0", top: "968px", textAlign: "center", font: `400 17px ${k.F.ui}`, color: C.faint }, root, "Yarrow is an independent project, not affiliated with Robinhood or any issuer.");
    const black = k.div({ position: "absolute", inset: "0", background: "#000", opacity: "0" }, root);
    L = { glow, plant, word, tag, url, drawUl, foot, legal, black };
  },
  update(t, k) {
    const { tw, seg, ease, set } = k;
    // fade-in from the previous scene, then bloom (pops at 60.2–60.6 global = 0.2–0.6 local)
    L.plant.update({ stem: tw(t, 0.0, 0.25, ease.outCubic), branches: seg(t, 0.05, 0.3), leaf: seg(t, 0.05, 0.4), florets: Math.max(0, (t - 0.2) * 2.0) });
    set(L.glow, { opacity: (tw(t, 0.6, 0.5) * (1 - 0.5 * tw(t, 1.4, 2))).toFixed(3) });
    L.word.update(t - 0.9);
    L.tag.update(t - 2.1);
    const u = tw(t, 3.0, 0.5);
    set(L.url, { opacity: u.toFixed(3), "letter-spacing": (2 + 10 * (1 - u)).toFixed(2) });
    L.drawUl(tw(t, 3.3, 0.8, ease.inOutCubic));
    const f = tw(t, 4.2, 0.6);
    L.foot.style.opacity = f.toFixed(3); L.legal.style.opacity = (f * 0.9).toFixed(3);
    L.black.style.opacity = tw(t, 6.4, 1.8, ease.inOutQuad).toFixed(3);
  },
};
