// s6 — Recovery: 24 masked word tiles → WOTS+ hash chains → Safe frosts (FROZEN) → coins sweep to a backup address.
// Global 43.2–52.8 (local 0–9.6). Cues (local): shimmer 0.6–2.2 · whoosh_small 2.4 · digital 3.0–4.0 · freeze 4.2 ·
// sweep 5.4–7.2 · coin + soft_hit 7.2 · whoosh exit 9.0.
let L;

const TILE = { w: 190, h: 72, gap: 20, cols: 6, rows: 4 };
const CH = { n: 16, sq: 36, step: 56, rowStep: 66 };
const SAFE_C = { x: 960, y: 560 }, SAFE_L = { x: 640, y: 560 }, BACK = { x: 1440, y: 560 };
const P0 = { x: 700, y: 400 }, P1 = { x: 1110, y: 176 }, P2 = { x: 1440, y: 566 };
const qb = (p) => {
  const a = (1 - p) * (1 - p), b = 2 * (1 - p) * p, c = p * p;
  return { x: a * P0.x + b * P1.x + c * P2.x, y: a * P0.y + b * P1.y + c * P2.y };
};

function coin(k, parent) {
  const { svg, C, F } = k;
  const g = svg("g", {}, parent);
  svg("circle", { cx: 0, cy: 0, r: 46, fill: C.accent }, g);
  svg("circle", { cx: 0, cy: 0, r: 38, fill: "none", stroke: "#8E8068", "stroke-width": 2 }, g);
  const a = svg("text", { x: 0, y: 4, "font-family": F.mono, "font-size": 26, "font-weight": 700, fill: C.bg, "text-anchor": "middle" }, g); a.textContent = "100";
  const b = svg("text", { x: 0, y: 24, "font-family": F.mono, "font-size": 16, "font-weight": 600, fill: "#3B352B", "text-anchor": "middle", "letter-spacing": 1 }, g); b.textContent = "USDG";
  return g;
}

export default {
  async mount(root, k) {
    const { svg, layer, words, C, F, rng } = k;
    const s = layer(root);
    const defs = svg("defs", {}, s);
    const blur = svg("filter", { id: "s6blur", x: "-30%", y: "-200%", width: "160%", height: "500%" }, defs);
    svg("feGaussianBlur", { stdDeviation: 4 }, blur);
    const gi = svg("radialGradient", { id: "s6glowInfo" }, defs);
    svg("stop", { offset: "0", "stop-color": C.info, "stop-opacity": 0.16 }, gi);
    svg("stop", { offset: "1", "stop-color": C.info, "stop-opacity": 0 }, gi);
    const ga = svg("radialGradient", { id: "s6glowAcc" }, defs);
    svg("stop", { offset: "0", "stop-color": C.accent, "stop-opacity": 0.14 }, ga);
    svg("stop", { offset: "1", "stop-color": C.accent, "stop-opacity": 0 }, ga);
    // clip for the frost: expanding circle, inside the card's rounded rect (safe-local coords)
    const cpCard = svg("clipPath", { id: "s6cardClip" }, defs);
    svg("rect", { x: -210, y: -170, width: 420, height: 340, rx: 22 }, cpCard);
    const cpFrost = svg("clipPath", { id: "s6frostClip" }, defs);
    const frostCircle = svg("circle", { cx: 0, cy: -10, r: 0 }, cpFrost);

    const all = svg("g", {}, s);
    const headline = words(root, "Freeze and sweep with your recovery key.", { x: 96, y: 150, size: 88, maxWidth: 1728, italicWords: ["recovery"] });

    // ---------- phase A/B: tiles → hash chains ----------
    const hashG = svg("g", {}, all);
    const gridW = TILE.cols * TILE.w + (TILE.cols - 1) * TILE.gap, gridH = TILE.rows * TILE.h + (TILE.rows - 1) * TILE.gap;
    const gx0 = 960 - gridW / 2, gy0 = 560 - gridH / 2 + 10;
    const chW = CH.n * CH.step - (CH.step - CH.sq), chH = 3 * CH.rowStep + CH.sq;
    const cx0 = 960 - chW / 2, cy0 = 540 - chH / 2;
    const sqPos = (r, j) => ({ x: cx0 + j * CH.step, y: cy0 + r * CH.rowStep });
    const R = rng(606);
    // connectors (under squares)
    const links = [];
    for (let r = 0; r < 4; r++) for (let j = 0; j < CH.n - 1; j++) {
      const p = sqPos(r, j);
      const el = svg("line", { x1: p.x + CH.sq + 3, y1: p.y + CH.sq / 2, x2: p.x + CH.step - 3, y2: p.y + CH.sq / 2, stroke: C.accent, "stroke-opacity": 0.45, "stroke-width": 1.5 }, hashG);
      links.push({ r, j, draw: k.drawable(el) });
    }
    // extra chain squares j = 6..15
    const chain = [];
    for (let r = 0; r < 4; r++) for (let j = 6; j < CH.n; j++) {
      const p = sqPos(r, j);
      const el = svg("rect", { x: p.x, y: p.y, width: CH.sq, height: CH.sq, rx: 6, fill: C.accent, "fill-opacity": 0, stroke: C.lineStrong, "stroke-width": 1.5, opacity: 0 }, hashG);
      chain.push({ r, j, el });
    }
    // 24 tiles
    const tiles = [];
    for (let r = 0; r < TILE.rows; r++) for (let c = 0; c < TILE.cols; c++) {
      const i = r * TILE.cols + c;
      const x = gx0 + c * (TILE.w + TILE.gap), y = gy0 + r * (TILE.h + TILE.gap);
      const g = svg("g", {}, hashG);
      const rect = svg("rect", { x, y, width: TILE.w, height: TILE.h, rx: 14, fill: C.surface, stroke: C.lineStrong, "stroke-width": 1.5 }, g);
      const content = svg("g", {}, g);
      const num = svg("text", { x: x + 20, y: y + TILE.h / 2 + 7, "font-family": F.mono, "font-size": 19, fill: C.faint, "font-weight": 500 }, content);
      num.textContent = String(i + 1).padStart(2, "0");
      const bw = 64 + R() * 52;
      svg("rect", { x: x + 66, y: y + TILE.h / 2 - 8, width: bw, height: 16, rx: 8, fill: C.muted, "fill-opacity": 0.55, filter: "url(#s6blur)" }, content);
      const glint = svg("rect", { x, y, width: TILE.w, height: TILE.h, rx: 14, fill: "none", stroke: C.accentStrong, "stroke-width": 1.5, opacity: 0 }, g);
      const target = sqPos(r, c);
      tiles.push({ i, r, c, x, y, g, rect, content, glint, target });
    }
    const wots = svg("text", { x: 960, y: cy0 + chH + 76, "font-family": F.mono, "font-size": 22, fill: C.muted, "text-anchor": "middle", "letter-spacing": 3, "font-weight": 500, opacity: 0 }, hashG);
    wots.textContent = "WOTS+ · hash-based";
    const hashCY = cy0 + chH / 2;

    // ---------- phase C: Safe card ----------
    const safeGlow = svg("circle", { cx: 0, cy: 0, r: 340, fill: "url(#s6glowInfo)", opacity: 0 }, all);
    const flash = svg("circle", { cx: 0, cy: 0, r: 60, fill: "none", stroke: C.info, "stroke-width": 2, opacity: 0 }, all);
    const coinLayer = svg("g", {}, all);
    const safeG = svg("g", {}, all);
    const safeRect = svg("rect", { x: -210, y: -170, width: 420, height: 340, rx: 22, fill: C.surface, stroke: C.lineStrong, "stroke-width": 1.5 }, safeG);
    // frost layer
    const frost = svg("g", { "clip-path": "url(#s6frostClip)" }, safeG);
    const frostIn = svg("g", { "clip-path": "url(#s6cardClip)" }, frost);
    svg("rect", { x: -210, y: -170, width: 420, height: 340, fill: C.info, "fill-opacity": 0.1 }, frostIn);
    const RF = rng(47);
    for (let i = 0; i < 26; i++) {
      const x = -210 + RF() * 420, y = -170 + RF() * 340, a = (Math.floor(RF() * 6) * 60 + 30) * Math.PI / 180, l = 14 + RF() * 40;
      svg("line", { x1: x, y1: y, x2: x + Math.cos(a) * l, y2: y + Math.sin(a) * l, stroke: C.info, "stroke-opacity": 0.12 + RF() * 0.16, "stroke-width": 1.2, "stroke-linecap": "round" }, frostIn);
    }
    const frostEdge = svg("rect", { x: -210, y: -170, width: 420, height: 340, rx: 22, fill: "none", stroke: C.info, "stroke-width": 1.5 }, frost);
    const safeTitle = svg("text", { x: -176, y: -112, "font-family": F.ui, "font-size": 28, fill: C.text, "font-weight": 500 }, safeG); safeTitle.textContent = "Safe";
    // lock (pre-freeze)
    const lock = svg("g", {}, safeG);
    svg("rect", { x: -30, y: -18, width: 60, height: 50, rx: 10, fill: "none", stroke: C.muted, "stroke-width": 2.5 }, lock);
    svg("path", { d: "M -18 -18 V -32 A 18 18 0 0 1 18 -32 V -18", fill: "none", stroke: C.muted, "stroke-width": 2.5, "stroke-linecap": "round" }, lock);
    svg("circle", { cx: 0, cy: 6, r: 4.5, fill: C.muted }, lock);
    // snowflake
    const flakeG = svg("g", {}, safeG);
    const flake = svg("g", {}, flakeG);
    const arms = [];
    for (let i = 0; i < 6; i++) {
      const a = svg("g", { transform: `rotate(${i * 60})` }, flake);
      const st = { stroke: C.info, "stroke-width": 3, "stroke-linecap": "round", fill: "none" };
      svg("line", { x1: 0, y1: -12, x2: 0, y2: -64, ...st }, a);
      svg("path", { d: "M -15 -50 L 0 -36 L 15 -50", ...st, "stroke-width": 2.5 }, a);
      svg("path", { d: "M -9 -64 L 0 -56 L 9 -64", ...st, "stroke-width": 2 }, a);
      svg("circle", { cx: 0, cy: -72, r: 3, fill: C.info }, a);
      arms.push(a);
    }
    svg("polygon", { points: Array.from({ length: 6 }, (_, i) => { const t = (i * 60 - 90) * Math.PI / 180; return `${(Math.cos(t) * 12).toFixed(2)},${(Math.sin(t) * 12).toFixed(2)}`; }).join(" "), fill: "none", stroke: C.info, "stroke-width": 2.5, "stroke-linejoin": "round" }, flake);
    const stActive = svg("text", { x: 0, y: 122, "font-family": F.mono, "font-size": 24, fill: C.muted, "text-anchor": "middle", "letter-spacing": 6, "font-weight": 600 }, safeG); stActive.textContent = "ACTIVE";
    const stFrozen = svg("text", { x: 0, y: 122, "font-family": F.mono, "font-size": 26, fill: C.info, "text-anchor": "middle", "letter-spacing": 7, "font-weight": 600, opacity: 0 }, safeG); stFrozen.textContent = "FROZEN";

    // ---------- phase D: backup card, arc, coins ----------
    const backGlow = svg("circle", { cx: BACK.x, cy: BACK.y, r: 320, fill: "url(#s6glowAcc)", opacity: 0 }, all);
    const backG = svg("g", {}, all);
    const backRect = svg("rect", { x: -210, y: -170, width: 420, height: 340, rx: 22, fill: C.surface, stroke: C.lineStrong, "stroke-width": 1.5 }, backG);
    const bt = svg("text", { x: -176, y: -112, "font-family": F.ui, "font-size": 28, fill: C.text, "font-weight": 500 }, backG); bt.textContent = "Backup address";
    const ba = svg("text", { x: -176, y: 134, "font-family": F.mono, "font-size": 22, fill: C.faint }, backG); ba.textContent = "0x7d1e…b3a0";
    const slot = svg("circle", { cx: 0, cy: 6, r: 54, fill: "none", stroke: C.lineStrong, "stroke-width": 1.5, "stroke-dasharray": "4 8" }, backG);
    const slotPulse = svg("circle", { cx: 0, cy: 6, r: 54, fill: "none", stroke: C.accent, "stroke-width": 2, opacity: 0 }, backG);
    const check = svg("g", { opacity: 0 }, backG);
    svg("circle", { cx: 160, cy: -120, r: 17, fill: C.safe, "fill-opacity": 0.16, stroke: C.safe, "stroke-width": 1.5 }, check);
    const checkPath = svg("path", { d: "M 152 -120 L 158 -114 L 169 -126", fill: "none", stroke: C.safe, "stroke-width": 2.5, "stroke-linecap": "round", "stroke-linejoin": "round" }, check);
    const drawCheck = k.drawable(checkPath);
    const dots = Array.from({ length: 34 }, (_, i) => {
      const p = qb((i + 0.5) / 34);
      return svg("circle", { cx: p.x, cy: p.y, r: 2.2, fill: C.accent, opacity: 0 }, all);
    });
    all.insertBefore(backGlow, coinLayer); all.insertBefore(backG, coinLayer);
    dots.forEach((d) => all.insertBefore(d, coinLayer));
    const coins = [2, 1, 0].map((i) => ({ i, g: coin(k, coinLayer) })); // draw echoes first, lead on top
    const caption = words(root, "Recovery signatures believed to resist quantum attacks.", { x: 96, y: 860, size: 34, font: F.ui, color: C.muted, letterSpacing: "0", stagger: 0.04 });

    L = { all, headline, hashG, tiles, chain, links, wots, hashCY, safeGlow, flash, safeG, safeRect, frost, frostCircle, frostEdge, lock, flakeG, flake, stActive, stFrozen, backGlow, backG, backRect, slot, slotPulse, check, drawCheck, dots, coins, caption };
  },

  update(t, k) {
    const { seg, tw, ease, lerp, set, place, clamp, C } = k;
    L.headline.update(t - 0.15, tw(t, 9.0, 0.5, ease.inCubic));

    // ----- A: tiles flip in during shimmer 0.6–2.2 (diagonal order), B: compress at 2.4 -----
    L.tiles.forEach((tl) => {
      const d = tl.r + tl.c; // 0..8
      const a = 0.6 + d * 0.13 + tl.c * 0.012;
      const p = seg(t, a, a + 0.5);
      const flip = ease.outCubic(p);
      const sy = Math.max(0.001, Math.sin(flip * Math.PI / 2) * (p < 1 ? 1 : 1));
      const cyT = tl.y + TILE.h / 2;
      // compress
      const c0 = 2.4 + tl.i * 0.012;
      const m = ease.outExpo(seg(t, c0, c0 + 0.55));
      const w = lerp(TILE.w, CH.sq, m), h = lerp(TILE.h, CH.sq, m);
      const x = lerp(tl.x, tl.target.x, m), y = lerp(tl.y, tl.target.y, m);
      set(tl.rect, { x, y, width: w, height: h, rx: lerp(14, 6, m) });
      // hash state of the seed squares
      const lit = tw(t, 3.0 + tl.r * 0.03, 0.2);
      set(tl.rect, { fill: m > 0.5 ? C.accent : C.surface, "fill-opacity": m > 0.5 ? (0.16 + 0.1 * lit).toFixed(3) : 1, stroke: m > 0.5 ? C.accent : C.lineStrong, "stroke-opacity": m > 0.5 ? 0.55 : 1 });
      tl.content.setAttribute("opacity", (1 - tw(t, 2.4, 0.15)).toFixed(3));
            tl.g.setAttribute("transform", m > 0 ? "" : `translate(0 ${cyT}) scale(1 ${sy.toFixed(4)}) translate(0 ${-cyT})`);
      tl.g.setAttribute("opacity", (p > 0 ? Math.min(1, p * 3) : 0).toFixed(3));
      // glint as the tile lands
      const gl = tw(t, a + 0.25, 0.12) * (1 - tw(t, a + 0.37, 0.5));
      tl.glint.setAttribute("opacity", (gl * 0.8 * (1 - m)).toFixed(3));
    });
    // ----- digital 3.0–4.0: chain squares fill left→right -----
    L.links.forEach((ln) => {
      const a = ln.j < 5 ? 2.75 + ln.j * 0.02 : 3.0 + ((ln.j - 5) / 10) * 0.88 + ln.r * 0.03;
      ln.draw(tw(t, a, 0.1));
    });
    L.chain.forEach((sq) => {
      const a = 3.0 + ((sq.j - 5) / 10) * 0.88 + sq.r * 0.03;
      const p = tw(t, a, 0.14, ease.outBack);
      const hot = tw(t, a, 0.05) * (1 - tw(t, a + 0.08, 0.35));
      const depth = (sq.j - 5) / 10;
      const last = sq.j === CH.n - 1;
      set(sq.el, {
        opacity: clamp(p * 1.4).toFixed(3),
        "fill-opacity": (p * (last ? 0.95 : 0.18 + 0.55 * depth) + hot * 0.4).toFixed(3),
        stroke: last ? C.accentStrong : C.accent, "stroke-opacity": (0.5 + 0.5 * hot).toFixed(3),
        transform: `translate(${(+sq.el.getAttribute("x") + CH.sq / 2).toFixed(1)} ${(+sq.el.getAttribute("y") + CH.sq / 2).toFixed(1)}) scale(${(0.6 + 0.4 * clamp(p, 0, 1.2)).toFixed(3)}) translate(${(-(+sq.el.getAttribute("x")) - CH.sq / 2).toFixed(1)} ${(-(+sq.el.getAttribute("y")) - CH.sq / 2).toFixed(1)})`,
      });
    });
    const wl = tw(t, 3.0, 0.5);
    set(L.wots, { opacity: wl.toFixed(3), "letter-spacing": (3 + 6 * (1 - wl)).toFixed(2) });
    // collapse the hash block into the Safe 3.92–4.2
    const col = ease.inCubic(seg(t, 3.92, 4.2));
    place(L.hashG, { s: lerp(1, 0.12, col), o: 1 - col, ox: 960, oy: L.hashCY + 20 * col });
    L.hashG.style.filter = col > 0 ? `blur(${(col * 6).toFixed(2)}px)` : "none";

    // ----- C: Safe card appears 3.9, freeze at 4.2 -----
    const sIn = tw(t, 3.9, 0.3, ease.outCubic);
    const slide = tw(t, 4.75, 0.6, ease.inOutCubic);
    const sx = lerp(SAFE_C.x, SAFE_L.x, slide), sy = SAFE_C.y;
    const fz = seg(t, 4.2, 4.2001); // hard switch at the cue
    const fzE = tw(t, 4.2, 0.55, ease.outExpo);
    const thump = Math.sin(seg(t, 4.2, 4.5) * Math.PI) * 0.025;
    L.safeG.setAttribute("transform", `translate(${sx.toFixed(2)} ${sy.toFixed(2)}) scale(${(lerp(0.92, 1, sIn) + thump).toFixed(4)})`);
    L.safeG.setAttribute("opacity", sIn.toFixed(3));
    set(L.frostCircle, { r: (fz ? lerp(20, 320, fzE) : 0).toFixed(1) });
    set(L.frost, { opacity: fz ? 1 : 0 });
    set(L.safeRect, { stroke: fz ? C.info : C.lineStrong });
    set(L.lock, { opacity: (1 - fz).toFixed(3) });
    set(L.stActive, { opacity: (sIn * (1 - fz)).toFixed(3) });
    set(L.stFrozen, { opacity: fzE.toFixed(3), "letter-spacing": (7 + 8 * (1 - fzE)).toFixed(2) });
    const fl = tw(t, 4.2, 0.6, (p) => ease.outBack(p, 2));
    L.flakeG.setAttribute("transform", `translate(0 -10) rotate(${(-40 * (1 - fzE) + (t - 4.2) * 6 * fz).toFixed(2)}) scale(${Math.max(0.001, fl).toFixed(4)})`);
    L.flakeG.setAttribute("opacity", fz.toFixed(3));
    // flash ring + glow, follow the card
    const fr = seg(t, 4.2, 5.0);
    set(L.flash, { cx: sx, cy: sy - 10, r: lerp(70, 420, ease.outCubic(fr)), opacity: (fz * 0.7 * (1 - ease.outQuad(fr))).toFixed(3) });
    set(L.safeGlow, { cx: sx, cy: sy, opacity: (fz * (0.55 + 0.45 * (1 - tw(t, 4.3, 1.4)))).toFixed(3) });

    // ----- D: backup card, guide arc, sweep 5.4–7.2 -----
    const bIn = tw(t, 5.0, 0.5, ease.outCubic);
    const land = seg(t, 7.2, 7.2001);
    const pulse = Math.sin(seg(t, 7.2, 7.55) * Math.PI);
    L.backG.setAttribute("transform", `translate(${(BACK.x + 40 * (1 - bIn)).toFixed(2)} ${BACK.y}) scale(${(1 + pulse * 0.015).toFixed(4)})`);
    L.backG.setAttribute("opacity", bIn.toFixed(3));
    set(L.backRect, { stroke: land ? C.accent : C.lineStrong, "stroke-opacity": land ? (0.55 + 0.45 * (1 - tw(t, 7.3, 1.2))).toFixed(3) : 1 });
    set(L.slot, { opacity: (1 - land).toFixed(3) });
    const sp = seg(t, 7.2, 8.0);
    set(L.slotPulse, { r: lerp(50, 150, ease.outCubic(sp)), opacity: (land * 0.8 * (1 - sp)).toFixed(3) });
    set(L.backGlow, { opacity: (land * (0.5 + 0.5 * (1 - tw(t, 7.3, 1.5)))).toFixed(3) });
    L.check.setAttribute("opacity", tw(t, 7.35, 0.3).toFixed(3));
    L.drawCheck(tw(t, 7.4, 0.35, ease.inOutCubic));
    L.dots.forEach((d, i) => {
      const u = (i + 0.5) / L.dots.length;
      const on = tw(t, 5.05 + u * 0.4, 0.2);
      const leadP = ease.inOutQuad(seg(t, 5.4, 7.2));
      const passed = leadP > u ? 1 : 0;
      d.setAttribute("opacity", (on * (0.35 - 0.2 * passed) * (1 - tw(t, 7.4, 0.6))).toFixed(3));
    });
    L.coins.forEach(({ i, g }) => {
      const a = 5.4 + i * 0.1;
      const p = ease.inOutQuad(seg(t, a, 7.2));
      const pos = qb(p);
      const emerge = tw(t, a, 0.35, ease.outCubic);
      const echo = i === 0 ? 1 : i === 1 ? 0.32 : 0.14;
      const after = t >= 7.2 ? (i === 0 ? 1 : 0) : 1;
      const sc = lerp(0.55, 1, emerge) * (1 + (i === 0 ? pulse * 0.08 : 0));
      const ly = i === 0 ? -6 * pulse : 0;
      g.setAttribute("transform", `translate(${pos.x.toFixed(2)} ${(pos.y + ly).toFixed(2)}) scale(${sc.toFixed(4)})`);
      g.setAttribute("opacity", (t < a ? 0 : emerge * echo * after).toFixed(3));
    });

    // caption + exit
    const out = tw(t, 9.0, 0.55, ease.inCubic);
    L.caption.update(t - 7.4, out);
    place(L.all, { y: -60 * out, o: 1 - out });
    L.all.style.filter = out > 0 ? `blur(${(out * 12).toFixed(2)}px)` : "none";
  },
};
