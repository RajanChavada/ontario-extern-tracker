#!/usr/bin/env node
// Hotzones: which named areas of a page ([data-zone]) readers reach, click and stay on, drawn over a screenshot.
//
//   node scripts/hotzones.mjs --events <file> [--events <file> ...] --page / [--dist dist] [--width 1280] [--views N] [--out dir]
//
// Reads exported event rows (CSV, or JSON: an array of row objects, or PostHog's { columns, results }) for the
// events assets/analytics.js sends: zone_view, ui_click, zone_dwell, rage_click and scroll_depth. Writes
// <out>/hotzones-<page>.png (the built page, each zone box shaded by its share of clicks and labelled) and
// <out>/hotzones-<page>.json (the numbers). --dist: a built site (default: a fresh launch build). --views: the
// page's view count from the Umami dashboard (default: the views of its most-seen zone, the top of the page).
//
// Column mapping. Rows with the same event id (event_id or website_event_id) are one event; others stand alone.
//   event name   event_name (Umami), event (PostHog) or name
//   properties   Umami event_data rows: data_key plus string_value or number_value, one row per property
//                (pass Umami's website_event and event_data exports together, or a join of the two);
//                PostHog: a properties column holding JSON, or flat properties.<key> columns;
//                otherwise plain page, zone, el, hospital, secs and pct columns.
// Example PostHog SQL: SELECT event, properties FROM events WHERE event IN ('zone_view', 'ui_click', 'zone_dwell',
// 'rage_click', 'scroll_depth') AND timestamp > now() - INTERVAL 30 DAY
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const BUCKETS = ['1-3', '3-10', '10-30', '30+'];
// ponytail: dwell share uses each bucket's middle (30+ counts as 45 s); exact seconds are never sent.
const MIDDLE = { '1-3': 2, '3-10': 6.5, '10-30': 20, '30+': 45 };
const NAME = ['event_name', 'event', 'name'];
const PLAIN = ['page', 'zone', 'el', 'hospital', 'secs', 'pct'];
const round = (n) => Math.round(n * 1000) / 1000;

/** RFC 4180 CSV: quoted fields, doubled quotes, commas and line breaks inside quotes. Returns row objects. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  const end = () => { row.push(field); field = ''; };
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (text[i + 1] === '"') { field += '"'; i += 1; } else quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') end();
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      end();
      rows.push(row);
      row = [];
    } else field += ch;
  }
  if (field || row.length) { end(); rows.push(row); }
  const [head = [], ...body] = rows.filter((r) => r.some((cell) => cell !== ''));
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), r[i] ?? ''])));
}

function propsOf(row) {
  if (row.data_key) return { [row.data_key]: row.string_value || row.number_value };
  const json = row.properties;
  const props = typeof json === 'string' && json.trim().startsWith('{') ? JSON.parse(json) : json && typeof json === 'object' ? { ...json } : {};
  for (const [key, value] of Object.entries(row)) {
    const flat = key.match(/^(?:properties|props)\.(.+)$/);
    if (flat) props[flat[1]] = value;
    else if (PLAIN.includes(key)) props[key] = value;
  }
  return props;
}

/** Export rows (see the column mapping above) to events: { name, props }. Empty values are dropped. */
export function toEvents(rows) {
  const byId = new Map();
  const events = [];
  for (const row of rows) {
    const id = row.event_id || row.website_event_id;
    let event = id && byId.get(id);
    if (!event) {
      event = { name: '', props: {} };
      events.push(event);
      if (id) byId.set(id, event);
    }
    event.name ||=NAME.map((k) => row[k]).find(Boolean) || '';
    for (const [key, value] of Object.entries(propsOf(row))) if (value != null && value !== '') event.props[key] = String(value);
  }
  return events.filter((e) => e.name);
}

/**
 * The hotzone numbers for one page. Pure.
 * @param {{ name: string, props: Record<string, string> }[]} events
 * @param {string} page the path, as the events carry it (location.pathname)
 * @param {{ views?: number }} [options] views: the page's view count, when known
 */
export function hotzones(events, page, { views } = {}) {
  const zones = new Map();
  const zone = (name) => zones.get(name) ?? zones.set(name, { zone: name, views: 0, clicks: 0, rage: 0, dwell: [] }).get(name);
  const depth = {};
  for (const { name, props } of events) {
    if (props.page !== page) continue;
    if (name === 'scroll_depth') depth[props.pct] = (depth[props.pct] || 0) + 1;
    if (!props.zone) continue;
    if (name === 'zone_view') zone(props.zone).views += 1;
    if (name === 'ui_click') zone(props.zone).clicks += 1;
    if (name === 'rage_click') zone(props.zone).rage += 1;
    if (name === 'zone_dwell' && BUCKETS.includes(props.secs)) zone(props.zone).dwell.push(props.secs);
  }
  const list = [...zones.values()];
  const pageViews = views ?? Math.max(0, ...list.map((z) => z.views));
  const clicks = list.reduce((n, z) => n + z.clicks, 0);
  const seconds = (z) => z.dwell.reduce((n, b) => n + MIDDLE[b], 0);
  const dwellTotal = list.reduce((n, z) => n + seconds(z), 0);
  return {
    page,
    views: pageViews,
    clicks,
    scroll: Object.fromEntries(['25', '50', '75', '100'].map((pct) => [pct, pageViews ? round((depth[pct] || 0) / pageViews) : 0])),
    zones: list.map((z) => {
      const sorted = [...z.dwell].sort((a, b) => BUCKETS.indexOf(a) - BUCKETS.indexOf(b));
      return {
        zone: z.zone,
        views: z.views,
        reach: pageViews ? round(z.views / pageViews) : 0,
        clicks: z.clicks,
        clickShare: clicks ? round(z.clicks / clicks) : 0,
        rage: z.rage,
        medianDwell: sorted.length ? sorted[Math.floor((sorted.length - 1) / 2)] : null,
        dwellShare: dwellTotal ? round(seconds(z) / dwellTotal) : 0,
      };
    }).sort((a, b) => b.clickShare - a.clickShare || b.dwellShare - a.dwellShare),
  };
}

/** Reads one export file into rows. */
export function readRows(file) {
  const text = readFileSync(file, 'utf8');
  if (!/\.json$/i.test(file)) return parseCsv(text);
  const data = JSON.parse(text);
  return Array.isArray(data) ? data : data.results.map((r) => Object.fromEntries(data.columns.map((c, i) => [c, r[i]])));
}

/** Screenshots `page` from a built site with each [data-zone] box shaded and labelled. Returns the zones drawn. */
async function draw(summary, { dist, width, png }) {
  const { launchChrome } = await import('./verify/_tools.mjs');
  const { startDevServer } = await import('./dev-server.mjs');
  const server = await startDevServer({ dist, seconds: 120 });
  const browser = await launchChrome();
  try {
    const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
    const tab = await context.newPage();
    await tab.goto(new URL(summary.page, server.url).href, { waitUntil: 'networkidle' });
    const drawn = await tab.evaluate((s) => {
      const max = (key) => Math.max(...s.zones.map((z) => z[key]), 0.001);
      const found = [];
      for (const el of document.querySelectorAll('[data-zone]')) {
        const z = s.zones.find((x) => x.zone === el.dataset.zone) ?? { zone: el.dataset.zone, reach: 0, clicks: 0, clickShare: 0, dwellShare: 0, medianDwell: null, rage: 0 };
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        found.push(z.zone);
        const box = document.createElement('div');
        Object.assign(box.style, {
          position: 'absolute', left: `${r.left + scrollX}px`, top: `${r.top + scrollY}px`, width: `${r.width}px`, height: `${r.height}px`,
          boxSizing: 'border-box', zIndex: 2147483647, pointerEvents: 'none',
          background: `rgba(230, 57, 70, ${(0.06 + 0.5 * (z.clickShare / max('clickShare'))).toFixed(3)})`,
          border: `${Math.round(2 + 10 * (z.dwellShare / max('dwellShare')))}px solid rgba(31, 79, 143, 0.85)`,
        });
        const label = document.createElement('div');
        label.textContent = `${z.zone} · reach ${Math.round(z.reach * 100)}% · ${z.clicks} clicks (${Math.round(z.clickShare * 100)}%) · ${z.medianDwell ? `median dwell ${z.medianDwell} s, ${Math.round(z.dwellShare * 100)}% of time` : 'no dwell'}${z.rage ? ` · ${z.rage} rage` : ''}`;
        Object.assign(label.style, { position: 'absolute', left: '4px', top: '4px', padding: '3px 6px', background: '#14213D', color: '#fff', font: '600 13px/1.3 system-ui, sans-serif', borderRadius: '4px' });
        box.append(label);
        document.body.append(box);
      }
      return found;
    }, summary);
    await tab.screenshot({ path: png, fullPage: true });
    return drawn;
  } finally {
    await browser.close();
    await server.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const all = (name) => args.flatMap((a, i) => (args[i - 1] === name ? [a] : []));
  const one = (name, fallback) => all(name)[0] ?? fallback;
  const files = all('--events');
  const page = one('--page', '/');
  if (!files.length) { console.error('Usage: node scripts/hotzones.mjs --events <file> [--events <file> ...] --page / [--dist dist] [--width 1280] [--views N] [--out dir]'); process.exit(1); }
  const summary = hotzones(toEvents(files.flatMap(readRows)), page, { views: one('--views') ? Number(one('--views')) : undefined });
  const out = one('--out', '.');
  const base = `${out}/hotzones-${page.replace(/^\/|\/$/g, '').replace(/[^a-z0-9]+/gi, '-') || 'home'}`;
  mkdirSync(out, { recursive: true });
  let dist = one('--dist');
  let built = null;
  if (!dist) {
    const { buildSite } = await import('../tests/helpers/builds.mjs');
    built = buildSite({ mode: 'launch' });
    if (built.code !== 0) { console.error(built.stderr); process.exit(1); }
    dist = built.out;
  }
  try {
    const drawn = await draw(summary, { dist, width: Number(one('--width', 1280)), png: `${base}.png` });
    const missing = summary.zones.map((z) => z.zone).filter((z) => !drawn.includes(z));
    writeFileSync(`${base}.json`, JSON.stringify({ ...summary, notOnPage: missing }, null, 1) + '\n');
    console.log(`${summary.page}: ${summary.views} views, ${summary.clicks} clicks, ${summary.zones.length} zones (${drawn.length} boxes drawn${missing.length ? `; not on the page: ${missing.join(', ')}` : ''})`);
    console.log(`wrote ${base}.png and ${base}.json`);
  } finally {
    if (built) rmSync(built.out, { recursive: true, force: true });
  }
}
