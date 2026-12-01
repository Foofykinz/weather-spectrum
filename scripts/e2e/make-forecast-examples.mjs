// Example images for the landing pages: sample drawings made with the custom
// forecast tool, each marked "Sample drawing, not a forecast" on the image.
import { launch } from './cdp.mjs';
import { rmSync, writeFileSync } from 'node:fs';
const OUT = process.argv[2];
const DEST = process.argv[3];
rmSync(`${OUT}/profile-gen`, { recursive: true, force: true });
const b = await launch({ profile: `${OUT}/profile-gen`, port: 9351 });
const ellipse = (lon, lat, a, bb, rot, n = 14) => {
  const r = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    const x = Math.cos(t) * a;
    const y = Math.sin(t) * bb;
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    r.push([+(lon + (x * c - y * s) / Math.cos((lat * Math.PI) / 180)).toFixed(4), +(lat + x * s + y * c).toFixed(4)]);
  }
  r.push(r[0].slice());
  return r;
};
const shots = [
  {
    id: 'fSnow',
    file: 'custom-snowfall',
    doc: (d, M) => ({
      ...d,
      sample: true,
      title: 'Heavy snow for the Midwest',
      subtitle: 'Snowfall forecast, Tuesday into Wednesday',
      view: { w: -101, e: -80, s: 34.5, n: 46.5 },
      features: [
        M.newFeature('zone', { type: 'Polygon', coordinates: [ellipse(-91.5, 40.6, 9.4, 3.1, 0.38)] }, { category: d.categories[0].id, smooth: true }),
        M.newFeature('zone', { type: 'Polygon', coordinates: [ellipse(-91.2, 40.7, 7.6, 2.3, 0.38)] }, { category: d.categories[1].id, smooth: true }),
        M.newFeature('zone', { type: 'Polygon', coordinates: [ellipse(-90.8, 40.8, 5.6, 1.55, 0.4)] }, { category: d.categories[2].id, smooth: true }),
        M.newFeature('zone', { type: 'Polygon', coordinates: [ellipse(-90.4, 40.9, 3.4, 0.85, 0.42)] }, { category: d.categories[3].id, smooth: true }),
        M.newFeature('zone', { type: 'Polygon', coordinates: [ellipse(-89.6, 41.25, 1.1, 0.38, 0.45)] }, { category: d.categories[4].id, smooth: true }),
      ],
    }),
  },
  {
    id: 'fSevere',
    file: 'custom-severe-outlook',
    doc: (d, M) => ({
      ...d,
      sample: true,
      title: 'Severe storms Thursday',
      subtitle: 'Severe weather outlook',
      view: { w: -104.5, e: -88, s: 29, n: 42.5 },
      features: [
        M.newFeature('zone', { type: 'Polygon', coordinates: [ellipse(-95.8, 36.2, 7.4, 3.6, 0.62)] }, { category: d.categories[0].id, smooth: true }),
        M.newFeature('zone', { type: 'Polygon', coordinates: [ellipse(-95.6, 36.4, 5.6, 2.5, 0.64)] }, { category: d.categories[1].id, smooth: true }),
        M.newFeature('zone', { type: 'Polygon', coordinates: [ellipse(-95.4, 36.6, 3.6, 1.45, 0.66)] }, { category: d.categories[2].id, smooth: true }),
        M.newFeature('zone', { type: 'Polygon', coordinates: [ellipse(-95.3, 36.75, 1.7, 0.6, 0.68)] }, { category: d.categories[3].id, smooth: true }),
        M.newFeature('arrow', { type: 'LineString', coordinates: [[-92.6, 32.2], [-90.4, 33.9]] }, { kind: 'motion', label: 'NE 35 mph', stroke: '#f472b6', strokeWidth: 12 }),
      ],
    }),
  },
  {
    id: 'fSurface',
    file: 'custom-surface-map',
    doc: (d, M) => ({
      ...d,
      sample: true,
      title: 'Surface weather map',
      subtitle: 'Fronts and pressure, Wednesday morning',
      view: { w: -110, e: -78, s: 26, n: 49 },
      legend: { ...d.legend, heading: 'Key' },
      map: { ...d.map, cities: false },
      features: [
        M.newFeature('line', { type: 'LineString', coordinates: [[-96.5, 39.8], [-97.6, 37.4], [-99.2, 34.6], [-101.0, 31.5], [-103.0, 29.0]] }, { front: 'cold', smooth: true, flip: false }),
        M.newFeature('line', { type: 'LineString', coordinates: [[-96.5, 39.8], [-93.0, 39.2], [-89.0, 38.2], [-85.5, 37.0]] }, { front: 'warm', smooth: true, flip: false }),
        M.newFeature('line', { type: 'LineString', coordinates: [[-98.6, 41.6], [-97.6, 40.8], [-96.5, 39.8]] }, { front: 'occluded', smooth: true, flip: false }),
        M.newFeature('line', { type: 'LineString', coordinates: [[-101.5, 38.5], [-102.0, 35.5], [-102.6, 32.5]] }, { front: 'dryline', smooth: true, flip: false }),
        M.newFeature('line', { type: 'LineString', coordinates: [[-103.5, 44.0], [-99.0, 45.6], [-94.0, 44.6], [-92.5, 41.5], [-94.5, 38.0], [-100.0, 36.5]] }, { front: 'isobar', smooth: true, label: '1004' }),
        M.newFeature('point', { type: 'Point', coordinates: [-99.2, 41.9] }, { symbol: 'L', value: '992' }),
        M.newFeature('point', { type: 'Point', coordinates: [-83.5, 44.6] }, { symbol: 'H', value: '1031' }),
        M.newFeature('point', { type: 'Point', coordinates: [-95.5, 30.0] }, { symbol: 'temp', value: '74', label: 'Houston' }),
        M.newFeature('point', { type: 'Point', coordinates: [-104.9, 39.7] }, { symbol: 'temp', value: '28', label: 'Denver' }),
      ],
    }),
  },
];
try {
  for (const s of shots) {
    await b.goto(`${process.env.BASE || 'http://127.0.0.1:5199'}/studio?forecast=${s.id}`);
    await b.waitFor(`!!window.__fx?.getDoc() && __fx.getDoc().kind === '${s.id}' && !!document.querySelector('canvas[aria-label^="Forecast map"]')`, 30000);
    await b.eval(`(() => { const t = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === 'Terrain'); t && t.click(); })()`);
    const fn = s.doc.toString();
    await b.eval(`(async () => { const M = await import('/src/studio/forecast/model.js'); const ellipse = ${ellipse.toString()}; const d = __fx.getDoc(); __fx.setDoc((${fn})(d, M)); __fx.editor.setTool('select'); __fx.editor.select(null); })()`);
    await b.sleep(1500);
    await b.eval(`__studio.drawAt(0, true)`);
    await b.eval(`import('/src/studio/canvas.js').then(C => Promise.race([C.tilesSettled(), new Promise(r => setTimeout(r, 15000))]))`);
    await b.sleep(800);
    await b.eval(`__studio.drawAt(0, true)`);
    await b.eval(`import('/src/studio/canvas.js').then(C => Promise.race([C.tilesSettled(), new Promise(r => setTimeout(r, 15000))]))`);
    await b.eval(`__studio.drawAt(0, true)`);
    const data = await b.eval(`(() => { const src = document.querySelector('canvas[aria-label^="Forecast map"]'); const c = document.createElement('canvas'); c.width = 720; c.height = 900; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, 720, 900); return c.toDataURL('image/webp', 0.86); })()`);
    writeFileSync(`${DEST}/${s.file}.webp`, Buffer.from(data.split(',')[1], 'base64'));
    const full = await b.eval(`document.querySelector('canvas[aria-label^="Forecast map"]').toDataURL('image/png')`);
    writeFileSync(`${OUT}/${s.file}.png`, Buffer.from(full.split(',')[1], 'base64'));
    console.log('made', s.file);
  }
  const errs = b.errors.filter((e) => !String(e).includes('OneSignal'));
  if (errs.length) console.log('errors', errs.slice(0, 3));
} finally {
  b.close();
}
