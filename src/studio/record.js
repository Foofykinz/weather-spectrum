import { videoType } from '../radar/video.js';
import { Muxer, ArrayBufferTarget } from 'mp4-muxer';

// Records an animation drawn on a canvas, in real time: draw(t) is called for
// every screen frame from t = 0 to duration (seconds) and the canvas is
// captured at 30 frames a second. MP4 where the browser can make it (Chrome),
// WebM otherwise. The tab must stay visible while it records.
// Returns { blob, ext }.
// audio: an AudioBuffer (the mix) to record with it.
const AV_TYPES = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
export function recordAnimation(canvas, draw, duration, { onProgress, audio } = {}) {
  const type = audio ? AV_TYPES.find((t) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t)) : videoType();
  if (!type) return Promise.reject(new Error("This browser can't record video. Try Chrome on a computer or Android."));
  const stream = canvas.captureStream(30);
  let ac = null;
  let src = null;
  if (audio) {
    ac = new AudioContext({ sampleRate: audio.sampleRate });
    const dest = ac.createMediaStreamDestination();
    src = ac.createBufferSource();
    src.buffer = audio;
    src.connect(dest);
    dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
  }
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 10e6, audioBitsPerSecond: 192000 });
  const chunks = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  return new Promise((resolve, reject) => {
    rec.onerror = (e) => reject(e.error || new Error('Recording failed.'));
    rec.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      ac?.close();
      const mime = type.split(';')[0];
      resolve({ blob: new Blob(chunks, { type: mime }), ...describeType(type) });
    };
    draw(0);
    rec.start(250);
    src?.start();
    const start = performance.now();
    const tick = (now) => {
      const t = (now - start) / 1000;
      try {
        draw(Math.min(t, duration));
      } catch (err) {
        // Cancelled (or a frame couldn't be drawn): stop, keep nothing.
        src?.stop();
        rec.onstop = () => {
          stream.getTracks().forEach((x) => x.stop());
          ac?.close();
        };
        rec.stop();
        reject(err);
        return;
      }
      onProgress?.(Math.min(1, t / duration));
      if (t < duration + 0.3) requestAnimationFrame(tick);
      else rec.stop();
    };
    requestAnimationFrame(tick);
  });
}

// Frame-by-frame MP4: every frame is drawn exactly (draw(t) at 30 frames a
// second) and encoded with the browser's own H.264 encoder (WebCodecs), so the
// video is smooth however slow the computer is, and quicker than real time on
// a fast one. Returns null where the browser has no encoder (use
// recordAnimation then).
const CODECS = ['avc1.640028', 'avc1.4d0028', 'avc1.42e028']; // H.264 level 4.0: up to 1920 x 1080
// Level 5.1 for bigger frames (a large or 4K video: up to 4096 x 2304, 36,864 macroblocks).
const CODECS_51 = ['avc1.640033', 'avc1.4d0033', 'avc1.42e033'];
const codecsFor = (w, h) => (Math.ceil(w / 16) * Math.ceil(h / 16) > 8192 ? CODECS_51 : CODECS);
// The bitrate for a frame size: 8 Mbit/s for 1080p, in step with the pixels (24 Mbit/s at 4K).
export const bitrateFor = (w, h) => Math.round(8e6 * Math.max(1, (w * h) / (1920 * 1080)) ** 0.8);
// Can this browser make a frame-by-frame MP4 (H.264 video, AAC audio when there's
// sound)? -> { ok, video (the codec config), audio (or null), why (when not) }.
// audio: { sampleRate, numberOfChannels } of the sound, or null for none. Saving
// asks this, and so does the Save video note, so what it says is what you get (QA ST-119).
export async function mp4Support(width, height, { audio = null, fps = 30, bitrate = 8e6 } = {}) {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') return { ok: false, why: "this browser has no H.264 video encoder for MP4" };
  let aconf = null;
  if (audio) {
    if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') return { ok: false, why: "this browser can't encode the AAC audio an MP4 with sound needs" };
    const c = { codec: 'mp4a.40.2', sampleRate: audio.sampleRate, numberOfChannels: audio.numberOfChannels, bitrate: 192000 };
    try {
      if ((await AudioEncoder.isConfigSupported(c)).supported) aconf = c;
    } catch {
      // not supported
    }
    if (!aconf) return { ok: false, why: "this browser can't encode the AAC audio an MP4 with sound needs" };
  }
  for (const codec of codecsFor(width, height)) {
    const c = { codec, width, height, bitrate, framerate: fps };
    try {
      if ((await VideoEncoder.isConfigSupported(c)).supported) return { ok: true, video: c, audio: aconf };
    } catch {
      // try the next profile
    }
  }
  return { ok: false, why: `this browser can't encode H.264 video at ${width} x ${height}` };
}
// What a recorded (real-time) video will be: { ext, label } or null.
export function recordedType(audio) {
  const type = audio ? AV_TYPES.find((t) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t)) : videoType();
  return type ? { type, ...describeType(type) } : null;
}
// 'video/webm;codecs=vp9,opus' -> { ext: 'webm', label: 'WebM (VP9 video, Opus audio)' }.
export function describeType(type) {
  const [mime, params = ''] = type.split(';');
  const codecs = (/codecs=([^;]+)/.exec(params)?.[1] || '').split(',').map((c) => c.trim().toLowerCase());
  const name = (c) => (c.startsWith('avc') ? 'H.264' : c.startsWith('mp4a') ? 'AAC' : c.startsWith('vp9') || c.startsWith('vp09') ? 'VP9' : c.startsWith('vp8') ? 'VP8' : c === 'opus' ? 'Opus' : c.startsWith('av01') ? 'AV1' : c.toUpperCase());
  const v = codecs.find((c) => !['opus', 'mp4a.40.2', 'mp4a'].includes(c) && !c.startsWith('mp4a'));
  const a = codecs.find((c) => c === 'opus' || c.startsWith('mp4a'));
  const ext = mime === 'video/mp4' ? 'mp4' : 'webm';
  const parts = [v ? `${name(v)} video` : null, a ? `${name(a)} audio` : null].filter(Boolean);
  return { ext, label: `${ext === 'mp4' ? 'MP4' : 'WebM'}${parts.length ? ` (${parts.join(', ')})` : ''}` };
}
// Backpressure: wait until an encoder's queue is down to `max`, so frames
// don't pile up in memory faster than they're encoded. An encoder whose queue
// hasn't gone down for stallMs has stopped (a hung hardware encoder, or a
// GPU process that went away): that's an error, not an endless wait.
export const ENCODER_STALL_MS = 30000;
export async function waitForQueue(enc, max, { stallMs = ENCODER_STALL_MS, now = () => performance.now(), sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  let size = enc.encodeQueueSize;
  let since = now();
  while (enc.encodeQueueSize > max) {
    if (enc.state === 'closed') return; // its error callback says why
    if (enc.encodeQueueSize < size) {
      size = enc.encodeQueueSize;
      since = now();
    } else if (now() - since > stallMs) {
      throw new Error(`The video encoder stopped responding (nothing encoded for ${Math.round(stallMs / 1000)} s). Try again, or a smaller size.`);
    }
    await sleep(5);
  }
}
// flush() with the same deadline.
export function flushWithin(enc, ms = ENCODER_STALL_MS) {
  let t;
  return Promise.race([enc.flush(), new Promise((_, rej) => (t = setTimeout(() => rej(new Error(`The video encoder didn't finish within ${Math.round(ms / 1000)} s.`)), ms)))]).finally(() => clearTimeout(t));
}
const closeQuietly = (enc) => {
  try {
    if (enc && enc.state !== 'closed') enc.close();
  } catch {
    // already closed
  }
};

// audio: an AudioBuffer (the mix), encoded as AAC into the same file. Returns
// null (use recordAnimation) where the browser can't encode either.
export async function renderMp4(canvas, draw, duration, { fps = 30, onProgress, audio, bitrate = 8e6 } = {}) {
  const { width, height } = canvas;
  const sup = await mp4Support(width, height, { audio, fps, bitrate });
  if (!sup.ok) return null;
  const config = sup.video;
  const aconf = sup.audio;
  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec: 'avc', width, height, frameRate: fps },
    ...(aconf ? { audio: { codec: 'aac', sampleRate: aconf.sampleRate, numberOfChannels: aconf.numberOfChannels } } : {}),
    fastStart: 'in-memory',
  });
  let failure = null;
  let encoder = null;
  let ae = null;
  // Every way out (cancelled, a failed frame, an encoder error or stall) closes
  // the encoders: a hardware encoder is a limited resource.
  try {
    encoder = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => (failure = e) });
    encoder.configure(config);
    const frames = Math.round(duration * fps);
    for (let i = 0; i <= frames; i += 1) {
      if (failure) throw failure;
      // draw may wait (your video clips are placed on the exact frame first); it throws when cancelled.
      const pend = draw(i / fps);
      if (pend?.then) await pend;
      const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) });
      try {
        encoder.encode(frame, { keyFrame: i % (fps * 2) === 0 });
      } finally {
        frame.close();
      }
      // Let the encoder keep up, and the page stay responsive.
      await waitForQueue(encoder, 6);
      if (i % 15 === 0) {
        onProgress?.(i / frames);
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    if (failure) throw failure;
    await flushWithin(encoder);
    encoder.close();
    if (failure) throw failure;
    if (aconf) {
      // The sound, in 0.1 s pieces.
      ae = new AudioEncoder({ output: (chunk, meta) => muxer.addAudioChunk(chunk, meta), error: (e) => (failure = e) });
      ae.configure(aconf);
      const ch = audio.numberOfChannels;
      const block = Math.round(audio.sampleRate / 10);
      const total = Math.min(audio.length, Math.round(duration * audio.sampleRate));
      for (let i = 0; i < total; i += block) {
        if (failure) throw failure;
        const len = Math.min(block, total - i);
        const data = new Float32Array(len * ch);
        for (let c = 0; c < ch; c++) data.set(audio.getChannelData(c).subarray(i, i + len), c * len);
        const ad = new AudioData({ format: 'f32-planar', sampleRate: audio.sampleRate, numberOfFrames: len, numberOfChannels: ch, timestamp: Math.round((i / audio.sampleRate) * 1e6), data });
        try {
          ae.encode(ad);
        } finally {
          ad.close();
        }
        await waitForQueue(ae, 10);
      }
      if (failure) throw failure;
      await flushWithin(ae);
      ae.close();
      if (failure) throw failure;
    }
  } catch (err) {
    // An encoder that failed is closed, and using it then throws "invalid state": report why it failed.
    throw failure && err?.name === 'InvalidStateError' ? failure : err;
  } finally {
    closeQuietly(encoder);
    closeQuietly(ae);
  }
  muxer.finalize();
  onProgress?.(1);
  return { blob: new Blob([muxer.target.buffer], { type: 'video/mp4' }), ext: 'mp4', label: aconf ? 'MP4 (H.264 video, AAC audio)' : 'MP4 (H.264 video)' };
}
