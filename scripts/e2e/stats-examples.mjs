// Draws example statistics graphics straight from the drawing code
// (src/studio/stats/draw.js) with real records, in every design preset, and
// saves them as PNG for review at full size and at phone size.
// node scripts/e2e/stats-examples.mjs <out dir>   (dev server on 5199)
import { launch } from './cdp.mjs';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';

const OUT = process.argv[2];
const ONLY = process.argv[3] || '';
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
mkdirSync(OUT, { recursive: true });
const profile = `${OUT}/profile-stats-ex`;
rmSync(profile, { recursive: true, force: true });
const b = await launch({ profile, port: 9411 });
try {
  await b.goto(`${BASE}/about`);
  await b.eval(`(async () => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@500;600;700;800&family=Playfair+Display:wght@700;800;900&family=IBM+Plex+Sans:wght@400;500;600;700&family=Inter:wght@400;500;600;700;800;900&family=Bebas+Neue&family=Oswald:wght@500;600;700&display=swap';
    document.head.appendChild(link);
    await new Promise((r) => (link.onload = r));
    const fams = ['Barlow Condensed', 'Playfair Display', 'IBM Plex Sans', 'Inter', 'Bebas Neue', 'Oswald'];
    await Promise.all(fams.flatMap((f) => ['400', '700', '800'].map((w) => document.fonts.load(w + ' 40px "' + f + '"'))));
    const [S, Q, D, TH] = await Promise.all(['/src/studio/stats/store.js', '/src/studio/stats/query.js', '/src/studio/stats/draw.js', '/src/studio/stats/themes.js'].map((m) => import(m)));
    const store = S.createStatsStore();
    const geo = { states: await store.outlines('states'), counties: await store.outlines('counties') };
    const FAM = { barlow: '"Barlow Condensed"', playfair: '"Playfair Display"', plex: '"IBM Plex Sans"', inter: 'Inter', bebas: '"Bebas Neue"', oswald: 'Oswald' };
    window.X = { S, Q, D, TH, store, geo, FAM };
    return true;
  })()`);
  // An example: a background, words, and statistics elements, at 1080 wide.
  const shots = [];
  const ex = async (name, spec) => {
    if (ONLY && !name.includes(ONLY)) return;
    const data = await b.eval(`(async () => {
      const { D, TH, store, geo, FAM } = X;
      const spec = ${spec};
      const [W, H] = spec.size || [1080, 1350];
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      const ctx = c.getContext('2d');
      const t = TH.THEMES[spec.theme];
      if (t.bg.type === 'solid') { ctx.fillStyle = t.bg.color; ctx.fillRect(0, 0, W, H); }
      else { const a = t.bg.angle * Math.PI / 180; const g = ctx.createLinearGradient(W/2 - Math.cos(a)*W/2, H/2 - Math.sin(a)*H/2, W/2 + Math.cos(a)*W/2, H/2 + Math.sin(a)*H/2); for (const [p, col] of t.bg.stops) g.addColorStop(p, col); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
      const env = { k: 1, sk: 1, mode: 'export', reveal: spec.reveal ?? 1, geo, fontFamily: (id) => FAM[id] || 'Inter', details: () => null };
      const text = (str, x, y, w, role, px) => {
        const s = TH.themeText(spec.theme, role);
        ctx.font = (s.weight) + ' ' + px + 'px ' + (FAM[s.font] || 'Inter');
        ctx.letterSpacing = (s.letterSpacing || 0) + 'px';
        ctx.fillStyle = s.color; ctx.textBaseline = 'top'; ctx.textAlign = 'left';
        ctx.fillText(s.case === 'upper' ? str.toUpperCase() : str, x, y, w);
        ctx.letterSpacing = '0px';
      };
      for (const tx of spec.text || []) text(tx[0], tx[1], tx[2], tx[3], tx[4], tx[5]);
      const errors = [];
      for (const e of spec.els) {
        const el = { ...e, style: { ...TH.themeStyle(spec.theme, e.type === 'legend' ? 'legend' : e.type), ...(e.style || {}) } };
        const q = e.type === 'legend' ? spec.els.find((m) => m.id === e.of).data.q : e.data.q;
        const result = await store.query(q);
        if (result.error) { errors.push(result.error); continue; }
        let second = null;
        if (e.data?.qy) second = await store.query({ ...q, ...e.data.qy });
        const state = { status: 'ready', result, second };
        if (e.type === 'legend') { const m = spec.els.find((x) => x.id === e.of); D.drawStatLegend(ctx, el, el.box, { ...m, style: { ...TH.themeStyle(spec.theme, 'statmap'), ...(m.style || {}) } }, state, env); }
        else D.drawStatElement(ctx, el, el.box, state, env);
      }
      if (spec.credit) { ctx.font = '500 20px Inter'; ctx.fillStyle = TH.THEMES[spec.theme].faint; ctx.textBaseline = 'bottom'; ctx.fillText(spec.credit, 48, H - 30, W - 96); }
      return { url: c.toDataURL('image/png'), errors };
    })()`);
    if (data.errors.length) console.log(name, 'errors:', data.errors);
    writeFileSync(`${OUT}/${name}.png`, Buffer.from(data.url.split(',')[1], 'base64'));
    shots.push(name);
  };
  const credit = '"Data: NOAA/NWS Storm Prediction Center Severe Weather Database (final, updated 2026-04-24)."';

  for (const theme of ['broadcast', 'editorial', 'cinematic', 'analytical', 'social', 'minimal']) {
    // 1. Strongest tornado by state in 2024: map + legend.
    await ex(`map-strongest-2024-${theme}`, `({ theme: '${theme}', credit: ${credit},
      text: [['Strongest tornado in every state', 48, 56, 984, 'title', 64], ['2024 · highest rating of any tornado that touched the state', 48, 140, 984, 'sub', 28]],
      els: [
        { id: 'm', type: 'statmap', box: { x: 24, y: 210, w: 1032, h: 760 }, data: { q: { hazard: 'tornado', measure: 'max', group: 'state', from: '2024-01-01', to: '2024-12-31' } }, smap: { labels: 'both' } },
        { id: 'l', type: 'legend', of: 'm', box: { x: 48, y: 1000, w: 984, h: 110 } },
        { id: 'n', type: 'stat', box: { x: 48, y: 1130, w: 470, h: 160 }, data: { q: { hazard: 'tornado', from: '2024-01-01', to: '2024-12-31' } }, card: { kind: 'number' }, label: 'Tornadoes in 2024', sub: 'off', style: { valueSize: 72, padding: 22 } },
        { id: 'n2', type: 'stat', box: { x: 562, y: 1130, w: 470, h: 160 }, data: { q: { hazard: 'tornado', min: 3, from: '2024-01-01', to: '2024-12-31' } }, card: { kind: 'number' }, label: 'EF3 or stronger', sub: 'off', style: { valueSize: 72, padding: 22 } },
      ] })`);
  }
  // Charts in the broadcast and analytical looks.
  for (const theme of ['broadcast', 'analytical', 'editorial', 'cinematic', 'social', 'minimal']) {
    await ex(`chart-bymonth-${theme}`, `({ theme: '${theme}', credit: ${credit},
      text: [['Tornadoes by month', 48, 56, 984, 'title', 64], ['2024, United States, split by EF rating', 48, 140, 984, 'sub', 28]],
      els: [{ id: 'c', type: 'chart', box: { x: 24, y: 200, w: 1032, h: 1060 }, chart: { kind: 'stacked' }, data: { q: { hazard: 'tornado', group: 'month', split: 'class', from: '2024-01-01', to: '2024-12-31' } } }] })`);
  }
  await ex('chart-yoy-broadcast', `({ theme: 'broadcast', credit: ${credit},
    text: [['2025 vs 2024', 48, 56, 984, 'title', 72], ['Tornadoes each month, United States', 48, 150, 984, 'sub', 28]],
    els: [{ id: 'c', type: 'chart', box: { x: 24, y: 210, w: 1032, h: 1050 }, chart: { kind: 'yoy' }, data: { q: { hazard: 'tornado', group: 'month', from: '2025-01-01', to: '2025-12-31', compare: { kind: 'prev' } } } }] })`);
  await ex('chart-years-line-cinematic', `({ theme: 'cinematic', credit: ${credit},
    text: [['Seventy-six years of tornadoes', 48, 56, 984, 'title', 72], ['Tornadoes recorded each year, 1950-2025 (most of the rise is better reporting)', 48, 150, 984, 'sub', 26]],
    els: [{ id: 'c', type: 'chart', box: { x: 24, y: 210, w: 1032, h: 1050 }, chart: { kind: 'area' }, data: { q: { hazard: 'tornado', group: 'year', from: '1950-01-01', to: '2025-12-31' } } }] })`);
  await ex('chart-top-states-bar-social', `({ theme: 'social', credit: ${credit},
    text: [['Most tornado-active states', 48, 56, 984, 'title', 66], ['Average tornadoes a year, 1996-2025', 48, 146, 984, 'sub', 30]],
    els: [{ id: 'c', type: 'chart', box: { x: 24, y: 210, w: 1032, h: 1060 }, chart: { kind: 'bar' }, data: { q: { hazard: 'tornado', measure: 'perYear', group: 'state', from: '1996-01-01', to: '2025-12-31', limit: 10 } } }] })`);
  await ex('chart-donut-editorial', `({ theme: 'editorial', credit: ${credit},
    text: [['How strong were 2024’s tornadoes?', 48, 56, 984, 'title', 60], ['Tornadoes by Enhanced Fujita rating, United States', 48, 140, 984, 'sub', 28]],
    els: [{ id: 'c', type: 'chart', box: { x: 24, y: 210, w: 1032, h: 1050 }, chart: { kind: 'donut' }, data: { q: { hazard: 'tornado', group: 'class', from: '2024-01-01', to: '2024-12-31' } } }] })`);
  await ex('chart-hail-hist-analytical', `({ theme: 'analytical', credit: ${credit},
    text: [['Hail sizes reported in 2024', 48, 56, 984, 'title', 60], ['Number of hail reports by size class, United States', 48, 140, 984, 'sub', 28]],
    els: [{ id: 'c', type: 'chart', box: { x: 24, y: 210, w: 1032, h: 1050 }, chart: { kind: 'histogram' }, data: { q: { hazard: 'hail', group: 'class', from: '2024-01-01', to: '2024-12-31' } } }] })`);
  await ex('chart-scatter-minimal', `({ theme: 'minimal', credit: ${credit},
    text: [['Tornadoes and deaths by state', 48, 56, 984, 'title', 60], ['1996-2025', 48, 140, 984, 'sub', 28]],
    els: [{ id: 'c', type: 'chart', box: { x: 24, y: 210, w: 1032, h: 1050 }, chart: { kind: 'scatter' }, data: { q: { hazard: 'tornado', group: 'state', from: '1996-01-01', to: '2025-12-31' }, qy: { measure: 'fat' } } }] })`);
  await ex('cards-broadcast', `({ theme: 'broadcast', credit: ${credit},
    text: [['2024 severe weather in numbers', 48, 56, 984, 'title', 60]],
    els: [
      { id: 'a', type: 'stat', box: { x: 48, y: 170, w: 480, h: 300 }, data: { q: { hazard: 'tornado', from: '2024-01-01', to: '2024-12-31', compare: { kind: 'avg', from: 1996, to: 2023 } } }, card: { kind: 'number' }, label: 'Tornadoes' },
      { id: 'b', type: 'stat', box: { x: 552, y: 170, w: 480, h: 300 }, data: { q: { hazard: 'hail', measure: 'max', from: '2024-01-01', to: '2024-12-31' } }, card: { kind: 'number' }, label: 'Largest hailstone' },
      { id: 'c', type: 'stat', box: { x: 48, y: 500, w: 984, h: 520 }, data: { q: { hazard: 'tornado', group: 'state', from: '2024-01-01', to: '2024-12-31', limit: 5 } }, card: { kind: 'ranking', rank: 5 }, label: 'Most tornadoes by state' },
      { id: 'd', type: 'stat', box: { x: 48, y: 1050, w: 984, h: 230 }, data: { q: { hazard: 'tornado', group: 'class', from: '2024-01-01', to: '2024-12-31' } }, card: { kind: 'breakdown' }, label: 'By EF rating' },
    ] })`);
  await ex('map-hail-county-editorial', `({ theme: 'editorial', credit: ${credit},
    text: [['Where hail is reported most', 48, 56, 984, 'title', 60], ['Hail reports per county, 2015-2025 (reports follow where people are)', 48, 140, 984, 'sub', 26]],
    els: [
      { id: 'm', type: 'statmap', box: { x: 24, y: 200, w: 1032, h: 760 }, data: { q: { hazard: 'hail', group: 'county', from: '2015-01-01', to: '2025-12-31' } }, smap: { level: 'county', labels: 'none' } },
      { id: 'l', type: 'legend', of: 'm', box: { x: 48, y: 990, w: 984, h: 110 } },
    ] })`);
  await ex('map-hail-largest-broadcast', `({ theme: 'broadcast', credit: ${credit},
    text: [['Largest hailstone ever reported', 48, 56, 984, 'title', 58], ['By state, 1955-2025', 48, 136, 984, 'sub', 30]],
    els: [
      { id: 'm', type: 'statmap', box: { x: 24, y: 200, w: 1032, h: 760 }, data: { q: { hazard: 'hail', measure: 'max', group: 'state' } }, smap: { labels: 'both' } },
      { id: 'l', type: 'legend', of: 'm', box: { x: 48, y: 990, w: 984, h: 110 } },
    ] })`);
  console.log('made', shots.length, shots.join(' '));
  if (b.errors?.length) console.log('page errors', b.errors.slice(0, 5));
} finally {
  await b.close();
}
