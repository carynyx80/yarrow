// s6 — Recovery (40.0–48.0). The 24-word phrase signs with hash-based WOTS+ chains, the Safe freezes,
// the pending request is cancelled, funds sweep to a new safe address, then the key is rotated.
// Local time t = seconds since scene start.
let L;

// layout
const PC = { x: 96, y: 384, w: 614, h: 528 };       // phrase card
const SC = { x: 1272, y: 384, w: 552, h: 300 };     // safe card
const NC = { x: 1272, y: 772, w: 552, h: 140 };     // new safe card
const CH = { x0: 818, y0: 498, dx: 46, dy: 56, sq: 30, n: 8, rows: 6 }; // hash chains
const LEN = [5, 8, 3, 7, 6, 4];                     // chain lengths (message digits)
const PHRASE_A = ["", "", "orbit", "", "", "", "lantern", "", "", "", "", "", "", "", "", "cedar", "", "", "", "", "", "", "", ""];
const PHRASE_B = ["", "quartz", "", "", "", "", "", "", "", "harbor", "", "", "", "", "", "", "", "", "", "ember", "", "", "", ""];
const FILL = ["velvet", "copper", "signal", "meadow", "pilot", "summit", "ribbon", "tundra", "falcon", "mosaic", "garnet", "willow", "canyon", "nectar", "pixel", "saddle", "zephyr", "anchor", "breeze", "dune", "comet", "fable", "glacier", "jasper"];

export default {
  async mount(root, k) {
    const { svg, layer, glass, words, eyebrow, stext, C, F, rng } = k;
    const s = layer(root);
    const defs = svg("defs", {}, s);
    svg("feGaussianBlur", { stdDeviation: 4.2 }, svg("filter", { id: "s6-blur", x: "-20%", y: "-60%", width: "140%", height: "220%" }, defs));
    const glowF = svg("filter", { id: "s6-glow", x: "-100%", y: "-100%", width: "300%", height: "300%" }, defs);
    svg("feGaussianBlur", { stdDeviation: 6, result: "b" }, glowF);
    const mg = svg("feMerge", {}, glowF); svg("feMergeNode", { in: "b" }, mg); svg("feMergeNode", { in: "SourceGraphic" }, mg);
    const tileGrad = (id, col) => { const g = svg("linearGradient", { id, x1: 0, y1: 0, x2: 0, y2: 1 }, defs); svg("stop", { offset: 0, "stop-color": col, "stop-opacity": 0.32 }, g); svg("stop", { offset: 1, "stop-color": col, "stop-opacity": 0.08 }, g); };
    tileGrad("s6-tc", C.accent); tileGrad("s6-ti", C.info); tileGrad("s6-tg", C.safe);
    const ice = svg("linearGradient", { id: "s6-ice", x1: 0, y1: 0, x2: 1, y2: 1 }, defs);
    svg("stop", { offset: 0, "stop-color": C.info, "stop-opacity": 0.16 }, ice); svg("stop", { offset: 0.6, "stop-color": C.info, "stop-opacity": 0.05 }, ice); svg("stop", { offset: 1, "stop-color": C.info, "stop-opacity": 0.12 }, ice);
    const coinG = svg("radialGradient", { id: "s6-coin", cx: 0.35, cy: 0.3, r: 0.8 }, defs);
    svg("stop", { offset: 0, "stop-color": "#FFFFFF" }, coinG); svg("stop", { offset: 0.5, "stop-color": "#FFB3B3" }, coinG); svg("stop", { offset: 1, "stop-color": C.accentDeep }, coinG);

    const all = svg("g", {}, s);
    const bloom = svg("circle", { cx: 991, cy: 640, r: 380, fill: "url(#coralFade)", opacity: 0 }, all);

    // ---------- phrase card ----------
    const pc = svg("g", {}, all);
    const pcGlow = svg("rect", { x: PC.x - 2, y: PC.y - 2, width: PC.w + 4, height: PC.h + 4, rx: 26, fill: "none", stroke: C.accent, "stroke-width": 2, opacity: 0, filter: "url(#s6-glow)" }, pc);
    glass(pc, { ...PC, r: 24 });
    stext(pc, "Recovery phrase", { x: PC.x + 28, y: PC.y + 50, size: 28, weight: 700, color: C.text, ls: -0.6 });
    stext(pc, "24 words", { x: PC.x + PC.w - 28, y: PC.y + 49, size: 22, font: F.mono, color: C.faint, anchor: "end" });
    const chips = [];
    const cw = 136, chh = 52, gx = 10, gy = 11, cx0 = PC.x + 20, cy0 = PC.y + 78;
    for (let i = 0; i < 24; i++) {
      const col = i % 4, row = Math.floor(i / 4);
      const x = cx0 + col * (cw + gx), y = cy0 + row * (chh + gy);
      const g = svg("g", {}, pc);
      const bg = svg("rect", { x, y, width: cw, height: chh, rx: 12, fill: "rgba(255,255,255,0.03)", stroke: C.line, "stroke-width": 1.2 }, g);
      stext(g, String(i + 1).padStart(2, "0"), { x: x + 14, y: y + 34, size: 22, font: F.mono, color: C.faint, weight: 500 });
      const mk = (word, clear) => {
        const tx = stext(g, word, { x: x + 48, y: y + 34, size: 24, color: clear ? C.text : "#C9C9CC", weight: 600, ls: -0.3 });
        if (!clear) tx.setAttribute("filter", "url(#s6-blur)");
        return tx;
      };
      const a = mk(PHRASE_A[i] || FILL[i], !!PHRASE_A[i]);
      const b = mk(PHRASE_B[i] || FILL[(i * 7 + 5) % 24], !!PHRASE_B[i]);
      chips.push({ g, bg, a, b, x, y, clearA: !!PHRASE_A[i], clearB: !!PHRASE_B[i] });
    }
    // footer: rotate key
    const fy = PC.y + PC.h - 58;
    svg("line", { x1: PC.x + 20, y1: fy - 14, x2: PC.x + PC.w - 20, y2: fy - 14, stroke: C.line, "stroke-width": 1.2 }, pc);
    const rot = svg("g", {}, pc);
    const rcx = PC.x + 42, rcy = fy + 20;
    svg("path", { d: `M ${rcx + 11} ${rcy - 6} A 12 12 0 1 0 ${rcx + 12} ${rcy + 4}`, fill: "none", stroke: C.muted, "stroke-width": 2.4, "stroke-linecap": "round" }, rot);
    svg("path", { d: `M ${rcx + 13} ${rcy - 14} L ${rcx + 12} ${rcy - 5} L ${rcx + 3} ${rcy - 6}`, fill: "none", stroke: C.muted, "stroke-width": 2.4, "stroke-linecap": "round", "stroke-linejoin": "round" }, rot);
    const rotLabel = stext(pc, "Rotate key", { x: PC.x + 70, y: fy + 29, size: 26, weight: 600, color: C.text, ls: -0.4 });
    const rotSub = stext(pc, "Ready", { x: PC.x + PC.w - 74, y: fy + 28, size: 22, font: F.mono, color: C.faint, anchor: "end" });
    const box = svg("rect", { x: PC.x + PC.w - 60, y: fy + 4, width: 32, height: 32, rx: 9, fill: "none", stroke: C.lineStrong, "stroke-width": 1.6 }, pc);
    const boxFill = svg("rect", { x: PC.x + PC.w - 60, y: fy + 4, width: 32, height: 32, rx: 9, fill: C.safe, opacity: 0 }, pc);
    const tickP = svg("path", { d: `M ${PC.x + PC.w - 52} ${fy + 20} L ${PC.x + PC.w - 46} ${fy + 27} L ${PC.x + PC.w - 35} ${fy + 13}`, fill: "none", stroke: "#06240F", "stroke-width": 3.4, "stroke-linecap": "round", "stroke-linejoin": "round" }, pc);
    const tickDraw = k.drawable(tickP);

    // ---------- hash chains ----------
    const chain = svg("g", {}, all);
    const chLabel = stext(chain, "WOTS+ signature", { x: 991, y: CH.y0 - 42, size: 22, font: F.mono, color: C.muted, anchor: "middle" });
    const chCap = stext(chain, "Hash-based signatures for recovery.", { x: 991, y: CH.y0 + CH.dy * 5 + 82, size: 26, color: C.muted, anchor: "middle", weight: 500 });
    const rows = [];
    for (let r = 0; r < CH.rows; r++) {
      const cy = CH.y0 + r * CH.dy;
      const feed = svg("path", { d: `M ${PC.x + PC.w + 4} ${PC.y + 120 + r * 60} C ${PC.x + PC.w + 50} ${PC.y + 120 + r * 60}, ${CH.x0 - 50} ${cy}, ${CH.x0 - 8} ${cy}`, fill: "none", stroke: C.accent, "stroke-width": 1.4, opacity: 0.5 }, chain);
      const feedDraw = k.drawable(feed);
      const sqs = [], links = [];
      for (let j = 0; j < CH.n; j++) {
        const x = CH.x0 + j * CH.dx;
        if (j > 0) links.push(svg("line", { x1: x - CH.dx + CH.sq + 3, y1: cy, x2: x - 3, y2: cy, stroke: C.lineStrong, "stroke-width": 1.6, "stroke-linecap": "round" }, chain));
        const q = svg("rect", { x, y: cy - CH.sq / 2, width: CH.sq, height: CH.sq, rx: 7, fill: "rgba(255,255,255,0.03)", stroke: C.lineStrong, "stroke-width": 1.4 }, chain);
        sqs.push(q);
      }
      const head = svg("rect", { x: CH.x0, y: cy - CH.sq / 2 - 4, width: CH.sq + 8, height: CH.sq + 8, rx: 10, fill: "none", stroke: "#FFFFFF", "stroke-width": 2, opacity: 0, filter: "url(#s6-glow)" }, chain);
      rows.push({ cy, feedDraw, sqs, links, head, start: 1.45 + r * 0.08 });
    }
    // flying signature parts
    const flyers = Array.from({ length: CH.rows }, () => {
      const g = svg("g", {}, all);
      const tail = svg("line", { stroke: C.accent, "stroke-width": 4, "stroke-linecap": "round", opacity: 0.5 }, g);
      const dot = svg("circle", { r: 8, fill: "#FFFFFF", filter: "url(#s6-glow)" }, g);
      return { g, tail, dot };
    });

    // ---------- safe card ----------
    const sc = svg("g", {}, all);
    glass(sc, { ...SC, r: 24 });
    const iceFill = svg("rect", { x: SC.x, y: SC.y, width: SC.w, height: SC.h, rx: 24, fill: "url(#s6-ice)", opacity: 0 }, sc);
    const iceStroke = svg("rect", { x: SC.x + 0.75, y: SC.y + 0.75, width: SC.w - 1.5, height: SC.h - 1.5, rx: 23.25, fill: "none", stroke: C.info, "stroke-width": 1.5, opacity: 0 }, sc);
    // frost streaks in the corners
    const frost = svg("g", { opacity: 0, stroke: C.info, "stroke-width": 1.2, "stroke-linecap": "round", fill: "none" }, sc);
    const fr = rng(66);
    for (let i = 0; i < 14; i++) {
      const corner = i % 2, a = (corner ? Math.PI : 0) + (fr() - 0.5) * 1.2 + (corner ? -0.6 : 0.6) * 0;
      const ox = corner ? SC.x + SC.w - 10 : SC.x + 10, oy = corner ? SC.y + SC.h - 10 : SC.y + 10;
      const len = 30 + fr() * 60, dir = corner ? -1 : 1;
      const ang = (fr() * 0.9 + 0.1) * Math.PI / 2;
      const ex = ox + dir * Math.cos(ang) * len, ey = oy + dir * Math.sin(ang) * len;
      svg("line", { x1: ox, y1: oy, x2: ex.toFixed(1), y2: ey.toFixed(1), opacity: (0.25 + fr() * 0.35).toFixed(2) }, frost);
      void a;
    }
    const flash = svg("rect", { x: SC.x, y: SC.y, width: SC.w, height: SC.h, rx: 24, fill: "#DFF3FF", opacity: 0 }, sc);
    // header
    const tx = SC.x + 28, ty = SC.y + 28;
    const tileC = svg("rect", { x: tx, y: ty, width: 60, height: 60, rx: 16, fill: "url(#s6-tc)", stroke: "rgba(255,99,99,.35)", "stroke-width": 1.2 }, sc);
    const tileI = svg("rect", { x: tx, y: ty, width: 60, height: 60, rx: 16, fill: "url(#s6-ti)", stroke: "rgba(86,194,255,.45)", "stroke-width": 1.2, opacity: 0 }, sc);
    const vault = svg("g", { fill: "none", stroke: C.accentStrong, "stroke-width": 2.4, "stroke-linecap": "round" }, sc);
    svg("rect", { x: tx + 15, y: ty + 15, width: 30, height: 30, rx: 7 }, vault);
    svg("circle", { cx: tx + 30, cy: ty + 30, r: 6.5 }, vault);
    svg("line", { x1: tx + 30, y1: ty + 23.5, x2: tx + 30, y2: ty + 20 }, vault);
    const flake = svg("g", { fill: "none", stroke: C.info, "stroke-width": 2.4, "stroke-linecap": "round", opacity: 0 }, sc);
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI) / 3 + Math.PI / 2, c = Math.cos(a), sn = Math.sin(a), X = tx + 30, Y = ty + 30;
      svg("line", { x1: X - c * 15, y1: Y - sn * 15, x2: X + c * 15, y2: Y + sn * 15 }, flake);
      for (const d of [-1, 1]) {
        const bx = X + d * c * 9, by = Y + d * sn * 9;
        for (const w of [-1, 1]) {
          const b = a + w * 0.7;
          svg("line", { x1: bx, y1: by, x2: bx + d * Math.cos(b) * 5.5, y2: by + d * Math.sin(b) * 5.5 }, flake);
        }
      }
    }
    stext(sc, "Your Safe", { x: tx + 80, y: ty + 27, size: 30, weight: 700, color: C.text, ls: -0.6 });
    stext(sc, "0x7a3f…91c2", { x: tx + 80, y: ty + 57, size: 22, font: F.mono, color: C.faint });
    // status pill
    const pill = svg("g", {}, sc);
    const pillW = 132, px = SC.x + SC.w - 28 - pillW, py = ty + 12;
    const pillBg = svg("rect", { x: px, y: py, width: pillW, height: 38, rx: 19, fill: "rgba(255,255,255,0.05)", stroke: C.lineStrong, "stroke-width": 1.2 }, pill);
    const pillDot = svg("circle", { cx: px + 22, cy: py + 19, r: 5, fill: C.muted }, pill);
    const pillA = stext(pill, "Active", { x: px + 38, y: py + 27, size: 22, weight: 600, color: C.text });
    const pillB = stext(pill, "Frozen", { x: px + 38, y: py + 27, size: 22, weight: 700, color: C.info, opacity: 0 });
    pillB.setAttribute("opacity", 0);
    // pending row
    const ry = SC.y + 112;
    svg("rect", { x: SC.x + 20, y: ry, width: SC.w - 40, height: 62, rx: 14, fill: "rgba(255,255,255,0.03)", stroke: C.line, "stroke-width": 1.2 }, sc);
    svg("circle", { cx: SC.x + 46, cy: ry + 31, r: 6, fill: C.danger }, sc);
    const reqText = stext(sc, "Withdraw 5,000 USDG", { x: SC.x + 64, y: ry + 40, size: 25, weight: 600, color: C.text, ls: -0.3 });
    const reqTime = stext(sc, "23:41:08", { x: SC.x + SC.w - 40, y: ry + 39, size: 22, font: F.mono, color: C.warn, anchor: "end" });
    const reqDone = stext(sc, "Cancelled", { x: SC.x + SC.w - 40, y: ry + 39, size: 22, font: F.mono, color: C.safe, anchor: "end", weight: 600 });
    reqDone.setAttribute("opacity", 0);
    const strike = svg("line", { x1: SC.x + 60, y1: ry + 31, x2: SC.x + 330, y2: ry + 31, stroke: C.muted, "stroke-width": 2.2, "stroke-linecap": "round" }, sc);
    const strikeDraw = k.drawable(strike);
    // balance
    stext(sc, "Balance", { x: SC.x + 28, y: SC.y + 214, size: 24, color: C.muted, weight: 500 });
    const bal = stext(sc, "12,480 USDG", { x: SC.x + 26, y: SC.y + 266, size: 46, font: F.mono, color: C.text, weight: 600, ls: -1 });
    // outflow port, bottom right
    const port = svg("rect", { x: SC.x + SC.w - 120, y: SC.y + SC.h - 14, width: 68, height: 4, rx: 2, fill: C.accent, opacity: 0 }, sc);

    // ---------- new safe card ----------
    const coinLayer = svg("g", {}, all);
    const nc = svg("g", {}, all);
    const ncGlow = svg("rect", { x: NC.x - 2, y: NC.y - 2, width: NC.w + 4, height: NC.h + 4, rx: 26, fill: "none", stroke: C.safe, "stroke-width": 2, opacity: 0, filter: "url(#s6-glow)" }, nc);
    glass(nc, { ...NC, r: 24 });
    stext(nc, "New safe", { x: NC.x + 28, y: NC.y + 50, size: 28, weight: 700, color: C.text, ls: -0.5 });
    stext(nc, "0x4c1e…a7d0", { x: NC.x + 160, y: NC.y + 49, size: 22, font: F.mono, color: C.faint });
    const nbal = stext(nc, "0 USDG", { x: NC.x + 26, y: NC.y + 108, size: 40, font: F.mono, color: C.text, weight: 600, ls: -0.8 });
    // receiving tile (right)
    const ntx = NC.x + NC.w - 86, nty = NC.y + 40;
    const ntC = svg("rect", { x: ntx, y: nty, width: 60, height: 60, rx: 16, fill: "url(#s6-tc)", stroke: "rgba(255,99,99,.35)", "stroke-width": 1.2 }, nc);
    const ntG = svg("rect", { x: ntx, y: nty, width: 60, height: 60, rx: 16, fill: "url(#s6-tg)", stroke: "rgba(89,212,153,.5)", "stroke-width": 1.2, opacity: 0 }, nc);
    const arrow = svg("g", { fill: "none", stroke: C.accentStrong, "stroke-width": 2.6, "stroke-linecap": "round", "stroke-linejoin": "round" }, nc);
    svg("path", { d: `M ${ntx + 30} ${nty + 17} L ${ntx + 30} ${nty + 40} M ${ntx + 21} ${nty + 31} L ${ntx + 30} ${nty + 40} L ${ntx + 39} ${nty + 31} M ${ntx + 19} ${nty + 45} L ${ntx + 41} ${nty + 45}` }, arrow);
    const swept = svg("g", { opacity: 0 }, nc);
    const sweptTick = svg("path", { d: `M ${ntx + 18} ${nty + 31} L ${ntx + 26} ${nty + 39} L ${ntx + 42} ${nty + 22}`, fill: "none", stroke: C.safe, "stroke-width": 3.4, "stroke-linecap": "round", "stroke-linejoin": "round" }, swept);
    const sweptDraw = k.drawable(sweptTick);
    const sweptLbl = stext(nc, "Swept", { x: ntx - 18, y: NC.y + 104, size: 22, font: F.mono, color: C.safe, anchor: "end", weight: 600 });
    sweptLbl.setAttribute("opacity", 0);

    // ---------- coins ----------
    const stream = svg("path", { d: `M ${SC.x + SC.w - 86} ${SC.y + SC.h + 6} L ${SC.x + SC.w - 86} ${NC.y + 34}`, stroke: C.accent, "stroke-width": 2, "stroke-dasharray": "2 8", "stroke-linecap": "round", opacity: 0 }, all);
    const coins = Array.from({ length: 10 }, (_, i) => {
      const g = svg("g", { opacity: 0 }, coinLayer);
      svg("circle", { cx: 0, cy: 0, r: 15, fill: "url(#s6-coin)", stroke: "rgba(255,255,255,.6)", "stroke-width": 1 }, g);
      svg("circle", { cx: 0, cy: 0, r: 9.5, fill: "none", stroke: "rgba(120,20,25,.45)", "stroke-width": 1.4 }, g);
      return { g, t0: 4.6 + i * 0.1, sway: ((i % 3) - 1) * 18 };
    });

    // ---------- freeze burst ----------
    const burst = svg("rect", { x: SC.x, y: SC.y, width: SC.w, height: SC.h, rx: 24, fill: "none", stroke: C.info, "stroke-width": 2, opacity: 0 }, all);
    const sr = rng(606);
    const sparks = Array.from({ length: 16 }, () => {
      const a = sr() * Math.PI * 2, d = 60 + sr() * 120;
      const el = svg("path", { d: "M 0 -6 L 1.6 -1.6 L 6 0 L 1.6 1.6 L 0 6 L -1.6 1.6 L -6 0 L -1.6 -1.6 Z", fill: "#CFEFFF", opacity: 0 }, all);
      return { el, a, d, s: 0.5 + sr() * 0.8, delay: sr() * 0.15,
        ox: SC.x + SC.w / 2 + Math.cos(a) * SC.w * 0.42, oy: SC.y + SC.h / 2 + Math.sin(a) * SC.h * 0.42 };
    });

    // ---------- header ----------
    const eb = eyebrow(root, "Recovery", { x: 96, y: 104 });
    const head = words(root, "Your recovery phrase outranks a stolen key.", { x: 96, y: 146, size: 84, weight: 700, maxWidth: 1000, accentWords: ["outranks"] });

    L = { root, all, bloom, pc, pcGlow, chips, rot, rotLabel, rotSub, box, boxFill, tickDraw, chain, chLabel, chCap, rows, flyers,
      sc, iceFill, iceStroke, frost, flash, tileC, tileI, vault, flake, pillBg, pillDot, pillA, pillB, reqText, reqTime, reqDone, strikeDraw, bal,
      nc, ncGlow, nbal, swept, sweptDraw, sweptLbl, ntC, ntG, arrow, port, stream, coins, eb, head, burst, sparks };
  },

  update(t, k) {
    const { tw, seg, ease, set, place, clamp, lerp, C } = k;
    const out = tw(t, 7.42, 0.55, ease.inCubic);

    // header
    const ebp = tw(t, 0.05, 0.4);
    k.css(L.eb, { opacity: (ebp * (1 - out)).toFixed(3), transform: `translateY(${((1 - ebp) * 10 - out * 10).toFixed(1)}px)` });
    L.head.update(t - 0.12, out);

    // phrase card rises in (0.4), chips cascade (0.55–1.4)
    const pIn = tw(t, 0.4, 0.7, ease.outQuart);
    place(L.pc, { y: 40 * (1 - pIn), o: pIn });
    L.chips.forEach((c, i) => {
      const col = i % 4, row = Math.floor(i / 4);
      const p = tw(t, 0.55 + (row + col) * 0.06, 0.4);
      // key rotation flip (6.0–6.6): chips flip on X axis and swap words
      const ft = 6.25 + (row + col) * 0.04;
      const f = seg(t, ft, ft + 0.32);
      const sy = Math.abs(Math.cos(f * Math.PI));
      const swapped = f >= 0.5;
      c.g.setAttribute("transform", `translate(0 ${((1 - p) * 14).toFixed(1)}) translate(${c.x + 68} ${c.y + 26}) scale(1 ${Math.max(0.02, sy).toFixed(3)}) translate(${-c.x - 68} ${-c.y - 26})`);
      c.g.setAttribute("opacity", p.toFixed(3));
      c.a.setAttribute("opacity", swapped ? 0 : 1);
      c.b.setAttribute("opacity", swapped ? 1 : 0);
      // glow the chips while the phrase signs (1.4–3.0)
      const sig = Math.min(tw(t, 1.3 + (row + col) * 0.04, 0.3), 1 - tw(t, 2.9, 0.5));
      const fl = f > 0 && f < 1 ? Math.sin(f * Math.PI) : 0;
      set(c.bg, { stroke: sig > 0.02 || fl > 0.02 ? `rgba(255,99,99,${(0.15 + 0.45 * Math.max(sig, fl)).toFixed(3)})` : C.line, fill: `rgba(255,${99 + 156 * (1 - Math.max(sig, fl))},${99 + 156 * (1 - Math.max(sig, fl))},${(0.03 + 0.04 * Math.max(sig, fl)).toFixed(3)})` });
    });
    const signing = Math.min(tw(t, 1.3, 0.4), 1 - tw(t, 3.0, 0.6));
    L.pcGlow.setAttribute("opacity", (0.55 * signing).toFixed(3));

    // rotate key footer (6.0 press, 6.55 tick)
    const rp = tw(t, 6.25, 0.5, ease.inOutCubic);
    L.rot.setAttribute("transform", `rotate(${(-360 * rp).toFixed(1)} ${96 + 42} ${384 + 528 - 58 + 20})`);
    const done = tw(t, 6.75, 0.25);
    L.boxFill.setAttribute("opacity", done.toFixed(3));
    L.tickDraw(tw(t, 6.78, 0.25));
    L.rotSub.textContent = t >= 6.75 ? "New key set" : t >= 6.25 ? "Rotating" : "Ready";
    L.rotSub.setAttribute("fill", t >= 6.75 ? C.safe : t >= 6.25 ? C.accentStrong : C.faint);

    // hash chains (1.4–3.1)
    const chIn = tw(t, 1.2, 0.5);
    const chOut = tw(t, 6.8, 0.6, ease.inCubic);
    L.chLabel.setAttribute("opacity", (chIn * (1 - chOut * 0.0)).toFixed(3));
    L.chCap.setAttribute("opacity", tw(t, 2.3, 0.6).toFixed(3));
    L.chCap.setAttribute("transform", `translate(0 ${(10 * (1 - tw(t, 2.3, 0.6))).toFixed(1)})`);
    const STEP = 0.17;
    L.rows.forEach((r, ri) => {
      r.feedDraw(tw(t, r.start - 0.15, 0.35, ease.inOutCubic));
      const len = LEN[ri];
      const prog = (t - r.start) / STEP; // squares lit so far (float)
      r.sqs.forEach((q, j) => {
        const appear = tw(t, 1.15 + j * 0.03 + ri * 0.03, 0.35);
        const lit = j < len ? clamp(prog - j) : 0;
        const isHead = j === len - 1 && prog >= len - 0.0001 + 0 ? 1 : 0;
        const fresh = j < len ? clamp(1 - (prog - j - 1) / 1.5) * lit : 0; // bright just after lighting
        const fA = 0.03 + lit * (0.18 + 0.6 * fresh);
        set(q, { opacity: appear.toFixed(3),
          fill: lit > 0 ? `rgba(255,99,99,${fA.toFixed(3)})` : "rgba(255,255,255,0.03)",
          stroke: lit > 0 ? `rgba(255,${Math.round(99 + 100 * fresh)},${Math.round(99 + 100 * fresh)},${(0.35 + 0.6 * lit).toFixed(3)})` : C.lineStrong });
        if (j > 0) set(r.links[j - 1], { opacity: appear.toFixed(3), stroke: j < len && prog > j - 0.5 ? "rgba(255,99,99,.6)" : C.lineStrong });
        void isHead;
      });
      // head marker glides with the chain front, then pulses white at the end
      const pos = clamp(prog, 0, len) - 1;
      const hx = 818 + Math.max(0, pos) * 46;
      const hOn = Math.min(seg(prog, 0, 0.6), 1 - tw(t, 3.15, 0.25));
      set(r.head, { x: (hx - 4).toFixed(1), opacity: (hOn * (prog >= len ? 1 : 0.7)).toFixed(3) });
    });
    // chains dim after the signature leaves
    const chDim = 1 - 0.55 * tw(t, 3.3, 0.6);
    place(L.chain, { o: chIn * chDim * (1 - out) });

    // signature parts fly to the Safe (3.05–3.5)
    const target = { x: 1272 + 552 - 94, y: 384 + 59 };
    L.flyers.forEach((f, i) => {
      const r = L.rows[i];
      const sx = 818 + (LEN[i] - 1) * 46 + 15, sy = r.cy;
      const a = 3.02 + i * 0.03, p = seg(t, a, a + 0.42), e = ease.inOutCubic(p);
      const cx = lerp(sx, target.x, e), cy = lerp(sy, target.y, e) - Math.sin(e * Math.PI) * 60;
      const e2 = ease.inOutCubic(clamp(p - 0.12));
      const bx = lerp(sx, target.x, e2), by = lerp(sy, target.y, e2) - Math.sin(e2 * Math.PI) * 60;
      set(f.dot, { cx: cx.toFixed(1), cy: cy.toFixed(1), r: (8 - 3 * e).toFixed(2) });
      set(f.tail, { x1: bx.toFixed(1), y1: by.toFixed(1), x2: cx.toFixed(1), y2: cy.toFixed(1) });
      f.g.setAttribute("opacity", (p > 0 && p < 1 ? Math.min(1, p * 8, (1 - p) * 10) : 0).toFixed(3));
    });

    // safe card in (0.85), freeze at 3.5
    const sIn = tw(t, 0.85, 0.7, ease.outQuart);
    place(L.sc, { x: 40 * (1 - sIn), o: sIn });
    const fz = tw(t, 3.5, 0.5, ease.outCubic);
    L.iceFill.setAttribute("opacity", fz.toFixed(3));
    L.iceStroke.setAttribute("opacity", (0.7 * fz).toFixed(3));
    L.frost.setAttribute("opacity", (0.9 * tw(t, 3.55, 0.8)).toFixed(3));
    L.flash.setAttribute("opacity", (0.28 * (1 - seg(t, 3.5, 3.95)) * (t >= 3.5 ? 1 : 0)).toFixed(3));
    L.tileI.setAttribute("opacity", fz.toFixed(3));
    L.tileC.setAttribute("opacity", (1 - fz).toFixed(3));
    L.vault.setAttribute("opacity", (1 - fz).toFixed(3));
    const fl = tw(t, 3.55, 0.5, (p) => ease.outBack(p, 2));
    L.flake.setAttribute("opacity", fz.toFixed(3));
    L.flake.setAttribute("transform", `rotate(${(-60 * (1 - fl)).toFixed(1)} ${1272 + 58} ${384 + 58}) translate(${1330 * (1 - fl) * 0} 0)`);
    set(L.pillBg, { stroke: fz > 0 ? `rgba(86,194,255,${(0.2 + 0.4 * fz).toFixed(3)})` : C.lineStrong, fill: `rgba(86,194,255,${(0.12 * fz).toFixed(3)})` });
    set(L.pillDot, { fill: fz > 0.5 ? C.info : C.muted });
    L.pillA.setAttribute("opacity", (1 - fz).toFixed(3));
    L.pillB.setAttribute("opacity", fz.toFixed(3));
    // pending request ticks down, then cancelled at 4.0
    const left = 23 * 3600 + 41 * 60 + 8 - Math.floor(clamp(t, 0, 3.5) * 37);
    const hh = Math.floor(left / 3600), mm = Math.floor((left % 3600) / 60), ss = left % 60;
    L.reqTime.textContent = `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
    const cx_ = tw(t, 4.0, 0.3);
    L.strikeDraw(tw(t, 3.95, 0.3, ease.inOutCubic));
    L.reqText.setAttribute("fill", t > 4.0 ? C.muted : C.text);
    L.reqTime.setAttribute("opacity", (1 - cx_).toFixed(3));
    L.reqDone.setAttribute("opacity", cx_.toFixed(3));

    // new safe card (4.3) and sweep (4.6–6.0)
    const nIn = tw(t, 4.25, 0.55, ease.outQuart);
    place(L.nc, { y: 30 * (1 - nIn), o: nIn });
    const sw = ease.inOutCubic(seg(t, 4.7, 5.95));
    const fmt = (v) => Math.round(v).toLocaleString("en-US");
    L.bal.textContent = `${fmt(12480 * (1 - sw))} USDG`;
    L.nbal.textContent = `${fmt(12480 * sw)} USDG`;
    L.bal.setAttribute("fill", sw >= 1 ? C.faint : C.text);
    L.stream.setAttribute("opacity", (0.6 * Math.min(tw(t, 4.5, 0.3), 1 - tw(t, 6.0, 0.4))).toFixed(3));
    L.stream.setAttribute("stroke-dashoffset", (-t * 40).toFixed(1));
    const x0 = 1272 + 552 - 56, y0 = 384 + 300 - 30, y1 = 772 + 70;
    L.port.setAttribute("opacity", (0.9 * Math.min(tw(t, 4.5, 0.3), 1 - tw(t, 6.0, 0.4))).toFixed(3));
    L.coins.forEach((c) => {
      const p = seg(t, c.t0, c.t0 + 0.55);
      const e = ease.inOutQuad(p);
      const x = x0 + Math.sin(e * Math.PI) * c.sway, y = lerp(y0, y1, e);
      const o = p > 0 && p < 1 ? Math.min(1, p * 6, (1 - p) * 6) : 0;
      place(c.g, { x, y, s: 0.75 + 0.35 * Math.sin(e * Math.PI), o });
    });
    const landed = tw(t, 6.0, 0.35);
    L.swept.setAttribute("opacity", landed > 0 ? 1 : 0);
    L.sweptDraw(tw(t, 6.0, 0.3));
    L.sweptLbl.setAttribute("opacity", landed.toFixed(3));
    L.ntG.setAttribute("opacity", landed.toFixed(3));
    L.ntC.setAttribute("opacity", (1 - landed).toFixed(3));
    L.arrow.setAttribute("opacity", (1 - landed).toFixed(3));
    // receiving tile pulses as each coin lands
    let hit = 0; L.coins.forEach((c) => { const d = t - (c.t0 + 0.55); if (d > 0 && d < 0.2) hit = Math.max(hit, 1 - d / 0.2); });
    L.ntC.setAttribute("transform", `translate(${1272 + 552 - 56} ${772 + 70}) scale(${(1 + 0.08 * hit).toFixed(3)}) translate(${-(1272 + 552 - 56)} ${-(772 + 70)})`);
    // freeze burst
    const bp = seg(t, 3.5, 4.2), be = ease.outCubic(bp);
    const bs = 1 + 0.12 * be;
    L.burst.setAttribute("transform", `translate(${1272 + 276} ${384 + 150}) scale(${bs.toFixed(4)}) translate(${-(1272 + 276)} ${-(384 + 150)})`);
    L.burst.setAttribute("opacity", (bp > 0 && bp < 1 ? 0.8 * (1 - be) : 0).toFixed(3));
    L.sparks.forEach((p) => {
      const q = seg(t, 3.5 + p.delay, 4.4 + p.delay), e = ease.outCubic(q);
      const x = p.ox + Math.cos(p.a) * p.d * e, y = p.oy + Math.sin(p.a) * p.d * e;
      p.el.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${(e * 90).toFixed(1)}) scale(${(p.s * (1 - 0.6 * e)).toFixed(3)})`);
      p.el.setAttribute("opacity", (q > 0 && q < 1 ? Math.min(1, q * 10) * (1 - q) : 0).toFixed(3));
    });
    L.ncGlow.setAttribute("opacity", (0.6 * Math.min(landed, 1 - tw(t, 6.6, 0.8))).toFixed(3));

    // bloom behind the action
    set(L.bloom, { opacity: (0.6 * Math.min(tw(t, 1.4, 0.8), 1 - tw(t, 3.6, 1.2))).toFixed(3) });

    // exit: lift everything away
    place(L.all, { y: -50 * out, o: 1 - out });
    L.all.style.filter = out > 0 ? `blur(${(out * 12).toFixed(2)}px)` : "none";
  },
};
