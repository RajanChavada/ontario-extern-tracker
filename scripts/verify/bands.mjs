// Lists the horizontal bands of ink (text, borders, icons) in two images, side by side, so a spacing
// difference reads as a number. A measuring aid for fix rounds. It does not score anything.
//
//   node scripts/verify/bands.mjs --a <reference png> --b <capture png> [--x0 0] [--x1 786] [--y0 108] [--y1 1636]
//
// A row is "ink" when at least 2 pixels between x0 and x1 are darker than luminance 170 (navy text, grey
// text, borders; not the yellow fill or the page). Rows within 1 px are merged into one band. Output: one
// line per band index with each image's top, bottom and height in px (2 px = 1 pt), and the top offset.
import { readFileSync } from 'node:fs';
import { arg, tool } from './_tools.mjs';

const { PNG } = tool('pngjs');
const x0 = Number(arg('x0', '0'));
const x1 = Number(arg('x1', '786'));
const y0 = Number(arg('y0', '108'));
const y1 = Number(arg('y1', '1636'));

function bands(file) {
  const img = PNG.sync.read(readFileSync(file));
  const out = [];
  let start = -1;
  let last = -10;
  for (let y = y0; y < Math.min(y1, img.height); y += 1) {
    let dark = 0;
    for (let x = x0; x < Math.min(x1, img.width); x += 1) {
      const p = (y * img.width + x) * 4;
      const lum = 0.2126 * img.data[p] + 0.7152 * img.data[p + 1] + 0.0722 * img.data[p + 2];
      if (lum < 170) dark += 1;
    }
    if (dark >= 2) {
      if (y - last > 2) {
        if (start >= 0) out.push([start, last]);
        start = y;
      }
      last = y;
    }
  }
  if (start >= 0) out.push([start, last]);
  return out;
}

const a = bands(arg('a'));
const b = bands(arg('b'));
const fmt = (band) => (band ? `${String(band[0]).padStart(4)}-${String(band[1]).padEnd(4)} h${String(band[1] - band[0] + 1).padEnd(3)}` : ' '.repeat(15));
console.log(`#   reference          capture            top delta (px)`);
for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
  const d = a[i] && b[i] ? b[i][0] - a[i][0] : '';
  console.log(`${String(i).padEnd(3)} ${fmt(a[i])}    ${fmt(b[i])}    ${d}`);
}
