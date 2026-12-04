import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { QUESTIONS_INDEX_PATH } from '../scripts/questions.mjs';
import { buildSite, builtFiles } from './helpers/builds.mjs';

const root = new URL('../', import.meta.url).pathname;
const json = (p) => JSON.parse(readFileSync(root + p, 'utf8'));
const contract = json('shared/contract.json');
const data = json('data/hospitals.json');

// The whole policy, written out. A change to it must be a change to this line too (architecture 14).
const PINNED_CSP = "default-src 'self'; script-src 'self' https://cloud.umami.is; connect-src 'self' https://gateway.umami.is https://cloud.umami.is; img-src 'self' data:; style-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

// What the site shipped before the pass work, plus the files this work adds.
const ALLOWED = (file) => ['index.html', '404.html', 'what-is-a-clinical-extern-ontario.html', 'guides.html', 'favicon.svg', 'robots.txt', 'sitemap.xml', 'llms.txt', '_headers', '_redirects',
  'data/hospitals.json', '_routes.json', 'feed/v1/postings.json', QUESTIONS_INDEX_PATH, 'assets/brand/logo.png', 'hospitals.html',
  'favicon-32.png', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'site.webmanifest', 'og.png', 'assets/brand/logo-84.png',
  'email.html', 'email/sent.html', 'email/confirmed.html', 'email/unsubscribe.html', 'questions.html', 'practice.html', 'pass.html', 'pass/active.html', 'sign-in.html', 'guide.html', 'privacy.html', 'terms.html', 'app.html'].includes(file)
  || /^(assets\/[a-z]+\.(js|css)|assets\/app\/[a-z-]+\.webp|cal\/[a-z0-9-]+\.ics|(guides|p|questions)\/[a-z0-9-]+\.html)$/.test(file);

const built = [];
const build = (options) => { const b = buildSite(options); built.push(b.out); return b; };
after(() => { for (const out of built) rmSync(out, { recursive: true, force: true }); });
/** The data with some text put in a place the build prints: the first listing's program name. */
const withText = (text) => ({ ...data, entries: data.entries.map((e, i) => (i === 0 ? { ...e, program_name: `${e.program_name} ${text}` } : e)) });

test('_headers: the Content-Security-Policy is the pinned string, in a main build and in a preview', () => {
  for (const mode of ['main', 'preview']) {
    const { out, code, stderr } = build({ mode });
    assert.equal(code, 0, stderr);
    const headers = readFileSync(join(out, '_headers'), 'utf8');
    const policies = [...headers.matchAll(/^ {2}Content-Security-Policy: (.*)$/gm)].map((m) => m[1]);
    assert.deepEqual(policies, [PINNED_CSP], mode);
    assert.match(headers, /^\/\*\n {2}Content-Security-Policy: /, 'the policy covers every path');
    // the feed gets the same short cache as the data file
    assert.match(headers, /^\/feed\/\*\n {2}Cache-Control: public, max-age=300, must-revalidate$/m);
    assert.match(headers, /^\/data\/\*\n {2}Cache-Control: public, max-age=300, must-revalidate$/m);
    assert.match(headers, /^ {2}X-Content-Type-Options: nosniff$/m);

    // only /api/* runs a function
    assert.deepEqual(JSON.parse(readFileSync(join(out, '_routes.json'), 'utf8')), { version: 1, include: ['/api/*'], exclude: [] });

    // every file is one the allow-list knows, and the new ones are there
    const files = builtFiles(out);
    assert.deepEqual(files.filter((f) => !ALLOWED(f)), [], mode);
    for (const f of ['_routes.json', 'feed/v1/postings.json']) assert.ok(files.includes(f), `${mode}: ${f}`);
    assert.equal(files.includes(QUESTIONS_INDEX_PATH), mode === 'preview');
    // no inline script or style, which the policy would block
    for (const f of files.filter((x) => x.endsWith('.html'))) {
      const html = readFileSync(join(out, f), 'utf8');
      assert.doesNotMatch(html.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g, ''), /<script(?![^>]*\bsrc=)[^>]*>|<style\b|\sstyle="|\son[a-z]+="/i, `${mode}: ${f}`);
    }
  }
});

test('leak scan: the contact address and the input hint pass, and they are the only addresses that do', () => {
  assert.match(contract.brand.contactEmail, /^[^@\s]+@[a-z0-9-]+\.(com|ca|org)$/i);
  assert.match(contract.email.placeholder, /^[^@\s]+@[a-z0-9-]+\.(com|ca|org)$/i);
  const shown = `Contact ${contract.brand.contactEmail} or try ${contract.email.placeholder}. mailto:${contract.brand.contactEmail}`;
  const { out, code, stderr } = build({ mode: 'main', data: withText(shown) });
  assert.equal(code, 0, stderr);
  // the addresses really are in the built files, so the scan passed them on purpose
  assert.ok(readFileSync(join(out, 'index.html'), 'utf8').includes(contract.brand.contactEmail));
  assert.ok(readFileSync(join(out, 'feed/v1/postings.json'), 'utf8').includes(contract.email.placeholder));
});

test('leak scan: a private research/ folder path fails the build; a public link with "-research/" in it passes', () => {
  for (const path of ['see research/notes.md', 'from /Volumes/x/research/plan.md', 'file "research/q.json"']) {
    const { code, stderr } = build({ mode: 'main', data: withText(path) });
    assert.equal(code, 1, path);
    assert.match(stderr, /matches private pattern .*research/, path);
  }
  const ok = build({ mode: 'main', data: withText('https://www.tehn.ca/education-research/learners-mgh') });
  assert.equal(ok.code, 0, ok.stderr);
  assert.ok(readFileSync(join(ok.out, 'index.html'), 'utf8').includes('education-research/learners-mgh'));
});

test('leak scan: any other address still fails the build', () => {
  const others = [
    'someone.else@example.org',                                  // a different address
    `${contract.brand.contactEmail.toLowerCase()}`,              // not the exact string
    `x${contract.brand.contactEmail.split('@')[0]}@hotmail.com`, // the same name at another host
    `${contract.brand.contactEmail} and a.student@school.ca`,    // an allowed one does not excuse another one
  ];
  for (const address of others) {
    const { code, stderr } = build({ mode: 'preview', data: withText(address) });
    assert.equal(code, 1, address);
    assert.match(stderr, /BUILD FAILED: \S+ matches private pattern \/@\[a-z0-9-\]\+/, address);
  }
});

test('_headers: the heatmap flag adds only the PostHog hosts, never on a preview, and a bad key fails the build', () => {
  const HEAT = { EI_HEATMAP: '1', POSTHOG_KEY: 'phc_csp_test' };
  const heat = build({ mode: 'main', extraEnv: { ...HEAT, POSTHOG_HOST: 'https://eu.i.posthog.com' } });
  assert.equal(heat.code, 0, heat.stderr);
  const policyOf = (out) => readFileSync(join(out, '_headers'), 'utf8').match(/^ {2}Content-Security-Policy: (.*)$/m)[1];
  assert.equal(policyOf(heat.out), PINNED_CSP
    .replace("script-src 'self' https://cloud.umami.is", '$& https://eu-assets.i.posthog.com')
    .replace("connect-src 'self' https://gateway.umami.is https://cloud.umami.is", '$& https://eu.i.posthog.com https://eu-assets.i.posthog.com')
    .replace("frame-ancestors 'none'", 'frame-ancestors https://eu.posthog.com'));
  // R20: PostHog may frame only the pages that load the heatmap. Cloudflare applies the rules in order: a rule that
  // matches sets its headers, a "! Name" line drops one set by an earlier rule, and a header set twice is joined.
  const cspFor = (path) => {
    let csp = null;
    for (const [, pattern, body] of readFileSync(join(heat.out, '_headers'), 'utf8').matchAll(/^(\/\S*)\n((?: {2}.*\n?)*)/gm)) {
      if (!new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`).test(path)) continue;
      for (const line of body.split('\n')) {
        if (line.trim() === '! Content-Security-Policy') csp = null;
        const set = line.match(/^ {2}Content-Security-Policy: (.*)$/);
        if (set) csp = csp ? `${csp}, ${set[1]}` : set[1];
      }
    }
    return csp;
  };
  for (const path of ['/', '/p/sunnybrook', '/privacy', '/questions']) assert.match(cspFor(path), /frame-ancestors https:\/\/eu\.posthog\.com$/, path);
  for (const path of ['/sign-in', '/pass', '/pass/active', '/email', '/email/confirmed', '/email/unsubscribe']) assert.equal(cspFor(path), PINNED_CSP, path);
  const js = readFileSync(join(heat.out, 'assets/heatmap.js'), 'utf8');
  for (const value of ['"phc_csp_test"', '"https://eu.i.posthog.com"', '"ontarioexterns.ca,www.ontarioexterns.ca"']) assert.ok(js.includes(value), `heatmap.js gets ${value}`);
  const preview = build({ mode: 'preview', extraEnv: HEAT });
  assert.equal(preview.code, 0, preview.stderr);
  assert.equal(policyOf(preview.out), PINNED_CSP, 'a preview never loads the heatmap');
  assert.equal(builtFiles(preview.out).includes('assets/heatmap.js'), false);
  const bad = build({ mode: 'main', extraEnv: { ...HEAT, POSTHOG_KEY: "phc_x';alert(1)//" } });
  assert.equal(bad.code, 1);
  assert.match(bad.stderr, /POSTHOG_KEY must be/);
});
