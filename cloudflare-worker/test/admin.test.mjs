// Tests for the notification worker's admin sign-in and sending (node cloudflare-worker/test/admin.test.mjs).
// fetch is replaced by a recorder: nothing reaches OneSignal, Nominatim or the Census.
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { issueSession, verifySession, MAX_FAILURES, MAX_BODY } from '../src/admin.js';

const sent = [];
globalThis.fetch = async (url, init) => {
  sent.push({ url: String(url), body: init?.body ? JSON.parse(init.body) : null });
  if (String(url).startsWith('https://onesignal.com/')) return new Response(JSON.stringify({ id: 'test', recipients: 3 }), { status: 200 });
  if (String(url).startsWith('https://nominatim.openstreetmap.org/')) return new Response(JSON.stringify({ address: {} }), { status: 200 });
  throw new Error(`unexpected request ${url}`);
};
const logs = [];
console.log = (line) => logs.push(line);

const kvStore = new Map();
const kv = { get: async (k) => kvStore.get(k) ?? null, put: async (k, v) => void kvStore.set(k, v), delete: async (k) => void kvStore.delete(k) };
const env = { ADMIN_PASSWORD: 'correct horse', ADMIN_SESSION_SECRET: 'x'.repeat(48), ONESIGNAL_APP_ID: 'app', ONESIGNAL_REST_API_KEY: 'key', SENT_ALERTS: kv };
const SITE = 'https://theweatherspectrum.com';
const call = (path, { method = 'POST', body, token, origin = SITE, ip = '203.0.113.9', e = env } = {}) =>
  worker.fetch(
    new Request(`https://w.example${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Origin: origin, 'CF-Connecting-IP': ip, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    e
  );

let passed = 0;
const failures = [];
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('the server decides: a wrong password gets no session', async () => {
  const r = await call('/admin/session', { body: { password: 'wrong' } });
  assert.equal(r.status, 401);
  assert.equal((await r.json()).token, undefined);
});

test('the right password gets a signed session that the server accepts', async () => {
  const r = await call('/admin/session', { body: { password: 'correct horse' }, ip: '198.51.100.1' });
  assert.equal(r.status, 200);
  const { token, expires } = await r.json();
  assert.match(token, /^v1\./);
  assert.ok(expires > Date.now());
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), SITE);
  assert.equal(r.headers.get('Cache-Control'), 'no-store');
  assert.equal((await call('/admin/session', { method: 'GET', token })).status, 200);
});

test('sessions: tampered, expired, or signed with another secret are refused', async () => {
  const { token } = await issueSession(env);
  const [v, body, sig] = token.split('.');
  const forged = Buffer.from(JSON.stringify({ sub: 'admin', iat: 0, exp: 4e9, jti: 'x' })).toString('base64url');
  assert.equal(await verifySession(`${v}.${forged}.${sig}`, env), null);
  assert.equal(await verifySession(token, { ...env, ADMIN_SESSION_SECRET: 'y'.repeat(48) }), null, 'rotating the secret signs everyone out');
  const old = await issueSession(env, Date.now() - 5 * 3600e3);
  assert.equal(await verifySession(old.token, env), null);
  assert.equal(await verifySession('v1.e30.', env), null);
  assert.equal((await call('/admin/session', { method: 'GET', token: `${v}.${body}.AAAA` })).status, 401);
});

test('sending needs a valid session; anything else is refused before the notification service', async () => {
  sent.length = 0;
  for (const token of [undefined, 'nonsense', 'v1.a.b']) assert.equal((await call('/send-notification', { token, body: { title: 'T', message: 'M' } })).status, 401);
  assert.equal(sent.length, 0);
  const { token } = await issueSession(env);
  const r = await call('/send-notification', { token, body: { title: 'Test title', message: 'Test message', url: 'https://theweatherspectrum.com/radar', segments: ['Everyone'] } });
  assert.equal(r.status, 200);
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].body.included_segments, ['Subscribed Users'], 'the caller cannot pick who receives it');
  assert.ok(logs.some((l) => /"event":"notify_sent"/.test(l)));
  assert.ok(!logs.some((l) => l.includes(token) || l.includes('correct horse')), 'no tokens or passwords in the logs');
});

test('notifications are checked: length, unfilled blanks, link', async () => {
  const { token } = await issueSession(env);
  sent.length = 0;
  for (const body of [{ title: '', message: 'm' }, { title: 'x'.repeat(101), message: 'm' }, { title: 't', message: '[Area]: warning' }, { title: 't', message: 'm', url: 'javascript:alert(1)' }, { title: 't', message: 'm', url: 'http://example.com' }]) {
    assert.equal((await call('/send-notification', { token, body })).status, 400, JSON.stringify(body));
  }
  assert.equal(sent.length, 0);
});

test('the bare password still works until ALLOW_LEGACY_ADMIN_PASSWORD is false', async () => {
  sent.length = 0;
  assert.equal((await call('/send-notification', { token: 'correct horse', body: { title: 't', message: 'm' } })).status, 200);
  assert.equal((await call('/send-notification', { token: 'correct horse', body: { title: 't', message: 'm' }, e: { ...env, ALLOW_LEGACY_ADMIN_PASSWORD: 'false' } })).status, 401);
  assert.equal(sent.length, 1);
});

test('failed sign-ins are limited per address', async () => {
  const ip = '192.0.2.77';
  for (let i = 0; i < MAX_FAILURES; i++) assert.equal((await call('/admin/session', { body: { password: 'guess' }, ip })).status, 401);
  const r = await call('/admin/session', { body: { password: 'correct horse' }, ip });
  assert.equal(r.status, 429, 'even the right password waits once the limit is reached');
  assert.equal((await call('/admin/session', { body: { password: 'correct horse' }, ip: '192.0.2.78' })).status, 200, 'other addresses are not affected');
  assert.ok(![...kvStore.keys()].some((k) => k.includes('192.0.2')), 'addresses are not stored');
});

// ---- production hardening, December 6, 2026
test('the bare password is limited like sign-in: guesses are counted, and the limit holds for the right one too', async () => {
  sent.length = 0;
  const ip = '192.0.2.200';
  for (let i = 0; i < MAX_FAILURES; i++) assert.equal((await call('/send-notification', { token: `guess${i}`, ip, body: { title: 'a', message: 'b' } })).status, 401);
  const r = await call('/send-notification', { token: 'correct horse', ip, body: { title: 'a', message: 'b' } });
  assert.equal(r.status, 429);
  assert.equal(sent.length, 0, 'nothing sent');
  assert.ok(logs.some((l) => l.includes('legacy_password_failed')) && logs.some((l) => l.includes('legacy_rate_limited')));
  // and the sign-in limit counts them too (one budget per address)
  assert.equal((await call('/admin/session', { body: { password: 'correct horse' }, ip })).status, 429);
});

test('the same notification twice is refused unless sent again on purpose; a different one goes', async () => {
  sent.length = 0;
  const { token } = await issueSession(env);
  const body = { title: 'Tornado watch', message: 'Until 9 PM.', url: 'https://theweatherspectrum.com/radar' };
  assert.equal((await call('/send-notification', { token, body })).status, 200);
  const again = await call('/send-notification', { token, body });
  assert.equal(again.status, 409);
  const j = await again.json();
  assert.equal(j.duplicate, true);
  assert.match(j.error, /already sent at \d\d:\d\d UTC/);
  assert.equal((await call('/send-notification', { token, body: { ...body, resend: true } })).status, 200);
  assert.equal((await call('/send-notification', { token, body: { ...body, message: 'Until 10 PM.' } })).status, 200);
  assert.equal(sent.length, 3);
});

test('a notification the service refused can be sent again at once (it did not go out)', async () => {
  const real = globalThis.fetch;
  globalThis.fetch = async () => new Response('{}', { status: 500 });
  const { token } = await issueSession(env);
  const body = { title: 'Refused once', message: 'm' };
  assert.equal((await call('/send-notification', { token, body })).status, 502);
  globalThis.fetch = real;
  assert.equal((await call('/send-notification', { token, body })).status, 200);
});

test('signing out ends that session at once; others keep working', async () => {
  const a = (await issueSession(env)).token;
  const b = (await issueSession(env)).token;
  assert.equal((await call('/admin/session', { method: 'DELETE', token: a })).status, 204);
  assert.equal((await call('/admin/session', { method: 'GET', token: a })).status, 401);
  assert.equal((await call('/send-notification', { token: a, body: { title: 'x1', message: 'y' } })).status, 401);
  assert.equal((await call('/admin/session', { method: 'GET', token: b })).status, 200);
});

test('ADMIN_SESSIONS_NOT_BEFORE ends every session issued before it', async () => {
  const { token } = await issueSession(env, Date.now() - 60e3);
  const e = { ...env, ADMIN_SESSIONS_NOT_BEFORE: String(Math.floor(Date.now() / 1000)) };
  assert.equal(await verifySession(token, e), null);
  assert.ok(await verifySession((await issueSession(e)).token, e));
});

test('bodies over 16 KB are refused before they are read', async () => {
  const r = await worker.fetch(new Request('https://w.example/admin/session', { method: 'POST', headers: { 'Content-Length': String(MAX_BODY + 1), Origin: SITE }, body: 'x'.repeat(MAX_BODY + 1) }), env);
  assert.equal(r.status, 413);
});

test('census lookup is limited per address (it calls a service that allows one request a second)', async () => {
  const ip = '198.51.100.250';
  let last;
  for (let i = 0; i < 21; i++) last = await call('/census-lookup', { ip, body: { lat: 35, lon: -97 } });
  assert.equal(last.status, 429);
  assert.equal((await call('/census-lookup', { ip: '198.51.100.251', body: { lat: 35, lon: -97 } })).status, 200);
});

test('missing secrets fail closed', async () => {
  assert.equal((await call('/admin/session', { body: { password: '' }, e: { ...env, ADMIN_PASSWORD: '' } })).status, 503);
  assert.equal((await call('/admin/session', { body: { password: 'correct horse' }, e: { ...env, ADMIN_SESSION_SECRET: '' } })).status, 503);
  assert.equal((await call('/send-notification', { token: '', body: { title: 't', message: 'm' }, e: { ...env, ADMIN_PASSWORD: '' } })).status, 401);
});

test('admin endpoints answer only the site in CORS', async () => {
  const r = await call('/admin/session', { method: 'OPTIONS', origin: 'https://evil.example' });
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), null);
  const ok = await call('/admin/session', { method: 'OPTIONS' });
  assert.equal(ok.headers.get('Access-Control-Allow-Origin'), SITE);
});

test('census lookup: no invented population; bad input refused', async () => {
  const r = await call('/census-lookup', { body: { lat: 35, lon: -97 } });
  const j = await r.json();
  assert.equal(j.population, null, 'unknown stays unknown');
  assert.equal(j.populationEstimated, false);
  assert.equal((await call('/census-lookup', { body: { lat: '35&x=1', lon: -97 } })).status, 400);
});

for (const [name, fn] of tests) {
  try {
    await fn();
    passed++;
  } catch (err) {
    failures.push(`${name}: ${err.message}`);
  }
}
process.stdout.write(`${passed} passed, ${failures.length} failed\n`);
for (const f of failures) process.stdout.write(`FAIL ${f}\n`);
process.exit(failures.length ? 1 : 0);
