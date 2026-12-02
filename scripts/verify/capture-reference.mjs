// Golden images: one element screenshot per v3.1 frame, at device scale 2.
// The baseline is the spec. Nothing in the repo edits these images.
//
//   node scripts/verify/capture-reference.mjs --html <screens-v3.1.html> --out <dir>
//
// Phone frames: the 393x852 `.screen` element (786x1704 px at 2x), without bezel or caption.
// Web frames: the `.web` element (1280 CSS px at zoom .75, so 960 CSS px wide on the board).
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { arg, launchChrome } from './_tools.mjs';

const html = arg('html');
const out = arg('out');
if (!html || !out) {
  console.error('usage: capture-reference.mjs --html <screens-v3.1.html> --out <dir>');
  process.exit(2);
}
mkdirSync(out, { recursive: true });

const browser = await launchChrome();
try {
  const context = await browser.newContext({ viewport: { width: 1400, height: 1000 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  await page.goto(pathToFileURL(path.resolve(html)).href);
  await page.evaluate(() => document.fonts.ready);

  const frames = await page.$$eval('figure[id^="screen-"]', (figures) => figures.map((f) => ({
    id: f.id,
    surface: f.classList.contains('wide') ? 'web-desktop' : (f.querySelector('.urlbar') ? 'web-mobile' : 'ios'),
    target: f.querySelector('.web') ? '.web' : '.screen',
    text: (f.querySelector('.web, .screen')?.innerText || '').replace(/\s+\n/g, '\n').trim(),
    caption: f.querySelector('figcaption')?.innerText || '',
  })));

  const index = [];
  let n = 0;
  for (const frame of frames) {
    n += 1;
    const file = `${frame.id}.png`;
    const el = page.locator(`#${frame.id} ${frame.target}`).first();
    await el.scrollIntoViewIfNeeded();
    await el.screenshot({ path: path.join(out, file) });
    const box = await el.boundingBox();
    index.push({ n, id: frame.id, surface: frame.surface, file, cssWidth: Math.round(box.width), cssHeight: Math.round(box.height) });
    writeFileSync(path.join(out, `${frame.id}.txt`), `${frame.text}\n`);
  }
  writeFileSync(path.join(out, 'index.json'), `${JSON.stringify(index, null, 2)}\n`);
  console.log(`captured ${index.length} frames into ${out}`);
  const bySurface = index.reduce((acc, f) => ({ ...acc, [f.surface]: (acc[f.surface] || 0) + 1 }), {});
  console.log(JSON.stringify(bySurface));
} finally {
  await browser.close();
}
