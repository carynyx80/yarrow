// s3 — Private Cash (GLOBAL 14.0–22.0). Pick a fixed amount on keycaps, the browser makes a secret note that
// stays on the device, and the note's commitment drops into a Merkle tree where it becomes one identical leaf.
// Local time t = seconds since scene start.
let L;

const hexPts = (r) => Array.from({ length: 6 }, (_, i) => {
  const a = (Math.PI / 180) * (-90 + 60 * i);
  return `${(Math.cos(a) * r).toFixed(2)},${(Math.sin(a) * r).toFixed(2)}`;
}).join(" ");

// tree geometry
const N = 16, SPACING = 108, LEAF_Y = 790, SLOT = 10;
const LEVEL_Y = [790, 705, 620, 535, 450]; // leaves .. root
const leafX = (i) => 960 + (i - 7.5) * SPACING;
const HEX_CHARS = "0123456789abcdef";
const NOTE_PREFIX = "yarrow-note-100-";
const NOTE_SECRET = "8f3ac91e0d7b42c6";

export default {
  async mount(root, k) {
    const { svg, layer, words, eyebrow, div, keycap, glass, stext, drawable, rng, C, F } = k;
    const s = layer(root);
    const defs = svg("defs", {}, s);
    const lg = svg("linearGradient", { id: "s3-tile", x1: 0, y1: 0, x2: 1, y2: 1 }, defs);
    svg("stop", { offset: 0, "stop-color": "#FF8585" }, lg);
    svg("stop", { offset: 1, "stop-color": "#E5484D" }, lg);
    const lf = svg("linearGradient", { id: "s3-leaf", x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
    svg("stop", { offset: 0, "stop-color": "#2A2A30" }, lf);
    svg("stop", { offset: 1, "stop-color": "#18181B" }, lf);
    const flt = svg("filter", { id: "s3-glow", x: "-100%", y: "-100%", width: "300%", height: "300%" }, defs);
    svg("feGaussianBlur", { stdDeviation: 10 }, flt);

    const all = svg("g", {}, s);

    // ---------- header (HTML) ----------
    const eb = eyebrow(root, "Private cash", { x: 96, y: 104 });
    const head = words(root, "Deposit a fixed amount.", { x: 96, y: 146, size: 84, weight: 700, maxWidth: 1300, accentWords: ["fixed"] });

    // ---------- phase A: keycaps ----------
    const press = svg("circle", { cx: 960, cy: 440, r: 260, fill: "url(#coralFade)", opacity: 0 }, all);
    const keysWrap = div({ position: "absolute", left: 0, top: 0, width: "1920px", height: "1080px" }, root);
    const labels = ["10", "50", "100", "500", "1,000"];
    const KW = 168, KH = 120, GAP = 28;
    const x0 = 960 - (labels.length * KW + (labels.length - 1) * GAP) / 2;
    const keys = labels.map((lab, i) => {
      const kc = keycap(keysWrap, lab, { x: x0 + i * (KW + GAP), y: 380, w: KW, h: KH, size: 46, weight: 700 });
      kc.el.style.letterSpacing = "-0.03em";
      return kc;
    });
    const ring = div({ position: "absolute", left: `${x0 + 2 * (KW + GAP) - 7}px`, top: `${380 - 7}px`, width: `${KW + 14}px`, height: `${KH + 14}px`,
      borderRadius: "32px", border: `2px solid ${C.accent}`, boxSizing: "border-box", opacity: 0, boxShadow: "0 0 24px rgba(255,99,99,.35)" }, keysWrap);
    const unit = div({ position: "absolute", left: "960px", top: "530px", transform: "translateX(-50%)", font: `500 24px ${F.mono}`, color: C.muted, letterSpacing: "0.08em", whiteSpace: "nowrap" }, keysWrap, "USDG");

    // ---------- note card (SVG, scales as one) ----------
    const NX = 550, NY = 596, NW = 820, NH = 150;
    const note = svg("g", {}, all);
    const noteGlow = svg("rect", { x: NX + 40, y: NY + 30, width: NW - 80, height: NH - 30, rx: 30, fill: C.accent, opacity: 0, filter: "url(#s3-glow)" }, note);
    glass(note, { x: NX, y: NY, w: NW, h: NH, r: 24 });
    // lock tile
    svg("rect", { x: NX + 36, y: NY + 39, width: 72, height: 72, rx: 18, fill: "url(#s3-tile)" }, note);
    svg("rect", { x: NX + 36.5, y: NY + 39.5, width: 71, height: 71, rx: 17.5, fill: "none", stroke: "rgba(255,255,255,.28)", "stroke-width": 1 }, note);
    const lockG = svg("g", { transform: `translate(${NX + 72} ${NY + 78})` }, note);
    const shackle = svg("path", { d: "M -10 -2 V -10 A 10 10 0 0 1 10 -10 V -2", fill: "none", stroke: "#fff", "stroke-width": 4.5, "stroke-linecap": "round" }, lockG);
    svg("rect", { x: -15, y: -4, width: 30, height: 24, rx: 6, fill: "#fff" }, lockG);
    svg("circle", { cx: 0, cy: 7, r: 3.4, fill: "#E5484D" }, lockG);
    stext(note, "Secret note", { x: NX + 136, y: NY + 66, size: 30, color: C.text, weight: 650, font: F.ui, ls: -0.6 });
    const noteStr = stext(note, "", { x: NX + 136, y: NY + 110, size: 26, color: C.muted, font: F.mono, weight: 500 });
    // device chip
    const chip = svg("g", {}, note);
    svg("rect", { x: NX + NW - 230, y: NY + 40, width: 194, height: 44, rx: 22, fill: "rgba(255,255,255,.05)", stroke: "rgba(255,255,255,.12)", "stroke-width": 1 }, chip);
    // laptop glyph
    svg("rect", { x: NX + NW - 210, y: NY + 52, width: 22, height: 15, rx: 2.5, fill: "none", stroke: C.muted, "stroke-width": 2 }, chip);
    svg("path", { d: `M ${NX + NW - 215} ${NY + 71} H ${NX + NW - 183}`, stroke: C.muted, "stroke-width": 2.5, "stroke-linecap": "round" }, chip);
    stext(chip, "This device", { x: NX + NW - 174, y: NY + 70, size: 22, color: C.muted, font: F.ui, weight: 600 });

    const caption = words(root, "Your note stays on your device.", { x: 960, y: 800, size: 40, weight: 500, color: C.muted, align: "center", maxWidth: 1400, letterSpacing: "-0.01em" });

    // ---------- phase B: Merkle tree ----------
    const tree = svg("g", {}, all);
    const glowLand = svg("circle", { cx: leafX(SLOT), cy: LEAF_Y, r: 220, fill: "url(#coralFade)", opacity: 0 }, tree);
    // node positions per level
    const lv = [Array.from({ length: N }, (_, i) => leafX(i))];
    for (let l = 1; l < 5; l++) lv.push(lv[l - 1].filter((_, i) => i % 2 === 0).map((x, i) => (lv[l - 1][2 * i] + lv[l - 1][2 * i + 1]) / 2));
    const edgesG = svg("g", {}, tree);
    const edges = []; // {draw, el, level, idx(child)}
    for (let l = 1; l < 5; l++) {
      lv[l].forEach((px, i) => {
        [2 * i, 2 * i + 1].forEach((ci) => {
          const el = svg("line", { x1: px, y1: LEVEL_Y[l], x2: lv[l - 1][ci], y2: LEVEL_Y[l - 1], stroke: "#3A3A42", "stroke-width": 1.6 }, edgesG);
          edges.push({ el, draw: drawable(el), l, ci });
        });
      });
    }
    // highlighted path to the slot
    const pathIdx = [SLOT]; for (let l = 1; l < 5; l++) pathIdx.push(Math.floor(pathIdx[l - 1] / 2));
    const pathPts = []; // root -> leaf
    for (let l = 4; l >= 0; l--) pathPts.push([lv[l][pathIdx[l]], LEVEL_Y[l]]);
    const trailG = svg("g", {}, tree);
    const trail = [];
    for (let j = 0; j < 4; j++) {
      const [ax, ay] = pathPts[j], [bx, by] = pathPts[j + 1];
      const el = svg("line", { x1: ax, y1: ay, x2: bx, y2: by, stroke: C.accent, "stroke-width": 3, "stroke-linecap": "round" }, trailG);
      trail.push({ el, draw: drawable(el) });
    }
    const nodes = [];
    for (let l = 1; l < 5; l++) lv[l].forEach((x, i) => {
      const r = l === 4 ? 11 : 7;
      const c = svg("circle", { cx: x, cy: LEVEL_Y[l], r, fill: C.overlay, stroke: "#45454D", "stroke-width": 1.5 }, tree);
      nodes.push({ el: c, l, i, x });
    });
    const rootNode = nodes[nodes.length - 1].el;
    const rootRing = svg("circle", { cx: 960, cy: LEVEL_Y[4], r: 11, fill: "none", stroke: C.accent, "stroke-width": 2, opacity: 0 }, tree);
    // leaves
    const leaves = [];
    for (let i = 0; i < N; i++) {
      const g = svg("g", {}, tree);
      if (i === SLOT) {
        svg("polygon", { points: hexPts(26), fill: "none", stroke: "#4A4A52", "stroke-width": 1.6, "stroke-dasharray": "5 5" }, g);
      } else {
        svg("polygon", { points: hexPts(26), fill: "url(#s3-leaf)", stroke: "#4A4A53", "stroke-width": 1.4 }, g);
        svg("polygon", { points: hexPts(9), fill: "#4A4A52" }, g);
      }
      const hl = svg("polygon", { points: hexPts(26), fill: "none", stroke: "#FFFFFF", "stroke-width": 1.6, opacity: 0 }, g);
      leaves.push({ g, hl, x: leafX(i) });
    }
    // root labels
    const pool = svg("g", {}, tree);
    svg("rect", { x: 960 - 330, y: LEVEL_Y[4] - 40, width: 270, height: 44, rx: 22, fill: "rgba(255,255,255,.05)", stroke: "rgba(255,255,255,.12)", "stroke-width": 1 }, pool);
    svg("circle", { cx: 960 - 306, cy: LEVEL_Y[4] - 18, r: 6, fill: C.accent }, pool);
    stext(pool, "100 USDG pool", { x: 960 - 290, y: LEVEL_Y[4] - 10, size: 22, color: C.text, font: F.mono, weight: 500 });
    const rootLab = svg("g", {}, tree);
    stext(rootLab, "root", { x: 960 + 30, y: LEVEL_Y[4] - 12, size: 22, color: C.faint, font: F.mono, weight: 500 });
    const rootHash = stext(rootLab, "0x3b9f…e27a", { x: 960 + 94, y: LEVEL_Y[4] - 12, size: 22, color: C.muted, font: F.mono, weight: 500 });

    // the commitment (travels)
    const comm = svg("g", {}, all);
    const commGlow = svg("polygon", { points: hexPts(30), fill: C.accent, filter: "url(#s3-glow)", opacity: 0.8 }, comm);
    const commHex = svg("polygon", { points: hexPts(26), fill: C.accent, stroke: "#FF9A9A", "stroke-width": 1.4 }, comm);
    const commDot = svg("polygon", { points: hexPts(9), fill: "#FFFFFF" }, comm);
    const ripple = svg("polygon", { points: hexPts(26), fill: "none", stroke: C.accent, "stroke-width": 2, opacity: 0 }, all);

    const line = words(root, "It joins every other deposit of the same size.", { x: 960, y: 870, size: 40, weight: 500, color: C.muted, align: "center", maxWidth: 1600, letterSpacing: "-0.01em", accentWords: ["same", "size"] });

    // deterministic scramble tables
    const R = rng(303);
    const scr = Array.from({ length: 64 }, () => Array.from({ length: 16 }, () => HEX_CHARS[Math.floor(R() * 16)]).join(""));

    L = { root, all, eb, head, press, keysWrap, keys, ring, unit, note, noteGlow, shackle, noteStr, chip, caption, tree, glowLand,
      edges, trail, nodes, rootNode, rootRing, leaves, pool, rootLab, rootHash, comm, commGlow, commHex, commDot, ripple, line, scr, pathPts,
      NX, NY, NW, NH };
  },

  update(t, k) {
    const { tw, seg, ease, set, place, lerp, clamp } = k;
    const out = tw(t, 7.45, 0.5, ease.inCubic);
    const frame = Math.floor(t * 30);

    // header
    L.eb.style.opacity = (tw(t, 0.0, 0.35) * (1 - out)).toFixed(3);
    L.head.update(t - 0.05, out);

    // ---------- phase A: keys ----------
    const phB = tw(t, 3.6, 0.6, ease.inOutCubic); // transition to tree
    L.keys.forEach((kc, i) => {
      const a = tw(t, 0.35 + i * 0.08, 0.55, (p) => ease.outBack(p, 1.6));
      const ao = tw(t, 0.35 + i * 0.08, 0.3);
      const dim = i === 2 ? 0 : tw(t, 1.6, 0.4);
      kc.el.style.opacity = (ao * (1 - 0.7 * dim) * (1 - phB)).toFixed(3);
      kc.el.style.translate = `0 ${((1 - a) * 40 - phB * 50).toFixed(2)}px`;
      kc.el.style.scale = (0.9 + 0.1 * a).toFixed(4);
      if (i === 2) {
        const down = tw(t, 1.5, 0.07, ease.outQuad), up = tw(t, 1.62, 0.35, ease.outCubic);
        kc.update(t < 1.5 ? 0 : down * (1 - 0.45 * up));
      } else kc.update(0);
    });
    const ringIn = tw(t, 1.1, 0.3, ease.outCubic);
    L.ring.style.opacity = (ringIn * (1 - tw(t, 1.5, 0.25)) * (1 - phB)).toFixed(3);
    L.ring.style.scale = (1.08 - 0.08 * ringIn).toFixed(4);
    L.unit.style.opacity = (tw(t, 0.8, 0.4) * (1 - tw(t, 1.6, 0.4) * 0.6) * (1 - phB)).toFixed(3);
    set(L.press, { opacity: (0.9 * tw(t, 1.5, 0.15) * (1 - tw(t, 1.75, 1.2)) * (1 - phB)).toFixed(3) });

    // ---------- note card ----------
    const nIn = tw(t, 1.75, 0.6, ease.outCubic);
    const ncx = L.NX + L.NW / 2, ncy = L.NY + L.NH / 2;
    const sc = lerp(0.94 + 0.06 * nIn, 0.85, phB);
    const ty = lerp(30 * (1 - nIn), 330 - ncy, phB) - 40 * out;
    place(L.note, { y: ty, s: sc, ox: ncx, oy: ncy, o: nIn * (1 - out) });
    // string: types 2.0–2.7, secret masks 2.75–3.15
    const tp = seg(t, 2.0, 2.7);
    const shown = Math.round(tp * (NOTE_PREFIX.length + NOTE_SECRET.length));
    const mp = seg(t, 2.75, 3.15);
    const masked = Math.round(ease.inOutQuad(mp) * NOTE_SECRET.length);
    let str = "";
    for (let i = 0; i < NOTE_PREFIX.length + NOTE_SECRET.length && i < shown; i++) {
      if (i < NOTE_PREFIX.length) { str += NOTE_PREFIX[i]; continue; }
      const j = i - NOTE_PREFIX.length;
      if (j < masked) str += "•";
      else if (i >= shown - 3 && tp < 1) str += L.scr[(frame + i) % 64][j]; // last chars flicker while typing
      else str += NOTE_SECRET[j];
    }
    const caret = tp > 0 && mp < 1 && (frame % 16 < 9 || tp < 1) ? "▍" : "";
    L.noteStr.textContent = str + caret;
    L.noteStr.setAttribute("fill", mp >= 1 ? "#C9C9CC" : "#9C9C9D");
    // lock shackle: open (raised) until 3.15, snaps shut
    const lk = tw(t, 3.15, 0.25, (p) => ease.outBack(p, 2.4));
    set(L.shackle, { transform: `translate(0 ${(-7 * (1 - lk)).toFixed(2)})` });
    set(L.noteGlow, { opacity: (0.22 * tw(t, 3.15, 0.15) * (1 - tw(t, 3.4, 0.8)) + 0.16 * tw(t, 4.35, 0.12) * (1 - tw(t, 4.5, 0.5))).toFixed(3) });
    set(L.chip, { opacity: tw(t, 2.4, 0.4).toFixed(3) });
    L.caption.update(t - 2.45, Math.max(phB, 0));

    // ---------- phase B: tree ----------
    const treeO = tw(t, 3.85, 0.4) * (1 - out);
    place(L.tree, { y: -40 * out + 24 * (1 - tw(t, 3.85, 0.7)), o: treeO });
    L.edges.forEach((e) => {
      const st = 3.9 + (4 - e.l) * 0.16;
      e.draw(tw(t, st, 0.3, ease.outCubic));
    });
    L.nodes.forEach((n) => {
      const p = tw(t, 3.85 + (4 - n.l) * 0.16, 0.3, (q) => ease.outBack(q, 2));
      n.el.setAttribute("opacity", clamp(p * 2).toFixed(3));
      n.el.setAttribute("transform", `translate(${n.x} ${LEVEL_Y[n.l]}) scale(${(0.5 + 0.5 * p).toFixed(3)}) translate(${-n.x} ${-LEVEL_Y[n.l]})`);
    });
    // leaves pop in from the centre outwards; wave of light after the commitment blends in
    L.leaves.forEach((lf, i) => {
      const d = Math.abs(i - 7.5);
      const p = tw(t, 4.45 + d * 0.035, 0.4, (q) => ease.outBack(q, 2.2));
      const wv = Math.abs(i - SLOT);
      const wave = Math.max(0, 1 - Math.abs((t - 6.4) * 9 - wv) / 1.6);
      lf.g.setAttribute("transform", `translate(${lf.x} ${LEAF_Y - 6 * wave}) scale(${(0.4 + 0.6 * p).toFixed(3)})`);
      lf.g.setAttribute("opacity", clamp(p * 1.6).toFixed(3));
      set(lf.hl, { opacity: (0.55 * wave).toFixed(3) });
    });
    set(L.pool, { opacity: tw(t, 4.3, 0.4).toFixed(3) });
    set(L.rootLab, { opacity: tw(t, 4.4, 0.4).toFixed(3) });

    // commitment: pops out of the note 4.35, waits, travels root -> leaf 4.75–5.5, lands
    const cPop = tw(t, 4.35, 0.35, (p) => ease.outBack(p, 2.2));
    const noteBottomY = 330 + (L.NH / 2) * 0.85; // card centre after shrink + half height
    const startY = noteBottomY + 2;
    const travel = seg(t, 4.75, 5.5);
    const te = ease.inOutCubic(travel);
    let cx = 960, cy = lerp(startY - 30, startY + 22, ease.outCubic(cPop));
    let rr = 0.55;
    // path: note bottom -> root -> ... -> leaf
    const pts = [[960, startY + 22], ...L.pathPts];
    const lens = []; let total = 0;
    for (let i = 0; i < pts.length - 1; i++) { const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]); lens.push(l); total += l; }
    if (travel > 0) {
      let dist = te * total, i = 0;
      while (i < lens.length - 1 && dist > lens[i]) { dist -= lens[i]; i++; }
      const f = clamp(dist / lens[i]);
      cx = lerp(pts[i][0], pts[i + 1][0], f); cy = lerp(pts[i][1], pts[i + 1][1], f);
      // trail along tree edges (segment j of trail = pts j+1 -> j+2)
      let acc = lens[0];
      L.trail.forEach((tr, j) => {
        const seg0 = acc, seg1 = acc + lens[j + 1]; acc = seg1;
        tr.draw(clamp((te * total - seg0) / (seg1 - seg0)));
      });
      rr = lerp(0.55, 1, ease.inCubic(travel));
    } else L.trail.forEach((tr) => tr.draw(0));
    const land = tw(t, 5.5, 0.35, (p) => ease.outBack(p, 3));
    const landed = t >= 5.5;
    const sq = landed ? 1 + 0.12 * Math.sin(seg(t, 5.5, 5.85) * Math.PI) * (1 - land * 0.0) : rr;
    // trail fades after landing
    L.trail.forEach((tr) => tr.el.setAttribute("opacity", (1 - tw(t, 5.7, 0.6)).toFixed(3)));
    // coral -> grey (6.0–6.6): becomes identical to the other leaves
    const grey = tw(t, 6.0, 0.6, ease.inOutCubic);
    const mix = (a, b) => `rgb(${a.map((v, i) => Math.round(lerp(v, b[i], grey))).join(",")})`;
    set(L.commHex, { fill: mix([255, 99, 99], [34, 34, 39]), stroke: mix([255, 154, 154], [62, 62, 70]) });
    set(L.commDot, { fill: mix([255, 255, 255], [74, 74, 82]) });
    set(L.commGlow, { opacity: (0.75 * (1 - grey)).toFixed(3) });
    const wvc = Math.max(0, 1 - Math.abs((t - 6.4) * 9 - 0) / 1.6);
    L.comm.setAttribute("transform", `translate(${cx.toFixed(2)} ${(cy - (landed ? 6 * wvc : 0) - 40 * out).toFixed(2)}) scale(${(sq * (0.3 + 0.7 * cPop)).toFixed(4)})`);
    L.comm.setAttribute("opacity", (clamp(cPop * 3) * (1 - out)).toFixed(3));
    // landing ripple + glow
    const rp = tw(t, 5.5, 0.6, ease.outCubic);
    set(L.ripple, { opacity: (landed ? 0.8 * (1 - rp) : 0).toFixed(3), transform: `translate(${leafX(SLOT)} ${LEAF_Y - 40 * out}) scale(${(1 + 1.1 * rp).toFixed(3)})` });
    set(L.glowLand, { opacity: (0.9 * tw(t, 5.5, 0.15) * (1 - tw(t, 5.7, 1.0))).toFixed(3) });
    // root updates: ring pulse + hash scramble 5.55–6.0
    const rpulse = tw(t, 5.6, 0.5, ease.outCubic);
    set(L.rootRing, { opacity: (t >= 5.6 ? 1 - rpulse : 0).toFixed(3), r: (11 + 18 * rpulse).toFixed(2) });
    set(L.rootNode, { stroke: t >= 5.6 && t < 6.4 ? "#FF6363" : "#45454D" });
    let hash = "0x3b9f…e27a";
    if (t >= 5.6 && t < 6.0) { const s = L.scr[frame % 64]; hash = `0x${s.slice(0, 4)}…${s.slice(4, 8)}`; }
    else if (t >= 6.0) hash = "0xa41c…09d5";
    L.rootHash.textContent = hash;
    L.rootHash.setAttribute("fill", t >= 5.6 && t < 6.4 ? "#FF8585" : "#9C9C9D");

    // closing line
    L.line.update(t - 6.0, out);
    L.all.style.filter = out > 0 ? `blur(${(out * 10).toFixed(2)}px)` : "none";
    L.keysWrap.style.opacity = (1 - out).toFixed(3);
  },
};
