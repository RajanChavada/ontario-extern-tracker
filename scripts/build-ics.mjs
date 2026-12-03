// Usage: node scripts/build-ics.mjs
// Writes one static all-day calendar file per entry with a closing date: cal/<id>.ics.
// Static same-origin files served as text/calendar open the "Add to Calendar" sheet in iOS Safari
// and download normally in desktop browsers on HTTPS. No Blob or object URL is needed.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync, existsSync } from 'node:fs';
import { icsForDeadline } from '../assets/logic.js';

const root = new URL('../', import.meta.url);
const data = JSON.parse(readFileSync(new URL('data/hospitals.json', root)));
const dir = new URL('cal/', root);
mkdirSync(dir, { recursive: true });
// A file is written only when its text changes, and removed only when its entry has no closing date any more.
// So builds that run at the same time (the tests start several) never see a file vanish and come back.
const wanted = new Map(data.entries.map(e => [`${e.id}.ics`, icsForDeadline(e)]).filter(([, ics]) => ics));
for (const f of readdirSync(dir)) if (f.endsWith('.ics') && !wanted.has(f)) rmSync(new URL(f, dir), { force: true });
for (const [name, ics] of wanted) {
  const file = new URL(name, dir);
  if (!existsSync(file) || readFileSync(file, 'utf8') !== ics) writeFileSync(file, ics);
}
console.log(`wrote ${wanted.size} calendar file(s) to cal/`);
