// scripts/hotzones.mjs: export rows from Umami or PostHog become the same events, and the numbers for one page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, toEvents, hotzones, readRows } from '../scripts/hotzones.mjs';

const root = new URL('../', import.meta.url).pathname;
const fixture = () => toEvents(readRows(root + 'tests/fixtures/hotzones-posthog.csv'));

test('Umami event_data rows, PostHog JSON properties and PostHog flat columns give the same events', () => {
  const want = [
    { name: 'ui_click', props: { page: '/', zone: 'openings', el: 'a' } },
    { name: 'zone_dwell', props: { page: '/', zone: 'hero', secs: '3-10' } },
  ];
  const umami = [
    ...parseCsv('event_id,event_name,url_path\ne1,ui_click,/\ne2,zone_dwell,/\n'),
    ...parseCsv('website_event_id,data_key,string_value,number_value\ne1,page,/,\ne1,zone,openings,\ne1,el,a,\ne2,page,/,\ne2,zone,hero,\ne2,secs,3-10,\n'),
  ];
  const posthogJson = parseCsv('uuid,event,properties\r\n1,ui_click,"{""page"":""/"",""zone"":""openings"",""el"":""a""}"\r\n2,zone_dwell,"{""page"":""/"",""zone"":""hero"",""secs"":""3-10""}"\r\n');
  const posthogFlat = parseCsv('event,properties.page,properties.zone,properties.el,properties.secs\nui_click,/,openings,a,\nzone_dwell,/,hero,,3-10\n');
  for (const rows of [umami, posthogJson, posthogFlat]) assert.deepEqual(toEvents(rows), want);
  assert.deepEqual(parseCsv('a,b\n"x, ""y""\nz",2\n'), [{ a: 'x, "y"\nz', b: '2' }], 'quotes, commas and line breaks inside a field');
});

test('hotzones: reach, click share, median dwell, rage clicks and scroll depth for one page', () => {
  const s = hotzones(fixture(), '/');
  assert.equal(s.views, 10, 'the most-seen zone stands for the page views');
  assert.equal(s.clicks, 10, 'the 3 clicks on /pass are left out');
  assert.deepEqual(s.scroll, { 25: 1, 50: 0.8, 75: 0.5, 100: 0.2 });
  assert.deepEqual(s.zones.map((z) => z.zone), ['openings', 'hero', 'practice', 'nav', 'pass', 'footer'], 'most clicked first');
  assert.deepEqual(s.zones[0], { zone: 'openings', views: 8, reach: 0.8, clicks: 6, clickShare: 0.6, rage: 1, medianDwell: '10-30', dwellShare: 0.788 });
  assert.deepEqual(s.zones.find((z) => z.zone === 'hero'), { zone: 'hero', views: 10, reach: 1, clicks: 2, clickShare: 0.2, rage: 0, medianDwell: '1-3', dwellShare: 0.178 });
  assert.equal(s.zones.find((z) => z.zone === 'nav').medianDwell, null);
  assert.equal(hotzones(fixture(), '/', { views: 20 }).zones[0].reach, 0.4, 'a view count from the dashboard wins');
  assert.deepEqual(hotzones(fixture(), '/nowhere'), { page: '/nowhere', views: 0, clicks: 0, scroll: { 25: 0, 50: 0, 75: 0, 100: 0 }, zones: [] });
});
