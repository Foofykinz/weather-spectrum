// The report-only Content-Security-Policy (public/_headers) against the real pages: every page is
// loaded with the policy added to its response (vite preview and the dev server don't read
// _headers), and every violation the browser reports is listed. A violation blocks nothing in
// report-only mode; it's what would break if the policy were enforced. Needs the internet
// (the pages load their maps and data).
// node scripts/e2e/csp-report.mjs <scratch>     (BASE: a built site, e.g. vite preview)
import { readFileSync } from 'node:fs';
import { launch } from './cdp.mjs';

const OUT = process.argv[2] || 'scratch';
const BASE = process.env.BASE || 'http://127.0.0.1:5200';
const POLICY = readFileSync(new URL('../../public/_headers', import.meta.url), 'utf8').match(/^\s*Content-Security-Policy-Report-Only:\s*(.+)$/m)?.[1].trim();
const results = [];
const ok = (name, cond, detail = '') => results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${cond || !detail ? '' : ` (${detail})`}`);

const PAGES = [
  ['/', 3000],
  ['/radar?product=site-ref&site=TLX', 12000],
  ['/radar?product=l2-ref&site=TLX', 12000],
  ['/lightning', 8000],
  ['/broadcast', 8000],
  ['/events', 3000],
  ['/tornado-warnings', 3000],
  ['/custom-forecast-map-maker', 5000],
  ['/studio', 8000],
  ['/admin', 2000],
];

const b = await launch({ profile: `${OUT}/profile-csp`, port: 9471 });
const seen = new Map(); // "directive blocked" -> pages
const note = (page, directive, blocked) => {
  const k = `${directive} ${blocked}`;
  if (!seen.has(k)) seen.set(k, new Set());
  seen.get(k).add(page);
};
let page = '';
// An inline script or style is named by where it came from and its first characters ('report-sample').
const collect = (where, list) => {
  for (const [directive, blocked, src, sample] of list) note(where, directive, blocked === 'inline' || !blocked ? `inline from ${String(src || 'the page').replace(BASE, '')}: "${String(sample || '').trim().slice(0, 50)}"` : blocked);
};
try {
  ok('the report-only policy is in public/_headers', !!POLICY);
  // Add the policy to every document (and worker script) response.
  await b.send('Fetch.enable', { patterns: [{ urlPattern: `${BASE}/*`, requestStage: 'Response' }] });
  b.on(async (m) => {
    if (m.method !== 'Fetch.requestPaused') return;
    const { requestId, resourceType, responseHeaders = [], responseStatusCode } = m.params;
    if (!['Document', 'Script'].includes(resourceType) || !responseStatusCode) return b.send('Fetch.continueRequest', { requestId }).catch(() => {});
    const headers = [...responseHeaders.filter((h) => !/^content-security-policy-report-only$/i.test(h.name)), { name: 'Content-Security-Policy-Report-Only', value: POLICY }];
    // (fulfillRequest, not continueResponse: Chrome applies a policy only from a fulfilled response's headers.)
    try {
      const body = await b.send('Fetch.getResponseBody', { requestId });
      await b.send('Fetch.fulfillRequest', { requestId, responseCode: responseStatusCode, responseHeaders: headers, body: body.base64Encoded ? body.body : Buffer.from(body.body).toString('base64') });
    } catch {
      b.send('Fetch.continueRequest', { requestId }).catch(() => {});
    }
  });
  // Violations: the page's securitypolicyviolation events, and the console's [Report Only] lines
  // (those also cover workers).
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: "window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push([e.effectiveDirective, e.blockedURI, e.sourceFile, e.sample]));" });
  await b.send('Log.enable');
  b.on((m) => {
    const t = m.method === 'Log.entryAdded' ? m.params.entry.text : m.method === 'Runtime.consoleAPICalled' ? m.params.args.map((a) => a.value ?? '').join(' ') : '';
    const v = /\[Report Only\][^']*'([^']+)'[^]*?violates[^"]*"([^"]+)"/.exec(t) || /\[Report Only\] Refused to (\w+)[^']*'([^']+)'/.exec(t);
    if (/\[Report Only\]/.test(t)) note(page, (t.match(/directive: "([^"]+)"/) || t.match(/the following Content Security Policy directive: "([^ "]+)/) || [, 'console'])[1], (v?.[1] || t.slice(0, 120)));
  });
  // Canary: a request to a host the policy doesn't list must be reported, or the check proves nothing.
  await b.goto(`${BASE}/about`);
  // Analytics declined for the page list (the profile is kept between runs); accepted at the end.
  await b.eval("localStorage.setItem('cookieConsent', 'declined')");
  await b.eval("fetch('https://example.com/csp-canary').catch(() => {}), new Promise((r) => setTimeout(r, 1500))");
  const canary = JSON.parse(await b.eval('JSON.stringify(window.__csp || [])'));
  ok('the policy is applied (a request to an unlisted host is reported)', canary.some(([d, u]) => d === 'connect-src' && /example\.com/.test(u)), JSON.stringify(canary));
  for (const [path, settle] of PAGES) {
    page = path;
    await b.goto(`${BASE}${path}`);
    await new Promise((r) => setTimeout(r, settle));
    const v = (await b.eval('JSON.stringify(window.__csp || [])').then(JSON.parse).catch(() => [])) || [];
    collect(path, v);
  }
  // Analytics only load after someone accepts cookies: accept, then reload.
  page = '/ (analytics accepted)';
  await b.eval("localStorage.setItem('cookieConsent', 'accepted')");
  // ...and analytics still work after accepting (gtag.js loads and sends its page view).
  await b.send('Network.enable');
  const hits = [];
  b.on((m) => m.method === 'Network.requestWillBeSent' && /(google-analytics|analytics\.google)\.com\/g\/collect/.test(m.params.request.url) && hits.push(m.params.request.url));
  await b.goto(`${BASE}/`);
  await new Promise((r) => setTimeout(r, 5000));
  collect(page, JSON.parse(await b.eval('JSON.stringify(window.__csp || [])')));
  ok('analytics, once accepted, load and send a page view', hits.length > 0 && (await b.eval('typeof window.gtag === "function" && !!window.google_tag_manager')), `${hits.length} hits`);
} catch (err) {
  results.push(`FAIL crashed: ${err.stack || err.message}`);
} finally {
  for (const [k, pages] of [...seen].sort()) results.push(`FAIL would be blocked: ${k}  [${[...pages].join(', ')}]`);
  if (!seen.size) ok('no page reports a violation', true);
  console.log(results.join('\n'));
  console.log(`${results.filter((r) => r.startsWith('PASS')).length} passed, ${results.filter((r) => r.startsWith('FAIL')).length} failed`);
  await b.close();
}
