// s9 — End card (64.0–72.0). App icon pops in, line, URL pill, legal footer; fade to black by 72.0.
let L;
export default {
  async mount(root, k) {
    const { svg, layer, logo, words, div, C, beams } = k;
    const s = layer(root);
    const all = svg("g", {}, s);
    const bm = beams(all, { x: 1240, y: -320, count: 11, angle: 24 });
    const glow = svg("circle", { cx: 960, cy: 360, r: 360, fill: "url(#coralFade)", opacity: 0 }, all);
    const tile = svg("g", {}, all);
    svg("rect", { x: 860, y: 260, width: 200, height: 200, rx: 48, fill: "#0F0D0E", stroke: "rgba(255,255,255,.12)", "stroke-width": 1.5 }, tile);
    svg("rect", { x: 861, y: 261, width: 198, height: 198, rx: 47, fill: "none", stroke: "url(#glassStroke)", "stroke-width": 1 }, tile);
    const mark = logo(tile, { x: 960, y: 360, size: 132 });
    const line = words(root, "Private money that fights back.", { x: 960, y: 530, size: 92, weight: 700, align: "center", maxWidth: 1700, accentWords: ["fights", "back"] });
    const pill = div({ position: "absolute", left: "960px", top: "690px", transform: "translateX(-50%)", padding: "18px 34px", borderRadius: "999px", background: "#FFFFFF", color: "#070708", font: `600 34px ${k.F.ui}`, letterSpacing: "-0.01em", whiteSpace: "nowrap", opacity: 0 }, root, "www.yarrow.ink");
    const legal = div({ position: "absolute", left: "960px", top: "960px", transform: "translateX(-50%)", font: `500 22px ${k.F.ui}`, color: C.muted, whiteSpace: "nowrap", opacity: 0 }, root, "Yarrow is an independent project, not affiliated with Robinhood or any issuer.");
    L = { root, all, bm, glow, tile, mark, line, pill, legal };
  },
  update(t, k) {
    const { tw, ease, set, place } = k;
    const out = tw(t, 7.0, 0.95, ease.inOutCubic);
    L.bm.update(t + 64, 0.55 * tw(t, 0, 1.2) * (1 - out));
    // tile pops at 0.4 (impact), logo grows inside it 0.6–1.6
    const pop = tw(t, 0.4, 0.7, (p) => ease.outBack(p, 2.0));
    place(L.tile, { s: 0.6 + 0.4 * pop, o: tw(t, 0.4, 0.25), ox: 960, oy: 360 });
    L.mark.update(tw(t, 0.6, 1.0, ease.linear));
    set(L.glow, { opacity: (0.8 * tw(t, 0.6, 1.2)).toFixed(3) });
    L.line.update(t - 1.5);
    const pp = tw(t, 2.7, 0.6, ease.outCubic);
    L.pill.style.opacity = pp.toFixed(3);
    L.pill.style.transform = `translateX(-50%) translateY(${(14 * (1 - pp)).toFixed(1)}px) scale(${(0.96 + 0.04 * pp).toFixed(4)})`;
    L.legal.style.opacity = tw(t, 3.4, 0.8).toFixed(3);
    L.root.style.opacity = (1 - out).toFixed(3);
  },
};
