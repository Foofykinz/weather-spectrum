import { videoType } from '../radar/video';
import { Muxer, ArrayBufferTarget } from 'mp4-muxer';

// Records an animation drawn on a canvas, in real time: draw(t) is called for
// every screen frame from t = 0 to duration (seconds) and the canvas is
// captured at 30 frames a second. MP4 where the browser can make it (Chrome),
// WebM otherwise. The tab must stay visible while it records.
// Returns { blob, ext }.
export function recordAnimation(canvas, draw, duration, { onProgress } = {}) {
  const type = videoType();
  if (!type) return Promise.reject(new Error("This browser can't record video. Try Chrome on a computer or Android."));
  const stream = canvas.captureStream(30);
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 10e6 });
  const chunks = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  return new Promise((resolve, reject) => {
    rec.onerror = (e) => reject(e.error || new Error('Recording failed.'));
    rec.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      const mime = type.split(';')[0];
      resolve({ blob: new Blob(chunks, { type: mime }), ext: mime === 'video/mp4' ? 'mp4' : 'webm' });
    };
    draw(0);
    rec.start(250);
    const start = performance.now();
    const tick = (now) => {
      const t = (now - start) / 1000;
      draw(Math.min(t, duration));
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
const CODECS = ['avc1.640028', 'avc1.4d0028', 'avc1.42e028'];
export async function renderMp4(canvas, draw, duration, { fps = 30, onProgress } = {}) {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') return null;
  const { width, height } = canvas;
  let config = null;
  for (const codec of CODECS) {
    const c = { codec, width, height, bitrate: 8e6, framerate: fps };
    try {
      if ((await VideoEncoder.isConfigSupported(c)).supported) {
        config = c;
        break;
      }
    } catch {
      // try the next profile
    }
  }
  if (!config) return null;
  const muxer = new Muxer({ target: new ArrayBufferTarget(), video: { codec: 'avc', width, height, frameRate: fps }, fastStart: 'in-memory' });
  let failure = null;
  const encoder = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => (failure = e) });
  encoder.configure(config);
  const frames = Math.round(duration * fps);
  for (let i = 0; i <= frames; i += 1) {
    if (failure) throw failure;
    draw(i / fps);
    const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) });
    encoder.encode(frame, { keyFrame: i % (fps * 2) === 0 });
    frame.close();
    // Let the encoder keep up, and the page stay responsive.
    while (encoder.encodeQueueSize > 6) await new Promise((r) => setTimeout(r, 5));
    if (i % 15 === 0) {
      onProgress?.(i / frames);
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  await encoder.flush();
  encoder.close();
  if (failure) throw failure;
  muxer.finalize();
  onProgress?.(1);
  return { blob: new Blob([muxer.target.buffer], { type: 'video/mp4' }), ext: 'mp4' };
}
