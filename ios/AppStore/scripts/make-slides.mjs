// Builds the 6.9" App Store slides (1320x2868 PNG, no alpha) from raw simulator captures.
// Uses playwright-core + pngjs from ~/Documents/startup/ei-verify-tools (kept outside the repo) and local Chrome.
// Run from the repo root: node ios/AppStore/scripts/make-slides.mjs
import fs from "node:fs"; import os from "node:os"; import { createRequire } from "node:module";
const TOOLS = process.env.EI_TOOLS || `${os.homedir()}/Documents/startup/ei-verify-tools/node_modules`;
const { chromium } = createRequire(import.meta.url)(`${TOOLS}/playwright-core`);
const { PNG } = createRequire(import.meta.url)(`${TOOLS}/pngjs`);
const t = JSON.parse(fs.readFileSync("shared/contract.json", "utf8")).tokens;
const RAW = "ios/AppStore/screenshots/raw", OUT = "ios/AppStore/screenshots/6.9";

// Screens with no closing dates, no SAMPLE tags and no prices (build 2 brief). Raw captures come from the Debug
// build's launch arguments, which open the real bundled sets and guide.
export const SLIDES = [
  { file: "practice-sets", head: "Practice for <mark>extern interviews</mark>", sub: "7 practice sets, each with free sample questions." },
  { file: "questions-general", head: "Free sample questions <mark>in every set</mark>", sub: "Practice questions, not the hospital's actual questions." },
  { file: "practice-set-general", head: "Tips for <mark>every answer</mark>", sub: "What a strong answer covers, with the optional pass. Pay once." },
  { file: "guide", head: "A written <mark>interview guide</mark>", sub: "How to prepare, STAR answers, questions to ask, and what to do after." },
  { file: "alerts-settings", head: "A reminder before <mark>a saved posting closes</mark>", sub: "The day before, at 9 a.m. Free. No account needed." },
];

const b64 = f => fs.readFileSync(f).toString("base64");
const logo = b64("assets/brand/logo.png");
function html(s, i) {
  const dark = i % 2 === 0;
  const bg = dark ? t.navy : t.yellow, fg = dark ? t.white : t.navy, markBg = dark ? t.yellow : t.white;
  return `<!doctype html><style>
  *{box-sizing:border-box;margin:0}
  body{width:1320px;height:2868px;background:${bg};color:${fg};font-family:-apple-system,"SF Pro Display",system-ui,sans-serif;
       display:flex;flex-direction:column;align-items:center;overflow:hidden}
  .brand{display:flex;align-items:center;gap:22px;margin-top:120px;font-size:46px;font-weight:700;letter-spacing:-.5px}
  .brand img{width:104px;height:104px}
  h1{margin-top:52px;width:1160px;text-align:center;text-wrap:balance;font-size:96px;line-height:1.12;font-weight:800;letter-spacing:-2px}
  mark{background:${markBg};color:${t.navy};padding:0 14px;border-radius:10px;-webkit-box-decoration-break:clone;box-decoration-break:clone}
  p{margin-top:34px;width:1080px;text-align:center;text-wrap:balance;font-size:46px;line-height:1.3;font-weight:500;opacity:.85}
  .phone{position:absolute;left:50%;bottom:90px;transform:translateX(-50%);width:956px;padding:28px;background:#0E0F12;border-radius:152px;
         box-shadow:0 0 0 5px #4A4E57,0 0 0 7px #1B1D22,0 50px 90px rgba(0,0,0,.35)}
  .phone img{display:block;width:900px;height:1955px;border-radius:126px}
  .btn{position:absolute;width:9px;background:#3A3D45;border-radius:4px}
  </style>
  <div class="brand"><img src="data:image/png;base64,${logo}">Extern Insider</div>
  <h1>${s.head}</h1><p>${s.sub}</p>
  <div class="phone"><img src="data:image/png;base64,${b64(`${RAW}/${s.file}.png`)}">
    <div class="btn" style="left:-16px;top:330px;height:110px"></div><div class="btn" style="left:-16px;top:500px;height:180px"></div>
    <div class="btn" style="left:-16px;top:710px;height:180px"></div><div class="btn" style="right:-16px;top:560px;height:280px"></div></div>`;
}

// Re-encode as 8-bit RGB (colour type 2) so the PNG has no alpha channel.
export function flatten(buf) { const png = PNG.sync.read(buf); return PNG.sync.write(png, { colorType: 2, inputHasAlpha: true }); }

if (import.meta.url === `file://${process.argv[1]}`) {
  const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  const page = await browser.newPage({ viewport: { width: 1320, height: 2868 }, deviceScaleFactor: 1 });
  for (const [i, s] of SLIDES.entries()) {
    await page.setContent(html(s, i)); await page.evaluate(() => document.fonts.ready);
    // Text must fit: the headline block must end above the phone.
    const gap = await page.evaluate(() => document.querySelector(".phone").getBoundingClientRect().top - document.querySelector("p").getBoundingClientRect().bottom);
    if (gap < 40) throw new Error(`${s.file}: text overlaps the phone (gap ${gap}px)`);
    const name = `${String(i + 1).padStart(2, "0")}-${s.file}.png`;
    fs.writeFileSync(`${OUT}/${name}`, flatten(await page.screenshot({ type: "png" })));
    console.log(name, `gap ${Math.round(gap)}px`);
  }
  await browser.close();
  // IAP review screenshot: the real paywall capture, flattened.
  fs.writeFileSync("ios/AppStore/screenshots/iap-review-paywall.png", flatten(fs.readFileSync(`${RAW}/paywall.png`)));
}
