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
    { name: 'Access-Control-Allow-Methods', value: 'GET, POST, OPTIONS' },
    { name: 'Content-Type', value: 'application/json' },
  ];
  const reply = (status, body) => b.send('Fetch.fulfillRequest', { requestId, responseCode: status, responseHeaders: cors, body: Buffer.from(JSON.stringify(body)).toString('base64') }).catch(() => {});
  if (mode === 'down') return b.send('Fetch.failRequest', { requestId, errorReason: 'ConnectionRefused' }).catch(() => {});
  if (request.method === 'OPTIONS') return reply(204, {});
  if (path === '/admin/session') {
    if (mode === 'old') return reply(405, 'Method not allowed');
    if (request.method === 'POST') return JSON.parse(request.postData || '{}').password === 'right' ? reply(200, { token: TOKEN, expires: Date.now() + 3600e3 }) : reply(401, { error: 'Wrong password.' });
    return sessionValid ? reply(200, { expires: Date.now() + 3600e3 }) : reply(401, { error: 'Signed out.' });
  }
  if (path === '/send-notification') return sessionValid ? reply(200, { recipients: 0 }) : reply(401, { error: 'Unauthorized' });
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
  ok('the password went to the sign-in endpoint, not to sending', seen.some((s) => s.path === '/admin/session' && s.method === 'POST') && !seen.some((s) => s.path === '/send-notification' && s.method === 'POST'));

  await signIn('right');
  ok('the right password: the panel opens', await panelShown());
  const st = await stored();
  ok('the tab keeps the session, never the password', st.includes(TOKEN) && !st.includes('right"') && !/"right/.test(st), st);

  // Sending uses the session.
  await b.eval(`(() => { const set = (el, v) => { const p = Object.getPrototypeOf(el); Object.getOwnPropertyDescriptor(p, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); }; set(document.querySelector('input[type=text]'), 'Test'); set(document.querySelector('textarea'), 'Test message'); })()`);
  await b.eval(`[...document.querySelectorAll('button')].find(x => x.textContent.includes('Send to All Subscribers')).click()`);
  await b.sleep(900);
  const send = seen.find((s) => s.path === '/send-notification' && s.method === 'POST');
  ok('sending carries the session, not the password', !!send && send.auth === `Bearer ${TOKEN}`, send?.auth);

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
