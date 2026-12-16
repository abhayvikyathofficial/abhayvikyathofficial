// Builds one self-contained SVG card: embedded font (only the letters used), CSS keyframe loops, no scripts.
import { readFileSync } from "node:fs";
import subsetFont from "subset-font";

const FONT_FILES = {
  400: new URL("../fonts/JetBrainsMono-Regular.ttf", import.meta.url),
  700: new URL("../fonts/JetBrainsMono-Bold.ttf", import.meta.url),
};
const fontCache = {};
const fontData = (weight) => (fontCache[weight] ??= readFileSync(FONT_FILES[weight]));

/** JetBrains Mono is monospaced: every character is 0.6em wide. */
export const textWidth = (str, size) => [...str].length * size * 0.6;

export const esc = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Splits text into lines of at most `max` characters, breaking at spaces. */
export function wrap(text, max) {
  const lines = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    if (line && (line + " " + word).length > max) lines.push(line), (line = word);
    else line = line ? line + " " + word : word;
  }
  if (line) lines.push(line);
  return lines;
}

const r2 = (n) => Math.round(n * 100) / 100;

export class Card {
  /**
   * @param {object} o
   * @param {number} o.w width
   * @param {number} o.h height
   * @param {object} o.theme colours (see theme.mjs)
   * @param {number} [o.cycle] seconds for one build, hold, clear loop
   * @param {string} [o.label] accessible title
   */
  constructor({ w, h, theme, cycle = 12, label = "" }) {
    Object.assign(this, { w, h, theme, cycle, label });
    this.parts = [];
    this.defs = [];
    this.rules = [];
    this.chars = { 400: new Set(), 700: new Set() };
    this.delays = new Map();
    this.used = new Set();
  }

  add(...markup) {
    this.parts.push(...markup);
    return this;
  }

  def(markup) {
    this.defs.push(markup);
  }

  css(rule) {
    this.rules.push(rule);
  }

  /**
   * Class names for an animated element: the animation (pop, fade, drop, flip, lit, sweep) plus a
   * shared delay class, so thousands of squares don't each carry their own style attribute.
   */
  anim(kind, delay = 0) {
    this.used.add(kind);
    const key = Math.round(delay * 50); // 20ms steps
    if (!this.delays.has(key)) this.delays.set(key, `d${key}`);
    return `${kind} d${key}`;
  }

  /** A text element; also records its characters so the embedded font holds exactly those. */
  text(x, y, str, { size = 16, weight = 400, fill = this.theme.text, anchor = "start", cls = "", extra = "" } = {}) {
    for (const ch of String(str)) this.chars[weight].add(ch);
    const a = anchor === "start" ? "" : ` text-anchor="${anchor}"`;
    const w = weight === 400 ? "" : ` font-weight="${weight}"`;
    const c = cls ? ` class="${cls}"` : "";
    return `<text x="${r2(x)}" y="${r2(y)}" font-size="${size}"${w} fill="${fill}"${a}${c}${extra}>${esc(str)}</text>`;
  }

  /** One square of the grid. */
  square(x, y, s, fill, cls = "", rx = Math.max(1.5, s * 0.18)) {
    const c = cls ? ` class="${cls}"` : "";
    return `<rect x="${r2(x)}" y="${r2(y)}" width="${r2(s)}" height="${r2(s)}" rx="${r2(rx)}" fill="${fill}"${c}/>`;
  }

  /** Small "Sample data" tag, shown on cards that had no fetched data to draw. */
  sampleTag(x, y) {
    const label = "Sample data";
    const w = textWidth(label, 12) + 16;
    return `<g>${`<rect x="${x - w}" y="${y}" width="${w}" height="22" rx="4" fill="none" stroke="${this.theme.text2}" stroke-dasharray="3 3"/>`}${this.text(x - w / 2, y + 15, label, { size: 12, fill: this.theme.text2, anchor: "middle" })}</g>`;
  }

  keyframes() {
    const T = this.cycle;
    const p = (sec) => r2((sec / T) * 100); // seconds into the loop -> percent
    const hold = 86; // finished card stays up until 86% of the loop
    const out = 91;
    const k = {
      pop: `0%{opacity:0;transform:scale(.2)}${p(0.28)}%{opacity:1;transform:scale(1.18)}${p(0.45)}%{opacity:1;transform:scale(1)}${hold}%{opacity:1;transform:scale(1)}${out}%,100%{opacity:0;transform:scale(.2)}`,
      fade: `0%{opacity:0;transform:translateY(8px)}${p(0.5)}%{opacity:1;transform:translateY(0)}${hold}%{opacity:1;transform:translateY(0)}${out}%,100%{opacity:0;transform:translateY(0)}`,
      drop: `0%{opacity:0;transform:translateY(-70px)}${p(0.3)}%{opacity:1;transform:translateY(3px)}${p(0.42)}%{transform:translateY(0)}${hold}%{opacity:1;transform:translateY(0)}${out}%,100%{opacity:0;transform:translateY(0)}`,
      flip: `0%{opacity:0;transform:scaleX(0)}${p(0.35)}%{opacity:1;transform:scaleX(-.15)}${p(0.6)}%{opacity:1;transform:scaleX(1)}${hold}%{opacity:1;transform:scaleX(1)}${out}%,100%{opacity:0;transform:scaleX(0)}`,
      // lit squares (the name, the streak) switch on, then go out a little before the rest clears
      lit: `0%{opacity:0}${p(0.25)}%{opacity:1}${hold - 6}%{opacity:1}${out - 6}%,100%{opacity:0}`,
      // background squares that show up briefly while the card builds, then fade out for good
      ghost: `0%{opacity:0;transform:scale(.2)}${p(0.3)}%{opacity:.85;transform:scale(1)}${p(1.5)}%{opacity:.85;transform:scale(1)}${p(2.1)}%,100%{opacity:0;transform:scale(.6)}`,
      // a highlight band crossing the header name once per loop; it rests off to the side
      sweep: `0%{transform:translateX(0)}${p(1.6)}%,100%{transform:translateX(${this.sweepDistance || 0}px)}`,
      // a line drawing itself (paths use pathLength="1"), then erasing with the clear
      draw: `0%{stroke-dashoffset:1}${p(this.drawSeconds || 1)}%{stroke-dashoffset:0}${hold}%{stroke-dashoffset:0}${out}%,100%{stroke-dashoffset:1}`,
    };
    return [...this.used].map((n) => `@keyframes ${n}{${k[n]}}`).join("");
  }

  async svg() {
    const T = this.cycle;
    const fonts = [];
    for (const weight of [400, 700]) {
      const chars = [...this.chars[weight]].join("");
      if (!chars) continue;
      const woff2 = await subsetFont(fontData(weight), chars, { targetFormat: "woff2" });
      fonts.push(`@font-face{font-family:"JBM";font-weight:${weight};src:url(data:font/woff2;base64,${woff2.toString("base64")}) format("woff2")}`);
    }
    const ease = {
      pop: "cubic-bezier(.3,.7,.4,1)",
      fade: "ease-out",
      drop: "cubic-bezier(.3,.8,.4,1)",
      flip: "ease-out",
      lit: "ease-in-out",
      sweep: "ease-in-out",
      draw: "linear",
      ghost: "ease-out",
    };
    const animRules = [...this.used]
      .map((n) => `.${n}{animation:${n} ${T}s ${ease[n]} infinite both;transform-box:fill-box;transform-origin:center}`)
      .join("");
    const delayRules = [...this.delays.keys()].sort((a, b) => a - b).map((k) => `.d${k}{animation-delay:${r2(k / 50)}s}`).join("");
    const style =
      fonts.join("") +
      `text{font-family:"JBM",ui-monospace,monospace}` +
      this.keyframes() +
      animRules +
      delayRules +
      this.rules.join("") +
      // the finished card is the resting state: without motion, nothing moves and everything shows
      `@media (prefers-reduced-motion:reduce){*{animation:none!important}}`;
    const t = this.theme;
    return (
      `<svg xmlns="http://www.w3.org/2000/svg" width="${this.w}" height="${this.h}" viewBox="0 0 ${this.w} ${this.h}" role="img" aria-label="${esc(this.label)}">` +
      `<title>${esc(this.label)}</title>` +
      `<style>${style}</style>` +
      (this.defs.length ? `<defs>${this.defs.join("")}</defs>` : "") +
      `<rect x="0.5" y="0.5" width="${this.w - 1}" height="${this.h - 1}" rx="14" fill="${t.card}" stroke="${t.border}"/>` +
      this.parts.join("") +
      `</svg>\n`
    );
  }
}
