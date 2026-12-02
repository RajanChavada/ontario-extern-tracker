// Sign-in with an emailed 6-digit code, sessions, and the limits around them. All through the real router.
import assert from 'node:assert/strict';
import { captureLogs, createHarness, serverTest, SITE_URL } from './helpers/harness.mjs';

const EMAIL = 'student@example.test';
const requestCode = (h, email = EMAIL, ip = h.nextIp()) => h.call('POST', '/api/auth/request-code', { body: { email }, ip });
const verify = (h, code, { email = EMAIL, client = 'web', ip = h.nextIp() } = {}) =>
  h.call('POST', '/api/auth/verify-code', { body: { email, code, client }, ip });
const wrongCodeFor = (code) => (code === '000000' ? '000001' : '000000');

serverTest('a mailed code signs in on the web with a cookie that scripts cannot read', async () => {
  const h = await createHarness();
  assert.deepEqual((await requestCode(h)).body, { ok: true });
  const code = h.lastCode(EMAIL);
  assert.match(code, /^\d{6}$/);
  assert.ok(h.mailer.messages[0].text.includes(code), 'the mailed text holds the code');

  const done = await verify(h, code);
  assert.equal(done.status, 200);
  assert.deepEqual(done.body, { email: EMAIL, hasPass: false }, 'no token in a web reply');
  const flags = done.setCookie.split('; ');
  assert.match(flags[0], /^ei_session=[A-Za-z0-9_-]{43}$/);
  assert.deepEqual(flags.slice(1), ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/', 'Max-Age=31536000']);
  assert.deepEqual((await h.call('GET', '/api/entitlement', { cookie: done.cookie })).body, { signedIn: true, email: EMAIL, hasPass: false, refunded: false });
});

serverTest('the app gets the token once in the body, no cookie, and uses it as a bearer token', async () => {
  const h = await createHarness();
  await requestCode(h);
  const done = await verify(h, h.lastCode(EMAIL), { client: 'ios' });
  assert.equal(done.status, 200);
  assert.equal(done.setCookie, null);
  assert.match(done.body.token, /^[A-Za-z0-9_-]{43}$/);
  assert.equal((await h.call('GET', '/api/entitlement', { bearer: done.body.token })).body.signedIn, true);
  assert.equal((await verify(h, '123456', { client: 'android' })).status, 400, 'an unknown client is refused');
});

serverTest('an expired code fails', async () => {
  const h = await createHarness();
  await requestCode(h);
  const code = h.lastCode(EMAIL);
  h.clock.advance(600);
  const late = await verify(h, code);
  assert.equal(late.status, 400);
  assert.deepEqual(late.body, { error: 'invalid_code' });
  assert.equal(await h.count('sessions'), 0);

  const h2 = await createHarness();
  await requestCode(h2);
  h2.clock.advance(599);
  assert.equal((await verify(h2, h2.lastCode(EMAIL))).status, 200, 'one second before the end it still works');
});

serverTest('a used code fails the second time', async () => {
  const h = await createHarness();
  await requestCode(h);
  const code = h.lastCode(EMAIL);
  assert.equal((await verify(h, code)).status, 200);
  const again = await verify(h, code);
  assert.equal(again.status, 400);
  assert.deepEqual(again.body, { error: 'invalid_code' });
  assert.equal(await h.count('sessions'), 1);
  assert.equal(await h.count('login_codes'), 0);
});

serverTest('two verifies of one code at the same moment make one session', async () => {
  const h = await createHarness();
  await requestCode(h);
  const code = h.lastCode(EMAIL);
  const replies = await Promise.all([verify(h, code), verify(h, code), verify(h, code)]);
  assert.deepEqual(replies.map((r) => r.status).sort(), [200, 400, 400]);
  assert.equal(await h.count('sessions'), 1);
});

serverTest('five wrong attempts lock the code, and the right code then fails', async () => {
  const h = await createHarness();
  await requestCode(h);
  const code = h.lastCode(EMAIL);
  for (let i = 0; i < 5; i++) {
    const wrong = await verify(h, wrongCodeFor(code));
    assert.equal(wrong.status, 400);
    assert.deepEqual(wrong.body, { error: 'invalid_code' });
  }
  const locked = await verify(h, code);
  assert.equal(locked.status, 400);
  assert.deepEqual(locked.body, { error: 'invalid_code' }, 'locked reads the same as wrong');
  assert.equal(await h.count('sessions'), 0);

  // Four wrong tries leave one, and the right code still works on it.
  const h2 = await createHarness();
  await requestCode(h2);
  const code2 = h2.lastCode(EMAIL);
  for (let i = 0; i < 4; i++) await verify(h2, wrongCodeFor(code2));
  assert.equal((await verify(h2, code2)).status, 200);
});

serverTest('a new code replaces the old one and resets the tries', async () => {
  const h = await createHarness();
  await requestCode(h);
  const first = h.lastCode(EMAIL);
  for (let i = 0; i < 5; i++) await verify(h, wrongCodeFor(first));
  await requestCode(h);
  const second = h.lastCode(EMAIL);
  if (first !== second) assert.equal((await verify(h, first)).status, 400, 'the old code is dead');
  assert.equal((await verify(h, second)).status, 200);
});

serverTest('rate limits answer 429 with Retry-After: per email, per IP, and on verify', async () => {
  const h = await createHarness();
  for (let i = 0; i < 3; i++) assert.equal((await requestCode(h)).status, 200);
  const fourth = await requestCode(h);
  assert.equal(fourth.status, 429);
  assert.deepEqual(fourth.body, { error: 'rate_limited' });
  assert.match(fourth.headers.get('retry-after'), /^\d+$/);
  assert.ok(Number(fourth.headers.get('retry-after')) > 0 && Number(fourth.headers.get('retry-after')) <= 900);
  assert.equal(h.mailer.messages.length, 3, 'the refused request mailed nothing');
  h.clock.advance(900);
  assert.equal((await requestCode(h)).status, 200, 'the next window opens again');

  // Ten per IP per 15 minutes, whatever the email.
  const byIp = await createHarness();
  for (let i = 0; i < 10; i++) assert.equal((await requestCode(byIp, `p${i}@example.test`, '198.51.100.7')).status, 200);
  assert.equal((await requestCode(byIp, 'p10@example.test', '198.51.100.7')).status, 429);
  assert.equal((await requestCode(byIp, 'p10@example.test', '198.51.100.8')).status, 200, 'another IP is not affected');

  // Ten per email per day: three per window, over four windows.
  const byDay = await createHarness();
  let sent = 0;
  for (let window = 0; window < 4; window++) {
    for (let i = 0; i < 3 && sent < 10; i++, sent++) assert.equal((await requestCode(byDay)).status, 200);
    if (window < 3) byDay.clock.advance(900);
  }
  byDay.clock.advance(900);
  assert.equal((await requestCode(byDay)).status, 429, 'the eleventh code of the day');

  // Thirty verifies per IP per 15 minutes.
  const guesses = await createHarness();
  for (let i = 0; i < 30; i++) assert.equal((await verify(guesses, '000000', { email: `g${i}@example.test`, ip: '198.51.100.9' })).status, 400);
  assert.equal((await verify(guesses, '000000', { email: 'g30@example.test', ip: '198.51.100.9' })).status, 429);
});

serverTest('the reply is the same for an email with an account and one without', async () => {
  const h = await createHarness();
  await h.signIn('known@example.test');
  const before = h.mailer.messages.length;
  const known = await requestCode(h, 'known@example.test');
  const unknown = await requestCode(h, 'never-seen@example.test');
  assert.equal(known.status, unknown.status);
  assert.equal(known.text, unknown.text);
  assert.deepEqual([...known.headers], [...unknown.headers]);
  assert.equal(h.mailer.messages.length, before + 2, 'both were mailed a code: the same work');
  assert.equal(await h.count('accounts'), 1, 'asking for a code makes no account');
  assert.equal(await h.count('login_codes'), 2);

  // A wrong code reads the same whether the email has an account, a pending code or nothing at all.
  const a = await verify(h, wrongCodeFor(h.lastCode('known@example.test')), { email: 'known@example.test' });
  const b = await verify(h, '000000', { email: 'nothing-pending@example.test' });
  assert.equal(a.status, 400);
  assert.equal(a.text, b.text);
  assert.deepEqual([...a.headers], [...b.headers]);
});

serverTest('the account is made on the first good verify, and its id is the same after sign-out and sign-in', async () => {
  const h = await createHarness();
  await requestCode(h);
  assert.equal(await h.count('accounts'), 0);
  const first = await h.signIn(EMAIL);
  const second = await h.signIn(EMAIL);
  assert.equal(first.id, second.id);
  assert.match(first.id, /^[0-9a-f]{32}$/);
  assert.equal(await h.count('accounts'), 1);
  assert.equal(await h.count('sessions'), 2);
});

serverTest('nothing secret is stored as it is: no code, no session token, no email before sign-in', async () => {
  const h = await createHarness();
  await requestCode(h);
  const code = h.lastCode(EMAIL);
  const pending = await h.store.first('SELECT * FROM login_codes');
  assert.ok(!JSON.stringify(pending).includes(code), 'the code is stored only as a keyed hash');
  assert.ok(!JSON.stringify(pending).includes(EMAIL), 'no email is stored before sign-in');
  const done = await verify(h, code, { ip: '198.51.100.20' });
  const everything = JSON.stringify(await Promise.all(['sessions', 'rate_limits', 'login_codes'].map((t) => h.store.all(`SELECT * FROM ${t}`))));
  assert.ok(!everything.includes(done.cookie), 'the session token is stored only as a hash');
  assert.ok(!everything.includes('198.51.100.20'), 'no IP address is stored');
  assert.ok(!everything.includes(EMAIL), 'rate-limit keys hold no email');
});

serverTest('the mailed message contains the code and no log line does', async () => {
  const h = await createHarness();
  let code;
  const lines = await captureLogs(async () => {
    await requestCode(h);
    code = h.lastCode(EMAIL);
    await verify(h, wrongCodeFor(code));
    const done = await verify(h, code);
    await h.call('GET', '/api/entitlement', { cookie: done.cookie });
    // Force the unexpected-error path too, which is the one place the router logs.
    h.ports.mailer.send = async () => { throw new Error(`could not mail ${code} to ${EMAIL}`); };
    assert.equal((await requestCode(h)).status, 500);
    await h.call('POST', '/api/auth/sign-out', { cookie: done.cookie, body: {} });
  });
  const message = h.mailer.messages.find((m) => m.template === 'sign-in-code');
  assert.ok(message.text.includes(code) && message.html.includes(code));
  assert.equal(message.to, EMAIL);
  const logged = lines.join('\n');
  assert.equal(lines.length, 1, 'only the 500 wrote a line');
  assert.ok(!logged.includes(code), 'no code in the log');
  assert.ok(!logged.includes(EMAIL) && !logged.includes('could not mail'), 'no email and no error message in the log');
});

serverTest('sign-out ends that session and clears the cookie', async () => {
  const h = await createHarness();
  const one = await h.signIn(EMAIL);
  const two = await h.signIn(EMAIL);
  const out = await h.call('POST', '/api/auth/sign-out', { cookie: one.cookie, origin: SITE_URL, body: {} });
  assert.equal(out.status, 200);
  assert.match(out.setCookie, /^ei_session=; HttpOnly; Secure; SameSite=Lax; Path=\/; Max-Age=0$/);
  assert.equal((await h.call('GET', '/api/entitlement', { cookie: one.cookie })).body.signedIn, false);
  assert.equal((await h.call('GET', '/api/entitlement', { cookie: two.cookie })).body.signedIn, true, 'the other session is untouched');
  assert.equal((await h.call('POST', '/api/auth/sign-out', { body: {} })).status, 200, 'safe when already signed out');
});

serverTest('a bad or expired session reads as signed out, never as a 401, and protected routes answer 401', async () => {
  const h = await createHarness();
  const user = await h.signIn(EMAIL);
  for (const options of [{}, { cookie: 'made-up-token' }, { bearer: 'made-up-token' }]) {
    const reply = await h.call('GET', '/api/entitlement', options);
    assert.equal(reply.status, 200);
    assert.deepEqual(reply.body, { signedIn: false, hasPass: false, refunded: false });
  }
  h.clock.advance(365 * 86400);
  assert.deepEqual((await h.call('GET', '/api/entitlement', { cookie: user.cookie })).body, { signedIn: false, hasPass: false, refunded: false });
  for (const path of ['/api/checkout', '/api/apple/link', '/api/account/delete']) {
    const reply = await h.call('POST', path, { cookie: user.cookie, body: {} });
    assert.equal(reply.status, 401, path);
    assert.deepEqual(reply.body, { error: 'unauthorized' });
  }
});

serverTest('a cookie request with a foreign Origin is refused', async () => {
  const h = await createHarness();
  const user = await h.signIn(EMAIL);
  const reply = await h.call('POST', '/api/auth/sign-out', { cookie: user.cookie, origin: 'https://evil.example.test', body: {} });
  assert.equal(reply.status, 403);
  assert.equal(reply.setCookie, null);
  assert.equal((await h.call('GET', '/api/entitlement', { cookie: user.cookie })).body.signedIn, true);
  // Signing a visitor in from another website is refused as well.
  await requestCode(h, 'victim@example.test');
  const forged = await h.call('POST', '/api/auth/verify-code', { origin: 'https://evil.example.test', body: { email: 'victim@example.test', code: h.lastCode('victim@example.test'), client: 'web' } });
  assert.equal(forged.status, 403);
  assert.equal(forged.setCookie, null);
});

serverTest('deleting the account removes the email, every session and the pending code', async () => {
  const h = await createHarness();
  const one = await h.signIn(EMAIL);
  const two = await h.signIn(EMAIL, 'ios');
  await requestCode(h);
  const gone = await h.call('POST', '/api/account/delete', { cookie: one.cookie, body: {} });
  assert.equal(gone.status, 200);
  assert.deepEqual(gone.body, { deleted: true });
  assert.match(gone.setCookie, /Max-Age=0$/);
  for (const table of ['accounts', 'sessions', 'login_codes']) assert.equal(await h.count(table), 0, table);
  assert.equal((await h.call('GET', '/api/entitlement', { bearer: two.token })).body.signedIn, false);
});
