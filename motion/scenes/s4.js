// s4 — Withdraw: the note slides into a proving seal, the proof verifies, the payout lands on a fresh
// address, and an attempted link back to the deposit breaks. Global 24.0–33.6 (local 0–9.6).
// Cues (local): 0.6 riser → 3.0 impact+chime (check, rings lock) · 3.6 payout leaves · 5.4 coin lands
//               7.2 glitch (link breaks, red ✕) · 9.0 whoosh exit
let L;

const CX = 960, CY = 540;                    // seal centre
const DEP = { x: 120, y: 476, w: 380, h: 168 };   // deposit card
const FRESH = { x: 1420, y: 476, w: 380, h: 168 }; // fresh address card
const LAND = { x: FRESH.x + 80, y: FRESH.y + 84 };
const T_IMPACT = 3.0, T_PAY = 3.6, T_LAND = 5.4, T_BREAK = 7.2, T_OUT = 9.0;
// attempted link: quadratic bezier from deposit card top to fresh card top, arcing over the seal
const P0 = { x: DEP.x + DEP.w / 2, y: DEP.y - 6 }, P1 = { x: 960, y: 190 }, P2 = { x: FRESH.x + FRESH.w / 2, y: FRESH.y - 6 };
const bz = (u) => ({
  x: (1 - u) * (1 - u) * P0.x + 2 * u * (1 - u) * P1.x + u * u * P2.x,
  y: (1 - u) * (1 - u) * P0.y + 2 * u * (1 - u) * P1.y + u * u * P2.y,
});
const bzPath = (a, b, dx = 0, dy = 0) => {
  if (b - a < 0.002) return "M0 0";
  const n = Math.max(2, Math.ceil((b - a) * 60));
  let d = "";
  for (let i = 0; i <= n; i++) { const p = bz(a + ((b - a) * i) / n); d += `${i ? "L" : "M"}${(p.x + dx).toFixed(1)} ${(p.y + dy).toFixed(1)}`; }
  return d;
};
const U_BREAK = 0.62;
// rings: radius, dash (in degrees via pathLength=360), speed (deg/s), stroke width, opacity
const RINGS = [
  { r: 96, dash: "6 6", period: 12, speed: 46, sw: 2, o: 0.9 },
  { r: 128, dash: "22 8", period: 30, speed: -28, sw: 2, o: 0.75 },
  { r: 160, dash: "1.5 4.5", period: 6, speed: 14, sw: 3, o: 0.6 },
  { r: 190, dash: "40 8 4 8", period: 60, speed: -9, sw: 1.5, o: 0.55 },
];
// counter progress: monotonic, a touch of acceleration toward the end
const proveP = (t, k) => { const s = k.seg(t, 0.6, T_IMPACT); return 0.45 * s + 0.55 * k.ease.inOutCubic(s); };

function coin(k, parent, label) {
  const { svg, C, F } = k;
  const g = svg("g", {}, parent);
  const inner = svg("g", {}, g);
  svg("circle", { cx: 0, cy: 0, r: 46, fill: C.accent }, inner);
  svg("circle", { cx: 0, cy: 0, r: 38, fill: "none", stroke: "#8E8068", "stroke-width": 1.5, "stroke-opacity": 0.7 }, inner);
  const a = svg("text", { x: 0, y: 3, "text-anchor": "middle", "font-family": F.mono, "font-weight": 700, "font-size": label.length > 3 ? 21 : 26, fill: C.bg }, inner); a.textContent = label;
  const b = svg("text", { x: 0, y: 23, "text-anchor": "middle", "font-family": F.mono, "font-weight": 600, "font-size": 16, fill: "#3A342A", "letter-spacing": 1 }, inner); b.textContent = "USDG";
  return { g, inner };
}

export default {
  async mount(root, k) {
    const { svg, layer, words, card, stext, C, F } = k;
    const s = layer(root);
    const defs = svg("defs", {}, s);
    const mkGlow = (id, col, o) => { const g = svg("radialGradient", { id }, defs); svg("stop", { offset: "0", "stop-color": col, "stop-opacity": o }, g); svg("stop", { offset: "1", "stop-color": col, "stop-opacity": 0 }, g); };
    mkGlow("s4glow", C.accent, 0.28); mkGlow("s4green", C.safe, 0.34); mkGlow("s4red", C.danger, 0.4);

    const all = svg("g", {}, s);
    const headline = words(root, "Withdraw with a proof.", { x: 96, y: 150, size: 88 });

    // ---- seal ----
    const sealOuter = svg("g", {}, all);
    const glow = svg("circle", { cx: CX, cy: CY, r: 330, fill: "url(#s4glow)", opacity: 0 }, sealOuter);
    const gGlow = svg("circle", { cx: CX, cy: CY, r: 300, fill: "url(#s4green)", opacity: 0 }, sealOuter);
    const seal = svg("g", {}, sealOuter);
    const ticks = svg("g", {}, seal);
    const tickEls = Array.from({ length: 72 }, (_, i) => {
      const a = (i / 72) * Math.PI * 2, r1 = 226, r2 = i % 6 === 0 ? 240 : 233;
      return svg("line", { x1: CX + Math.cos(a) * r1, y1: CY + Math.sin(a) * r1, x2: CX + Math.cos(a) * r2, y2: CY + Math.sin(a) * r2, stroke: C.accent, "stroke-width": 1.5, "stroke-opacity": i % 6 === 0 ? 0.55 : 0.25, opacity: 0 }, ticks);
    });
    const track = svg("circle", { cx: CX, cy: CY, r: 212, fill: "none", stroke: C.line, "stroke-width": 2, opacity: 0 }, seal);
    const arc = svg("circle", { cx: CX, cy: CY, r: 212, fill: "none", stroke: C.accent, "stroke-width": 3, "stroke-linecap": "round", transform: `rotate(-90 ${CX} ${CY})` }, seal);
    const drawArc = k.drawable(arc);
    const ringEls = RINGS.map((R) => {
      const g = svg("g", {}, seal);
      const c = svg("circle", { cx: CX, cy: CY, r: R.r, fill: "none", stroke: C.accent, "stroke-width": R.sw, "stroke-opacity": R.o, pathLength: 360, "stroke-dasharray": R.dash }, g);
      return { g, c };
    });
    const core = svg("circle", { cx: CX, cy: CY, r: 0, fill: C.accent, opacity: 0.9 }, seal);
    const coreHalo = svg("circle", { cx: CX, cy: CY, r: 0, fill: "none", stroke: C.accent, "stroke-width": 1.5 }, seal);
    // check
    const checkG = svg("g", {}, seal);
    svg("circle", { cx: CX, cy: CY, r: 60, fill: C.safe, "fill-opacity": 0.14, stroke: C.safe, "stroke-width": 2 }, checkG);
    const checkPath = svg("path", { d: `M${CX - 25} ${CY + 2} L${CX - 7} ${CY + 20} L${CX + 27} ${CY - 18}`, fill: "none", stroke: C.safe, "stroke-width": 6, "stroke-linecap": "round", "stroke-linejoin": "round" }, checkG);
    const drawCheck = k.drawable(checkPath);
    const burst = svg("circle", { cx: CX, cy: CY, r: 60, fill: "none", stroke: C.safe, "stroke-width": 2, opacity: 0 }, seal);
    // labels under the seal
    const lblProve = svg("text", { x: CX, y: CY + 286, "text-anchor": "middle", "font-family": F.mono, "font-size": 22, "font-weight": 500, "letter-spacing": 1.5, fill: C.muted, "xml:space": "preserve" }, sealOuter);
    const tsLbl = svg("tspan", {}, lblProve); tsLbl.textContent = "Groth16 · proving   ";
    const tsNum = svg("tspan", { fill: C.accent }, lblProve); tsNum.textContent = "  0%";
    const lblOk = svg("text", { x: CX, y: CY + 286, "text-anchor": "middle", "font-family": F.mono, "font-size": 22, "font-weight": 500, "letter-spacing": 1.5, fill: C.safe, opacity: 0 }, sealOuter);
    lblOk.textContent = "verified · nullifier spent";

    // ---- deposit card ----
    const dep = svg("g", {}, all);
    const depRect = card(dep, { ...DEP, r: 22 });
    const depCoin = coin(k, dep, "100"); depCoin.g.setAttribute("transform", `translate(${DEP.x + 80} ${DEP.y + 84})`);
    stext(dep, "DEPOSIT", { x: DEP.x + 150, y: DEP.y + 56, size: 18, font: F.mono, color: C.faint, ls: 3.5, weight: 600 });
    stext(dep, "100 USDG", { x: DEP.x + 150, y: DEP.y + 92, size: 28, color: C.text, weight: 600 });
    stext(dep, "0x3f9a…c41e", { x: DEP.x + 150, y: DEP.y + 124, size: 20, font: F.mono, color: C.muted, weight: 500 });

    // ---- note card (slides into the seal) ----
    const note = svg("g", {}, all);
    const noteIn = svg("g", {}, note);
    card(noteIn, { x: -190, y: -42, w: 380, h: 84, r: 20, fill: C.raised });
    const lk = svg("g", { transform: "translate(-150 0)" }, noteIn);
    svg("rect", { x: -11, y: -4, width: 22, height: 17, rx: 4, fill: C.accent }, lk);
    svg("path", { d: "M-6.5 -4 V-9 a6.5 6.5 0 0 1 13 0 V-4", fill: "none", stroke: C.accent, "stroke-width": 2.5 }, lk);
    stext(noteIn, "yarrownote-v1-3xQf…h7Lp", { x: -122, y: 7, size: 20, font: F.mono, color: C.text, weight: 500 });

    // ---- fresh address card ----
    const fresh = svg("g", {}, all);
    const freshRect = card(fresh, { ...FRESH, r: 22 });
    const slot = svg("circle", { cx: LAND.x, cy: LAND.y, r: 46, fill: "none", stroke: C.lineStrong, "stroke-width": 1.5, "stroke-dasharray": "5 6" }, fresh);
    stext(fresh, "FRESH ADDRESS", { x: FRESH.x + 150, y: FRESH.y + 56, size: 18, font: F.mono, color: C.faint, ls: 3.5, weight: 600 });
    stext(fresh, "0x9f…2c", { x: FRESH.x + 150, y: FRESH.y + 94, size: 28, font: F.mono, color: C.text, weight: 500 });
    const recv = stext(fresh, "+ 99.75 USDG", { x: FRESH.x + 150, y: FRESH.y + 128, size: 22, font: F.mono, color: C.safe, weight: 500 });
    const ripple = svg("circle", { cx: LAND.x, cy: LAND.y, r: 46, fill: "none", stroke: C.accent, "stroke-width": 2, opacity: 0 }, fresh);

    // ---- payout coin + trail ----
    const trail = svg("path", { d: "M0 0", fill: "none", stroke: C.accent, "stroke-width": 2, "stroke-linecap": "round", opacity: 0 }, all);
    const pay = coin(k, all, "99.75");

    // ---- attempted link + break ----
    const linkA = svg("path", { d: "M0 0", fill: "none", stroke: C.text, "stroke-width": 2, "stroke-dasharray": "8 9", "stroke-linecap": "round", opacity: 0 }, all);
    const linkB = svg("path", { d: "M0 0", fill: "none", stroke: C.danger, "stroke-width": 2, "stroke-dasharray": "8 9", "stroke-linecap": "round", opacity: 0 }, all);
    const linkHead = svg("circle", { cx: 0, cy: 0, r: 4, fill: C.text, opacity: 0 }, all);
    const startDot = svg("circle", { cx: P0.x, cy: P0.y, r: 5, fill: C.text, opacity: 0 }, all);
    const bp = bz(U_BREAK);
    const xG = svg("g", {}, all);
    const redGlow = svg("circle", { cx: bp.x, cy: bp.y, r: 90, fill: "url(#s4red)", opacity: 0 }, all);
    const xRing = svg("circle", { cx: bp.x, cy: bp.y, r: 26, fill: C.bg, stroke: C.danger, "stroke-width": 2 }, xG);
    svg("path", { d: `M${bp.x - 9} ${bp.y - 9} L${bp.x + 9} ${bp.y + 9} M${bp.x + 9} ${bp.y - 9} L${bp.x - 9} ${bp.y + 9}`, stroke: C.danger, "stroke-width": 3.5, "stroke-linecap": "round" }, xG);
    const xBurst = svg("circle", { cx: bp.x, cy: bp.y, r: 26, fill: "none", stroke: C.danger, "stroke-width": 1.5, opacity: 0 }, all);
    all.insertBefore(redGlow, linkA);

    const caption = words(root, "The proof never says which deposit was yours.", { x: 96, y: 860, size: 34, font: F.ui, color: C.muted, letterSpacing: "0", stagger: 0.04 });

    // deterministic glitch jitter table
    const r = k.rng(404);
    const jit = Array.from({ length: 12 }, () => [(r() - 0.5) * 2, (r() - 0.5) * 2]);
    L = { all, headline, sealOuter, seal, glow, gGlow, tickEls, track, drawArc, arc, ringEls, core, coreHalo, checkG, drawCheck, burst, lblProve, tsNum, lblOk,
      dep, depRect, note, fresh, freshRect, slot, recv, ripple, trail, pay, linkA, linkB, linkHead, startDot, xG, xRing, redGlow, xBurst, caption, jit };
  },

  update(t, k) {
    const { seg, tw, ease, lerp, set, place, clamp, C } = k;
    const out = tw(t, T_OUT, 0.55, ease.inCubic);
    place(L.all, { y: -50 * out, o: 1 - out });
    L.all.style.filter = out > 0 ? `blur(${(out * 12).toFixed(2)}px)` : "none";
    const outT = Math.min(1, tw(t, T_OUT, 0.45, ease.inQuad));
    L.headline.update(t - 0.15, outT);
    L.caption.update(t - 7.4, outT);

    // ---- cards in ----
    const dIn = tw(t, 0.25, 0.7);
    place(L.dep, { y: 24 * (1 - dIn), o: dIn });
    const nIn = tw(t, 0.4, 0.6);
    // note flies into the seal 0.9 → 1.7
    const fly = seg(t, 0.95, 1.7), fe = ease.inOutCubic(fly);
    const nx0 = DEP.x + DEP.w / 2, ny0 = 370;
    const nx = lerp(nx0, CX, fe), ny = lerp(ny0, CY, fe) - 70 * Math.sin(Math.PI * fe);
    place(L.note, { x: nx, y: ny + 20 * (1 - nIn), s: lerp(1, 0.18, ease.inCubic(fly)), o: nIn * (1 - seg(fly, 0.7, 1)) });

    // ---- seal assemble ----
    const sealIn = tw(t, 0.55, 0.6);
    L.tickEls.forEach((el, i) => el.setAttribute("opacity", tw(t, 0.6 + (i % 72) * 0.012, 0.3).toFixed(3)));
    set(L.track, { opacity: (sealIn * 0.9).toFixed(3) });
    const p = proveP(t, k);
    // arc snaps fully closed exactly on the impact
    L.drawArc(t < T_IMPACT ? p * 0.985 : 1);
    set(L.arc, { stroke: t < T_IMPACT ? C.accent : C.safe, "stroke-width": t < T_IMPACT ? 3 : lerp(5, 3, tw(t, T_IMPACT, 0.5)) });
    const lockS = 1 + 0.035 * (1 - tw(t, T_IMPACT, 0.45, ease.outCubic)) * (t >= T_IMPACT ? 1 : 0);
    RINGS.forEach((R, i) => {
      const a0 = 0.62 + i * 0.2, pin = tw(t, a0, 0.75, ease.outExpo);
      const entry = 120 * (1 - pin) * (i % 2 ? -1 : 1);
      const free = R.speed * t;
      const lockA = Math.round((R.speed * T_IMPACT) / R.period) * R.period;
      let ang;
      if (t < T_IMPACT) ang = free + entry;
      else ang = lockA + (R.speed * T_IMPACT - lockA) * (1 - ease.outBack(seg(t, T_IMPACT, T_IMPACT + 0.35), 2.4));
      const sc = lerp(1.35 - i * 0.05, 1, pin) * lockS;
      L.ringEls[i].g.setAttribute("transform", `translate(${CX} ${CY}) rotate(${ang.toFixed(3)}) scale(${sc.toFixed(4)}) translate(${-CX} ${-CY})`);
      const flash = t >= T_IMPACT ? 1 - tw(t, T_IMPACT, 0.6) : 0;
      L.ringEls[i].g.setAttribute("opacity", (pin * (1 + 0 * flash)).toFixed(3));
      L.ringEls[i].c.setAttribute("stroke", flash > 0.5 ? C.safe : C.accent);
    });
    // core: the note's light, gathered, then replaced by the check
    const coreIn = tw(t, 1.5, 0.35, ease.outBack);
    const coreOut = tw(t, T_IMPACT - 0.05, 0.15, ease.inCubic);
    const pulse = 1 + 0.12 * Math.sin((t - 1.5) * (6 + 6 * p));
    set(L.core, { r: (9 * coreIn * pulse * (1 - coreOut)).toFixed(2) });
    const halo = Math.max(0, (t - 1.5) * 1.2) % 1;
    set(L.coreHalo, { r: (12 + 50 * halo).toFixed(2), opacity: (t > 1.5 && t < T_IMPACT ? (1 - halo) * 0.5 : 0).toFixed(3) });
    // impact: check snaps in
    const ck = seg(t, T_IMPACT - 0.05, T_IMPACT + 0.22);
    place(L.checkG, { s: ck > 0 ? ease.outBack(ck, 2.6) : 0, o: ck > 0 ? 1 : 0, ox: CX, oy: CY });
    L.drawCheck(tw(t, T_IMPACT - 0.03, 0.2, ease.outCubic));
    const bu = seg(t, T_IMPACT, T_IMPACT + 0.8);
    set(L.burst, { r: (60 + 200 * ease.outCubic(bu)).toFixed(2), opacity: (bu > 0 && bu < 1 ? 0.8 * (1 - bu) : 0).toFixed(3), "stroke-width": (3 - 2 * bu).toFixed(2) });
    // glows
    set(L.glow, { opacity: (sealIn * (0.55 + 0.25 * p) * (1 - tw(t, T_IMPACT, 0.4))).toFixed(3) });
    const breath = 0.85 + 0.15 * Math.sin((t - T_IMPACT) * 2.2);
    set(L.gGlow, { opacity: (t >= T_IMPACT ? (tw(t, T_IMPACT, 0.12) * (1 - 0.55 * tw(t, T_IMPACT + 0.1, 1.2))) * breath : 0).toFixed(3) });
    // labels
    L.tsNum.textContent = `${String(Math.floor(p * 100 + 1e-6)).padStart(3, " ")}%`;
    const lpIn = tw(t, 0.7, 0.5), lpOut = tw(t, T_IMPACT, 0.12, ease.inCubic);
    set(L.lblProve, { opacity: (lpIn * (1 - lpOut)).toFixed(3), transform: `translate(0 ${(-10 * lpOut + 10 * (1 - lpIn)).toFixed(2)})` });
    const lo = tw(t, T_IMPACT + 0.14, 0.45);
    set(L.lblOk, { opacity: lo.toFixed(3), transform: `translate(0 ${(12 * (1 - lo)).toFixed(2)})`, "letter-spacing": (1.5 + 4 * (1 - lo)).toFixed(2) });
    // after landing the seal recedes so the link attempt reads
    const rec = tw(t, 5.9, 0.8, ease.inOutCubic);
    place(L.sealOuter, { s: lerp(1, 0.72, rec), o: lerp(1, 0.4, rec) * sealIn, ox: CX, oy: CY });
    // ticks slowly drift once locked (keeps life)
    L.seal.firstChild.setAttribute("transform", `rotate(${(t * 3).toFixed(3)} ${CX} ${CY})`);

    // ---- fresh card ----
    const fIn = tw(t, 3.3, 0.7);
    place(L.fresh, { y: 24 * (1 - fIn), o: fIn });
    const landed = t >= T_LAND;
    const fl = landed ? 1 - tw(t, T_LAND, 0.9) : 0;
    set(L.freshRect, { stroke: fl > 0 ? C.accent : C.lineStrong, "stroke-opacity": (fl > 0 ? 0.4 + 0.6 * fl : 1).toFixed(3) });
    set(L.slot, { opacity: landed ? 0 : 1 });
    const rp = seg(t, T_LAND, T_LAND + 0.7);
    set(L.ripple, { r: (46 + 46 * ease.outCubic(rp)).toFixed(2), opacity: (rp > 0 && rp < 1 ? 0.7 * (1 - rp) : 0).toFixed(3) });
    const rv = tw(t, T_LAND + 0.15, 0.5);
    set(L.recv, { opacity: rv.toFixed(3), transform: `translate(${(-10 * (1 - rv)).toFixed(2)} 0)` });

    // ---- payout coin: pops out of the seal at 3.6, lands at 5.4 ----
    const pop = tw(t, T_PAY, 0.35, (q) => ease.outBack(q, 2));
    const pu = seg(t, T_PAY, T_LAND), pe = ease.inOutCubic(pu);
    const path = (u) => ({ x: lerp(CX, LAND.x, u), y: lerp(CY, LAND.y, u) - 150 * Math.sin(Math.PI * u) });
    const cp = path(pe);
    let sx = 1, sy = 1;
    if (landed) { const q = seg(t, T_LAND, T_LAND + 0.35); const sq = Math.sin(Math.PI * q) * (1 - q); sx = 1 + 0.14 * sq; sy = 1 - 0.12 * sq; }
    L.pay.g.setAttribute("transform", `translate(${cp.x.toFixed(2)} ${cp.y.toFixed(2)})`);
    L.pay.g.setAttribute("opacity", (t >= T_PAY ? 1 : 0));
    L.pay.inner.setAttribute("transform", `translate(0 ${landed ? 46 * (1 - sy) : 0}) scale(${(pop * sx).toFixed(4)} ${(pop * sy).toFixed(4)})`);
    // trail behind the coin while moving
    if (t > T_PAY && t < T_LAND + 0.4) {
      const tail = Math.max(0, pe - 0.18), n = 20;
      let d = ""; for (let i = 0; i <= n; i++) { const q = path(lerp(tail, pe, i / n)); d += `${i ? "L" : "M"}${q.x.toFixed(1)} ${q.y.toFixed(1)}`; }
      set(L.trail, { d, opacity: (0.45 * (1 - seg(t, T_LAND, T_LAND + 0.3))).toFixed(3) });
    } else set(L.trail, { opacity: 0 });

    // ---- attempted link 6.2 → 7.2, breaks at 7.2 ----
    const broken = t >= T_BREAK;
    const head = lerp(0, U_BREAK, tw(t, 6.15, T_BREAK - 6.15, ease.outCubic));
    set(L.startDot, { opacity: (tw(t, 6.05, 0.2) * (1 - 0.5 * tw(t, T_BREAK + 0.4, 0.6))).toFixed(3) });
    if (!broken) {
      set(L.linkA, { d: bzPath(0, head), opacity: head > 0.003 ? 0.8 : 0, stroke: C.text });
      set(L.linkB, { opacity: 0 });
      const hp = bz(head);
      set(L.linkHead, { cx: hp.x, cy: hp.y, opacity: head > 0.003 ? 1 : 0 });
    } else {
      const g = seg(t, T_BREAK, T_BREAK + 0.3);
      const ji = Math.min(11, Math.floor((t - T_BREAK) * 40));
      const amp = 7 * (1 - g);
      const [jx, jy] = L.jit[ji];
      const recoil = tw(t, T_BREAK + 0.05, 0.7, ease.outCubic);
      // left piece recoils and fades; it flashes red on the break
      set(L.linkA, { d: bzPath(0, lerp(U_BREAK - 0.035, U_BREAK - 0.09, recoil), jx * amp, jy * amp), opacity: (0.8 - 0.45 * tw(t, T_BREAK + 0.3, 0.6)).toFixed(3), stroke: g < 0.6 ? C.danger : C.muted });
      // the shard past the break falls away
      const fall = tw(t, T_BREAK + 0.05, 0.6, ease.inCubic);
      set(L.linkB, { d: bzPath(U_BREAK + 0.02, U_BREAK + 0.08, -jx * amp, -jy * amp + 60 * fall), opacity: (0.9 * (1 - fall)).toFixed(3) });
      set(L.linkHead, { opacity: 0 });
    }
    const xp = seg(t, T_BREAK, T_BREAK + 0.3);
    place(L.xG, { s: xp > 0 ? ease.outBack(xp, 3) : 0, o: xp > 0 ? 1 : 0, ox: bz(U_BREAK).x, oy: bz(U_BREAK).y });
    const xb = seg(t, T_BREAK, T_BREAK + 0.7);
    set(L.xBurst, { r: (26 + 60 * ease.outCubic(xb)).toFixed(2), opacity: (xb > 0 && xb < 1 ? 0.8 * (1 - xb) : 0).toFixed(3) });
    set(L.redGlow, { opacity: (broken ? tw(t, T_BREAK, 0.08) * (1 - 0.6 * tw(t, T_BREAK + 0.1, 0.9)) : 0).toFixed(3) });
  },
};
