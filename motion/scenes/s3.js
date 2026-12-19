// s3 — Private Cash. Global 14.4–24.0 (local 0–9.6).
// Beats (local): impact 0 · coins land 0.6/1.2/1.8/2.4/3.0 · coins rise 3.6 · tree levels 4.2/4.8/5.4
// · root chime 6.0 · note card locks 7.2 · whoosh exit 8.9.
let L;
const CX = 960, CY = 560;
const LAND = [0.6, 1.2, 1.8, 2.4, 3.0];
const RISE = 3.6, LV = [4.2, 4.8, 5.4], ROOT = 6.0, LOCK = 7.2, EXIT = 8.9;
const ROW_Y = 700, ROW_X = (i) => 620 + 170 * i;
const LEAF_Y = 620, LEAF_X = (i) => 400 + 160 * i, LEAF_S = 0.8;
const LV_Y = [510, 412, 318];
const PICK = 2; // the leaf that is "yours"

export default {
  async mount(root, k) {
    const { svg, layer, words, eyebrow, C } = k;
    const s = layer(root);
    const defs = svg("defs", {}, s);
    const rg = svg("radialGradient", { id: "s3glow" }, defs);
    svg("stop", { offset: "0", "stop-color": C.accent, "stop-opacity": 0.42 }, rg);
    svg("stop", { offset: "1", "stop-color": C.accent, "stop-opacity": 0 }, rg);
    const lg = svg("linearGradient", { id: "s3coin", x1: 0, y1: 0, x2: 0.6, y2: 1 }, defs);
    svg("stop", { offset: "0", "stop-color": C.accentStrong }, lg);
    svg("stop", { offset: "1", "stop-color": "#B5A482" }, lg);

    const all = svg("g", {}, s);

    // opening: s2's single point, released as a ripple on the impact
    const openDot = svg("circle", { cx: CX, cy: CY, r: 4, fill: C.accentStrong }, all);
    const openRing = svg("circle", { cx: CX, cy: CY, r: 4, fill: "none", stroke: C.accent, "stroke-width": 1.5 }, all);

    // floor of the pool
    const floor = svg("line", { x1: 470, y1: ROW_Y + 62, x2: 1450, y2: ROW_Y + 62, stroke: C.lineStrong, "stroke-width": 1.5, "stroke-linecap": "round" }, all);
    const drawFloor = k.drawable(floor);
    const poolLabel = k.stext(all, "POOL", { x: 1450, y: ROW_Y + 98, size: 18, font: k.F.mono, color: C.faint, anchor: "end", ls: 3.5, weight: 600 });

    // tree: levels of hash nodes, edges drawn child → parent
    const treeG = svg("g", {}, all);
    const edgeG = svg("g", {}, treeG);
    const levels = [];
    let xs = Array.from({ length: 8 }, (_, i) => LEAF_X(i));
    for (let l = 0; l < 3; l++) {
      const px = [];
      for (let i = 0; i < xs.length; i += 2) px.push((xs[i] + xs[i + 1]) / 2);
      levels.push({ xs: px, y: LV_Y[l], childXs: xs, childY: l === 0 ? LEAF_Y : LV_Y[l - 1] });
      xs = px;
    }
    const rootR = 15;
    const edges = [];
    levels.forEach((lv, l) => {
      lv.childXs.forEach((cx, i) => {
        const p = lv.xs[i >> 1];
        const y1 = lv.childY - (l === 0 ? 37 : 9), y2 = lv.y + (l === 2 ? rootR : 9);
        const my = (y1 + y2) / 2;
        const el = svg("path", { d: `M${cx} ${y1} C${cx} ${my} ${p} ${my} ${p} ${y2}`, fill: "none", stroke: C.accent, "stroke-width": 1.5, "stroke-linecap": "round" }, edgeG);
        // leaves 5–7 are empty slots; their branch is dimmer
        const empty = l === 0 && i >= 5;
        // merkle path of the picked leaf
        const onPath = i === PICK >> l;
        edges.push({ el, draw: k.drawable(el), l, base: empty ? 0.22 : 0.42, onPath });
      });
    });
    const hashNodes = [];
    levels.forEach((lv, l) => lv.xs.forEach((x, i) => {
      const g = svg("g", { transform: `translate(${x} ${lv.y})` }, treeG);
      const isRoot = l === 2;
      const halo = isRoot ? svg("circle", { r: 90, fill: "url(#s3glow)", opacity: 0 }, g) : null;
      const ring = isRoot ? svg("circle", { r: rootR, fill: "none", stroke: C.accent, "stroke-width": 1.5, opacity: 0 }, g) : null;
      const core = svg("circle", { r: isRoot ? rootR : 9, fill: isRoot ? C.accent : C.bg, stroke: C.accent, "stroke-width": 1.5 }, g);
      hashNodes.push({ g, core, halo, ring, l, i, isRoot, onPath: i === PICK >> (l + 1) });
    }));
    const rootLabel = k.stext(treeG, "ROOT", { x: CX + 34, y: LV_Y[2] + 7, size: 18, font: k.F.mono, color: C.accent, ls: 3.5, weight: 600 });

    // empty leaf slots
    const slots = [5, 6, 7].map((i) => svg("circle", { cx: LEAF_X(i), cy: LEAF_Y, r: 37, fill: "none", stroke: C.lineStrong, "stroke-width": 1.5, "stroke-dasharray": "3 7", "stroke-linecap": "round" }, all));

    // coins
    const coins = LAND.map((_, i) => {
      const g = svg("g", {}, all);
      const ripple = svg("ellipse", { cx: 0, cy: 0, rx: 40, ry: 8, fill: "none", stroke: C.accent, "stroke-width": 1.5, opacity: 0 }, all);
      const hi = svg("circle", { r: 56, fill: "none", stroke: C.accentStrong, "stroke-width": 2, opacity: 0 }, g);
      const body = svg("g", {}, g);
      svg("circle", { r: 46, fill: "url(#s3coin)" }, body);
      svg("circle", { r: 38, fill: "none", stroke: "#8E8169", "stroke-width": 1.5, "stroke-opacity": 0.7 }, body);
      const v = k.stext(body, "100", { x: 0, y: 2, size: 26, font: k.F.mono, color: "#17150F", anchor: "middle", weight: 700 });
      const u = k.stext(body, "USDG", { x: 0, y: 22, size: 16, font: k.F.mono, color: "#3A3428", anchor: "middle", weight: 600, ls: 1.5 });
      return { g, body, ripple, hi, v, u };
    });

    // note card
    const cardW = 540, cardH = 100, cardX = LEAF_X(PICK) - 150, cardY = 704;
    const link = svg("line", { x1: LEAF_X(PICK), y1: LEAF_Y + 40, x2: LEAF_X(PICK), y2: cardY, stroke: C.accent, "stroke-width": 1.5, "stroke-dasharray": "2 6", "stroke-linecap": "round" }, all);
    const noteG = svg("g", {}, all);
    const cardRect = k.card(noteG, { x: 0, y: 0, w: cardW, h: cardH, r: 20 });
    const lockG = svg("g", { transform: `translate(52 ${cardH / 2 + 4})` }, noteG);
    const shackle = svg("path", { d: "M-8 -6 V-13 A8 8 0 0 1 8 -13 V-6", fill: "none", stroke: C.muted, "stroke-width": 3, "stroke-linecap": "round" }, lockG);
    const lockBody = svg("rect", { x: -13, y: -7, width: 26, height: 20, rx: 4, fill: C.muted }, lockG);
    const lockFlash = svg("circle", { r: 20, fill: "none", stroke: C.accent, "stroke-width": 1.5, opacity: 0 }, lockG);
    k.stext(noteG, "NOTE", { x: 96, y: 40, size: 16, font: k.F.mono, color: C.faint, ls: 3.5, weight: 600 });
    const noteText = k.stext(noteG, "", { x: 96, y: 74, size: 24, font: k.F.mono, color: C.text, weight: 500 });

    const brow = eyebrow(root, "PRIVATE CASH", { x: 96, y: 112 });
    const head = words(root, "Deposit a fixed amount.", { x: 96, y: 150, size: 88, italicWords: ["fixed"] });
    const capOpt = { x: 96, y: 860, size: 34, font: k.F.ui, color: C.muted, letterSpacing: "0", stagger: 0.04 };
    const cap1 = words(root, "Every deposit in a pool is the same size.", capOpt);
    const cap2 = words(root, "Your note stays in your browser, encrypted.", capOpt);

    L = { all, openDot, openRing, floor, drawFloor, poolLabel, edges, hashNodes, rootLabel, slots, coins, link, drawLink: k.drawable(link), noteG, cardRect, cardX, cardY, shackle, lockBody, lockFlash, noteText, brow, head, cap1, cap2 };
  },

  update(t, k) {
    const { tw, seg, ease, lerp, set, clamp, C } = k;

    // opening ripple from the point s2 handed over
    const op = tw(t, 0, 0.7, ease.outCubic);
    set(L.openDot, { r: (4 * (1 - tw(t, 0, 0.25))).toFixed(2), opacity: 1 - seg(t, 0.1, 0.25) });
    set(L.openRing, { r: (4 + 260 * op).toFixed(1), opacity: (0.7 * (1 - op)).toFixed(3) });

    // pool floor + label, gone when the coins rise
    const floorOut = tw(t, RISE - 0.2, 0.4, ease.inCubic);
    L.drawFloor(tw(t, 0.15, 0.6, ease.inOutCubic));
    set(L.poolLabel, { opacity: (tw(t, 0.45, 0.4) * (1 - floorOut)).toFixed(3) });
    L.floor.setAttribute("opacity", (1 - floorOut).toFixed(3));

    // coins: fall (accelerating) to land exactly on the cue, squash, settle; then rise into leaves
    L.coins.forEach((c, i) => {
      const land = LAND[i];
      const fall = seg(t, land - 0.42, land);
      let y = lerp(ROW_Y - 320, ROW_Y, ease.inCubic(fall));
      const after = t - land;
      let sx = 1, sy = 1;
      if (after >= 0) {
        const sq = Math.exp(-after * 14) * Math.cos(after * 30);
        sy = 1 - 0.1 * sq; sx = 1 + 0.06 * sq;
        y = ROW_Y + 4 * sq * (after < 0.25 ? 1 : 0);
        y += Math.sin(t * 1.6 + i * 0.9) * 2.5 * seg(t, land + 0.3, land + 0.8) * (1 - seg(t, RISE - 0.3, RISE)); // idle bob
      }
      const rp = ease.inOutCubic(seg(t, RISE - 0.12 + i * 0.03, RISE + 0.48 + i * 0.03));
      const x = lerp(ROW_X(i), LEAF_X(i), rp);
      y = lerp(y, LEAF_Y, rp);
      const sc = lerp(1, LEAF_S, rp);
      const fo = tw(t, land - 0.42, 0.18);
      c.g.setAttribute("transform", `translate(${x.toFixed(2)} ${y.toFixed(2)})`);
      c.g.setAttribute("opacity", fo.toFixed(3));
      c.body.setAttribute("transform", `scale(${(sx * sc).toFixed(4)} ${(sy * sc).toFixed(4)})`);
      c.body.style.filter = fall < 1 && fall > 0 ? `blur(${(2.5 * (1 - fall)).toFixed(2)}px)` : "none";
      set(c.u, { opacity: (1 - seg(rp, 0.1, 0.5)).toFixed(3) });
      set(c.v, { y: lerp(2, 9, rp).toFixed(2) });
      // landing ripple on the floor
      const r = tw(t, land, 0.6, ease.outCubic);
      set(c.ripple, { cx: ROW_X(i), cy: ROW_Y + 60, rx: (36 + 60 * r).toFixed(1), ry: (6 + 8 * r).toFixed(1), opacity: (t >= land ? 0.7 * (1 - r) : 0).toFixed(3) });
      // your leaf
      const h = i === PICK ? tw(t, 6.5, 0.4, ease.outBack) : 0;
      set(c.hi, { opacity: (clamp(h) * (0.6 + 0.25 * Math.sin(t * 3))).toFixed(3), r: (46 + 10 * h).toFixed(1) });
    });

    // empty leaf slots
    L.slots.forEach((el, i) => set(el, { opacity: (0.9 * tw(t, RISE + 0.2 + i * 0.06, 0.4)).toFixed(3) }));

    // tree levels: edges draw into each tick, parent nodes pop on it
    const hl = tw(t, 6.5, 0.5); // merkle path highlight
    L.edges.forEach((e) => {
      e.draw(tw(t, LV[e.l] - 0.32, 0.32, ease.inOutCubic));
      const o = e.onPath ? lerp(e.base, 1, hl) : lerp(e.base, e.base * 0.6, hl);
      set(e.el, { "stroke-opacity": o.toFixed(3), stroke: e.onPath && hl > 0 ? C.accentStrong : C.accent, "stroke-width": e.onPath ? lerp(1.5, 2.2, hl).toFixed(2) : 1.5 });
    });
    L.hashNodes.forEach((n) => {
      const p = seg(t, LV[n.l], LV[n.l] + 0.35);
      const s = clamp(ease.outBack(p, 2.4), 0, 1.4);
      let sc = s;
      if (n.isRoot) {
        const pulse = tw(t, ROOT, 0.15) * (1 - tw(t, ROOT + 0.15, 0.8, ease.outQuad));
        sc = s * (1 + 0.45 * pulse) * (1 + 0.04 * Math.sin(t * 2.4) * seg(t, ROOT, ROOT + 0.6));
        const b = tw(t, ROOT, 1.1, ease.outCubic);
        set(n.ring, { r: (15 + 75 * b).toFixed(1), opacity: (t >= ROOT ? 0.8 * (1 - b) : 0).toFixed(3) });
        set(n.halo, { opacity: (0.35 * seg(t, LV[2], LV[2] + 0.4) + 0.9 * pulse + 0.2 * seg(t, ROOT, ROOT + 0.5)).toFixed(3) });
      } else {
        set(n.core, { fill: n.onPath && hl > 0.5 ? C.accent : C.bg });
      }
      set(n.core, { transform: `scale(${sc.toFixed(3)})`, opacity: p > 0 ? 1 : 0 });
    });
    set(L.rootLabel, { opacity: tw(t, ROOT + 0.1, 0.5).toFixed(3) });

    // note card slides out from your leaf, the lock clicks shut on the cue
    L.drawLink(tw(t, 6.6, 0.3, ease.outCubic));
    const cp = tw(t, 6.7, 0.5, ease.outExpo);
    const lx = lerp(L.cardX + 150 - 60, L.cardX, cp), ly = lerp(L.cardY - 50, L.cardY, cp);
    L.noteG.setAttribute("transform", `translate(${lx.toFixed(2)} ${ly.toFixed(2)}) scale(${lerp(0.9, 1, cp).toFixed(3)})`);
    L.noteG.setAttribute("opacity", tw(t, 6.7, 0.3).toFixed(3));
    const note = "yarrownote-v1-3xQf…h7Lp";
    L.noteText.textContent = k.typed(note, seg(t, 6.8, 7.12));
    const shut = ease.inCubic(seg(t, LOCK - 0.12, LOCK));
    const bounce = t >= LOCK ? -2 * Math.exp(-(t - LOCK) * 18) * Math.sin((t - LOCK) * 40) : 0;
    set(L.shackle, { transform: `translate(0 ${(lerp(-7, 0, shut) + bounce).toFixed(2)})`, stroke: t >= LOCK ? C.accent : C.muted });
    set(L.lockBody, { fill: t >= LOCK ? C.accent : C.muted });
    const fl = tw(t, LOCK, 0.6, ease.outCubic);
    set(L.lockFlash, { r: (18 + 26 * fl).toFixed(1), opacity: (t >= LOCK ? 0.8 * (1 - fl) : 0).toFixed(3) });
    const cf = t >= LOCK ? 1 - tw(t, LOCK, 0.9, ease.outQuad) : 0;
    set(L.cardRect, { stroke: cf > 0.02 ? C.accent : C.lineStrong, "stroke-opacity": (cf > 0.02 ? 0.4 + 0.6 * cf : 1).toFixed(3) });

    // text
    const out = tw(t, EXIT - 0.05, 0.55, ease.inCubic);
    L.brow.style.opacity = (tw(t, 0.05, 0.4) * (1 - out)).toFixed(3);
    L.head.update(t - 0.12, out);
    L.cap1.update(t - 2.9, tw(t, 6.3, 0.4, ease.inCubic));
    L.cap2.update(t - 7.35, out);

    // exit: lift and blur away with the whoosh
    L.all.setAttribute("transform", `translate(0 ${(-60 * out).toFixed(2)})`);
    L.all.setAttribute("opacity", (1 - out).toFixed(3));
    L.all.style.filter = out > 0 ? `blur(${(out * 12).toFixed(2)}px)` : "none";
  },
};
