// WCAG 2.x contrast ratio for every text and background token pair the design uses.
// Body text needs at least 4.5:1. Large text (24px, or 18.66px bold) needs at least 3:1.
//
//   node scripts/verify/contrast.mjs [--json]
//
// Exit code 1 if a pair fails the level it is used at.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { tokens } = JSON.parse(readFileSync(path.join(root, 'shared/contract.json'), 'utf8'));

function parse(value) {
  const hex = /^#([0-9a-f]{6})$/i.exec(value);
  if (hex) {
    const n = parseInt(hex[1], 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: 1 };
  }
  const rgba = /^rgba?\(([^)]+)\)$/i.exec(value);
  if (rgba) {
    const [r, g, b, a = '1'] = rgba[1].split(',').map((s) => s.trim());
    return { r: Number(r), g: Number(g), b: Number(b), a: Number(a) };
  }
  throw new Error(`cannot parse colour ${value}`);
}

// Flatten a translucent colour onto an opaque background.
function over(fg, bg) {
  const mix = (f, b) => f * fg.a + b * (1 - fg.a);
  return { r: mix(fg.r, bg.r), g: mix(fg.g, bg.g), b: mix(fg.b, bg.b), a: 1 };
}

function luminance({ r, g, b }) {
  const lin = (c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function ratio(fgValue, bgValue, underValue) {
  const base = underValue ? parse(underValue) : null;
  let bg = parse(bgValue);
  if (bg.a < 1) bg = over(bg, base || parse(tokens.paper));
  const fg = over(parse(fgValue), bg);
  const [hi, lo] = [luminance(fg), luminance(bg)].sort((a, b) => b - a);
  return (hi + 0.05) / (lo + 0.05);
}

const t = tokens;
// name, foreground, background, minimum, where it is used
const PAIRS = [
  ['navy on paper', t.navy, t.paper, 4.5, 'body text on screens'],
  ['navy on white', t.navy, t.white, 4.5, 'text on cards and white buttons'],
  ['navy on yellow', t.navy, t.yellow, 4.5, 'primary button label, NEW badge'],
  ['navy on tint', t.navy, t.tint, 4.5, 'text on the pass and signup cards'],
  ['ink on paper', t.ink, t.paper, 4.5, 'links on screens'],
  ['ink on white', t.ink, t.white, 4.5, 'links on cards'],
  ['ink on tint', t.ink, t.tint, 4.5, 'links on the pass card'],
  // Red is used for the closing-soon badge border and its 7px dot only (non-text, needs 3:1).
  // It fails 4.5:1, so it must never be a text colour. The badge label stays navy.
  ['red on paper (border and dot, never text)', t.red, t.paper, 3, 'closing-soon badge border on screens'],
  ['red on white (border and dot, never text)', t.red, t.white, 3, 'closing-soon badge border on cards'],
  ['muted on paper', t.muted, t.paper, 4.5, 'secondary text on screens'],
  ['muted on white', t.muted, t.white, 4.5, 'secondary text on cards'],
  ['muted on tint', t.muted, t.tint, 4.5, 'secondary text on the pass card'],
  ['muted on disabled fill', t.muted, t.disabled, 4.5, 'disabled button label'],
  ['white on navy', t.white, t.navy, 4.5, 'price card, selected chip'],
  ['yellow on navy', t.yellow, t.navy, 4.5, 'PASS badge'],
  ['paper on navy', t.paper, t.navy, 4.5, 'footer and chrome text'],
];

export function report() {
  return PAIRS.map(([name, fg, bg, min, use]) => {
    const value = ratio(fg, bg);
    return { pair: name, ratio: Number(value.toFixed(2)), min, passBody: value >= 4.5, passLarge: value >= 3, ok: value >= min, use };
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const rows = report();
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(rows, null, 2));
  } else {
    for (const r of rows) {
      console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.ratio.toFixed(2).padStart(5)}:1  needs ${r.min}:1  ${r.pair.padEnd(42)} body>=4.5 ${r.passBody ? 'yes' : 'NO '}  large>=3 ${r.passLarge ? 'yes' : 'NO '}  (${r.use})`);
    }
  }
  process.exit(rows.every((r) => r.ok) ? 0 : 1);
}
