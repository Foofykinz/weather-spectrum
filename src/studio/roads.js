// Roads on Studio's close-up maps: interstates, US routes and state routes
// (US Census TIGER/Line, built by scripts/build-roads.mjs), with route
// shields. They appear as the map zooms in, so the national view stays
// clean, and sit under the weather data so its colors are never covered.

// The zoom (map pixels per degree) each kind of road appears from.
export const ROAD_K = { I: 60, F: 150, U: 150, S: 600 };
const LEVEL_SIZE = { lo: 4, hi: 1 };
const levelFor = (k) => (k >= ROAD_K.S ? 'hi' : 'lo');
const RAD = Math.PI / 180;
const mercY = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2)) / RAD;
const latOf = (y) => Math.atan(Math.sinh(y * RAD)) / RAD;

let index = null;
let indexLoad = null;
const cells = new Map(); // 'lo/-88_36' -> [{ kind, ref, pts: Float32Array (world x, y), box }] or a Promise
function loadIndex() {
  indexLoad ||= fetch('/data/roads/index.json')
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => {
      index = j ? { lo: new Set(j.lo), hi: new Set(j.hi) } : { lo: new Set(), hi: new Set() };
    })
    .catch(() => {
      index = { lo: new Set(), hi: new Set() };
    });
  return indexLoad;
}
function loadCell(id) {
  if (!cells.has(id)) {
    cells.set(
      id,
      fetch(`/data/roads/${id}.json`)
        .then((r) => (r.ok ? r.json() : []))
        .then((list) => {
          const out = list.map(([kind, ref, x0, y0, ...d]) => {
            const n = d.length / 2 + 1;
            const pts = new Float32Array(n * 2);
            let x = x0;
            let y = y0;
            let minX = Infinity;
            let minY = Infinity;
            let maxX = -Infinity;
            let maxY = -Infinity;
            for (let i = 0; i < n; i++) {
              if (i) {
                x += d[(i - 1) * 2];
                y += d[(i - 1) * 2 + 1];
              }
              const wx = x / 1e4;
              const wy = mercY(y / 1e4);
              pts[i * 2] = wx;
              pts[i * 2 + 1] = wy;
              minX = Math.min(minX, wx);
              maxX = Math.max(maxX, wx);
              minY = Math.min(minY, wy);
              maxY = Math.max(maxY, wy);
            }
            return { kind, ref, pts, box: [minX, minY, maxX, maxY] };
          });
          cells.set(id, out);
          return out;
        })
        .catch(() => {
          cells.set(id, []);
          return [];
        })
    );
  }
  return cells.get(id);
}
// The squares a view needs (with a one-square margin: a road is filed where it starts).
function cellIds(cam, w, h) {
  if (!index) return [];
  const level = levelFor(cam.k);
  const size = LEVEL_SIZE[level];
  const x0 = cam.cx - w / 2 / cam.k;
  const x1 = cam.cx + w / 2 / cam.k;
  const lat0 = latOf(cam.cy - h / 2 / cam.k);
  const lat1 = latOf(cam.cy + h / 2 / cam.k);
  const ids = [];
  for (let gx = Math.floor(x0 / size) * size - size; gx <= x1 + size; gx += size)
    for (let gy = Math.floor(lat0 / size) * size - size; gy <= lat1 + size; gy += size) {
      const key = `${gx}_${gy}`;
      if (index[level].has(key)) ids.push(`${level}/${key}`);
    }
  return ids;
}
const visible = (cam) => cam.k >= ROAD_K.I;
// The roads for a view that are here now (and asks for the rest: their
// downloads are in out.waiting, so the preview can redraw when they land).
export function roadsFor(cam, w, h) {
  const out = [];
  out.waiting = [];
  if (!visible(cam)) return out;
  if (!index) {
    out.waiting.push(loadIndex());
    return out;
  }
  for (const id of cellIds(cam, w, h)) {
    const c = loadCell(id);
    if (Array.isArray(c)) out.push(c);
    else out.waiting.push(c);
  }
  return out;
}
// Downloads the roads these cameras will show (before a video is made).
export async function preloadRoads(cams, w, h) {
  if (!cams.some(visible)) return;
  await loadIndex();
  await Promise.all([...new Set(cams.filter(visible).flatMap((c) => cellIds(c, w, h)))].map(loadCell));
}
export const roadsWanted = (cams) => cams.some(visible);

// ---------- drawing
const STYLE = {
  // [casing width, line width, color]
  S: [3.2, 1.6, 'rgba(226,232,240,0.75)'],
  F: [4.6, 2.6, '#efe6cf'],
  U: [4.6, 2.6, '#efe6cf'],
  I: [6.4, 3.6, '#6f9bff'],
};
const fadeIn = (k, from) => Math.max(0, Math.min(1, (k - from) / (from * 0.35)));

// Road lines (under the weather data). px: world -> map pixels.
// kinds: a Set of the kinds to draw ('I', 'F', 'U', 'S'); null = all.
export function drawRoadLines(ctx, cam, cellsHere, px, w, h, kinds = null) {
  const vx0 = cam.cx - w / 2 / cam.k;
  const vx1 = cam.cx + w / 2 / cam.k;
  const vy0 = cam.cy - h / 2 / cam.k;
  const vy1 = cam.cy + h / 2 / cam.k;
  for (const kind of ['S', 'F', 'U', 'I']) {
    if (kinds && !kinds.has(kind)) continue;
    const a = fadeIn(cam.k, ROAD_K[kind]);
    if (a <= 0) continue;
    const [cw, lw, color] = STYLE[kind];
    const path = new Path2D();
    for (const list of cellsHere)
      for (const r of list) {
        if (r.kind !== kind) continue;
        const [bx0, by0, bx1, by1] = r.box;
        if (bx1 < vx0 || bx0 > vx1 || by1 < vy0 || by0 > vy1) continue;
        const p = r.pts;
        for (let i = 0; i < p.length; i += 2) {
          const [x, y] = px([p[i], p[i + 1]]);
          if (i) path.lineTo(x, y);
          else path.moveTo(x, y);
        }
      }
    ctx.save();
    ctx.globalAlpha = a;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(8,12,22,0.55)';
    ctx.lineWidth = cw;
    ctx.stroke(path);
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.stroke(path);
    ctx.restore();
  }
}

// Route shields: at most one per route in each square of the map (GAP
// pixels across), at the road point nearest the square's middle, kept off
// the labels already drawn (avoid: [{ x0, y0, x1, y1 }] in map pixels) and
// off each other. Interstates first, then US routes, then state routes.
const GAP = { I: 340, U: 420, S: 520 };
export function drawShields(ctx, cam, cellsHere, px, w, h, avoid = [], kinds = null) {
  const taken = avoid.slice();
  const hits = (b) => taken.some((t) => b.x0 < t.x1 && b.x1 > t.x0 && b.y0 < t.y1 && b.y1 > t.y0);
  const vx0 = cam.cx - w / 2 / cam.k;
  const vx1 = cam.cx + w / 2 / cam.k;
  const vy0 = cam.cy - h / 2 / cam.k;
  const vy1 = cam.cy + h / 2 / cam.k;
  for (const kind of ['I', 'U', 'S']) {
    if (kinds && !kinds.has(kind)) continue;
    const a = fadeIn(cam.k, ROAD_K[kind] * 1.15);
    if (a <= 0) continue;
    const gap = GAP[kind];
    // The best spot for each route in each square: [route, cell] -> { x, y, d }.
    const best = new Map();
    for (const list of cellsHere)
      for (const r of list) {
        if (r.kind !== kind || !r.ref) continue;
        const [bx0, by0, bx1, by1] = r.box;
        if (bx1 < vx0 || bx0 > vx1 || by1 < vy0 || by0 > vy1) continue;
        const p = r.pts;
        for (let i = 0; i < p.length; i += 2) {
          const [x, y] = px([p[i], p[i + 1]]);
          if (x < 34 || y < 34 || x > w - 34 || y > h - 34) continue;
          const cx = Math.floor(x / gap);
          const cy = Math.floor(y / gap);
          const d = Math.hypot(x - (cx + 0.5) * gap, y - (cy + 0.5) * gap);
          const key = `${r.ref}|${cx}|${cy}`;
          const cur = best.get(key);
          if (!cur || d < cur.d) best.set(key, { ref: r.ref, x, y, d });
        }
      }
    // Nearest the middles first, so the steadiest spots win.
    for (const s of [...best.values()].sort((m, n) => m.d - n.d)) {
      const size = shieldSize(kind, s.ref);
      const b = { x0: s.x - size.w / 2 - 5, y0: s.y - size.h / 2 - 5, x1: s.x + size.w / 2 + 5, y1: s.y + size.h / 2 + 5 };
      if (hits(b)) continue;
      ctx.save();
      ctx.globalAlpha = a;
      drawShield(ctx, kind, s.ref, s.x, s.y, size);
      ctx.restore();
      taken.push(b);
    }
  }
}

const shieldSize = (kind, ref) => {
  const n = String(ref).replace(/ (Alt|Byp|Bus)$/i, '').length;
  if (kind === 'I') return { w: n > 2 ? 40 : 34, h: 34 };
  if (kind === 'U') return { w: n > 2 ? 38 : 32, h: 32 };
  return { w: Math.max(30, 14 + n * 9), h: 24 };
};
function drawShield(ctx, kind, ref, x, y, { w, h }) {
  const num = String(ref).replace(/ (Alt|Byp|Bus)$/i, '');
  const l = x - w / 2;
  const t = y - h / 2;
  ctx.lineJoin = 'round';
  if (kind === 'I') {
    // The interstate shield: blue, with a red band across the top.
    const shape = new Path2D();
    shape.moveTo(l, t + 3);
    shape.quadraticCurveTo(x, t - 2, l + w, t + 3);
    shape.lineTo(l + w, t + h * 0.45);
    shape.quadraticCurveTo(l + w, t + h * 0.85, x, t + h);
    shape.quadraticCurveTo(l, t + h * 0.85, l, t + h * 0.45);
    shape.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.stroke(shape);
    ctx.fillStyle = '#1c4fb8';
    ctx.fill(shape);
    ctx.save();
    ctx.clip(shape);
    ctx.fillStyle = '#c8102e';
    ctx.fillRect(l, t - 2, w, h * 0.27);
    ctx.restore();
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${num.length > 2 ? 13 : 15}px Inter, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(num, x, t + h * 0.6);
    return;
  }
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = 'rgba(8,12,22,0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  if (kind === 'U') {
    // The US route shield: white, black outline.
    ctx.moveTo(l + 2, t + 2);
    ctx.lineTo(l + w - 2, t + 2);
    ctx.lineTo(l + w - 2, t + h * 0.55);
    ctx.quadraticCurveTo(l + w - 2, t + h - 2, x, t + h - 1);
    ctx.quadraticCurveTo(l + 2, t + h - 2, l + 2, t + h * 0.55);
    ctx.closePath();
  } else ctx.roundRect(l, t, w, h, h / 2); // state routes: a plain oval
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#0b1220';
  ctx.font = `800 ${num.length > 2 ? 12 : 14}px Inter, system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(num, x, kind === 'U' ? t + h * 0.46 : y + 1);
}
