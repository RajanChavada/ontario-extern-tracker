// Usage:
//   node scripts/build-dist.mjs [--umami-id <uuid>] [--gsc <token>] [--site https://<host>] [--out <dir>] [--allow-stale]
//                               [--preview] [--launch]
//   --site defaults to "origin" in site.json (https://ontarioexterns.ca). --out defaults to dist/.
//   --preview  build as a preview: every feature flag on, sample question sets included, stale data only warns.
//   --launch   (or EI_LAUNCH=1) turn the feature flags on in a main build. A plain build is main with them off.
//   The mode and the flags are worked out once, by scripts/flags.mjs.
//
// On Cloudflare Pages (CF_PAGES=1) settings come from build environment variables instead of flags:
//   UMAMI_WEBSITE_ID   Umami website UUID (set for Production only)
//   GSC_VERIFICATION   optional Search Console meta-tag value (not needed with DNS verification)
//   CF_PAGES_BRANCH    set by Cloudflare. Any branch other than "main" is a preview build: analytics are
//                      forced off and stale data only warns. Production (main) fails on stale or invalid data.
//   EI_HEATMAP=1 and POSTHOG_KEY  optional PostHog click and scroll heatmaps (scripts/flags.mjs, isHeatmapOn).
//   POSTHOG_HOST       PostHog region, default https://us.i.posthog.com (https://eu.i.posthog.com for the EU).
//
// Builds dist/: the only folder that is ever uploaded. It contains an explicit allow-list of public files.
// Research notes, docs, tests, scripts and git metadata are never copied.
// The build fails if the data is invalid, if anything would be shown as open on a check older than 2 days, if the
// whole dataset is older than 7 days, or if dist/ contains anything that looks private.
import { readFileSync, writeFileSync, mkdirSync, rmSync, copyFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { validateData, ontarioToday, daysBetween, staleOpenEntries, buildFeed } from '../assets/logic.js';
import { GUIDES_PATH, ORG_NAME, brandTitle, loadGuides, renderPost, renderHub, llmsTxt, orgGraph, faqFromHtml, faqNode, ldScript, configureSite, fillShell, tokenProblems, renderHomeMain, renderPosting, renderHospitals, practiceBlock, signupForm } from './site-pages.mjs';
import { flaggedPages, publicLegalPages, passCard, postingQuestionsCard } from './pass-pages.mjs';
import { appCard, appPages, smartBanner } from './app-page.mjs';
import { stampParts } from '../assets/render.js';
import { resolveBuild, isAppStoreLive, isHeatmapOn, releaseProblems } from './flags.mjs';
import { QUESTIONS_INDEX_PATH, loadQuestionSets, setsForBuild, questionsIndex, lockedPromptsIn, loadGuide, guideOutline, lockedGuideIn, questionCounts } from './questions.mjs';

const root = new URL('../', import.meta.url).pathname;
const args = process.argv.slice(2);
const opt = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const fail = m => { console.error(`BUILD FAILED: ${m}`); process.exit(1); };

const site = (opt('--site') || JSON.parse(readFileSync(root + 'site.json')).origin || '').replace(/\/$/, '');
if (!/^https:\/\/[a-z0-9.-]+$/.test(site)) fail('pass --site https://<host> (https, no path)');
const onPages = process.env.CF_PAGES === '1';
const branch = process.env.CF_PAGES_BRANCH || '';
// The one place the environment decides what ships: build = { mode: 'main'|'preview', flags: { pass, questions, signup } }.
// Page renderers are handed `build` (see 3d). None of them reads process.env.
const build = resolveBuild(process.env, process.argv);
const isPreview = build.mode === 'preview';
// The App Store listing is public only when the owner says so (APP_STORE_LIVE=1). Off in every mode by default.
const appStoreLive = isAppStoreLive(process.env, process.argv);
let umamiId = (opt('--umami-id') || process.env.UMAMI_WEBSITE_ID || '').trim();
if (isPreview && umamiId) { console.log(`preview build (${branch || 'local'}): analytics forced OFF`); umamiId = ''; }
if (umamiId && !/^[0-9a-f-]{36}$/i.test(umamiId)) fail('--umami-id must be the website UUID from Umami');
const gsc = (opt('--gsc') || process.env.GSC_VERIFICATION || '').trim();
if (gsc && !/^[A-Za-z0-9_-]{20,80}$/.test(gsc)) fail('--gsc must be the content value of the Search Console meta tag');
const host = new URL(site).hostname;
const umamiDomains = host.startsWith('www.') ? host : `${host},www.${host}`; // tracker only runs on these hosts (never pages.dev, previews or localhost)
// Optional heatmaps: off unless the owner asks (isHeatmapOn), and like Umami never on a preview.
const heatmap = !isPreview && isHeatmapOn(process.env, process.argv);
const posthogKey = heatmap ? process.env.POSTHOG_KEY.trim() : '';
const posthogHost = (process.env.POSTHOG_HOST || 'https://us.i.posthog.com').trim().replace(/\/$/, '');
if (heatmap && !/^phc_\w+$/.test(posthogKey)) fail('POSTHOG_KEY must be the PostHog project API key (phc_...)');
if (heatmap && !/^https:\/\/[a-z0-9.-]+$/.test(posthogHost)) fail('POSTHOG_HOST must be https://<host>, for example https://eu.i.posthog.com');
// ponytail: hosts follow PostHog's cloud naming; a reverse proxy serves all three from its own host.
const posthogAssets = posthogHost.replace('.i.posthog.com', '-assets.i.posthog.com');
const posthogApp = posthogHost.replace('.i.posthog.com', '.posthog.com');

// 1. Data gate
const data = JSON.parse(readFileSync(process.env.ET_DATA || root + 'data/hospitals.json')); // ET_DATA: tests only
const problems = validateData(data);
if (problems.length) fail('data problems:\n  ' + problems.join('\n  '));
const today = process.env.ET_TODAY || ontarioToday(); // ET_TODAY: tests only
const age = daysBetween(data.dataset_checked, today);
// Nothing may be SHOWN as open on a check older than 2 days. Entries shown as Closed / Not open now / Unconfirmed
// don't block, so a correction can ship while another hospital's board can't be re-checked. The date line stays
// honest because validateData requires dataset_checked <= the oldest entry check. Backstop: 7 days, the point at
// which every entry would show as Unconfirmed anyway.
const staleOpen = staleOpenEntries(data, today).map(e => `${e.id} (checked ${e.last_verified})`);
const strict = !isPreview && !args.includes('--allow-stale');
if (isPreview && (staleOpen.length || age > 2)) console.warn(`WARNING (preview only): data last checked ${data.dataset_checked}, ${age} days ago; shown open on an old check: ${staleOpen.join(', ') || 'none'}`);
if (strict && age > 7) fail(`data last checked ${data.dataset_checked} (${age} days ago). Re-verify (REFRESH.md) before deploying.`);
if (strict && staleOpen.length) fail(`shown as open on a check older than 2 days: ${staleOpen.join(', ')}. Re-verify them, or mark them unconfirmed (REFRESH.md), before deploying.`);
if (age > 2) console.log(`note: the page's "Last full check" line reads ${data.dataset_checked} (the oldest entry check, ${age} days ago)`);
const oldest = data.entries.map(e => e.last_verified).sort()[0];

// 1b. Release gate for the flagged features (architecture 14). A main build stops here while the legal
// pages are drafts, or if a sample question set would be shown. Web pages do not require a mailing address.
const contract = JSON.parse(readFileSync(process.env.ET_CONTRACT || root + 'shared/contract.json')); // ET_CONTRACT: tests only
let questionSets; // every set under content/questions/, in full. Full sets are never written into dist/.
let fullGuide;    // the whole interview guide. Only guideOutline(fullGuide) reaches a page.
try { questionSets = loadQuestionSets({ includeSamples: true }); fullGuide = loadGuide(); } catch (e) { fail(e.message); }
const shownSets = setsForBuild(questionSets, build.mode); // published sets, plus sample sets in a preview
const notReady = releaseProblems(build, contract, shownSets);
if (notReady.length) fail(notReady.join('\n  '));
// 1c. Design tokens: the custom properties in styles.css must equal the contract's "tokens".
const tokenDrift = tokenProblems(readFileSync(root + 'assets/styles.css', 'utf8'), contract.tokens);
if (tokenDrift.length) fail(tokenDrift.join('\n  '));

// 2. Calendar files from the current data
execFileSync(process.execPath, [root + 'scripts/build-ics.mjs'], { stdio: 'inherit' });

// 3. Copy the allow-list
const dist = (opt('--out') ? new URL(opt('--out').replace(/\/?$/, '/'), 'file://' + process.cwd() + '/').pathname : root + 'dist/');
rmSync(dist, { recursive: true, force: true });
const PUBLIC = [
  'index.html', 'what-is-a-clinical-extern-ontario.html', '404.html', 'favicon.svg',
  'favicon-32.png', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'site.webmanifest', 'og.png',
  'assets/appmode.js', 'assets/home.js', 'assets/posting.js', 'assets/render.js', 'assets/logic.js', 'assets/analytics.js', 'assets/article.js', 'assets/styles.css',
  'assets/mascot.js', 'assets/brand/logo.png', 'assets/brand/logo-84.png',
  ...readdirSync(root + 'assets/app').filter(f => f.endsWith('.webp')).map(f => 'assets/app/' + f),
  // Browser modules for the flagged features. A build with the flag off does not ship them.
  ...(build.flags.pass || build.flags.signup ? ['assets/site.js'] : []),
  ...(build.flags.signup ? ['assets/email.js'] : []),
  ...(build.flags.questions ? ['assets/questions.js', 'assets/practice.js'] : []),
  ...(build.flags.pass ? ['assets/pass.js', 'assets/signin.js', 'assets/guide.js'] : []),
  ...(heatmap ? ['assets/heatmap.js'] : []),
  'data/hospitals.json',
  // Only calendar files for entries that still have a closing date (a removed posting must not leave a stale .ics behind).
  ...readdirSync(root + 'cal').filter(f => f.endsWith('.ics') && data.entries.some(e => e.deadline && `${e.id}.ics` === f)).map(f => 'cal/' + f),
];
for (const f of PUBLIC) { mkdirSync(dist + f.split('/').slice(0, -1).join('/'), { recursive: true }); copyFileSync(root + f, dist + f); }

// Public data copy: drop the internal maintainer note.
const { note: _internalNote, ...publicData } = data;
writeFileSync(dist + 'data/hospitals.json', JSON.stringify(publicData, null, 1) + '\n');

// 3a. Generated data files. Each one is listed here so the allow-list in step 7 knows it.
const FEED_PATH = 'feed/v1/postings.json';
const GENERATED_DATA = ['_routes.json', FEED_PATH, ...(build.flags.questions ? [QUESTIONS_INDEX_PATH] : [])];
const writeJson = (path, value) => { mkdirSync(dist + path.split('/').slice(0, -1).join('/'), { recursive: true }); writeFileSync(dist + path, JSON.stringify(value, null, 1) + '\n'); };
// The postings feed (architecture 5), for the app and the home page. Not behind a flag. A test build with a
// pinned date (ET_TODAY) keeps the default timestamp, so two builds of the same day give the same file.
const feed = buildFeed(data, today, {
  freshDays: contract.feed.freshDays, maxApplyHostLength: contract.feed.maxApplyHostLength, siteUrl: site,
  ...(!process.env.ET_TODAY && { generatedAt: new Date().toISOString().replace(/\.\d+Z$/, 'Z') }),
});
writeJson(FEED_PATH, feed);
// Only /api/* runs a Pages Function. Every other path is served as a static file.
writeJson('_routes.json', { version: 1, include: ['/api/*'], exclude: [] });
// Practice questions: public views only (free questions, locked ones as counts). Step 7 checks no locked text got out.
const questions = questionsIndex(shownSets);
if (build.flags.questions) writeJson(QUESTIONS_INDEX_PATH, questions);
// Every page renderer gets the same object and decides from the flags. A renderer never reads process.env.
//   build { mode, flags: { pass, questions, signup } } · contract · feed · questions (public views only) · site · today
//   guide: the guide's headings and its one free section (guideOutline), never a locked section
const pageContext = { build, contract, feed, questions, site, today, appStoreLive, guide: guideOutline(fullGuide),
  heatmap: heatmap ? { region: posthogHost.includes('://eu.') ? 'the European Union' : 'the United States' } : null };
configureSite(pageContext);
// The copy the browser modules need, as a module (a browser cannot import JSON). No ids or keys go in it, and no
// copy only the iPhone app shows (Apple's refund sentence, "one pass, both places" before web accounts open, the
// app's empty-set wording): a browser module never reads those.
const { priceCents: _cents, appleProductId: _apple, stripeTestPriceId: _stripe, stripeMetadataApp: _app, refundText: _appleRefund, alwaysFree: _appFree, cantDo: _appCant, benefits: _appBenefits, bothPlaces: _both, bothPlacesLead: _bothLead, ...passCopy } = contract.pass;
const { notGeneratedTitle: _ngTitle, notGeneratedBadge: _ngBadge, guideButton: _ngButton, ...questionsCopy } = contract.questions;
writeFileSync(dist + 'assets/contract.js', `// Generated by scripts/build-dist.mjs from shared/contract.json. Do not edit in dist/.\nexport const CONTRACT = ${JSON.stringify({ brand: contract.brand, pass: passCopy, questions: questionsCopy, feed: contract.feed, email: contract.email, auth: contract.auth, web: contract.web, analytics: contract.analytics, flags: build.flags })};\n`);

// 3b. Generated pages: guides hub + posts (content/guides/*.md), postings rendered into the home page's HTML,
// llms.txt. Drafts appear on preview builds only, never on main.
// ET_DATA (tests only) swaps in synthetic listings the posts don't refer to, so posts are skipped there.
const posts = process.env.ET_DATA ? [] : loadGuides(root + 'content/guides/', { includeDrafts: isPreview });
const GUIDE_PAGE = { file: 'what-is-a-clinical-extern-ontario.html', path: '/what-is-a-clinical-extern-ontario' };
// The hand-written pages take the shared header, footer and scripts by placeholder.
for (const file of [GUIDE_PAGE.file, '404.html']) writeFileSync(dist + file, fillShell(readFileSync(dist + file, 'utf8')));
// The explainer is hand-written, so its signup form (the same one every guide page has) goes in at its marker.
writeFileSync(dist + GUIDE_PAGE.file, readFileSync(dist + GUIDE_PAGE.file, 'utf8').replace('<!--guide-signup-->', build.flags.signup ? signupForm(contract, 'web-guide', { title: contract.email.cardTitle }) : ''));
const guideHtml = readFileSync(dist + GUIDE_PAGE.file, 'utf8');
const guideModified = (guideHtml.match(/<meta name="dcterms\.modified" content="(\d{4}-\d{2}-\d{2})">/) || [])[1];
if (!guideModified) fail(`${GUIDE_PAGE.file} needs <meta name="dcterms.modified" content="YYYY-MM-DD">`);
const standaloneGuides = [{ title: 'What is an extern in a hospital? Clinical externs in Ontario', description: 'What an extern is, what Ontario clinical externs do on a shift, pay on open postings, whether the job is permanent, year rules, and extern vs intern vs placement vs NGG.', href: GUIDE_PAGE.path, date: guideModified }];
mkdirSync(dist + 'guides', { recursive: true });
const generated = [];
for (const p of posts) {
  writeFileSync(dist + `guides/${p.slug}.html`, renderPost(p, data, today, site));
  generated.push({ file: `guides/${p.slug}.html`, path: `${GUIDES_PATH}/${p.slug}`, lastmod: p.date_modified, type: 'article' });
}
writeFileSync(dist + 'guides.html', renderHub(posts, standaloneGuides, site));
const hubModified = [...posts.map(p => p.date_modified), guideModified].sort().pop();
generated.push({ file: 'guides.html', path: GUIDES_PATH, lastmod: hubModified, type: 'website' });
const counts = questionCounts(questions.sets); // sets, questions and free questions, from the sets this build shows
writeFileSync(dist + 'llms.txt', llmsTxt({ site, data, today, posts, guides: standaloneGuides, questions: build.flags.questions && counts.sets ? counts : null }));
{ // home page: the lists home.js draws are in the HTML too, from the same renderer, for crawlers and no-script readers
  const poolGuide = posts.some(p => p.slug === 'talent-pool-vs-vacancy') ? `${GUIDES_PATH}/talent-pool-vs-vacancy` : GUIDES_PATH;
  const home = renderHomeMain({ feed, today, contract, flags: build.flags, poolGuide,
    practice: build.flags.questions && counts.sets ? practiceBlock(contract, counts) : '',
    passCard: build.flags.pass ? passCard(contract, contract.pass.cardLeadHome, 'home_card') : '',
    appCard: appCard(contract, { appStoreLive, passOn: build.flags.pass }) });
  const html = fillShell(readFileSync(dist + 'index.html', 'utf8'), { nav: 'openings', scripts: ['home.js'] }).replace('<!--home-->', () => home);
  if (!/id="results"[^>]*>\s*<div class="between sec-head"/.test(html)) fail('could not render the listings into index.html');
  writeFileSync(dist + 'index.html', html);
}

// 3d. Posting pages and the hospitals page (not flagged), then the flagged pages. Each page written is pushed onto
// `generated` ({ file, path, lastmod, type, noindex }) so it gets head tags, a sitemap line unless it is noindex,
// and a place on the allow-list.
const writePage = (file, html) => { mkdirSync(dist + file.split('/').slice(0, -1).join('/'), { recursive: true }); writeFileSync(dist + file, html); };
for (const p of feed.postings) {
  const h = feed.hospitals.find(x => x.id === p.hospital_id);
  const cal = PUBLIC.includes(`cal/${p.id}.ics`) ? `/cal/${p.id}.ics` : '';
  writePage(`p/${p.id}.html`, renderPosting(p, { feed, today, contract, flags: build.flags, cal, questionsCard: build.flags.questions ? postingQuestionsCard(p, h, { contract, questions, flags: build.flags }) : '' }));
  generated.push({ file: `p/${p.id}.html`, path: `/p/${p.id}`, lastmod: stampParts(p.last_checked).day || data.dataset_checked, type: 'website' });
}
writePage('hospitals.html', renderHospitals({ feed, today, contract, flags: build.flags }));
generated.push({ file: 'hospitals.html', path: '/hospitals', lastmod: data.dataset_checked, type: 'website' });
for (const page of [...publicLegalPages(pageContext), ...appPages(pageContext), ...flaggedPages(pageContext)]) {
  writePage(page.file, page.html);
  generated.push({ file: page.file, path: page.path, lastmod: data.dataset_checked, type: 'website', noindex: page.noindex });
}

// 4. Production config (no debug logging; analytics only if an id was given)
writeFileSync(dist + 'assets/config.js', `// Generated by scripts/build-dist.mjs on ${today}. Do not edit in dist/.
export const CONFIG = {
  UMAMI_SRC: ${JSON.stringify(umamiId ? 'https://cloud.umami.is/script.js' : '')},
  UMAMI_WEBSITE_ID: ${JSON.stringify(umamiId)},
  UMAMI_DOMAINS: ${JSON.stringify(umamiDomains)},
  FEEDBACK_EMAIL: '',
  DEBUG: false,
};
`);
// The heatmap module gets the key, the host and the domains it may run on (like Umami's data-domains).
if (heatmap) {
  const values = { POSTHOG_KEY: posthogKey, POSTHOG_HOST: posthogHost, SITE_DOMAINS: umamiDomains };
  writeFileSync(dist + 'assets/heatmap.js', readFileSync(root + 'assets/heatmap.js', 'utf8').replace(/'(POSTHOG_KEY|POSTHOG_HOST|SITE_DOMAINS)'/g, (_, name) => JSON.stringify(values[name])));
}

// 5. Head tags: canonical, Open Graph, analytics tag, Search Console verification
// The links in our emails open these pages with a sign-up token in ?t=. Umami never gets their query string, and
// the next page's referrer never carries it either. Every other page keeps its query string (UTM tags).
const TOKEN_PAGE = /^\/email\/(confirmed|unsubscribe)$/;
const umamiTag = (path) => (umamiId
  ? `\n  <script defer src="https://cloud.umami.is/script.js" data-website-id="${umamiId}" data-domains="${umamiDomains}" data-do-not-track="true"${TOKEN_PAGE.test(path) ? ' data-exclude-search="true"' : ''}></script>` : '')
  + (TOKEN_PAGE.test(path) ? '\n  <meta name="referrer" content="no-referrer">' : '');
const gscTag = gsc ? `\n  <meta name="google-site-verification" content="${gsc}">` : '';
// The share image (og.png, 1200x630): every page, the 404 page included.
const ogImage = `<meta property="og:image" content="${site}/og.png">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="The Extern Insider mascot beside the line: Nursing extern postings at Ontario hospitals, before they close.">
  <meta name="twitter:card" content="summary_large_image">`;
writeFileSync(dist + '404.html', readFileSync(dist + '404.html', 'utf8').replace('<link rel="stylesheet"', `${ogImage}\n  <link rel="stylesheet"`));
// Never on sign-in, the pass or the email pages: they hold an address or a payment step. _headers (step 6) keeps
// PostHog from framing them too.
const HEATMAP_FREE = ['sign-in', 'pass', 'email'];
const heatmapTag = (path) => (heatmap && !new RegExp(`^/(${HEATMAP_FREE.join('|')})(/|$)`).test(path) ? '\n  <script type="module" src="/assets/heatmap.js"></script>' : '');
const pages = [
  { file: 'index.html', path: '/', lastmod: data.dataset_checked, type: 'website' },
  { ...GUIDE_PAGE, lastmod: guideModified, type: 'article' }, // Pages serves .html files at the extensionless URL (308 from .html)
  ...generated,
];
for (const p of pages) {
  let html = readFileSync(dist + p.file, 'utf8');
  // JSON-LD for the two hand-written pages (generated pages carry their own)
  if (p.file === 'index.html') html = html.replace('</head>', `  ${ldScript([...orgGraph(site), { '@type': 'WebPage', '@id': `${site}/#page`, url: `${site}/`, name: 'Nursing externships in Ontario', dateModified: data.dataset_checked, isPartOf: { '@id': `${site}/#website` }, about: 'Nursing extern postings at Ontario hospitals' }])}\n</head>`);
  if (p.file === GUIDE_PAGE.file) {
    const url = `${site}${p.path}`;
    const h1 = html.match(/<h1>([^<]+)<\/h1>/)[1];
    html = html.replace('</head>', `  ${ldScript([...orgGraph(site), { '@type': 'Article', '@id': `${url}#article`, headline: h1, url, mainEntityOfPage: url, dateModified: guideModified, inLanguage: 'en-CA', author: { '@id': `${site}/#org` }, publisher: { '@id': `${site}/#org` } }, faqNode(url, faqFromHtml(html))])}\n</head>`);
  }
  const title = brandTitle(html.match(/<title>([^<]+)<\/title>/)[1], { home: p.file === 'index.html' });
  html = html.replace(/<title>[^<]+<\/title>/, `<title>${title}</title>`);
  const desc = html.match(/<meta name="description" content="([^"]+)"/)[1];
  const tags = `
  <link rel="canonical" href="${site}${p.path}">
  <meta property="og:type" content="${p.type || 'website'}">
  <meta property="og:site_name" content="${ORG_NAME}">
  <meta property="og:title" content="${title}">
  <meta property="og:description" content="${desc}">
  <meta property="og:url" content="${site}${p.path}">
  ${ogImage}${appStoreLive ? '\n  ' + smartBanner(contract) : ''}${gscTag}${umamiTag(p.path)}${heatmapTag(p.path)}`;
  html = html.replace('<link rel="stylesheet"', tags.trimStart() + '\n  <link rel="stylesheet"');
  // Link straight to the final URLs so clicks don't go through a redirect.
  html = html.replaceAll('href="what-is-a-clinical-extern-ontario.html"', 'href="/what-is-a-clinical-extern-ontario"').replaceAll('href="./"', 'href="/"');
  writeFileSync(dist + p.file, html);
}

// 6. robots.txt, sitemap.xml, Cloudflare Pages _headers
writeFileSync(dist + 'robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${site}/sitemap.xml\n`);
writeFileSync(dist + 'sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.filter(p => !p.noindex).map(p => `  <url><loc>${site}${p.path}</loc><lastmod>${p.lastmod}</lastmod></url>`).join('\n')}
</urlset>
`);
// With the heatmap on, PostHog's hosts are added, and its app may frame the site to draw the heatmap over it.
const policy = (heat) => [
  "default-src 'self'",
  `script-src 'self' https://cloud.umami.is${heat ? ` ${posthogAssets}` : ''}`,
  `connect-src 'self' https://gateway.umami.is https://cloud.umami.is${heat ? ` ${posthogHost} ${posthogAssets}` : ''}`,
  "img-src 'self' data:",
  "style-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  `frame-ancestors ${heat ? posthogApp : "'none'"}`,
].join('; ');
// The pages that never load the heatmap keep the policy without it. Cloudflare applies rules in file order and
// joins a header set twice, so each rule first drops the one from /* ("! Name").
const heatmapFree = heatmap ? HEATMAP_FREE.flatMap((name) => [`/${name}`, `/${name}/*`]).map((path) => `
${path}
  ! Content-Security-Policy
  Content-Security-Policy: ${policy(false)}
`).join('') : '';
writeFileSync(dist + '_headers', `/*
  Content-Security-Policy: ${policy(heatmap)}
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), interest-cohort=()
${heatmapFree}
# Only the real domain is indexed. The project's pages.dev address and its preview
# deployments (<hash>.<project>.pages.dev) serve the same files, so they are noindex.
https://:project.pages.dev/*
  X-Robots-Tag: noindex

https://:version.:project.pages.dev/*
  X-Robots-Tag: noindex

/data/*
  Cache-Control: public, max-age=300, must-revalidate

/feed/*
  Cache-Control: public, max-age=300, must-revalidate

/assets/*
  Cache-Control: public, max-age=300, must-revalidate

/cal/*
  Content-Type: text/calendar; charset=utf-8
  Cache-Control: public, max-age=300, must-revalidate
`);

// 6b. Short campaign links (/t1, /i1, ...) → home page with UTM tags. Source of truth: marketing/carousel/links.json.
const LINKS = JSON.parse(readFileSync(root + 'marketing/carousel/links.json'));
writeFileSync(dist + '_redirects', Object.entries(LINKS.links).flatMap(([k, l]) => {
  const to = `/?utm_source=${l.source}&utm_medium=${l.medium}&utm_campaign=${LINKS.campaign}&utm_content=${l.content}`;
  return [...new Set([k, k.toUpperCase()])].map(p => `/${p} ${to} 302`); // typed on a phone, "T1" may be capitalised
}).join('\n') + '\n');

// 7. Leak scan: only allow-listed files, nothing private inside them
const walk = d => readdirSync(d).flatMap(f => statSync(d + f).isDirectory() ? walk(d + f + '/') : [d + f]);
const files = walk(dist).map(f => f.slice(dist.length));
// 6c. Versioned asset URLs: pages ask for /assets/x.js?v=<hash of every asset> and modules import each other the
// same way, so a cache can never mix two builds (Cloudflare served old CSS and JS with new pages after PR #24).
const assetFiles = files.filter(f => /^assets\/[\w.-]+\.(js|css)$/.test(f)).sort();
const assetHash = createHash('sha256');
for (const f of assetFiles) assetHash.update(f).update(readFileSync(dist + f));
const assetVersion = assetHash.digest('hex').slice(0, 10);
for (const f of files.filter(f => f.endsWith('.html'))) writeFileSync(dist + f, readFileSync(dist + f, 'utf8').replace(/(["'])\/assets\/([\w.-]+\.(?:js|css))\1/g, `$1/assets/$2?v=${assetVersion}$1`));
for (const f of assetFiles.filter(f => f.endsWith('.js'))) writeFileSync(dist + f, readFileSync(dist + f, 'utf8').replace(/(\bfrom\s*|\bimport\s*\(\s*)(["'])\.\/([\w.-]+\.js)\2/g, `$1$2./$3?v=${assetVersion}$2`));
const allowed = new Set([...PUBLIC, ...GENERATED_DATA, 'assets/config.js', 'assets/contract.js', 'robots.txt', 'sitemap.xml', '_headers', '_redirects', 'llms.txt', ...generated.map(g => g.file)]);
const extra = files.filter(f => !allowed.has(f));
if (extra.length) fail('unexpected files in dist: ' + extra.join(', '));
// The only addresses a page may show: the contact address and the input hint, both from the contract. Exact
// occurrences are taken out of the text before the scan. Any other address still fails the build.
const SHOWN_ADDRESSES = [contract.brand.contactEmail, contract.email.placeholder].filter(a => typeof a === 'string' && a.includes('@'));
// research/ only where a path segment starts (/research/, "research/), so a public link such as
// https://www.tehn.ca/education-research/... is not mistaken for the private research folder.
const BAD = [/\/Users\/|\/home\/|[A-Z]:\\\\Users/, /(?<![\w-])research\//,/\.git\b/, /127\.0\.0\.1|localhost|192\.168\./, /DEBUG:\s*true/, /@[a-z0-9-]+\.(com|ca|org)\b/i];
// Optional extra patterns (e.g. names of unrelated private projects), one regex per line, kept out of git.
if (existsSync(root + '.leakscan.local')) for (const l of readFileSync(root + '.leakscan.local', 'utf8').split('\n').map(x => x.trim()).filter(x => x && !x.startsWith('#'))) BAD.push(new RegExp(l, 'i'));
for (const f of files) {
  const raw = readFileSync(dist + f, 'utf8');
  const text = SHOWN_ADDRESSES.reduce((t, address) => t.replaceAll(address, ''), raw);
  for (const re of BAD) if (re.test(text)) fail(`${f} matches private pattern ${re}`);
  // Locked question text never ships, from any set on disk: sample, draft or published.
  const locked = lockedPromptsIn(raw, questionSets);
  if (locked.length) fail(`${f} contains locked question text (${locked.map(l => `${l.set} ${l.question}`).join(', ')}). Only the public view may be written into dist/. Fix: pass the set through publicView() in assets/rules.js before rendering it.`);
  // The same for the interview guide: only its headings and its one free section may ship.
  const lockedGuide = lockedGuideIn(raw, fullGuide);
  if (lockedGuide.length) fail(`${f} contains locked interview guide text (sections ${lockedGuide.join(', ')}). Only guideOutline() in scripts/questions.mjs may reach a page.`);
}
for (const f of files.filter(f => f.endsWith('.html'))) if (/JobPosting/.test(readFileSync(dist + f, 'utf8'))) fail(`${f}: JobPosting structured data must not be used`);
for (const f of files.filter(f => f.endsWith('.html'))) for (const m of readFileSync(dist + f, 'utf8').matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
  try { JSON.parse(m[1]); } catch (e) { fail(`${f}: invalid JSON-LD (${e.message})`); }
}
console.log(`guides: ${posts.length} post(s)${isPreview ? ' incl. drafts' : ''} at ${GUIDES_PATH}`);

console.log(`\ndist/ built for ${site}`);
console.log(`output: ${dist}${onPages ? ` (Cloudflare Pages, branch ${branch || '?'}, ${isPreview ? 'preview' : 'production'})` : ''}`);
console.log(`mode ${build.mode}; flags ${Object.entries(build.flags).map(([k, on]) => `${k} ${on ? 'ON' : 'off'}`).join(', ')}; question sets shown: ${build.flags.questions ? questions.sets.length : 'none (flag off)'}${questions.sets.some(s => s.sample) ? ' (sample sets, preview only)' : ''}`);
if (onPages && !isPreview && !umamiId) console.warn('WARNING: production build without UMAMI_WEBSITE_ID: the site works but nothing is measured.');
console.log(`data checked ${data.dataset_checked} (oldest entry ${oldest}); analytics ${umamiId ? 'ON (' + umamiDomains + ' only)' : 'OFF (no --umami-id)'}; heatmap ${heatmap ? `ON (PostHog, ${posthogHost})` : 'off'}; Search Console tag ${gsc ? 'included' : 'not included'}`);
let total = 0;
for (const f of files.sort()) { const n = statSync(dist + f).size; total += n; console.log(`  ${String(n).padStart(7)}  ${f}`); }
console.log(`  ${String(total).padStart(7)}  total bytes, ${files.length} files`);
