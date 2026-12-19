// s2 — The problem (6.0–14.0). A public wallet pays out; every payment draws a line and a node until the
// graph spreads across the frame. A focus bracket follows the trail hop by hop. The graph collapses into a
// single coral point at the centre (hand-off to s3). Local time t = seconds since scene start.
let L;

const CX = 960, CY = 610;           // wallet card centre
const PX = 960, PY = 540;           // hand-off point (frame centre)
const BOUNDS = { x0: -60, x1: 1980, y0: 395, y1: 1010 };
const yMin = (x) => (x > 1360 ? 250 : x > 1290 ? 330 : 395); // keep clear of the headline

export default {
  async mount(root, k) {
    const { svg, layer, glass, words, eyebrow, div, C, F, rng, drawable } = k;
    const s = layer(root);
    const defs = svg("defs", {}, s);
    const tg = svg("linearGradient", { id: "s2-tile", x1: 0, y1: 0, x2: 1, y2: 1 }, defs);
    svg("stop", { offset: 0, "stop-color": "#FF8585" }, tg);
    svg("stop", { offset: 1, "stop-color": "#E5484D" }, tg);
    const lg = svg("radialGradient", { id: "s2-dot" }, defs);
    svg("stop", { offset: 0, "stop-color": "#FF6363", "stop-opacity": 0.9 }, lg);
    svg("stop", { offset: 0.35, "stop-color": "#FF6363", "stop-opacity": 0.35 }, lg);
    svg("stop", { offset: 1, "stop-color": "#FF6363", "stop-opacity": 0 }, lg);

    const all = svg("g", {}, s);
    const cam = svg("g", {}, all);
    const glow = svg("ellipse", { cx: CX, cy: CY, rx: 520, ry: 380, fill: "url(#coralFade)", opacity: 0 }, cam);
    const gEdges = svg("g", {}, cam);
    const gTrail = svg("g", {}, cam);
    const gNodes = svg("g", {}, cam);
    const gPackets = svg("g", {}, cam);

    // ---------- graph layout (deterministic) ----------
    const R = rng(2207);
    const chipW = 204, chipH = 48;
    const nodes = [{ x: CX, y: CY, gen: 0 }];
    const gen1 = [
      { x: 540, y: 470, addr: "0x3b9e…e14a", amt: 250 },
      { x: 1385, y: 468, addr: "0x9c1e…4b07", amt: 1000 },
      { x: 575, y: 772, addr: "0x51d0…a2f3", amt: 500 },
      { x: 1360, y: 778, addr: "0xc7a2…19de", amt: 75 },
    ];
    const blocked = (x, y, pad) => {
      if (Math.abs(x - CX) < 200 + pad && Math.abs(y - CY) < 64 + pad) return true; // card
      for (const g of gen1) if (Math.abs(x - g.x) < chipW / 2 + pad && Math.abs(y - g.y) < chipH / 2 + pad) return true;
      if (x > 520 && x < 1400 && y > 850) return true; // caption
      if (x < 430 && y > 950) return true; // chapter label
      return false;
    };
    gen1.forEach((g, i) => nodes.push({ ...g, gen: 1, parent: 0, i }));
    const place = (parent, dist, spread, minD) => {
      const p = nodes[parent];
      const base = Math.atan2((p.y - CY) * 2.1, p.x - CX);
      let best = null;
      for (let tries = 0; tries < 80; tries++) {
        const a = base + (R() * 2 - 1) * spread;
        const d = dist * (0.8 + R() * 0.45);
        const x = p.x + Math.cos(a) * d, y = p.y + Math.sin(a) * d * 0.62;
        if (x < BOUNDS.x0 || x > BOUNDS.x1 || y < yMin(x) || y > BOUNDS.y1) continue;
        if (blocked(x, y, 26)) continue;
        if (nodes.some((n) => Math.hypot(n.x - x, n.y - y) < minD)) continue;
        best = { x, y }; break;
      }
      return best;
    };
    const firstGen2 = nodes.length;
    for (let i = 1; i <= 4; i++) for (let j = 0; j < 2; j++) { const q = place(i, 320, 1.0, 112); if (q) nodes.push({ ...q, gen: 2, parent: i }); }
    const firstGen3 = nodes.length;
    for (let i = firstGen2; i < firstGen3; i++) for (let j = 0; j < 2; j++) { const q = place(i, 230, 1.25, 84); if (q) nodes.push({ ...q, gen: 3, parent: i }); }
    const firstGen4 = nodes.length;
    for (let i = firstGen3; i < firstGen4; i++) { const q = place(i, 170, 1.5, 60); if (q) nodes.push({ ...q, gen: 4, parent: i }); }

    // trail: wallet -> 0x9c1e (gen1 #2) -> its first child -> that child's first child
    const far = (pi) => { let b = -1, bd = -Infinity; nodes.forEach((n, i) => { if (n.parent === pi) { const d = Math.hypot(n.x - nodes[pi].x, n.y - nodes[pi].y) + (n.y > 330 ? 60 : 0) - (n.x > 1720 || n.x < 200 || n.y > 880 ? 1000 : 0); if (d > bd) { bd = d; b = i; } } }); return b; };
    const t1 = 2;
    let t2 = far(t1), t3 = far(t2), bestS = -Infinity;
    const ok = (n) => n.x > 260 && n.x < 1680 && n.y > yMin(n.x) + 50 && n.y < 850;
    nodes.forEach((c, ci) => { if (c.parent !== t1 || !ok(c)) return;
      nodes.forEach((g, gi) => { if (g.parent !== ci || !ok(g)) return;
        const sc = Math.hypot(c.x - nodes[t1].x, c.y - nodes[t1].y) + Math.hypot(g.x - c.x, g.y - c.y);
        if (sc > bestS) { bestS = sc; t2 = ci; t3 = gi; } }); });
    if (!ok(nodes[t3])) Object.assign(nodes[t3], { x: Math.min(1690, nodes[t2].x + 40), y: Math.min(840, nodes[t2].y + 230) }); // keep the trail's end in frame
    const trail = [0, t1, t2, t3];

    // timing per node (edge start, draw duration)
    nodes.forEach((n, i) => {
      if (n.gen === 1) { n.ts = 1.1 + 0.25 * n.i; n.td = 0.4; }
      if (n.gen === 2) { n.ts = 2.2 + 0.105 * (i - firstGen2); n.td = 0.4; }
      if (n.gen === 3) { n.ts = 2.8 + 0.05 * (i - firstGen3); n.td = 0.34; }
      if (n.gen === 4) { n.ts = 3.3 + 0.032 * (i - firstGen4); n.td = 0.3; }
    });

    // ---------- edges ----------
    const edge = (a, b, flip) => {
      const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
      const c = 0.14 * len * (flip ? -1 : 1);
      const mx = (a.x + b.x) / 2 - (dy / len) * c, my = (a.y + b.y) / 2 + (dx / len) * c;
      return `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
    };
    nodes.forEach((n, i) => {
      if (!i) return;
      const d = edge(nodes[n.parent], n, i % 2 === 0);
      const w = [0, 1.8, 1.5, 1.2, 1][n.gen];
      n.path = svg("path", { d, fill: "none", stroke: "#FFFFFF", "stroke-opacity": [0, 0.3, 0.24, 0.18, 0.13][n.gen], "stroke-width": w, "stroke-linecap": "round" }, gEdges);
      n.draw = drawable(n.path);
      n.len = n.path.getTotalLength();
      n.pk = svg("circle", { r: n.gen === 1 ? 16 : 11, fill: "url(#s2-dot)", opacity: 0 }, gPackets);
      n.pkc = svg("circle", { r: n.gen === 1 ? 3.6 : 2.6, fill: "#FFD0D0", opacity: 0 }, gPackets);
    });
    // coral trail overlays
    const trailPaths = trail.slice(1).map((ni) => {
      const p = svg("path", { d: nodes[ni].path.getAttribute("d"), fill: "none", stroke: C.accent, "stroke-width": 2.6, "stroke-linecap": "round" }, gTrail);
      const halo = svg("path", { d: nodes[ni].path.getAttribute("d"), fill: "none", stroke: C.accent, "stroke-opacity": 0.22, "stroke-width": 9, "stroke-linecap": "round" }, gTrail);
      gTrail.insertBefore(halo, p);
      return { draw: drawable(p), drawH: drawable(halo) };
    });

    // ---------- nodes ----------
    nodes.forEach((n, i) => {
      if (n.gen === 0) return;
      const g = svg("g", {}, gNodes);
      n.g = g;
      if (n.gen === 1) {
        glass(g, { x: n.x - chipW / 2, y: n.y - chipH / 2, w: chipW, h: chipH, r: 24 });
        n.ring = svg("rect", { x: n.x - chipW / 2, y: n.y - chipH / 2, width: chipW, height: chipH, rx: 24, fill: "none", stroke: C.accent, "stroke-width": 1.6, opacity: 0 }, g);
        n.dot = svg("circle", { cx: n.x - chipW / 2 + 24, cy: n.y, r: 5.5, fill: C.faint }, g);
        const tx = svg("text", { x: n.x - chipW / 2 + 40, y: n.y + 7.5, "font-family": F.mono, "font-size": 22, "font-weight": 500, fill: C.text }, g);
        tx.textContent = n.addr;
        // amount chip that rides the edge (illustrative)
        n.amt = svg("text", { "font-family": F.mono, "font-size": 22, "font-weight": 600, fill: C.accentStrong, "text-anchor": "middle", opacity: 0 }, gPackets);
        n.amt.textContent = `${gen1[n.i].amt.toLocaleString("en-US")} USDG`;
      } else {
        const r = [0, 0, 8, 5.5, 3.6][n.gen];
        n.halo = svg("circle", { cx: n.x, cy: n.y, r: r + 9, fill: "none", stroke: "#FFFFFF", "stroke-opacity": 0.1, "stroke-width": 1.2 }, g);
        n.dot = svg("circle", { cx: n.x, cy: n.y, r, fill: ["", "", "#D4D4D8", "#8A8A90", "#5E5E64"][n.gen] }, g);
      }
    });

    // ---------- wallet card ----------
    const cardG = svg("g", {}, cam);
    glass(cardG, { x: CX - 200, y: CY - 64, w: 400, h: 128, r: 26 });
    svg("rect", { x: CX - 176, y: CY - 32, width: 64, height: 64, rx: 16, fill: "url(#s2-tile)" }, cardG);
    svg("rect", { x: CX - 176.5, y: CY - 32.5, width: 65, height: 65, rx: 16.5, fill: "none", stroke: "rgba(255,255,255,.25)", "stroke-width": 1 }, cardG);
    // wallet glyph
    svg("rect", { x: CX - 160, y: CY - 14, width: 32, height: 26, rx: 6, fill: "none", stroke: "#FFFFFF", "stroke-width": 2.6 }, cardG);
    svg("path", { d: `M ${CX - 157} ${CY - 14} L ${CX - 136} ${CY - 21} L ${CX - 134} ${CY - 14}`, fill: "none", stroke: "#FFFFFF", "stroke-width": 2.6, "stroke-linejoin": "round" }, cardG);
    svg("circle", { cx: CX - 136, cy: CY - 1, r: 2.8, fill: "#FFFFFF" }, cardG);
    const addr = svg("text", { x: CX - 92, y: CY - 6, "font-family": F.mono, "font-size": 27, "font-weight": 600, fill: C.text }, cardG);
    addr.textContent = "0x7a3f…91c2";
    const bal = svg("text", { x: CX - 92, y: CY + 30, "font-family": F.ui, "font-size": 25, "font-weight": 500, fill: C.muted }, cardG);
    // "public" status dot
    const pub = svg("g", {}, cardG);
    svg("circle", { cx: CX + 168, cy: CY - 34, r: 5, fill: C.accent }, pub);
    const pubHalo = svg("circle", { cx: CX + 168, cy: CY - 34, r: 5, fill: "none", stroke: C.accent, "stroke-width": 1.5 }, pub);

    // ---------- focus bracket (the scanning lens) ----------
    const lens = svg("g", {}, cam);
    const lensGlow = svg("ellipse", { rx: 160, ry: 110, fill: "url(#coralFade)" }, lens);
    const lensFill = svg("rect", { rx: 14, fill: C.accent, "fill-opacity": 0.07, stroke: C.accent, "stroke-opacity": 0.25, "stroke-width": 1 }, lens);
    const corners = [0, 1, 2, 3].map(() => svg("path", { fill: "none", stroke: C.accent, "stroke-width": 3.2, "stroke-linecap": "round", "stroke-linejoin": "round" }, lens));
    const lensBox = (n) => n.gen === 0 ? { x: CX, y: CY, w: 432, h: 160 } : n.gen === 1 ? { x: n.x, y: n.y, w: chipW + 28, h: chipH + 28 } : { x: n.x, y: n.y, w: 62, h: 62 };
    const targets = trail.map((i) => lensBox(nodes[i]));

    // address tags revealed by the lens on unnamed nodes
    const tagAddrs = { [t2]: "0xe41d…07aa", [t3]: "0x58c2…b3f9" };
    const tags = [t2, t3].map((ni) => {
      const n = nodes[ni];
      const g = svg("g", {}, cam);
      const w = 186, h = 40;
      const par = nodes[n.parent], ch = nodes.find((m) => m.parent === ni && ni === t2 && nodes.indexOf(m) === t3);
      let vx = (n.x - par.x) / Math.hypot(n.x - par.x, n.y - par.y), vy = (n.y - par.y) / Math.hypot(n.x - par.x, n.y - par.y);
      if (ch) { const d = Math.hypot(n.x - ch.x, n.y - ch.y); vx += (n.x - ch.x) / d; vy += (n.y - ch.y) / d; }
      const vl = Math.hypot(vx, vy) || 1; vx /= vl; vy /= vl;
      const tx = Math.min(1824 - w / 2, Math.max(96 + w / 2, n.x + vx * 120));
      const ty = Math.max(yMin(tx) - 40, n.y + vy * 66);
      svg("rect", { x: tx - w / 2, y: ty - h / 2, width: w, height: h, rx: 10, fill: "#151517", stroke: C.accent, "stroke-opacity": 0.55, "stroke-width": 1.2 }, g);
      const t = svg("text", { x: tx, y: ty + 7.5, "text-anchor": "middle", "font-family": F.mono, "font-size": 22, "font-weight": 500, fill: C.text }, g);
      t.textContent = tagAddrs[ni];
      return { g, ox: tx, oy: ty };
    });

    // ---------- hand-off point ----------
    const point = svg("g", {}, s);
    const pGlow = svg("circle", { cx: PX, cy: PY, r: 90, fill: "url(#s2-dot)", opacity: 0 }, point);
    const pRing = svg("circle", { cx: PX, cy: PY, r: 14, fill: "none", stroke: C.accent, "stroke-width": 1.6, opacity: 0 }, point);
    const pCore = svg("circle", { cx: PX, cy: PY, r: 0, fill: C.accent }, point);

    // ---------- text ----------
    const eb = eyebrow(root, "The problem", { x: 96, y: 104 });
    const head = words(root, "On a public chain, every payment is a trail.", { x: 96, y: 146, size: 84, weight: 700, maxWidth: 1300, stagger: 0.06, accentWords: ["trail"] });
    const cap = words(root, "Anyone can follow it. Forever.", { x: 960, y: 884, size: 40, weight: 500, color: C.muted, align: "center", maxWidth: 1400, letterSpacing: "-0.01em", stagger: 0.08 });
    const capLast = cap.box.lastChild; capLast.style.color = C.text;

    L = { all, cam, glow, nodes, trail, trailPaths, cardG, bal, pubHalo, lens, lensGlow, lensFill, corners, targets, tags, point, pGlow, pRing, pCore, eb, head, cap, gen1 };
  },

  update(t, k) {
    const { tw, seg, ease, set, place, lerp, clamp } = k;
    const { nodes } = L;

    // ---------- camera: starts close on the wallet, pulls back as the graph spreads; then collapses ----------
    const pull = tw(t, 0.3, 4.2, ease.inOutCubic);
    const zs = lerp(1.32, 1.0, pull);
    const col = tw(t, 6.25, 0.75, ease.inExpo);         // collapse into the centre point
    const sc = zs * (1 - 0.985 * col);
    const fx = lerp(CX, PX, col), fy = lerp(CY, PY, col);
    L.cam.setAttribute("transform", `translate(${fx.toFixed(2)} ${fy.toFixed(2)}) scale(${sc.toFixed(4)}) translate(${-CX} ${-CY})`);
    const dimEnd = tw(t, 6.0, 0.6, ease.inCubic);
    L.cam.setAttribute("opacity", (1 - 0.55 * dimEnd - 0.45 * col).toFixed(3));
    L.cam.style.filter = col > 0.02 ? `blur(${(col * 6).toFixed(2)}px)` : "none";

    set(L.glow, { opacity: (0.55 * tw(t, 0.5, 1.0) * (1 - 0.5 * tw(t, 2.5, 1.5))).toFixed(3) });

    // ---------- wallet card lands ----------
    const land = tw(t, 0.45, 0.8, (p) => ease.spring(p, 9, 6));
    place(L.cardG, { s: 0.82 + 0.18 * land, o: tw(t, 0.45, 0.25), ox: CX, oy: CY, y: 14 * (1 - land) });
    let bal = 12480;
    L.gen1.forEach((g, i) => { if (t >= 1.1 + 0.25 * i) bal -= g.amt; });
    L.bal.textContent = `${bal.toLocaleString("en-US")} USDG`;
    const ph = (t * 0.9) % 1;
    set(L.pubHalo, { r: (5 + ph * 12).toFixed(2), opacity: ((1 - ph) * 0.8 * tw(t, 0.8, 0.3)).toFixed(3) });

    // ---------- graph growth ----------
    const scanDim = tw(t, 3.6, 0.6) * (1 - tw(t, 6.0, 0.3));  // non-trail parts dim while the lens works
    const onTrail = new Set(L.trail);
    nodes.forEach((n, i) => {
      if (!i) return;
      const p = seg(t, n.ts, n.ts + n.td);
      const pe = ease.inOutCubic(p);
      n.draw(pe);
      const dimmed = onTrail.has(i) ? 1 : 1 - 0.45 * scanDim;
      n.path.setAttribute("opacity", dimmed.toFixed(3));
      // packet on the leading edge
      const vis = p > 0 && p < 1 ? 1 : p >= 1 ? 1 - seg(t, n.ts + n.td, n.ts + n.td + 0.25) : 0;
      if (vis > 0.001) {
        const pt = n.path.getPointAtLength(pe * n.len);
        set(n.pk, { cx: pt.x.toFixed(1), cy: pt.y.toFixed(1), opacity: vis.toFixed(3) });
        set(n.pkc, { cx: pt.x.toFixed(1), cy: pt.y.toFixed(1), opacity: vis.toFixed(3) });
      } else { n.pk.setAttribute("opacity", 0); n.pkc.setAttribute("opacity", 0); }
      // node appears on arrival
      const arr = n.ts + n.td;
      const pop = tw(t, arr - 0.04, 0.45, (q) => ease.outBack(q, 2.2));
      const o = tw(t, arr - 0.04, 0.15);
      place(n.g, { s: 0.6 + 0.4 * pop, o: o * dimmed, ox: n.x, oy: n.y });
      if (n.gen === 1) {
        // amount label rides the edge midpoint and lifts away
        const ap = seg(t, n.ts, n.ts + 0.9);
        const ao = Math.min(tw(t, n.ts, 0.15), 1 - tw(t, n.ts + 0.6, 0.35));
        const mid = n.path.getPointAtLength(n.len * 0.62);
        const dn = n.y > CY ? 1 : -1;
        set(n.amt, { x: mid.x.toFixed(1), y: (mid.y + dn * (n.y > CY ? 34 : 16) + dn * 16 * ap).toFixed(1), opacity: (ao * (1 - scanDim)).toFixed(3) });
      }
    });

    // ---------- lens follows the trail: wallet (3.75) -> 4.5 -> 5.0 -> 5.5 ----------
    const arrivals = [3.75, 4.25, 4.75, 5.25];
    const lensIn = tw(t, 3.5, 0.3, ease.outCubic);
    let box = L.targets[0];
    for (let h = 1; h < L.targets.length; h++) {
      const q = tw(t, arrivals[h] - 0.38, 0.38, ease.inOutCubic);
      if (q > 0) {
        const a = L.targets[h - 1], b = L.targets[h];
        // travel with a slight overshoot settle
        const sq = q < 1 ? q : 1;
        box = { x: lerp(a.x, b.x, sq), y: lerp(a.y, b.y, sq), w: lerp(a.w, b.w, sq), h: lerp(a.h, b.h, sq) };
      }
      // trail overlay draws with the hop
      const dp = tw(t, arrivals[h] - 0.38, 0.38, ease.inOutCubic);
      L.trailPaths[h - 1].draw(dp); L.trailPaths[h - 1].drawH(dp);
    }
    // little squeeze at each arrival, and on appearance the bracket closes in from wider
    let snap = 0;
    for (const a of arrivals) snap = Math.max(snap, 1 - seg(t, a, a + 0.25));
    const open = (1 - lensIn) * 60 + snap * 10 * (t > arrivals[0] ? 1 : 0);
    const bw = box.w + open, bh = box.h + open;
    const x0 = box.x - bw / 2, y0 = box.y - bh / 2, x1 = box.x + bw / 2, y1 = box.y + bh / 2;
    const cl = Math.min(30, bw * 0.3, bh * 0.3);
    set(L.corners[0], { d: `M ${x0} ${y0 + cl} V ${y0 + 6} Q ${x0} ${y0} ${x0 + 6} ${y0} H ${x0 + cl}` });
    set(L.corners[1], { d: `M ${x1 - cl} ${y0} H ${x1 - 6} Q ${x1} ${y0} ${x1} ${y0 + 6} V ${y0 + cl}` });
    set(L.corners[2], { d: `M ${x1} ${y1 - cl} V ${y1 - 6} Q ${x1} ${y1} ${x1 - 6} ${y1} H ${x1 - cl}` });
    set(L.corners[3], { d: `M ${x0 + cl} ${y1} H ${x0 + 6} Q ${x0} ${y1} ${x0} ${y1 - 6} V ${y1 - cl}` });
    set(L.lensFill, { x: x0 + 6, y: y0 + 6, width: Math.max(0, bw - 12), height: Math.max(0, bh - 12) });
    set(L.lensGlow, { cx: box.x, cy: box.y, rx: (bw * 0.5 + 90).toFixed(1), ry: (bh * 0.5 + 70).toFixed(1), opacity: (0.75 + 0.25 * snap).toFixed(3) });
    L.lens.setAttribute("opacity", (lensIn * (1 - tw(t, 6.05, 0.3))).toFixed(3));

    // trail nodes light up coral when the lens lands
    const lit = (h) => tw(t, arrivals[h] - 0.05, 0.2);
    const n1 = nodes[L.trail[1]];
    set(n1.ring, { opacity: lit(1).toFixed(3) });
    set(n1.dot, { fill: lit(1) > 0.5 ? k.C.accent : k.C.faint });
    [2, 3].forEach((h) => {
      const n = nodes[L.trail[h]], v = lit(h);
      set(n.dot, { fill: v > 0.5 ? k.C.accent : ["", "", "#D4D4D8", "#8A8A90", "#5E5E64"][n.gen] });
      set(n.halo, { stroke: v > 0.5 ? k.C.accent : "#FFFFFF", "stroke-opacity": (0.1 + 0.5 * v).toFixed(3) });
      const tag = L.tags[h - 2];
      const tp = tw(t, arrivals[h], 0.4, (q) => ease.outBack(q, 1.8));
      place(tag.g, { s: 0.85 + 0.15 * tp, o: tw(t, arrivals[h], 0.2), ox: tag.ox, oy: tag.oy });
    });

    // ---------- coral point (hand-off) ----------
    const pIn = tw(t, 6.75, 0.35, (q) => ease.outBack(q, 2.4));
    const pOut = tw(t, 7.55, 0.4, ease.inCubic);
    set(L.pCore, { r: (9 * pIn * (1 - 0.3 * pOut)).toFixed(2), opacity: (1 - pOut).toFixed(3) });
    set(L.pGlow, { opacity: (Math.min(1, col * 1.2) * (1 - pOut)).toFixed(3), r: (70 + 40 * pIn).toFixed(1) });
    const rp = seg(t, 7.0, 7.7);
    set(L.pRing, { r: (12 + 70 * ease.outCubic(rp)).toFixed(1), opacity: (rp > 0 ? (1 - rp) * 0.7 : 0).toFixed(3) });

    // ---------- text ----------
    const txtOut = tw(t, 6.05, 0.45, ease.inCubic);
    L.eb.style.opacity = (tw(t, 0.0, 0.35) * (1 - txtOut)).toFixed(3);
    L.eb.style.transform = `translateY(${(-10 * txtOut).toFixed(1)}px)`;
    L.head.update(t - 0.1, txtOut);
    L.cap.update(t - 4.8, txtOut);
  },
};
