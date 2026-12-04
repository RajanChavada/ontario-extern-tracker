import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { CATEGORY_ORDER } from '../assets/rules.js';
import { FORMATS } from '../scripts/questions.mjs';
import { generatedFiles } from '../scripts/gen-shared.mjs';

const root = new URL('../', import.meta.url).pathname;
const contract = JSON.parse(readFileSync(root + 'shared/contract.json', 'utf8'));
const isRecord = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const text = (v) => typeof v === 'string' && v.trim() !== '';
/** Every string in the contract, with the path to it. */
const strings = (value, path = '') => (typeof value === 'string' ? [[path, value]]
  : value && typeof value === 'object' ? Object.entries(value).flatMap(([k, v]) => strings(v, path ? `${path}.${k}` : k)) : []);

test('the pass: the refund sentence, the price and the product ids are the agreed ones', () => {
  assert.equal(contract.version, 1);
  // The iPhone app's sentence (App Store purchases). The web never shows it: it shows webRefundText.
  assert.equal(contract.pass.refundText, "One-time purchase. All sales are final, except where Apple's refund policy or applicable law requires otherwise.");
  // Web refund policy (owner, 2026-12-04): full refund within 14 days, then the pass turns off. No Apple wording on the web.
  assert.equal(contract.pass.webRefundText, 'Web purchases are processed by Stripe. Email us at {contactEmail} within 14 days of purchase for a full refund. Your pass turns off when the refund goes through.');
  assert.doesNotMatch(contract.pass.webRefundText, /apple|final|guarantee/i);
  assert.match(contract.pass.webRefundText, /14 days of purchase for a full refund/);
  assert.equal(contract.pass.priceCents, 999);
  assert.equal(contract.pass.currency, 'CAD');
  assert.equal(contract.pass.priceDisplay, `CA$${(contract.pass.priceCents / 100).toFixed(2)}`); // CA$9.99, from the cents
  assert.equal(contract.pass.name, 'Extern Insider Pass');
  assert.equal(contract.pass.appleProductId, `${contract.apple.bundleId}.pass`);
  assert.match(contract.pass.stripeTestPriceId, /^price_[A-Za-z0-9]+$/);
  assert.ok(text(contract.pass.stripeMetadataApp));
  assert.equal(contract.pass.benefits.length, 3);
  // a price id is public. A key is not, and none belongs in this file.
  assert.doesNotMatch(JSON.stringify(contract), /sk_(live|test)_|rk_(live|test)_|pk_live_|whsec_|-----BEGIN/);
});

test('the postal address is filled in, with no placeholder text', () => {
  assert.equal(typeof contract.address.pending, 'boolean');
  if (contract.address.pending) assert.equal(contract.address.postal, '[postal address pending: street line needed, postal code L7A 5B1]');
  else assert.doesNotMatch(contract.address.postal, /pending|needed|[[\]]/i, 'a filled-in address has no placeholder text left');
  assert.ok(text(contract.address.postal));
});

test('the legal pages are marked as drafts with a boolean, and the draft banner says so', () => {
  assert.equal(typeof contract.legal.draft, 'boolean');
  assert.match(contract.legal.draftBanner, /^DRAFT/);
});

test('tokens are valid colours and sizes', () => {
  const HEX = /^#[0-9A-F]{6}$/;
  const isRgba = (v) => { const m = /^rgba\((\d{1,3}),(\d{1,3}),(\d{1,3}),(0?\.\d+|0|1)\)$/.exec(v); return !!m && m.slice(1, 4).every((n) => Number(n) <= 255); };
  const colours = Object.entries(contract.tokens).filter(([, v]) => typeof v === 'string');
  assert.ok(colours.length >= 9);
  for (const [name, value] of colours) assert.ok(HEX.test(value) || isRgba(value), `tokens.${name} = ${value}`);
  assert.deepEqual([contract.tokens.navy, contract.tokens.paper, contract.tokens.yellow, contract.tokens.ink, contract.tokens.red], ['#14213D', '#FBFAF7', '#FFD60A', '#1F4F8F', '#E63946']);
  assert.equal(isRgba('rgba(20,33,61,.68)'), true);
  for (const bad of ['rgba(300,0,0,.5)', 'rgba(20,33,61)', 'navy', '#14213', '#14213d']) assert.equal(HEX.test(bad) || isRgba(bad), false, bad);
  for (const group of ['radius', 'border']) for (const [name, value] of Object.entries(contract.tokens[group])) assert.ok(typeof value === 'number' && value > 0, `tokens.${group}.${name}`);
  for (const [name, value] of Object.entries(contract.tokens.shadow)) assert.match(value, /^0 \dpx 0 #[0-9A-F]{6}$/, `tokens.shadow.${name}`);
  assert.ok(contract.tokens.minTapTarget >= 44);
});

test('questions, feed, email and sign-in settings have the shapes the code expects', () => {
  assert.deepEqual([contract.questions.freeMax, contract.questions.minSetSize], [5, 3]);
  assert.equal(contract.questions.label, "Practice questions, not the hospital's actual questions.");
  assert.deepEqual(Object.keys(contract.questions.categories), [...CATEGORY_ORDER]);
  for (const [name, c] of Object.entries(contract.questions.categories)) {
    assert.ok(text(c.type) && text(c.locked) && text(c.chip), name);
    assert.ok(Array.isArray(c.unit) && c.unit.length === 2 && c.unit.every(text), `${name}: unit is [one, many]`);
  }
  assert.deepEqual(Object.keys(contract.questions.formats), [...FORMATS]);
  for (const [name, f] of Object.entries(contract.questions.formats)) assert.ok(text(f.exercise), name);
  assert.deepEqual([contract.feed.freshDays, Number.isInteger(contract.feed.maxApplyHostLength)], [2, true]);
  assert.deepEqual(Object.keys(contract.feed.labels.types), ['vacancy', 'talent_pool', 'unstated']);
  assert.deepEqual(Object.keys(contract.feed.labels.statuses), ['open', 'unconfirmed', 'closed']);
  assert.match(contract.email.consentVersion, /^\d{4}-\d{2}-v\d+$/);
  assert.ok(text(contract.email.consentText) && /unsubscribe/i.test(contract.email.consentText));
  assert.match(contract.email.placeholder, /^[^@\s]+@[^@\s]+\.[a-z]+$/);
  assert.match(contract.brand.contactEmail, /^[^@\s]+@[^@\s]+\.[a-z]+$/);
  assert.equal(contract.brand.siteUrl, `https://${contract.brand.site}`);
  assert.deepEqual([contract.auth.codeLength, contract.auth.codeTtlSeconds, contract.auth.maxAttempts], [6, 600, 5]);
  assert.ok(Number.isInteger(contract.auth.sessionDays) && contract.auth.sessionDays > 0);
  assert.equal(contract.analytics.events.length, 6);
});

test('copy: every {placeholder} is a known one, no string is empty, and the honesty lists are usable patterns', () => {
  const KNOWN = ['count', 'price', 'contactEmail', 'postal', 'hospital', 'unit', 'date', 'n', 'host', 'when', 'days', 'email', 'time', 'free', 'total', 'locked', 'sets', 'title', 'min', 'sources', 'i', 'text', 'm'];
  for (const [path, value] of strings(contract)) {
    assert.ok(value.trim() !== '', `${path} is empty`);
    assert.equal(value.includes(String.fromCharCode(0x2014)), false, `${path}: no long dash`);
    if (path.startsWith('honesty.')) continue; // regular expressions, where { } means something else
    for (const [, name] of value.matchAll(/\{(\w*)\}/g)) assert.ok(KNOWN.includes(name), `${path}: unknown placeholder {${name}}`);
  }
  for (const pattern of contract.honesty.forbidden) assert.doesNotThrow(() => new RegExp(pattern, 'i'), pattern);
  assert.ok(contract.honesty.allowed.length > 0 && contract.honesty.allowed.every(text));
});

// ---------- The keys the code reads ----------
const walk = (dir) => (existsSync(root + dir) ? readdirSync(root + dir).flatMap((name) => (statSync(`${root}${dir}/${name}`).isDirectory() ? walk(`${dir}/${name}`) : [`${dir}/${name}`])) : []);
/** Follows a dotted path into the contract. Stops at the first value that is not an object (the rest is a
 *  method or a property of that value, such as .length). Returns the key that is missing, or null. */
function missingKey(path) {
  let value = contract;
  const seen = [];
  for (const key of path) {
    if (!isRecord(value)) return null;
    seen.push(key);
    if (!Object.hasOwn(value, key)) return seen.join('.');
    value = value[key];
  }
  return null;
}
/** Contract paths a source file reads: contract.a.b, and a.b after `const { a, b: alias } = contract;`. */
function contractPathsIn(source) {
  const dotted = '((?:\\??\\.[A-Za-z_]\\w*)+)';
  const split = (tail) => tail.replace(/\?/g, '').split('.').filter(Boolean);
  const paths = [...source.matchAll(new RegExp(`(?<![\\w.$'"\`/-])contract(?!\\.(?:json|js|mjs)\\b)${dotted}`, 'g'))].map((m) => split(m[1]));
  for (const [, names] of source.matchAll(/(?:const|let)\s*\{([^}]*)\}\s*=\s*contract\s*;/g)) {
    for (const part of names.split(',').map((s) => s.trim()).filter(Boolean)) {
      const [key, alias = key] = part.split(':').map((s) => s.trim());
      paths.push([key]);
      for (const m of source.matchAll(new RegExp(`(?<![\\w.$'"\`/-])${alias}(?!\\.(?:json|js|mjs)\\b)${dotted}`, 'g'))) paths.push([key, ...split(m[1])]);
    }
  }
  return paths;
}

test('every contract key the server and the build read exists', () => {
  const files = [...walk('server'), ...walk('functions'), ...walk('scripts')].filter((f) => /\.(js|mjs)$/.test(f));
  const read = new Set();
  for (const file of files) {
    for (const path of contractPathsIn(readFileSync(root + file, 'utf8'))) {
      read.add(path.join('.'));
      assert.equal(missingKey(path), null, `${file} reads contract.${path.join('.')}, which is not in shared/contract.json`);
    }
  }
  // the search really finds what the code reads today, written both ways
  for (const key of ['feed.freshDays', 'feed.maxApplyHostLength', 'brand.contactEmail', 'email.placeholder', 'address.pending', 'legal.draft', 'questions']) assert.ok(read.has(key), `expected the build to read contract.${key}`);
  for (const key of ['pass.stripeMetadataApp', 'pass.appleProductId', 'apple.bundleId', 'auth.codeTtlSeconds', 'email.consentText', 'address.postal', 'brand.sender']) assert.ok(read.has(key), `expected the server to read contract.${key}`);
  // and it reports a key that is not there
  assert.deepEqual(contractPathsIn('x = contract.pass.priceCents.toFixed(2); y = contract.address?.pending; z = "../contract.js"; import c from "shared/contract.json";'), [['pass', 'priceCents', 'toFixed'], ['address', 'pending']]);
  assert.deepEqual(contractPathsIn('const { brand, email: list } = contract;\nsend(brand.name, list.consentText, other.list.nope);'), [['brand'], ['brand', 'name'], ['email'], ['email', 'consentText']]);
  assert.equal(missingKey(['pass', 'priceCents', 'toFixed']), null);
  assert.equal(missingKey(['pass', 'benefits', 'length']), null);
  assert.equal(missingKey(['pass', 'priceCent']), 'pass.priceCent');
  assert.equal(missingKey(['adress', 'pending']), 'adress');
});

// ---------- Generated files ----------
test('the committed generated files are current (run: node scripts/gen-shared.mjs)', () => {
  const files = generatedFiles();
  for (const path of ['shared/fixtures/free-sample.json', 'shared/fixtures/feed-rules.json', 'shared/generated/contract.js', 'shared/generated/postings.json', 'shared/generated/questions-index.json']) assert.ok(path in files, path);
  for (const [path, expected] of Object.entries(files)) {
    assert.ok(existsSync(root + path), `${path} is missing`);
    assert.ok(readFileSync(root + path, 'utf8') === expected, `${path} is out of date`);
  }
});
