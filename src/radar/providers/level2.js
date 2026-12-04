// NEXRAD Level II: the radar's full-resolution volume scans, every tilt,
// from NOAA's open data on AWS (Unidata bucket). Files appear once a volume
// is complete, roughly 5-15 minutes after it starts.
// Keys look like 2026/11/17/KTLX/KTLX20261117_103733_V06.

import { buildAzimuthTable } from '../level3/geometry';
import { glRadarSupported } from '../gl/support';
import { archiveFetch } from '../savedData';
import { workerClient } from '../workerClient';
import { fetchBuffered } from '../../utils/fetchTimeout.js';

const BUCKET = 'https://unidata-nexrad-level2.s3.amazonaws.com';
export const LEVEL2_ATTRIBUTION =
  'Radar: NOAA NEXRAD Level II via <a href="https://registry.opendata.aws/noaa-nexrad/" target="_blank" rel="noopener noreferrer">NODD/Unidata</a>';

// The decoding worker (created on first use). Every request ends: an answer, an
// error, or a timeout; a crashed or silent worker is replaced (workerClient.js).
// Downloading a whole archived volume can take a while on a slow connection.
const level2 = workerClient(() => new Worker(new URL('../level2/worker.js', import.meta.url), { type: 'module' }), { name: 'Level II decoder', timeout: 90000 });
const hasTilts = (d) => Array.isArray(d.tilts);
const hasScan = (d) => d.unchanged === true || (!!d.meta && !!d.image?.rgba && d.image.width > 0 && d.image.height > 0);
const call = (msg, signal) => level2.call(msg, { signal, accept: msg.type === 'tilts' || msg.type === 'livetilts' ? hasTilts : hasScan });

const pad = (n) => String(n).padStart(2, '0');
const dayPrefix = (icao, d) => `${d.getUTCFullYear()}/${pad(d.getUTCMonth() + 1)}/${pad(d.getUTCDate())}/${icao}/`;
const stamp = (d) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}_${pad(d.getUTCHours())}`;

// Newest complete volume for a radar. Lists only the last couple of hours
// (start-after) so each check is a few KB.
async function listKeys(prefix, startAfter, signal) {
  const url = `${BUCKET}/?list-type=2&prefix=${prefix}${startAfter ? `&start-after=${startAfter}` : ''}`;
  // Finished days (archive) can come from a saved copy; today's list changes.
  const past = !startAfter && prefix.slice(0, 10) < new Date().toISOString().slice(0, 10).replace(/-/g, '/');
  const res = await fetchBuffered(url, { signal, cache: 'no-store' }, past ? archiveFetch : fetch);
  if (!res.ok) throw new Error(`Level II archive returned ${res.status}.`);
  // Volumes end in _V0x (older ones in _V0x.gz, and before 2008 just .gz);
  // _MDM files are metadata only. Files under 100 KB are fragments of a
  // volume (a few radials), not a full scan.
  const out = [];
  for (const m of (await res.text()).matchAll(/<Key>([^<]+)<\/Key>[\s\S]*?<Size>(\d+)<\/Size>/g)) {
    if (KEY_RE.test(m[1]) && +m[2] >= 100e3) out.push(m[1]);
  }
  return out.sort();
}

// The `count` newest archived volumes that started at or before `end`.
export async function listLevel2Before(icao, end, count, signal) {
  let found = [];
  for (let d = 0; d < 3 && found.length < count; d++) {
    const day = new Date(end.getTime() - d * 86400e3);
    const keys = (await listKeys(dayPrefix(icao, day), null, signal)).filter((k) => level2KeyTime(k) <= end);
    found = keys.concat(found);
  }
  if (!found.length) {
    throw Object.assign(new Error('No Level II volumes for this radar around that time.'), { code: 'NO_DATA' });
  }
  return found.slice(-count);
}

export async function latestLevel2Key(icao, signal) {
  const now = new Date();
  const back = new Date(now.getTime() - 2 * 3600e3);
  const today = dayPrefix(icao, now);
  let keys = await listKeys(today, back.getUTCDate() === now.getUTCDate() ? `${today}${icao}${stamp(back)}` : null, signal);
  if (!keys.length) keys = await listKeys(dayPrefix(icao, back), null, signal); // just after midnight UTC
  if (keys.length) return keys[keys.length - 1];
  const err = new Error('No recent Level II volumes for this radar.');
  err.code = 'NO_DATA';
  throw err;
}

const KEY_RE = /\d{8}_\d{6}(?:_V\d+(?:\.gz)?|\.gz)$/;
export const level2KeyTime = (key) => {
  const m = /(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})(?:_V\d+(?:\.gz)?|\.gz)$/.exec(key);
  return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6])) : null;
};

// Tilts in the newest volume for a moment: [{ tilt: '0.5', elevation }]
export async function listLevel2Tilts(site, moment, signal) {
  const key = await latestLevel2Key(site.icao, signal);
  return (await call({ type: 'tilts', key, moment }, signal)).tilts;
}

// ---- real time (chunk feed): the newest finished tilt, typically 1-3
// minutes behind the radar instead of 5-15 for complete archive files.
// Radars missing from the real-time feed fall back to the archive files.
export async function listLevel2LiveTilts(site, moment, signal) {
  try {
    return (await call({ type: 'livetilts', icao: site.icao, moment }, signal)).tilts;
  } catch (err) {
    if (err.code !== 'NO_DATA') throw err;
    return listLevel2Tilts(site, moment, signal);
  }
}

const liveLast = new Map(); // icao|moment|tilt -> { cutKey, result }
export async function fetchLevel2Live(site, moment, colors, signal, { tilt, drawSize: size } = {}) {
  const id = `${site.icao}|${moment}|${tilt || ''}|${colors?.id || ''}`; // each color table its own drawing
  const last = liveLast.get(id);
  let out;
  try {
    out = await call({ type: 'live', icao: site.icao, moment, tilt, colors, maxSize: size || drawSize(), known: last?.cutKey }, signal);
  } catch (err) {
    if (err.code !== 'NO_DATA') throw err;
    return fetchLevel2Latest(site, moment, colors, signal, { tilt, drawSize: size }); // not in the real-time feed
  }
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  if (out.unchanged && last) return last.result; // same tilt scan as last time: nothing to redraw
  const result = toResult(out, colors, out.cutKey);
  liveLast.set(id, { cutKey: out.cutKey, result });
  while (liveLast.size > 8) liveLast.delete(liveLast.keys().next().value);
  return result;
}

function toResult(out, colors, id) {
  const m = out.meta;
  const canvas = document.createElement('canvas');
  canvas.width = out.image.width;
  canvas.height = out.image.height;
  canvas.getContext('2d').putImageData(new ImageData(out.image.rgba, out.image.width, out.image.height), 0, 0);
  return {
    validTime: new Date(m.scanTime),
    details: {
      vcp: m.vcp,
      elevation: Number(m.tilt), // display angle (0.1°); the precise mean angle stays in radial for beam math
      tilt: m.tilt,
      radialDeg: Math.round((360 / m.nrad) * 10) / 10,
      level2: true,
      canvas,
      bounds: out.image.bounds,
      radial: { ...m, key: id, colors, data: out.data, starts: out.starts, deltas: out.deltas, azTable: buildAzimuthTable(out.starts, out.deltas) },
      perf: { file: id },
    },
  };
}

const results = new Map(); // `${key}|${moment}|${tilt}@${size}` -> Promise
const drawSize = () => (glRadarSupported() ? 512 : Math.min(window.innerWidth, window.innerHeight) < 700 ? 1536 : 2048); // backup image only when the GPU draws

export async function fetchLevel2Latest(site, moment, colors, signal, { tilt, drawSize: size } = {}) {
  const key = await latestLevel2Key(site.icao, signal);
  return fetchLevel2Key(key, moment, colors, { tilt, drawSize: size });
}

export function fetchLevel2Key(key, moment, colors, { tilt, drawSize: size } = {}) {
  const maxSize = size || drawSize();
  const id = `${key}|${moment}|${tilt || ''}@${maxSize}${colors?.id ? `#${colors.id}` : ''}`;
  if (!results.has(id)) {
    const job = call({ type: 'sweep', key, moment, tilt, colors, maxSize }).then((out) => toResult(out, colors, out.cutKey));
    job.catch(() => results.delete(id));
    results.set(id, job);
    while (results.size > 6) results.delete(results.keys().next().value);
  }
  return results.get(id);
}
