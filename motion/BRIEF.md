# Yarrow explainer film — production brief

A 68.4-second, 1920×1080, 30 fps motion-graphics film that explains **Yarrow**: private cash and a delayed-withdrawal Safe on Robinhood Chain.
The tone is premium, calm and *very clean*: think Apple keynote or Stripe Sessions, not crypto hype. It uses generous negative space,
one idea per moment, crisp motion with confident easing, and nothing ornamental that doesn't explain something.

Files (all in `motion/`):
- `timeline.json`: **the contract**. Scene windows, story per scene, and the audio cue sheet (exact times in GLOBAL seconds). Do not edit.
- `kit.js`: helpers (easing, `seg`/`tw`, `svg`, `div`, `layer`, `words`, `eyebrow`, `stext`, `card`, `place`, `drawable`, `yarrow`, `rng`, colours `C`, fonts `F`). Do not edit. Read it fully first.
- `film.html`: the engine. Do not edit. It mounts each scene into its own full-frame root and calls `update(localT)` each frame.
  Global overlays already exist: film grain, vignette, a slow ambient glow, a chapter indicator at bottom-left and a progress bar at the very bottom.
- `scenes/s1.js` and `scenes/s8.js`: reference scenes by the lead. Copy their structure.
- `preview.mjs`: `node motion/preview.mjs <sceneId> <globalT> [globalT …]` writes 960×540 PNGs to `motion/out/preview/` and prints page errors. LOOK at your frames with the Read tool.

## Scene module contract

```js
let L; // module-level state built in mount
export default {
  async mount(root, k, meta) { /* build DOM/SVG once into root (a 1920×1080 div). Fonts are loaded; root is visible while mounting, so text can be measured. */ },
  update(t, k, meta) { /* t = LOCAL seconds since scene start (0 … dur). Set every animated property from t. */ },
};
```
- **Deterministic**: everything must be a pure function of `t`. Don't use Math.random (use `k.rng(seed)` in mount), Date, CSS transitions or animations, or rAF.
  The renderer seeks to arbitrary times, sometimes backwards, so update must fully set state for any t.
- Build in `mount`. In `update`, only set attributes and styles.
- Your scene must be fully faded in by ~0.35s and fully faded or lifted away by the end of its window (the last ~0.5–0.6s, matching the whoosh cue). Scenes hard-cut to each other, so the first and last frames should be near-empty background.

## Layout grid (keep it consistent across scenes)
- Safe margins: 96px left and right. Content stays between y=96 and y=900; the chapter indicator owns the bottom-left (y > 990).
- **Eyebrow** (when the story has one): `k.eyebrow(root, "PRIVATE CASH", { x: 96, y: 112 })`, which is mono uppercase and muted.
- **Headline**: `k.words(root, "…", { x: 96, y: 150, size: 88 })`, Instrument Serif and word-by-word reveal. Start it at local ~0.1–0.3s.
  It may use `italicWords: ["fixed"]` to set one key word in accent italic (use this at most once per scene).
- **Caption** (secondary sentence later in the scene): `k.words(root, "…", { x: 96, y: 860, size: 34, font: k.F.ui, color: k.C.muted, letterSpacing: "0", stagger: 0.04 })`.
- The main visual lives in the region x ∈ [96, 1824], y ∈ [300, 820], usually centred or right-weighted.
- Text sizes: labels inside visuals use `F.mono` at 18–24px (uppercase with letter-spacing for tags) or `F.ui` at 22–28px. Nothing under 16px.

## Visual language
- Background `C.bg` (#0B0B0D). Accent `C.accent` (#C9B99A, warm sand) is the hero colour. Text is `C.text` (warm white), with `C.muted` and `C.faint` for secondary.
  Use `C.safe` (green) only for success, `C.warn` for warnings, `C.danger` for break/cancel, and `C.info` (blue) only for "frozen".
- Cards use `C.surface` fill, a `C.lineStrong` 1.5px stroke and 18–24px radius. Lines are 1.5–2px. No drop shadows except a soft accent glow (radial gradient) behind a focal moment.
- Motion: things enter with `ease.outCubic`/`outExpo`, pop with `outBack`, and exit with `inCubic`. Stagger groups 40–90ms. Avoid linear motion except for continuous rotation.
  Add subtle life: slow continuous drift or rotation on focal objects, so nothing is ever 100% static for more than ~1.5s.
- **Sync**: every cue in `timeline.json` for your scene's window marks a visual event. Make the visual beat land *exactly* on the cue time
  (for example, a coin lands at 15.00, a node lights at 9.60, a check snaps at 27.00). Convert: local = global − scene.start.
- Coins: a circle (r≈46) in accent with a darker inner ring and a mono label such as "100" with "USDG" under it. Keep coins identical; that's the point.
- Addresses: mono, shortened like `0x3f9a…c41e`.

## Words: honesty rules (hard requirements)
Yarrow runs in **custodial, off-chain settlement mode**, is **unaudited**, and its proofs hide *which deposit* a withdrawal came from.
- Never use: "fully post-quantum", "quantum-proof", "quantum-safe", "unhackable", "untraceable", "anonymous", "guaranteed", "risk-free", "insured", "bank-grade".
- Use the scene text given in `timeline.json` story strings verbatim for headlines and captions. Don't invent numbers. The only figures allowed are the ones in the story strings
  (100 USDG, 99.75 USDG, 24 words, 24:00:00, 0.25% if needed).

## Done means
- Preview at least 8 times across your window, including the cue moments, and look at every frame. Check for: overlaps, text running off-frame, leftover dots or caps from zero-length strokes
  (use `k.drawable` or set `opacity 0` until a stroke has length), mis-synced beats, and empty-looking frames.
- No errors in preview output for your scene.
- Report back: what you built, the beat-to-time map you implemented, and any concerns.
