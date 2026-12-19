// s7 — Proof: a balance scale. Held on-chain (coins) vs Owed (ledger rows), wobbles and settles level.
// Global 52.8–60.0 (local 0–7.2). Cues (local): tick 0.6 (post) · thud 1.2 (beam) · coin 1.8, 2.1 ·
// settle 3.0 (level) · chime_low 4.2 (caption) · whoosh exit 6.6.
let L;

const PIV = { x: 960, y: 432 }, HALF = 400, HANG = 214, BASE_Y = 792;

function disc(k, parent) {
  const { svg, C, F } = k;
  const g = svg("g", {}, parent);
  // side-on coin: band + top face (drawn bottom-up so top face sits on the band)
  svg("ellipse", { cx: 0, cy: 0, rx: 84, ry: 12, fill: "#8E8068" }, g);
  svg("rect", { x: -84, y: -30, width: 168, height: 30, fill: "#A8997C" }, g);
  svg("ellipse", { cx: 0, cy: -30, rx: 84, ry: 12, fill: C.accent }, g);
  svg("ellipse", { cx: 0, cy: -30, rx: 68, ry: 8.5, fill: "none", stroke: "#8E8068", "stroke-width": 1.5 }, g);
  const tx = svg("text", { x: 0, y: -4, "font-family": F.mono, "font-size": 16, "font-weight": 700, fill: "#2F2A22", "text-anchor": "middle", "letter-spacing": 1.5 }, g);
  tx.textContent = "100 USDG";
  return g;
}

export default {
  async mount(root, k) {
    const { svg, layer, words, C, F } = k;
    const s = layer(root);
    const defs = svg("defs", {}, s);
    const rg = svg("radialGradient", { id: "s7glow" }, defs);
    svg("stop", { offset: "0", "stop-color": C.accent, "stop-opacity": 0.16 }, rg);
    svg("stop", { offset: "1", "stop-color": C.accent, "stop-opacity": 0 }, rg);

    const all = svg("g", {}, s);
    const headline = words(root, "Custodial, and open about it.", { x: 96, y: 150, size: 88, maxWidth: 1728, italicWords: ["open"] });
    const glow = svg("circle", { cx: PIV.x, cy: PIV.y + 120, r: 520, fill: "url(#s7glow)", opacity: 0 }, all);

    // stand: base + post
    const stand = svg("g", {}, all);
    const base = svg("rect", { x: PIV.x - 110, y: BASE_Y, width: 220, height: 12, rx: 6, fill: C.lineStrong }, stand);
    const foot = svg("path", { d: `M ${PIV.x - 46} ${BASE_Y} L ${PIV.x - 18} ${BASE_Y - 34} L ${PIV.x + 18} ${BASE_Y - 34} L ${PIV.x + 46} ${BASE_Y} Z`, fill: C.raised, stroke: C.lineStrong, "stroke-width": 1.5, "stroke-linejoin": "round" }, stand);
    const post = svg("line", { x1: PIV.x, y1: BASE_Y - 34, x2: PIV.x, y2: PIV.y + 8, stroke: C.lineStrong, "stroke-width": 6, "stroke-linecap": "round" }, stand);
    const drawPost = k.drawable(post);

    // level reference (appears on settle)
    const refL = svg("line", { x1: PIV.x - 40, y1: PIV.y, x2: PIV.x - HALF - 70, y2: PIV.y, stroke: C.accent, "stroke-width": 1.5, "stroke-dasharray": "2 9", "stroke-linecap": "round" }, all);
    const refR = svg("line", { x1: PIV.x + 40, y1: PIV.y, x2: PIV.x + HALF + 70, y2: PIV.y, stroke: C.accent, "stroke-width": 1.5, "stroke-dasharray": "2 9", "stroke-linecap": "round" }, all);

    // beam assembly (beam rotates; pans hang from its ends without rotating)
    const rig = svg("g", {}, all);
    const strings = [0, 1].map(() => [0, 1].map(() => svg("line", { stroke: C.lineStrong, "stroke-width": 1.5 }, rig)));
    const pans = [0, 1].map((side) => {
      const g = svg("g", {}, rig);
      const contents = svg("g", {}, g);
      svg("path", { d: "M -132 0 Q 0 58 132 0 Z", fill: C.surface, stroke: C.lineStrong, "stroke-width": 1.5, "stroke-linejoin": "round" }, g);
      const lbl = svg("text", { x: 0, y: 92, "font-family": F.ui, "font-size": 26, fill: C.muted, "text-anchor": "middle", "font-weight": 500 }, g);
      lbl.textContent = side === 0 ? "Held on-chain" : "Owed";
      return { g, contents, lbl };
    });
    const beamG = svg("g", {}, rig);
    svg("rect", { x: -HALF, y: -5, width: HALF * 2, height: 10, rx: 5, fill: C.accent }, beamG);
    svg("circle", { cx: -HALF, cy: 0, r: 8, fill: C.accent }, beamG);
    svg("circle", { cx: HALF, cy: 0, r: 8, fill: C.accent }, beamG);
    const pivot = svg("circle", { cx: PIV.x, cy: PIV.y, r: 15, fill: C.bg, stroke: C.accentStrong, "stroke-width": 3 }, rig);
    const pivotRing = svg("circle", { cx: PIV.x, cy: PIV.y, r: 15, fill: "none", stroke: C.accent, "stroke-width": 1.5, opacity: 0 }, all);

    // left pan: two coins stack
    const coins = [disc(k, pans[0].contents), disc(k, pans[0].contents)];
    // right pan: ledger rows
    const rows = [0, 1, 2].map((i) => {
      const g = svg("g", {}, pans[1].contents);
      svg("rect", { x: -100, y: -26, width: 200, height: 26, rx: 7, fill: C.raised, stroke: C.lineStrong, "stroke-width": 1.2 }, g);
      svg("rect", { x: -86, y: -16, width: [72, 58, 84][i], height: 6, rx: 3, fill: C.muted, "fill-opacity": 0.5 }, g);
      svg("rect", { x: 46, y: -16, width: 40, height: 6, rx: 3, fill: C.accent, "fill-opacity": 0.7 }, g);
      return g;
    });

    // wallet line
    const wallet = svg("g", {}, all);
    const wt = svg("text", { x: 1824, y: 888, "font-family": F.mono, "font-size": 22, fill: C.muted, "text-anchor": "end", "letter-spacing": 1 }, wallet);
    const a = svg("tspan", {}, wt); a.textContent = "company wallet  ";
    const b = svg("tspan", { fill: C.accent }, wt); b.textContent = "0xd1e6…c153";
    const wlen = wt.getComputedTextLength();
    const live = svg("circle", { cx: 1824 - wlen - 22, cy: 881, r: 5, fill: C.accent }, wallet);
    const liveRing = svg("circle", { cx: 1824 - wlen - 22, cy: 881, r: 5, fill: "none", stroke: C.accent, "stroke-width": 1.5 }, wallet);

    const caption = words(root, "Anyone can check the reserves, live.", { x: 96, y: 860, size: 34, font: F.ui, color: C.muted, letterSpacing: "0", stagger: 0.04 });
    L = { all, headline, glow, stand, base, foot, drawPost, refL, refR, rig, strings, pans, beamG, pivot, pivotRing, coins, rows, wallet, wt, live, liveRing, caption };
  },

  update(t, k) {
    const { seg, tw, ease, lerp, set, place, clamp } = k;
    L.headline.update(t - 0.15, tw(t, 6.6, 0.5, ease.inCubic));

    // 0.6 tick: base snaps in, post draws up
    const bp = tw(t, 0.6, 0.3, (p) => ease.outBack(p, 2.2));
    place(L.base, { s: Math.max(0.001, bp), o: clamp(bp * 2), ox: 960, oy: BASE_Y + 6 });
    place(L.foot, { s: Math.max(0.001, bp), o: clamp(bp * 2), ox: 960, oy: BASE_Y });
    L.drawPost(tw(t, 0.62, 0.38, ease.outExpo));

    // 1.2 thud: beam drops in (accelerating), small rebound
    const drop = ease.inCubic(seg(t, 0.8, 1.2));
    const reb = t > 1.2 ? Math.exp(-9 * (t - 1.2)) * Math.sin((t - 1.2) * 26) * 7 : 0;
    const dy = lerp(-200, 0, drop) + reb;
    const rigO = tw(t, 0.8, 0.22);

    // beam angle: tips left as coins land (1.8), damped wobble, exactly level at 3.0 (settle)
    let ang = 0;
    if (t > 1.8 && t < 3.0) { const p = seg(t, 1.8, 3.0); ang = -8.5 * Math.pow(1 - p, 1.7) * Math.sin(3 * Math.PI * p); }
    const rad = ang * Math.PI / 180;
    const py = PIV.y + dy;
    L.beamG.setAttribute("transform", `translate(${PIV.x} ${py.toFixed(2)}) rotate(${ang.toFixed(3)})`);
    set(L.pivot, { cy: py.toFixed(2) });
    L.rig.setAttribute("opacity", rigO.toFixed(3));
    [-1, 1].forEach((sgn, side) => {
      const ex = PIV.x + sgn * HALF * Math.cos(rad), ey = py + sgn * HALF * Math.sin(rad);
      const panY = ey + HANG;
      L.pans[side].g.setAttribute("transform", `translate(${ex.toFixed(2)} ${panY.toFixed(2)})`);
      L.strings[side].forEach((ln, j) => set(ln, { x1: ex.toFixed(2), y1: ey.toFixed(2), x2: (ex + (j ? 128 : -128)).toFixed(2), y2: panY.toFixed(2) }));
    });

    // coins drop onto the left pan: land at 1.8 and 2.1
    L.coins.forEach((g, i) => {
      const land = 1.8 + i * 0.3;
      const p = ease.inQuad(seg(t, land - 0.34, land));
      const sq = t > land ? Math.exp(-14 * (t - land)) * Math.sin((t - land) * 30) * 0.06 : 0;
      const restY = -4 - i * 30;
      g.setAttribute("transform", `translate(0 ${(restY - 150 * (1 - p)).toFixed(2)}) scale(${(1 + sq).toFixed(4)} ${(1 - sq).toFixed(4)})`);
      g.setAttribute("opacity", (t < land - 0.34 ? 0 : clamp(seg(t, land - 0.34, land - 0.2))).toFixed(3));
    });
    // ledger rows settle onto the right pan 2.05–2.55
    L.rows.forEach((g, i) => {
      const a = 2.05 + i * 0.16;
      const p = tw(t, a, 0.32, ease.outCubic);
      g.setAttribute("transform", `translate(0 ${(-4 - i * 32 - 30 * (1 - p)).toFixed(2)})`);
      g.setAttribute("opacity", p.toFixed(3));
    });
    // pan labels
    L.pans.forEach((pn, i) => pn.lbl.setAttribute("opacity", tw(t, 1.5 + i * 0.25, 0.5).toFixed(3)));

    // 3.0 settle: level reference + pivot pulse + glow
    const lv = tw(t, 3.0, 0.6, ease.outExpo);
    const lvO = lv * (1 - 0.6 * tw(t, 3.8, 1.2));
    [L.refL, L.refR].forEach((el, i) => {
      const x2 = PIV.x + (i ? 1 : -1) * lerp(40, HALF + 150, lv);
      set(el, { x2: x2.toFixed(1), opacity: (0.7 * lvO).toFixed(3) });
    });
    const pr = seg(t, 3.0, 3.9);
    set(L.pivotRing, { r: lerp(15, 90, ease.outCubic(pr)), opacity: (t >= 3.0 ? 0.8 * (1 - pr) : 0).toFixed(3) });
    set(L.glow, { opacity: (0.6 * rigO + 0.5 * tw(t, 3.0, 0.4) * (1 - 0.5 * tw(t, 3.4, 1.5)) + 0.05 * Math.sin(t * 1.7)).toFixed(3) });

    // 3.4 wallet line, live dot breathes
    const w = tw(t, 3.4, 0.6);
    set(L.wallet, { opacity: w.toFixed(3), transform: `translate(0 ${(10 * (1 - w)).toFixed(2)})` });
    set(L.wt, { "letter-spacing": (1 + 4 * (1 - w)).toFixed(2) });
    const lp = ((t - 3.6) % 1.4 + 1.4) % 1.4 / 1.4;
    set(L.liveRing, { r: (5 + 12 * ease.outCubic(lp)).toFixed(2), opacity: (t > 3.6 ? 0.7 * (1 - lp) : 0).toFixed(3) });

    // 4.2 chime_low: caption; 6.6 exit
    const out = tw(t, 6.6, 0.55, ease.inCubic);
    L.caption.update(t - 4.2, out);
    place(L.all, { y: -60 * out, o: 1 - out });
    L.all.style.filter = out > 0 ? `blur(${(out * 12).toFixed(2)}px)` : "none";
  },
};
