// The gateway against the real services (npm run live in gateway-worker): each adapter once,
// the bundle, then the same requests again (from the cache), and health. Needs the internet.
import { createGateway } from '../src/index.js';

const gw = createGateway();
const hour = (ms) => new Date(ms).toISOString().slice(0, 13).replace(/[-T]/g, '_');
const paths = [
  '/v1/nws-alerts',
  '/v1/nws-alerts?area=OK',
  '/v1/spc-outlook?day=1&kind=cat',
  '/v1/spc-outlook?day=2&kind=torn',
  '/v1/iem-sbw?begin=2026-12-05T18:00Z&end=2026-12-06T18:00Z',
  `/v1/level3-list?site=TLX&product=N0B&hour=${hour(Date.now() - 3600e3)}`,
  '/v1/live-alerts',
];
let bad = 0;
for (const round of ['first', 'again']) {
  for (const p of paths) {
    const t0 = Date.now();
    const res = await gw.handle(new Request(`https://gw.local${p}`));
    const b = await res.json();
    const n = (d) => d?.features?.length ?? d?.keys?.length;
    const what = b.parts ? Object.entries(b.parts).map(([k, v]) => `${k}: ${v.error || `${n(v.data)} items`}`).join(', ') : b.error || `${n(b.data)} items, data time ${b.dataTime}, age ${b.ageSec} s of ${b.maxAgeSec}`;
    if (res.status !== 200) bad++;
    console.log(`${round} ${res.status} ${p} (${Date.now() - t0} ms): ${what}`);
  }
}
const h = await (await gw.handle(new Request('https://gw.local/v1/health'))).json();
console.log('health:', JSON.stringify(Object.fromEntries(Object.entries(h.adapters).map(([k, v]) => [k, { upstream: v.upstream, served: v.served, failures: v.failures, latencyMs: v.latencyMs }]))), 'cache', JSON.stringify(h.cache));
process.exit(bad ? 1 : 0);
