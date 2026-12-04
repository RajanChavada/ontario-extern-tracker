// Build-time pages for search and answer engines: the guides hub and posts (/guides, /guides/<slug>),
// the postings list rendered into the home page's HTML, JSON-LD, and llms.txt.
//
// Posts live in content/guides/<slug>.md: a small front-matter block, then Markdown. Facts are never typed into a
// post. They are tokens that read data/hospitals.json at build time, so a post can't disagree with the tracker:
//   {{shn.deadline|date}}  {{shn.pay_text}}  {{humber.postings.length}}  {{shn|status}}  {{shn|checked}}  {{shn.source_url}}
// Every entry a post uses must be listed in its front matter `facts`. Unknown entries or fields fail the build.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { status, formatDate, daysBetween, openSummary, countHospitals } from '../assets/logic.js';
import { fill, icon, smp, homeLists, homePeek, checkLine, postingMain, postingWhen, viewRows, stampParts, checkedShort, monthDay } from '../assets/render.js';

export const GUIDES_PATH = '/guides'; // hub URL; posts are GUIDES_PATH/<slug>. Change here only, before anything is indexed.
export const ORG_NAME = 'Extern Insider';

/** Puts the brand on a title tag. The home page leads with it; every other page keeps its own words first and ends with it. */
export function brandTitle(title, { home = false } = {}) {
  const base = title.replace(/\s*(?:[:·|–-])\s*Extern Insider\s*$/i, '').trim();
  if (base.includes(ORG_NAME)) return base; // the brand is already in the words, as in "Extern Insider emails"
  return home ? `${ORG_NAME} | ${base}` : `${base} | ${ORG_NAME}`;
}

export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const longDate = (iso) => formatDate(iso).replace(/^\w+, /, ''); // "Nov 23, 2026"
const shortDate = (iso) => longDate(iso).replace(/, \d{4}$/, ''); // "Nov 23"

// ---------------------------------------------------------------- posts
/** Parse "key: value" front matter between --- lines. Arrays are written [a, b]. */
export function parseFrontMatter(text, file = '') {
  const m = text.match(/^---\n([\s\S]*?)\n---\n?/);
  if (!m) throw new Error(`${file}: missing front matter`);
  const meta = {};
  for (const line of m[1].split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const kv = line.match(/^([a-z_]+):\s*(.*)$/);
    if (!kv) throw new Error(`${file}: bad front-matter line "${line}"`);
    let v = kv[2].trim();
    if (/^\[.*\]$/.test(v)) v = v.slice(1, -1).split(',').map((x) => x.trim()).filter(Boolean);
    else v = v.replace(/^"(.*)"$/, '$1');
    meta[kv[1]] = v;
  }
  return { meta, body: text.slice(m[0].length) };
}

const REQUIRED = ['title', 'description', 'slug', 'status', 'date_published', 'date_modified', 'facts', 'answer'];

/** Load every post. Drafts are dropped unless includeDrafts (preview builds show them for review). */
export function loadGuides(dir, { includeDrafts = false } = {}) {
  if (!existsSync(dir)) return [];
  const posts = readdirSync(dir).filter((f) => f.endsWith('.md')).sort().map((f) => {
    const { meta, body } = parseFrontMatter(readFileSync(dir + f, 'utf8'), f);
    for (const k of REQUIRED) if (meta[k] === undefined || meta[k] === '') throw new Error(`${f}: front matter needs "${k}"`);
    if (`${meta.slug}.md` !== f) throw new Error(`${f}: slug "${meta.slug}" must match the file name`);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(meta.slug)) throw new Error(`${f}: slug must be lowercase words joined by hyphens`);
    if (!['draft', 'published'].includes(meta.status)) throw new Error(`${f}: status must be draft or published`);
    for (const k of ['date_published', 'date_modified']) if (!/^\d{4}-\d{2}-\d{2}$/.test(meta[k])) throw new Error(`${f}: ${k} must be YYYY-MM-DD`);
    if (meta.date_modified < meta.date_published) throw new Error(`${f}: date_modified is before date_published`);
    if (!Array.isArray(meta.facts)) throw new Error(`${f}: facts must be a list, e.g. [shn, mackenzie]`);
    const words = meta.answer.split(/\s+/).length;
    if (words < 30 || words > 70) throw new Error(`${f}: the answer (the snippet) should be 40-60 words; it has ${words}`);
    return { ...meta, body, file: f };
  });
  const seen = new Set();
  for (const p of posts) { if (seen.has(p.slug)) throw new Error(`duplicate slug ${p.slug}`); seen.add(p.slug); }
  return posts.filter((p) => includeDrafts || p.status === 'published');
}

const getPath = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : k === 'length' ? o.length : o[k]), obj);

/** Replace {{entry.field|format}} tokens with values from the data. */
export function resolveTokens(text, post, data, today) {
  const byId = new Map(data.entries.map((e) => [e.id, e]));
  return text.replace(/\{\{\s*([a-z0-9-]+)(?:\.([a-z_.]+))?(?:\|([a-z]+))?\s*\}\}/g, (tok, id, field, fmt) => {
    const e = byId.get(id);
    if (!e) throw new Error(`${post.file}: ${tok}: no entry "${id}" in hospitals.json`);
    if (!post.facts.includes(id)) throw new Error(`${post.file}: ${tok}: add "${id}" to the post's facts list`);
    if (!field) {
      if (fmt === 'status') return status(e, today, data.stale_after_days).label;
      if (fmt === 'checked') return `checked ${longDate(e.last_verified)}`;
      throw new Error(`${post.file}: ${tok}: use {{${id}|status}}, {{${id}|checked}} or {{${id}.<field>}}`);
    }
    const v = getPath(e, field);
    if (v === undefined || v === null || v === '') throw new Error(`${post.file}: ${tok}: ${id}.${field} is empty in hospitals.json`);
    if (fmt === 'date') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error(`${post.file}: ${tok}: not a date`);
      return daysBetween(v, today) > 0 ? `${longDate(v)} (that date has passed)` : longDate(v);
    }
    if (fmt) throw new Error(`${post.file}: ${tok}: unknown format "${fmt}"`);
    return String(v);
  });
}

/** Small Markdown subset: ## / ### headings, paragraphs, - and 1. lists, | tables |, [links](url), **bold**, *italic*. */
export function markdown(md) {
  const inline = (s) => esc(s)
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+|\/[^)\s]*)\)/g, (m, t, u) => `<a href="${u}"${u.startsWith('http') ? ' rel="noopener"' : ''}>${t}</a>`)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
  const out = [];
  let list = null;
  let para = [];
  const flushPara = () => { if (para.length) { out.push(`<p>${inline(para.join(' '))}</p>`); para = []; } };
  const flushList = () => { if (list) { out.push(`<${list.tag}>${list.items.map((i) => `<li>${inline(i)}</li>`).join('')}</${list.tag}>`); list = null; } };
  // GitHub-style table: | header |, then | --- |, then rows. Pipe lines without that divider stay a paragraph.
  let table = null;
  const flushTable = () => {
    if (!table) return;
    const [head, div, ...rows] = table.map((l) => l.slice(1, -1).split('|').map((c) => c.trim()));
    if (div && div.length === head.length && div.every((c) => /^:?-+:?$/.test(c))) {
      for (const r of rows) if (r.length !== head.length) throw new Error(`markdown table: a row has ${r.length} cells, the header has ${head.length}`);
      const tr = (cells, tag) => `<tr>${cells.map((c) => `<${tag}>${inline(c)}</${tag}>`).join('')}</tr>`;
      out.push(`<table><thead>${tr(head, 'th')}</thead><tbody>${rows.map((r) => tr(r, 'td')).join('')}</tbody></table>`);
    } else out.push(`<p>${inline(table.join(' '))}</p>`);
    table = null;
  };
  for (const raw of md.split('\n')) {
    const line = raw.trimEnd();
    let m;
    const isRow = /^\|.*\|$/.test(line);
    if (!isRow) flushTable();
    if (!line.trim()) { flushPara(); flushList(); continue; }
    if (isRow) { flushPara(); flushList(); (table ||= []).push(line); continue; }
    if ((m = line.match(/^(#{2,3})\s+(.*)$/))) { flushPara(); flushList(); out.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`); continue; }
    if ((m = line.match(/^(-|\d+\.)\s+(.*)$/))) {
      flushPara();
      const tag = m[1] === '-' ? 'ul' : 'ol';
      if (!list || list.tag !== tag) { flushList(); list = { tag, items: [] }; }
      list.items.push(m[2]);
      continue;
    }
    if (list && /^\s{2,}\S/.test(raw)) { list.items[list.items.length - 1] += ' ' + line.trim(); continue; }
    flushList();
    para.push(line.trim());
  }
  flushPara(); flushList(); flushTable();
  return out.join('\n');
}

/** FAQ pairs from a page: after an <h2>FAQ</h2>, each <p><strong>Question?</strong> answer</p>. */
export function faqFromHtml(html) {
  const at = html.search(/<h2>\s*FAQ\s*<\/h2>/i);
  if (at < 0) return [];
  const rest = html.slice(at).split(/<h2>/i).slice(0, 2).join('');
  const strip = (s) => s.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  return [...rest.matchAll(/<p><strong>([^<]+\?)<\/strong>\s*([\s\S]*?)<\/p>/g)].map((m) => ({ q: strip(m[1]), a: strip(m[2]) }));
}

// ---------------------------------------------------------------- JSON-LD
export function orgGraph(site) {
  return [
    { '@type': 'Organization', '@id': `${site}/#org`, name: ORG_NAME, url: `${site}/`, description: "Independent tracker of Ontario nursing extern postings, checked on hospitals' own career pages. Not affiliated with any hospital or Ontario Health." },
    { '@type': 'WebSite', '@id': `${site}/#website`, name: ORG_NAME, alternateName: new URL(site).hostname, url: `${site}/`, inLanguage: 'en-CA', publisher: { '@id': `${site}/#org` } },
  ];
}
export function faqNode(url, faqs) {
  return faqs.length ? { '@type': 'FAQPage', '@id': `${url}#faq`, url, mainEntity: faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) } : null;
}
export function ldScript(nodes) {
  // JSON-LD is a data block, not a script the browser runs. "<" is escaped so the text can never close the tag.
  const json = JSON.stringify({ '@context': 'https://schema.org', '@graph': nodes.filter(Boolean) }).replace(/</g, '\\u003c');
  return `<script type="application/ld+json">${json}</script>`;
}

// ---------------------------------------------------------------- pages
// The build hands over what every page frame needs, once: the contract, the feed, the flags and the day.
const SITE = { contract: null, feed: null, flags: {}, today: '' };
export function configureSite({ contract, feed, build, today, appStoreLive = false }) { Object.assign(SITE, { contract, feed, flags: build.flags, today, appStoreLive }); }
const anyFlag = (flags) => Object.values(flags || {}).some(Boolean);

/** "Rajan Chavada, Extern Insider, <postal address> · <contact email>": who sends the email, under every form. */
export const senderLine = (c) => `${esc(c.brand.sender)}, ${esc(c.address.postal)} · ${esc(c.brand.contactEmail)}`;
/** Wraps one phrase of a title in <mark>, the yellow highlight. */
export const marked = (text, phrase) => esc(text).replace(esc(phrase), `<mark>${esc(phrase)}</mark>`);
// The header draws the logo at 28 to 42px, so it gets an 84px copy (6 KB, not the 66 KB original).
export const logo = (size, cls = 'logo') => `<img class="${cls}" src="/assets/brand/${size <= 42 ? 'logo-84' : 'logo'}.png" alt="" width="${size}" height="${size}">`;
const eye = (id, cx, cy) => {
  const shape = `cx="${cx}" cy="${cy}" rx="12" ry="15.5" transform="rotate(-4 ${cx} ${cy})"`;
  return `<g class="eye"><clipPath id="${id}"><ellipse ${shape}/></clipPath><ellipse ${shape} fill="#FFF"/><g clip-path="url(#${id})"><g class="pupil"><circle cx="${cx + 3.5}" cy="${cy - 4.5}" r="6.3" fill="#14213D"/><circle cx="${cx + 5.6}" cy="${cy - 6.9}" r="1.9" fill="#FFF"/></g></g><ellipse ${shape} fill="none" stroke="#14213D" stroke-width="4.6"/></g>`;
};
/** The logo drawn inline, so assets/mascot.js can blink its eyes and move its pupils. Decorative, like the image. */
export const mascot = (size) => `<svg class="logo mascot" data-mascot viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true" focusable="false"><defs><path id="mascot-body" d="M48.5 6A11.7 11.7 0 0 1 66.7 10.2A11.7 11.7 0 0 1 81.3 21.8A11.7 11.7 0 0 1 89.4 38.7A11.7 11.7 0 0 1 89.4 57.3A11.7 11.7 0 0 1 81.3 74.2A11.7 11.7 0 0 1 66.7 85.8A11.7 11.7 0 0 1 48.5 90A11.7 11.7 0 0 1 30.3 85.8A11.7 11.7 0 0 1 15.7 74.2A11.7 11.7 0 0 1 7.6 57.3A11.7 11.7 0 0 1 7.6 38.7A11.7 11.7 0 0 1 15.7 21.8A11.7 11.7 0 0 1 30.3 10.2A11.7 11.7 0 0 1 48.5 6Z"/></defs><use href="#mascot-body" x="3.5" y="4.5" fill="#14213D" stroke="#FBFAF7" stroke-width="3"/><use href="#mascot-body" fill="#FFD60A" stroke="#FBFAF7" stroke-width="3"/>${eye('mascot-l', 35.5, 50)}${eye('mascot-r', 62.5, 47.5)}</svg>`;

const NAV = [['openings', '/', null], ['hospitals', '/hospitals', null], ['questions', '/questions', 'questions'], ['pass', '/pass', 'pass'], ['email', '/email', 'signup'], ['signIn', '/sign-in', 'pass']];
const navLinks = (nav, flags, cls = '') => NAV.filter(([, , flag]) => !flag || flags[flag])
  .map(([key, href]) => `<a${cls ? ` class="${cls}"` : ''} href="${href}" data-nav="${key}"${key === nav ? ' aria-current="page"' : ''}>${esc(SITE.contract.web.nav[key])}</a>`).join('');

export function header({ nav = '', flags = SITE.flags } = {}) {
  // On a phone the nav lives in the footer; "Menu" jumps there with no script.
  return `<header class="site-head" data-zone="nav"><a class="brand" href="/">${logo(42)}<span class="wordmark rd">${esc(SITE.contract.brand.name)}</span></a><nav class="site-nav" aria-label="Site">${navLinks(nav, flags)}</nav><a class="tlink menu-link" href="#foot-nav">${esc(SITE.contract.web.nav.menu)}</a></header>`;
}

export function footer({ nav = '', flags = SITE.flags } = {}) {
  const c = SITE.contract;
  const W = c.web;
  const { day } = stampParts(SITE.feed.oldest_check);
  const links = [
    `<a class="link" href="/privacy">${esc(W.privacyLink)}</a>`,
    anyFlag(flags) && `<a class="link" href="/terms">${esc(W.termsLink)}</a>`,
    flags.signup && `<a class="link" href="/email">${esc(c.email.consentPageTitle)}</a>`,
    anyFlag(flags) && `<a class="link" href="mailto:${esc(c.brand.contactEmail)}">${esc(W.contactLink)}</a>`,
    anyFlag(flags) && senderLine(c),
    `<a class="link" href="/app">${esc(W.app.footerLink)}</a>`,
    `<a class="link" href="${GUIDES_PATH}">${esc(W.guidesLink)}</a>`,
    `<a class="link" href="/what-is-a-clinical-extern-ontario">${esc(W.explainerLink)}</a>`,
  ].filter(Boolean).join(' · ');
  return `<footer class="w-foot" data-zone="footer">
  <nav class="foot-nav" id="foot-nav" aria-label="Site, on a phone">${navLinks(nav, flags, 'tlink')}</nav>
  <div class="foot-top"><span>${esc(fill(c.brand.independentLine, { count: SITE.feed.hospitals.length }))}</span><span class="nowrap">${esc(SITE.feed.sample ? W.sampleData : day ? fill(W.lastFullCheck, { date: monthDay(day) }) : '')}</span></div>
  <p class="foot-links">${links}${flags.pass ? ` <button type="button" class="tlink" data-sign-out hidden>${esc(W.nav.signOut)}</button>` : ''}</p>
</footer>`;
}

/** The script every page loads: site.js when a feature is on (header state, signup forms), else analytics only. */
const baseScript = (flags) => (flags.pass || flags.signup ? 'site.js' : 'article.js');
// appmode.js is a classic script, first in <head>, so a page the iPhone app opened (?from=app) hides its pass
// links before it draws. See docs/IOS-EXTERNAL-LINK-RISK.md.
const scriptTags = (names) => ['<script src="/assets/appmode.js"></script>', ...names.map((name) => `<script type="module" src="/assets/${name}"></script>`)].join('\n  ');

/**
 * One page. Every generated page goes through here, so each has the same head, header, <main> and footer.
 * nav: the key of the current nav item. scripts: page modules under /assets. head: extra head markup (JSON-LD).
 * noindex: keep the page out of search results (account, checkout and email-link pages).
 */
export function layout({ title, description, nav = '', body, scripts = [], flags = SITE.flags, head = '', noindex = false, mainClass = '' }) {
  return `<!doctype html>
<html lang="en-CA">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="${SITE.contract.tokens.paper}">${noindex ? '\n  <meta name="robots" content="noindex">' : ''}
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
  <link rel="icon" href="/favicon-32.png" sizes="32x32" type="image/png">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="apple-touch-icon" href="/apple-touch-icon.png">
  <link rel="manifest" href="/site.webmanifest">
  <link rel="stylesheet" href="/assets/styles.css">
  ${scriptTags([baseScript(flags), ...scripts])}${head ? '\n  ' + head : ''}
</head>
<body>
${header({ nav, flags })}
<main${mainClass ? ` class="${mainClass}"` : ''}>
${body}
</main>
${footer({ nav, flags })}
</body>
</html>
`;
}

/** Header, footer and scripts for the hand-written pages (index.html, 404.html, the explainer), by placeholder. */
export function fillShell(html, { nav = '', scripts = [], flags = SITE.flags } = {}) {
  for (const mark of ['<!--site-scripts-->', '<!--site-header-->', '<!--site-footer-->']) if (!html.includes(mark)) throw new Error(`a hand-written page is missing ${mark}`);
  return html.replace('<!--site-scripts-->', scriptTags([baseScript(flags), ...scripts])).replace('<!--site-header-->', header({ nav, flags })).replace('<!--site-footer-->', footer({ nav, flags }));
}

/** Design tokens: every custom property in styles.css must equal its value in the contract. One line per problem. */
export function tokenProblems(css, tokens) {
  const want = new Map();
  const kebab = (k) => k.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());
  const walk = (obj, prefix) => { for (const [k, v] of Object.entries(obj)) { if (v && typeof v === 'object') walk(v, `${prefix}${kebab(k)}-`); else want.set(`--${prefix}${kebab(k)}`, typeof v === 'number' ? `${v}px` : String(v)); } };
  walk(tokens, '');
  const norm = (v) => v.toLowerCase().replace(/\s+/g, '');
  const have = new Map([...css.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;}]+)[;}]/g)].map((m) => [m[1], m[2].trim()]));
  const problems = [];
  for (const [name, value] of want) {
    if (!have.has(name)) problems.push(`design token ${name} is missing from assets/styles.css (the contract says ${value})`);
    else if (norm(have.get(name)) !== norm(value)) problems.push(`design token ${name} is ${have.get(name)} in assets/styles.css, the contract says ${value}. Fix: change one so they match (shared/contract.json "tokens" is the owner).`);
  }
  for (const name of have.keys()) if (!want.has(name) && !name.startsWith('--font-')) problems.push(`custom property ${name} in assets/styles.css is not a design token in shared/contract.json. Fix: add it to "tokens" or remove it.`);
  return problems;
}

const crumbs = `<p class="crumbs"><a href="/">${ORG_NAME}</a> · <a href="${GUIDES_PATH}">Guides</a></p>`;

/** Entries a post uses, with their current check dates: the Sources list. */
function sourcesFor(post, data) {
  const byId = new Map(data.entries.map((e) => [e.id, e]));
  return post.facts.map((id) => byId.get(id)).filter(Boolean);
}

export function renderPost(post, data, today, site) {
  const url = `${site}${GUIDES_PATH}/${post.slug}`;
  const facts = sourcesFor(post, data);
  const checked = facts.map((e) => e.last_verified).sort()[0];
  const stale = facts.some((e) => daysBetween(e.last_verified, today) > (data.stale_after_days ?? 7));
  const body = markdown(resolveTokens(post.body, post, data, today));
  const answer = esc(resolveTokens(post.answer, post, data, today));
  const faqs = faqFromHtml(body);
  const ld = ldScript([
    ...orgGraph(site),
    {
      '@type': 'BlogPosting', '@id': `${url}#post`, headline: post.title, description: post.description, url,
      mainEntityOfPage: url, datePublished: post.date_published, dateModified: post.date_modified, inLanguage: 'en-CA',
      author: { '@id': `${site}/#org` }, publisher: { '@id': `${site}/#org` }, isPartOf: { '@id': `${site}/#website` },
      citation: facts.map((e) => e.source_url),
    },
    { '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: ORG_NAME, item: `${site}/` },
      { '@type': 'ListItem', position: 2, name: 'Guides', item: `${site}${GUIDES_PATH}` },
      { '@type': 'ListItem', position: 3, name: post.title, item: url },
    ] },
    faqNode(url, faqs),
  ]);
  return layout({ title: post.title, description: post.description, head: ld, body: `<article class="article" data-zone="article">
  ${crumbs}
  <h1>${esc(post.title)}</h1>
  <p class="answer"><strong>Short answer:</strong> ${answer}</p>
  ${guideSignup()}
  <p class="src">Published ${longDate(post.date_published)}${post.date_modified !== post.date_published ? `, updated ${longDate(post.date_modified)}` : ''}. Hospital facts last checked ${longDate(checked)} on each hospital's own page (linked below). Not affiliated with any hospital or Ontario Health.</p>
  ${stale ? `<p class="notice">Some details here were last checked more than ${data.stale_after_days ?? 7} days ago. Confirm on the hospital's own posting before applying.</p>` : ''}
  <a class="btn cta" href="/">See which extern postings are open now →</a>
${body}
  <h2>Sources</h2>
  <ul class="sources">${facts.map((e) => `<li><a href="${esc(e.source_url)}" rel="noopener">${esc(e.hospital)}: ${esc(e.program_name)}</a> <span class="src">(${esc(status(e, today, data.stale_after_days).label)}, checked ${longDate(e.last_verified)})</span></li>`).join('')}</ul>
  <a class="btn cta" href="/">Check open extern postings →</a>
</article>` });
}

/** Hub: every guide, newest first. `extraGuides` are standalone guide pages (e.g. the extern explainer). */
export function renderHub(posts, extraGuides, site) {
  const url = `${site}${GUIDES_PATH}`;
  const items = [
    ...posts.map((p) => ({ title: p.title, description: p.description, href: `${GUIDES_PATH}/${p.slug}`, date: p.date_modified })),
    ...extraGuides,
  ].sort((a, b) => b.date.localeCompare(a.date));
  const ld = ldScript([
    ...orgGraph(site),
    { '@type': 'CollectionPage', '@id': `${url}#page`, url, name: 'Guides for Ontario nursing externs', isPartOf: { '@id': `${site}/#website` },
      hasPart: items.map((i) => ({ '@type': 'Article', headline: i.title, url: `${site}${i.href}`, dateModified: i.date })) },
  ]);
  return layout({ title: 'Guides for Ontario nursing externs: pay, talent pools, deadlines', description: 'Short, sourced answers about nursing externships at Ontario hospitals: what externs are, talent pools vs real vacancies, closing dates and criteria. Facts come from hospitals\' own pages.', head: ld, body: `<article class="article" data-zone="article">
  <p class="crumbs"><a href="/">${ORG_NAME}</a></p>
  <h1>Guides for Ontario nursing externs</h1>
  <p>Short answers to the questions students ask about extern postings. Every fact links to the hospital's own page and shows when we checked it.</p>
  ${guideSignup()}
  <ul class="guide-list">${items.map((i) => `<li><a href="${esc(i.href)}"><strong>${esc(i.title)}</strong></a><br><span class="src">${esc(i.description)} Updated ${longDate(i.date)}.</span></li>`).join('')}</ul>
  <a class="btn cta" href="/">See which extern postings are open now →</a>
</article>` });
}

/** The signup form on a guide page, under the short answer (flag signup). */
const guideSignup = () => (SITE.flags.signup ? signupForm(SITE.contract, 'web-guide', { title: SITE.contract.email.cardTitle }) : '');

// ---------------------------------------------------------------- home page, rendered at build time
/** The same headline the page script writes, so crawlers and no-JS readers get it too. */
export function staticIntro(data, today) {
  const sum = openSummary(data.entries, today);
  const parts = [];
  if (sum.positions) parts.push(`${sum.positions} list${sum.positions === 1 ? 's' : ''} positions`);
  if (sum.pools) parts.push(`${sum.pools} ${sum.pools === 1 ? 'is a talent pool' : 'are talent pools'}`);
  if (sum.other) parts.push(`${sum.other} ${sum.other === 1 ? "doesn't" : "don't"} say`);
  const standfirst = `<strong>${sum.hospitals} ${sum.hospitals === 1 ? 'hospital is' : 'hospitals are'} taking applications</strong>${sum.hospitals !== sum.listings ? ` (${sum.listings} listings)` : ''}${parts.length ? `: ${esc(parts.join(', '))}` : ''}.${sum.nextDeadline ? ` Next closing date: ${esc(shortDate(sum.nextDeadline))}.` : ''}`;
  const dateline = `Last full check of all ${data.entries.length} listings at ${countHospitals(data.entries)} hospitals, on their own career pages: ${shortDate(data.dataset_checked)}. Each listing shows the date we last checked it.`;
  return { standfirst, dateline };
}

/**
 * A signup form. Pressing the button is the consent, so there is no checkbox. The sender line sits under it.
 * options: title (a visible label above the form), follow (a hospital id, sent as "follow"; the server ignores it
 * until following a hospital ships), primary (false: a white button, where another yellow one shares the screen).
 */
export function signupForm(c, surface, { title = '', follow = '', primary = true } = {}) {
  const id = `email-${surface}`;
  const input = (cls) => `<input class="input${cls}" id="${id}" name="email" type="email" autocomplete="email" required placeholder="${esc(c.email.placeholder)}">`;
  const casl = `${esc(c.email.consentText)} ${senderLine(c)} · <a class="link" href="/privacy">${esc(c.web.privacyLink)}</a>`;
  const msg = '<p class="msg" data-signup-msg role="alert" hidden></p>';
  if (surface === 'web-mobile') {
    return `<div class="box m-signup m-only" id="signup" data-zone="signup"><label class="row" for="${id}">${icon('mail', 's')}${esc(c.web.signupTitleMobile)}</label><form class="row gap8" data-signup="${surface}" novalidate>${input('')}<button class="btn sm primary" type="submit">${esc(c.email.buttons.webMobile)}</button></form>${msg}<p class="tiny muted mt6" data-casl>${casl}</p></div>`;
  }
  // The home hero's form is for the desktop layout (a phone gets web-mobile). Any other form shows at every width.
  const label = `<label class="${title ? 'signup-h rd' : 'sr'}" for="${id}">${esc(title || c.web.emailLabel)}</label>`;
  const hidden = follow ? `<input type="hidden" name="follow" value="${esc(follow)}">` : '';
  return `<div${surface === 'web-home' ? ' class="d-only"' : ' class="signup-any"'} data-zone="signup">${title ? label : ''}<form class="w-form" data-signup="${surface}" novalidate>${title ? '' : label}${hidden}${input('')}<button class="btn${primary ? ' primary' : ''}" type="submit">${icon('mail')}${esc(c.email.buttons.web)}</button></form>${msg}<p class="casl" data-casl>${casl}</p></div>`;
}

/** "Try free practice questions": above the pass card, so free practice comes before the paid pitch. counts from questionCounts(). */
export function practiceBlock(c, counts) {
  const W = c.web;
  return `<div class="w-card passrow practice-block" data-zone="practice">
      <div><h2>${esc(W.homePracticeTitle)}</h2><p>${esc(fill(W.homePracticeBody, { free: counts.free, sets: counts.sets }))} ${esc(c.questions.label)}</p></div>
      <div class="center"><a class="btn fit" href="/questions#general-sets">${esc(W.homePracticeButton)}</a></div>
    </div>`;
}

/**
 * The panel that opens under Apply: an email signup and the hospital's free practice. Hidden until the click
 * (home.js, posting.js). `practice` is the practice link, `follow` the hospital id for the form.
 */
const applyPanel = (c, flags, { practice = '', follow = '', primary = true }) => (flags.signup || practice
  ? `<div class="apply-panel" data-zone="apply_panel" hidden>${flags.signup ? signupForm(c, 'web-after-apply', { title: c.web.applyPanelTitle, follow, primary }) : ''}${practice ? `<p class="apply-practice">${practice}</p>` : ''}</div>` : '');
const practiceLink = (c, h) => `<a class="link strong" href="/questions${h ? `/${esc(h.id)}` : ''}" data-practice>${esc(h ? fill(c.web.applyPanelPractice, { hospital: h.short_name }) : c.web.nav.questions)}</a>`;

/** The home page's <main>: headline, signup (flag signup), the lists, practice and the pass card (handed in). */
export function renderHomeMain({ feed, today, contract: c, flags, passCard = '', appCard = '', practice = '', poolGuide = GUIDES_PATH }) {
  const count = feed.hospitals.length;
  const title = fill(c.brand.heroTitle, { count });
  const tail = title.slice(title.lastIndexOf(', ') + 2);
  return `  <div class="w-hero" data-zone="hero">
    <div>
      <h1>${marked(title, tail)}</h1>
      <p class="which"><a class="tlink" href="/hospitals">${esc(fill(c.web.whichHospitals, { count }))}</a><span class="muted m-only" id="check-line">· ${esc(checkLine(feed, today, c, true))}</span></p>
      <p class="lead d-only">${esc(c.brand.heroLead)}</p>
      ${flags.signup ? signupForm(c, 'web-home') : ''}
    </div>
    <div class="w-peek" id="peek">${mascot(150)}${homePeek(feed, today, c)}</div>
  </div>
  <div class="w-sec">
    <p class="since-line" id="since" role="status" hidden></p>
    <div id="results" data-zone="openings" data-as-of="${today}" data-pool-guide="${esc(poolGuide)}">${homeLists(feed, today, c, { poolGuide, flags, between: flags.signup ? signupForm(c, 'web-mobile') : '' })}
    </div>
    ${flags.signup ? `<div class="d-only end-signup" id="signup-end">${signupForm(c, 'web-home-end', { title: c.email.cardTitle, primary: false })}</div>` : ''}
    ${applyPanel(c, flags, { practice: flags.questions ? practiceLink(c) : '', primary: false })}
    ${practice}
    ${passCard}
    ${appCard ? `<div data-zone="app">${appCard}</div>` : ''}
  </div>`;
}

/**
 * /p/{id}: the posting on the left, the practice-questions card (handed in, flag questions) on the right.
 * An open posting gets the apply panel; a closed or unconfirmed one gets the weekly roundup form ("... from all 16
 * hospitals, {hospital} included") as its one yellow button. Both forms carry the hospital as "follow", which the
 * server ignores while FOLLOW_HOSPITAL is off, so the words promise only the roundup. Then up to 3 other open postings.
 */
export function renderPosting(p, { feed, today, contract: c, flags, questionsCard = '', cal = '' }) {
  const W = c.web;
  const h = feed.hospitals.find((x) => x.id === p.hospital_id);
  const contact = anyFlag(flags) ? `mailto:${c.brand.contactEmail}` : '';
  const v = viewRows(feed, today);
  const live = [...v.open, ...v.pools];
  const others = live.filter((r) => r.p.id !== p.id);
  const next = live.some((r) => r.p.id === p.id)
    ? applyPanel(c, flags, { practice: flags.questions ? practiceLink(c, h) : '', follow: h.id })
    : flags.signup ? `<div class="pfollow">${signupForm(c, 'web-posting', { title: fill(W.followTitle, { hospital: h.short_name, count: feed.hospitals.length }), follow: h.id })}</div>` : '';
  const related = others.length ? `<div class="prelated" data-zone="related"><h2 class="grp-h">${esc(fill(W.otherOpen, { count: others.length }))}</h2>
        <div class="mlist plain">${others.slice(0, 3).map((r) => `<a class="mrow" href="/p/${esc(r.p.id)}"><span class="t">${esc(r.p.title)}<small>${esc(r.h.short_name)} · ${esc(postingWhen(r.p, c))}</small></span></a>`).join('')}</div>
        <p class="mt8"><a class="tlink" href="/#openings">${esc(fill(W.otherOpenAll, { count: live.length }))}</a></p></div>` : '';
  const body = `<div class="w-page">
    <p class="crumb" data-zone="crumb"><a class="link" href="/">${esc(W.nav.openings)}</a> › <a class="link" href="/hospitals#${esc(h.id)}">${esc(h.name)}</a> › ${esc(p.title)}</p>
    <div class="w-grid pgrid">
      <div class="pcol" id="posting-main" data-zone="posting" data-posting="${esc(p.id)}" data-as-of="${today}" data-cal="${esc(cal)}" data-contact="${esc(contact)}">
          ${postingMain(p, h, feed, today, c, { cal, contact })}
      </div>
      ${questionsCard ? `<div class="qside">${questionsCard}</div>` : ''}
      ${next}
      ${flags.signup ? `<p class="pemail" data-zone="signup">${icon('mail', 's')} <a class="tlink" href="/email">${esc(W.postingEmailLink)}</a></p>` : ''}
      ${related}
    </div>
  </div>`;
  return layout({
    title: `${p.title}, ${h.name}: closing date and how to apply`,
    description: `${p.title} at ${h.name}: the closing date the hospital published, when we last checked it, and the link to the hospital's own posting.`,
    nav: 'openings', body, scripts: ['posting.js', ...(questionsCard ? ['questions.js'] : [])], flags,
  });
}

/** /hospitals: every hospital we check, what we list for it and when we last looked. */
export function renderHospitals({ feed, today, contract: c, flags }) {
  const W = c.web;
  const v = viewRows(feed, today);
  const rows = feed.hospitals.map((h) => {
    const mine = v.rows.filter((r) => r.h.id === h.id);
    const live = mine.filter((r) => r.st.status === 'open');
    const open = live.length;
    const text = `${mine.length} listed, ${open} open`;
    // The name and the open count go to the posting, or to the list when the hospital has several open.
    const to = open > 1 ? '/#openings' : (live[0] || mine[0]) ? `/p/${(live[0] || mine[0]).p.id}` : '';
    const name = to ? `<a class="link" href="${esc(to)}">${esc(h.name)}</a>` : esc(h.name);
    const count = open ? `<span>${mine.length} listed, <a class="link" href="${esc(to)}">${open} open</a></span>` : esc(text);
    const link = flags.questions ? `<a class="link" href="/questions/${esc(h.id)}">${esc(W.nav.questions)}</a>` : '';
    // A phone row goes to the hospital's practice page when it exists, else to its first listing. A hospital with
    // no listing at all gets a plain row.
    const href = flags.questions ? `/questions/${h.id}` : mine[0] ? `/p/${mine[0].p.id}` : '';
    const inner = `<span class="t">${esc(h.name)}<small>${esc(h.city || '')} · ${esc(text)} · checked ${esc(checkedShort(h.last_checked, today).toLowerCase())}</small></span>`;
    return {
      tr: `<tr><td class="role" id="${esc(h.id)}">${name} ${smp(c, feed.sample === true)}</td><td>${esc(h.city || '')}</td><td>${count}</td><td class="muted">${esc(checkedShort(h.last_checked, today))}</td><td>${link}</td></tr>`,
      m: href ? `<a class="mrow" href="${esc(href)}">${inner}</a>` : `<div class="mrow">${inner}</div>`,
    };
  });
  const title = fill(W.hospitalsTitle, { count: feed.hospitals.length });
  const body = `<div class="w-page" data-zone="hospitals">
    <h1 class="w-h1">${esc(title)}</h1>
    <p class="lede tight">${esc(W.hospitalsLede)} ${esc(checkLine(feed, today, c))}</p>
    <table class="w-table hosp"><colgroup><col class="c1"><col class="c2"><col class="c3"><col class="c4"><col class="c5"></colgroup><thead><tr>${[...W.hospitalCols, ''].map((t) => `<th scope="col">${esc(t)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => r.tr).join('')}</tbody></table>
    <div class="mlist">${rows.map((r) => r.m).join('')}</div>
  </div>`;
  return layout({ title: `${title}: Ontario nursing extern postings`, description: `The ${feed.hospitals.length} Ontario hospitals whose nursing extern postings Extern Insider checks, with the date of the last check.`, nav: 'hospitals', body, flags });
}

// ---------------------------------------------------------------- llms.txt
export function llmsTxt({ site, data, today, posts, guides, questions = null }) {
  const sum = openSummary(data.entries, today);
  // Only when the practice pages ship; counts come from the sets the build shows.
  const practice = questions ? `\n- [Practice questions for Ontario extern interviews](${site}/questions): ${questions.sets} practice sets, ${questions.total} questions, ${questions.freeEach} free in every set (${questions.free} free in all). In the style a hospital may ask, generated from public sources; not the hospital's actual questions` : '';
  return `# ${ORG_NAME}

> Independent, free tracker of nursing externship (clinical extern) postings at Ontario hospitals. Each listing is checked on the hospital's own careers page and shows its status (positions listed, talent pool, posting live, not open now, closed or unconfirmed), closing date, pay as posted, listed criteria (program, year, BCLS) and the date it was last checked. Not affiliated with any hospital, Ontario Health or the Ministry of Health.

Data: last full check ${data.dataset_checked}. ${data.entries.length} listings at ${countHospitals(data.entries)} hospitals. On ${today}: ${sum.hospitals} hospitals (${sum.listings} listings) taking applications. Listings are re-checked at least every ${data.stale_after_days ?? 7} days; a listing not re-checked within ${data.stale_after_days ?? 7} days is marked Unconfirmed, never Open. Talent pools are labelled as talent pools, never as vacancies.

## Main pages
- [Ontario extern postings: what's open, closing dates and criteria](${site}/): the tracker, with per-listing status, closing date, the date of the last check and a link to the hospital's own posting
- [What is an extern in a hospital? Clinical externs in Ontario](${site}/what-is-a-clinical-extern-ontario): what externs do on a shift, pay on open postings, whether the job is permanent, year rules, recruiting windows, and extern vs intern vs clinical placement vs Nursing Graduate Guarantee
- [Extern Insider for iPhone](${site}/app): the free iPhone tracker of Ontario nursing extern postings, with an optional CA$9.99 one-time pass for practice questions and an interview guide${practice}
- [Guides](${site}${GUIDES_PATH}): short sourced answers for nursing students

## Guides
${[...posts.map((p) => `- [${p.title}](${site}${GUIDES_PATH}/${p.slug}): ${p.description}`), ...guides.map((g) => `- [${g.title}](${site}${g.href}): ${g.description}`)].join('\n')}

## Data
- [hospitals.json](${site}/data/hospitals.json): the listings as JSON (status, deadline, pay_text, eligibility, source_url, last_verified for each)
`;
}
