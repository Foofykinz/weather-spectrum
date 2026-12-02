// The visual QA set: every image the browser tests keep (templates and their
// customized parts in each shape, map panels, forecasts, warnings on radar,
// video frames from render parity), laid out as labeled contact sheets to
// look over by eye. Pairs named "<x>-template.png" and "<x>.png" sit side by
// side (the template, then its parts).
// node scripts/e2e/visual-qa.mjs <images dir> [<more dirs>...] --out <dir>
import { launch } from './cdp.mjs';
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const oi = args.indexOf('--out');
const out = oi >= 0 ? args[oi + 1] : 'visual-qa';
const dirs = args.filter((a, i) => a !== '--out' && i !== oi + 1);
mkdirSync(out, { recursive: true });
const files = dirs.flatMap((d) => readdirSync(d).filter((f) => f.endsWith('.png') && !f.startsWith('qa-sheet')).map((f) => join(d, f))).sort();
// Pairs first, each as [template, parts]; then the rest one by one.
const tiles = [];
const used = new Set();
for (const f of files) {
  if (!f.endsWith('-template.png')) continue;
  const parts = f.replace(/-template\.png$/, '.png');
  if (files.includes(parts)) {
    tiles.push([f, parts]);
    used.add(f).add(parts);
  }
}
for (const f of files) if (!used.has(f)) tiles.push([f]);

const PER = 8; // tiles a sheet
const b = await launch({ profile: join(out, 'profile'), port: 9441 });
try {
  await b.goto('about:blank');
  let n = 0;
  for (let i = 0; i < tiles.length; i += PER) {
    const group = tiles.slice(i, i + PER).map((t) => t.map((f) => ({ name: f.split(/[\\/]/).pop(), data: readFileSync(f).toString('base64') })));
    const png = await b.eval(`(async () => {
      const group = ${JSON.stringify(group)};
      const load = (d) => new Promise((r) => { const im = new Image(); im.onload = () => r(im); im.onerror = () => r(null); im.src = 'data:image/png;base64,' + d; });
      const H = 300, pad = 16, label = 22;
      const cells = [];
      for (const t of group) {
        const ims = await Promise.all(t.map((x) => load(x.data)));
        const w = ims.reduce((s, im) => s + (im ? (im.width / im.height) * H : H) + 6, 0);
        cells.push({ t, ims, w });
      }
      const W = 1800;
      const rows = [];
      let row = [], rw = 0;
      for (const c of cells) {
        if (rw + c.w + pad > W && row.length) { rows.push(row); row = []; rw = 0; }
        row.push(c); rw += c.w + pad;
      }
      if (row.length) rows.push(row);
      const c = document.createElement('canvas');
      c.width = W; c.height = rows.length * (H + label + pad) + pad;
      const g = c.getContext('2d');
      g.fillStyle = '#334155'; g.fillRect(0, 0, c.width, c.height);
      // A checkerboard under each picture shows transparency.
      rows.forEach((r, ri) => {
        let x = pad;
        const y = pad + ri * (H + label + pad);
        for (const cell of r) {
          g.fillStyle = '#e2e8f0'; g.font = '600 15px sans-serif';
          g.fillText(cell.t.map((q) => q.name).join('  |  ').slice(0, 90), x, y + 15);
          for (const im of cell.ims) {
            const w = im ? (im.width / im.height) * H : H;
            for (let cy = 0; cy < H; cy += 16) for (let cx = 0; cx < w; cx += 16) { g.fillStyle = ((cx + cy) / 16) % 2 ? '#94a3b8' : '#cbd5e1'; g.fillRect(x + cx, y + label + cy, Math.min(16, w - cx), Math.min(16, H - cy)); }
            if (im) g.drawImage(im, x, y + label, w, H);
            x += w + 6;
          }
          x += pad;
        }
      });
      return c.toDataURL('image/png').split(',')[1];
    })()`);
    writeFileSync(join(out, `qa-sheet-${String(++n).padStart(2, '0')}.png`), Buffer.from(png, 'base64'));
  }
  console.log(`${tiles.length} images or pairs on ${n} sheets in ${out}`);
} finally {
  b.close();
}
