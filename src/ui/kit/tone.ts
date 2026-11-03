// The light theme's colours, worked out from the dark ones: Wattson is drawn dark, and each colour
// it uses has a light counterpart made here, for the stylesheet at build time (vite.config.ts
// lightTheme) and for the colours the pages set inline (settings.ts). In OKLCH: greys and the
// blue-greys of panels, lines and text swap their lightness (the dark ground turns light, light
// text dark); bright colours (teams, categories, highlights) are darkened to read on white; dark
// tinted grounds turn light, paler. Shadows stay dark, fainter.

/** The two team colours, as the planner's light palette has them. */
const FIXED: Record<string, string> = { '#fc6719': '#C2410C', '#3fd7ff': '#0369A1' };

/** A colour literal: #rgb(a), #rrggbb(aa), rgb()/rgba(); not an url(#id) or an id-like word. */
export const COLOR_RE = /(?<![\w(#-])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b|rgba?\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*(?:,\s*[\d.]+%?\s*)?\)/g;

type Rgba = [number, number, number, number];

function parse(c: string): Rgba | null {
  if (c[0] === '#') {
    let h = c.slice(1);
    if (h.length <= 4) h = [...h].map((x) => x + x).join('');
    const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
    return [n(0), n(2), n(4), h.length === 8 ? n(6) / 255 : 1];
  }
  const m = c.match(/[\d.]+%?/g);
  if (!m || m.length < 3) return null;
  const a = m[3] === undefined ? 1 : m[3].endsWith('%') ? parseFloat(m[3]) / 100 : parseFloat(m[3]);
  return [+m[0], +m[1], +m[2], a];
}

const lin = (v: number) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const gam = (v: number) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

function toLch([r, g, b]: Rgba): [number, number, number] {
  const R = lin(r), G = lin(g), B = lin(b);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const Bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(A, Bb), Math.atan2(Bb, A)];
}

/** sRGB of an OKLCH colour; null outside the gamut. */
function fromLch(L: number, C: number, h: number): [number, number, number] | null {
  const A = C * Math.cos(h), B = C * Math.sin(h);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  const rgb = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  return rgb.every((v) => v >= -1e-4 && v <= 1 + 1e-4) ? (rgb.map((v) => Math.round(gam(Math.min(1, Math.max(0, v))))) as [number, number, number]) : null;
}

/** The nearest colour in sRGB of that lightness and hue: chroma cut until it fits. */
function inGamut(L: number, C: number, h: number): [number, number, number] {
  for (let c = C; c > 0.0005; c *= 0.95) { const x = fromLch(L, c, h); if (x) return x; }
  return fromLch(L, 0, h)!;
}

const hex = (n: number) => n.toString(16).padStart(2, '0').toUpperCase();
function format([r, g, b]: [number, number, number], a: number, was: string): string {
  if (a >= 1 && was[0] === '#') return `#${hex(r)}${hex(g)}${hex(b)}`;
  return `rgba(${r},${g},${b},${+a.toFixed(3)})`;
}

/** One colour's light counterpart; `shadow`: it darkens what's under it (a box shadow). */
export function lightColor(c: string, shadow = false): string {
  const fixed = FIXED[c.toLowerCase()];
  if (fixed) return fixed;
  const x = parse(c);
  if (!x) return c;
  const [L, C, h] = toLch(x);
  if (shadow && C < 0.1) return `rgba(20,32,52,${+(x[3] * 0.35).toFixed(3)})`;
  let L2: number, C2 = C;
  if (C < 0.1) { L2 = 1.1 - L; C2 = C * 0.9; }           // greys and blue-greys: lightness swapped
  else if (L >= 0.45) L2 = 0.35 + 0.25 * L;               // bright colours: darker, to read on white
  else { L2 = 1.1 - L; C2 = C * 0.5; }                   // dark tinted grounds: light, paler
  return format(inGamut(Math.min(0.985, Math.max(0.12, L2)), C2, h), x[3], c);
}

const cache = new Map<string, string>();
/** Every colour literal in a CSS value or attribute, light; `shadow` as for lightColor. */
export function lightValue(v: string, shadow = false): string {
  const key = (shadow ? 's' : '') + v;
  let out = cache.get(key);
  if (out === undefined) {
    out = v.replace(COLOR_RE, (c) => lightColor(c, shadow));
    if (cache.size > 5000) cache.clear();
    cache.set(key, out);
  }
  return out;
}
