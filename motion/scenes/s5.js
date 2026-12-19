// s5 — The Safe (30.0–40.0). A stolen key requests a withdrawal; the request is caught by a 24h delay ring,
// alerts fan out (push, email, webhook), a tap on Cancel stops the clock and the funds stay.
// Local time t = seconds since scene start. Cancel tap lands at t = 6.0 (GLOBAL 36.0, music release).
let L;

// lucide-style icon paths in a 24×24 box
const I = {
  key: ["M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z", "M16.5 7.5h.01"],
  vault: ["M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z", "M12 8.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z", "M12 6v2.5M12 13.5V16M6.5 11H9.5M14.5 11h3", "M7 19v2M17 19v2"],
  clock: ["M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z", "M12 6v6l4 2"],
  mail: ["M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z", "m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"],
  hook: ["M18 16.98h-5.99c-1.1 0-1.95.94-2.48 1.9A4 4 0 0 1 2 17c.01-.7.2-1.4.57-2", "m6 17 3.13-5.78c.53-.97.1-2.18-.5-3.1a4 4 0 1 1 6.89-4.06", "m12 6 3.13 5.73C15.66 12.7 16.9 13 18 13a4 4 0 0 1 0 8"],
  out: ["M7 17 17 7", "M8 7h9v9"],
  x: ["M18 6 6 18", "m6 6 12 12"],
  check: ["M20 6 9 17l-5-5"],
};

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, p) => { const A = hex(a), B = hex(b); return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * p)).join(",")})`; };

export default {
  async mount(root, k) {
    const { svg, div, layer, words, eyebrow, C, F, LOGO } = k;
    const abs = (x, y, st = {}) => ({ position: "absolute", left: `${x}px`, top: `${y}px`, ...st });
    const txt = (p, s, x, y, st) => div(abs(x, y, { whiteSpace: "nowrap", ...st }), p, s);
    const glassCss = (r) => ({ background: "linear-gradient(180deg, rgba(26,26,29,.94), rgba(14,14,16,.94))", border: "1px solid rgba(255,255,255,.08)", borderTopColor: "rgba(255,255,255,.17)", borderRadius: `${r}px`, boxSizing: "border-box", boxShadow: "0 30px 70px rgba(0,0,0,.5), 0 1px 0 rgba(255,255,255,.05) inset" });
    const icon = (p, paths, x, y, size, color, sw = 2) => {
      const e = svg("svg", { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": sw, "stroke-linecap": "round", "stroke-linejoin": "round", style: `position:absolute;left:${x}px;top:${y}px;overflow:visible;color:${color}` }, p);
      paths.forEach((d) => svg("path", { d }, e));
      return e;
    };
    const tile = (p, x, y, s, bg, r) => div(abs(x, y, { width: `${s}px`, height: `${s}px`, borderRadius: `${r ?? Math.round(s * 0.26)}px`, background: bg, boxShadow: "0 1px 0 rgba(255,255,255,.25) inset, 0 8px 20px rgba(0,0,0,.35)" }), p);

    const cam = div({ position: "absolute", inset: "0", transformOrigin: "960px 560px" }, root);
    const back = layer(cam);
    const defs = svg("defs", {}, back);
    const rad = (id, col, o) => { const g = svg("radialGradient", { id }, defs); svg("stop", { offset: 0, "stop-color": col, "stop-opacity": o }, g); svg("stop", { offset: 1, "stop-color": col, "stop-opacity": 0 }, g); };
    rad("s5-red", "#FF4F4F", 0.32); rad("s5-green", "#59D499", 0.3);

    // ---------- ambient glows ----------
    const RX = 860, RY = 540, R = 190;
    const redGlow = svg("circle", { cx: 300, cy: 700, r: 420, fill: "url(#s5-red)", opacity: 0 }, back);
    const ringGlow = svg("circle", { cx: RX, cy: RY, r: 360, fill: "url(#coralFade)", opacity: 0 }, back);
    const greenGlow = svg("circle", { cx: RX, cy: RY, r: 380, fill: "url(#s5-green)", opacity: 0 }, back);

    // ---------- header ----------
    const eb = eyebrow(cam, "The Safe", { x: 96, y: 104 });
    const head = words(cam, "A Safe that a stolen key can’t empty.", { x: 96, y: 146, size: 80, weight: 700, maxWidth: 1700, accentWords: ["can’t", "empty"] });

    // ---------- delay ring (svg) ----------
    const ring = svg("g", {}, back);
    const ticks = Array.from({ length: 60 }, (_, i) => {
      const a = (i / 60) * Math.PI * 2 - Math.PI / 2, big = i % 5 === 0, r1 = big ? 210 : 215, r2 = 226;
      return svg("line", { x1: RX + Math.cos(a) * r1, y1: RY + Math.sin(a) * r1, x2: RX + Math.cos(a) * r2, y2: RY + Math.sin(a) * r2, stroke: "#3A3A41", "stroke-width": big ? 3 : 2, "stroke-linecap": "round" }, ring);
    });
    const track = svg("circle", { cx: RX, cy: RY, r: R, fill: "rgba(14,14,16,.6)", stroke: C.line, "stroke-width": 14 }, ring);
    const arcGlow = svg("circle", { cx: RX, cy: RY, r: R, fill: "none", stroke: C.accent, "stroke-width": 26, opacity: 0.18, "stroke-linecap": "round", pathLength: 1, transform: `rotate(-90 ${RX} ${RY})`, style: "filter:blur(10px)" }, ring);
    const arc = svg("circle", { cx: RX, cy: RY, r: R, fill: "none", stroke: C.accent, "stroke-width": 14, "stroke-linecap": "round", pathLength: 1, transform: `rotate(-90 ${RX} ${RY})` }, ring);
    const head2 = svg("circle", { cx: RX, cy: RY - R, r: 9, fill: "#fff" }, ring);
    const ripples = [0, 1, 2].map(() => svg("circle", { cx: RX, cy: RY, r: R, fill: "none", stroke: C.accent, "stroke-width": 2, opacity: 0 }, back));
    const safeRipple = svg("circle", { cx: RX, cy: RY, r: R, fill: "none", stroke: C.safe, "stroke-width": 3, opacity: 0 }, back);
    const trail = svg("path", { d: `M 600 712 C 690 712, 740 650, ${RX} 640`, fill: "none", stroke: C.danger, "stroke-width": 2, "stroke-dasharray": "6 10", "stroke-linecap": "round", opacity: 0 }, back);

    // ring texts (html)
    const ringLbl = txt(cam, "Withdrawal delay", RX - 200, 432, { width: "400px", textAlign: "center", font: `500 24px ${F.ui}`, color: C.muted });
    const ringLbl2 = txt(cam, "Delay stopped", RX - 200, 432, { width: "400px", textAlign: "center", font: `600 24px ${F.ui}`, color: C.safe, opacity: 0 });
    const count = txt(cam, "24:00:00", RX - 220, 474, { width: "440px", textAlign: "center", font: `500 66px ${F.mono}`, letterSpacing: "-0.03em", color: C.text });

    // ---------- Safe card ----------
    const safe = div(abs(96, 290, { width: "500px", height: "320px", ...glassCss(26) }), cam);
    const vt = tile(safe, 28, 28, 64, `linear-gradient(135deg, ${C.accentStrong}, ${C.accentDeep})`, 17);
    icon(vt, I.vault, 16, 16, 32, "#fff", 2);
    txt(safe, "Your Safe", 112, 30, { font: `700 32px ${F.display}`, letterSpacing: "-0.02em", color: C.text });
    txt(safe, "0x3b8e…a41d", 112, 72, { font: `500 22px ${F.mono}`, color: C.muted });
    const dl = div(abs(0, 36, { right: "28px", left: "auto", height: "40px", padding: "0 14px 0 44px", borderRadius: "999px", border: `1px solid ${C.lineStrong}`, background: "rgba(255,255,255,.03)", display: "flex", alignItems: "center", font: `500 22px ${F.mono}`, color: C.muted, boxSizing: "border-box" }), safe, "24h");
    icon(dl, I.clock, 14, 9, 20, C.muted, 2);
    txt(safe, "Balance", 28, 124, { font: `500 24px ${F.ui}`, color: C.muted });
    const bal = div(abs(28, 156, { whiteSpace: "nowrap", font: `700 72px/1 ${F.display}`, letterSpacing: "-0.04em", color: C.text }), safe);
    bal.innerHTML = `12,500<span style="font:600 30px ${F.ui};letter-spacing:-0.01em;color:${C.muted};margin-left:12px">USDG</span>`;
    const funds = div(abs(0, 118, { right: "28px", left: "auto", height: "44px", padding: "0 16px 0 46px", borderRadius: "999px", background: "rgba(89,212,153,.12)", border: "1px solid rgba(89,212,153,.35)", display: "flex", alignItems: "center", font: `600 24px ${F.ui}`, color: C.safe, boxSizing: "border-box", opacity: 0, whiteSpace: "nowrap" }), safe, "Funds stay");
    icon(funds, I.check, 14, 10, 22, C.safe, 2.6);
    div(abs(28, 254, { width: "444px", height: "1px", background: C.line }), safe);
    const keyIc = icon(safe, I.key, 28, 274, 28, C.muted, 2);
    txt(safe, "Owner key", 70, 274, { font: `500 24px ${F.ui}`, color: C.text });
    const stA = div(abs(0, 268, { right: "28px", left: "auto", height: "40px", padding: "0 16px", borderRadius: "999px", background: "rgba(255,255,255,.05)", display: "flex", alignItems: "center", font: `600 22px ${F.ui}`, color: C.muted, boxSizing: "border-box" }), safe, "Active");
    const stB = div(abs(0, 268, { right: "28px", left: "auto", height: "40px", padding: "0 16px", borderRadius: "999px", background: "rgba(255,79,79,.14)", border: "1px solid rgba(255,79,79,.4)", display: "flex", alignItems: "center", font: `600 22px ${F.ui}`, color: C.danger, boxSizing: "border-box", opacity: 0 }), safe, "Stolen");

    // ---------- attacker card ----------
    const atk = div(abs(96, 640, { width: "500px", height: "140px", borderRadius: "26px", boxSizing: "border-box", background: "linear-gradient(180deg, rgba(42,13,15,.92), rgba(18,8,9,.94))", border: "1px solid rgba(255,79,79,.32)", borderTopColor: "rgba(255,120,120,.45)", boxShadow: "0 30px 70px rgba(0,0,0,.5), 0 0 60px rgba(255,79,79,.10)" }), cam);
    const hood = tile(atk, 28, 28, 84, "radial-gradient(circle at 50% 30%, #3B1416, #160709)", 22);
    hood.style.border = "1px solid rgba(255,79,79,.35)";
    const hs = svg("svg", { width: 60, height: 60, viewBox: "0 0 24 24", style: "position:absolute;left:11px;top:10px;overflow:visible" }, hood);
    svg("path", { d: "M12 2.2c-4.3 0-7.2 3.4-7.2 7.8v3.2c0 1.6-.7 2.9-1.8 4h18c-1.1-1.1-1.8-2.4-1.8-4V10c0-4.4-2.9-7.8-7.2-7.8z", fill: C.danger, opacity: 0.95 }, hs);
    svg("path", { d: "M12 6.4c-2.5 0-4.1 2-4.1 4.6 0 2.8 1.8 5 4.1 5s4.1-2.2 4.1-5c0-2.6-1.6-4.6-4.1-4.6z", fill: "#120506" }, hs);
    svg("path", { d: "M9.2 10.9h5.6", stroke: C.danger, "stroke-width": 1.5, "stroke-linecap": "round" }, hs);
    svg("path", { d: "M2.5 23c1.2-2.9 5-4.6 9.5-4.6s8.3 1.7 9.5 4.6", fill: "none", stroke: C.danger, "stroke-width": 1.8, "stroke-linecap": "round", opacity: 0.8 }, hs);
    txt(atk, "Attacker", 136, 32, { font: `700 30px ${F.display}`, letterSpacing: "-0.02em", color: C.text });
    txt(atk, "holds your owner key", 136, 76, { font: `500 24px ${F.ui}`, color: C.muted });
    // the stolen key that flies from the Safe into the attacker card
    const sk = div(abs(0, 0, { width: "40px", height: "40px" }), cam);
    const skI = icon(sk, I.key, 0, 0, 40, C.danger, 2);
    skI.style.filter = "drop-shadow(0 0 10px rgba(255,79,79,.7))";

    // ---------- request pill ----------
    const req = div(abs(0, 0, { width: "320px", height: "76px", ...glassCss(38) }), cam);
    req.style.borderColor = "rgba(255,79,79,.35)";
    const reqA = div({ position: "absolute", inset: "0" }, req);
    const ra = div(abs(16, 16, { width: "44px", height: "44px", borderRadius: "50%", background: "rgba(255,79,79,.16)" }), reqA);
    icon(ra, I.out, 11, 11, 22, C.danger, 2.4);
    txt(reqA, "Withdraw 5,000 USDG", 70, 21, { font: `600 26px ${F.ui}`, letterSpacing: "-0.01em", color: C.text });
    const reqB = div({ position: "absolute", inset: "0", opacity: 0 }, req);
    const rb = div(abs(16, 16, { width: "44px", height: "44px", borderRadius: "50%", background: "rgba(89,212,153,.16)" }), reqB);
    icon(rb, I.x, 11, 11, 22, C.safe, 2.6);
    txt(reqB, "Cancelled", 74, 19, { font: `700 30px ${F.ui}`, letterSpacing: "-0.01em", color: C.safe });

    // ---------- alert chips ----------
    const chip = (y, ic, grad, title, sub) => {
      const c = div(abs(1124, y, { width: "282px", height: "96px", ...glassCss(22) }), cam);
      const tl = tile(c, 20, 20, 56, grad, 15); icon(tl, ic, 14, 14, 28, "#fff", 2);
      txt(c, title, 92, 17, { font: `600 26px ${F.ui}`, letterSpacing: "-0.01em", color: C.text });
      txt(c, sub, 92, 54, { font: `500 22px ${F.mono}`, color: C.muted });
      return c;
    };
    const email = chip(408, I.mail, "linear-gradient(135deg, #7DD3FF, #2E9BDB)", "Email", "Alert sent");
    const hook = chip(576, I.hook, "linear-gradient(135deg, #C4B5FD, #7C5CE0)", "Webhook", "POST /alert");

    // ---------- phone ----------
    const PX = 1444, PY = 300;
    const phone = div(abs(PX, PY, { width: "380px", height: "590px", borderRadius: "62px", boxSizing: "border-box", background: "linear-gradient(180deg, #1A1A1D, #0C0C0E)", border: "1.5px solid #34343A", boxShadow: "0 40px 90px rgba(0,0,0,.6), 0 1px 0 rgba(255,255,255,.12) inset" }), cam);
    const scr = div({ position: "absolute", inset: "9px", borderRadius: "54px", overflow: "hidden", background: "radial-gradient(120% 70% at 50% 0%, rgba(255,99,99,.16), rgba(255,99,99,0) 60%), linear-gradient(180deg, #111114, #08080A)" }, phone);
    div(abs(126, 16, { width: "110px", height: "32px", borderRadius: "16px", background: "#000" }), scr);
    txt(scr, "Saturday, December 19", 0, 78, { width: "362px", textAlign: "center", font: `500 24px ${F.ui}`, color: "rgba(255,255,255,.6)" });
    txt(scr, "9:41", 0, 104, { width: "362px", textAlign: "center", font: `600 104px/1.1 ${F.display}`, letterSpacing: "-0.04em", color: "rgba(255,255,255,.9)" });
    div(abs(116, 556, { width: "130px", height: "5px", borderRadius: "3px", background: "rgba(255,255,255,.45)" }), scr);
    const banner = div(abs(5, 241, { width: "352px", height: "262px", borderRadius: "30px", boxSizing: "border-box", background: "rgba(44,44,48,.86)", border: "1px solid rgba(255,255,255,.09)", borderTopColor: "rgba(255,255,255,.16)", boxShadow: "0 18px 40px rgba(0,0,0,.45)" }), scr);
    const app = tile(banner, 18, 18, 44, "#0F0D0E", 11); app.style.border = "1px solid rgba(255,255,255,.12)";
    const as = svg("svg", { width: 30, height: 30, viewBox: "0 0 100 100", style: "position:absolute;left:6px;top:6px" }, app);
    svg("path", { d: LOGO, fill: C.accent, "fill-rule": "evenodd" }, as);
    txt(banner, "Yarrow", 74, 26, { font: `600 24px ${F.ui}`, color: C.text });
    txt(banner, "now", 290, 28, { font: `500 22px ${F.ui}`, color: C.muted });
    const bA = div({ position: "absolute", inset: "0" }, banner);
    div(abs(18, 76, { width: "316px", font: `700 26px/1.2 ${F.display}`, letterSpacing: "-0.015em", color: C.text }), bA, "Withdrawal requested on your Safe");
    txt(bA, "5,000 USDG to 0x9c4e…07ab", 18, 144, { font: `500 24px ${F.ui}`, letterSpacing: "-0.025em", color: C.muted });
    const cbtn = div(abs(18, 188, { width: "152px", height: "56px", borderRadius: "16px", background: C.accent, display: "flex", alignItems: "center", justifyContent: "center", font: `700 24px ${F.ui}`, color: "#fff", boxShadow: "0 8px 24px rgba(255,99,99,.35), 0 1px 0 rgba(255,255,255,.3) inset" }), bA, "Cancel");
    div(abs(182, 188, { width: "152px", height: "56px", borderRadius: "16px", background: "rgba(255,255,255,.1)", display: "flex", alignItems: "center", justifyContent: "center", font: `600 24px ${F.ui}`, color: C.text }), bA, "Review");
    const bB = div({ position: "absolute", inset: "0", opacity: 0 }, banner);
    div(abs(18, 76, { width: "316px", font: `700 26px/1.2 ${F.display}`, letterSpacing: "-0.015em", color: C.text }), bB, "Withdrawal cancelled");
    txt(bB, "Funds stay in your Safe", 18, 114, { font: `500 24px ${F.ui}`, color: C.muted });
    const okRow = div(abs(18, 188, { width: "316px", height: "56px", borderRadius: "16px", background: "rgba(89,212,153,.12)", border: "1px solid rgba(89,212,153,.32)", boxSizing: "border-box", display: "flex", alignItems: "center", justifyContent: "center", gap: "10px", font: `600 24px ${F.ui}`, color: C.safe }), bB);
    const okI = icon(okRow, I.check, 0, 0, 22, C.safe, 2.6); okI.style.position = "static";
    div({}, okRow, "Cancelled by you");

    // ---------- caption ----------
    const cap = words(cam, "Every withdrawal waits. You get time to say no.", { x: 96, y: 832, size: 40, weight: 500, color: C.muted, maxWidth: 1200, letterSpacing: "-0.01em", accentWords: ["say", "no"] });

    // ---------- finger (top layer) ----------
    const top = layer(cam);
    const tapR = svg("circle", { cx: 0, cy: 0, r: 30, fill: "none", stroke: "#fff", "stroke-width": 3, opacity: 0 }, top);
    const finger = svg("g", { opacity: 0 }, top);
    svg("circle", { cx: 0, cy: 0, r: 34, fill: "rgba(255,255,255,.16)", stroke: "rgba(255,255,255,.75)", "stroke-width": 2 }, finger);
    const fdot = svg("circle", { cx: 0, cy: 0, r: 12, fill: "rgba(255,255,255,.85)" }, finger);

    L = { cam, redGlow, ringGlow, greenGlow, eb, head, ring, ticks, track, arc, arcGlow, head2, ripples, safeRipple, trail, ringLbl, ringLbl2, count,
      safe, bal, funds, keyIc, stA, stB, atk, sk, req, reqA, reqB, email, hook, phone, banner, bA, bB, cbtn, cap, finger, fdot, tapR, RX, RY, R };
  },

  update(t, k) {
    const { tw, seg, ease, lerp, clamp, set, C } = k;
    const st = (el, o, tf = "", blur = 0) => { el.style.opacity = clamp(o).toFixed(3); el.style.transform = tf; el.style.filter = blur > 0.05 ? `blur(${blur.toFixed(2)}px)` : "none"; };
    const TAP = 6.0;
    const out = tw(t, 9.45, 0.5, ease.inOutQuad);
    const done = tw(t, TAP, 0.45, ease.outCubic); // cancel resolution

    // camera: slow push-in, tiny settle on the tap, lift on exit
    const push = 1 + 0.03 * ease.inOutQuad(seg(t, 0, 10)) + 0.006 * Math.sin(Math.PI * seg(t, TAP, TAP + 0.5));
    L.cam.style.transform = `translateY(${(-50 * out).toFixed(1)}px) scale(${push.toFixed(4)})`;
    L.cam.style.opacity = (tw(t, 0, 0.3) * (1 - out)).toFixed(3);
    L.cam.style.filter = out > 0 ? `blur(${(out * 12).toFixed(2)}px)` : "none";

    // header
    const ebp = tw(t, 0.05, 0.5);
    st(L.eb, ebp, `translateY(${(10 * (1 - ebp)).toFixed(1)}px)`);
    L.head.update(t - 0.15);

    // Safe card lands (0.5)
    const sp = tw(t, 0.5, 0.7, ease.outQuart);
    st(L.safe, sp, `translateY(${(36 * (1 - sp)).toFixed(1)}px) scale(${(0.97 + 0.03 * sp).toFixed(4)})`, 8 * (1 - sp));

    // attacker slides up (1.4), key stolen (1.95–2.45)
    const ap = tw(t, 1.4, 0.6, ease.outQuart);
    const aDim = tw(t, TAP + 0.3, 0.6);
    st(L.atk, ap * (1 - 0.6 * aDim), `translateY(${(40 * (1 - ap)).toFixed(1)}px)`, 8 * (1 - ap));
    L.atk.style.filter = (ap < 1 ? `blur(${(8 * (1 - ap)).toFixed(2)}px) ` : "") + (aDim > 0 ? `grayscale(${aDim.toFixed(2)})` : "");
    set(L.redGlow, { opacity: (0.9 * tw(t, 1.4, 0.8) * (1 - tw(t, TAP, 0.8))).toFixed(3) });
    const steal = tw(t, 1.95, 0.5, ease.inOutCubic);
    const stolen = seg(t, 1.95, 2.05);
    L.keyIc.style.color = mix(C.muted, C.danger, stolen);
    L.stA.style.opacity = (1 - stolen).toFixed(3);
    const sb = tw(t, 1.95, 0.4, (p) => ease.outBack(p, 2.2));
    L.stB.style.opacity = stolen.toFixed(3);
    L.stB.style.transform = `scale(${(0.8 + 0.2 * sb).toFixed(4)})`;
    // key flight: Safe key row (124,564) → attacker card (520,688), arcing outwards
    const kx = lerp(124, 520, steal), ky = lerp(564, 688, steal) - Math.sin(Math.PI * steal) * 60;
    const ks = 0.7 + 0.3 * steal + 0.35 * Math.sin(Math.PI * steal);
    L.sk.style.left = `${kx.toFixed(1)}px`; L.sk.style.top = `${ky.toFixed(1)}px`;
    st(L.sk, (t >= 1.95 ? Math.min(1, seg(t, 1.95, 2.05) + 0) : 0) * ap * (1 - 0.6 * aDim), `rotate(${(-40 * Math.sin(Math.PI * steal)).toFixed(1)}deg) scale(${ks.toFixed(3)})`);

    // ring draws in (2.4–3.0)
    const rin = tw(t, 2.4, 0.7, ease.outCubic);
    L.ring.setAttribute("opacity", rin.toFixed(3));
    L.ring.setAttribute("transform", `translate(${L.RX} ${L.RY}) scale(${(0.9 + 0.1 * rin).toFixed(4)}) translate(${-L.RX} ${-L.RY})`);
    // countdown: 24:00:00 fast-forwarding from 3.0 until the tap, then frozen
    const cT = clamp(t, 3.0, TAP) - 3.0;
    const ff = cT * 2417 + cT * cT * 2643; // accelerating fast-forward (seconds of delay elapsed)
    const remain = Math.max(0, 86400 - ff);
    const e = 1 - remain / 86400;
    const hh = Math.floor(remain / 3600), mm = Math.floor((remain % 3600) / 60), ss = Math.floor(remain % 60);
    L.count.textContent = `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
    const cin = tw(t, 2.7, 0.4);
    st(L.count, cin, `translateY(${(10 * (1 - cin)).toFixed(1)}px)`);
    L.count.style.color = mix("#FFFFFF", "#8A8A90", done);
    st(L.ringLbl, cin * (1 - seg(t, TAP, TAP + 0.15)));
    const l2 = tw(t, TAP + 0.15, 0.3);
    st(L.ringLbl2, l2, `translateY(${(8 * (1 - l2)).toFixed(1)}px)`);
    const draw = tw(t, 2.45, 0.6, ease.inOutCubic);
    const arcCol = mix(C.accent, C.safe, tw(t, TAP, 0.22, ease.inOutQuad));
    for (const a of [L.arc, L.arcGlow]) {
      if (t < 3.0) set(a, { "stroke-dasharray": `${draw.toFixed(4)} 1`, "stroke-dashoffset": 0 });
      else set(a, { "stroke-dasharray": `${(1 - e).toFixed(4)} 1`, "stroke-dashoffset": (-e).toFixed(4) });
      a.setAttribute("stroke", arcCol);
    }
    L.arc.setAttribute("visibility", draw > 0.001 ? "visible" : "hidden");
    L.arcGlow.setAttribute("opacity", (0.2 + 0.1 * Math.sin(t * 6) * (1 - done)).toFixed(3));
    const ha = (t < 3.0 ? draw : e) * Math.PI * 2 - Math.PI / 2;
    set(L.head2, { cx: (L.RX + Math.cos(ha) * L.R).toFixed(2), cy: (L.RY + Math.sin(ha) * L.R).toFixed(2), opacity: (seg(t, 2.5, 2.6) * (1 - done)).toFixed(3) });
    L.ticks.forEach((el, i) => {
      const a = i / 60, live = a >= e - 0.0001;
      el.setAttribute("stroke", t >= 3.0 && !live ? "#1E1E22" : (i % 5 === 0 ? "#4A4A52" : "#34343A"));
      el.setAttribute("opacity", seg(rin, a * 0.6, a * 0.6 + 0.4).toFixed(3));
    });
    set(L.ringGlow, { opacity: (0.75 * rin * (1 - done)).toFixed(3) });
    set(L.greenGlow, { opacity: (0.9 * done * (1 - 0.4 * tw(t, 7.5, 1.5))).toFixed(3) });
    // broadcast ripples as the alerts fire
    L.ripples.forEach((c, i) => {
      const p = seg(t, 3.4 + i * 0.3, 4.4 + i * 0.3);
      set(c, { r: (L.R + 20 + 240 * ease.outCubic(p)).toFixed(1), opacity: (p > 0 && p < 1 ? 0.45 * (1 - p) : 0).toFixed(3) });
    });
    const gp = seg(t, TAP, TAP + 1.0);
    set(L.safeRipple, { r: (L.R + 300 * ease.outCubic(gp)).toFixed(1), opacity: (gp > 0 && gp < 1 ? 0.7 * (1 - gp) : 0).toFixed(3) });

    // request pill: out of the attacker card (2.45) into the ring (3.0)
    const rp = tw(t, 2.45, 0.6, ease.inOutCubic);
    const rx = lerp(610, L.RX, rp), ry = lerp(712, 630, rp) - Math.sin(Math.PI * rp) * 40;
    const rs = lerp(0.7, 0.78, rp) + 0.2 * Math.sin(Math.PI * rp) + 0.04 * Math.sin(Math.PI * seg(t, 3.0, 3.25));
    const stamp = tw(t, 6.2, 0.35, (p) => ease.outBack(p, 2.4));
    const flip = seg(t, 6.15, 6.3);
    L.req.style.left = `${(rx - 160).toFixed(1)}px`; L.req.style.top = `${(ry - 38).toFixed(1)}px`;
    st(L.req, seg(t, 2.45, 2.6), `scale(${(rs * (t > 6.15 ? lerp(1.12, 1, stamp) : 1)).toFixed(4)})`, 4 * Math.sin(Math.PI * rp));
    L.req.style.borderColor = flip > 0.5 ? "rgba(89,212,153,.4)" : "rgba(255,79,79,.35)";
    L.reqA.style.opacity = (1 - flip).toFixed(3);
    L.reqB.style.opacity = flip.toFixed(3);
    L.trail.setAttribute("opacity", (0.6 * seg(t, 2.45, 2.7) * (1 - seg(t, 3.0, 3.6))).toFixed(3));
    L.trail.setAttribute("stroke-dashoffset", (-t * 40).toFixed(1));

    // alerts: phone (3.3, banner drops 3.5), email (3.8), webhook (4.1)
    const pp = tw(t, 3.25, 0.6, ease.outQuart);
    st(L.phone, pp, `translateY(${(50 * (1 - pp)).toFixed(1)}px)`, 8 * (1 - pp));
    const bp = tw(t, 3.5, 0.55, (p) => ease.spring(p, 9, 6));
    st(L.banner, seg(t, 3.5, 3.65), `translateY(${(-60 * (1 - bp)).toFixed(1)}px) scale(${(0.92 + 0.08 * bp).toFixed(4)})`);
    const chipIn = (el, a) => {
      const p = tw(t, a, 0.5, (q) => ease.outBack(q, 1.6));
      st(el, seg(t, a, a + 0.2) * (1 - 0.35 * done), `translateX(${(-50 * (1 - p)).toFixed(1)}px) scale(${(0.9 + 0.1 * p).toFixed(4)})`);
    };
    chipIn(L.email, 3.8); chipIn(L.hook, 4.1);
    // cancel button press + banner flips to the cancelled state
    const press = seg(t, 5.85, 6.0) * (1 - seg(t, 6.0, 6.2));
    L.cbtn.style.transform = `scale(${(1 - 0.06 * press).toFixed(4)})`;
    L.cbtn.style.background = mix(C.accent, "#FF8F8F", press);
    const bf = tw(t, 6.24, 0.26);
    L.bA.style.opacity = (1 - seg(t, 6.1, 6.22)).toFixed(3);
    L.bB.style.opacity = bf.toFixed(3);
    L.bB.style.transform = `translateY(${(8 * (1 - bf)).toFixed(1)}px)`;

    // finger: enters 4.9, reaches Cancel 5.75, taps at 6.0, lifts away 6.25
    const CX = 1444 + 9 + 5 + 18 + 76, CY = 300 + 9 + 241 + 188 + 28; // Cancel centre
    const fm = tw(t, 4.9, 0.85, ease.inOutCubic), fl = tw(t, 6.25, 0.6, ease.inCubic);
    const fx = lerp(1760, CX, fm) + 70 * fl, fy = lerp(1040, CY, fm) + 160 * fl;
    const fpress = seg(t, 5.85, 6.0) * (1 - seg(t, 6.05, 6.25));
    L.finger.setAttribute("transform", `translate(${fx.toFixed(1)} ${fy.toFixed(1)}) scale(${(1 - 0.18 * fpress).toFixed(3)})`);
    L.finger.setAttribute("opacity", (tw(t, 4.9, 0.3) * (1 - fl)).toFixed(3));
    set(L.fdot, { r: (12 + 6 * fpress).toFixed(1) });
    const tr = seg(t, TAP, TAP + 0.6);
    set(L.tapR, { cx: CX, cy: CY, r: (30 + 80 * ease.outCubic(tr)).toFixed(1), opacity: (tr > 0 && tr < 1 ? 0.8 * (1 - tr) : 0).toFixed(3) });

    // funds stay (6.6)
    const fp = tw(t, 6.6, 0.45, (p) => ease.outBack(p, 2));
    st(L.funds, seg(t, 6.6, 6.75), `scale(${(0.85 + 0.15 * fp).toFixed(4)})`);
    const glowB = Math.sin(Math.PI * seg(t, 6.6, 7.6));
    L.bal.style.textShadow = glowB > 0 ? `0 0 ${(30 * glowB).toFixed(1)}px rgba(89,212,153,${(0.55 * glowB).toFixed(3)})` : "none";

    // caption (7.0)
    L.cap.update(t - 7.0);
  },
};
