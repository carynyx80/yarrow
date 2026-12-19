// Copies the motion film (scenes, kit, fonts, timeline) into public/story so the homepage scroll story can embed it.
import { cpSync, mkdirSync, rmSync } from "node:fs";
const out = new URL("../public/story/", import.meta.url), src = new URL("../motion/", import.meta.url);
rmSync(new URL("film.html", out), { force: true });
for (const d of ["scenes", "fonts"]) rmSync(new URL(d, out), { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const f of ["film.html", "film.js", "kit.js", "timeline.json"]) cpSync(new URL(f, src), new URL(f, out));
for (const d of ["scenes", "fonts"]) cpSync(new URL(d + "/", src), new URL(d + "/", out), { recursive: true });
console.log("story copied");
