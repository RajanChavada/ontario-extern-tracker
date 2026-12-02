// Usage:
//   node scripts/gen-shared.mjs           write the generated files under shared/
//   node scripts/gen-shared.mjs --check   write nothing; exit 1 if a committed file is out of date
//
// The files are read by the website tests and by the iOS app's tests, so both run the same cases.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname } from 'node:path';
import { freeCount, isShowable } from '../assets/rules.js';

const root = new URL('../', import.meta.url).pathname;
const contract = JSON.parse(readFileSync(root + 'shared/contract.json', 'utf8'));

/** One case per line, so a changed case is a one-line diff. */
const caseFile = (head, cases) => `{\n${Object.entries(head).map(([k, v]) => ` ${JSON.stringify(k)}: ${JSON.stringify(v)},\n`).join('')} "cases": [\n${cases.map(c => '  ' + JSON.stringify(c)).join(',\n')}\n ]\n}\n`;

function freeSampleFixture() {
  const cases = [];
  for (let n = 0; n <= 200; n++) cases.push({ n, free: freeCount(n, contract.questions), showable: isShowable(n, contract.questions) });
  return caseFile({}, cases);
}

/** Path under the repo root -> file text. */
export function generatedFiles() {
  return {
    'shared/fixtures/free-sample.json': freeSampleFixture(),
  };
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const check = process.argv.includes('--check');
  const stale = [];
  for (const [path, text] of Object.entries(generatedFiles())) {
    const current = existsSync(root + path) ? readFileSync(root + path, 'utf8') : null;
    if (current === text) continue;
    if (check) { stale.push(path); continue; }
    mkdirSync(dirname(root + path), { recursive: true });
    writeFileSync(root + path, text);
    console.log(`wrote ${path}`);
  }
  if (stale.length) {
    console.error(`OUT OF DATE: ${stale.join(', ')}. Run: node scripts/gen-shared.mjs`);
    process.exit(1);
  }
  if (check) console.log('shared files are up to date');
}
