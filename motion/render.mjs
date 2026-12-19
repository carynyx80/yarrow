// Render the film: node motion/render.mjs [--workers 4] [--from 0] [--to 68.4] [--out motion/out/yarrow.mp4]
// Frames are rendered deterministically in parallel Chromium pages, encoded with x264, concatenated,
// then muxed with motion/audio/score.wav (if present).
import { chromium } from "/opt/node-tools/node_modules/playwright/index.mjs";
import { spawn } from "node:child_process";
import { writeFileSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { serve } from "./serve.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const tl = JSON.parse(readFileSync(here + "timeline.json", "utf8"));
const arg = (n, d) => { const i = process.argv.indexOf("--" + n); return i > 0 ? process.argv[i + 1] : d; };
const WORKERS = +arg("workers", 4), FROM = +arg("from", 0), TO = +arg("to", tl.duration);
const OUT = arg("out", here + "out/yarrow-explainer.mp4");
const tmp = here + "out/chunks/"; rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true });

const f0 = Math.round(FROM * tl.fps), f1 = Math.round(TO * tl.fps), N = f1 - f0;
const per = Math.ceil(N / WORKERS);
const { srv, url } = await serve();
const browser = await chromium.launch();
const t0 = Date.now();
let done = 0;

function ffmpeg(args) {
  const p = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: ["pipe", "inherit", "inherit"] });
  const finished = new Promise((res, rej) => p.on("close", (c) => (c === 0 ? res() : rej(new Error("ffmpeg exit " + c)))));
  return { p, finished };
}

async function worker(w) {
  const a = f0 + w * per, b = Math.min(f1, a + per);
  if (a >= b) return null;
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const errs = []; page.on("pageerror", (e) => errs.push(String(e)));
  await page.goto(url + "/film.html");
  await page.waitForFunction(() => window.__ready, null, { timeout: 60000 });
  const file = `${tmp}c${String(w).padStart(2, "0")}.mp4`;
  const enc = ffmpeg(["-f", "image2pipe", "-framerate", String(tl.fps), "-c:v", "png", "-i", "-", "-c:v", "libx264", "-preset", "slow", "-crf", "15", "-tune", "film", "-pix_fmt", "yuv420p", "-r", String(tl.fps), file]);
  const stage = page.locator("#stage");
  for (let f = a; f < b; f++) {
    await page.evaluate((t) => window.render(t), f / tl.fps);
    const buf = await stage.screenshot({ type: "png", animations: "disabled" });
    if (!enc.p.stdin.write(buf)) await new Promise((r) => enc.p.stdin.once("drain", r));
    done++;
    if (done % 60 === 0) process.stdout.write(`\r${done}/${N} frames  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
  enc.p.stdin.end(); await enc.finished; await page.close();
  if (errs.length) console.error(`\nworker ${w} page errors:\n` + errs.slice(0, 5).join("\n"));
  return file;
}

const files = (await Promise.all(Array.from({ length: WORKERS }, (_, w) => worker(w)))).filter(Boolean);
await browser.close(); srv.close();
console.log(`\nrendered ${N} frames in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
writeFileSync(tmp + "list.txt", files.map((f) => `file '${f}'`).join("\n"));
const silent = tmp + "video.mp4";
await ffmpeg(["-f", "concat", "-safe", "0", "-i", tmp + "list.txt", "-c", "copy", silent]).finished;
const audio = here + "audio/score.wav";
if (existsSync(audio) && FROM === 0) {
  await ffmpeg(["-i", silent, "-i", audio, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "320k", "-ar", "48000", "-t", String(TO), "-movflags", "+faststart", OUT]).finished;
} else {
  await ffmpeg(["-i", silent, "-c", "copy", "-movflags", "+faststart", OUT]).finished;
  if (!existsSync(audio)) console.log("(no audio yet: motion/audio/score.wav missing)");
}
console.log("wrote", OUT);
