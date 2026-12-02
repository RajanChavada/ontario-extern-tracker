// Compares a screenshot of the running site or app to a v3.1 golden image.
//
//   node scripts/verify/diff.mjs --actual <png> --golden <png> --out <diff.png>
//        [--mask x,y,w,h]... [--surface ios|web-desktop|web-mobile] [--json]
//
// Both images must have the same width. If heights differ, the shared top region
// is compared and the height difference is reported (it is a finding, not hidden).
//
// Two numbers are reported:
//   strict  share of pixels that differ at full resolution (pixelmatch, threshold 0.1).
//           Fonts rasterise differently in Chrome and in iOS, so this is recorded, not gated.
//   layout  share of 8x8 blocks whose mean colour differs by more than 40/255 on any channel.
//           This ignores anti-aliasing and catches moved, missing or recoloured elements.
//
// Verdict on the pixel criterion (set in decisions.md before the first comparison, never loosened
// without a new decisions.md entry):
//   layout <= 0.15            PIXEL_OK
//   0.15 < layout <= 0.30     PIXEL_REVIEW   (the vision review must explain the difference)
//   layout > 0.30             PIXEL_FAIL
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { tool } from './_tools.mjs';

export const LAYOUT_OK = 0.15;
export const LAYOUT_REVIEW = 0.30;
const BLOCK = 8;
const BLOCK_TOLERANCE = 40;

// Regions the mock-up draws differently from a real device or browser, in golden-image pixels.
// ios: status bar with the drawn island (top 54pt) and the home indicator (bottom 34pt).
// web-desktop: the drawn browser chrome bar (44px at 1280 design width, x1.5).
// web-mobile: drawn status bar (54pt) and URL bar (38pt), and the home indicator.
export const SURFACE_MASKS = {
  ios: [[0, 0, 786, 108], [0, 1636, 786, 68]],
  'web-desktop': [[0, 0, 1920, 66]],
  'web-mobile': [[0, 0, 786, 184], [0, 1636, 786, 68]],
};

function parseArgs(argv) {
  const out = { masks: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--mask') out.masks.push(argv[++i].split(',').map(Number));
    else if (a === '--json') out.json = true;
    else if (a.startsWith('--')) out[a.slice(2)] = argv[++i];
  }
  return out;
}

export function compare({ actualPath, goldenPath, outPath, masks = [] }) {
  const { PNG } = tool('pngjs');
  const pixelmatch = tool('pixelmatch');
  const actual = PNG.sync.read(readFileSync(actualPath));
  const golden = PNG.sync.read(readFileSync(goldenPath));
  if (actual.width !== golden.width) {
    throw new Error(`width differs: actual ${actual.width}, golden ${golden.width}. Resize the screenshot first (for the simulator: sips -z 1704 786).`);
  }
  const width = golden.width;
  const height = Math.min(actual.height, golden.height);
  const crop = (img) => {
    const data = Buffer.alloc(width * height * 4);
    img.data.copy(data, 0, 0, width * height * 4);
    return data;
  };
  const a = crop(actual);
  const g = crop(golden);

  const masked = new Uint8Array(width * height);
  for (const [mx, my, mw, mh] of masks) {
    for (let y = Math.max(0, my); y < Math.min(height, my + mh); y += 1) {
      for (let x = Math.max(0, mx); x < Math.min(width, mx + mw); x += 1) {
        masked[y * width + x] = 1;
        const p = (y * width + x) * 4;
        a[p] = g[p] = 128; a[p + 1] = g[p + 1] = 128; a[p + 2] = g[p + 2] = 128; a[p + 3] = g[p + 3] = 255;
      }
    }
  }
  const maskedCount = masked.reduce((s, v) => s + v, 0);
  const compared = width * height - maskedCount;

  const diff = new PNG({ width, height });
  const strictPixels = pixelmatch(a, g, diff.data, width, height, { threshold: 0.1, includeAA: false });

  let blocks = 0;
  let blocksOff = 0;
  for (let by = 0; by + BLOCK <= height; by += BLOCK) {
    for (let bx = 0; bx + BLOCK <= width; bx += BLOCK) {
      const sumA = [0, 0, 0];
      const sumG = [0, 0, 0];
      let live = 0;
      for (let y = by; y < by + BLOCK; y += 1) {
        for (let x = bx; x < bx + BLOCK; x += 1) {
          if (masked[y * width + x]) continue;
          const p = (y * width + x) * 4;
          live += 1;
          for (let c = 0; c < 3; c += 1) { sumA[c] += a[p + c]; sumG[c] += g[p + c]; }
        }
      }
      if (live < (BLOCK * BLOCK) / 2) continue;
      blocks += 1;
      const off = [0, 1, 2].some((c) => Math.abs(sumA[c] - sumG[c]) / live > BLOCK_TOLERANCE);
      if (off) blocksOff += 1;
    }
  }

  if (outPath) {
    mkdirSync(path.dirname(outPath), { recursive: true });
    writeFileSync(outPath, PNG.sync.write(diff));
  }
  const strict = compared ? strictPixels / compared : 0;
  const layout = blocks ? blocksOff / blocks : 0;
  const verdict = layout <= LAYOUT_OK ? 'PIXEL_OK' : layout <= LAYOUT_REVIEW ? 'PIXEL_REVIEW' : 'PIXEL_FAIL';
  return {
    verdict,
    layout: Number(layout.toFixed(4)),
    strict: Number(strict.toFixed(4)),
    width,
    comparedHeight: height,
    actualHeight: actual.height,
    goldenHeight: golden.height,
    heightDelta: actual.height - golden.height,
    thresholds: { layoutOk: LAYOUT_OK, layoutReview: LAYOUT_REVIEW, block: BLOCK, blockTolerance: BLOCK_TOLERANCE, pixelmatch: 0.1 },
    diff: outPath || null,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = parseArgs(process.argv.slice(2));
  if (!args.actual || !args.golden) {
    console.error('usage: diff.mjs --actual <png> --golden <png> [--out <diff.png>] [--surface ios|web-desktop|web-mobile] [--mask x,y,w,h]');
    process.exit(2);
  }
  const masks = [...(SURFACE_MASKS[args.surface] || []), ...args.masks];
  const result = compare({ actualPath: args.actual, goldenPath: args.golden, outPath: args.out, masks });
  console.log(args.json ? JSON.stringify(result) : `${result.verdict} layout=${result.layout} strict=${result.strict} heightDelta=${result.heightDelta}px diff=${result.diff}`);
  process.exit(result.verdict === 'PIXEL_FAIL' ? 1 : 0);
}
