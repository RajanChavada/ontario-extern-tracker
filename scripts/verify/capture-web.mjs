// Screenshots of the built website in each v3.1 web frame's state, compared with the golden images.
//
//   node scripts/verify/capture-web.mjs --out <dir> [--golden <reference dir>] [--only id,id]
//
// What it does, all on 127.0.0.1:
//   1. builds a preview site from tests/fixtures/v31-hospitals.json (the sample postings the frames draw) for
//      2026-12-02, into a temporary folder;
//   2. starts scripts/dev-server.mjs on it (real router, fake mailer, fake Stripe, in-memory database);
//   3. opens Chrome and puts each page in the frame's state: signed out, a confirmed email (the link from the
//      fake mailer), signed in (the code from GET /__dev/mail), pass active (the fake Stripe pay page);
//   4. writes <id>.png and <id>.diff.png for each frame and results.json, and prints both tables.
// Desktop: 1280 px viewport at device scale 1.5 (1920 px, as the golden images). The mock-up draws a browser bar
// above each page (46 px at 1280, 69 image px), so the same strip is put above the screenshot. diff.mjs masks it.
// Phone: the golden image is the whole 393 x 852 screen with a status bar and an address bar on top (98 pt). The
// page is captured in what is left for it, 393 x 754 at device scale 2, and placed under a 196 px strip.
// It also loads every built page at 1280, 980 and 393 px and records whether the document is wider than the
// viewport. The server, the browser and the temporary folder are closed and removed before it exits.
import { mkdirSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { arg, launchChrome, tool } from './_tools.mjs';
import { compare, SURFACE_MASKS } from './diff.mjs';
import { buildSite, builtFiles } from '../../tests/helpers/builds.mjs';
import { startDevServer } from '../dev-server.mjs';

const root = new URL('../../', import.meta.url).pathname;
const out = arg('out');
const golden = arg('golden', path.join(os.homedir(), 'Documents/startup/ei-build-evidence/run-20261202-1617/reference'));
const only = (arg('only', '') || '').split(',').filter(Boolean);
if (!out) { console.error('usage: capture-web.mjs --out <dir> [--golden <reference dir>] [--only id,id]'); process.exit(2); }
mkdirSync(out, { recursive: true });

const TODAY = '2026-12-02';
const EMAIL = JSON.parse(readFileSync(root + 'shared/contract.json', 'utf8')).email.placeholder; // you@school.ca, as drawn
const SURFACES = {
  'web-desktop': { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1.5, strip: 69, fill: [20, 33, 61] },
  'web-mobile': { viewport: { width: 393, height: 754 }, deviceScaleFactor: 2, strip: 196, fill: [251, 250, 247] },
};
const HOSPITAL = '/questions/sunnybrook-health-sciences-centre';

const build = buildSite({ mode: 'preview', today: TODAY, data: root + 'tests/fixtures/v31-hospitals.json' });
if (build.code !== 0) { console.error(build.stderr); rmSync(build.out, { recursive: true, force: true }); process.exit(1); }
let server = null;
let browser = null;
const results = { today: TODAY, golden, frames: [], overflow: [] };

/** The newest message the fake mailer kept for a template, as text to search. */
async function lastMail(template) {
  const messages = await (await fetch(`${server.url}/__dev/mail`)).json();
  const message = messages.filter((m) => m.template === template).pop();
  if (!message) throw new Error(`the fake mailer has no ${template} message`);
  return JSON.stringify(message);
}

async function shoot(page, id, surface, state) {
  if (only.length && !only.includes(id)) return;
  const { PNG } = tool('pngjs');
  const s = SURFACES[surface];
  await page.evaluate(() => document.fonts.ready);
  const shot = PNG.sync.read(await page.screenshot({ fullPage: true }));
  const image = new PNG({ width: shot.width, height: shot.height + s.strip });
  for (let i = 0; i < shot.width * s.strip; i += 1) { image.data[i * 4] = s.fill[0]; image.data[i * 4 + 1] = s.fill[1]; image.data[i * 4 + 2] = s.fill[2]; image.data[i * 4 + 3] = 255; }
  shot.data.copy(image.data, shot.width * s.strip * 4);
  const actualPath = path.join(out, `${id}.png`);
  writeFileSync(actualPath, PNG.sync.write(image));
  const goldenPath = path.join(golden, `${id}.png`);
  const frame = { id, surface, state, url: page.url().replace(server.url, '').replace(/t=[^&]+/, 't=<token>') };
  if (!existsSync(goldenPath)) results.frames.push({ ...frame, verdict: 'NO_GOLDEN' });
  else {
    try {
      const r = compare({ actualPath, goldenPath, outPath: path.join(out, `${id}.diff.png`), masks: SURFACE_MASKS[surface] });
      results.frames.push({ ...frame, verdict: r.verdict, layout: r.layout, strict: r.strict, heightDelta: r.heightDelta, actualHeight: r.actualHeight, goldenHeight: r.goldenHeight });
    } catch (err) { results.frames.push({ ...frame, verdict: 'ERROR', error: err.message }); }
  }
  console.log(JSON.stringify(results.frames.at(-1)));
}

try {
  server = await startDevServer({ dist: build.out, seconds: 540 });
  browser = await launchChrome();
  const open = async (surface) => {
    const context = await browser.newContext({ viewport: SURFACES[surface].viewport, deviceScaleFactor: SURFACES[surface].deviceScaleFactor });
    // The pages redraw for the reader's date, so the browser's date is the fixture's day.
    if (context.clock?.setFixedTime) await context.clock.setFixedTime(new Date(`${TODAY}T15:00:00Z`));
    const page = await context.newPage();
    return { context, page, go: (url) => page.goto(server.url + url, { waitUntil: 'networkidle' }) };
  };

  // ---- phone, signed out
  const phone = await open('web-mobile');
  await phone.go('/');
  await shoot(phone.page, 'screen-web-mobile', 'web-mobile', 'signed out');
  await phone.go('/p/sunnybrook');
  await shoot(phone.page, 'screen-web-mobile-posting', 'web-mobile', 'signed out');
  await phone.go(HOSPITAL);
  await shoot(phone.page, 'screen-web-mobile-questions', 'web-mobile', 'signed out');
  await phone.go('/');
  await phone.page.fill('#email-web-mobile', EMAIL);
  await phone.page.click('form[data-signup="web-mobile"] button');
  await phone.page.waitForURL('**/email/sent');
  await phone.page.waitForLoadState('networkidle');
  await shoot(phone.page, 'screen-web-mobile-email-success', 'web-mobile', 'after the signup form on / (phone)');
  await phone.context.close();

  // ---- desktop, signed out
  const desk = await open('web-desktop');
  for (const [id, url] of [['screen-web-home', '/'], ['screen-web-posting', '/p/sunnybrook'], ['screen-web-footer-casl', '/email'], ['screen-web-hospital-questions', HOSPITAL], ['screen-web-pass', '/pass']]) {
    await desk.go(url);
    await shoot(desk.page, id, 'web-desktop', 'signed out');
  }
  // email confirmed: sign up on the home page, then open the link the fake mailer was given
  await desk.go('/');
  await desk.page.fill('#email-web-home', EMAIL);
  await desk.page.click('form[data-signup="web-home"] button');
  await desk.page.waitForURL('**/email/sent');
  const link = (await lastMail('confirm-signup')).match(/\/email\/confirmed\?t=([A-Za-z0-9_.~%-]+)/);
  if (!link) throw new Error('no confirm link in the fake mailer message');
  await desk.go(`/email/confirmed?t=${link[1]}`);
  await desk.page.waitForSelector('#confirm[data-state="ok"]');
  await shoot(desk.page, 'screen-web-email-confirmed', 'web-desktop', 'signup confirmed by the emailed link');
  // sign in: email, then the 6-digit code from the fake mailer. The frame shows three digits typed.
  await desk.go('/sign-in');
  await desk.page.fill('#signin-email', EMAIL);
  await desk.page.click('#email-form button');
  await desk.page.waitForSelector('#signin[data-state="code"]');
  const code = (await lastMail('sign-in-code')).match(/\b(\d{6})\b/)[1];
  await desk.page.locator('#signin-code').pressSequentially(code.slice(0, 3));
  await shoot(desk.page, 'screen-web-sign-in', 'web-desktop', 'code step, three digits typed');
  await desk.page.locator('#signin-code').pressSequentially(code.slice(3));
  await desk.page.click('#code-form button[type="submit"]');
  await desk.page.waitForSelector('#signin[data-state="nopass"]');
  // buy: /pass, then the fake Stripe page, which sends the signed webhook and returns to /pass/active
  await desk.go('/pass');
  await desk.page.click('#buy');
  await desk.page.waitForURL('**/__fake-stripe/pay/**');
  await desk.page.click('#pay');
  await desk.page.waitForURL('**/pass/active');
  await desk.page.waitForSelector('#pass-active[data-state="active"]', { timeout: 40000 });
  await desk.page.waitForLoadState('networkidle');
  await shoot(desk.page, 'screen-web-pass-active', 'web-desktop', 'signed in, pass bought through the fake Stripe page');
  await desk.go('/practice?set=sunnybrook-medicine');
  await desk.page.waitForSelector('#practice-start:not([hidden])');
  await shoot(desk.page, 'screen-web-practice-set', 'web-desktop', 'signed in, pass active, set unlocked');
  await desk.context.close();

  // ---- horizontal scroll: every built page at three widths
  if (!only.length) {
    const pages = builtFiles(build.out).filter((f) => f.endsWith('.html') && f !== '404.html').map((f) => '/' + f.replace(/\.html$/, '').replace(/^index$/, ''));
    const rows = new Map(pages.map((p) => [p, { page: p }]));
    for (const width of [1280, 980, 393]) {
      const context = await browser.newContext({ viewport: { width, height: 800 } });
      const page = await context.newPage();
      for (const url of pages) {
        await page.goto(server.url + url, { waitUntil: 'load' });
        rows.get(url)[`w${width}`] = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      }
      await context.close();
    }
    results.overflow = [...rows.values()].map((r) => ({ ...r, scrolls: [1280, 980, 393].some((w) => r[`w${w}`] > 0) }));
  }
} catch (err) {
  results.error = String(err && err.stack ? err.stack.split('\n').slice(0, 4).join(' | ') : err);
  console.error(results.error);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  if (server) await server.close();
  rmSync(build.out, { recursive: true, force: true });
  writeFileSync(path.join(out, 'results.json'), JSON.stringify(results, null, 1) + '\n');
}

console.log('\nframe | verdict | layout | strict | height delta');
for (const f of results.frames) console.log(`${f.id} | ${f.verdict} | ${f.layout ?? '-'} | ${f.strict ?? '-'} | ${f.heightDelta ?? '-'}`);
const wide = results.overflow.filter((r) => r.scrolls);
console.log(`\nhorizontal scroll: ${results.overflow.length} pages at 1280, 980 and 393 px, ${wide.length} wider than the viewport`);
for (const r of wide) console.log(`${r.page} | 1280: ${r.w1280} | 980: ${r.w980} | 393: ${r.w393}`);
if (results.frames.some((f) => f.verdict === 'PIXEL_FAIL' || f.verdict === 'ERROR')) process.exitCode = 1;
