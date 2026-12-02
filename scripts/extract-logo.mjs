// Extracts the logo PNG embedded (base64) in the v3.1 screens file.
//
//   node scripts/extract-logo.mjs <screens-v3.1.html> <out.png>
//
// Rerunnable. Writes nothing if the file has no embedded PNG.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';

const [html, out] = process.argv.slice(2);
if (!html || !out) {
  console.error('usage: extract-logo.mjs <screens-v3.1.html> <out.png>');
  process.exit(2);
}
const source = readFileSync(html, 'utf8');
const matches = [...source.matchAll(/data:image\/png;base64,([A-Za-z0-9+/=]+)/g)];
if (matches.length !== 1) {
  console.error(`expected exactly 1 embedded PNG, found ${matches.length}`);
  process.exit(1);
}
const png = Buffer.from(matches[0][1], 'base64');
const signature = png.subarray(0, 8).toString('hex');
if (signature !== '89504e470d0a1a0a') {
  console.error('embedded data is not a PNG');
  process.exit(1);
}
mkdirSync(path.dirname(out), { recursive: true });
writeFileSync(out, png);
const width = png.readUInt32BE(16);
const height = png.readUInt32BE(20);
console.log(`${out}: ${width}x${height}, ${png.length} bytes, sha256 ${createHash('sha256').update(png).digest('hex').slice(0, 16)}`);
