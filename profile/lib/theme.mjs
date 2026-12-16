// Colours for light and dark cards, plus helpers to blend between them.

export const THEMES = {
  light: {
    mode: "light",
    card: "#FBF3EC",
    border: "#EAD3CC",
    text: "#1E0B0C",
    text2: "#7A5E5A",
    // squares from empty to full
    squares: ["#F1E2DD", "#F7C6BF", "#F08A80", "#E1141A", "#9A0B10"],
  },
  dark: {
    mode: "dark",
    card: "#140A0B",
    border: "#2E1A1C",
    text: "#FBF3EC",
    text2: "#A98F8B",
    squares: ["#24100F", "#5A0D12", "#9A1218", "#E1141A", "#FF5A5E"],
  },
};

const hexToRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const rgbToHex = (rgb) => "#" + rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase();

export const mix = (a, b, t) => {
  const A = hexToRgb(a), B = hexToRgb(b);
  return rgbToHex(A.map((v, i) => v + (B[i] - v) * t));
};

/** `count` colours spread evenly along a list of colour stops. */
export function ramp(stops, count) {
  return Array.from({ length: count }, (_, i) => {
    const pos = (i / (count - 1)) * (stops.length - 1);
    const k = Math.min(Math.floor(pos), stops.length - 2);
    return mix(stops[k], stops[k + 1], pos - k);
  });
}

/** The 7 shades used for the face: every filled square level, from faint to strong. */
export const faceShades = (theme) => ramp(theme.squares.slice(1), 7);

/** Relative luminance, used to pick readable text on coloured squares. */
export function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
