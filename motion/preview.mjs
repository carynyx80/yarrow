// Usage: node motion/preview.mjs <sceneId|all> <t1> [t2 ...]   (t = GLOBAL seconds)
// Writes motion/out/preview/<scene>-<t>.png at 960x540 and prints console errors.
import { chromium } from "/opt/node-tools/node_modules/playwright/index.mjs";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { serve } from "./serve.mjs";
const [id = "all", ...ts] = process.argv.slice(2);
const out = fileURLToPath(new URL("./out/preview/", import.meta.url)); mkdirSync(out, { recursive: true });
const { srv, url } = await serve();
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 0.5 });
const errs = []; p.on("pageerror", (e) => errs.push(String(e))); p.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") errs.push(m.text()); });
await p.goto(url + "/film.html" + (id === "all" ? "" : `?only=${id}`)); await p.waitForFunction(() => window.__ready, null, { timeout: 30000 });
for (const t of ts) { await p.evaluate((t) => window.render(+t), t); const f = `${out}${id}-${(+t).toFixed(2)}.png`; await p.locator("#stage").screenshot({ path: f }); console.log(f); }
if (errs.length) console.log("ERRORS:\n" + errs.join("\n")); else console.log("no errors");
await b.close(); srv.close();
