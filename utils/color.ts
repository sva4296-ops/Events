/** Hex color math (#RRGGBB only). */

export function mix(a: string, b: string, t: number): string {
  const channel = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  let out = '#';
  for (let i = 0; i < 3; i += 1) {
    const value = Math.round(channel(a, i) * (1 - t) + channel(b, i) * t);
    out += value.toString(16).padStart(2, '0').toUpperCase();
  }
  return out;
}

function luminance(hex: string): number {
  const lin = (i: number) => {
    const c = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(0) + 0.7152 * lin(1) + 0.0722 * lin(2);
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const BLACK = '#000000';
const WHITE = '#FFFFFF';

/**
 * Home's banner in the app theme's own color, deep to bright and deeper still on
 * dark themes, always dark enough for white text. Personal and a company differ
 * only on themes with a second color (`coverBase`, the site's violet and rose).
 */
export function bannerGradient(
  tokens: { mode: 'light' | 'dark'; background: readonly string[]; accentPrimary: string; coverBase?: string },
  space: 'personal' | 'business',
): [string, string] {
  const dark = tokens.mode === 'dark';
  const shade = dark ? (tokens.background[0] ?? BLACK) : BLACK;
  const base = space === 'personal' ? (tokens.coverBase ?? tokens.accentPrimary) : tokens.accentPrimary;
  let t = dark ? 0.3 : 0;
  while (contrast(mix(base, shade, t), WHITE) < 5.5 && t < 1) t += 0.05;
  const end = mix(base, shade, t);
  return [mix(end, shade, dark ? 0.7 : 0.5), end];
}
