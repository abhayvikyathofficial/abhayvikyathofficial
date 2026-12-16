// Logos from simple-icons, with a simple line icon for anything simple-icons doesn't carry.
import * as simpleIcons from "simple-icons";

const bySlug = new Map(Object.values(simpleIcons).filter((i) => i && i.slug).map((i) => [i.slug, i]));

/** Line icons drawn on a 24x24 box: a rounded square or circle with a short letter mark. */
const LINE = {
  square: (mark) => ({ shape: `<rect x="2.5" y="2.5" width="19" height="19" rx="4.5"/>`, mark }),
  circle: (mark) => ({ shape: `<circle cx="12" cy="12" r="9.5"/>`, mark }),
};
const FALLBACK = {
  canva: LINE.circle("C"),
  adobephotoshop: LINE.square("Ps"),
  adobepremierepro: LINE.square("Pr"),
  adobeaftereffects: LINE.square("Ae"),
  adobeillustrator: LINE.square("Ai"),
  linkedin: LINE.square("in"),
  email: { shape: `<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M3 6.5l9 6.5 9-6.5"/>`, mark: "" },
  link: { shape: `<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>`, mark: "" },
};

/**
 * Markup for a logo of `size` px at (x, y). Line-icon letter marks go through `card.text` so the
 * embedded font includes them.
 */
export function icon(card, slug, x, y, size, color) {
  const s = size / 24;
  const si = bySlug.get(slug);
  if (si) return `<path transform="translate(${x} ${y}) scale(${s})" d="${si.path}" fill="${color}"/>`;
  const line = FALLBACK[slug] || LINE.square(slug.slice(0, 2).toUpperCase());
  const mark = line.mark
    ? card.text(x + size / 2, y + size / 2 + size * (line.mark.length > 1 ? 0.15 : 0.18), line.mark, {
        size: size * (line.mark.length > 1 ? 0.42 : 0.5),
        weight: 700,
        fill: color,
        anchor: "middle",
      })
    : "";
  return `<g transform="translate(${x} ${y}) scale(${s})" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${line.shape}</g>${mark}`;
}

export const hasLogo = (slug) => bySlug.has(slug);
