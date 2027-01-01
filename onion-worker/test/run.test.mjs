// Tests for the onion Worker (npm test in onion-worker).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker, { issue, verify, plain } from '../src/index.js';

const logs = [];
console.log = (m) => logs.push(m);
let passed = 0;
const failures = [];
async function test(name, fn) {
  try {
    await fn();
    passed++;
    process.stdout.write(`PASS ${name}\n`);
  } catch (e) {
    failures.push(name);
    process.stdout.write(`FAIL ${name}: ${e.message}\n`);
  }
}
const SITE = 'https://theweatherspectrum.com';
const env = (more = {}) => ({ ONION_CODE: 'Test-Code-1234', SESSION_SECRET: 'a-long-secret', ALLOWED_ORIGINS: SITE, ...more });
const enter = (e, body, headers = {}) => worker.fetch(new Request('https://w.test/enter', { method: 'POST', headers: { Origin: SITE, ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) }), e);
const check = (e, token) => worker.fetch(new Request('https://w.test/check', { headers: { Origin: SITE, Authorization: `Bearer ${token}` } }), e);

await test('the right code gets a pass that checks out', async () => {
  const r = await enter(env(), { code: 'Test-Code-1234' });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), SITE);
  const { token, expires } = await r.json();
  assert.ok(expires > Date.now() + 80 * 864e5);
  assert.equal((await check(env(), token)).status, 200);
});
await test('capitals, spaces and dashes in the code do not matter', async () => {
  for (const code of ['test code 1234', ' TESTCODE1234 ', 'test\u2013code\u20131234']) assert.equal((await enter(env(), { code })).status, 200, code);
  assert.equal(plain('A b-C'), 'abc');
});
await test('wrong, missing and odd codes are refused', async () => {
  for (const body of [{ code: 'nope' }, { code: '' }, {}, { code: 12 }, { code: null }, 'not json', 'null']) assert.equal((await enter(env(), body)).status, 401, JSON.stringify(body));
  assert.equal((await enter(env(), 'x'.repeat(5000))).status, 413);
});
await test('closed until both secrets are set, and to a code that is too short', async () => {
  for (const more of [{ ONION_CODE: undefined }, { SESSION_SECRET: undefined }, { ONION_CODE: 'abc' }]) {
    assert.equal((await enter(env(more), { code: more.ONION_CODE ?? '' })).status, 503);
    assert.equal((await check(env(more), (await issue(env())).token)).status, 503);
  }
});
await test('changing the code ends every pass', async () => {
  const { token } = await issue(env());
  assert.equal((await check(env({ ONION_CODE: 'another-code' }), token)).status, 401);
});
await test('a tampered or expired pass is refused', async () => {
  const { token } = await issue(env());
  const [v, , sig] = token.split('.');
  const forged = btoa(JSON.stringify({ exp: Date.now() + 1e12 })).replace(/=+$/, '');
  for (const t of [`${v}.${forged}.${sig}`, '', 'v1', 'v1.a.b', `${token}.x`, 'v1.%%.%%']) assert.equal(await verify(env(), t), null, t);
  assert.equal(await verify(env(), (await issue(env(), Date.now() - 91 * 864e5)).token), null);
});
await test('too many tries are turned away before the code is looked at', async () => {
  const keys = [];
  const e = env({ TRIES: { limit: async ({ key }) => (keys.push(key), { success: false }) } });
  const r = await enter(e, { code: 'Test-Code-1234' }, { 'CF-Connecting-IP': '203.0.113.9' });
  assert.equal(r.status, 429);
  assert.equal(r.headers.get('Retry-After'), '60');
  assert.deepEqual(keys, ['203.0.113.9']);
});
await test('other sites, other paths and other methods', async () => {
  const r = await enter(env(), { code: 'Test-Code-1234' }, { Origin: 'https://evil.test' });
  assert.equal(r.status, 403);
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), null);
  assert.equal((await worker.fetch(new Request('https://w.test/'), env())).status, 404);
  assert.equal((await worker.fetch(new Request('https://w.test/enter'), env())).status, 405);
  assert.equal((await worker.fetch(new Request('https://w.test/enter', { method: 'OPTIONS', headers: { Origin: SITE } }), env())).status, 204);
});
// D1's calls used here, over Node's own SQLite with the real migration.
const d1 = () => {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../migrations/0001_suggestions.sql', import.meta.url), 'utf8'));
  const prepare = (sql, args = []) => ({ bind: (...a) => prepare(sql, a), all: async () => ({ results: db.prepare(sql).all(...args) }), first: async () => db.prepare(sql).get(...args) ?? null, run: async () => db.prepare(sql).run(...args) });
  return { prepare, db };
};
const box = (e, token, body) => worker.fetch(new Request('https://w.test/suggestions', { method: body === undefined ? 'GET' : 'POST', headers: { Origin: SITE, Authorization: `Bearer ${token}` }, body: body === undefined ? undefined : JSON.stringify(body) }), e);
await test('suggestions: kept once each, listed newest first with their answers', async () => {
  const DB = d1();
  const e = env({ DB });
  const { token } = await issue(e);
  const r = await box(e, token, { id: 'aaaaaaaa-1', text: "  It's a 'quote'; DROP TABLE suggestions; -- 🌪  " });
  assert.equal(r.status, 201);
  assert.equal((await r.json()).text, "It's a 'quote'; DROP TABLE suggestions; -- 🌪");
  assert.equal((await box(e, token, { id: 'aaaaaaaa-1', text: 'sent again' })).status, 201);
  DB.db.prepare("UPDATE suggestions SET created_at = created_at - 5000, status = 'done', reply = 'Added' WHERE id = 'aaaaaaaa-1'").run();
  await box(e, token, { id: 'aaaaaaaa-2', text: 'second' });
  const { suggestions } = await (await box(e, token)).json();
  assert.deepEqual(suggestions.map((s) => [s.id, s.status, s.reply]), [['aaaaaaaa-2', 'new', null], ['aaaaaaaa-1', 'done', 'Added']]);
});
await test('suggestions: only with a good pass; empty, long and too many are refused; a failing database is said', async () => {
  const DB = d1();
  const e = env({ DB });
  const { token } = await issue(e);
  assert.equal((await box(e, 'v1.a.b')).status, 401);
  assert.equal((await box(e, 'v1.a.b', { id: 'aaaaaaaa', text: 'x' })).status, 401);
  for (const body of [{ id: 'aaaaaaaa', text: '  ' }, { id: 'aaaaaaaa' }, { text: 'no id' }, { id: 'a b', text: 'x' }, null, 5]) assert.equal((await box(e, token, body)).status, 400, JSON.stringify(body));
  assert.equal((await box(e, token, { id: 'aaaaaaaa', text: 'x'.repeat(2001) })).status, 413);
  assert.equal((await box(e, token, { id: 'aaaaaaaa', text: 'x'.repeat(50000) })).status, 413);
  for (let i = 0; i < 50; i++) assert.equal((await box(e, token, { id: `many-${i}-xxxx`, text: 'x' })).status, 201);
  assert.equal((await box(e, token, { id: 'one-too-many', text: 'x' })).status, 429);
  assert.equal((await box(env(), token)).status, 503);
  assert.equal((await box(env({ DB: { prepare: () => { throw new Error('down'); } } }), token)).status, 503);
});
await test('logs never hold the code, a pass or an address', async () => {
  const all = logs.join('\n');
  assert.ok(logs.length > 5);
  assert.ok(!/test|nope|quote|second|v1\.|203\.0/i.test(all), all);
});
process.stdout.write(`\n${passed} passed, ${failures.length} failed\n`);
process.exit(failures.length ? 1 : 0);
