// The onion command center (docs/onion-command-center.md), in headless Chrome: the code, the home
// page, each post, moving and retyping things, saving, and a phone. SPC's outlooks are its real
// archived ones for the days of Alex's own posts (scripts/fixtures/onion) with the page's clock set
// to that day; the map picture comes from USGS, so this suite needs the internet.
//
//   node scripts/e2e/onion.mjs <scratch>     BASE: the site (default http://127.0.0.1:5199)
// The onion Worker is answered here (its own tests: onion-worker/test); REAL_WORKER=<code> uses the
// one the site was started with instead.
import { launch } from './cdp.mjs';
import { mkdirSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const OUT = process.argv[2] || 'tmp-e2e';
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
const REAL = process.env.REAL_WORKER || '';
const CODE = REAL || 'test code';
mkdirSync(OUT, { recursive: true });
let pass = 0;
let fail = 0;
const ok = (name, cond, extra = '') => {
  cond ? pass++ : fail++;
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${!cond && extra ? ` (${extra})` : ''}`);
};
const fx = (f) => readFileSync(new URL(`../fixtures/onion/${f}`, import.meta.url), 'utf8');
const EMPTY = '{"type":"FeatureCollection","features":[]}';

async function open({ day = null, mobile = false, port, nhcFresh = false, dead = [], alerts = null }) {
  const profile = `${OUT}/profile-onion-${port}`;
  rmSync(profile, { recursive: true, force: true });
  const b = await launch({ profile, port, mobile, home: true, width: 1400, height: 950 });
  if (day) {
    const at = Date.parse(day.at);
    // The page's clock: that day, running.
    await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { const D = Date, off = ${at} - D.now(); class F extends D { constructor(...a) { if (a.length) super(...a); else super(D.now() + off); } static now() { return D.now() + off; } } window.Date = F; })()` });
  }
  let rejectPass = false;
  let boxDown = false;
  const sent = [];
  b.on((m) => {
    if (m.method !== 'Fetch.requestPaused') return;
    const { requestId, request } = m.params;
    const url = request.url;
    const answer = (body, code = 200) => b.send('Fetch.fulfillRequest', { requestId, responseCode: code, responseHeaders: [{ name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Access-Control-Allow-Headers', value: '*' }, { name: 'Content-Type', value: 'application/json' }], body: Buffer.from(body).toString('base64') }).catch(() => {});
    const go = () => b.send('Fetch.continueRequest', { requestId }).catch(() => {});
    if (dead.some((d) => url.includes(d))) return answer('{}', 500);
    if (!REAL && /\/enter$/.test(url)) {
      if (request.method === 'OPTIONS') return answer('');
      return JSON.parse(request.postData || '{}').code === CODE ? answer(JSON.stringify({ token: 'v1.a.b', expires: Date.now() + 9e10 })) : answer('{"error":"That code isn\'t right."}', 401);
    }
    if (!REAL && /:8790\/check$|onion.*\/check$/.test(url)) return request.method === 'OPTIONS' ? answer('') : rejectPass ? answer('{}', 401) : answer(JSON.stringify({ expires: Date.now() + 9e10 }));
    if (!REAL && /\/suggestions$/.test(url)) {
      if (request.method === 'OPTIONS') return answer('');
      if (boxDown) return answer('{"error":"The suggestion box isn\'t answering. Try again in a minute."}', 503);
      if (request.method === 'GET') return answer(JSON.stringify({ suggestions: [{ id: 'old-one-1', text: 'Bigger arrows', at: Date.now() - 2e8, status: 'done', reply: 'Added under Arrows, More.' }] }));
      const s = JSON.parse(request.postData);
      sent.push(s);
      return answer(JSON.stringify({ id: s.id, text: s.text, at: Date.now(), status: 'new', reply: null }), 201);
    }
    const spc = /day(\d)otlk_(\w+)\.lyr\.geojson/.exec(url);
    if (day && spc) {
      const file = spc[1] === '1' ? { torn: 1, cigtorn: 1, wind: 1, cigwind: 1 }[spc[2]] : 0;
      return answer(file ? fx(`day1otlk_${day.spc}_${spc[2]}.lyr.geojson`) : EMPTY);
    }
    if (url.includes('NHC_tropical_weather')) {
      const j = JSON.parse(fx('nhc-20261228-1504.geojson'));
      if (nhcFresh) {
        // A MADE-UP area the size of an ordinary one, as if issued now at 10% (to check the
        // drawing: the real one saved here had shrunk to a dot as it was dropped).
        const s = new Date((day ? Date.parse(day.at) : Date.now()) - 36e5).toISOString().replace(/\D/g, '').slice(0, 12);
        const ring = Array.from({ length: 49 }, (_, i) => {
          const q = (i / 24) * Math.PI;
          const [p, r] = [8.5 * Math.cos(q), 5 * Math.sin(q)];
          return [-47 + p * 0.72 + r * 0.69, 27 - p * 0.69 + r * 0.72];
        });
        for (const f of j.features) {
          Object.assign(f.properties, { prob7day: '10%', risk7day: 'Low', idp_source: `gtwo_polygons_${s}` });
          f.geometry = { type: 'Polygon', coordinates: [ring] };
        }
      }
      return answer(JSON.stringify(j));
    }
    if (alerts && url.includes('/alerts/active')) return answer(alerts);
    return go();
  });
  await b.send('Fetch.enable', { patterns: [{ urlPattern: '*otlk*' }, { urlPattern: '*NHC_tropical*' }, { urlPattern: '*/enter' }, { urlPattern: '*/check' }, ...(REAL ? [] : [{ urlPattern: '*/suggestions' }]), { urlPattern: '*/alerts/active*' }, ...dead.map((d) => ({ urlPattern: `*${d}*` }))] });
  b.boxDown = (v) => (boxDown = v);
  b.sent = sent;
  b.rejectPass = () => (rejectPass = true);
  b.type = (sel, text) => b.eval(`(() => { const x = document.querySelector(${JSON.stringify(sel)}); const p = x.tagName === 'TEXTAREA' ? HTMLTextAreaElement : HTMLInputElement; Object.getOwnPropertyDescriptor(p.prototype, 'value').set.call(x, ${JSON.stringify(text)}); x.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  b.tap = (t, within = 'body') => b.eval(`(() => { const x = [...document.querySelectorAll(${JSON.stringify(`${within} button`)})].find((e) => (e.textContent.trim() === ${JSON.stringify(t)} || e.getAttribute('aria-label') === ${JSON.stringify(t)}) && !e.disabled); x?.click(); return !!x; })()`);
  b.has = (sel) => b.eval(`!!document.querySelector(${JSON.stringify(sel)})`);
  b.text = (t) => b.eval(`document.body.textContent.includes(${JSON.stringify(t)})`);
  b.ready = () => b.waitFor(`!!document.querySelector('[data-onion-maker][data-ready]')`, 60000);
  b.png = async (name) => {
    const url = await b.eval(`document.querySelector('[data-onion-maker] canvas').toDataURL('image/png')`);
    writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(',')[1], 'base64'));
  };
  b.words = () => b.eval(`[...document.querySelectorAll('[data-onion-text]')].map((x) => [x.dataset.onionText, x.querySelector('textarea').value])`);
  b.enter = async () => {
    await b.goto(`${BASE}/onion`);
    await b.waitFor(`!!document.querySelector('#onion-code')`, 40000);
    await b.type('#onion-code', CODE);
    await b.tap('Enter');
    await b.waitFor(`!!document.querySelector('[data-onion-home]')`, 20000);
  };
  b.make = async (kind) => {
    await b.eval(`document.querySelector('[data-onion-kind="${kind}"]').click()`);
    await b.waitFor(`!!document.querySelector('[data-onion-maker]')`, 20000);
    await b.ready();
    await b.sleep(250);
  };
  b.crashes = () => b.errors.filter((e) => /TypeError|ReferenceError|RangeError|Maximum update/.test(String(e)));
  return b;
}
const DEC23 = { spc: '20261223_1630', at: '2026-12-23T18:00:00Z' };
const JAN1 = { spc: '20270101_1300', at: '2027-01-01T15:00:00Z' };

// (Three browsers at once, each with its own profile.)
// ---------- a computer, on December 23
const computer = async () => {
const b = await open({ day: DEC23, port: 9471, nhcFresh: true });
try {
  await b.goto(`${BASE}/onion`);
  await b.waitFor(`!!document.querySelector('#onion-code')`, 40000);
  ok('door: asks for the code, with the title, and shows nothing else', (await b.text('command center')) && !(await b.has('[data-studio-home]')));
  await b.shot(`${OUT}/door.png`);
  await b.type('#onion-code', 'wrong one');
  await b.tap('Enter');
  await b.waitFor(`document.querySelector('#onion-error').textContent.length > 0`, 15000).catch(() => {});
  ok('door: a wrong code is refused in plain words', await b.text("That code isn't right."));
  await b.type('#onion-code', CODE);
  await b.tap('Enter');
  await b.waitFor(`!!document.querySelector('[data-onion-home]')`, 20000).catch(() => {});
  ok('home: opens with the right code', await b.has('[data-onion-home]'));
  ok('home: the title is the page heading', (await b.eval(`document.querySelector('h1').textContent.trim()`)) === 'The onion command center');
  ok('home: five posts to make', (await b.eval(`document.querySelectorAll('[data-onion-kind]').length`)) === 5);
  ok("home: everything on Studio's own home page is there", (await b.eval(`document.querySelectorAll('[data-path]').length`)) === 7 && (await b.eval(`document.querySelectorAll('[data-gallery]').length`)) >= 20);
  await b.sleep(1200);
  await b.shot(`${OUT}/home.png`);

  await b.make('tornado');
  const w = await b.words();
  ok('tornado: written from the outlook for that day', w[0][1] === "TODAY'S TORNADO THREAT\nDECEMBER 23" && w[1][1] === 'A STRONG TORNADO\nPOSSIBLE', JSON.stringify(w));
  ok('tornado: his picture size', (await b.eval(`(() => { const c = document.querySelector('[data-onion-maker] canvas'); return c.width + 'x' + c.height; })()`)) === '1080x1220');
  await b.png('post-tornado');
  await b.shot(`${OUT}/maker.png`);

  // Retype, drag a box, undo.
  await b.type('[data-onion-text="headline"] textarea', 'BIG STORMS TODAY');
  const rect = await b.eval(`(() => { const r = document.querySelector('[data-onion-maker] canvas').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })()`);
  const at = (fx_, fy) => [rect[0] + rect[2] * fx_, rect[1] + rect[3] * fy];
  await b.drag([at(0.5, 0.04), at(0.5, 0.3), at(0.5, 0.6)]);
  await b.sleep(900);
  const draft = () => b.eval(`JSON.parse(localStorage.getItem('ws.onion.draft')).post`);
  const moved = (await draft()).texts[0];
  ok('words: retyped and dragged', moved.text === 'BIG STORMS TODAY' && moved.y > 0.5, JSON.stringify(moved));
  await b.tap('Undo');
  await b.sleep(900);
  ok('undo: one drag is one step', (await draft()).texts[0].x === null && (await draft()).texts[0].text === 'BIG STORMS TODAY');
  // The map moves and zooms; what points at the weather stays on it.
  const before = (await draft()).arrows.map((a) => a.to);
  await b.drag([at(0.06, 0.88), at(0.12, 0.84), at(0.2, 0.8)]); // (the open Gulf, not a box)
  await b.tap('Zoom in');
  await b.sleep(900);
  const d2 = await draft();
  ok('map: dragged and zoomed, arrows still on the same places', !!d2.view && d2.texts.every((t) => t.x === null) && JSON.stringify(d2.arrows.map((a) => a.to)) === JSON.stringify(before));
  await b.tap('Frame the weather for me');
  // Every shape.
  await b.tap('Map');
  for (const [label, name] of [['Feed', '4x5'], ['Square', '1x1'], ['Story', '9x16'], ['Wide', '16x9']]) {
    await b.tap(label, '[data-onion-panel]');
    await b.sleep(400);
    await b.ready();
    await b.png(`post-tornado-${name}`);
  }
  await b.tap('Your usual', '[data-onion-panel]');
  await b.tap('Arrows');
  await b.tap('Add arrow');
  await b.tap('Add circle');
  await b.sleep(900);
  const d3 = await draft();
  ok('arrows and circles: added', d3.arrows.length === before.length + 1 && d3.circles.length === 1);
  await b.ready();
  await b.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: resolve(OUT) }).catch(() => {});
  await b.eval(`document.querySelector('[data-onion-save]').click()`);
  await b.waitFor(`!!document.querySelector('[data-onion-message]')`, 15000).catch(() => {});
  ok('save: says where the picture went', await b.text('Picture saved'));
  await b.eval(`document.querySelector('[data-onion-close]').click()`);
  await b.sleep(400);
  ok('home: the last post can be picked up again', await b.has('[data-onion-resume]'));
  await b.eval(`document.querySelector('[data-onion-resume]').click()`);
  await b.waitFor(`!!document.querySelector('[data-onion-maker]')`);
  await b.ready();
  ok('resume: the words kept', (await b.words())[0][1] === 'BIG STORMS TODAY');
  await b.eval(`document.querySelector('[data-onion-close]').click()`);
  await b.sleep(300);

  await b.make('tropical');
  const t = await b.words();
  ok('tropical: the Hurricane Center area, in its words', t[0][1] === 'SPECIAL TROPICAL\nOUTLOOK' && t[1]?.[1] === 'Low: 10% Chance Of Development', JSON.stringify(t));
  ok('tropical: the area is outlined', await b.eval(`(() => { const c = document.querySelector('[data-onion-maker] canvas'); const d = c.getContext('2d').getImageData(0, 250, c.width, 600).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 150 && d[i + 1] > 130 && d[i + 2] < 70 && d[i] - d[i + 1] < 60 && d[i] >= d[i + 1]) n++; return n > 1500; })()`));
  await b.png('post-tropical');
  await b.eval(`document.querySelector('[data-onion-close]').click()`);
  await b.sleep(300);
  await b.make('blank');
  await b.png('post-blank');
  await b.eval(`document.querySelector('[data-onion-close]').click()`);
  await b.sleep(300);

  // The rest of Studio opens in the full editor, and its Home comes back to this page.
  await b.eval(`document.querySelector('[data-path="official"] button[aria-expanded]').click()`);
  await b.sleep(200);
  await b.eval(`document.querySelector('[data-path="official"] li button').click()`);
  await b.waitFor(`!!document.querySelector('[aria-label="Preview"] canvas')`, 40000).catch(() => {});
  ok('studio: its templates open in the full editor', await b.has('[aria-label="Preview"] canvas'));
  ok('computer: no errors', b.crashes().length === 0, b.crashes().slice(0, 2).join(' | '));
  b.rejectPass();
  if (!REAL) {
    await b.goto(`${BASE}/onion`);
    await b.waitFor(`!!document.querySelector('#onion-code')`, 20000).catch(() => {});
    ok('door: a changed code asks again', await b.text('The code has changed.'));
  }
} catch (e) {
  ok('computer: ran to the end', false, e.message);
  await b.shot(`${OUT}/stopped-computer.png`).catch(() => {});
}
b.close();
};

// ---------- a phone, on New Year's Day
const phone = async () => {
const b = await open({ day: JAN1, port: 9472, mobile: true });
try {
  await b.enter();
  await b.sleep(1200);
  await b.shot(`${OUT}/phone-home.png`);
  await b.make('closeup');
  const w = await b.words();
  ok('close-up: the holiday, the date and both threats', w[0][1] === "NEW YEAR'S TORNADO RISK\nJANUARY 1ST" && /^DAMAGING WINDS\n.*TORNADO/.test(w[1][1]), JSON.stringify(w));
  await b.png('post-closeup');
  await b.shot(`${OUT}/phone-maker.png`);
  ok('phone: nothing wider than the screen', await b.eval(`document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('[data-onion-maker] *')].every((x) => x.getBoundingClientRect().right <= innerWidth + 1)`));
  ok('phone: save is on the screen', await b.eval(`(() => { const r = document.querySelector('[data-onion-save]').getBoundingClientRect(); return r.bottom <= innerHeight && r.height >= 44; })()`));
  const r = await b.eval(`(() => { const r = document.querySelector('[data-onion-maker] canvas').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })()`);
  const p = (x, y) => [r[0] + r[2] * x, r[1] + r[3] * y];
  await b.touch('touchStart', [p(0.3, 0.35), p(0.6, 0.35)]);
  for (const k of [0.05, 0.1, 0.15]) await b.touch('touchMove', [p(0.3 - k, 0.35), p(0.6 + k, 0.35)]);
  await b.touch('touchEnd', []);
  await b.sleep(900);
  ok('phone: two fingers zoom the map', !!(await b.eval(`JSON.parse(localStorage.getItem('ws.onion.draft')).post.view`)));
  await b.tap('Map');
  await b.sleep(300);
  await b.shot(`${OUT}/phone-map.png`);
  await b.tap('Arrows');
  await b.sleep(200);
  await b.eval(`document.querySelector('[data-onion-arrow] [data-onion-more]').click()`);
  await b.sleep(200);
  await b.shot(`${OUT}/phone-more.png`);
  ok('phone: nothing wider than the screen with More open', await b.eval(`[...document.querySelectorAll('[data-onion-maker] *')].every((x) => x.getBoundingClientRect().right <= innerWidth + 1)`));
  await b.eval(`document.querySelector('[data-onion-close]').click()`);
  await b.sleep(300);
  await b.make('tropical');
  await b.png('post-tropical-none');
  ok("tropical: an old outlook isn't passed off as today's", (await b.text("Hurricane Center")) && (await b.words()).length === 1, JSON.stringify(await b.words()));
  await b.eval(`document.querySelector('[data-onion-close]').click()`);
  await b.sleep(300);
  await b.make('winter');
  await b.png('post-winter');
  ok('phone: no errors', b.crashes().length === 0, b.crashes().slice(0, 2).join(' | '));
} catch (e) {
  ok('phone: ran to the end', false, e.message);
  await b.shot(`${OUT}/stopped-phone.png`).catch(() => {});
}
b.close();
};

// ---------- SPC down
const spcDown = async () => {
const b = await open({ day: DEC23, port: 9473, dead: ['otlk'] });
try {
  await b.enter();
  await b.make('tornado');
  ok('SPC down: said by name, never shown as no tornado risk', (await b.has('[data-onion-trouble]')) && (await b.text('SPC tornado outlook')) && !(await b.text('SPC has no')) && (await b.words()).length === 1);
} catch (e) {
  ok('SPC down: ran to the end', false, e.message);
}
b.close();
};

// ---------- the suggestion box
const suggest = async () => {
const b = await open({ day: DEC23, port: 9475 });
try {
  await b.enter();
  if (!REAL) {
    await b.waitFor(`!!document.querySelector('[data-onion-suggestion="done"]')`, 10000).catch(() => {});
    ok('suggestions: what he asked for before, with its answer', await b.text('Added under Arrows, More.'));
    b.boxDown(true);
    await b.type('#onion-suggestion', 'Snow totals please');
    await b.sleep(100);
    await b.tap('Send suggestion');
    await b.waitFor(`document.body.textContent.includes('still here')`, 15000).catch(() => {});
    ok('suggestions: when it fails it says so and keeps the words', (await b.text("isn't answering")) && (await b.eval(`document.querySelector('#onion-suggestion').value`)) === 'Snow totals please');
    await b.goto(`${BASE}/onion`);
    await b.waitFor(`!!document.querySelector('#onion-suggestion')`, 20000);
    ok('suggestions: unsent words are still there after a reload', (await b.eval(`document.querySelector('#onion-suggestion').value`)) === 'Snow totals please');
    b.boxDown(false);
  } else await b.type('#onion-suggestion', "Snow totals please, and 'quotes' \u{1F32A}");
  await b.sleep(100);
  await b.tap('Send suggestion');
  await b.waitFor(`document.body.textContent.includes('Sent. Thank you!')`, 15000).catch(() => {});
  ok('suggestions: sent once, listed, and the box is empty again', (await b.text('Sent. Thank you!')) && (await b.has('[data-onion-suggestion="new"]')) && (await b.eval(`document.querySelector('#onion-suggestion').value`)) === '' && (REAL || b.sent.length === 1));
  await b.sleep(500);
  ok('suggestions: no old trouble left on the page', !(await b.text("isn't answering")) && (REAL || (await b.has('[data-onion-suggestion="done"]'))));
  await b.eval(`document.querySelector('[data-onion-suggest]').scrollIntoView({ block: 'center' })`);
  await b.sleep(300);
  await b.shot(`${OUT}/suggest.png`);
} catch (e) {
  ok('suggestions: ran to the end', false, e.message);
}
b.close();
};
// ---------- his own look: colors, stretching, arrows, a logo
const look = async () => {
const b = await open({ day: DEC23, port: 9474 });
try {
  await b.enter();
  await b.make('tornado');
  const draft = () => b.eval(`JSON.parse(localStorage.getItem('ws.onion.draft')).post`);
  const slide = (label, v) => b.eval(`(() => { const x = document.querySelector('[data-onion-panel] input[aria-label="${label}"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(x, String(Math.log(${v}))); x.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  // How many pixels of a color are on the picture.
  const count = (r, g, bl) => b.eval(`(() => { const c = document.querySelector('[data-onion-maker] canvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - ${r}) < 9 && Math.abs(d[i + 1] - ${g}) < 9 && Math.abs(d[i + 2] - ${bl}) < 9) n++; return n; })()`);
  const blue = await count(29, 78, 216);
  await b.eval(`document.querySelector('[data-onion-text="callout"] [data-onion-more]').click()`);
  await b.sleep(150);
  await b.tap('Box color #1d4ed8', '[data-onion-text="callout"]');
  await b.sleep(250);
  const small = await count(29, 78, 216);
  ok('look: a box in another color', blue < 100 && small > 5000, `${blue} ${small}`);
  await slide('Box height', 2);
  await b.sleep(250);
  const tall = await count(29, 78, 216);
  ok('look: a box stretches', tall > small * 1.5, `${small} ${tall}`);
  await b.tap('Letter color #fdf100', '[data-onion-text="callout"]');
  await b.tap('Arrows');
  await b.eval(`document.querySelector('[data-onion-arrow] [data-onion-more]').click()`);
  await b.sleep(150);
  const red = await count(255, 0, 0);
  await slide('Thickness', 2);
  await b.sleep(250);
  const thick = await count(255, 0, 0);
  ok('look: an arrow gets thicker', thick > red * 1.2, // (one of the two arrows)
    `${red} ${thick}`);
  await b.tap('Arrow color #38bdf8', '[data-onion-arrow]');
  await b.sleep(250);
  ok('look: an arrow in another color', (await count(56, 189, 248)) > 3000 && (await count(255, 0, 0)) < thick);
  // A see-through logo: a green disc.
  await b.tap('Photos');
  await b.sleep(150);
  const svg = `${OUT}/logo.svg`;
  writeFileSync(svg, '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"><circle cx="100" cy="100" r="95" fill="#00c864"/></svg>');
  const pickFile = async (path) => {
    const { root } = await b.send('DOM.getDocument', {});
    const { nodeId } = await b.send('DOM.querySelector', { nodeId: root.nodeId, selector: '[data-onion-file]' });
    await b.send('DOM.setFileInputFiles', { nodeId, files: [resolve(path)] });
  };
  await pickFile(svg);
  await b.waitFor(`!!document.querySelector('[data-onion-image]')`, 10000);
  await b.ready();
  await b.sleep(300);
  const logo = await count(0, 200, 100);
  ok('photos: a logo is on the picture, see-through around it', logo > 5000, `${logo}`);
  const r = await b.eval(`(() => { const r = document.querySelector('[data-onion-maker] canvas').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })()`);
  const at = (x, y) => [r[0] + r[2] * x, r[1] + r[3] * y];
  await b.drag([at(0.4, 0.5), at(0.3, 0.7), at(0.15, 0.92)]);
  await slide('Size', 0.3);
  await b.sleep(900);
  const d = await draft();
  ok('photos: dragged and resized', d.images.length === 1 && d.images[0].x < 0.35 && d.images[0].y > 0.8 && Math.abs(d.images[0].w - 0.3) < 0.01, JSON.stringify(d.images));
  await b.png('post-own-look');
  await b.shot(`${OUT}/photos.png`);
  const bad = `${OUT}/not-a-picture.png`;
  writeFileSync(bad, 'hello');
  await pickFile(bad);
  await b.waitFor(`document.body.textContent.includes("couldn't be opened")`, 10000).catch(() => {});
  ok("photos: a file that isn't a picture is refused in plain words", (await b.text("That picture couldn't be opened")) && (await draft()).images.length === 1);
  // After a reload everything is as he left it, the logo included.
  await b.goto(`${BASE}/onion`);
  await b.waitFor(`!!document.querySelector('[data-onion-resume]')`, 20000);
  await b.eval(`document.querySelector('[data-onion-resume]').click()`);
  await b.waitFor(`!!document.querySelector('[data-onion-maker]')`);
  await b.ready();
  await b.sleep(300);
  ok('look: all of it is kept after a reload', (await count(0, 200, 100)) > 1500 && (await count(56, 189, 248)) > 3000 && (await count(29, 78, 216)) > 5000);
  await b.eval(`document.querySelector('[data-onion-text="callout"] [data-onion-more]').click()`);
  await b.sleep(150);
  await b.shot(`${OUT}/more.png`);
  await b.tap('Back to your usual look', '[data-onion-text="callout"]');
  await b.sleep(250);
  ok('look: one tap back to his usual', (await count(29, 78, 216)) < 100);
  ok('look: no errors', b.crashes().length === 0, b.crashes().slice(0, 2).join(' | '));
} catch (e) {
  ok('look: ran to the end', false, e.message);
  await b.shot(`${OUT}/stopped-look.png`).catch(() => {});
}
b.close();
};
await Promise.all([computer(), phone(), spcDown(), look(), suggest()]);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
