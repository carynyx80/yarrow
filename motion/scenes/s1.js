// s1 — Cold open (0.0–6.0). Beams sweep in, the logo grows from its stem, wordmark and line rise in, then lift away.
// Local time t = seconds since scene start.
let L;
export default {
  async mount(root, k) {
    const { svg, layer, logo, beams, words, C } = k;
    const s = layer(root);
    const all = svg("g", {}, s);
    const bm = beams(all, { x: 1180, y: -260, count: 13, angle: 24 });
    const bloom = svg("circle", { cx: 960, cy: 430, r: 420, fill: "url(#coralFade)", opacity: 0 }, all);
    const mark = logo(all, { x: 960, y: 430, size: 330 });
    const word = svg("text", { x: 960, y: 760, "text-anchor": "middle", "font-family": k.F.display, "font-weight": 700, "font-size": 150, "letter-spacing": "-6", fill: C.text, opacity: 0 }, all);
    word.textContent = "Yarrow";
    const line = words(root, "Private money that fights back.", { x: 960, y: 818, size: 46, weight: 500, color: C.muted, align: "center", maxWidth: 1400, letterSpacing: "-0.01em", accentWords: ["fights", "back"] });
    L = { all, bm, bloom, mark, word, line };
  },
  update(t, k) {
    const { tw, ease, set, place, lerp, seg } = k;
    // beams slide in from the right and fade up (0.0–1.4)
    const bin = tw(t, 0.0, 1.4, ease.outCubic);
    L.bm.update(t, 0.85 * bin);
    L.bm.g.setAttribute("transform", L.bm.g.getAttribute("transform").replace(/translate\(([-\d.]+)/, (m, x) => `translate(${(+x + (1 - bin) * 600).toFixed(1)}`));
    // logo grows 0.5–2.0 (bloom cue at 0.5, len 1.6)
    L.mark.update(tw(t, 0.5, 1.5, ease.linear));
    set(L.bloom, { opacity: (0.9 * tw(t, 1.2, 1.0) * (1 - 0.4 * tw(t, 2.6, 1.2))).toFixed(3) });
    // mark lifts and shrinks a little as the wordmark arrives (2.2–3.2)
    const lift = tw(t, 2.2, 1.0, ease.inOutCubic);
    L.mark.g.setAttribute("transform", `translate(${960 - 165 * lerp(1, 0.62, lift)} ${430 - 165 * lerp(1, 0.62, lift) - 70 * lift}) scale(${(3.3 * lerp(1, 0.62, lift)).toFixed(4)})`);
    // wordmark: rises, tracking tightens (2.4–3.3, impact at 2.5)
    const wp = tw(t, 2.4, 0.9, ease.outCubic);
    set(L.word, { y: (720 + 36 * (1 - wp)).toFixed(1), opacity: wp.toFixed(3), "letter-spacing": (-6 + 18 * (1 - wp)).toFixed(2) });
    L.word.style.filter = wp < 1 ? `blur(${((1 - wp) * 10).toFixed(2)}px)` : "none";
    // line (3.3) then lift everything away (5.4–6.0)
    const out = tw(t, 5.4, 0.55, ease.inCubic);
    L.line.update(t - 3.3, out);
    place(L.all, { y: -50 * out, o: 1 - out });
    L.all.style.filter = out > 0 ? `blur(${(out * 12).toFixed(2)}px)` : "none";
  },
};
