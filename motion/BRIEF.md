# Yarrow explainer film v2 — production brief

A 72.0-second, 1920×1080, 30 fps motion-graphics film that explains **Yarrow**: private cash and a delayed-withdrawal Safe on Robinhood Chain.
The look is the website's: **Raycast-style**. Near-black (#070708), coral accent (#FF6363), glass cards with hairline borders,
keycaps, diagonal coral light beams, Plus Jakarta Sans (bold, tight tracking) and JetBrains Mono for addresses and numbers.
Tone: premium, precise, calm confidence. Generous negative space, one idea per moment, crisp motion with confident easing.
Nothing ornamental that doesn't explain something. Think Apple keynote / Raycast / Linear launch film, not crypto hype.

Files (all in `motion/`):
- `timeline.json`: **the contract**. Scene windows (GLOBAL seconds), the story for every scene, cue types, music sections. Do not edit.
- `kit.js`: helpers. **Read it fully first.** Do not edit. Highlights:
  `seg`, `tw`, `ease.*` (incl. `spring`, `outBack`), `rng(seed)`, `svg`, `div`, `set`, `css`, `layer(root)`, `place`, `typed`, `drawable`,
  `words` (word-by-word reveal; `accentWords` colours words coral), `eyebrow` (small coral label), `stext`, `card`,
  `glass` (glass card), `keycap` (HTML keycap with `update(press)`), `beams` (coral light beams), `logo` (the Yarrow mark with a grow reveal),
  colours `C`, fonts `F`, `BPM = 120` (beat 0.5 s, bar 2.0 s).
  Shared SVG gradients you can reference from any SVG: `url(#glassFill)`, `url(#glassStroke)`, `url(#beamGrad)`, `url(#coralFade)` (radial coral glow).
- `film.html` / `film.js`: the engine. Do not edit. It mounts each scene into its own full-frame root and calls `update(localT)` each frame.
  Global overlays already exist: faint grid, slow coral ambient glow, vignette, grain, a chapter label bottom-left and a progress bar at the very bottom.
- `scenes/s1.js` and `scenes/s9.js`: reference scenes by the lead. **Copy their structure and quality bar.**
- `preview.mjs`: `node motion/preview.mjs <sceneId> <globalT> [globalT …]` writes 960×540 PNGs to `motion/out/preview/` and prints page errors.
  **LOOK at your frames with the Read tool** at many times across your window (at least 8), fix what looks off, look again.
  Combine several into one contact sheet to save time: `convert a.png b.png +append row.png; convert row1.png row2.png -append sheet.png` (ImageMagick is installed).

## Scene module contract

```js
let L; // module-level state built in mount
export default {
  async mount(root, k, meta) { /* build DOM/SVG once into root (a 1920×1080 div). Fonts are loaded; root is visible while mounting, so text can be measured. */ },
  update(t, k, meta) { /* t = LOCAL seconds since scene start (0 … dur). Set every animated property from t. */ },
};
```
- **Deterministic**: everything must be a pure function of `t`. No Math.random (use `k.rng(seed)` in mount), no Date, no CSS transitions/animations, no rAF.
  The renderer seeks to arbitrary times, sometimes backwards, so `update` must fully set state for any t.
- Build in `mount`. In `update`, only set attributes and styles. Keep it fast (a frame must update in well under 50 ms).
- Fully faded in by ~0.35 s; fully faded or lifted away by the end of the window (last ~0.5 s, matching a whoosh cue). Scenes hard-cut, so the first and last frames are near-empty background.
- Unique ids: if you create SVG `defs` (gradients, clipPaths, filters), prefix every id with your scene id (`s4-…`).

## Layout grid (consistent across scenes)
- Safe margins 96 px left and right. Content between y = 96 and y = 940. Bottom-left below y = 990 belongs to the chapter label.
- Standard header (when the story has a headline): `eyebrow` at (96, 104), headline with `words` at (96, 146), size 84, weight 700, maxWidth ≈ 1300.
  Or centred variants when the composition is symmetric. A supporting line ("caption") in muted text, 36–40 px, weight 500.
- Minimum text size 24 px (mono labels 22 px). This film will also be watched small on phones.
- Cards: `glass(...)` with r 20–28. Icon tiles: 56–72 px rounded squares with a soft gradient (coral, info blue, safe green, warn yellow, violet).
- Colour discipline: mostly white/grey on black; coral is the single accent; green only for "verified / covered / cancelled-safely", red-danger only for the attacker.

## Copy rules (strict)
- Use the story text from timeline.json; you may tighten wording but not change meaning. Sentence case. No em dashes "—" and no middle dots " · " in on-screen text.
- Never claim: "anonymous", "untraceable", "unhackable", "guaranteed", "risk-free", "insured", "bank-grade", "quantum-proof", "quantum-safe", "fully post-quantum".
- Facts you may show: browser-generated Groth16 proofs; fixed denominations (USDG 10, 50, 100, 500, 1,000, 5,000; WETH 0.01 to 1); a note stays on your device;
  Safe withdrawals wait out a delay (default 24 hours); alerts by email, push and webhook with a one-tap cancel; a 24-word recovery phrase that signs with
  hash-based WOTS+ signatures to freeze the Safe and sweep funds to a new address, and the key can be rotated; spending limits; payment links;
  split and schedule; passkey unlock; attack simulator; custodial, unaudited, live proof of reserves; company wallet 0xd1e6…c153; Robinhood Chain.
- Invented example values are fine when they're clearly illustrative (addresses like 0x7a3f…91c2, a 5,000 USDG request).

## Sound cues
Write your cues to `motion/cues/<sceneId>.json`: a JSON array of `{ "t": GLOBAL_SECONDS, "type": "<cue type>", ...params }`, using only the cue types
listed in `timeline.json` → `cue_types` (with their params: `pitch`, `len`). Put a cue on every meaningful visual event (key presses, cards landing,
the proof verifying, the alert arriving, the cancel tap, a whoosh at the scene exit…), but keep it musical and uncluttered: typically 8–18 cues per scene.
Align big moments to the beat grid where you can (beats every 0.5 s from 0.0).

## When you finish
Report: what the scene shows beat by beat (local times), the cue list, and anything you could not do. Do not touch other scenes' files.
