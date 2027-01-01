// The map under The onion command center's posts, drawn to match Alex's: bright satellite land,
// near-black water, heavy black borders, official colors over the ground, city names above their
// dots and state abbreviations in dark tags. One renderer per canvas, nothing shared with Studio's
// (whose maps dim everything outside the US). Everything is drawn in frame pixels.
//
// Memory: map tiles kept up to MAX_TILES (each about 256 KB decoded), least recently used let go;
// the drawn map is one canvas of the picture's size plus one for the weather. dispose() drops them.

import { AP_STATE, LABEL_AT, SMALL_STATES } from '../canvas';
import { lonLatToWorld, worldToFrame } from '../projection.js';
import { fetchBuffered } from '../../utils/fetchTimeout.js';
import { hatchFor } from '../hatch.js';
import { irUrl } from './data.js';
import { boundsOf, ringArea, unitOf } from './model.js';

const USGS = 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}';
const MAX_TILES = 160;
const TILE_MS = 20000;
export const MAP_FONT = '"Barlow"';

// Outlines and place names: read once, for every map on the page.
let shapesP = null;
const json = (url) =>
  fetchBuffered(url).then((r) => {
    if (!r.ok) throw new Error(`${url} returned ${r.status}`);
    return r.json();
  });
const undelta = (e) => {
  const out = [];
  let x = 0;
  let y = 0;
  for (let i = 0; i < e.length; i += 2) {
    x += e[i];
    y += e[i + 1];
    out.push(lonLatToWorld([x / 100, y / 100]));
  }
  return out;
};
const withBounds = (r) => ({ r, b: boundsOf([r]) });
export function loadShapes() {
  shapesP ||= Promise.all([json('/data/states.json'), json('/data/world-lines.json'), json('/data/cities.json')])
    .then(([states, world, cities]) => {
      const us = Object.entries(states).map(([code, rings]) => ({ code, rings: rings.map((r) => withBounds(r.map(lonLatToWorld))) }));
      const land = world.land.map((e) => withBounds(undelta(e)));
      return {
        us,
        land,
        lines: [...land.filter((_, i) => world.whole[i]), ...world.lines.map((e) => withBounds(undelta(e)))],
        names: us.filter((s) => AP_STATE[s.code]).map((s) => {
          const big = s.rings.reduce((a, b) => (ringArea(b.r) > ringArea(a.r) ? b : a));
          return { text: AP_STATE[s.code], small: SMALL_STATES.has(s.code), at: LABEL_AT[s.code] ? lonLatToWorld(LABEL_AT[s.code]) : middle(big.r), b: big.b };
        }),
        cities: [...cities.map(([name, , lon, lat, pop]) => ({ name, pop, at: lonLatToWorld([lon, lat]) })), ...world.places.map(([name, lon, lat, pop]) => ({ name, pop, at: lonLatToWorld([lon, lat]) }))].sort((a, b) => b.pop - a.pop),
      };
    })
    .catch((err) => {
      shapesP = null; // tried again next time
      throw err;
    });
  return shapesP;
}
function middle(r) {
  let a = 0;
  let x = 0;
  let y = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const c = r[j][0] * r[i][1] - r[i][0] * r[j][1];
    a += c;
    x += (r[j][0] + r[i][0]) * c;
    y += (r[j][1] + r[i][1]) * c;
  }
  return [x / (3 * a), y / (3 * a)];
}

// Alex's hatching: short heavy slashes for SPC's first intensity group; the closer patterns of the
// second and third stay SPC's (hatch.js), so the groups never look alike.
const slashes = new Map();
function slashesFor(u) {
  const s = Math.max(10, Math.round(26 * u));
  if (!slashes.has(s)) {
    if (slashes.size > 6) slashes.clear();
    const c = document.createElement('canvas');
    c.width = c.height = s;
    const g = c.getContext('2d');
    g.strokeStyle = 'rgba(0,0,0,0.85)';
    g.lineWidth = Math.max(1.5, s * 0.095);
    g.beginPath();
    g.moveTo(s * 0.12, s * 0.72);
    g.lineTo(s * 0.62, s * 0.3);
    g.stroke();
    slashes.set(s, g.createPattern(c, 'repeat'));
  }
  return slashes.get(s);
}

export function createOnionMap(onChange = () => {}) {
  const tiles = new Map(); // url -> { img, done, failed, end }
  const canvasOf = () => {
    const c = document.createElement('canvas');
    return { c, ctx: c.getContext('2d') };
  };
  const main = canvasOf();
  const over = canvasOf();
  let shapes = null;
  let shapesError = null;
  let drawnKey = null;
  let gone = false;
  let soon = 0;
  let wanted = new Set(); // the tiles the last picture needs
  const changed = () => {
    if (gone || soon) return;
    soon = requestAnimationFrame(() => {
      soon = 0;
      drawnKey = null;
      onChange();
    });
  };
  const readShapes = () =>
    loadShapes()
      .then((s) => {
        shapes = s;
        shapesError = null;
      })
      .catch((e) => (shapesError = e.message))
      .finally(changed);
  readShapes();

  function tile(url) {
    let t = tiles.get(url);
    if (t) {
      tiles.delete(url);
      tiles.set(url, t);
      return t;
    }
    t = { img: null, done: false, failed: false };
    const img = new Image();
    const end = (ok) => {
      clearTimeout(timer);
      img.onload = img.onerror = null;
      t.done = true;
      t.failed = !ok;
      if (ok) t.img = img;
      changed();
    };
    const timer = setTimeout(() => {
      end(false);
      img.src = '';
    }, TILE_MS);
    t.stop = () => {
      clearTimeout(timer);
      img.onload = img.onerror = null;
      if (!t.done) img.src = '';
    };
    img.crossOrigin = 'anonymous';
    img.onload = () => end(true);
    img.onerror = () => end(false);
    img.src = url;
    tiles.set(url, t);
    return t;
  }
  function trim() {
    for (const [url, t] of tiles) {
      if (tiles.size <= MAX_TILES) break;
      if (wanted.has(url)) continue;
      t.stop();
      tiles.delete(url);
    }
  }

  function paintTiles(ctx, cam, M, template, maxZoom) {
    const z = Math.max(2, Math.min(maxZoom, Math.ceil(Math.log2((cam.k * 360) / 256) - 0.25)));
    wanted = new Set();
    const level = (zz, load) => {
      const n = 2 ** zz;
      const size = 360 / n;
      const x0 = Math.floor((cam.cx - M.w / 2 / cam.k + 180) / size);
      const x1 = Math.floor((cam.cx + M.w / 2 / cam.k + 180) / size);
      const y0 = Math.max(0, Math.floor((180 - (cam.cy + M.h / 2 / cam.k)) / size));
      const y1 = Math.min(n - 1, Math.floor((180 - (cam.cy - M.h / 2 / cam.k)) / size));
      for (let x = x0; x <= x1; x++)
        for (let y = y0; y <= y1; y++) {
          const url = template.replace('{z}', zz).replace('{y}', y).replace('{x}', ((x % n) + n) % n);
          if (load) wanted.add(url);
          const t = load ? tile(url) : tiles.get(url);
          if (!t?.img) continue;
          const [px, py] = worldToFrame([x * size - 180, 180 - y * size], cam, M);
          ctx.drawImage(t.img, px, py, size * cam.k + 0.6, size * cam.k + 0.6);
        }
    };
    for (const up of [3, 2, 1]) if (z - up >= 2) level(z - up, false); // what's already here, under the sharp ones
    level(z, true);
    trim();
  }

  const trace = (ctx, r, cam, M, close = true) => {
    for (let i = 0; i < r.length; i++) {
      const x = M.w / 2 + (r[i][0] - cam.cx) * cam.k;
      const y = M.h / 2 - (r[i][1] - cam.cy) * cam.k;
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    if (close) ctx.closePath();
  };

  function paint(post, scene, size, cam) {
    const M = { x: 0, y: 0, w: size.w, h: size.h };
    const u = unitOf(size);
    for (const l of [main, over])
      if (l.c.width !== size.w || l.c.height !== size.h) {
        l.c.width = size.w;
        l.c.height = size.h;
      }
    const ctx = main.ctx;
    const ir = post.map.base === 'infrared';
    ctx.globalAlpha = 1;
    ctx.fillStyle = ir ? '#3a3a3a' : '#060b16';
    ctx.fillRect(0, 0, M.w, M.h);
    if (ir) {
      wanted = new Set();
      if (scene.satTime) paintTiles(ctx, cam, M, irUrl(scene.satTime), 6);
    } else {
      paintTiles(ctx, cam, M, USGS, 11);
      // The land brighter and richer than the USGS's own, as in Alex's posts (a picture under the
      // weather, not data): the image laid over itself, once to lift it, once for contrast.
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = 0.5;
      ctx.drawImage(main.c, 0, 0);
      ctx.globalCompositeOperation = 'overlay';
      ctx.globalAlpha = 0.4;
      ctx.drawImage(main.c, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }
    if (!shapes) return;
    const view = { x0: cam.cx - M.w / 2 / cam.k, x1: cam.cx + M.w / 2 / cam.k, y0: cam.cy - M.h / 2 / cam.k, y1: cam.cy + M.h / 2 / cam.k };
    const seen = ({ b }) => b.x1 > view.x0 && b.x0 < view.x1 && b.y1 > view.y0 && b.y0 < view.y1;
    const o = over.ctx;
    if (!ir) {
      // The water: near-black, everywhere that isn't land.
      o.globalCompositeOperation = 'source-over';
      o.globalAlpha = 1;
      o.clearRect(0, 0, M.w, M.h);
      o.fillStyle = 'rgb(3,8,20)';
      o.fillRect(0, 0, M.w, M.h);
      o.globalCompositeOperation = 'destination-out';
      o.fillStyle = '#000';
      o.strokeStyle = '#000';
      o.lineWidth = 2;
      for (const s of [...shapes.land, ...shapes.us.flatMap((x) => x.rings)]) {
        if (!seen(s)) continue;
        o.beginPath();
        trace(o, s.r, cam, M);
        o.fill();
        o.stroke(); // (no hairline of water between neighbors)
      }
      o.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 0.8;
      ctx.drawImage(over.c, 0, 0);
      ctx.globalAlpha = 1;
    }
    // The weather: each level in its exact official color over the one below, then the whole
    // layer a little see-through, so overlapping areas never mix into a color that isn't official.
    const fillAll = (areas, colorOf, alpha) => {
      o.globalAlpha = 1;
      o.clearRect(0, 0, M.w, M.h);
      for (const a of areas) {
        const fill = colorOf(a);
        if (!fill) continue;
        o.fillStyle = fill;
        if (a.pieces) {
          // (Alert zones: separate pieces that may overlap, each filled whole.)
          for (const r of a.rings) {
            o.beginPath();
            trace(o, r, cam, M);
            o.fill();
          }
        } else {
          o.beginPath();
          for (const r of a.rings) trace(o, r, cam, M);
          o.fill('evenodd');
        }
      }
      ctx.globalAlpha = alpha;
      ctx.drawImage(over.c, 0, 0);
      ctx.globalAlpha = 1;
    };
    ctx.lineJoin = 'round';
    for (const ev of [...post.map.alerts].reverse()) {
      const A = scene.alerts?.[ev];
      if (!A) continue;
      fillAll(A.areas.map((a) => ({ ...a, pieces: true })), () => A.color, 0.8);
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 1.4 * u;
      for (const a of A.areas)
        for (const r of a.rings) {
          ctx.beginPath();
          trace(ctx, r, cam, M);
          ctx.stroke();
        }
    }
    if (post.map.spc && scene.spc?.areas?.length) {
      const S = scene.spc;
      fillAll(S.areas, (a) => a.fill, 0.84);
      for (const a of S.areas) {
        ctx.beginPath();
        for (const r of a.rings) trace(ctx, r, cam, M);
        if (a.hatch) {
          ctx.fillStyle = a.hatch === 1 ? slashesFor(u) : hatchFor(a.hatch, 'bold');
          ctx.fill('evenodd');
        }
        ctx.strokeStyle = a.stroke;
        ctx.lineWidth = (a.hatch ? 3 : 5) * u;
        ctx.stroke();
      }
    }
    // Borders and coasts, over the weather as in Alex's posts.
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = (ir ? 3.4 : 3.6) * u;
    for (const s of shapes.lines) {
      if (!seen(s)) continue;
      ctx.beginPath();
      trace(ctx, s.r, cam, M, false);
      ctx.stroke();
    }
    ctx.lineWidth = (ir ? 2.4 : 3.6) * u;
    for (const s of shapes.us)
      for (const r of s.rings) {
        if (!seen(r)) continue;
        ctx.beginPath();
        trace(ctx, r.r, cam, M);
        ctx.stroke();
      }
    if (post.map.nhc && scene.nhc?.show)
      for (const a of scene.nhc.areas) {
        ctx.beginPath();
        for (const r of a.rings) trace(ctx, r, cam, M);
        ctx.strokeStyle = a.color;
        ctx.lineWidth = 7 * u;
        ctx.stroke();
      }
  }

  // Names, drawn on the picture itself each time (they keep out from under the boxes, which move).
  function names(ctx, cam, size, keepOut) {
    if (!shapes) return;
    const M = { x: 0, y: 0, w: size.w, h: size.h };
    const u = unitOf(size);
    const placed = [...keepOut];
    const free = (r, pad = 0) => !placed.some((o) => r.x - pad < o.x + o.w && o.x < r.x + r.w + pad && r.y - pad < o.y + o.h && o.y < r.y + r.h + pad);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    // States first: fewer, and they say where you are.
    const sp = 27 * u;
    ctx.font = `800 ${Math.round(sp)}px ${MAP_FONT}, system-ui, sans-serif`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${(2 * u).toFixed(1)}px`;
    for (const s of shapes.names) {
      const wide = (s.b.x1 - s.b.x0) * cam.k;
      const w = ctx.measureText(s.text).width + 10 * u;
      if (wide < w * (s.small ? 1.6 : 1.1)) continue;
      const [x, y] = worldToFrame(s.at, cam, M);
      const r = { x: x - w / 2, y: y - sp * 0.58, w, h: sp * 1.12 };
      if (r.x < 4 || r.y < 4 || r.x + r.w > M.w - 4 || r.y + r.h > M.h - 4 || !free(r, 4 * u)) continue;
      placed.push(r);
      ctx.fillStyle = 'rgba(38,50,66,0.86)';
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(s.text, x + u, y + u);
    }
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    // Cities, biggest first, with room between them.
    const cp = 32 * u;
    ctx.font = `500 ${Math.round(cp)}px ${MAP_FONT}, system-ui, sans-serif`;
    let n = 0;
    const passed = []; // bigger cities that had no room: their suburbs aren't named in their place
    const most = Math.round(16 * Math.max(1, (size.w * size.h) / (1080 * 1220)));
    for (const c of shapes.cities) {
      if (n >= most) break;
      const [x, y] = worldToFrame(c.at, cam, M);
      if (x < 0 || y < cp || x > M.w || y > M.h - 8) continue;
      const w = ctx.measureText(c.name).width;
      const r = { x: x - w / 2, y: y - cp * 1.35, w, h: cp * 1.7 };
      if (passed.some(([px, py]) => Math.hypot(px - x, py - y) < 95 * u)) continue;
      if (r.x < 6 || r.x + r.w > M.w - 6 || !free(r, 6 * u)) {
        passed.push([x, y]);
        continue;
      }
      // (Breathing room from other cities, not only no overlap.)
      placed.push({ x: r.x - 26 * u, y: r.y - 16 * u, w: r.w + 52 * u, h: r.h + 32 * u });
      n++;
      ctx.beginPath();
      ctx.arc(x, y, 7.5 * u, 0, Math.PI * 2);
      ctx.fillStyle = '#b9c0cf';
      ctx.fill();
      ctx.lineWidth = 3.5 * u;
      ctx.strokeStyle = '#39435a';
      ctx.stroke();
      ctx.lineWidth = 5 * u;
      ctx.strokeStyle = 'rgba(28,36,52,0.85)';
      ctx.strokeText(c.name, x, y - cp * 0.82);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(c.name, x, y - cp * 0.82);
    }
    ctx.restore();
  }

  return {
    // The map into ctx (frame pixels). sceneKey: changes when the weather does.
    draw(ctx, post, scene, sceneKey, size, cam, keepOut) {
      const key = `${sceneKey}|${JSON.stringify(post.map)}|${size.w}x${size.h}|${cam.cx.toFixed(5)}|${cam.cy.toFixed(5)}|${cam.k.toFixed(4)}`;
      if (key !== drawnKey) {
        paint(post, scene, size, cam);
        drawnKey = key;
      }
      ctx.drawImage(main.c, 0, 0);
      if (post.map.labels) names(ctx, cam, size, keepOut);
    },
    // What the picture is still waiting for, and what didn't come.
    state() {
      const list = [...wanted].map((url) => tiles.get(url));
      return { loading: (!shapes && !shapesError) || list.some((t) => t && !t.done), missing: list.filter((t) => t?.failed).length, outlines: shapesError };
    },
    // Tries again for what didn't come.
    retry() {
      for (const [url, t] of tiles) if (t.failed) tiles.delete(url);
      if (shapesError) {
        shapesError = null;
        readShapes();
      }
      changed();
    },
    dispose() {
      gone = true;
      cancelAnimationFrame(soon);
      for (const t of tiles.values()) t.stop();
      tiles.clear();
      for (const l of [main, over]) l.c.width = l.c.height = 0;
    },
  };
}
