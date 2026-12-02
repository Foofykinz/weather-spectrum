// Studio audio: background music and a voiceover, mixed in the browser (Web
// Audio). The same mix plays with the preview and goes into the saved video.
// Your files stay in this browser (IndexedDB, see media below).
import { run, newId } from './db';
import { inUseElsewhere } from './inUse.js';

// ---------- Media files (this browser only).
export const MAX_AUDIO_BYTES = 60e6;
export async function putMedia(blob, name) {
  const id = newId();
  await run('media', 'readwrite', (s) => s.put({ id, name, type: blob.type, blob, created: Date.now() }));
  return id;
}
export const getMedia = (id) => run('media', 'readonly', (s) => s.get(id));

// ---------- The media library: every file kept in this browser.
// -> [{ id, name, type, size, created }] newest first (the files themselves stay put).
export const listMedia = () =>
  run('media', 'readonly', (s) => s.getAll()).then((all) => (all || []).map((m) => ({ id: m.id, name: m.name || '', type: m.type || m.blob?.type || '', size: m.blob?.size || 0, created: m.created || 0 })).sort((a, b) => b.created - a.created));
export async function renameMedia(id, name) {
  const m = await getMedia(id);
  if (!m) throw new Error('That file is no longer here.');
  await run('media', 'readwrite', (s) => s.put({ ...m, name: String(name).slice(0, 120) }));
}
// Where a file is used: saved projects and designs by name (and "this piece" when given).
export async function mediaUsers(id) {
  const [projects, designs] = await Promise.all([run('projects', 'readonly', (s) => s.getAll()), run('designs', 'readonly', (s) => s.getAll()).catch(() => [])]);
  const uses = (st) =>
    Object.values(st?.media || {}).some((t) => t?.mediaId === id) ||
    (st?.layers || []).some((l) => l?.mediaId === id) ||
    st?.words?.thumb?.photoId === id ||
    (st?.words?.edits?.scenes || []).some((it) => it?.mediaId === id) ||
    (st?.composition?.elements || []).some((e) => e?.asset === id);
  return [...(projects || []).filter((p) => uses(p.state)).map((p) => `project "${p.name}"`), ...(designs || []).filter((d) => (d.assets || []).includes(id)).map((d) => `design "${d.name}"`)];
}
// Deletes a file only when nothing saved uses it. -> null, or why not.
export async function deleteMediaSafely(id, inUseNow = false) {
  const users = await mediaUsers(id);
  if (inUseElsewhere().has(id)) users.unshift('work open in another Studio tab');
  if (inUseNow) users.unshift('this piece');
  if (users.length) return `It's used by ${users.slice(0, 3).join(', ')}${users.length > 3 ? ` and ${users.length - 3} more` : ''}. Remove it there first.`;
  await run('media', 'readwrite', (s) => s.delete(id));
  return null;
}
// Deletes files (audio, layer images, thumbnail photos) no saved project uses (and that aren't in use now), once
// they're an hour old: what was added and never saved.
// Files open in another Studio tab (inUse.js) are kept too.
export async function sweepMedia(keep = []) {
  const [projects, media, designs] = await Promise.all([run('projects', 'readonly', (s) => s.getAll()), run('media', 'readonly', (s) => s.getAll()), run('designs', 'readonly', (s) => s.getAll()).catch(() => [])]);
  const used = new Set([...keep.filter(Boolean), ...inUseElsewhere()]);
  for (const p of projects || []) for (const t of Object.values(p.state?.media || {})) if (t?.mediaId) used.add(t.mediaId);
  for (const p of projects || []) for (const l of p.state?.layers || []) if (l?.mediaId) used.add(l.mediaId); // layer images
  for (const p of projects || []) for (const el of p.state?.composition?.elements || []) if (el?.asset) used.add(el.asset); // elements' pictures and clips
  for (const p of projects || []) for (const a of p.state?.composition?.assets || []) if (a?.id) used.add(a.id); // the composition's asset list
  for (const p of projects || []) if (p.state?.words?.thumb?.photoId) used.add(p.state.words.thumb.photoId); // thumbnail photos
  for (const p of projects || []) for (const it of p.state?.words?.edits?.scenes || []) if (it?.mediaId) used.add(it.mediaId); // clip scenes
  for (const d of designs || []) for (const a of d.assets || []) used.add(a); // your saved designs' pictures
  const old = (media || []).filter((m) => !used.has(m.id) && Date.now() - m.created > 3600e3);
  for (const m of old) await run('media', 'readwrite', (s) => s.delete(m.id));
  return old.length;
}

// ---------- Decoding.
let ctx = null;
const audioCtx = () => (ctx ||= new (window.AudioContext || window.webkitAudioContext)());
export async function decodeAudio(blob) {
  const data = await blob.arrayBuffer();
  try {
    return await audioCtx().decodeAudioData(data);
  } catch {
    throw new Error("That audio file couldn't be read. Try an MP3, M4A or WAV file.");
  }
}
// Loudest sample in each of n slices (for drawing a waveform), 0..1.
export function peaksOf(buffer, n = 400) {
  const out = new Float32Array(n);
  const chans = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
  const per = Math.max(1, Math.floor(buffer.length / n));
  for (let i = 0; i < n; i++) {
    let m = 0;
    const a = i * per;
    for (const d of chans) for (let j = a; j < Math.min(d.length, a + per); j += 16) m = Math.max(m, Math.abs(d[j]));
    out[i] = Math.min(1, m);
  }
  return out;
}

// ---------- The mix. tracks: { music: { buffer, volume, fadeIn, fadeOut,
// trim, loop, duck }, voice: { buffer, volume, start } } (either can be
// missing). Plays video time `from` to `duration` starting at context time
// `when`. Returns the sources (to stop them).
const DUCK = 0.3; // music level under the voice
const STEP = 0.05;
function build(ac, tracks, from, duration, when) {
  const out = [];
  const { music, voice } = tracks;
  const span = duration - from;
  if (span <= 0) return out;
  const vFrom = voice ? voice.start : 0;
  const vTo = voice ? voice.start + voice.buffer.duration : 0;
  if (music?.buffer) {
    const b = music.buffer;
    const trim = Math.max(0, Math.min(b.duration - 0.1, music.trim || 0));
    const playable = b.duration - trim;
    const src = ac.createBufferSource();
    src.buffer = b;
    let offset = trim + from;
    if (music.loop) {
      src.loop = true;
      src.loopStart = trim;
      src.loopEnd = b.duration;
      offset = trim + (from % playable);
    }
    if (music.loop || from < playable) {
      // Volume over time: fades, and lower while the voice speaks.
      const n = Math.max(2, Math.ceil(span / STEP) + 1);
      const curve = new Float32Array(n);
      const end = music.loop ? duration : Math.min(duration, playable);
      for (let i = 0; i < n; i++) {
        const t = from + (i * span) / (n - 1);
        let g = music.volume ?? 0.6;
        if (music.fadeIn > 0) g *= Math.min(1, t / music.fadeIn);
        if (music.fadeOut > 0) g *= Math.max(0, Math.min(1, (end - t) / music.fadeOut));
        if (music.duck && voice) {
          const d = t < vFrom ? vFrom - t : t > vTo ? t - vTo : 0; // seconds away from the voice
          g *= DUCK + (1 - DUCK) * Math.min(1, d / 0.4);
        }
        curve[i] = Math.max(0, g);
      }
      const gain = ac.createGain();
      gain.gain.value = curve[0]; // (not an event: the curve can't overlap one)
      gain.gain.setValueCurveAtTime(curve, when, span);
      src.connect(gain).connect(ac.destination);
      src.start(when, offset);
      src.stop(when + span);
      out.push(src);
    }
  }
  // Your clips' own sound: { buffer, at (video time), offset (in the clip), dur, volume }.
  for (const c of tracks.clips || []) {
    if (!c.buffer || c.at + c.dur <= from || !(c.volume > 0)) continue;
    const src = ac.createBufferSource();
    src.buffer = c.buffer;
    const gain = ac.createGain();
    gain.gain.value = c.volume;
    src.connect(gain).connect(ac.destination);
    const skip = Math.max(0, from - c.at);
    src.start(when + Math.max(0, c.at - from), c.offset + skip, Math.max(0.01, c.dur - skip));
    out.push(src);
  }
  if (voice?.buffer && from < vTo) {
    const src = ac.createBufferSource();
    src.buffer = voice.buffer;
    const gain = ac.createGain();
    gain.gain.value = voice.volume ?? 1;
    src.connect(gain).connect(ac.destination);
    if (from < vFrom) src.start(when + (vFrom - from), 0);
    else src.start(when, from - vFrom);
    src.stop(when + span);
    out.push(src);
  }
  return out;
}

// Live, with the preview.
let live = [];
export function playMix(tracks, from, duration) {
  stopMix();
  const ac = audioCtx();
  ac.resume?.();
  live = build(ac, tracks, from, duration, ac.currentTime + 0.03);
}
export function stopMix() {
  for (const s of live) {
    try {
      s.stop();
    } catch {
      // already stopped
    }
  }
  live = [];
}
// The whole mix as one buffer (48 kHz stereo), for the saved video.
export function renderMix(tracks, duration) {
  const rate = 48000;
  const oc = new OfflineAudioContext(2, Math.max(1, Math.ceil(duration * rate)), rate);
  build(oc, tracks, 0, duration, 0);
  return oc.startRendering();
}

// ---------- Recording a voiceover with the microphone.
export async function startMic() {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') throw new Error("This browser can't record audio.");
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  } catch {
    throw new Error('The microphone is blocked. Allow it in your browser (the icon in the address bar) and try again.');
  }
  const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'].find((t) => MediaRecorder.isTypeSupported(t)) || '';
  const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
  const chunks = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  rec.start(250);
  return {
    stop: () =>
      new Promise((resolve) => {
        rec.onstop = () => {
          stream.getTracks().forEach((t) => t.stop());
          resolve(new Blob(chunks, { type: rec.mimeType || type || 'audio/webm' }));
        };
        rec.stop();
      }),
  };
}

// ---------- Where the voice speaks: stretches of sound between pauses
// (from loudness only; nothing is transcribed). [{ from, to }] in seconds.
export function speechParts(buffer, minPause = 0.45) {
  const d = buffer.getChannelData(0);
  const frame = Math.round(buffer.sampleRate * 0.02);
  const rms = [];
  for (let i = 0; i + frame <= d.length; i += frame) {
    let s = 0;
    for (let j = i; j < i + frame; j += 2) s += d[j] * d[j];
    rms.push(Math.sqrt(s / (frame / 2)));
  }
  if (!rms.length) return [];
  const sorted = [...rms].sort((a, b) => a - b);
  const floor = sorted[Math.floor(sorted.length * 0.2)];
  const peak = sorted[Math.floor(sorted.length * 0.95)];
  const thr = Math.max(0.01, floor + (peak - floor) * 0.18);
  const parts = [];
  let cur = null;
  rms.forEach((v, i) => {
    const t = i * 0.02;
    if (v > thr) {
      if (cur && t - cur.to < minPause) cur.to = t + 0.02;
      else parts.push((cur = { from: t, to: t + 0.02 }));
    }
  });
  return parts.filter((p) => p.to - p.from >= 0.25);
}
// Joins the parts with the shortest pauses until there are n (or returns null if there are fewer).
export function joinParts(parts, n) {
  const p = parts.map((x) => ({ ...x }));
  if (p.length < n || n < 1) return null;
  while (p.length > n) {
    let k = 0;
    for (let i = 1; i < p.length - 1; i++) if (p[i + 1].from - p[i].to < p[k + 1].from - p[k].to) k = i;
    p.splice(k, 2, { from: p[k].from, to: p[k + 1].to });
  }
  return p;
}
