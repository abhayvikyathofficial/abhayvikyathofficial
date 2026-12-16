// Loads the fetched GitHub data, or builds clearly-labelled sample data when there is none.
import { existsSync, readFileSync } from "node:fs";

/** Small seeded random generator, so sample data and decorations are the same on every render. */
export function seeded(seedText) {
  let h = 1779033703 ^ seedText.length;
  for (const ch of seedText) h = Math.imul(h ^ ch.charCodeAt(0), 3432918353), (h = (h << 13) | (h >>> 19));
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

const iso = (d) => d.toISOString().slice(0, 10);

function sampleData(username) {
  const rnd = seeded(username + ":sample");
  const days = [];
  const end = new Date();
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - 364 - start.getUTCDay()); // start on a Sunday, like GitHub
  for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    const r = rnd();
    days.push({ date: iso(d), count: r < 0.35 ? 0 : Math.round(r * r * 14) });
  }
  return {
    sample: true,
    calendar: { total: days.reduce((s, d) => s + d.count, 0), days },
    stats: { commits: 412, pullRequests: 23, issues: 9, stars: 31, repos: 12, followers: 0 },
    languages: [
      { name: "TypeScript", size: 420 },
      { name: "JavaScript", size: 260 },
      { name: "Python", size: 160 },
      { name: "C#", size: 110 },
      { name: "CSS", size: 50 },
    ],
  };
}

export function loadData(file, username) {
  if (!existsSync(file)) return sampleData(username);
  const raw = JSON.parse(readFileSync(file, "utf8"));
  return { sample: false, ...raw };
}

/** Total, current and longest streaks (with dates) from the calendar days. */
export function streaks(days) {
  const active = (d) => d.count > 0;
  let longest = { length: 0, start: null, end: null, from: -1 };
  let run = 0;
  days.forEach((d, i) => {
    run = active(d) ? run + 1 : 0;
    if (run && run >= longest.length) longest = { length: run, start: days[i - run + 1].date, end: d.date, from: i - run + 1 };
  });
  // The current streak survives a quiet today: count back from yesterday if today has nothing yet.
  let i = days.length - 1;
  if (i >= 0 && !active(days[i])) i--;
  let current = { length: 0, start: null, end: null };
  if (i >= 0 && active(days[i])) {
    const endDay = days[i].date;
    let n = 0;
    while (i >= 0 && active(days[i])) n++, i--;
    current = { length: n, start: days[i + 1].date, end: endDay };
  }
  return { current, longest };
}

/** Rounds shares to whole percents that add up to exactly 100 (largest remainder). */
export function percents(items) {
  const total = items.reduce((s, x) => s + x.size, 0) || 1;
  const raw = items.map((x) => (x.size / total) * 100);
  const out = raw.map(Math.floor);
  let left = 100 - out.reduce((s, v) => s + v, 0);
  raw.map((v, i) => [v - Math.floor(v), i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => left-- > 0 && out[i]++);
  return items.map((x, i) => ({ ...x, percent: out[i] }));
}
