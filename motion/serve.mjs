// Tiny static server for the film (module imports and fetch need http, not file://).
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = fileURLToPath(new URL(".", import.meta.url));
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".png": "image/png" };
export function serve(port = 0) {
  return new Promise((res) => {
    const srv = createServer(async (req, rsp) => {
      const p = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^(\.\.[/\\])+/, "");
      try { const body = await readFile(join(ROOT, p === "/" ? "film.html" : p)); rsp.writeHead(200, { "content-type": TYPES[extname(p)] ?? "application/octet-stream", "cache-control": "no-store" }); rsp.end(body); }
      catch { rsp.writeHead(404); rsp.end("not found"); }
    });
    srv.listen(port, "127.0.0.1", () => res({ srv, url: `http://127.0.0.1:${srv.address().port}` }));
  });
}
