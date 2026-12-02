import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveBuild } from '../scripts/flags.mjs';

const ON = { pass: true, questions: true, signup: true };
const OFF = { pass: false, questions: false, signup: false };
const NODE = ['/usr/local/bin/node', '/repo/scripts/build-dist.mjs'];

// ---------- resolveBuild ----------
test('a plain local build is main with every flag off', () => {
  assert.deepEqual(resolveBuild({}, NODE), { mode: 'main', flags: OFF });
  assert.deepEqual(resolveBuild({}, [...NODE, '--out', '/tmp/x', '--allow-stale']), { mode: 'main', flags: OFF });
  assert.deepEqual(resolveBuild(), { mode: 'main', flags: OFF });
});

test('Cloudflare: any branch other than main is a preview with every flag on, main is main with every flag off', () => {
  assert.deepEqual(resolveBuild({ CF_PAGES: '1', CF_PAGES_BRANCH: 'feat/extern-insider-pass' }, NODE), { mode: 'preview', flags: ON });
  assert.deepEqual(resolveBuild({ CF_PAGES: '1', CF_PAGES_BRANCH: 'main' }, NODE), { mode: 'main', flags: OFF });
  // the rule the build already used: on Cloudflare with no branch name is a preview
  assert.deepEqual(resolveBuild({ CF_PAGES: '1' }, NODE), { mode: 'preview', flags: ON });
  // a branch name alone, off Cloudflare, says nothing
  assert.deepEqual(resolveBuild({ CF_PAGES_BRANCH: 'feat/x' }, NODE), { mode: 'main', flags: OFF });
  assert.deepEqual(resolveBuild({ CF_PAGES: 'true', CF_PAGES_BRANCH: 'feat/x' }, NODE), { mode: 'main', flags: OFF });
});

test('--preview forces a preview, on any branch', () => {
  assert.deepEqual(resolveBuild({}, [...NODE, '--preview']), { mode: 'preview', flags: ON });
  assert.deepEqual(resolveBuild({ CF_PAGES: '1', CF_PAGES_BRANCH: 'main' }, [...NODE, '--preview']), { mode: 'preview', flags: ON });
});

test('launch turns the flags on and leaves the mode at main', () => {
  assert.deepEqual(resolveBuild({ EI_LAUNCH: '1' }, NODE), { mode: 'main', flags: ON });
  assert.deepEqual(resolveBuild({}, [...NODE, '--launch']), { mode: 'main', flags: ON });
  assert.deepEqual(resolveBuild({ CF_PAGES: '1', CF_PAGES_BRANCH: 'main', EI_LAUNCH: '1' }, NODE), { mode: 'main', flags: ON });
  // a preview stays a preview
  assert.deepEqual(resolveBuild({ CF_PAGES: '1', CF_PAGES_BRANCH: 'feat/x', EI_LAUNCH: '1' }, NODE), { mode: 'preview', flags: ON });
  assert.deepEqual(resolveBuild({}, [...NODE, '--preview', '--launch']), { mode: 'preview', flags: ON });
});

test('only EI_LAUNCH=1 launches: any other value leaves the flags off', () => {
  for (const v of ['', '0', 'true', 'yes', 'on', ' 1', '1 ', undefined]) assert.deepEqual(resolveBuild({ EI_LAUNCH: v }, NODE), { mode: 'main', flags: OFF }, JSON.stringify(v));
});

test('each call returns its own objects, with exactly the three flags', () => {
  const a = resolveBuild({}, NODE);
  a.flags.pass = true;
  assert.deepEqual(resolveBuild({}, NODE).flags, OFF);
  assert.deepEqual(Object.keys(resolveBuild({}, ['--preview']).flags), ['pass', 'questions', 'signup']);
});
