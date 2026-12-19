// s8 — Proof (58.0–64.0). "Custodial, and open about it." A balance weighs what is held on-chain against
// what is owed to users, settles level and stamps "Covered". The company wallet chip and two honest pills
// ("Custodial", "Unaudited") land on the right, then the line "Anyone can check the reserves, live."
// Local time t = seconds since scene start.
let L;

const PX = 640, PY = 430, HALF = 340, DROP = 92, CW = 360, CH = 150; // pivot, half beam, hanger drop, pan card size
const HELD = 1248900, OWED = 1241350;
const fmt = (n) => Math.round(n).toLocaleString("en-US");

export default {
  async mount(root, k) {
    const { svg, layer, words, eyebrow, div, glass, C, F } = k;
    const s = layer(root);
    const defs = svg("defs", {}, s);
    const pg = svg("linearGradient", { id: "s8-post", x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
    svg("stop", { offset: 0, "stop-color": "#FFFFFF", "stop-opacity": 0.34 }, pg);
    svg("stop", { offset: 1, "stop-color": "#FFFFFF", "stop-opacity": 0.06 }, pg);
    const bg = svg("linearGradient", { id: "s8-beam", x1: 0, y1: 0, x2: 1, y2: 0 }, defs);
    svg("stop", { offset: 0, "stop-color": "#FFFFFF", "stop-opacity": 0.18 }, bg);
    svg("stop", { offset: 0.5, "stop-color": "#FFFFFF", "stop-opacity": 0.55 }, bg);
    svg("stop", { offset: 1, "stop-color": "#FFFFFF", "stop-opacity": 0.18 }, bg);
    const sg = svg("radialGradient", { id: "s8-safe" }, defs);
    svg("stop", { offset: 0, "stop-color": C.safe, "stop-opacity": 0.32 }, sg);
    svg("stop", { offset: 1, "stop-color": C.safe, "stop-opacity": 0 }, sg);

    const all = svg("g", {}, s);
    // soft coral bloom behind the pivot
    const bloom = svg("ellipse", { cx: PX, cy: PY + 120, rx: 560, ry: 380, fill: "url(#coralFade)", opacity: 0 }, all);

    // ---- the balance ----
    const scale = svg("g", {}, all);
    const shadow = svg("ellipse", { cx: PX, cy: 842, rx: 190, ry: 14, fill: "#000", opacity: 0.5 }, scale);
    const base = svg("rect", { x: PX - 120, y: 818, width: 240, height: 16, rx: 8, fill: "url(#glassFill)", stroke: "url(#glassStroke)", "stroke-width": 1.2 }, scale);
    const post = svg("rect", { x: PX - 3, y: PY, width: 6, height: 818 - PY, rx: 3, fill: "url(#s8-post)" }, scale);
    // pans (each: two strings + glass card with label and number)
    const pan = (side, label) => {
      const g = svg("g", {}, scale);
      const sL = svg("line", { stroke: "rgba(255,255,255,.28)", "stroke-width": 1.5 }, g);
      const sR = svg("line", { stroke: "rgba(255,255,255,.28)", "stroke-width": 1.5 }, g);
      const body = svg("g", {}, g);
      glass(body, { x: -CW / 2, y: 0, w: CW, h: CH, r: 24 });
      k.stext(body, label, { x: -CW / 2 + 28, y: 50, size: 26, color: C.muted, weight: 600, ls: -0.2 });
      const num = k.stext(body, "0", { x: -CW / 2 + 28, y: 114, size: 46, font: F.mono, color: C.text, weight: 500, ls: -1 });
      const unit = k.stext(body, "USDG", { x: CW / 2 - 28, y: 50, size: 22, font: F.mono, color: C.faint, anchor: "end", weight: 500 });
      return { g, sL, sR, body, num, unit, side };
    };
    const left = pan(-1, "Held on-chain");
    const right = pan(1, "Owed to users");
    // beam above the pans so its caps cover the string apexes
    const beamG = svg("g", {}, scale);
    const beam = svg("rect", { x: -HALF, y: -4, width: HALF * 2, height: 8, rx: 4, fill: "url(#s8-beam)" }, beamG);
    const capL = svg("circle", { cx: -HALF, cy: 0, r: 7, fill: "#1C1C1F", stroke: "rgba(255,255,255,.45)", "stroke-width": 1.5 }, beamG);
    const capR = svg("circle", { cx: HALF, cy: 0, r: 7, fill: "#1C1C1F", stroke: "rgba(255,255,255,.45)", "stroke-width": 1.5 }, beamG);
    const beamLine = svg("line", { x1: -HALF, y1: 0, x2: HALF, y2: 0, stroke: "rgba(255,255,255,.55)", "stroke-width": 2, "stroke-linecap": "round" }, scale);
    const beamDraw = k.drawable(beamLine);
    const pivotRing = svg("circle", { cx: PX, cy: PY, r: 15, fill: C.bg, stroke: C.accent, "stroke-width": 2.5 }, scale);
    const pivotDot = svg("circle", { cx: PX, cy: PY, r: 5, fill: C.accent }, scale);
    const pivotGlow = svg("circle", { cx: PX, cy: PY, r: 60, fill: "url(#coralFade)", opacity: 0 }, scale);
    // tilt readout above the pivot
    const tilt = k.stext(scale, "9.0°", { x: PX, y: PY - 40, size: 24, font: F.mono, color: C.faint, anchor: "middle", weight: 500 });

    // ---- Covered badge (sits on the post) ----
    const badge = svg("g", {}, all);
    const bgl = svg("circle", { cx: PX, cy: 690, r: 150, fill: "url(#s8-safe)" }, badge);
    svg("rect", { x: PX - 128, y: 662, width: 256, height: 58, rx: 29, fill: "#0F1A14", stroke: "rgba(89,212,153,.55)", "stroke-width": 1.5 }, badge);
    svg("circle", { cx: PX - 88, cy: 691, r: 15, fill: C.safe }, badge);
    const tick = svg("path", { d: `M ${PX - 95} 691 l 5 5 l 10 -11`, fill: "none", stroke: "#0B1410", "stroke-width": 3.2, "stroke-linecap": "round", "stroke-linejoin": "round" }, badge);
    const tickDraw = k.drawable(tick);
    k.stext(badge, "Covered", { x: PX - 62, y: 702, size: 30, color: C.safe, weight: 700, ls: -0.6 });
    const ring = svg("rect", { x: PX - 128, y: 662, width: 256, height: 58, rx: 29, fill: "none", stroke: C.safe, "stroke-width": 2 }, all);

    // ---- header ----
    const eb = eyebrow(root, "Proof of reserves", { x: 96, y: 104 });
    const head = words(root, "Custodial, and open about it.", { x: 96, y: 146, size: 84, weight: 700, maxWidth: 1400, accentWords: ["open"] });

    // ---- right column: company wallet chip ----
    const RX = 1236, RW = 588;
    const chip = div({ position: "absolute", left: `${RX}px`, top: "404px", width: `${RW}px`, height: "128px", boxSizing: "border-box", borderRadius: "26px",
      background: "linear-gradient(180deg, rgba(26,26,29,.94), rgba(14,14,16,.94))", border: "1px solid rgba(255,255,255,.12)",
      boxShadow: "0 1px 0 rgba(255,255,255,.08) inset, 0 24px 60px rgba(0,0,0,.45)", display: "flex", alignItems: "center", padding: "0 30px", gap: "24px" }, root);
    const tile = div({ width: "68px", height: "68px", borderRadius: "18px", flex: "none", background: "linear-gradient(160deg, #FF8585 0%, #E5484D 100%)",
      boxShadow: "0 1px 0 rgba(255,255,255,.35) inset, 0 8px 24px rgba(255,99,99,.35)", display: "flex", alignItems: "center", justifyContent: "center" }, chip);
    tile.innerHTML = `<svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H18a1 1 0 0 1 1 1v2"/><path d="M3 7.5V18a1 1 0 0 0 1 1h15a1 1 0 0 0 1-1v-3"/><path d="M21 9h-5a3 3 0 0 0 0 6h5z"/></svg>`;
    const txt = div({ display: "flex", flexDirection: "column", gap: "6px", flex: "1" }, chip);
    div({ font: `600 26px ${F.ui}`, color: C.muted, letterSpacing: "-0.01em" }, txt, "Company wallet");
    const addr = div({ font: `500 38px ${F.mono}`, color: C.text, letterSpacing: "-0.02em", whiteSpace: "pre", height: "46px" }, txt, "");
    const live = div({ display: "flex", alignItems: "center", gap: "10px", font: `600 22px ${F.mono}`, color: C.accentStrong, flex: "none", alignSelf: "flex-start", marginTop: "28px" }, chip);
    const liveDot = div({ width: "12px", height: "12px", borderRadius: "50%", background: C.accent }, live);
    div({}, live, "LIVE");

    // ---- honest pills ----
    const pill = (x, label, grad, glyph) => {
      const el = div({ position: "absolute", left: `${x}px`, top: "568px", height: "84px", boxSizing: "border-box", borderRadius: "999px",
        background: "rgba(255,255,255,.045)", border: "1px solid rgba(255,255,255,.16)", boxShadow: "0 1px 0 rgba(255,255,255,.08) inset, 0 16px 40px rgba(0,0,0,.4)",
        display: "flex", alignItems: "center", gap: "16px", padding: "0 34px 0 16px", font: `650 36px ${F.ui}`, color: C.text, letterSpacing: "-0.02em", whiteSpace: "nowrap" }, root);
      const ic = div({ width: "52px", height: "52px", borderRadius: "999px", flex: "none", background: grad, display: "flex", alignItems: "center", justifyContent: "center",
        boxShadow: "0 1px 0 rgba(255,255,255,.3) inset" }, el);
      ic.innerHTML = glyph;
      div({}, el, label);
      return el;
    };
    const p1 = pill(RX, "Custodial", "linear-gradient(160deg, #7FD3FF, #2E9BDB)",
      `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#06131C" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10 12 4l9 6"/><path d="M5 10v8M9.7 10v8M14.3 10v8M19 10v8"/><path d="M3 20h18"/></svg>`);
    const p2 = pill(RX + 300, "Unaudited", "linear-gradient(160deg, #FFD966, #E5A800)",
      `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#1C1400" stroke-width="2.6" stroke-linecap="round"><path d="M12 6v8"/><path d="M12 18.5v.01"/></svg>`);

    // ---- caption ----
    const cap = words(root, "Anyone can check the reserves, live.", { x: RX, y: 708, size: 40, weight: 500, color: C.muted, maxWidth: RW, letterSpacing: "-0.01em", lineHeight: 1.2, accentWords: ["live"] });

    L = { root, all, bloom, scale, shadow, base, post, left, right, beamG, capL, capR, beam, beamLine, beamDraw, pivotRing, pivotDot, pivotGlow, tilt,
      badge, bgl, tickDraw, ring, eb, head, chip, addr, liveDot, p1, p2, cap };
  },

  update(t, k) {
    const { tw, ease, seg, set, place, clamp, C } = k;
    const out = tw(t, 5.45, 0.5, ease.inCubic);

    // header (0.0–1.0)
    const ebp = tw(t, 0.0, 0.35);
    L.eb.style.opacity = (ebp * (1 - out)).toFixed(3);
    L.eb.style.transform = `translateY(${((1 - ebp) * 10 - out * 10).toFixed(1)}px)`;
    L.head.update(t - 0.1, out);

    // balance structure: post rises 0.35–0.85, beam draws 0.6–1.05
    set(L.bloom, { opacity: (0.75 * tw(t, 0.4, 1.4) * (1 - out)).toFixed(3) });
    const pr = tw(t, 0.3, 0.55, ease.outCubic);
    set(L.post, { y: (818 - (818 - PY) * pr).toFixed(1), height: ((818 - PY) * pr).toFixed(1) });
    const bp = tw(t, 0.25, 0.45);
    set(L.base, { opacity: bp.toFixed(3) }); set(L.shadow, { opacity: (0.5 * bp).toFixed(3) });
    const bd = tw(t, 0.6, 0.45, ease.inOutCubic);

    // tilt: starts right-heavy (owed > held so far), settles level with a spring as the held counter fills
    const fill = tw(t, 1.05, 1.25, ease.inOutCubic);
    const u = Math.max(0, t - 2.3);
    const ang = 9 * (1 - fill) - (u > 0 ? 1.8 * Math.exp(-4.5 * u) * Math.sin(u * 13) : 0);
    const rad = (ang * Math.PI) / 180, cx = Math.cos(rad) * HALF, cy = Math.sin(rad) * HALF;
    // beam is drawn as a line first, then the solid beam takes over
    L.beamDraw(bd * (1 - tw(t, 1.05, 0.15)));
    const solid = tw(t, 1.0, 0.15);
    L.beamG.setAttribute("transform", `translate(${PX} ${PY}) rotate(${ang.toFixed(3)})`);
    L.beamG.setAttribute("opacity", solid.toFixed(3));
    L.beamLine.setAttribute("transform", `translate(${PX} ${PY}) rotate(${ang.toFixed(3)})`);
    const pv = tw(t, 0.55, 0.4, (p) => ease.outBack(p, 2.2));
    L.pivotRing.setAttribute("r", (15 * pv).toFixed(2)); L.pivotDot.setAttribute("r", (5 * pv).toFixed(2));

    // pans drop in 0.85–1.35 (right first so the beam's tilt reads), counters run
    const panState = (P, endX, endY, a) => {
      const d = tw(t, a, 0.55, (p) => ease.outBack(p, 1.4));
      const o = tw(t, a, 0.25);
      const top = endY + DROP - (1 - d) * 40;
      P.body.setAttribute("transform", `translate(${endX.toFixed(1)} ${top.toFixed(1)})`);
      set(P.sL, { x1: endX, y1: endY, x2: endX - CW / 2 + 36, y2: top + 1 });
      set(P.sR, { x1: endX, y1: endY, x2: endX + CW / 2 - 36, y2: top + 1 });
      P.g.setAttribute("opacity", o.toFixed(3));
    };
    panState(L.right, PX + cx, PY + cy, 0.8);
    panState(L.left, PX - cx, PY - cy, 0.95);
    L.right.num.textContent = fmt(OWED);
    L.left.num.textContent = fmt(HELD * fill);
    const lvl = seg(t, 2.2, 2.5);
    L.left.num.setAttribute("fill", fill >= 1 ? C.text : "#D8D8DA");
    L.tilt.textContent = `${Math.abs(ang).toFixed(1)}°`;
    set(L.tilt, { opacity: (tw(t, 0.9, 0.3) * (1 - out)).toFixed(3), fill: lvl > 0.5 && Math.abs(ang) < 0.05 ? C.safe : C.faint });
    set(L.pivotGlow, { opacity: (0.9 * Math.sin(Math.PI * seg(t, 2.35, 3.2))).toFixed(3) });

    // Covered badge stamps at 2.5
    const bpop = tw(t, 2.5, 0.5, (p) => ease.outBack(p, 2.4));
    place(L.badge, { s: 0.7 + 0.3 * bpop, o: tw(t, 2.5, 0.18), ox: PX, oy: 691 });
    L.tickDraw(tw(t, 2.62, 0.3, ease.outCubic));
    const rp = seg(t, 2.55, 3.25);
    place(L.ring, { s: 1 + 0.35 * ease.outCubic(rp), o: rp > 0 && rp < 1 ? 0.8 * (1 - rp) : 0, ox: PX, oy: 691 });
    set(L.bgl, { opacity: (0.6 + 0.4 * Math.sin(Math.PI * seg(t, 2.5, 3.4))).toFixed(3) });

    // the whole balance group lifts with the exit
    place(L.all, { y: -40 * out, o: 1 - out });
    L.all.style.filter = out > 0 ? `blur(${(out * 10).toFixed(2)}px)` : "none";

    // right column: wallet chip slides in at 3.0, address types 3.15–3.5
    const cp = tw(t, 3.0, 0.6, ease.outQuart);
    L.chip.style.opacity = (tw(t, 3.0, 0.25) * (1 - out)).toFixed(3);
    L.chip.style.transform = `translateX(${((1 - cp) * 70).toFixed(1)}px) translateY(${(-out * 40).toFixed(1)}px)`;
    L.chip.style.filter = out > 0 ? `blur(${(out * 10).toFixed(2)}px)` : "none";
    L.addr.textContent = k.typed("0xd1e6…c153", seg(t, 3.15, 3.5));
    const pulse = (t * 2) % 1; // beat-locked pulse
    L.liveDot.style.boxShadow = `0 0 0 ${(pulse * 10).toFixed(1)}px rgba(255,99,99,${(0.45 * (1 - pulse)).toFixed(3)})`;

    // pills pop at 3.5 and 3.75
    const pillAnim = (el, a) => {
      const p = tw(t, a, 0.5, (q) => ease.outBack(q, 2.0));
      el.style.opacity = (tw(t, a, 0.2) * (1 - out)).toFixed(3);
      el.style.transform = `translateY(${((1 - p) * 24 - out * 40).toFixed(1)}px) scale(${(0.85 + 0.15 * p).toFixed(4)})`;
      el.style.filter = out > 0 ? `blur(${(out * 10).toFixed(2)}px)` : "none";
    };
    pillAnim(L.p1, 3.5); pillAnim(L.p2, 3.75);

    // caption 3.95
    L.cap.update(t - 3.95, out);
    L.cap.box.style.filter = out > 0 ? `blur(${(out * 10).toFixed(2)}px)` : "none";
  },
};
