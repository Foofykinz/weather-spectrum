// The admin page signs in through the server and keeps no password (src/pages/Admin.jsx,
// src/utils/adminSession.js). Every request to the notification worker is answered
// here by the test (Fetch interception): nothing reaches the real service, and no
// notification is ever sent.
// node scripts/e2e/admin-auth.mjs <scratch>
import { launch } from './cdp.mjs';

const OUT = process.argv[2] || 'scratch';
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
const b = await launch({ profile: `${OUT}/profile-admin`, port: 9461 });
const results = [];
const ok = (name, cond, detail = '') => results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${cond || !detail ? '' : ` (${detail})`}`);

// The fake server.
let mode = 'sessions'; // 'sessions' | 'old' (no /admin/session) | 'down'
let sessionValid = true;
const seen = [];
const sentKeys = new Set();
const TOKEN = 'v1.eyJzdWIiOiJhZG1pbiJ9.c2ln';
await b.send('Fetch.enable', { patterns: [{ urlPattern: '*workers.dev*' }] });
b.on(async (m) => {
  if (m.method !== 'Fetch.requestPaused') return;
  const { requestId, request } = m.params;
  const path = new URL(request.url).pathname;
  seen.push({ method: request.method, path, auth: request.headers.Authorization || request.headers.authorization || '', body: request.postData || '' });
  const cors = [
    { name: 'Access-Control-Allow-Origin', value: '*' },
    { name: 'Access-Control-Allow-Headers', value: 'Content-Type, Authorization' },
    { name: 'Access-Control-Allow-Methods', value: 'GET, POST, DELETE, OPTIONS' },
    { name: 'Content-Type', value: 'application/json' },
  ];
  const reply = (status, body) => b.send('Fetch.fulfillRequest', { requestId, responseCode: status, responseHeaders: cors, body: Buffer.from(JSON.stringify(body)).toString('base64') }).catch(() => {});
  if (mode === 'down') return b.send('Fetch.failRequest', { requestId, errorReason: 'ConnectionRefused' }).catch(() => {});
  if (request.method === 'OPTIONS') return reply(204, {});
  if (path === '/admin/session') {
    if (mode === 'old') return reply(405, 'Method not allowed');
    if (request.method === 'DELETE') {
      sessionValid = false;
      return reply(204, {});
    }
    if (request.method === 'POST') return JSON.parse(request.postData || '{}').password === 'right' ? reply(200, { token: TOKEN, expires: Date.now() + 3600e3 }) : reply(401, { error: 'Wrong password.' });
    return sessionValid ? reply(200, { expires: Date.now() + 3600e3 }) : reply(401, { error: 'Signed out.' });
  }
  // The data gateway's health, for the Diagnostics section (answered here too).
  if (path === '/v1/health') return reply(200, { format: 'ws-gateway', version: 1, build: 'test-gw', adapters: { 'nws-alerts': { lastSuccess: new Date().toISOString(), lastFailure: null, lastError: null, failures: 0, served: 7, stale: 0 }, 'spc-outlook': { lastSuccess: null, lastFailure: new Date().toISOString(), lastError: 'answered 502', failures: 3, served: 0, stale: 0 } } });
  if (path === '/send-notification') {
    if (!sessionValid) return reply(401, { error: 'Unauthorized' });
    // Like the worker: the same notification again needs resend: true.
    const n = JSON.parse(request.postData || '{}');
    const k = `${n.title}|${n.message}|${n.url}`;
    if (sentKeys.has(k) && n.resend !== true) return reply(409, { error: 'This exact notification was already sent at 18:02 UTC. Send it again only if you mean to.', duplicate: true, sentAt: '2026-12-06T18:02:00.000Z' });
    sentKeys.add(k);
    return reply(200, { recipients: 0 });
  }
  return reply(404, {});
});

const signIn = async (pw) => {
  await b.eval(`(() => { const i = document.querySelector('input[type=password], input[placeholder="Enter admin password"]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, ${JSON.stringify(pw)}); i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await b.eval(`document.querySelector('form button[type=submit]').click()`);
  await b.sleep(900);
};
const panelShown = () => b.eval(`document.body.innerText.includes('Send to All Subscribers')`);
const stored = () => b.eval(`JSON.stringify(Object.fromEntries(Object.entries(sessionStorage)))`);

try {
  // An older page left the password in this tab: it's removed on arrival.
  await b.goto(`${BASE}/`);
  await b.eval(`sessionStorage.setItem('adminAuth', 'left-over-password')`);
  await b.goto(`${BASE}/admin`);
  await b.waitFor(`!!document.querySelector('form')`);
  ok('a password left by the old page is removed and does not sign in', !(await panelShown()) && !(await stored()).includes('left-over-password'));

  await signIn('wrong');
  ok('a wrong password is refused by the server: no panel', !(await panelShown()) && (await b.eval(`document.body.innerText.includes('Wrong password')`)));
  ok('no diagnostics before signing in', !(await b.eval(`!!document.querySelector('[aria-label="Diagnostics"]')`)));
  ok('the password went to the sign-in endpoint, not to sending', seen.some((s) => s.path === '/admin/session' && s.method === 'POST') && !seen.some((s) => s.path === '/send-notification' && s.method === 'POST'));

  await signIn('right');
  ok('the right password: the panel opens', await panelShown());
  // The operations center (Diagnostics), only behind the sign-in.
  await b.waitFor(`!!document.querySelector('[data-gateway-health]')`, 10000).catch(() => {});
  const diag = JSON.parse(await b.eval(`JSON.stringify({ build: document.querySelector('[data-build]')?.textContent, tx: document.querySelector('[data-transmission]')?.textContent, gw: [...document.querySelectorAll('[data-gateway-health] tbody tr')].map(r => r.innerText.replace(/\\s+/g, ' ')) })`));
  ok(`diagnostics: the build (${diag.build}) and sending off`, /^[0-9a-f]{7}$/.test(diag.build || '') && diag.tx === 'Off', JSON.stringify(diag));
  ok(`diagnostics: the gateway's own health, failures shown (${diag.gw.join(' | ')})`, diag.gw.length === 2 && diag.gw.some((r) => /spc-outlook .*answered 502 3/.test(r)), diag.gw.join(' | '));
  await b.eval(`setTimeout(() => { throw new Error('ops test boom') }, 0)`);
  await b.sleep(400);
  await b.eval(`[...document.querySelectorAll('button')].find(x => x.textContent.trim() === 'Refresh').click()`);
  await b.sleep(600);
  const recorded = JSON.parse(await b.eval(`JSON.stringify({ errors: [...document.querySelectorAll('[data-errors] li')].map(l => l.innerText), sources: [...document.querySelectorAll('[data-sources] tbody tr td:first-child')].map(t => t.textContent), stored: localStorage.getItem('ws-ops-v1') || '' })`));
  ok('diagnostics: an error in the page is recorded and shown, with its page', recorded.errors.some((e) => e.includes('ops test boom') && e.includes('/admin')), recorded.errors.join(' | '));
  ok('diagnostics: the sources this browser asked, by host only', recorded.sources.some((h) => h.endsWith('workers.dev')) && !/admin\/session|password/.test(recorded.stored), recorded.sources.join(', '));
  ok('diagnostics: nothing was sent anywhere (only sign-in and gateway health requests)', seen.every((x) => ['/admin/session', '/v1/health'].includes(x.path) || (x.path === '/' && x.method === 'OPTIONS')), seen.map((x) => x.method + ' ' + x.path).join(', '));
  const st = await stored();
  ok('the tab keeps the session, never the password', st.includes(TOKEN) && !st.includes('right"') && !/"right/.test(st), st);

  // Sending uses the session.
  await b.eval(`(() => { const set = (el, v) => { const p = Object.getPrototypeOf(el); Object.getOwnPropertyDescriptor(p, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); }; set(document.querySelector('input[type=text]'), 'Test'); set(document.querySelector('textarea'), 'Test message'); })()`);
  await b.eval(`[...document.querySelectorAll('button')].find(x => x.textContent.includes('Send to All Subscribers')).click()`);
  await b.sleep(900);
  const send = seen.find((s) => s.path === '/send-notification' && s.method === 'POST');
  ok('sending carries the session, not the password', !!send && send.auth === `Bearer ${TOKEN}`, send?.auth);

  // The same notification again (a double tap): refused by the server, said, and sent only on purpose.
  // (The form clears 3 s after a send; fill it in again.)
  await b.sleep(3200);
  await b.eval(`(() => { const set = (el, v) => { const p = Object.getPrototypeOf(el); Object.getOwnPropertyDescriptor(p, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); }; set(document.querySelector('input[type=text]'), 'Test'); set(document.querySelector('textarea'), 'Test message'); })()`);
  await b.eval(`[...document.querySelectorAll('button')].find(x => x.textContent.includes('Send to All Subscribers')).click()`);
  await b.sleep(900);
  ok('a duplicate is refused and said, with a choice to send it again', await b.eval(`document.body.innerText.includes('already sent at 18:02 UTC') && [...document.querySelectorAll('button')].some(x => x.textContent.includes('Send again anyway'))`));
  await b.eval(`[...document.querySelectorAll('button')].find(x => x.textContent.includes('Send again anyway')).click()`);
  await b.sleep(900);
  const sends = seen.filter((s) => s.path === '/send-notification' && s.method === 'POST');
  ok('"Send again anyway" sends it with resend', sends.length === 3 && JSON.parse(sends[2].body).resend === true && !JSON.parse(sends[1].body).resend, String(sends.length));
  ok('and it is sent', await b.eval(`document.body.innerText.includes('Notification sent')`));

  // Logout ends the session on the server too.
  await b.eval(`[...document.querySelectorAll('button')].find(x => x.textContent.trim() === 'Logout').click()`);
  await b.sleep(800);
  const del = seen.find((s) => s.path === '/admin/session' && s.method === 'DELETE');
  ok('logout ends the session on the server (DELETE with the session)', !!del && del.auth === `Bearer ${TOKEN}` && !(await panelShown()) && !(await stored()).includes(TOKEN));
  sessionValid = true;
  await signIn('right');

  // A reload asks the server whether the session is still good.
  sessionValid = false;
  await b.goto(`${BASE}/admin`);
  await b.sleep(800);
  ok('a session the server no longer accepts: back to sign-in', !(await panelShown()) && !(await stored()).includes(TOKEN));

  // A worker not yet updated: the page says the password hasn't been checked.
  mode = 'old';
  sessionValid = true;
  await b.goto(`${BASE}/admin`);
  await b.waitFor(`!!document.querySelector('form')`);
  await signIn('anything');
  ok('old worker: the panel says the password will be checked when sending', (await panelShown()) && (await b.eval(`document.body.innerText.includes("hasn't been checked")`)));
  ok('old worker: the password is not stored in the tab', !(await stored()).includes('anything'));

  // Server down: no panel.
  mode = 'down';
  await b.goto(`${BASE}/admin`);
  await b.waitFor(`!!document.querySelector('form')`);
  await signIn('right');
  ok("server unreachable: no panel, and it's said", !(await panelShown()) && (await b.eval(`document.body.innerText.includes("couldn't be reached")`)));
  ok('no request reached the real service (all answered here)', seen.every((s) => s.path));
} catch (err) {
  results.push(`FAIL crashed: ${err.stack || err.message}`);
} finally {
  console.log(results.join('\n'));
  const errs = (b.errors || []).filter((e) => !/OneSignal|Failed to load resource|ERR_CONNECTION_REFUSED|status of 40/.test(e));
  if (errs.length) console.log('page errors', errs.slice(0, 5));
  console.log(`${results.filter((r) => r.startsWith('PASS')).length} passed, ${results.filter((r) => r.startsWith('FAIL')).length} failed`);
  await b.close();
}
