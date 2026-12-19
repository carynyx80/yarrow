// s2 — The trail. Global 7.2–14.4 (local 0–7.2).
// Beats (local): node ticks 0.3/0.6/0.9/1.2/1.5 · pulse reaches A/B/C/D at 2.4/3.0/3.6/4.2
// · caption + soft hit 4.8 · collapse whoosh 6.3 → single point at centre.
let L;
const CX = 960, CY = 560;
// hand-placed constellation; 0–3 are the traced path A → B → C → D
const NODES = [
  [300, 640], [700, 440], [1140, 620], [1590, 410],
  [210, 430], [480, 350], [560, 730], [880, 320], [930, 770],
  [1020, 430], [1330, 760], [1360, 330], [1700, 640], [1480, 620],
];
const PATH = [[0, 1], [1, 2], [2, 3]];
const EDGES = [
  [4, 0], [4, 5], [5, 1], [0, 6], [6, 1], [6, 8], [5, 7], [7, 1], [7, 9], [9, 2],
  [9, 11], [8, 2], [8, 10], [10, 13], [13, 2], [11, 3], [13, 3], [12, 3], [13, 12],
];
const TICKS = [0.3, 0.6, 0.9, 1.2, 1.5];
const ARRIVE = [2.4, 3.0, 3.6, 4.2];
const CAPTION = 4.8, COLLAPSE = 6.3;

export default {
  async mount(root, k) {
    const { svg, layer, words, C, rng } = k;
    const s = layer(root);
    const defs = svg("defs", {}, s);
    const rg = svg("radialGradient", { id: "s2glow" }, defs);
    svg("stop", { offset: "0", "stop-color": C.accentStrong, "stop-opacity": 0.75 }, rg);
    svg("stop", { offset: "0.35", "stop-color": C.accent, "stop-opacity": 0.22 }, rg);
    svg("stop", { offset: "1", "stop-color": C.accent, "stop-opacity": 0 }, rg);

    const all = svg("g", {}, s);
    const edgeG = svg("g", {}, all);
    const trailG = svg("g", {}, all);
    const nodeG = svg("g", {}, all);

    // appearance time per node: sweep left → right, grouped onto the five ticks
    const order = NODES.map((_, i) => i).sort((a, b) => NODES[a][0] - NODES[b][0]);
    const appear = new Array(NODES.length);
    const sizes = [3, 3, 3, 3, 2];
    let o = 0;
    sizes.forEach((n, g) => { for (let j = 0; j < n; j++) appear[order[o++]] = TICKS[g] + j * 0.06; });

    const r = rng(7);
    const hex = () => "0123456789abcdef"[Math.floor(r() * 16)];
    const addr = (i) => (i === 0 ? "0x3f…a1" : `0x${hex()}${hex()}…${hex()}${hex()}`);
    const ph = NODES.map(() => r() * Math.PI * 2);

    const mkEdge = ([a, b], parent, attrs) => {
      // draw from the node that appeared first
      const [p, q] = appear[a] <= appear[b] ? [a, b] : [b, a];
      const el = svg("line", { stroke: C.lineStrong, "stroke-width": 1.5, "stroke-linecap": "round", ...attrs }, parent);
      return { p, q, el, draw: k.drawable(el), start: Math.max(appear[a], appear[b]) + 0.12 };
    };
    const edges = [...PATH, ...EDGES].map((e) => mkEdge(e, edgeG, {}));
    const trails = PATH.map((e, i) => {
      const glow = svg("line", { stroke: C.accent, "stroke-width": 8, "stroke-linecap": "round", "stroke-opacity": 0.14 }, trailG);
      const line = svg("line", { stroke: C.accent, "stroke-width": 2, "stroke-linecap": "round" }, trailG);
      return { a: e[0], b: e[1], glow, line, dg: k.drawable(glow), dl: k.drawable(line) };
    });

    const nodes = NODES.map(([x, y], i) => {
      const g = svg("g", {}, nodeG);
      const halo = svg("circle", { r: 46, fill: "url(#s2glow)", opacity: 0 }, g);
      const burst = svg("circle", { r: 10, fill: "none", stroke: C.accent, "stroke-width": 1.5, opacity: 0 }, g);
      const core = svg("g", {}, g);
      const ring = svg("circle", { r: 11, fill: "none", stroke: C.lineStrong, "stroke-width": 1.5 }, core);
      const dot = svg("circle", { r: 5, fill: C.muted }, core);
      const label = k.stext(g, addr(i), { x: 0, y: 40, size: 18, font: k.F.mono, color: C.faint, anchor: "middle", weight: 500, ls: 0.5 });
      return { x, y, g, halo, burst, core, ring, dot, label, appear: appear[i], ph: ph[i], path: i <= 3 };
    });

    const pulseG = svg("g", { opacity: 0 }, all);
    const pulseHalo = svg("circle", { r: 54, fill: "url(#s2glow)" }, pulseG);
    const pulseDot = svg("circle", { r: 7, fill: C.accentStrong }, pulseG);

    const point = svg("g", { opacity: 0 }, s);
    const pointHalo = svg("circle", { cx: CX, cy: CY, r: 70, fill: "url(#s2glow)" }, point);
    const pointDot = svg("circle", { cx: CX, cy: CY, r: 6, fill: C.accentStrong }, point);

    const head = words(root, "On-chain, every payment leaves a trail.", { x: 96, y: 150, size: 88, italicWords: ["trail"] });
    const cap = words(root, "Anyone can follow it.", { x: 96, y: 860, size: 34, font: k.F.ui, color: C.muted, letterSpacing: "0", stagger: 0.04 });
    L = { all, nodes, edges, trails, pulseG, pulseHalo, pulseDot, point, pointHalo, pointDot, head, cap };
  },

  update(t, k) {
    const { tw, seg, ease, lerp, set, clamp, C } = k;
    // collapse: slight outward breath, then everything rushes to the centre
    const breath = tw(t, COLLAPSE - 0.35, 0.35, ease.outCubic) * (1 - seg(t, COLLAPSE, COLLAPSE + 0.2));
    const col = tw(t, COLLAPSE, 0.55, ease.inExpo);
    const dim = 1 - 0.62 * tw(t, CAPTION, 0.5) * (1 - col);

    // node positions (with slow drift)
    const pos = L.nodes.map((n) => {
      const dx = Math.sin(t * 0.55 + n.ph) * 4, dy = Math.cos(t * 0.45 + n.ph * 1.3) * 3;
      const bx = n.x + dx + (n.x - CX) * 0.03 * breath, by = n.y + dy + (n.y - CY) * 0.03 * breath;
      return [lerp(bx, CX, col), lerp(by, CY, col)];
    });

    // lit state per path node
    const lit = (i) => (i <= 3 ? seg(t, ARRIVE[i], ARRIVE[i] + 0.001) : 0);

    L.nodes.forEach((n, i) => {
      const [x, y] = pos[i];
      const p = seg(t, n.appear, n.appear + 0.42);
      const sc = clamp(ease.outBack(p, 2.6), 0, 1.4) * lerp(1, 0.45, col);
      set(n.g, { transform: `translate(${x.toFixed(2)} ${y.toFixed(2)})`, opacity: (p > 0 ? 1 : 0) * (1 - seg(t, COLLAPSE + 0.45, COLLAPSE + 0.6)) });
      set(n.core, { transform: `scale(${sc.toFixed(3)})` });
      const on = lit(i);
      const nd = n.path && on ? 1 : dim;
      set(n.dot, { fill: on ? C.accentStrong : C.muted, r: on ? 6 : 5, opacity: nd });
      set(n.ring, { stroke: on ? C.accent : C.lineStrong, opacity: nd });
      // the lit halo breathes gently, flashes at the caption beat
      const flash = n.path ? tw(t, CAPTION, 0.12) * (1 - tw(t, CAPTION + 0.12, 0.9, ease.outQuad)) : 0;
      const hb = on ? 0.55 + 0.12 * Math.sin(t * 2.2 + i) + 0.5 * flash : 0;
      const pop = on ? 1 - tw(t, ARRIVE[i], 0.5) : 0; // stronger at arrival
      set(n.halo, { opacity: clamp((hb + pop * 0.5) * (1 - col)).toFixed(3), r: (46 + 14 * pop).toFixed(1) });
      if (n.path && t >= ARRIVE[i]) {
        const b = tw(t, ARRIVE[i], 0.7, ease.outCubic);
        set(n.burst, { r: (10 + 40 * b).toFixed(1), opacity: (0.9 * (1 - b)).toFixed(3) });
      } else set(n.burst, { opacity: 0 });
      const lp = tw(t, n.appear + 0.08, 0.4);
      set(n.label, { fill: on ? C.accent : C.faint, opacity: (lp * (on ? 1 : dim) * (1 - seg(t, COLLAPSE - 0.15, COLLAPSE + 0.15))).toFixed(3), y: (40 + 8 * (1 - lp)).toFixed(1) });
    });

    // faint network edges
    L.edges.forEach((e, i) => {
      const [x1, y1] = pos[e.p], [x2, y2] = pos[e.q];
      set(e.el, { x1, y1, x2, y2, opacity: (i < 3 ? 1 : dim) * (1 - seg(t, COLLAPSE + 0.4, COLLAPSE + 0.55)) });
      e.draw(tw(t, e.start, 0.55, ease.inOutCubic));
    });

    // the travelling pulse
    let px = pos[0][0], py = pos[0][1], pv = 0;
    if (t < ARRIVE[0]) {
      pv = tw(t, ARRIVE[0] - 0.45, 0.45, ease.inCubic);
    } else if (t < ARRIVE[3]) {
      const i = t < ARRIVE[1] ? 0 : t < ARRIVE[2] ? 1 : 2;
      const q = ease.inOutCubic(seg(t, ARRIVE[i] + 0.06, ARRIVE[i + 1]));
      px = lerp(pos[i][0], pos[i + 1][0], q); py = lerp(pos[i][1], pos[i + 1][1], q); pv = 1;
    } else {
      px = pos[3][0]; py = pos[3][1]; pv = 1 - tw(t, ARRIVE[3], 0.45);
    }
    set(L.pulseG, { opacity: pv.toFixed(3), transform: `translate(${px.toFixed(2)} ${py.toFixed(2)})` });
    set(L.pulseHalo, { r: (40 + 14 * Math.sin(t * 9)).toFixed(1) });

    // lit trail stays behind the pulse
    const flash = tw(t, CAPTION, 0.12) * (1 - tw(t, CAPTION + 0.12, 0.9, ease.outQuad));
    L.trails.forEach((tr, i) => {
      const [x1, y1] = pos[tr.a], [x2, y2] = pos[tr.b];
      const q = ease.inOutCubic(seg(t, ARRIVE[i] + 0.06, ARRIVE[i + 1]));
      const o = 1 - seg(t, COLLAPSE + 0.4, COLLAPSE + 0.55);
      set(tr.line, { x1, y1, x2, y2, opacity: o });
      set(tr.glow, { x1, y1, x2, y2, opacity: o, "stroke-opacity": (0.14 + 0.3 * flash).toFixed(3) });
      tr.dl(q); tr.dg(q);
    });

    // the single point everything collapses into (handed to s3)
    const pt = seg(t, COLLAPSE + 0.38, COLLAPSE + 0.55);
    const settle = tw(t, COLLAPSE + 0.55, 0.35, ease.outCubic);
    set(L.point, { opacity: pt.toFixed(3) });
    set(L.pointDot, { r: lerp(9, 4, settle).toFixed(2) });
    set(L.pointHalo, { r: lerp(120, 28, settle).toFixed(1), opacity: lerp(1, 0.5, settle).toFixed(3) });

    // text
    const out = tw(t, COLLAPSE - 0.1, 0.5, ease.inCubic);
    L.head.update(t - 0.15, out);
    L.cap.update(t - CAPTION, out);
  },
};
