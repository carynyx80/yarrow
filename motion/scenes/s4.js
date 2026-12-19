// s4 — Withdraw (22.0–30.0). The browser builds a Groth16 proof, the proof slides to a server check and verifies,
// the payout lands on a brand-new address, and the dashed link back to the deposit snaps. Local time t = 0 … 8.
let L;

// cubic bezier helpers (for the dashed deposit link and its split)
const bz = (p0, p1, p2, p3, u) => {
  const v = 1 - u;
  return [v * v * v * p0[0] + 3 * v * v * u * p1[0] + 3 * v * u * u * p2[0] + u * u * u * p3[0],
          v * v * v * p0[1] + 3 * v * v * u * p1[1] + 3 * v * u * u * p2[1] + u * u * u * p3[1]];
};
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const P = (pts) => `M ${pts[0][0]} ${pts[0][1]} C ${pts[1][0]} ${pts[1][1]} ${pts[2][0]} ${pts[2][1]} ${pts[3][0]} ${pts[3][1]}`;

// geometry
const BR = { x: 96, y: 400, w: 500, h: 440 };          // browser window
const RING = { cx: 346, cy: 662, r: 82 };              // proof ring
const VF = { x: 770, y: 430, w: 380, h: 380 };         // server check card
const SLOT = { cx: 960, cy: 622, w: 312, h: 116 };     // where the proof lands
const NA = { x: 1324, y: 450, w: 500, h: 340 };        // new address card
const PC = { w: 312, h: 116 };                         // proof card size

export default {
  async mount(root, k) {
    const { svg, layer, words, eyebrow, glass, stext, C, F, drawable } = k;
    const s = layer(root);
    const defs = svg("defs", {}, s);

    // ---- defs (scene-prefixed ids)
    const grad = (id, a, b) => { const g = svg("linearGradient", { id, x1: 0, y1: 0, x2: 1, y2: 1 }, defs); svg("stop", { offset: 0, "stop-color": a }, g); svg("stop", { offset: 1, "stop-color": b }, g); };
    grad("s4-coralTile", "#FF8585", "#E5484D");
    grad("s4-blueTile", "#7FD3FF", "#2F8FD8");
    grad("s4-ringGrad", "#FF8585", "#E5484D");
    const rg = svg("radialGradient", { id: "s4-greenFade" }, defs);
    svg("stop", { offset: 0, "stop-color": C.safe, "stop-opacity": 0.32 }, rg);
    svg("stop", { offset: 1, "stop-color": C.safe, "stop-opacity": 0 }, rg);
    const blur = svg("filter", { id: "s4-glow", x: "-50%", y: "-50%", width: "200%", height: "200%" }, defs);
    svg("feGaussianBlur", { stdDeviation: 6 }, blur);

    const all = svg("g", {}, s);

    // ---- header (HTML)
    const eb = eyebrow(root, "Private Cash  /  Withdraw", { x: 96, y: 104 });
    const head = words(root, "Withdraw with a zero-knowledge proof.", { x: 96, y: 146, size: 84, weight: 700, maxWidth: 1180, accentWords: ["zero-knowledge", "proof"] });

    // ---- dashed deposit link (drawn under the cards)
    const A0 = [554, 500], A1 = [760, 352], A2 = [1330, 330], A3 = [1574, 450];
    // de Casteljau split at 0.5
    const m01 = mid(A0, A1), m12 = mid(A1, A2), m23 = mid(A2, A3), m012 = mid(m01, m12), m123 = mid(m12, m23), M = mid(m012, m123);
    const halfL = [A0, m01, m012, M], halfR = [M, m123, m23, A3];
    const linkG = svg("g", {}, all);
    const mkHalf = (pts, id) => {
      const g = svg("g", {}, linkG);
      const mask = svg("mask", { id, maskUnits: "userSpaceOnUse", x: 0, y: 0, width: 1920, height: 1080 }, defs);
      const mp = svg("path", { d: P(pts), fill: "none", stroke: "#fff", "stroke-width": 14, "stroke-linecap": "round" }, mask);
      svg("path", { d: P(pts), fill: "none", stroke: C.muted, "stroke-width": 2.5, "stroke-dasharray": "9 11", "stroke-linecap": "round", mask: `url(#${id})` }, g);
      return { g, draw: drawable(mp) };
    };
    const hL = mkHalf(halfL, "s4-maskL"), hR = mkHalf(halfR, "s4-maskR");
    const linkDot0 = svg("circle", { cx: A0[0], cy: A0[1], r: 6, fill: C.muted }, linkG);
    const linkDot1 = svg("circle", { cx: A3[0], cy: A3[1], r: 6, fill: C.muted }, linkG);
    // snap spark
    const spark = svg("g", { transform: `translate(${M[0]} ${M[1]})` }, all);
    const sparkRays = Array.from({ length: 10 }, (_, i) => {
      const a = (i / 10) * Math.PI * 2 + 0.3;
      return { a, el: svg("line", { x1: 0, y1: 0, x2: 0, y2: 0, stroke: i % 2 ? C.text : C.accent, "stroke-width": 2.5, "stroke-linecap": "round" }, spark) };
    });
    const sparkGlow = svg("circle", { cx: 0, cy: 0, r: 60, fill: "url(#coralFade)", opacity: 0 }, spark);
    // "no visible link" pill at the break
    const pill = svg("g", {}, all);
    svg("rect", { x: M[0] - 128, y: M[1] - 24, width: 256, height: 48, rx: 24, fill: "#131315", stroke: C.lineStrong, "stroke-width": 1.2 }, pill);
    svg("circle", { cx: M[0] - 100, cy: M[1], r: 5, fill: C.accent }, pill);
    stext(pill, "no visible link", { x: M[0] + 12, y: M[1] + 8, size: 22, font: F.mono, color: C.text, anchor: "middle", weight: 500 });

    // ---- browser window
    const br = svg("g", {}, all);
    glass(br, { ...BR, r: 24 });
    svg("line", { x1: BR.x, y1: BR.y + 52, x2: BR.x + BR.w, y2: BR.y + 52, stroke: C.line, "stroke-width": 1.2 }, br);
    [C.accent, "#3A3A40", "#3A3A40"].forEach((c, i) => svg("circle", { cx: BR.x + 30 + i * 22, cy: BR.y + 26, r: 6.5, fill: c, opacity: i ? 1 : 0.9 }, br));
    svg("rect", { x: BR.x + 150, y: BR.y + 12, width: 200, height: 28, rx: 14, fill: "#141416", stroke: C.line }, br);
    stext(br, "yarrow.ink", { x: BR.x + 250, y: BR.y + 32, size: 22, font: F.mono, color: C.muted, anchor: "middle" });
    // note row (the original deposit)
    svg("rect", { x: BR.x + 24, y: BR.y + 70, width: BR.w - 48, height: 60, rx: 14, fill: "#121214", stroke: C.line }, br);
    const lk = svg("g", { transform: `translate(${BR.x + 46} ${BR.y + 86})` }, br);
    svg("rect", { x: 0, y: 11, width: 22, height: 17, rx: 4, fill: C.accent }, lk);
    svg("path", { d: "M 5 12 V 7 a 6 6 0 0 1 12 0 V 12", fill: "none", stroke: C.accent, "stroke-width": 3 }, lk);
    stext(br, "yarrow-note-\u2022\u2022\u2022\u2022", { x: BR.x + 82, y: BR.y + 108, size: 22, font: F.mono, color: C.muted });
    stext(br, "100 USDG", { x: BR.x + BR.w - 64, y: BR.y + 109, size: 24, color: C.text, anchor: "end", weight: 700 });
    // proof ring
    const ringG = svg("g", {}, br);
    const ticks = Array.from({ length: 60 }, (_, i) => {
      const a = (i / 60) * Math.PI * 2 - Math.PI / 2, r0 = RING.r + 18, r1 = RING.r + (i % 5 === 0 ? 30 : 25);
      return svg("line", { x1: RING.cx + Math.cos(a) * r0, y1: RING.cy + Math.sin(a) * r0, x2: RING.cx + Math.cos(a) * r1, y2: RING.cy + Math.sin(a) * r1, stroke: "#2A2A30", "stroke-width": 2.2, "stroke-linecap": "round" }, ringG);
    });
    svg("circle", { cx: RING.cx, cy: RING.cy, r: RING.r, fill: "none", stroke: "#1D1D21", "stroke-width": 9 }, ringG);
    const orbit = svg("circle", { cx: RING.cx, cy: RING.cy, r: RING.r - 22, fill: "none", stroke: "#34343A", "stroke-width": 1.5, "stroke-dasharray": "2 9" }, ringG);
    const arcGlow = svg("circle", { cx: RING.cx, cy: RING.cy, r: RING.r, fill: "none", stroke: C.accent, "stroke-width": 12, "stroke-linecap": "round", transform: `rotate(-90 ${RING.cx} ${RING.cy})`, filter: "url(#s4-glow)", opacity: 0.6 }, ringG);
    const arc = svg("circle", { cx: RING.cx, cy: RING.cy, r: RING.r, fill: "none", stroke: "url(#s4-ringGrad)", "stroke-width": 9, "stroke-linecap": "round", transform: `rotate(-90 ${RING.cx} ${RING.cy})` }, ringG);
    const drawArc = drawable(arc), drawArcGlow = drawable(arcGlow);
    const head1 = svg("circle", { cx: RING.cx, cy: RING.cy - RING.r, r: 5, fill: "#fff" }, ringG);
    const pct = stext(ringG, "0%", { x: RING.cx, y: RING.cy + 15, size: 44, font: F.mono, color: C.text, anchor: "middle", weight: 600 });
    const doneTick = svg("path", { d: `M ${RING.cx - 26} ${RING.cy + 2} l 18 18 l 36 -38`, fill: "none", stroke: C.text, "stroke-width": 7, "stroke-linecap": "round", "stroke-linejoin": "round" }, ringG);
    const drawDone = drawable(doneTick);
    const ringFlash = svg("circle", { cx: RING.cx, cy: RING.cy, r: RING.r, fill: "none", stroke: C.accentStrong, "stroke-width": 3 }, ringG);
    const label = stext(br, "Generating proof", { x: RING.cx, y: BR.y + BR.h - 26, size: 22, font: F.mono, color: C.muted, anchor: "middle" });

    // ---- server check card
    const vf = svg("g", {}, all);
    const vfGlow = svg("circle", { cx: VF.x + VF.w / 2, cy: VF.y + VF.h / 2, r: 300, fill: "url(#s4-greenFade)", opacity: 0 }, vf);
    glass(vf, { ...VF, r: 24 });
    const vfEdge = svg("rect", { x: VF.x + 0.5, y: VF.y + 0.5, width: VF.w - 1, height: VF.h - 1, rx: 23.5, fill: "none", stroke: C.safe, "stroke-width": 2, opacity: 0 }, vf);
    svg("rect", { x: VF.x + 28, y: VF.y + 28, width: 60, height: 60, rx: 16, fill: "url(#s4-blueTile)" }, vf);
    // server icon (stacked rack)
    const sv = svg("g", { transform: `translate(${VF.x + 42} ${VF.y + 42})` }, vf);
    [0, 13].forEach((dy) => { svg("rect", { x: 0, y: dy + 2, width: 32, height: 11, rx: 3, fill: "none", stroke: "#fff", "stroke-width": 2.6 }, sv); svg("circle", { cx: 7, cy: dy + 7.5, r: 1.8, fill: "#fff" }, sv); });
    stext(vf, "Server check", { x: VF.x + 106, y: VF.y + 56, size: 30, color: C.text, weight: 700, ls: -0.6 });
    stext(vf, "Verifies the proof", { x: VF.x + 106, y: VF.y + 86, size: 24, color: C.muted });
    const slot = svg("rect", { x: SLOT.cx - SLOT.w / 2 - 8, y: SLOT.cy - SLOT.h / 2 - 8, width: SLOT.w + 16, height: SLOT.h + 16, rx: 22, fill: "none", stroke: "#3A3A42", "stroke-width": 1.6, "stroke-dasharray": "6 7" }, vf);
    const status = svg("g", {}, vf);
    const stWait = stext(status, "Waiting for proof", { x: VF.x + VF.w / 2, y: VF.y + VF.h - 38, size: 24, font: F.mono, color: C.faint, anchor: "middle" });
    const stOk = svg("g", {}, status);
    const okCx = VF.x + VF.w / 2 - 74, okCy = VF.y + VF.h - 46;
    svg("circle", { cx: okCx, cy: okCy, r: 17, fill: C.safe }, stOk);
    const okTick = svg("path", { d: `M ${okCx - 8} ${okCy + 1} l 5.5 5.5 l 10.5 -11`, fill: "none", stroke: "#06210F", "stroke-width": 3.6, "stroke-linecap": "round", "stroke-linejoin": "round" }, stOk);
    const drawOk = drawable(okTick);
    stext(stOk, "Verified", { x: okCx + 30, y: okCy + 11, size: 32, color: C.safe, weight: 700, ls: -0.6 });
    const scan = svg("rect", { x: SLOT.cx - SLOT.w / 2, y: SLOT.cy - SLOT.h / 2, width: SLOT.w, height: 3, rx: 1.5, fill: C.safe, opacity: 0 }, vf);

    // ---- proof card (moves from the ring to the slot)
    const pcTrail = [0, 1, 2].map(() => svg("g", {}, all));
    const proof = svg("g", {}, all);
    const buildPC = (g, ghost) => {
      if (ghost) { svg("rect", { x: -PC.w / 2, y: -PC.h / 2, width: PC.w, height: PC.h, rx: 20, fill: C.accent, opacity: 0.16 }, g); return; }
      svg("rect", { x: -PC.w / 2, y: -PC.h / 2, width: PC.w, height: PC.h, rx: 20, fill: "#17171A", stroke: "rgba(255,133,133,.55)", "stroke-width": 1.4 }, g);
      svg("rect", { x: -PC.w / 2 + 0.5, y: -PC.h / 2 + 0.5, width: PC.w - 1, height: PC.h - 1, rx: 19.5, fill: "none", stroke: "url(#glassStroke)" }, g);
      svg("rect", { x: -PC.w / 2 + 20, y: -28, width: 56, height: 56, rx: 15, fill: "url(#s4-coralTile)" }, g);
      stext(g, "\u03c0", { x: -PC.w / 2 + 48, y: 12, size: 36, color: "#fff", anchor: "middle", weight: 700 });
      stext(g, "Groth16 proof", { x: -PC.w / 2 + 94, y: -4, size: 28, color: C.text, weight: 700, ls: -0.5 });
      stext(g, "0x9c1e\u20264b07", { x: -PC.w / 2 + 94, y: 28, size: 22, font: F.mono, color: C.muted });
    };
    pcTrail.forEach((g) => buildPC(g, true));
    buildPC(proof, false);
    const pcTick = svg("g", {}, proof);
    svg("circle", { cx: PC.w / 2 - 28, cy: PC.h / 2 - 28, r: 13, fill: C.safe }, pcTick);
    svg("path", { d: `M ${PC.w / 2 - 34} ${PC.h / 2 - 28} l 4 4 l 8 -8`, fill: "none", stroke: "#06210F", "stroke-width": 3, "stroke-linecap": "round", "stroke-linejoin": "round" }, pcTick);

    // ---- payout comet (server check -> new address)
    const Q0 = [VF.x + VF.w - 10, SLOT.cy], Q1 = [1210, 560], Q2 = [1290, 690], Q3 = [NA.x + 60, NA.y + 262];
    const payPath = svg("path", { d: P([Q0, Q1, Q2, Q3]), fill: "none", stroke: C.accent, "stroke-width": 3, "stroke-linecap": "round", opacity: 0.9 }, all);
    const drawPay = drawable(payPath);
    const comet = svg("g", {}, all);
    svg("circle", { cx: 0, cy: 0, r: 34, fill: "url(#coralFade)" }, comet);
    svg("circle", { cx: 0, cy: 0, r: 8, fill: "#fff" }, comet);
    svg("circle", { cx: 0, cy: 0, r: 13, fill: "none", stroke: C.accent, "stroke-width": 3 }, comet);

    // ---- new address card
    const na = svg("g", {}, all);
    const naGlow = svg("circle", { cx: NA.x + 160, cy: NA.y + 250, r: 240, fill: "url(#coralFade)", opacity: 0 }, na);
    glass(na, { ...NA, r: 24 });
    svg("rect", { x: NA.x + 32, y: NA.y + 30, width: 60, height: 60, rx: 16, fill: "#1E1E22", stroke: C.lineStrong }, na);
    const wl = svg("g", { transform: `translate(${NA.x + 46} ${NA.y + 46})` }, na);
    svg("rect", { x: 0, y: 4, width: 32, height: 24, rx: 5, fill: "none", stroke: C.text, "stroke-width": 2.6 }, wl);
    svg("rect", { x: 19, y: 12, width: 13, height: 8, rx: 3, fill: C.text }, wl);
    stext(na, "New address", { x: NA.x + 110, y: NA.y + 58, size: 30, color: C.text, weight: 700, ls: -0.6 });
    stext(na, "Never used before", { x: NA.x + 110, y: NA.y + 88, size: 24, color: C.muted });
    const chip = svg("g", {}, na);
    svg("rect", { x: NA.x + NA.w - 124, y: NA.y + 34, width: 92, height: 36, rx: 18, fill: "rgba(255,99,99,.12)", stroke: "rgba(255,99,99,.45)" }, chip);
    stext(chip, "Fresh", { x: NA.x + NA.w - 78, y: NA.y + 59, size: 22, color: C.accentStrong, anchor: "middle", weight: 600 });
    svg("line", { x1: NA.x + 32, y1: NA.y + 118, x2: NA.x + NA.w - 32, y2: NA.y + 118, stroke: C.line, "stroke-width": 1.2 }, na);
    const addr = stext(na, "0x4be2\u2026d07a", { x: NA.x + 32, y: NA.y + 176, size: 36, font: F.mono, color: C.text, weight: 500 });
    stext(na, "Received", { x: NA.x + 32, y: NA.y + 236, size: 24, color: C.muted });
    const amt = stext(na, "0", { x: NA.x + 32, y: NA.y + 306, size: 64, color: C.text, weight: 700, ls: -2 });
    const unit = stext(na, "USDG", { x: NA.x + 32, y: NA.y + 306, size: 30, color: C.muted, weight: 600 });

    // the deposit link, spark and pill sit above the cards
    all.appendChild(linkG); all.appendChild(spark); all.appendChild(pill);

    // ---- closing line
    const line = words(root, "It proves you own a deposit, not which one.", { x: 960, y: 872, size: 44, weight: 600, color: C.text, align: "center", maxWidth: 1600, letterSpacing: "-0.02em", accentWords: ["not", "which", "one"] });

    L = { root, all, eb, head, linkG, hL, hR, linkDot0, linkDot1, spark, sparkRays, sparkGlow, pill, M, br, ringG, ticks, orbit, drawArc, drawArcGlow, head1, pct, drawDone, ringFlash, label,
      vf, vfGlow, vfEdge, slot, stWait, stOk, drawOk, scan, pcTrail, proof, pcTick, drawPay, payPath, comet, Q: [Q0, Q1, Q2, Q3], na, naGlow, chip, addr, amt, unit, line };
  },

  update(t, k) {
    const { tw, seg, ease, set, place, lerp, clamp, C } = k;
    const out = tw(t, 7.45, 0.5, ease.inCubic);

    // header
    const ebIn = tw(t, 0.0, 0.35);
    L.eb.style.opacity = (ebIn * (1 - out)).toFixed(3);
    L.eb.style.transform = `translateY(${((1 - ebIn) * 10 - out * 30).toFixed(1)}px)`;
    L.head.update(t - 0.1, 0);
    L.head.box.style.opacity = (1 - out).toFixed(3);
    L.head.box.style.transform = `translateY(${(-out * 30).toFixed(1)}px)`;

    // browser window rises in (0.35–1.05)
    const bIn = tw(t, 0.35, 0.7, ease.outQuart);
    place(L.br, { y: 40 * (1 - bIn), o: bIn });

    // ring progress 0.9–2.5 (eased, with a small hesitation so it feels computed)
    const raw = seg(t, 0.9, 2.5);
    const prog = clamp(ease.inOutCubic(raw) * 0.92 + raw * 0.08);
    L.drawArc(prog); L.drawArcGlow(prog);
    const ha = prog * Math.PI * 2 - Math.PI / 2;
    set(L.head1, { cx: (346 + Math.cos(ha) * 82).toFixed(2), cy: (662 + Math.sin(ha) * 82).toFixed(2), opacity: prog > 0.005 && prog < 0.999 ? 1 : 0 });
    L.ticks.forEach((el, i) => {
      const lit = prog * 60 > i + 0.5;
      el.setAttribute("stroke", lit ? (i % 5 === 0 ? "#FF8585" : "#B84A4D") : "#2A2A30");
    });
    L.orbit.setAttribute("transform", `rotate(${(t * 40).toFixed(2)} 346 662)`);
    const done = tw(t, 2.5, 0.35, ease.outBack);
    L.pct.textContent = `${Math.round(prog * 100)}%`;
    L.pct.setAttribute("opacity", (1 - seg(t, 2.5, 2.6)).toFixed(3));
    L.drawDone(tw(t, 3.0, 0.35, ease.outCubic));
    const fl = seg(t, 2.5, 3.1);
    set(L.ringFlash, { r: (82 + fl * 60).toFixed(2), opacity: (fl > 0 && fl < 1 ? (1 - fl) * 0.9 : 0).toFixed(3), "stroke-width": (3 + (1 - fl) * 4).toFixed(2) });
    const dots = ".".repeat(1 + (Math.floor(t * 4) % 3));
    L.label.textContent = t < 2.5 ? `Generating proof${dots}` : "Proof ready";
    L.label.setAttribute("fill", t < 2.5 ? C.muted : C.text);

    // server check card fades in (1.4–2.0)
    const vIn = tw(t, 1.4, 0.6, ease.outQuart);
    place(L.vf, { y: 30 * (1 - vIn), o: vIn });

    // proof card: emerges from ring 2.55–2.85, slides 2.85–3.5, lands at 3.5
    const em = tw(t, 2.55, 0.35, (p) => ease.outBack(p, 2.2));
    const mv = tw(t, 2.85, 0.65, ease.inOutExpo);
    const pos = (m) => [lerp(346, 960, m), lerp(662, 622, m) - Math.sin(m * Math.PI) * 46];
    const [px, py] = pos(mv);
    const land = seg(t, 3.5, 3.75);
    const squash = land > 0 && land < 1 ? 1 - Math.sin(land * Math.PI) * 0.04 : 1;
    place(L.proof, { x: px, y: py, s: lerp(0.3, 1, em) * squash, o: seg(t, 2.55, 2.7) });
    L.pcTrail.forEach((g, i) => {
      const lag = (i + 1) * 0.06;
      const m2 = tw(t - lag, 2.85, 0.65, ease.inOutExpo);
      const [gx, gy] = pos(m2);
      const moving = mv > 0.02 && mv < 0.98;
      place(g, { x: gx, y: gy, s: 1 - 0.04 * (i + 1), o: moving ? 0.6 - i * 0.18 : 0 });
    });
    // slot outline reacts on landing
    set(L.slot, { opacity: (1 - 0.75 * seg(t, 3.4, 3.6)).toFixed(3) });
    // scan sweep 3.55–3.95, then verified at 4.0
    const sc = seg(t, 3.55, 3.95);
    set(L.scan, { y: (622 - 58 + sc * 116).toFixed(1), opacity: (sc > 0 && sc < 1 ? 0.9 * Math.sin(sc * Math.PI) : 0).toFixed(3) });
    const ok = tw(t, 4.0, 0.4, ease.outBack);
    L.stWait.textContent = t < 3.5 ? "Waiting for proof" : "Checking";
    set(L.stWait, { opacity: (1 - seg(t, 3.95, 4.05)).toFixed(3) });
    place(L.stOk, { o: seg(t, 4.0, 4.12), s: lerp(0.85, 1, ok), ox: 960, oy: 764 });
    L.drawOk(tw(t, 4.05, 0.3));
    const pulse = seg(t, 4.0, 5.0);
    set(L.vfEdge, { opacity: (pulse > 0 ? 0.25 + 0.75 * (1 - pulse) : 0).toFixed(3) });
    set(L.vfGlow, { opacity: (pulse > 0 ? 0.35 + 0.65 * Math.sin(Math.min(1, pulse * 2) * Math.PI / 2) * (1 - 0.6 * pulse) : 0).toFixed(3) });
    place(L.pcTick, { o: seg(t, 4.0, 4.15) });

    // new address card slides in from the right (3.9–4.5)
    const nIn = tw(t, 3.9, 0.6, ease.outQuart);
    place(L.na, { x: 60 * (1 - nIn), o: nIn });

    // payout comet 4.5–5.0
    const pp = tw(t, 4.5, 0.5, ease.inOutCubic);
    L.drawPay(pp);
    L.payPath.setAttribute("opacity", (0.85 * (1 - seg(t, 5.0, 5.6))).toFixed(3));
    const [cx, cy] = bzQ(L.Q, pp);
    place(L.comet, { x: cx, y: cy, s: 1, o: pp > 0 && pp < 1 ? 1 : 0 });
    const hit = seg(t, 5.0, 5.8);
    set(L.naGlow, { opacity: (hit > 0 ? Math.sin(Math.min(1, hit * 3) * Math.PI / 2) * (1 - hit) * 0.9 + 0.15 * hit : 0).toFixed(3) });
    const n = Math.round(100 * tw(t, 5.0, 0.55, ease.outCubic));
    L.amt.textContent = n === 0 ? "0" : `+${n}`;
    const aw = L.amt.getComputedTextLength ? L.amt.getComputedTextLength() : 120;
    L.unit.setAttribute("x", (1324 + 32 + aw + 14).toFixed(1));
    L.amt.setAttribute("fill", n > 0 ? C.text : C.faint);
    const bump = seg(t, 5.0, 5.3);
    L.amt.setAttribute("transform", `translate(0 ${(-Math.sin(bump * Math.PI) * 6).toFixed(2)})`);

    // dashed link back to the deposit: draws 5.3–5.9, snaps at 6.0
    const d1 = tw(t, 5.3, 0.3, ease.inQuad), d2 = tw(t, 5.6, 0.3, ease.outQuad);
    L.hL.draw(d1); L.hR.draw(d2);
    set(L.linkDot0, { opacity: seg(t, 5.25, 5.35).toFixed(3) });
    set(L.linkDot1, { opacity: seg(t, 5.85, 5.95).toFixed(3) });
    const sn = tw(t, 6.0, 0.7, ease.outCubic);
    const jit = t >= 6.0 && t < 6.12 ? Math.sin(t * 300) * 4 : 0;
    const [mx, my] = L.M;
    place(L.hL.g, { x: -40 * sn + jit, y: 70 * sn * sn, r: 10 * sn, ox: 554, oy: 500, o: 1 - sn });
    place(L.hR.g, { x: 40 * sn - jit, y: 70 * sn * sn, r: -10 * sn, ox: 1574, oy: 450, o: 1 - sn });
    const dotsO = 1 - seg(t, 6.2, 6.7);
    L.linkDot0.setAttribute("opacity", (seg(t, 5.25, 5.35) * dotsO).toFixed(3));
    L.linkDot1.setAttribute("opacity", (seg(t, 5.85, 5.95) * dotsO).toFixed(3));
    const sp = seg(t, 6.0, 6.45);
    L.sparkRays.forEach(({ a, el }, i) => {
      const r0 = 10 + 50 * ease.outCubic(sp), r1 = r0 + 22 * (1 - sp) + (i % 2 ? 6 : 0);
      set(el, { x1: (Math.cos(a) * r0).toFixed(1), y1: (Math.sin(a) * r0).toFixed(1), x2: (Math.cos(a) * r1).toFixed(1), y2: (Math.sin(a) * r1).toFixed(1), opacity: (sp > 0 && sp < 1 ? 1 - sp : 0).toFixed(3) });
    });
    set(L.sparkGlow, { opacity: (sp > 0 && sp < 1 ? Math.sin(sp * Math.PI) : 0).toFixed(3) });
    const pl = tw(t, 6.25, 0.45, (p) => ease.outBack(p, 1.6));
    place(L.pill, { o: seg(t, 6.25, 6.4), s: lerp(0.8, 1, pl), ox: mx, oy: my });

    // closing line 6.1
    L.line.update(t - 6.1, out);

    // lift everything away (7.45–7.95)
    place(L.all, { y: -50 * out, o: 1 - out });
    L.all.style.filter = out > 0 ? `blur(${(out * 12).toFixed(2)}px)` : "none";
  },
};

function bzQ(Q, u) { return bz(Q[0], Q[1], Q[2], Q[3], u); }
