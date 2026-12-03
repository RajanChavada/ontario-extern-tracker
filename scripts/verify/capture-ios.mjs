// Opens the app on each v3.1 frame in a simulator, takes a screenshot, and compares it with the golden image.
//
//   node scripts/verify/capture-ios.mjs --udid <simulator udid> --out <dir>
//        [--app <path to ExternInsider.app>]   install this build first
//        [--golden <reference dir>]            compare each shot with <reference dir>/<frame id>.png
//        [--only screen-home,screen-paywall]   a subset of frames
//        [--extra "-EIText accessibility5"]    extra launch arguments for every frame
//        [--wait 2500]                         milliseconds between launch and screenshot
//        [--offset-y 10]                       shift each screenshot up by this many px before comparing
//
// --offset-y: the design draws a 54 pt status area, the iPhone 16 simulator has a 59 pt top safe area.
// Measured on screen-home (786 px wide): the first navy row is at y=118 in the screenshot and y=108 in the
// golden image, so content sits 10 px (5 pt) lower. The option crops that many rows from the top and pads the
// bottom with the page background. It only fixes the top. The bottom tab bar sits the other way (its top line
// is at y=1528 in the screenshot and 1538 in the golden image), so it is not corrected.
//
// The frame table is scripts/verify/ios-frames.json. Screenshots are scaled to 786 px wide (the golden
// width) only when --golden is given and the device is 393 pt wide. Writes <out>/<frame id>.png,
// <frame id>.diff.png and results.json. Exit code 1 if any frame is PIXEL_FAIL or did not launch.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { arg, tool } from './_tools.mjs';
import { SURFACE_MASKS, compare } from './diff.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const table = JSON.parse(readFileSync(path.join(here, 'ios-frames.json'), 'utf8'));
const udid = arg('udid');
const out = arg('out');
if (!udid || !out) {
  console.error('usage: node scripts/verify/capture-ios.mjs --udid <udid> --out <dir> [--app <.app>] [--golden <dir>] [--only a,b]');
  process.exit(2);
}
const golden = arg('golden');
const only = arg('only')?.split(',');
const extra = arg('extra')?.split(' ').filter(Boolean) ?? [];
const wait = Number(arg('wait', '2500'));
const app = arg('app');

const offsetY = Number(arg('offset-y', '0'));

function shiftUp(file, px) {
  const { PNG } = tool('pngjs');
  const img = PNG.sync.read(readFileSync(file));
  const row = img.width * 4;
  const bg = img.data.subarray(300 * row, 300 * row + 4);
  img.data.copyWithin(0, px * row);
  for (let y = img.height - px; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) img.data.set(bg, y * row + x * 4);
  }
  writeFileSync(file, PNG.sync.write(img));
}

const simctl =(...args) => execFileSync('xcrun', ['simctl', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const quiet = (...args) => { try { return simctl(...args); } catch { return null; } };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

mkdirSync(out, { recursive: true });
quiet('boot', udid);
simctl('bootstatus', udid, '-b');
if (app) simctl('install', udid, app);
quiet('status_bar', udid, 'override', '--time', '9:41', '--batteryState', 'charged', '--batteryLevel', '100', '--cellularBars', '4', '--wifiBars', '3');

const results = [];
for (const frame of table.frames) {
  if (only && !only.includes(frame.id)) continue;
  const shot = path.join(out, `${frame.id}.png`);
  const row = { n: frame.n, id: frame.id, shot };
  try {
    quiet('terminate', udid, table.bundleId);
    simctl('launch', udid, table.bundleId, ...table.common, ...frame.args, ...extra);
    await sleep(wait);
    simctl('io', udid, 'screenshot', shot);
    if (golden) {
      const goldenPath = path.join(golden, `${frame.id}.png`);
      const size = execFileSync('sips', ['-g', 'pixelWidth', shot], { encoding: 'utf8' });
      const width = Number(/pixelWidth: (\d+)/.exec(size)?.[1]);
      if (!existsSync(goldenPath)) {
        row.verdict = 'NO_GOLDEN';
      } else if (width !== 1179) {
        row.verdict = 'NOT_COMPARED';
        row.note = `screenshot is ${width} px wide, the golden image is drawn for a 393 pt device`;
      } else {
        execFileSync('sips', ['-z', '1704', '786', shot], { stdio: 'ignore' });
        if (offsetY > 0) shiftUp(shot, offsetY);
        Object.assign(row, compare({ actualPath: shot, goldenPath, outPath: path.join(out, `${frame.id}.diff.png`), masks: SURFACE_MASKS.ios }));
      }
    }
  } catch (err) {
    row.verdict = 'CAPTURE_FAILED';
    row.note = String(err.stderr || err.message).trim().split('\n').at(-1);
  }
  results.push(row);
  console.log(`${String(frame.n).padStart(2, '0')} ${frame.id.padEnd(36)} ${row.verdict ?? 'CAPTURED'}${row.layout != null ? `  layout ${row.layout}  strict ${row.strict}` : ''}${row.note ? `  (${row.note})` : ''}`);
}
quiet('terminate', udid, table.bundleId);
writeFileSync(path.join(out, 'results.json'), JSON.stringify(results, null, 2) + '\n');
process.exit(results.some((r) => r.verdict === 'PIXEL_FAIL' || r.verdict === 'CAPTURE_FAILED') ? 1 : 0);
