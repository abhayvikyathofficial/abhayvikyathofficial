// The nine cards. Each function returns a finished SVG string for one theme (light or dark).
import { createHash } from "node:crypto";
import { Card, textWidth, wrap, esc } from "./svg.mjs";
import { faceShades, ramp, mix } from "./theme.mjs";
import { pixelWord } from "./pixelfont.mjs";
import { icon } from "./icons.mjs";
import { seeded, streaks, percents } from "./data.mjs";

const FULL = 1280;
const HALF = 630;
const accentText = (t) => t.squares[4]; // strongest red: readable on both card colours
const fmt = (n) => Number(n || 0).toLocaleString("en-US");
const fmtDate = (d) =>
  d ? new Date(d + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : "";
const clip = (s, max) => ([...s].length > max ? [...s].slice(0, max - 1).join("") + "…" : s);

/** Section prompt in the top-left corner, e.g. "$ git stats". */
function prompt(card, x, y, command) {
  return card.text(x, y, "$", { size: 17, weight: 700, fill: accentText(card.theme), cls: card.anim("fade", 0) }) +
    card.text(x + 18, y, command, { size: 17, fill: card.theme.text2, cls: card.anim("fade", 0.05) });
}

// ------------------------------------------------------------------ 1. Header
export async function header(cfg, t, face) {
  const card = new Card({ w: FULL, h: 420, theme: t, cycle: 14, label: `${cfg.fullName}. ${cfg.role}. ${cfg.location}.` });

  // Left: the photo as a 40x40 grid. Light mode maps dark pixels to strong shades, dark mode
  // maps bright pixels to strong shades, so the face reads correctly on both backgrounds.
  const shades = faceShades(t);
  const n = face.size;
  const cell = 340 / n;
  const fx = 40, fy = 40;
  face.bg.forEach((isBg, i) => {
    const x = i % n, y = Math.floor(i / n);
    const lum = face.lum[i];
    // light mode: a gentler curve keeps skin pale so the eyes, glasses and hair carry the face
    const strength = t.mode === "light" ? (1 - lum) ** 1.35 : lum;
    const fill = isBg ? t.squares[0] : shades[Math.round(strength * 6)];
    card.add(card.square(fx + x * cell, fy + y * cell, cell * 0.84, fill, card.anim("pop", (x + y) * 0.021), 1.6));
  });

  // Right: the name in a 5x7 pixel font, written into a random contribution graph.
  const word = pixelWord(cfg.shortName.slice(0, 8));
  const cols = Math.max(36, word.width + 6);
  const rows = 9;
  const size = Math.min(22, 800 / cols);
  const gx = 420, gy = 66;
  const offX = Math.floor((cols - word.width) / 2);
  const lit = new Set(word.cells.map(([c, r]) => `${c + offX},${r + 1}`));
  const rnd = seeded(cfg.username + ":header");
  // Around the letters the graph stays empty (a one-square halo), and elsewhere it only uses
  // the two faintest levels, so the lit name reads clearly against it.
  const nearName = (c, r) => [-1, 0, 1].some((dc) => [-1, 0, 1].some((dr) => lit.has(`${c + dc},${r + dr}`)));
  const levelOf = (c, r) => { const v = rnd(); return nearName(c, r) ? 0 : v < 0.6 ? 0 : v < 0.92 ? 1 : 2; };
  const clipRects = [];
  const litStart = 2.0;
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < rows; r++) {
      const x = gx + c * size, y = gy + r * size;
      card.add(card.square(x, y, size * 0.82, t.squares[levelOf(c, r)], card.anim("pop", 0.25 + c * 0.03 + rnd() * 0.2)));
      if (lit.has(`${c},${r}`)) {
        const sq = card.square(x, y, size * 0.82, t.squares[4], card.anim("lit", litStart + (c - offX) * 0.05 + r * 0.012));
        card.add(sq);
        clipRects.push(card.square(x, y, size * 0.82, "#000"));
      }
    }
  }
  // a soft light sweeps across the lit name once it is complete
  const band = 180;
  const sweepAt = litStart + word.width * 0.05 + 0.4;
  card.def(`<clipPath id="name">${clipRects.join("")}</clipPath>`);
  card.def(`<linearGradient id="glow" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#FFFFFF" stop-opacity="0"/><stop offset=".5" stop-color="#FFFFFF" stop-opacity=".55"/><stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/></linearGradient>`);
  card.sweepDistance = cols * size + band;
  card.add(`<g clip-path="url(#name)"><rect x="${gx - band}" y="${gy}" width="${band}" height="${rows * size}" fill="url(#glow)" class="${card.anim("sweep", sweepAt)}"/></g>`);

  // Role and location underneath
  card.add(card.text(gx, 46, "~ $ whoami", { size: 15, fill: t.text2, cls: card.anim("fade", 0.1) }));
  const roleLines = wrap(cfg.role, Math.floor(800 / (26 * 0.6)));
  roleLines.slice(0, 2).forEach((line, i) =>
    card.add(card.text(gx, 300 + i * 36, line, { size: 26, weight: 700, cls: card.anim("fade", sweepAt - 0.6 + i * 0.15) })));
  const locY = 300 + Math.min(roleLines.length, 2) * 36 + 10;
  card.add(card.square(gx, locY - 12, 13, t.squares[3], card.anim("pop", sweepAt)));
  card.add(card.text(gx + 24, locY, cfg.location, { size: 18, fill: t.text2, cls: card.anim("fade", sweepAt + 0.1) }));
  return card.svg();
}

// ------------------------------------------------------------------ 2. About (git log --graph)
export async function about(cfg, t) {
  const items = cfg.about;
  const rowH = 62;
  const H = 56 + 22 + items.length * rowH + 14;
  const card = new Card({ w: FULL, h: H, theme: t, cycle: 12, label: "About: " + items.map((c) => `${c.message} (${c.when})`).join("; ") });

  // terminal title bar
  [3, 2, 1].forEach((lvl, i) => card.add(card.square(26 + i * 20, 21, 13, t.squares[lvl], card.anim("pop", i * 0.08), 3)));
  card.add(card.text(100, 33, "git log --graph --oneline", { size: 15, fill: t.text2, cls: card.anim("fade", 0.1) }));
  card.add(`<rect x="1" y="56" width="${FULL - 2}" height="1" fill="${t.border}"/>`);

  const gxLine = 62;
  const cy = (i) => 56 + 22 + i * rowH + rowH / 2 - 6;
  const step = 0.4;
  // the branch line draws down as the commits appear
  card.drawSeconds = Math.max(0.4, (items.length - 1) * step);
  card.used.add("draw");
  card.add(`<path d="M${gxLine} ${cy(0)}V${cy(items.length - 1)}" stroke="${t.squares[2]}" stroke-width="3" fill="none" pathLength="1" stroke-dasharray="1" class="draw d10"/>`);
  card.delays.set(10, "d10");

  items.forEach((c, i) => {
    const y = cy(i);
    const at = 0.2 + i * step;
    card.add(card.square(gxLine - 9, y - 9, 18, i === 0 ? t.squares[4] : t.squares[3], card.anim("pop", at), 3));
    const hash = createHash("sha1").update(c.message).digest("hex").slice(0, 7);
    let x = 100;
    const parts = [card.text(x, y + 6, hash, { size: 18, weight: 700, fill: accentText(t) })];
    x += textWidth(hash + " ", 18);
    if (i === 0) {
      parts.push(card.text(x, y + 6, "(HEAD -> main)", { size: 18, weight: 700, fill: t.squares[3] }));
      x += textWidth("(HEAD -> main) ", 18);
    }
    const dateW = textWidth(c.when, 16);
    const room = Math.floor((FULL - 60 - dateW - x) / (18 * 0.6));
    parts.push(card.text(x, y + 6, clip(c.message, room), { size: 18 }));
    parts.push(card.text(FULL - 40, y + 6, c.when, { size: 16, fill: t.text2, anchor: "end" }));
    card.add(`<g class="${card.anim("fade", at + 0.08)}">${parts.join("")}</g>`);
  });
  return card.svg();
}

// ------------------------------------------------------------------ 3. Stack
export async function stack(cfg, t) {
  const tools = cfg.stack.slice(0, 16);
  const perRow = 8, gap = 16;
  const tile = (FULL - 80 - gap * (perRow - 1)) / perRow;
  const rowsN = Math.ceil(tools.length / perRow);
  const H = 76 + rowsN * tile + (rowsN - 1) * gap + 36;
  const card = new Card({ w: FULL, h: H, theme: t, cycle: 12, label: "Stack: " + tools.map((x) => x.name).join(", ") });
  card.add(prompt(card, 40, 48, "ls ~/stack"));
  card.add(card.text(FULL - 40, 48, `${tools.length} tools`, { size: 17, fill: t.text2, anchor: "end", cls: card.anim("fade", 0.1) }));
  tools.forEach((tool, i) => {
    const x = 40 + (i % perRow) * (tile + gap);
    const y = 76 + Math.floor(i / perRow) * (tile + gap);
    const logo = 46;
    card.add(
      `<g class="${card.anim("flip", 0.25 + i * 0.12)}">` +
        `<rect x="${x}" y="${y}" width="${tile}" height="${tile}" rx="12" fill="${t.squares[0]}"/>` +
        icon(card, tool.icon, x + (tile - logo) / 2, y + 30, logo, t.text) +
        card.text(x + tile / 2, y + tile - 24, clip(tool.name, 14), { size: 16, weight: 700, anchor: "middle" }) +
        `</g>`,
    );
  });
  return card.svg();
}

// ------------------------------------------------------------------ 4. Stats (half)
export async function stats(cfg, t, data) {
  const s = data.stats;
  const items = [
    ["commits", s.commits],
    ["PRs", s.pullRequests],
    ["issues", s.issues],
    ["stars", s.stars],
    ["repos", s.repos],
  ];
  const card = new Card({
    w: HALF, h: 380, theme: t, cycle: 12,
    label: "Public GitHub stats, all time: " + items.map(([k, v]) => `${fmt(v)} ${k}`).join(", ") + (data.sample ? " (sample data)" : ""),
  });
  card.add(prompt(card, 40, 48, "git stats --all-time --public"));
  if (data.sample) card.add(card.sampleTag(HALF - 24, 24));

  const max = Math.max(1, ...items.map(([, v]) => v || 0));
  const maxLayers = 10, layerH = 21, sq = 18, base = 304;
  const colors = ramp(t.squares.slice(1), maxLayers);
  const slot = (HALF - 80) / items.length;
  items.forEach(([label, value], i) => {
    const v = value || 0;
    // log scale, so a handful of stars still shows next to hundreds of commits
    const layers = v > 0 ? Math.max(1, Math.round((maxLayers * Math.log(1 + v)) / Math.log(1 + max))) : 0;
    const cx = 40 + slot * i + slot / 2;
    const x0 = cx - sq - 2;
    const start = 0.25 + i * 0.22;
    if (!layers) card.add(card.square(x0, base - sq, sq * 2 + 4, t.squares[0], card.anim("pop", start), 3));
    for (let k = 0; k < layers; k++) {
      const y = base - (k + 1) * layerH;
      card.add(`<g class="${card.anim("drop", start + k * 0.07)}">${card.square(x0, y, sq, colors[k], "", 3)}${card.square(x0 + sq + 4, y, sq, colors[k], "", 3)}</g>`);
    }
    const top = base - Math.max(layers, 1) * layerH - 12;
    card.add(card.text(cx, top, fmt(v), { size: 28, weight: 700, anchor: "middle", cls: card.anim("fade", start + layers * 0.07 + 0.1) }));
    card.add(card.text(cx, base + 32, label, { size: 18, fill: t.text2, anchor: "middle", cls: card.anim("fade", start) }));
  });
  return card.svg();
}

// ------------------------------------------------------------------ 5. Languages (half)
export async function languages(cfg, t, data) {
  let langs = [...(data.languages || [])].sort((a, b) => b.size - a.size);
  if (langs.length > 5) {
    const rest = langs.slice(4).reduce((sum, l) => sum + l.size, 0);
    langs = [...langs.slice(0, 4), { name: "Other", size: rest }];
  }
  langs = percents(langs).filter((l) => l.percent > 0);
  const palette = [t.squares[4], t.squares[3], t.squares[2], t.squares[1], t.text2];
  const card = new Card({
    w: HALF, h: 380, theme: t, cycle: 12,
    label: "Languages: " + (langs.length ? langs.map((l) => `${l.name} ${l.percent}%`).join(", ") : "no public code yet") + (data.sample ? " (sample data)" : ""),
  });
  card.add(prompt(card, 40, 48, "languages --by-size"));
  if (data.sample) card.add(card.sampleTag(HALF - 24, 24));

  const cell = 24, gx = 40, gy = 82;
  const fills = [];
  langs.forEach((l, li) => { for (let k = 0; k < l.percent; k++) fills.push(palette[li]); });
  for (let i = 0; i < 100; i++) {
    const x = gx + (i % 10) * cell, y = gy + Math.floor(i / 10) * cell;
    card.add(card.square(x, y, cell - 4, fills[i] || t.squares[0], card.anim("pop", 0.2 + i * 0.02), 3));
  }
  const lx = 312;
  if (!langs.length) card.add(card.text(lx, 112, "No public code yet", { size: 16, fill: t.text2, cls: card.anim("fade", 0.4) }));
  langs.forEach((l, i) => {
    const y = 112 + i * 42;
    const at = 0.4 + i * 0.25;
    card.add(card.square(lx, y - 13, 15, palette[i], card.anim("pop", at), 3));
    card.add(card.text(lx + 26, y, clip(l.name, 12), { size: 19, weight: 700, cls: card.anim("fade", at) }));
    card.add(card.text(HALF - 40, y, `${l.percent}%`, { size: 19, fill: t.text2, anchor: "end", cls: card.anim("fade", at) }));
  });
  return card.svg();
}

// ------------------------------------------------------------------ 6. Streak (full year graph)
export async function streak(cfg, t, data) {
  const days = data.calendar.days;
  const { current, longest } = streaks(days);
  const total = data.calendar.total;
  const range = days.length ? `${fmtDate(days[0].date)} – ${fmtDate(days[days.length - 1].date)}` : "";
  const card = new Card({
    w: FULL, h: 350, theme: t, cycle: 13,
    label: `${fmt(total)} contributions in the last year. Current streak ${current.length} days, longest streak ${longest.length} days.` + (data.sample ? " (sample data)" : ""),
  });
  card.add(prompt(card, 40, 48, "git log --since=\"1 year ago\""));
  if (data.sample) card.add(card.sampleTag(FULL - 24, 24));

  const cell = 15, sq = 12, gx = 76, gy = 96;
  const max = Math.max(1, ...days.map((d) => d.count));
  const level = (d) => d.level ?? (d.count === 0 ? 0 : Math.min(4, Math.ceil((d.count / max) * 4)));
  const dow0 = days.length ? new Date(days[0].date + "T00:00:00Z").getUTCDay() : 0;
  const pos = (i) => [Math.floor((i + dow0) / 7), (i + dow0) % 7];
  let lastMonth = -1;
  days.forEach((d, i) => {
    const [col, row] = pos(i);
    const month = new Date(d.date + "T00:00:00Z").getUTCMonth();
    if (row === 0 || i === 0) {
      if (month !== lastMonth && col < 52) {
        lastMonth = month;
        const name = new Date(d.date + "T00:00:00Z").toLocaleString("en-US", { month: "short", timeZone: "UTC" });
        card.add(card.text(gx + col * cell, gy - 10, name, { size: 14, fill: t.text2, cls: card.anim("fade", 0.1) }));
      }
    }
    card.add(card.square(gx + col * cell, gy + row * cell, sq, t.squares[level(d)], card.anim("pop", 0.15 + col * 0.024), 2.5));
  });
  ["Mon", "Wed", "Fri"].forEach((name, i) =>
    card.add(card.text(30, gy + (1 + i * 2) * cell + 10, name, { size: 13, fill: t.text2, cls: card.anim("fade", 0.1) })));

  // the longest streak lights up one day at a time
  const litFrom = 1.7;
  const stepS = longest.length ? Math.min(0.12, 2.4 / longest.length) : 0;
  for (let k = 0; k < longest.length; k++) {
    const [col, row] = pos(longest.from + k);
    card.add(`<rect x="${gx + col * cell - 1}" y="${gy + row * cell - 1}" width="${sq + 2}" height="${sq + 2}" rx="3" fill="${t.squares[4]}" stroke="${t.text}" stroke-width="1.4" class="${card.anim("lit", litFrom + k * stepS)}"/>`);
  }

  // legend
  const ly = gy + 7 * cell + 30;
  card.add(card.text(gx, ly, "Less", { size: 14, fill: t.text2, cls: card.anim("fade", 0.3) }));
  t.squares.forEach((c, i) => card.add(card.square(gx + 40 + i * cell, ly - 11, sq, c, card.anim("pop", 0.3 + i * 0.05), 2.5)));
  card.add(card.text(gx + 46 + 5 * cell, ly, "More", { size: 14, fill: t.text2, cls: card.anim("fade", 0.3) }));
  const lx = gx + 130 + 5 * cell;
  card.add(`<rect x="${lx}" y="${ly - 12}" width="${sq + 2}" height="${sq + 2}" rx="3" fill="${t.squares[4]}" stroke="${t.text}" stroke-width="1.4" class="${card.anim("pop", litFrom)}"/>`);
  card.add(card.text(lx + 24, ly, "longest streak", { size: 14, fill: t.text2, cls: card.anim("fade", litFrom) }));

  // numbers on the right
  const blocks = [
    ["Total contributions", fmt(total), range],
    ["Current streak", `${current.length} ${current.length === 1 ? "day" : "days"}`, current.length ? `${fmtDate(current.start)} – ${fmtDate(current.end)}` : "Start one today"],
    ["Longest streak", `${longest.length} ${longest.length === 1 ? "day" : "days"}`, longest.length ? `${fmtDate(longest.start)} – ${fmtDate(longest.end)}` : "No streak yet"],
  ];
  blocks.forEach(([label, value, dates], i) => {
    const x = 920, y = 80 + i * 90;
    const at = 1.2 + i * 0.25;
    card.add(`<g class="${card.anim("fade", at)}">` +
      card.text(x, y, label, { size: 17, fill: t.text2 }) +
      card.text(x, y + 34, value, { size: 32, weight: 700, fill: i === 2 ? accentText(t) : t.text }) +
      card.text(x, y + 56, dates, { size: 15, fill: t.text2 }) + `</g>`);
  });
  return card.svg();
}

// ------------------------------------------------------------------ 7. Projects
export async function projectsHeading(cfg, t) {
  const card = new Card({ w: FULL, h: 110, theme: t, cycle: 12, label: "Projects" });
  card.add(prompt(card, 40, 48, "ls ~/projects"));
  card.add(card.text(40, 84, `${cfg.projects.length} things I built`, { size: 22, weight: 700, cls: card.anim("fade", 0.2) }));
  const rnd = seeded(cfg.username + ":projects");
  for (let c = 0; c < 24; c++) for (let r = 0; r < 3; r++) {
    const lvl = rnd() < 0.4 ? 0 : 1 + Math.floor(rnd() * 4);
    card.add(card.square(FULL - 40 - 24 * 18 + c * 18, 28 + r * 18, 14, t.squares[lvl], card.anim("pop", 0.2 + c * 0.04 + r * 0.03), 2.5));
  }
  return card.svg();
}

// GitHub's language colours, for the small language square on each project
const LANG_COLORS = {
  HTML: "#E34C26", CSS: "#663399", JavaScript: "#F1E05A", TypeScript: "#3178C6", Python: "#3572A5",
  "C#": "#178600", C: "#555555", "C++": "#F34B7D", Go: "#00ADD8", Rust: "#DEA584", Java: "#B07219",
  Kotlin: "#A97BFF", Swift: "#F05138", Dart: "#00B4AB", PHP: "#4F5D95", Ruby: "#701516", Shell: "#89E051",
  Vue: "#41B883", Svelte: "#FF3E00", Lua: "#000080", GDScript: "#355570",
};

export async function project(cfg, t, p) {
  const kind = /github\.com/.test(p.link) ? "repo" : "live site";
  const card = new Card({ w: HALF, h: 210, theme: t, cycle: 12, label: `${p.name} (${kind}): ${p.description} ${p.language}. Tags: ${p.tags.join(", ")}.` });
  const rnd = seeded(cfg.username + ":" + p.name);
  for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) {
    const lvl = rnd() < 0.3 ? 0 : 1 + Math.floor(rnd() * 4);
    card.add(card.square(HALF - 40 - 3 * 12 + c * 12, 30 + r * 12, 10, t.squares[lvl], card.anim("pop", 0.1 + (c + r) * 0.06), 2));
  }
  card.add(card.text(40, 62, clip(p.name, 24), { size: 30, weight: 700, cls: card.anim("fade", 0.15) }));
  wrap(p.description, Math.floor((HALF - 80) / (19 * 0.6))).slice(0, 2).forEach((line, i) =>
    card.add(card.text(40, 102 + i * 28, line, { size: 19, fill: t.text2, cls: card.anim("fade", 0.3 + i * 0.08) })));
  // bottom row: language square, language, tags, and what the link opens
  const by = 176;
  card.add(card.square(40, by - 11, 12, LANG_COLORS[p.language] || t.squares[3], card.anim("pop", 0.5), 2.5));
  card.add(card.text(60, by, p.language, { size: 16, cls: card.anim("fade", 0.5) }));
  let x = 60 + textWidth(p.language, 16) + 18;
  p.tags.slice(0, 3).forEach((tag, i) => {
    const w = textWidth(tag, 15) + 16;
    card.add(`<g class="${card.anim("pop", 0.6 + i * 0.1)}"><rect x="${x}" y="${by - 19}" width="${w}" height="27" rx="5" fill="${t.squares[0]}"/>${card.text(x + w / 2, by, tag, { size: 15, fill: t.text2, anchor: "middle" })}</g>`);
    x += w + 8;
  });
  card.add(card.text(HALF - 40, by, `${kind} ↗`, { size: 16, weight: 700, fill: accentText(t), anchor: "end", cls: card.anim("fade", 0.8) }));
  return card.svg();
}

// ------------------------------------------------------------------ 8. Links
export async function link(cfg, t, l) {
  const W = 300, H = 96;
  const card = new Card({ w: W, h: H, theme: t, cycle: 12, label: `${l.name}: ${l.handle}` });
  card.add(`<g class="${card.anim("pop", 0.15)}">${icon(card, l.icon, 20, 30, 34, t.text)}</g>`);
  card.add(card.text(68, 46, l.name, { size: 22, weight: 700, cls: card.anim("fade", 0.3) }));
  card.add(card.text(68, 70, clip(l.handle, Math.floor((W - 68 - 30) / (14 * 0.6))), { size: 14, fill: t.text2, cls: card.anim("fade", 0.4) }));
  [3, 2, 1].forEach((lvl, i) => card.add(card.square(W - 22, 14 + i * 9, 7, t.squares[lvl], card.anim("pop", 0.2 + i * 0.08), 1.5)));
  return card.svg();
}

// ------------------------------------------------------------------ 9. Footer
export async function footer(cfg, t) {
  const card = new Card({ w: FULL, h: 200, theme: t, cycle: 13, label: "git push origin main. Everything up-to-date." });
  card.add(card.text(40, 56, "$", { size: 18, weight: 700, fill: accentText(t), cls: card.anim("fade", 0.1) }));
  card.add(card.text(60, 56, "git push origin main", { size: 18, cls: card.anim("fade", 0.2) }));
  const n = 48, cell = (FULL - 80) / n;
  card.add(card.text(40, 90, "Writing objects", { size: 16, fill: t.text2, cls: card.anim("fade", 0.5) }));
  card.add(card.text(FULL - 40, 90, "100%", { size: 16, weight: 700, fill: t.text2, anchor: "end", cls: card.anim("fade", 0.6 + n * 0.045) }));
  for (let i = 0; i < n; i++) {
    const x = 40 + i * cell;
    card.add(card.square(x, 104, cell - 5, t.squares[0], card.anim("pop", 0.4 + i * 0.008), 3));
    card.add(card.square(x, 104, cell - 5, i < n - 1 ? mix(t.squares[3], t.squares[4], i / n) : t.squares[4], card.anim("lit", 0.6 + i * 0.045), 3));
  }
  const doneAt = 0.6 + n * 0.045 + 0.3;
  card.add(card.text(40, 168, "Everything up-to-date", { size: 20, weight: 700, fill: accentText(t), cls: card.anim("fade", doneAt) }));
  card.add(card.text(FULL - 40, 168, cfg.website.replace(/^https?:\/\//, ""), { size: 17, fill: t.text2, anchor: "end", cls: card.anim("fade", doneAt + 0.1) }));
  return card.svg();
}

export { esc };
