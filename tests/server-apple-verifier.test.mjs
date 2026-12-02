// The Apple JWS verifier on its own: the certificate chain, the dates, the markers and the signatures.
// Every certificate and key here is made when the test starts and thrown away when it ends.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAppleVerifier } from '../server/ports/appleVerifier.js';
import { APPLE_ROOT_CA_G3 } from '../server/ports/appleRoot.js';
import { ecdsaSignatureToRaw, parseCertificate } from '../server/ports/der.js';
import { createTestAppleCa } from './helpers/testAppleCa.mjs';

// This file needs no database, but every server test file skips the same way on a Node without node:sqlite.
const hasSqlite = await import('node:sqlite').then(() => true, () => false);
const skip = hasSqlite ? false : 'node:sqlite is not available (needs Node 22.13 or newer), so the server tests are skipped';
const serverTest = (name, fn) => test(name, { skip }, fn);

const NOW = 1_800_000_000;
const DAY = 86400;
const TX = { bundleId: 'com.example.app', productId: 'com.example.app.pass', originalTransactionId: '1000', transactionId: '1000', environment: 'Production' };
const verifierFor = (ca, now = NOW) => createAppleVerifier({ root: ca.root, clock: { now: () => now } });
const flip = (text, at) => text.slice(0, at) + (text[at] === 'A' ? 'B' : 'A') + text.slice(at + 1);

serverTest('the pinned Apple root has the published SHA-256 fingerprint', async () => {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', APPLE_ROOT_CA_G3));
  const fingerprint = [...digest].map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join(':');
  assert.equal(fingerprint, '63:34:3A:BF:B8:9A:6A:03:EB:B5:7E:9B:3F:5F:A7:BE:7C:4F:5C:75:6F:30:17:B3:A8:C4:88:C3:65:3E:91:79');
});

serverTest('the DER reader reads the real Apple root, and the root verifies its own signature', async () => {
  const root = parseCertificate(APPLE_ROOT_CA_G3);
  assert.equal(root.curve, 'P-384');
  assert.equal(root.signatureHash, 'SHA-384');
  assert.equal(new Date(root.notBefore * 1000).toISOString(), '2014-04-30T18:19:06.000Z');
  assert.equal(new Date(root.notAfter * 1000).toISOString(), '2039-04-30T18:19:06.000Z');
  assert.ok(root.extensionOids.has('2.5.29.19'), 'basic constraints extension is found');
  const key = await crypto.subtle.importKey('spki', root.spki, { name: 'ECDSA', namedCurve: root.curve }, false, ['verify']);
  assert.equal(await crypto.subtle.verify({ name: 'ECDSA', hash: root.signatureHash }, key, ecdsaSignatureToRaw(root.signature, root.curve), root.tbs), true);
});

serverTest('the DER reader refuses damaged input', () => {
  assert.throws(() => parseCertificate(new Uint8Array(0)));
  assert.throws(() => parseCertificate(APPLE_ROOT_CA_G3.subarray(0, APPLE_ROOT_CA_G3.length - 1)), /truncated/);
  assert.throws(() => parseCertificate(Uint8Array.of(...APPLE_ROOT_CA_G3, 0)), /bytes after/);
  assert.throws(() => ecdsaSignatureToRaw(Uint8Array.of(0x30, 0x03, 0x02, 0x01, 0x01), 'P-256'));
});

serverTest('a transaction signed by the trusted chain verifies, and only the known fields come back', async () => {
  const ca = await createTestAppleCa({ now: NOW });
  const jws = await ca.signTransaction({ ...TX, revocationDate: 1_700_000_000_000, price: 9990, appAccountToken: 'not-wanted' });
  assert.deepEqual(await verifierFor(ca).verifyTransaction(jws), { ...TX, revocationDate: 1_700_000_000_000, signedDate: NOW * 1000 });
});

serverTest('a notification verifies with its nested transaction, and without one', async () => {
  const ca = await createTestAppleCa({ now: NOW });
  const verifier = verifierFor(ca);
  const withTx = await ca.signNotification({ notificationType: 'REFUND', subtype: 'X', notificationUUID: 'uuid-1', transaction: TX });
  assert.deepEqual(await verifier.verifyNotification(withTx), {
    notificationType: 'REFUND', subtype: 'X', notificationUUID: 'uuid-1', signedDate: NOW * 1000,
    transaction: { ...TX, signedDate: NOW * 1000 },
  });
  const without = await ca.signNotification({ notificationType: 'TEST', notificationUUID: 'uuid-2' });
  assert.equal((await verifier.verifyNotification(without)).transaction, null);
});

serverTest('a notification whose nested transaction was signed by someone else is refused', async () => {
  const ca = await createTestAppleCa({ now: NOW });
  const other = await createTestAppleCa({ now: NOW });
  const forged = await ca.sign({ notificationType: 'REFUND', notificationUUID: 'uuid-3', data: { signedTransactionInfo: await other.signTransaction(TX) } });
  assert.equal(await verifierFor(ca).verifyNotification(forged), null);
  const noId = await ca.sign({ notificationType: 'REFUND', data: {} });
  assert.equal(await verifierFor(ca).verifyNotification(noId), null, 'a notification needs its UUID');
});

serverTest('a chain that ends in a different root is refused, even when it is valid in itself', async () => {
  const ca = await createTestAppleCa({ now: NOW });
  const other = await createTestAppleCa({ now: NOW });
  assert.equal(await verifierFor(ca).verifyTransaction(await other.signTransaction(TX)), null);
  // The same chain with the trusted root swapped in: the root now matches, but it did not sign the intermediate.
  const swapped = await other.sign(TX, { x5c: [other.x5c[0], other.x5c[1], ca.x5c[2]] });
  assert.equal(await verifierFor(ca).verifyTransaction(swapped), null);
  // A leaf from one chain under the intermediate of another.
  const mixed = await other.sign(TX, { x5c: [other.x5c[0], ca.x5c[1], ca.x5c[2]] });
  assert.equal(await verifierFor(ca).verifyTransaction(mixed), null);
});

serverTest('a real-looking chain is refused by the production root', async () => {
  const ca = await createTestAppleCa({ now: NOW });
  const production = createAppleVerifier({ root: APPLE_ROOT_CA_G3, clock: { now: () => NOW } });
  assert.equal(await production.verifyTransaction(await ca.signTransaction(TX)), null);
});

serverTest('a changed payload, a changed signature and a signature from another key are refused', async () => {
  const ca = await createTestAppleCa({ now: NOW });
  const verifier = verifierFor(ca);
  const jws = await ca.signTransaction(TX);
  const [head, body, signature] = jws.split('.');
  const edited = btoa(JSON.stringify({ ...TX, productId: 'com.example.app.other' })).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
  assert.equal(await verifier.verifyTransaction(`${head}.${edited}.${signature}`), null);
  assert.equal(await verifier.verifyTransaction(`${head}.${body}.${flip(signature, 10)}`), null);
  const other = await createTestAppleCa({ now: NOW });
  const otherSignature = (await other.signTransaction(TX)).split('.')[2];
  assert.equal(await verifier.verifyTransaction(`${head}.${body}.${otherSignature}`), null);
  assert.notEqual(await verifier.verifyTransaction(jws), null, 'the untouched JWS still verifies');
});

serverTest('certificates are checked against the clock: not yet valid and expired are refused', async () => {
  const ca = await createTestAppleCa({ now: NOW });
  const jws = await ca.signTransaction(TX);
  assert.notEqual(await verifierFor(ca, NOW).verifyTransaction(jws), null);
  assert.equal(await verifierFor(ca, NOW - 2 * DAY).verifyTransaction(jws), null, 'before notBefore');
  assert.equal(await verifierFor(ca, NOW + 366 * DAY).verifyTransaction(jws), null, 'after notAfter');
});

serverTest('the Apple marker extensions are required on the leaf and on the intermediate', async () => {
  const noLeafMarker = await createTestAppleCa({ now: NOW, leafMarker: false });
  assert.equal(await verifierFor(noLeafMarker).verifyTransaction(await noLeafMarker.signTransaction(TX)), null);
  const noIntermediateMarker = await createTestAppleCa({ now: NOW, intermediateMarker: false });
  assert.equal(await verifierFor(noIntermediateMarker).verifyTransaction(await noIntermediateMarker.signTransaction(TX)), null);
});

serverTest('a wrong algorithm, a short chain and malformed input return null and never throw', async () => {
  const ca = await createTestAppleCa({ now: NOW });
  const verifier = verifierFor(ca);
  assert.equal(await verifier.verifyTransaction(await ca.sign(TX, { alg: 'none' })), null);
  assert.equal(await verifier.verifyTransaction(await ca.sign(TX, { alg: 'HS256' })), null);
  assert.equal(await verifier.verifyTransaction(await ca.sign(TX, { x5c: ca.x5c.slice(0, 2) })), null);
  assert.equal(await verifier.verifyTransaction(await ca.sign(TX, { x5c: [ca.x5c[2], ca.x5c[2], ca.x5c[2]] })), null, 'the root cannot stand in as the leaf');
  assert.equal(await verifier.verifyTransaction(await ca.sign(TX, { x5c: undefined })), null);
  assert.equal(await verifier.verifyTransaction(await ca.sign({ ...TX, revocationDate: 'yesterday' })), null, 'a field of the wrong type');
  assert.equal(await verifier.verifyTransaction(await ca.sign([1, 2, 3])), null, 'a payload that is not an object');
  for (const junk of ['', 'a.b', 'a.b.c', 'a.b.c.d', '!!!.???.***', null, undefined, 42, {}]) {
    assert.equal(await verifier.verifyTransaction(junk), null);
    assert.equal(await verifier.verifyNotification(junk), null);
  }
});
