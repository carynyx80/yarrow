// s5 — The Safe: every withdrawal waits. A request is stamped, a 24h countdown ring fills,
// an unexpected request is flagged and cancelled. Global 33.6–43.2 (local 0–9.6).
// Cues (local): 0.0 impact · 0.6/1.0/1.4 ticks (nodes) · 1.8 stamp · 2.1…4.5 clock (every 0.3)
//               4.8 alert · 6.0 cancel · 6.6 soft hit (caption) · 9.0 whoosh exit
let L;

const AY = 372, AX0 = 300, AX1 = 1620, AXM = 960;          // timeline axis
const RC = { x: 960, y: 640 }, RR = 150;                    // countdown ring
const REQ = { x: 120, y: 470, w: 380, h: 132 };             // request card
const BADGE = { x: 1620, y: 500 }, BTN = { x: 1620, y: 616, w: 220, h: 64 };
const T_STAMP = 1.8, T_ALERT = 4.8, T_CANCEL = 6.0, T_CAP = 6.6, T_OUT = 9.0;
const CLOCKS = Array.from({ length: 9 }, (_, i) => 2.1 + i * 0.3);
const STEP = 0.07; // ring fill per clock tick

const fmt = (sec) => {
  sec = Math.max(0, Math.round(sec));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return [h, m, s].map((v) => String(v).padStart(2, "0")).join(":");
};

export default {
  async mount(root, k) {
    const { svg, layer, words, eyebrow, card, stext, C, F } = k;
    const s = layer(root);
    const defs = svg("defs", {}, s);
    const mkGlow = (id, col, o) => { const g = svg("radialGradient", { id }, defs); svg("stop", { offset: "0", "stop-color": col, "stop-opacity": o }, g); svg("stop", { offset: "1", "stop-color": col, "stop-opacity": 0 }, g); };
    mkGlow("s5glow", C.accent, 0.26); mkGlow("s5warn", C.warn, 0.3); mkGlow("s5red", C.danger, 0.3); mkGlow("s5flash", C.accentStrong, 0.6);

    const all = svg("g", {}, s);
    const eb = eyebrow(root, "THE SAFE", { x: 96, y: 112 });
    const headline = words(root, "Every withdrawal waits.", { x: 96, y: 150, size: 88, italicWords: ["waits"] });

    // ---- timeline ----
    const flash = svg("ellipse", { cx: AXM, cy: AY, rx: 520, ry: 70, fill: "url(#s5flash)", opacity: 0 }, all);
    const axL = svg("line", { x1: AXM, y1: AY, x2: AX0, y2: AY, stroke: C.lineStrong, "stroke-width": 2, "stroke-linecap": "round" }, all);
    const axR = svg("line", { x1: AXM, y1: AY, x2: AX1, y2: AY, stroke: C.lineStrong, "stroke-width": 2, "stroke-linecap": "round" }, all);
    const dAxL = k.drawable(axL), dAxR = k.drawable(axR);
    const prog = svg("line", { x1: AX0, y1: AY, x2: AX0, y2: AY, stroke: C.accent, "stroke-width": 2.5, "stroke-linecap": "round", opacity: 0 }, all);
    const conReq = svg("line", { x1: AX0, y1: AY + 12, x2: AX0, y2: REQ.y, stroke: C.lineStrong, "stroke-width": 1.5, "stroke-dasharray": "3 5" }, all);
    const conDel = svg("line", { x1: AXM, y1: AY + 12, x2: AXM, y2: RC.y - RR - 34, stroke: C.lineStrong, "stroke-width": 1.5, "stroke-dasharray": "3 5" }, all);
    const NODES = [{ x: AX0, label: "REQUEST" }, { x: AXM, label: "DELAY" }, { x: AX1, label: "EXECUTE" }].map((n) => {
      const g = svg("g", {}, all);
      const rip = svg("circle", { cx: n.x, cy: AY, r: 10, fill: "none", stroke: C.accent, "stroke-width": 1.5, opacity: 0 }, all);
      const dot = svg("circle", { cx: n.x, cy: AY, r: 10, fill: C.bg, stroke: C.muted, "stroke-width": 2 }, g);
      const core = svg("circle", { cx: n.x, cy: AY, r: 0, fill: C.accent }, g);
      const lbl = stext(all, n.label, { x: n.x, y: AY - 34, size: 18, font: F.mono, color: C.muted, anchor: "middle", ls: 4, weight: 600 });
      return { g, rip, dot, core, lbl, x: n.x };
    });
    const exX = svg("g", { opacity: 0 }, all);
    svg("circle", { cx: AX1, cy: AY, r: 15, fill: C.bg, stroke: C.danger, "stroke-width": 2 }, exX);
    svg("path", { d: `M${AX1 - 5.5} ${AY - 5.5} L${AX1 + 5.5} ${AY + 5.5} M${AX1 + 5.5} ${AY - 5.5} L${AX1 - 5.5} ${AY + 5.5}`, stroke: C.danger, "stroke-width": 2.5, "stroke-linecap": "round" }, exX);

    // ---- request card ----
    const req = svg("g", {}, all);
    const reqIn = svg("g", {}, req);
    const reqRect = card(reqIn, { ...REQ, r: 20 });
    stext(reqIn, "WITHDRAW REQUEST", { x: REQ.x + 28, y: REQ.y + 40, size: 18, font: F.mono, color: C.faint, ls: 3.5, weight: 600 });
    const amt = stext(reqIn, "99.75 USDG", { x: REQ.x + 28, y: REQ.y + 80, size: 30, color: C.text, weight: 600 });
    const to = stext(reqIn, "→ 0x9f…2c", { x: REQ.x + 28, y: REQ.y + 112, size: 20, font: F.mono, color: C.muted, weight: 500 });
    const wA = amt.getComputedTextLength(), wT = to.getComputedTextLength();
    const strikeA = svg("line", { x1: REQ.x + 22, y1: REQ.y + 70, x2: REQ.x + 34 + wA, y2: REQ.y + 70, stroke: C.danger, "stroke-width": 3, "stroke-linecap": "round" }, reqIn);
    const strikeT = svg("line", { x1: REQ.x + 22, y1: REQ.y + 105, x2: REQ.x + 34 + wT, y2: REQ.y + 105, stroke: C.danger, "stroke-width": 2.5, "stroke-linecap": "round" }, reqIn);
    const dSA = k.drawable(strikeA), dST = k.drawable(strikeT);
    // rubber stamp
    const stamp = svg("g", {}, req);
    const SX = REQ.x + REQ.w - 92, SY = REQ.y + 92;
    const stampIn = svg("g", { transform: `rotate(-9 ${SX} ${SY})` }, stamp);
    const stampRect = svg("rect", { x: SX - 76, y: SY - 21, width: 152, height: 42, rx: 6, fill: "none", stroke: C.accent, "stroke-width": 2.5 }, stampIn);
    const stampTxt = stext(stampIn, "REQUESTED", { x: SX, y: SY + 7, size: 19, font: F.mono, color: C.accent, anchor: "middle", ls: 3, weight: 700 });
    const ink = svg("circle", { cx: SX, cy: SY, r: 40, fill: "none", stroke: C.accent, "stroke-width": 1.5, opacity: 0 }, req);

    // ---- countdown ring ----
    const ringG = svg("g", {}, all);
    const rGlow = svg("circle", { cx: RC.x, cy: RC.y, r: 280, fill: "url(#s5glow)", opacity: 0 }, ringG);
    const redGlow = svg("circle", { cx: RC.x, cy: RC.y, r: 280, fill: "url(#s5red)", opacity: 0 }, ringG);
    const ticksG = svg("g", {}, ringG);
    const ticks = Array.from({ length: 60 }, (_, i) => {
      const a = (i / 60) * Math.PI * 2 - Math.PI / 2, r1 = RR + 18, r2 = i % 5 === 0 ? RR + 30 : RR + 25;
      return svg("line", { x1: RC.x + Math.cos(a) * r1, y1: RC.y + Math.sin(a) * r1, x2: RC.x + Math.cos(a) * r2, y2: RC.y + Math.sin(a) * r2, stroke: C.faint, "stroke-width": i % 5 === 0 ? 2 : 1.5, "stroke-linecap": "round" }, ticksG);
    });
    const track = svg("circle", { cx: RC.x, cy: RC.y, r: RR, fill: "none", stroke: C.line, "stroke-width": 10 }, ringG);
    const arc = svg("circle", { cx: RC.x, cy: RC.y, r: RR, fill: "none", stroke: C.accent, "stroke-width": 10, "stroke-linecap": "round", transform: `rotate(-90 ${RC.x} ${RC.y})` }, ringG);
    const dArc = k.drawable(arc);
    const headGlow = svg("circle", { cx: 0, cy: 0, r: 22, fill: "url(#s5flash)", opacity: 0 }, ringG);
    const head = svg("circle", { cx: 0, cy: 0, r: 7, fill: C.accentStrong, opacity: 0 }, ringG);
    const digits = svg("text", { x: RC.x, y: RC.y + 14, "text-anchor": "middle", "font-family": F.mono, "font-size": 46, "font-weight": 500, fill: C.text, "letter-spacing": 1 }, ringG);
    digits.textContent = "24:00:00";
    const sub = stext(ringG, "REMAINING", { x: RC.x, y: RC.y + 54, size: 16, font: F.mono, color: C.faint, anchor: "middle", ls: 4, weight: 600 });
    const subX = stext(ringG, "CANCELLED", { x: RC.x, y: RC.y + 54, size: 16, font: F.mono, color: C.danger, anchor: "middle", ls: 4, weight: 600 });

    // ---- alert badge ----
    const badge = svg("g", {}, all);
    const bW = 340, bH = 60;
    const bGlow = svg("ellipse", { cx: BADGE.x, cy: BADGE.y, rx: 260, ry: 90, fill: "url(#s5warn)", opacity: 0 }, all);
    all.insertBefore(bGlow, badge);
    const bPulse = svg("rect", { x: BADGE.x - bW / 2, y: BADGE.y - bH / 2, width: bW, height: bH, rx: bH / 2, fill: "none", stroke: C.warn, "stroke-width": 1.5, opacity: 0 }, all);
    svg("rect", { x: BADGE.x - bW / 2, y: BADGE.y - bH / 2, width: bW, height: bH, rx: bH / 2, fill: C.warn, "fill-opacity": 0.1, stroke: C.warn, "stroke-width": 1.5 }, badge);
    const tri = svg("g", { transform: `translate(${BADGE.x - bW / 2 + 38} ${BADGE.y})` }, badge);
    svg("path", { d: "M0 -12 L12 10 L-12 10 Z", fill: "none", stroke: C.warn, "stroke-width": 2.2, "stroke-linejoin": "round" }, tri);
    svg("line", { x1: 0, y1: -4, x2: 0, y2: 2.5, stroke: C.warn, "stroke-width": 2.2, "stroke-linecap": "round" }, tri);
    svg("circle", { cx: 0, cy: 6.5, r: 1.4, fill: C.warn }, tri);
    stext(badge, "Unexpected request", { x: BADGE.x - bW / 2 + 64, y: BADGE.y + 8, size: 24, color: C.warn, weight: 600 });

    // ---- cancel button + cursor ----
    const btn = svg("g", {}, all);
    const btnRect = svg("rect", { x: BTN.x - BTN.w / 2, y: BTN.y - BTN.h / 2, width: BTN.w, height: BTN.h, rx: BTN.h / 2, fill: C.danger, "fill-opacity": 0.08, stroke: C.danger, "stroke-width": 1.5 }, btn);
    stext(btn, "Cancel", { x: BTN.x, y: BTN.y + 9, size: 26, color: C.danger, anchor: "middle", weight: 600 });
    const click = svg("circle", { cx: 0, cy: 0, r: 10, fill: "none", stroke: C.text, "stroke-width": 1.5, opacity: 0 }, all);
    const cursor = svg("g", {}, all);
    const curIn = svg("g", {}, cursor);
    svg("path", { d: "M0 0 L0 30 L8 23 L13.5 35 L18 33 L12.5 21.5 L23 21.5 Z", fill: C.text, stroke: C.bg, "stroke-width": 1.8, "stroke-linejoin": "round" }, curIn);

    const caption = words(root, "A stolen key can't pay out instantly.", { x: 96, y: 860, size: 34, font: F.ui, color: C.muted, letterSpacing: "0", stagger: 0.04 });

    L = { all, eb, headline, flash, dAxL, dAxR, prog, conReq, conDel, NODES, exX, req, reqIn, reqRect, dSA, dST, stamp, stampIn, ink, SX, SY,
      ringG, rGlow, redGlow, ticks, track, arc, dArc, head, headGlow, digits, sub, subX, badge, bGlow, bPulse, btn, btnRect, click, cursor, curIn, caption };
  },

  update(t, k) {
    const { seg, tw, ease, lerp, set, place, clamp, C } = k;
    const out = tw(t, T_OUT, 0.55, ease.inCubic), outT = tw(t, T_OUT, 0.45, ease.inQuad);
    place(L.all, { y: -50 * out, o: 1 - out });
    L.all.style.filter = out > 0 ? `blur(${(out * 12).toFixed(2)}px)` : "none";
    const e = tw(t, 0.0, 0.35);
    L.eb.style.opacity = (e * (1 - outT)).toFixed(3);
    L.eb.style.transform = `translateY(${(8 * (1 - e) - 10 * outT).toFixed(2)}px)`;
    L.headline.update(t - 0.12, outT);
    L.caption.update(t - T_CAP, outT);

    // ---- 0.0 impact: axis bursts outward from centre ----
    const ax = tw(t, 0.0, 0.55, ease.outExpo);
    L.dAxL(ax); L.dAxR(ax);
    set(L.flash, { opacity: (t > 0 ? 0.55 * (1 - tw(t, 0.02, 0.6, ease.outQuad)) * tw(t, 0, 0.04) : 0).toFixed(3), rx: (200 + 400 * ax).toFixed(1) });

    // ---- nodes at 0.6 / 1.0 / 1.4 ----
    [0.6, 1.0, 1.4].forEach((tn, i) => {
      const n = L.NODES[i];
      const p = seg(t, tn - 0.03, tn + 0.3);
      place(n.g, { s: p > 0 ? clamp(ease.outBack(p, 2.6), 0, 1.4) : 0, o: p > 0 ? 1 : 0, ox: n.x, oy: AY });
      const lp = tw(t, tn, 0.45);
      set(n.lbl, { opacity: lp.toFixed(3), transform: `translate(0 ${(10 * (1 - lp)).toFixed(2)})` });
      const rp = seg(t, tn, tn + 0.6);
      set(n.rip, { r: (10 + 26 * ease.outCubic(rp)).toFixed(2), opacity: (rp > 0 && rp < 1 ? 0.6 * (1 - rp) : 0).toFixed(3) });
    });
    // request node fills on the stamp; delay node pulses while counting
    const reqOn = tw(t, T_STAMP, 0.2, ease.outBack);
    set(L.NODES[0].core, { r: (5 * reqOn).toFixed(2) });
    set(L.NODES[0].dot, { stroke: t >= T_STAMP ? C.accent : C.muted });
    const counting = t >= 2.1 && t < T_CANCEL;
    const dp = counting ? 0.5 + 0.5 * Math.sin((t - 2.1) * Math.PI * 2 / 0.6) : 0;
    set(L.NODES[1].core, { r: (t >= 2.0 && t < T_CANCEL + 0.4 ? (3.5 + 1.5 * dp) * tw(t, 2.0, 0.2) * (1 - tw(t, T_CANCEL, 0.4)) : 0).toFixed(2) });
    set(L.NODES[1].dot, { stroke: t >= 2.0 && t < T_CANCEL + 0.2 ? C.accent : C.muted });
    // execute node → ✕ after cancel
    const xx = seg(t, T_CANCEL + 0.2, T_CANCEL + 0.5);
    place(L.exX, { s: xx > 0 ? ease.outBack(xx, 2.5) : 0, o: xx > 0 ? 1 : 0, ox: AX1, oy: AY });
    set(L.NODES[2].lbl, { fill: xx > 0.5 ? C.danger : C.muted });

    // ---- 1.8 stamp ----
    const cIn = seg(t, T_STAMP - 0.2, T_STAMP);
    const settle = seg(t, T_STAMP, T_STAMP + 0.35);
    const cs = t < T_STAMP ? lerp(1.12, 1, ease.inCubic(cIn)) : 1 - 0.02 * Math.sin(Math.PI * settle) * (1 - settle);
    place(L.req, { s: cs, o: ease.outQuad(cIn), ox: REQ.x + REQ.w / 2, oy: REQ.y + REQ.h / 2 });
    const st = seg(t, T_STAMP - 0.12, T_STAMP);
    const stS = t < T_STAMP ? lerp(2.2, 1, ease.inCubic(st)) : 1 + 0.06 * (1 - tw(t, T_STAMP, 0.15));
    place(L.stamp, { s: stS, o: st, ox: L.SX, oy: L.SY });
    const ik = seg(t, T_STAMP, T_STAMP + 0.6);
    set(L.ink, { r: (50 + 70 * ease.outCubic(ik)).toFixed(2), opacity: (ik > 0 && ik < 1 ? 0.5 * (1 - ik) : 0).toFixed(3) });
    const conR = drawLine(L.conReq, AY + 12, REQ.y, tw(t, T_STAMP - 0.25, 0.3));
    set(L.conDel, { y2: lerp(AY + 12, RC.y - RR - 34, tw(t, 1.9, 0.35)), opacity: t > 1.9 ? 1 : 0 });
    // request card tints warn on alert, then dims and strikes on cancel
    const warnT = t >= T_ALERT && t < T_CANCEL ? 1 : 0;
    const canc = tw(t, T_CANCEL, 0.5);
    set(L.reqRect, { stroke: warnT ? C.warn : t >= T_CANCEL ? C.danger : C.lineStrong, "stroke-opacity": warnT ? (0.6 + 0.4 * Math.sin((t - T_ALERT) * 8) ** 2).toFixed(3) : t >= T_CANCEL ? lerp(1, 0.45, canc).toFixed(3) : 1 });
    L.dSA(tw(t, T_CANCEL, 0.28, ease.inOutCubic));
    L.dST(tw(t, T_CANCEL + 0.08, 0.28, ease.inOutCubic));
    L.reqIn.setAttribute("opacity", lerp(1, 0.6, tw(t, T_CANCEL + 0.3, 0.5)).toFixed(3));
    L.stampIn.setAttribute("opacity", lerp(1, 0.3, tw(t, T_CANCEL + 0.2, 0.5)).toFixed(3));

    // ---- countdown ring ----
    const rIn = tw(t, 1.75, 0.6);
    place(L.ringG, { s: lerp(0.9, 1, rIn), o: rIn, ox: RC.x, oy: RC.y });
    // stepped fill: each clock tick advances the ring with a small snap
    let fill = 0;
    CLOCKS.forEach((tc) => { fill += STEP * ease.outBack(seg(t, tc, tc + 0.16), 2.2); });
    const creep = 0.02 * seg(t, 4.66, T_CANCEL);
    fill += creep;
    // smooth fill drives the digits so they run fast and continuously
    let smooth = STEP * 9 * seg(t, 2.1, 4.66) + creep;
    const drain = tw(t, T_CANCEL, 0.9, ease.inOutCubic);
    const preFill = STEP * 9 + 0.02;
    if (t >= T_CANCEL) { fill = preFill * (1 - drain); smooth = fill; }
    L.dArc(fill);
    const danger = t >= T_CANCEL;
    set(L.arc, { stroke: danger ? C.danger : C.accent });
    const a = fill * Math.PI * 2 - Math.PI / 2;
    const hx = RC.x + Math.cos(a) * RR, hy = RC.y + Math.sin(a) * RR;
    const hv = fill > 0.004 ? 1 : 0;
    set(L.head, { cx: hx.toFixed(2), cy: hy.toFixed(2), opacity: hv, fill: danger ? C.danger : C.accentStrong });
    set(L.headGlow, { cx: hx.toFixed(2), cy: hy.toFixed(2), opacity: (hv * (0.7 + 0.3 * Math.sin(t * 9))).toFixed(3) });
    L.ticks.forEach((el, i) => {
      const lit = i / 60 < fill - 0.002;
      el.setAttribute("stroke", lit ? (danger ? C.danger : C.accent) : C.faint);
      el.setAttribute("stroke-opacity", lit ? 0.9 : 0.35);
    });
    L.digits.textContent = fmt(86400 * (1 - smooth));
    const dFade = tw(t, T_CANCEL + 0.9, 0.5);
    set(L.digits, { fill: t >= T_CANCEL ? C.muted : C.text, opacity: lerp(1, 0.45, dFade).toFixed(3) });
    const sx = tw(t, T_CANCEL + 0.1, 0.3);
    set(L.sub, { opacity: (1 - sx).toFixed(3) });
    set(L.subX, { opacity: sx.toFixed(3), "letter-spacing": (4 + 6 * (1 - sx)).toFixed(2) });
    const breathe = 0.75 + 0.25 * Math.sin(t * 2.4);
    set(L.rGlow, { opacity: (rIn * (0.35 + 0.65 * clamp(fill / preFill)) * breathe * (1 - tw(t, T_CANCEL, 0.6))).toFixed(3) });
    set(L.redGlow, { opacity: (t >= T_CANCEL ? tw(t, T_CANCEL, 0.1) * (1 - tw(t, T_CANCEL + 0.15, 1.0)) * 0.9 : 0).toFixed(3) });
    // whole ring breathes very slightly
    L.ticks[0].parentNode.setAttribute("transform", `rotate(${(t * 1.5).toFixed(3)} ${RC.x} ${RC.y})`);

    // ---- 4.8 alert badge ----
    const bp = seg(t, T_ALERT - 0.03, T_ALERT + 0.3);
    const bDim = lerp(1, 0.4, tw(t, T_CANCEL + 0.3, 0.5));
    place(L.badge, { s: bp > 0 ? ease.outBack(bp, 2.4) : 0, o: (bp > 0 ? 1 : 0) * bDim, ox: BADGE.x, oy: BADGE.y });
    const bq = (Math.max(0, t - T_ALERT) % 0.6) / 0.6;
    const pulsing = t >= T_ALERT && t < T_CANCEL;
    const pw = 340 + 40 * ease.outCubic(bq), ph = 60 + 40 * ease.outCubic(bq);
    set(L.bPulse, { x: BADGE.x - pw / 2, y: BADGE.y - ph / 2, width: pw, height: ph, rx: ph / 2, opacity: pulsing ? (0.6 * (1 - bq)).toFixed(3) : 0 });
    set(L.bGlow, { opacity: (bp > 0 ? tw(t, T_ALERT, 0.15) * (0.6 + 0.4 * Math.sin((t - T_ALERT) * 5)) * (1 - tw(t, T_CANCEL, 0.5)) : 0).toFixed(3) });

    // ---- cancel button, cursor, press at 6.0 ----
    const bIn = tw(t, 5.0, 0.5);
    const press = t >= T_CANCEL ? Math.sin(Math.PI * seg(t, T_CANCEL, T_CANCEL + 0.28)) : 0;
    const pre = tw(t, T_CANCEL - 0.06, 0.06);
    place(L.btn, { y: 14 * (1 - bIn), s: t < T_CANCEL ? 1 - 0.02 * pre : 1 - 0.07 * press, o: bIn * lerp(1, 0.55, tw(t, T_CANCEL + 0.5, 0.6)), ox: BTN.x, oy: BTN.y });
    set(L.btnRect, { "fill-opacity": (0.08 + 0.3 * (t >= T_CANCEL ? 1 - tw(t, T_CANCEL, 0.6) : 0)).toFixed(3) });
    const mv = tw(t, 5.15, 0.7, ease.inOutCubic);
    const cx = lerp(1790, BTN.x + 22, mv) + 30 * Math.sin(Math.PI * mv), cy = lerp(840, BTN.y + 6, mv);
    const cO = tw(t, 5.1, 0.25) * (1 - tw(t, 6.7, 0.4));
    const cS = 1 - 0.12 * (t < T_CANCEL ? pre : 1 - tw(t, T_CANCEL, 0.2));
    place(L.cursor, { x: cx, y: cy, o: cO });
    L.curIn.setAttribute("transform", `scale(${cS.toFixed(3)})`);
    const ck = seg(t, T_CANCEL, T_CANCEL + 0.5);
    set(L.click, { cx: (BTN.x + 22).toFixed(1), cy: (BTN.y + 6).toFixed(1), r: (8 + 36 * ease.outCubic(ck)).toFixed(2), opacity: (ck > 0 && ck < 1 ? 0.7 * (1 - ck) : 0).toFixed(3) });

    // ---- timeline progress: request → delay on stamp, then advances toward execute with the ring ----
    let px = AX0;
    if (t >= T_STAMP) px = lerp(AX0, AXM, tw(t, T_STAMP, 0.3, ease.inOutCubic));
    if (t >= 2.1) px = AXM + (AX1 - AXM) * fill / 1;
    set(L.prog, { x2: px.toFixed(1), opacity: t >= T_STAMP ? (danger ? lerp(1, 0.25, drain) : 1) : 0, stroke: danger ? C.danger : C.accent });

    function drawLine(el, y0, y1, p) { set(el, { y2: lerp(y0, y1, p), opacity: p > 0.001 ? 1 : 0 }); return p; }
  },
};
