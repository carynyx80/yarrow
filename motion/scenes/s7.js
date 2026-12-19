// s7 — Everything else (48.0–58.0). A Raycast-style command palette: type "yarrow", five features fill the list,
// the selection steps down with arrow-key presses, Enter, then the rows explode out of the window into a bento grid,
// each card plays a tiny demo, and everything flies out.
// Local time t = seconds since scene start.
let L;

const FEAT = [
  { title: "Payment links", sub: "Get paid without sharing your wallet", c1: "#FF7A7A", c2: "#D9363B", glyph: `<path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1"/><path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1"/>` },
  { title: "Split and schedule", sub: "Spread a withdrawal over hours", c1: "#6CCBFF", c2: "#1E78C2", glyph: `<circle cx="12" cy="12" r="8.2"/><path d="M12 7.4V12l3.2 2.1"/>` },
  { title: "Spending limits", sub: "Small payments fast, big ones wait", c1: "#FFCF4D", c2: "#D68A00", glyph: `<path d="M4.6 16.2a8 8 0 1 1 14.8 0"/><path d="M12 13.4l3.6-4.2"/><circle cx="12" cy="13.6" r="1.3" fill="#fff" stroke="none"/>` },
  { title: "Passkey unlock", sub: "Open your notes with a passkey", c1: "#6BDCA6", c2: "#1E9461", glyph: `<circle cx="8" cy="12" r="3.6"/><path d="M11.6 12H20.2M17.2 12v3.2M20.2 12v2.6"/>` },
  { title: "Attack simulator", sub: "Watch a stolen key fail", c1: "#B9A1FF", c2: "#6A48D6", glyph: `<circle cx="12" cy="12" r="7.6"/><circle cx="12" cy="12" r="3"/><path d="M12 2.4v4M12 17.6v4M2.4 12h4M17.6 12h4"/>` },
];
const ico = (inner, sw = 2) => `<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="#fff" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;

// window geometry (root px)
const WX = 400, WY = 118, WW = 1120, WH = 690;
const SEARCH_H = 106, LABEL_H = 58, ROW_H = 88, FOOT_H = 66;
const ROWS_Y = WY + SEARCH_H + LABEL_H; // first row top
const ROW_X = WX + 12, ROW_W = WW - 24;
// key timeline (local s)
const TYPE0 = 0.5, TYPE_DT = 0.1, ROWS0 = 1.2;
const DOWN = [2.5, 3.25, 4.0, 4.75], ENTER = 5.5, MORPH0 = 5.72, OUT0 = 9.0;
// bento cards (root px), index = feature index
const GY = 214, GH = 342, GAP = 24;
const CARD = [
  { x: 96, y: GY, w: 852, h: GH },
  { x: 96, y: GY + GH + GAP, w: 560, h: GH },
  { x: 972, y: GY, w: 852, h: GH },
  { x: 680, y: GY + GH + GAP, w: 560, h: GH },
  { x: 1264, y: GY + GH + GAP, w: 560, h: GH },
];

export default {
  async mount(root, k) {
    const { svg, layer, div, beams, keycap, words, C, F, LOGO } = k;
    // background: faint beams + coral bloom under the window
    const s = layer(root);
    const bgG = svg("g", {}, s);
    const bm = beams(bgG, { x: 1320, y: -300, count: 11, angle: 24, o: 0.32 });
    const bloom = svg("ellipse", { cx: 960, cy: 520, rx: 820, ry: 520, fill: "url(#coralFade)", opacity: 0 }, bgG);

    const cam = div({ position: "absolute", inset: "0", transformOrigin: "960px 470px" }, root);

    // ---- launcher window ----
    const win = div({ position: "absolute", left: `${WX}px`, top: `${WY}px`, width: `${WW}px`, height: `${WH}px`, borderRadius: "26px", overflow: "hidden",
      background: "linear-gradient(180deg, rgba(30,30,34,.94) 0%, rgba(16,16,18,.96) 100%)", border: "1px solid rgba(255,255,255,.11)", boxSizing: "border-box",
      boxShadow: "0 1px 0 rgba(255,255,255,.10) inset, 0 40px 120px rgba(0,0,0,.65), 0 0 0 1px rgba(0,0,0,.6)", transformOrigin: "50% 50%" }, cam);
    // top sheen
    div({ position: "absolute", left: 0, top: 0, right: 0, height: "180px", background: "linear-gradient(180deg, rgba(255,255,255,.035), rgba(255,255,255,0))" }, win);
    // search row
    const mag = div({ position: "absolute", left: "38px", top: `${(SEARCH_H - 34) / 2}px`, width: "34px", height: "34px", opacity: 0.55 }, win);
    mag.innerHTML = ico(`<circle cx="11" cy="11" r="6.6"/><path d="M16 16l4.6 4.6"/>`, 2.2);
    const qBox = div({ position: "absolute", left: "94px", top: "0", height: `${SEARCH_H}px`, display: "flex", alignItems: "center", font: `500 40px ${F.ui}`, letterSpacing: "-0.02em", color: C.text, whiteSpace: "pre" }, win);
    const placeholder = div({ position: "absolute", left: "94px", top: "0", height: `${SEARCH_H}px`, display: "flex", alignItems: "center", font: `500 40px ${F.ui}`, letterSpacing: "-0.02em", color: "#56565C", whiteSpace: "pre" }, win, "Search Yarrow");
    const qText = document.createElement("span"); qBox.appendChild(qText);
    const caret = div({ display: "inline-block", width: "3px", height: "46px", marginLeft: "3px", borderRadius: "2px", background: C.accent, boxShadow: "0 0 12px rgba(255,99,99,.6)" }, qBox);
    const count = div({ position: "absolute", right: "36px", top: "0", height: `${SEARCH_H}px`, display: "flex", alignItems: "center", gap: "12px", font: `500 24px ${F.ui}`, color: C.muted, opacity: 0 }, win);
    count.innerHTML = `<span style="font:600 22px ${F.mono};color:${C.accentStrong};background:rgba(255,99,99,.12);border:1px solid rgba(255,99,99,.25);padding:4px 10px;border-radius:8px">5</span>features`;
    div({ position: "absolute", left: 0, right: 0, top: `${SEARCH_H}px`, height: "1px", background: "rgba(255,255,255,.08)" }, win);
    const secLabel = div({ position: "absolute", left: "30px", top: `${SEARCH_H + 18}px`, font: `600 24px ${F.ui}`, color: C.faint, opacity: 0 }, win, "Features");
    // selection highlight
    const hl = div({ position: "absolute", left: "12px", top: `${SEARCH_H + LABEL_H}px`, width: `${ROW_W}px`, height: `${ROW_H}px`, borderRadius: "16px",
      background: "linear-gradient(180deg, rgba(255,255,255,.085), rgba(255,255,255,.06))", border: "1px solid rgba(255,255,255,.07)", boxSizing: "border-box", opacity: 0 }, win);
    // footer
    const foot = div({ position: "absolute", left: 0, right: 0, bottom: 0, height: `${FOOT_H}px`, borderTop: "1px solid rgba(255,255,255,.08)", background: "rgba(0,0,0,.22)" }, win);
    const fl = div({ position: "absolute", left: "26px", top: "0", height: `${FOOT_H}px`, display: "flex", alignItems: "center", gap: "12px", font: `600 24px ${F.ui}`, color: C.muted }, foot);
    fl.innerHTML = `<svg viewBox="0 0 100 100" width="30" height="30"><path d="${LOGO}" fill="${C.accent}" fill-rule="evenodd"/></svg><span>Yarrow</span>`;
    const fr = div({ position: "absolute", right: "22px", top: "0", height: `${FOOT_H}px`, display: "flex", alignItems: "center", gap: "12px", font: `600 24px ${F.ui}`, color: C.text, whiteSpace: "nowrap" }, foot);
    const action = div({}, fr, "Open Payment links");
    const kcHolder = (w) => div({ position: "relative", width: `${w}px`, height: "40px" }, fr);
    const fkEnter = keycap(kcHolder(46), "↵", { x: 0, y: 0, w: 46, h: 40, size: 24 });
    div({ width: "1px", height: "28px", background: "rgba(255,255,255,.12)", margin: "0 8px" }, fr);
    div({ color: C.muted }, fr, "Actions");
    keycap(kcHolder(46), "⌘", { x: 0, y: 0, w: 46, h: 40, size: 24 });
    keycap(kcHolder(46), "K", { x: 0, y: 0, w: 46, h: 40, size: 24 });

    // ---- feature rows (they become the bento cards) ----
    const fly = FEAT.map((f, i) => {
      const el = div({ position: "absolute", left: 0, top: 0, transformOrigin: "50% 50%" }, cam);
      const bg = div({ position: "absolute", inset: "0", borderRadius: "26px", boxSizing: "border-box",
        background: "linear-gradient(180deg, rgba(28,28,32,.94) 0%, rgba(14,14,16,.94) 100%)", border: "1px solid rgba(255,255,255,.11)",
        boxShadow: "0 1px 0 rgba(255,255,255,.09) inset, 0 30px 80px rgba(0,0,0,.5)", opacity: 0 }, el);
      const sheen = div({ position: "absolute", inset: "0", borderRadius: "26px", background: `radial-gradient(520px 220px at 0% 0%, ${f.c1}22, rgba(0,0,0,0) 70%)`, opacity: 0 }, el);
      const tile = div({ position: "absolute", left: 0, top: 0, width: "100px", height: "100px", transformOrigin: "0 0", borderRadius: "22px",
        background: `linear-gradient(150deg, ${f.c1} 0%, ${f.c2} 100%)`, boxShadow: "0 1px 0 rgba(255,255,255,.4) inset, 0 -2px 0 rgba(0,0,0,.18) inset, 0 8px 20px rgba(0,0,0,.45)" }, el);
      const g = div({ position: "absolute", left: "24px", top: "24px", width: "52px", height: "52px", filter: "drop-shadow(0 1px 1px rgba(0,0,0,.25))" }, tile);
      g.innerHTML = ico(f.glyph, 2.1);
      const title = div({ position: "absolute", left: 0, top: 0, transformOrigin: "0 0", font: `700 40px/1.2 ${F.display}`, letterSpacing: "-0.025em", color: C.text, whiteSpace: "nowrap" }, el, f.title);
      const sub = div({ position: "absolute", left: 0, top: 0, font: `500 27px/1.2 ${F.ui}`, letterSpacing: "-0.01em", color: C.muted, whiteSpace: "nowrap" }, el, f.sub);
      const kind = div({ position: "absolute", right: "28px", top: 0, height: `${ROW_H}px`, display: "flex", alignItems: "center", font: `500 24px ${F.ui}`, color: C.faint }, el, "Command");
      const vis = div({ position: "absolute", left: "36px", top: "250px", right: "36px", height: "70px" }, el);
      return { el, bg, sheen, tile, title, sub, kind, vis, tw: title.offsetWidth, sw: sub.offsetWidth };
    });

    // ---- per-card mini demos ----
    const V = [];
    // 0 payment link: a link pill types out, a "Share" chip pops
    {
      const v = fly[0].vis;
      const pill = div({ position: "absolute", left: 0, top: "6px", height: "58px", width: "560px", borderRadius: "14px", background: "rgba(255,255,255,.04)", border: "1px solid rgba(255,255,255,.10)", boxSizing: "border-box", display: "flex", alignItems: "center", gap: "14px", padding: "0 20px" }, v);
      const lg = div({ width: "26px", height: "26px", flex: "none", opacity: 0.75 }, pill); lg.innerHTML = ico(FEAT[0].glyph, 2.2);
      const txt = div({ font: `500 24px ${F.mono}`, color: C.text, whiteSpace: "pre" }, pill);
      const chip = div({ position: "absolute", left: "584px", top: "6px", height: "58px", padding: "0 26px", borderRadius: "14px", background: C.accent, color: "#160707", font: `700 24px ${F.ui}`, display: "flex", alignItems: "center", boxShadow: "0 8px 28px rgba(255,99,99,.35)" }, v, "Share link");
      V.push({ pill, txt, chip });
    }
    // 1 split and schedule: four chunks land on an hour track
    {
      const v = fly[1].vis;
      div({ position: "absolute", left: 0, right: 0, top: "20px", height: "2px", background: "rgba(255,255,255,.10)" }, v);
      const labs = ["now", "+2h", "+4h", "+6h"];
      const chunks = labs.map((lb, j) => {
        const c = div({ position: "absolute", left: `${j * 124}px`, top: "6px", width: "104px", height: "30px", borderRadius: "8px", background: "linear-gradient(180deg, #6CCBFF, #2A86D0)", boxShadow: "0 4px 14px rgba(86,194,255,.25)" }, v);
        const l = div({ position: "absolute", left: `${j * 124}px`, top: "44px", font: `500 22px ${F.mono}`, color: C.muted }, v, lb);
        return { c, l };
      });
      V.push({ chunks });
    }
    // 2 spending limits: meter, instant zone vs. waits zone
    {
      const v = fly[2].vis;
      const track = div({ position: "absolute", left: 0, top: "8px", width: "780px", height: "16px", borderRadius: "8px", background: "repeating-linear-gradient(135deg, rgba(255,255,255,.07) 0 8px, rgba(255,255,255,.025) 8px 16px)" }, v);
      const fill = div({ position: "absolute", left: 0, top: 0, height: "16px", width: "0px", borderRadius: "8px", background: "linear-gradient(90deg, #FFCF4D, #FFB020)", boxShadow: "0 0 18px rgba(255,197,49,.35)" }, track);
      const notch = div({ position: "absolute", left: "300px", top: "-8px", width: "3px", height: "32px", borderRadius: "2px", background: "#fff", opacity: 0 }, track);
      const l1 = div({ position: "absolute", left: 0, top: "38px", font: `600 24px ${F.ui}`, color: C.text, opacity: 0 }, v, "Instant up to 100 USDG");
      const l2 = div({ position: "absolute", right: 0, top: "38px", font: `500 24px ${F.ui}`, color: C.muted, opacity: 0 }, v, "Above that, it waits 24h");
      V.push({ fill, notch, l1, l2 });
    }
    // 3 passkey unlock: ring draws, check, "Notes unlocked"
    {
      const v = fly[3].vis;
      const ring = svg("svg", { width: 64, height: 64, viewBox: "0 0 64 64", style: "position:absolute;left:0;top:3px;overflow:visible" }, v);
      svg("circle", { cx: 32, cy: 32, r: 28, fill: "none", stroke: "rgba(255,255,255,.10)", "stroke-width": 3 }, ring);
      const arc = svg("circle", { cx: 32, cy: 32, r: 28, fill: "none", stroke: C.safe, "stroke-width": 3, "stroke-linecap": "round", transform: "rotate(-90 32 32)" }, ring);
      const drawArc = k.drawable(arc);
      const keyG = svg("g", { transform: "translate(14 14) scale(1.5)", fill: "none", stroke: "#fff", "stroke-width": 1.8, "stroke-linecap": "round" }, ring);
      keyG.innerHTML = FEAT[3].glyph;
      const chk = svg("path", { d: "M20 33l8 8 16-17", fill: "none", stroke: C.safe, "stroke-width": 4, "stroke-linecap": "round", "stroke-linejoin": "round" }, ring);
      const drawChk = k.drawable(chk);
      const lab = div({ position: "absolute", left: "86px", top: "16px", font: `600 26px ${F.ui}`, color: C.text, whiteSpace: "nowrap" }, v, "Notes unlocked");
      V.push({ drawArc, keyG, drawChk, lab });
    }
    // 4 attack simulator: red key runs at a delay ring, request gets cancelled
    {
      const v = fly[4].vis;
      const sv = svg("svg", { width: 488, height: 70, viewBox: "0 0 488 70", style: "position:absolute;left:0;top:0;overflow:visible" }, v);
      const line = svg("path", { d: "M58 35 H186", stroke: "rgba(255,79,79,.6)", "stroke-width": 2.5, "stroke-dasharray": "6 7", fill: "none" }, sv);
      const keyB = svg("g", {}, sv);
      svg("rect", { x: 0, y: 11, width: 48, height: 48, rx: 12, fill: "rgba(255,79,79,.14)", stroke: "rgba(255,79,79,.5)", "stroke-width": 1.5 }, keyB);
      const kg = svg("g", { transform: "translate(9 20) scale(1.25)", fill: "none", stroke: C.danger, "stroke-width": 2, "stroke-linecap": "round" }, keyB);
      kg.innerHTML = FEAT[3].glyph;
      svg("circle", { cx: 222, cy: 35, r: 26, fill: "none", stroke: "rgba(255,255,255,.12)", "stroke-width": 3 }, sv);
      const clk = svg("circle", { cx: 222, cy: 35, r: 26, fill: "none", stroke: C.text, "stroke-width": 3, "stroke-linecap": "round", transform: "rotate(-90 222 35)" }, sv);
      const drawClk = k.drawable(clk);
      const hand = svg("path", { d: "M222 35 V20", stroke: C.text, "stroke-width": 2.5, "stroke-linecap": "round" }, sv);
      const pill = div({ position: "absolute", left: "276px", top: "12px", height: "46px", padding: "0 18px", borderRadius: "999px", background: "rgba(89,212,153,.12)", border: "1px solid rgba(89,212,153,.4)", color: C.safe, font: `700 24px ${F.ui}`, display: "flex", alignItems: "center", gap: "8px", whiteSpace: "nowrap", boxSizing: "border-box" }, v);
      pill.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="${C.safe}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>Cancelled`;
      V.push({ line, keyB, drawClk, hand, pill });
    }

    // ---- bento headline ----
    const head = words(root, "Everything else, built in.", { x: 960, y: 92, size: 72, weight: 700, align: "center", maxWidth: 1500, accentWords: ["built", "in"] });

    // ---- big keycaps under the window ----
    const keys = div({ position: "absolute", left: 0, top: `${WY + WH + 36}px`, width: "1920px", height: "84px" }, root);
    const krow = div({ position: "absolute", left: "960px", top: 0, display: "flex", alignItems: "center", gap: "14px", transform: "translateX(-50%)", font: `500 26px ${F.ui}`, color: C.muted, whiteSpace: "nowrap" }, keys);
    const hold = (w) => div({ position: "relative", width: `${w}px`, height: "76px", flex: "none" }, krow);
    const kUp = keycap(hold(84), "↑", { x: 0, y: 0, w: 84, h: 76, size: 34 });
    const kDown = keycap(hold(84), "↓", { x: 0, y: 0, w: 84, h: 76, size: 34 });
    div({ marginLeft: "6px", marginRight: "40px" }, krow, "Navigate");
    const kEnter = keycap(hold(116), "↵", { x: 0, y: 0, w: 116, h: 76, size: 34 });
    div({ marginLeft: "6px" }, krow, "Open");

    L = { root, bm, bloom, cam, win, qText, caret, placeholder, count, secLabel, hl, action, fkEnter, fly, V, head, keys, kUp, kDown, kEnter };
  },

  update(t, k) {
    const { tw, seg, ease, lerp, clamp } = k;
    const out = (i) => tw(t, OUT0 + i * 0.045, 0.55, ease.inCubic);
    const outAll = tw(t, OUT0, 0.75, ease.inCubic);

    // background
    L.bm.update(t + 48, tw(t, 0, 1.2) * (1 - outAll));
    L.bloom.setAttribute("opacity", (0.75 * tw(t, 0.1, 1.0) * (1 - 0.35 * tw(t, MORPH0, 0.8)) * (1 - outAll)).toFixed(3));

    // camera: slow push-in during the list, back to 1 for the bento
    const morphAny = tw(t, MORPH0 - 0.1, 0.7, ease.inOutCubic);
    const cs = 1 + 0.035 * ease.inOutQuad(seg(t, 0.4, 5.5)) * (1 - morphAny);
    L.cam.style.transform = `scale(${cs.toFixed(4)})`;

    // window entry and exit
    const win = tw(t, 0.0, 0.55, ease.outCubic);
    const wOut = tw(t, MORPH0 - 0.05, 0.4, ease.inCubic);
    const dy = 36 * (1 - win);
    L.win.style.opacity = (win * (1 - wOut)).toFixed(3);
    const grow = ease.outExpo(seg(t, ROWS0 - 0.12, ROWS0 + 0.6));
    L.win.style.height = `${lerp(SEARCH_H + FOOT_H, WH, grow).toFixed(1)}px`;
    L.win.style.transform = `translateY(${dy.toFixed(1)}px) scale(${(0.97 + 0.03 * win - 0.1 * wOut).toFixed(4)})`;
    L.win.style.filter = win < 1 || wOut > 0 ? `blur(${((1 - win) * 10 + wOut * 8).toFixed(2)}px)` : "none";

    // typing "yarrow"
    const n = clamp(Math.floor((t - TYPE0) / TYPE_DT) + 1, 0, 6);
    L.qText.textContent = "yarrow".slice(0, n);
    L.placeholder.style.opacity = n > 0 ? "0" : "1";
    const typing = t >= TYPE0 - 0.05 && t < TYPE0 + 6 * TYPE_DT + 0.1;
    L.caret.style.opacity = typing || Math.floor(t * 2) % 2 === 0 ? "1" : "0";
    L.count.style.opacity = tw(t, ROWS0, 0.4).toFixed(3);
    L.secLabel.style.opacity = tw(t, ROWS0 - 0.05, 0.4).toFixed(3);

    // selection: springs down one row per press
    let sy = 0, sel = 0;
    DOWN.forEach((d) => { sy += ease.spring(seg(t, d, d + 0.42), 9, 6); if (t >= d) sel++; });
    const hlIn = tw(t, ROWS0 + 0.3, 0.3);
    L.hl.style.opacity = hlIn.toFixed(3);
    L.hl.style.transform = `translateY(${(sy * ROW_H).toFixed(2)}px)`;
    const flash = tw(t, ENTER, 0.08) * (1 - tw(t, ENTER + 0.1, 0.4));
    L.hl.style.background = `linear-gradient(180deg, rgba(255,${Math.round(255 - 150 * flash)},${Math.round(255 - 150 * flash)},${(0.085 + 0.1 * flash).toFixed(3)}), rgba(255,255,255,.06))`;
    L.hl.style.borderColor = `rgba(255,99,99,${(0.07 + 0.5 * flash).toFixed(3)})`;
    L.action.textContent = `Open ${FEAT[sel].title}`;

    // keycaps (pulse on each press)
    const pulse = (a) => tw(t, a - 0.03, 0.06) * (1 - tw(t, a + 0.1, 0.22));
    L.kDown.update(Math.max(...DOWN.map(pulse)));
    L.kUp.update(0);
    L.kEnter.update(pulse(ENTER));
    L.fkEnter.update(pulse(ENTER));
    const kIn = tw(t, 1.6, 0.5);
    const kOut = tw(t, MORPH0, 0.4, ease.inCubic);
    L.keys.style.opacity = (kIn * (1 - kOut)).toFixed(3);
    L.keys.style.transform = `translateY(${(16 * (1 - kIn) + 24 * kOut).toFixed(1)}px)`;

    // rows -> bento cards
    L.fly.forEach((f, i) => {
      const appear = tw(t, ROWS0 + i * 0.07, 0.45, ease.outCubic);
      const m = ease.outExpo(seg(t, MORPH0 + i * 0.05, MORPH0 + i * 0.05 + 0.9));
      const mIn = ease.inOutCubic(seg(t, MORPH0 + i * 0.05, MORPH0 + i * 0.05 + 0.5));
      const c = CARD[i];
      const rx = ROW_X, ry = ROWS_Y + i * ROW_H + dy + 14 * (1 - appear);
      const x = lerp(rx, c.x, m), y = lerp(ry, c.y, m), w = lerp(ROW_W, c.w, m), h = lerp(ROW_H, c.h, m);
      const o = out(i);
      // fly-out direction: away from the centre of the grid
      const cx = c.x + c.w / 2 - 960, cy = c.y + c.h / 2 - 560;
      const ox = cx * 0.9 * o, oy = cy * 1.2 * o + 40 * o;
      const rot = Math.sin(Math.PI * m) * (i - 2) * 1.6;
      Object.assign(f.el.style, { left: `${x.toFixed(1)}px`, top: `${y.toFixed(1)}px`, width: `${w.toFixed(1)}px`, height: `${h.toFixed(1)}px`,
        opacity: (appear * (1 - o)).toFixed(3),
        transform: `translate(${ox.toFixed(1)}px, ${oy.toFixed(1)}px) rotate(${rot.toFixed(2)}deg) scale(${(1 - 0.06 * o).toFixed(4)})`,
        filter: o > 0 ? `blur(${(o * 10).toFixed(2)}px)` : "none" });
      f.bg.style.opacity = tw(t, MORPH0 + i * 0.05 - 0.04, 0.14).toFixed(3);
      f.bg.style.borderRadius = f.sheen.style.borderRadius = `${lerp(16, 26, m).toFixed(1)}px`;
      f.sheen.style.opacity = tw(t, MORPH0 + 0.5, 0.6).toFixed(3);
      // tile: 56 at (20,16) in the row -> 76 at (36,36) in the card
      const ts = lerp(56, 76, m) / 100;
      f.tile.style.transform = `translate(${lerp(20, 36, m).toFixed(1)}px, ${lerp(16, 36, m).toFixed(1)}px) scale(${ts.toFixed(4)})`;
      // title: inline at 34px in the row -> 40px under the tile in the card
      const tsc = lerp(0.85, 1, m);
      f.title.style.transform = `translate(${lerp(96, 36, m).toFixed(1)}px, ${lerp((ROW_H - 48 * 0.85) / 2, 136, m).toFixed(1)}px) scale(${tsc.toFixed(4)})`;
      // subtitle: right after the title in the row -> under the title in the card
      f.sub.style.transform = `translate(${lerp(96 + f.tw * 0.85 + 18, 36, m).toFixed(1)}px, ${lerp((ROW_H - 32.4) / 2, 192, m).toFixed(1)}px)`;
      f.kind.style.opacity = (1 - clamp(m * 3)).toFixed(3);
    });

    // card demos (start once the cards have landed)
    const D = 6.55;
    L.fly.forEach((f) => { f.vis.style.opacity = tw(t, D - 0.15, 0.3).toFixed(3); });
    {
      const v = L.V[0], a = D;
      const p = tw(t, a, 0.35);
      v.pill.style.opacity = p.toFixed(3);
      v.pill.style.transform = `translateY(${(10 * (1 - p)).toFixed(1)}px)`;
      v.txt.textContent = k.typed("yarrow.ink/pay/7a3f…91c2", seg(t, a + 0.15, a + 0.85));
      const cp = tw(t, a + 0.95, 0.45, (q) => ease.outBack(q, 2.2));
      v.chip.style.opacity = clamp(cp * 3).toFixed(3);
      v.chip.style.transform = `scale(${(0.7 + 0.3 * cp).toFixed(4)})`;
    }
    {
      const v = L.V[1];
      v.chunks.forEach((ch, j) => {
        const p = tw(t, D + 0.1 + j * 0.16, 0.45, (q) => ease.outBack(q, 1.8));
        ch.c.style.opacity = clamp(p * 2).toFixed(3);
        ch.c.style.transform = `translateY(${(-22 * (1 - p)).toFixed(1)}px)`;
        ch.l.style.opacity = tw(t, D + 0.2 + j * 0.16, 0.3).toFixed(3);
      });
    }
    {
      const v = L.V[2];
      const p = tw(t, D + 0.15, 0.9, ease.inOutCubic);
      v.fill.style.width = `${(300 * p).toFixed(1)}px`;
      v.notch.style.opacity = tw(t, D + 0.9, 0.2).toFixed(3);
      v.l1.style.opacity = tw(t, D + 0.4, 0.4).toFixed(3);
      v.l2.style.opacity = tw(t, D + 1.0, 0.4).toFixed(3);
    }
    {
      const v = L.V[3];
      v.drawArc(tw(t, D + 0.2, 0.7, ease.inOutCubic));
      const kk = 1 - tw(t, D + 0.85, 0.2);
      v.keyG.setAttribute("opacity", kk.toFixed(3));
      v.drawChk(tw(t, D + 0.95, 0.35));
      v.lab.style.opacity = tw(t, D + 1.0, 0.35).toFixed(3);
      v.lab.style.transform = `translateX(${(-10 * (1 - tw(t, D + 1.0, 0.35))).toFixed(1)}px)`;
    }
    {
      const v = L.V[4];
      const run = tw(t, D + 0.2, 0.55, ease.inOutCubic);
      const knock = tw(t, D + 0.75, 0.5, ease.outCubic);
      v.keyB.setAttribute("transform", `translate(${(run * 120 - knock * 120).toFixed(1)} 0)`);
      v.keyB.setAttribute("opacity", (1 - 0.6 * knock).toFixed(3));
      v.line.setAttribute("opacity", (tw(t, D, 0.3) * (1 - knock)).toFixed(3));
      const clk = tw(t, D + 0.5, 0.9, ease.linear);
      v.drawClk(clk);
      v.hand.setAttribute("transform", `rotate(${(clk * 300).toFixed(1)} 222 35)`);
      const pp = tw(t, D + 0.95, 0.4, (q) => ease.outBack(q, 2));
      v.pill.style.opacity = clamp(pp * 2).toFixed(3);
      v.pill.style.transform = `scale(${(0.8 + 0.2 * pp).toFixed(4)})`;
    }

    // headline
    L.head.update(t - (MORPH0 + 0.45), outAll);
  },
};
