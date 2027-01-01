// Every test, one command, one summary and an exit code (for CI and before a deploy).
//
//   node scripts/test-all.mjs                      unit suites (about a minute)
//   node scripts/test-all.mjs --spc <folder>       ...with the checks against SPC's raw csv files
//   node scripts/test-all.mjs --e2e --base <url>   ...and the browser suites against a running site
//   node scripts/test-all.mjs --e2e --only stats-studio,composition-f   only those browser suites
//   node scripts/test-all.mjs --e2e --base <built site> --dev-base <dev server>
//       suites that import Studio's source files (/src/...) need the development server; the
//       rest test the built site (CI: vite preview of a VITE_E2E=1 build)
//
// Unit suites run in parallel. Browser suites (scripts/e2e, headless Chrome) run one
// at a time; each prints PASS/FAIL lines, counted here. Suites that need the
// internet (live NOAA data) are marked and can be left out with --offline.
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : null;
};
const has = (name) => args.includes(name);

const UNIT = [
  ['test-stats', ['scripts/test-stats.mjs', ...(opt('--spc') ? [opt('--spc')] : [])]],
  ['test-composition', ['scripts/test-composition.mjs']],
  ['test-archive-frames', ['scripts/test-archive-frames.mjs']],
  ['test-remix', ['scripts/test-remix.mjs']],
  ['test-library', ['scripts/test-library.mjs']],
  ['test-county', ['scripts/test-county.mjs']],
  ['test-gallery', ['scripts/test-gallery.mjs']],
  ['test-advice', ['scripts/test-advice.mjs']],
  ['test-layering', ['scripts/test-layering.mjs']],
  ['test-studio', ['scripts/test-studio.mjs']],
  ['test-warning-post', ['scripts/test-warning-post.mjs']],
  ['test-forecast', ['scripts/test-forecast.mjs']],
  ['test-radar', ['scripts/test-radar.mjs']],
  ['test-entitlements', ['scripts/test-entitlements.mjs']],
  ['test-outbreak', ['scripts/test-outbreak.mjs']],
  ['test-tornado', ['scripts/test-tornado.mjs']],
  ['test-animation', ['scripts/test-animation.mjs']],
  ['test-live', ['scripts/test-live.mjs']],
  ['test-ops', ['scripts/test-ops.mjs']],
  // The radar regression corpus; its Level II volumes when downloaded (--net-corpus downloads them).
  ['test-corpus', ['scripts/test-corpus.mjs', ...(has('--net-corpus') ? ['--net'] : [])]],
  ['worker', ['cloudflare-worker/test/admin.test.mjs']],
  ['glm-worker', ['glm-worker/test/run.test.mjs']],
  ['archive-worker', ['archive-worker/test/run.test.mjs']],
  ['hail-plugin', ['hail-plugin-worker/test/run.test.mjs']],
  ['gateway', ['gateway-worker/test/gateway.test.mjs']],
  ['onion', ['scripts/test-onion.mjs']],
  ['onion-worker', ['onion-worker/test/run.test.mjs']],
];
// [name, needs the internet]
const E2E = [
  ['composition-a', true], ['composition-b', true], ['composition-c', true], ['composition-d', true], ['composition-e', true], ['composition-f', true],
  ['forecast-m1', false], ['forecast-m2', false], ['forecast-m3', false], ['forecast-m4', false], ['forecast-m5', false], ['forecast-m6', true], ['forecast-seo', false],
  ['inline-text', true], ['stats-studio', false], ['stats-events', false], ['studio-audit', true], ['studio-tour', true], ['studio-qa', true], ['studio-home', true], ['onion', true],
  ['hires-export', true], ['warning-post', true],
  ['render-overlap', false],
  ['group-layers', true], ['map-layers', true], ['element-library', true], ['state-map', true], ['gallery-open', true], ['export-advice', false],
  ['video-large', true],
  ['outbreak-replay', true], ['warnings-frame', true], ['tornado-replay', true],
  ['animation', false], // (its lightning and hail-swath checks skip, saying so, without a local archive/)
  ['admin-auth', false], ['radar-smoke', true], ['radar-gl', true], ['csp-report', true],
];

function runOne(name, argv, env = {}) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const p = spawn(process.execPath, argv, { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    p.on('close', (code) => {
      const lines = out.split(/\r?\n/);
      const fails = lines.filter((l) => /^FAIL\b/.test(l));
      const sum = out.match(/(\d+) passed, (\d+) failed/g)?.pop();
      const passes = sum ? Number(sum.match(/^(\d+)/)[1]) : lines.filter((l) => /^PASS\b/.test(l)).length;
      const crashed = code !== 0 && fails.length === 0;
      // A suite whose own packages aren't installed (glm-worker): say which install it needs.
      const missing = crashed && out.includes('ERR_MODULE_NOT_FOUND') && argv[0].includes('/') && !argv[0].startsWith('scripts/') ? argv[0].split('/')[0] : null;
      const why = missing ? `its packages aren't installed: npm ci --prefix ${missing}` : `exited with code ${code}: ${lines.filter(Boolean).slice(-3).join(' | ')}`;
      resolve({ name, ok: code === 0 && fails.length === 0, passes, fails: crashed ? [why] : fails, s: Math.round((Date.now() - t0) / 1000) });
    });
  });
}

const results = [];
console.log(`Unit suites (${UNIT.length}, in parallel)...`);
results.push(...(await Promise.all(UNIT.map(([n, a]) => runOne(n, a)))));

if (has('--e2e')) {
  const base = opt('--base');
  if (!base) {
    console.error('--e2e needs --base <url of a running site> (npm run dev, or a preview deploy)');
    process.exit(2);
  }
  const only = opt('--only')?.split(',');
  const list = E2E.filter(([n, net]) => (!only || only.includes(n)) && !(net && has('--offline')));
  const scratch = opt('--scratch') || join(tmpdir(), 'ws-e2e');
  mkdirSync(scratch, { recursive: true });
  // (A suite that imports source files, '/src/...', can only run where Vite serves them.)
  const devBase = opt('--dev-base') || base;
  const needsDev = (n) => /['"`]\/src\//.test(readFileSync(`scripts/e2e/${n}.mjs`, 'utf8'));
  for (const [n] of list) {
    const where = needsDev(n) ? devBase : base;
    process.stdout.write(`Browser: ${n}${where !== base ? ' (development server)' : ''}... `);
    const r = await runOne(n, [`scripts/e2e/${n}.mjs`, scratch], { BASE: where });
    console.log(r.ok ? `ok (${r.passes}, ${r.s} s)` : `${r.fails.length} failed`);
    results.push(r);
  }
}

console.log('');
for (const r of results) {
  console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.name.padEnd(18)} ${String(r.passes).padStart(4)} passed${r.fails.length ? `, ${r.fails.length} failed` : ''}  (${r.s} s)`);
  for (const f of r.fails.slice(0, 5)) console.log(`       ${f}`);
}
const bad = results.filter((r) => !r.ok);
console.log(`\n${results.length - bad.length} of ${results.length} suites passed.`);
process.exit(bad.length ? 1 : 0);
