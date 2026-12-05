// Scenes: a video as a list of parts you can reorder, repeat, remove, time
// and join with transitions, plus your own intro, title and outro cards.
//
// A scene is a stretch of the template's own animation: the part that goes
// with one script line (its data drawn exactly as the template draws it).
// Editing scenes only changes which part plays when and for how long; it never
// changes what a part shows. Cards are yours: your words on your branding.
// "Your scenes" are yours entirely: elements you place and animate (the
// composition's elements with that scene's uid), drawn by Studio through
// compose's layout(ctx, item, local) on the scene's background.
import { W, S, wrapText, siteLogoImage, setCamAdjust, adjustCam, mixCam, ease, toFrame, pixelRatio } from './canvas';
import { need } from './pacing';

// The template's scenes, from its (paced) script: one per line, from where
// the line starts to where the next one does. -> [{ id, from, to, len, label, lines }]
export function baseScenes(timed) {
  const lines = timed.script.map((s, i) => ({ ...s, i })).sort((a, b) => a.at[0] - b.at[0]);
  if (!lines.length) return [{ id: 0, from: 0, to: timed.duration, len: timed.duration, label: 'Whole video', lines: [] }];
  return lines.map((l, k) => {
    const from = k === 0 ? 0 : l.at[0];
    const to = k === lines.length - 1 ? timed.duration : lines[k + 1].at[0];
    const words = String(l.text || '').trim().split(/\s+/).filter(Boolean);
    return { id: k, from, to, len: to - from, label: words.length ? `${words.slice(0, 5).join(' ')}${words.length > 5 ? '...' : ''}` : `Part ${k + 1}`, lines: [l.i] };
  });
}

// Items: { uid, type: 'scene', ref, speed, transition } | { uid, type: 'card', kind, title, sub, len, transition }
//   | { uid, type: 'clip', ... } | { uid, type: 'layout', name, len, bg, transition } (your scene).
export const defaultItems = (scenes) => scenes.map((s) => ({ uid: `s${s.id}`, type: 'scene', ref: s.id, speed: 1, transition: 'cut' }));
export const TRANSITIONS = [
  ['cut', 'Cut'],
  ['fade', 'Crossfade'],
  ['black', 'Fade to black'],
];
export const CARD_KINDS = { intro: 'Intro card', title: 'Title card', outro: 'Outro card' };
let n = 0;
export const newUid = () => `u${Date.now().toString(36)}${(n++).toString(36)}`;
// The shortest a scene can be and still give its narration time to be read.
export const minLen = (scene, script) => Math.max(0.8, ...scene.lines.map((i) => need(script[i]?.text)));

// The finished timeline. timed: the paced template ({ draw, duration, script });
// brand: { logo, name, handle } for cards. -> { duration, script, draw, items }
// (items with start and len; script lines carry key, a stable name for
// captions, and src, the template line they come from).
// clips: { get(mediaId) } -> a <video> for your clip scenes (placed on the right frame by Studio).
export function compose(timed, scenes, items, brand, clips = null, layout = null) {
  const byId = new Map(scenes.map((s) => [s.id, s]));
  const list = [];
  let at = 0;
  const copies = new Map();
  const script = [];
  for (const it of items) {
    if (it.type === 'scene') {
      const sc = byId.get(it.ref);
      if (!sc) continue;
      const len = Math.max(0.3, sc.len / (it.speed || 1));
      const k = len / sc.len;
      const copy = copies.get(sc.id) || 0;
      copies.set(sc.id, copy + 1);
      for (const i of sc.lines) {
        const l = timed.script[i];
        script.push({ ...l, src: l.src ?? i, key: `${l.key ?? i}${copy ? `~${copy}` : ''}`, at: [at + (l.at[0] - sc.from) * k, at + (l.at[1] - sc.from) * k].map((x) => Math.round(x * 100) / 100), scene: it.uid });
      }
      list.push({ ...it, scene: sc, start: at, len });
      at += len;
    } else {
      const len = it.type === 'clip' ? Math.max(0.5, (it.trimOut ?? 3) - (it.trimIn ?? 0)) : it.type === 'layout' ? Math.max(0.5, it.len || 5) : Math.max(1, it.len || 3);
      list.push({ ...it, start: at, len });
      at += len;
    }
  }
  const duration = Math.max(0.5, at);
  let off = null; // a second frame, for crossfades
  const drawItem = (ctx, it, local) => {
    toFrame(ctx); // frame units from the start (identity unless a large video is being made)
    if (it.type === 'scene') {
      setCamAdjust(sceneCamera(it, local));
      try {
        timed.draw(ctx, it.scene.from + Math.min(local / it.len, 0.9999) * it.scene.len);
      } finally {
        setCamAdjust(null);
        toFrame(ctx); // back to frame units (templates draw in their column; a large video at its pixel ratio)
      }
    } else if (it.type === 'clip') drawClip(ctx, it, clips);
    else if (it.type === 'layout') {
      ctx.save();
      ctx.fillStyle = it.bg || S.bg;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      ctx.restore();
      layout?.(ctx, it, local);
      toFrame(ctx);
    }
    else drawCard(ctx, it, local, brand);
  };
  const draw = (ctx, T) => {
    if (!list.length) return;
    const t = Math.max(0, Math.min(T, duration - 1e-4));
    const i = Math.max(0, list.findIndex((x) => t < x.start + x.len));
    const it = list[i];
    const local = t - it.start;
    drawItem(ctx, it, local);
    const prev = list[i - 1];
    const next = list[i + 1];
    const d = (a, b) => Math.min(0.6, a.len / 3, b.len / 3);
    // Into this item.
    if (prev && it.transition !== 'cut') {
      const dd = d(prev, it);
      if (local < dd) {
        const a = local / dd;
        if (it.transition === 'fade') {
          const c = ctx.canvas;
          if (!off || off.width !== c.width || off.height !== c.height) {
            off = document.createElement('canvas');
            off.width = c.width;
            off.height = c.height;
          }
          drawItem(off.getContext('2d'), prev, prev.len - 1e-3);
          ctx.save();
          ctx.setTransform(1, 0, 0, 1, 0, 0); // pixel for pixel
          ctx.globalAlpha = 1 - a;
          ctx.drawImage(off, 0, 0);
          ctx.restore();
        } else blackout(ctx, 1 - a); // fade up from black
      }
    }
    // Out of this item, to black.
    if (next && next.transition === 'black') {
      const dd = d(it, next);
      const left = it.len - local;
      if (left < dd) blackout(ctx, 1 - left / dd);
    }
  };
  return { duration, script, draw, items: list };
}

// A scene's camera (it.cam): { mode: 'auto' } (the template's), { mode:
// 'adjust', px, py, zoom } (moved and zoomed on top of the template's own
// moves) or { mode: 'custom', start, end, ease } (your own start and end
// views, eased between). -> a function for setCamAdjust, or null.
export const CAMERA_MODES = [
  ['auto', 'Template'],
  ['adjust', 'Adjusted'],
  ['custom', 'Start and end'],
];
export function sceneCamera(it, local) {
  const c = it.cam;
  if (!c || c.mode === 'auto') return null;
  if (c.mode === 'adjust') return (cam) => adjustCam(cam, c);
  if (c.mode === 'custom' && c.start && c.end) {
    const f = Math.max(0, Math.min(1, local / it.len));
    const v = mixCam(c.start, c.end, c.ease === 'linear' ? f : ease(f));
    return () => v;
  }
  return null;
}

// Your clip, filling the frame (cover) or whole inside it (contain).
function drawClip(ctx, it, clips) {
  const W = ctx.canvas.width / pixelRatio(); // frame units (a large video draws at its pixel ratio)
  const H = ctx.canvas.height / pixelRatio();
  ctx.save();
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  const v = clips?.get(it.mediaId);
  if (v && v.readyState >= 2 && v.videoWidth) {
    const k = it.fit === 'contain' ? Math.min(W / v.videoWidth, H / v.videoHeight) : Math.max(W / v.videoWidth, H / v.videoHeight);
    const w = v.videoWidth * k;
    const h = v.videoHeight * k;
    ctx.drawImage(v, (W - w) / 2, (H - h) / 2, w, h);
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.font = `600 40px ${S.body}`;
    ctx.textAlign = 'center';
    ctx.fillText('Loading your clip...', W / 2, H / 2);
  }
  ctx.restore();
}

function blackout(ctx, a) {
  if (a <= 0) return;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = Math.min(1, a);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.restore();
}

// ---------- Cards: your title on your branding.
function drawCard(ctx, card, t, b) {
  const H = ctx.canvas.height / pixelRatio(); // frame units
  const W = ctx.canvas.width / pixelRatio(); // any shape: everything centers on the frame
  const wrapW = Math.min(1000, W - 160);
  const brand = { ...b, logo: b.logo || (b.siteLogo ? siteLogoImage() : null) }; // the site's logo loads in its own time
  ctx.save();
  ctx.fillStyle = S.bg;
  ctx.fillRect(0, 0, W, H);
  const g = ctx.createRadialGradient(W / 2, H * 0.42, 40, W / 2, H * 0.42, W);
  g.addColorStop(0, 'rgba(255,255,255,0.06)');
  g.addColorStop(1, 'rgba(0,0,0,0.25)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  const fade = Math.min(1, t / 0.5);
  const rise = (1 - fade) * 24;
  ctx.globalAlpha = fade;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const cy = H * 0.42;
  const title = String(card.title || '').trim();
  const sub = String(card.sub || '').trim();
  let y = cy;
  if (card.kind === 'outro') {
    // Your logo big, your name and handle.
    if (brand.logo) {
      const lh = 220;
      const lw = Math.min(wrapW, (brand.logo.naturalWidth / brand.logo.naturalHeight) * lh);
      const h = (lw / brand.logo.naturalWidth) * brand.logo.naturalHeight;
      ctx.drawImage(brand.logo, W / 2 - lw / 2, cy - h - 40 + rise, lw, h);
    }
    y = cy + 60;
  }
  ctx.fillStyle = S.accent;
  ctx.fillRect(W / 2 - 70, y - (card.kind === 'outro' ? 0 : 230) + rise, 140, 12);
  if (title) {
    const px = Math.round(92 * S.titleScale);
    ctx.font = `${S.headWeight || 800} ${px}px ${S.head}`;
    ctx.fillStyle = S.title;
    const lines = wrapText(ctx, title, wrapW).slice(0, 4);
    const top = card.kind === 'outro' ? y + 40 + px : y - 170 + px;
    lines.forEach((l, i) => ctx.fillText(l, W / 2, top + i * px * 1.08 + rise, W - 120));
    y = top + (lines.length - 1) * px * 1.08;
  }
  if (sub) {
    const px = Math.round(44 * S.textScale);
    ctx.font = `600 ${px}px ${S.body}`;
    ctx.fillStyle = S.sub;
    wrapText(ctx, sub, wrapW - 40)
      .slice(0, 3)
      .forEach((l, i) => ctx.fillText(l, W / 2, y + 80 + i * px * 1.25 + rise, W - 160));
  }
  // The brand along the bottom (intro and title cards), clear of the apps' buttons.
  if (card.kind !== 'outro' && (brand.logo || brand.name)) {
    const lh = 64;
    const by = Math.round(H * 0.72);
    ctx.font = `800 34px ${S.body}`;
    const lw = brand.logo ? (brand.logo.naturalWidth / brand.logo.naturalHeight) * lh : 0;
    const tw = brand.name ? ctx.measureText(brand.name).width : 0;
    const total = lw + (lw && tw ? 18 : 0) + tw;
    let x = W / 2 - total / 2;
    if (brand.logo) {
      ctx.drawImage(brand.logo, x, by - lh / 2, lw, lh);
      x += lw + 18;
    }
    if (brand.name) {
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(brand.name, x, by + 2);
    }
  } else if (card.kind === 'outro' && brand.handle && !title.includes(brand.handle)) {
    ctx.font = `700 40px ${S.body}`;
    ctx.fillStyle = S.accent;
    ctx.fillText(brand.handle, W / 2, Math.min(H * 0.8, y + (sub ? 230 : 120)) + rise);
  }
  ctx.restore();
}
