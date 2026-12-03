// The radar page with live NOAA data (Level III and Level II from the public
// buckets), and with the Level II source cut off: it must say so, never keep
// "Checking for the latest scan" forever. Needs the internet.
// node scripts/e2e/radar-smoke.mjs <scratch>
import { launch } from './cdp.mjs';

const OUT = process.argv[2] || 'scratch';
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
const b = await launch({ profile: `${OUT}/profile-radar`, port: 9463 });
const results = [];
const ok = (name, cond, detail = '') => results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${cond || !detail ? '' : ` (${detail})`}`);
const text = () => b.eval(`document.body.innerText`);
// The scan's time in the status box (local time with its Zulu time in brackets), or an error.
const settled = `/\\(\\d{4}Z\\)|\\d{2}:\\d{2}Z|unavailable|isn't available/i.test(document.body.innerText) && !/Checking for the latest scan/.test(document.body.innerText)`;

try {
  for (const product of ['site-cc', 'l2-ref']) {
    await b.goto(`${BASE}/radar?product=${product}&site=TLX`);
    const t0 = Date.now();
    const done = await b.waitFor(settled, 90000).catch(() => false);
    const t = await text();
    ok(`${product}: a scan arrives (${Math.round((Date.now() - t0) / 1000)} s)`, done && !/unavailable right now/.test(t), t.match(/(Radar data is unavailable[^\n]*|isn't available[^\n]*)/)?.[0] || (done ? '' : 'still waiting'));
  }

  // Level II's bucket refuses every request: the page must end with an error, not wait.
  await b.send('Fetch.enable', { patterns: [{ urlPattern: '*unidata-nexrad-level2*' }, { urlPattern: '*unidata-nexrad-level2-chunks*' }] });
  b.on((m) => m.method === 'Fetch.requestPaused' && b.send('Fetch.failRequest', { requestId: m.params.requestId, errorReason: 'ConnectionRefused' }).catch(() => {}));
  await b.goto(`${BASE}/radar?product=l2-vel&site=FWS`);
  const failed = await b.waitFor(`/unavailable|isn't available|Couldn't/i.test(document.body.innerText) && !/Checking for the latest scan/.test(document.body.innerText)`, 150000).catch(() => false);
  ok('Level II source down: the page says the data is unavailable (no endless waiting)', failed, (await text()).match(/Checking[^\n]*/)?.[0] || '');
  await b.send('Fetch.disable', {});
} catch (err) {
  results.push(`FAIL crashed: ${err.stack || err.message}`);
} finally {
  console.log(results.join('\n'));
  const errs = (b.errors || []).filter((e) => !/OneSignal|Failed to load resource|ERR_CONNECTION_REFUSED|net::/.test(e));
  if (errs.length) console.log('page errors', errs.slice(0, 5));
  console.log(`${results.filter((r) => r.startsWith('PASS')).length} passed, ${results.filter((r) => r.startsWith('FAIL')).length} failed`);
  await b.close();
}
