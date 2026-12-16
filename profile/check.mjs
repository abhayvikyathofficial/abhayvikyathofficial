// Checks every card follows GitHub's rules and README.md points at real files with alt text.
// Usage: node profile/check.mjs   (exits with an error if anything is wrong)
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import sharp from "sharp";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const cardsDir = join(here, "cards");
const problems = [];
const fail = (file, msg) => problems.push(`${file}: ${msg}`);

const files = readdirSync(cardsDir).filter((f) => f.endsWith(".svg"));
for (const f of files) {
  const svg = readFileSync(join(cardsDir, f), "utf8");
  // a strict XML parser (librsvg via sharp) must accept it and draw it at the declared size
  try {
    const meta = await sharp(Buffer.from(svg)).metadata();
    const [, w, h] = svg.match(/<svg[^>]*width="(\d+)" height="(\d+)"/) || [];
    if (meta.width !== Number(w) || meta.height !== Number(h)) fail(f, `renders at ${meta.width}x${meta.height}, expected ${w}x${h}`);
  } catch (e) {
    fail(f, `not valid SVG: ${e.message.split("\n")[0]}`);
  }
  if (/<script/i.test(svg)) fail(f, "contains a script");
  if (/\son[a-z]+=/i.test(svg)) fail(f, "has an event handler attribute");
  if (/:hover/.test(svg)) fail(f, "uses :hover (images can't be hovered)");
  if (/(?:href|src)="(?!#|data:)/.test(svg)) fail(f, "links to an outside file");
  if (/url\((?!#|data:)/.test(svg)) fail(f, "loads an outside url()");
  if (/<text/.test(svg) && !/@font-face\{font-family:"JBM"[^}]*data:font\/woff2;base64,/.test(svg)) fail(f, "text without the embedded font");
  if (!/prefers-reduced-motion:reduce/.test(svg)) fail(f, "missing the reduced-motion rule");
  if (!/<title>[^<]+<\/title>/.test(svg)) fail(f, "missing a title");
}

// every card exists in both modes
const names = new Set(files.map((f) => f.replace(/-(light|dark)\.svg$/, "")));
for (const n of names) for (const m of ["light", "dark"]) if (!files.includes(`${n}-${m}.svg`)) fail(`${n}`, `no ${m} version`);

// README: every image exists and has alt text
const readme = readFileSync(join(root, "README.md"), "utf8");
for (const [, src] of readme.matchAll(/(?:src|srcset)="([^"]+)"/g)) if (!existsSync(join(root, src))) fail("README.md", `missing ${src}`);
for (const img of readme.match(/<img [^>]*>/g) || []) if (!/alt="[^"]+"/.test(img)) fail("README.md", `image without alt text: ${img.slice(0, 80)}`);

if (problems.length) {
  console.error(`${problems.length} problem(s):\n` + problems.map((p) => "  - " + p).join("\n"));
  process.exit(1);
}
console.log(`All ${files.length} cards are valid SVG and follow GitHub's rules; README images all exist and have alt text.`);
