// Local preview: shows README.md in light and dark, side by side, at GitHub's README width.
// Usage: node profile/preview.mjs   then open http://localhost:4173
import { createServer } from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, normalize, extname } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.PORT) || 4173;
const README_WIDTH = 830; // width of the README box on a GitHub profile page

/** README.md with every <picture> swapped for the image of one mode. */
function readmeFor(mode) {
  const md = readFileSync(join(root, "README.md"), "utf8").replace(/<!--[\s\S]*?-->/g, "");
  return md
    .replace(/<picture>[\s\S]*?<img src="([^"]+)-light\.svg"([^>]*)><\/picture>/g, (_, base, rest) => `<img src="${base}-${mode}.svg"${rest}>`)
    .split(/\n{2,}/)
    .map((block) => `<p>${block.trim()}</p>`)
    .join("\n");
}

function page() {
  const column = (mode, bg, fg) => `
    <section style="background:${bg};color:${fg}">
      <h2>${mode} mode</h2>
      <article class="readme">${readmeFor(mode)}</article>
    </section>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Profile README preview</title>
<style>
  body{margin:0;font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:#f6f8fa}
  header{padding:12px 20px;display:flex;gap:16px;align-items:center;border-bottom:1px solid #d0d7de;background:#fff}
  main{display:flex;flex-wrap:wrap;gap:24px;padding:24px;justify-content:center}
  section{padding:16px 24px 24px;border-radius:8px;border:1px solid #d0d7de}
  section h2{font-size:12px;text-transform:uppercase;letter-spacing:.08em;opacity:.6;margin:0 0 12px}
  .readme{width:${README_WIDTH}px}
  .readme p{margin:0 0 16px}
  .readme img{max-width:100%;vertical-align:middle}
  button{font:inherit;padding:6px 12px;border-radius:6px;border:1px solid #d0d7de;background:#f6f8fa;cursor:pointer}
</style></head><body>
<header><b>Profile README preview</b><span>README width ${README_WIDTH}px, light and dark as GitHub shows them</span>
<button onclick="document.querySelectorAll('img').forEach(i=>{const u=new URL(i.src);u.searchParams.set('r',Date.now());i.src=u})">Replay animations</button></header>
<main>${column("light", "#ffffff", "#1f2328")}${column("dark", "#0d1117", "#e6edf3")}</main>
</body></html>`;
}

const types = { ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".html": "text/html" };
createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (path === "/") return res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(page());
  const file = normalize(join(root, path));
  if (!file.startsWith(root) || !existsSync(file) || !statSync(file).isFile()) return res.writeHead(404).end("Not found");
  res.writeHead(200, { "content-type": types[extname(file)] || "application/octet-stream", "cache-control": "no-store" }).end(readFileSync(file));
}).listen(PORT, () => console.log(`Preview: http://localhost:${PORT}`));
