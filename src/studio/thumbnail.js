import { MAP, S, wrapText } from './canvas';

// YouTube thumbnails (1280 x 720) from a video: the map at one moment of it
// (or your photo), a big headline, an optional big number and second line,
// an accent bar and your brand. Four layouts; text outline and shadow, caps
// and colors are yours to set. The numbers and words are what you type:
// check any figure against the video.

export const TW = 1280;
export const TH = 720;
export const THUMB_LAYOUTS = [
  ['left', 'Left'],
  ['center', 'Center'],
  ['split', 'Split'],
  ['band', 'Bottom band'],
];
export const THUMB_DEFAULTS = { layout: 'left', outline: false, shadow: true, upper: true, color: '#ffffff', photoMode: 'inset' };

// Covers the box with the image (cropped to fill, centered).
function cover(ctx, img, x, y, w, h) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  const k = Math.max(w / iw, h / ih);
  const sw = w / k;
  const sh = h / k;
  ctx.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, x, y, w, h);
}

// out: a 1280 x 720 canvas. frame: a finished video frame (drawn without
// captions or labels). o: { headline, stat, sub, layout, outline, shadow,
// upper, color, accent, photo (Image), photoMode ('inset' | 'background'),
// logo (Image), name }.
export function drawThumbnail(out, frame, o) {
  const ctx = out.getContext('2d');
  const t = { ...THUMB_DEFAULTS, ...o };
  const accent = t.accent;
  ctx.save();
  ctx.fillStyle = '#0b1220';
  ctx.fillRect(0, 0, TW, TH);

  // The picture: the map (without its badge and credit strip) or your photo.
  const split = t.layout === 'split';
  const px = split ? TW * 0.42 : 0;
  const pw = TW - px;
  if (t.photo && t.photoMode === 'background') cover(ctx, t.photo, px, 0, pw, TH);
  else {
    // The map without its brand badge (top) and credit strip (bottom).
    const top = MAP.y + 110;
    const avail = MAP.h - 210;
    const want = pw / TH;
    const sw = Math.min(MAP.w, avail * want);
    const sh = sw / want;
    const sx = MAP.x + (MAP.w - sw) / 2;
    const sy = top + Math.max(0, (avail - sh) / 2);
    ctx.drawImage(frame, sx, sy, sw, sh, px, 0, pw, TH);
  }

  // Shade where the words go.
  if (split) {
    ctx.fillStyle = S.bg || '#0b1220';
    ctx.fillRect(0, 0, px, TH);
    ctx.fillStyle = accent;
    ctx.fillRect(px - 8, 0, 8, TH);
  } else if (t.layout === 'left') {
    const g = ctx.createLinearGradient(0, 0, TW * 0.68, 0);
    g.addColorStop(0, 'rgba(4,8,16,0.88)');
    g.addColorStop(0.55, 'rgba(4,8,16,0.55)');
    g.addColorStop(1, 'rgba(4,8,16,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, TW, TH);
  } else if (t.layout === 'center') {
    const g = ctx.createRadialGradient(TW / 2, TH / 2, 60, TW / 2, TH / 2, TW * 0.6);
    g.addColorStop(0, 'rgba(4,8,16,0.72)');
    g.addColorStop(1, 'rgba(4,8,16,0.25)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, TW, TH);
  } else {
    const g = ctx.createLinearGradient(0, TH * 0.45, 0, TH);
    g.addColorStop(0, 'rgba(4,8,16,0)');
    g.addColorStop(0.45, 'rgba(4,8,16,0.82)');
    g.addColorStop(1, 'rgba(4,8,16,0.94)');
    ctx.fillStyle = g;
    ctx.fillRect(0, TH * 0.45, TW, TH * 0.55);
  }

  // Your photo as an inset (right side; in Split, over the picture).
  if (t.photo && t.photoMode === 'inset') {
    const w = 400;
    const h = 300;
    const x = TW - w - 48;
    const y = t.layout === 'band' ? 40 : (TH - h) / 2 - 40;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 30;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 22);
    ctx.fillStyle = '#000';
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 22);
    ctx.clip();
    cover(ctx, t.photo, x, y, w, h);
    ctx.restore();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 22);
    ctx.stroke();
  }

  // The words.
  const text = String(t.headline || '').trim();
  const head = t.upper ? text.toUpperCase() : text;
  const statText = String(t.stat || '').trim();
  const sub = String(t.sub || '').trim();
  const centered = t.layout === 'center';
  const band = t.layout === 'band';
  const maxW = split ? px - 110 : centered ? 1020 : band ? 1120 : t.photo && t.photoMode === 'inset' ? 700 : 740;
  const room = band ? 330 : sub ? 330 : 400;
  let size = 124;
  let lines = [];
  for (;;) {
    ctx.font = `${S.headWeight || 900} ${size}px ${S.head}`;
    lines = head ? wrapText(ctx, head, maxW) : [];
    if ((lines.length <= (band ? 2 : 3) && lines.length * size <= (statText ? room - 140 : room)) || size <= 40) break;
    size -= 4;
  }
  const statSize = band ? 104 : 168; // the number you typed always shows
  const subSize = 44;
  const blockH = 14 + 26 + (statText && statSize ? statSize * 0.86 + 12 : 0) + lines.length * size * 0.98 + (sub ? subSize * 1.3 + 8 : 0);
  const x = centered ? TW / 2 : 64;
  let y = band ? TH - 60 - blockH + 30 : (TH - 70 - blockH) / 2 + 10;
  const align = centered ? 'center' : 'left';
  ctx.textAlign = align;
  ctx.textBaseline = 'top';
  ctx.fillStyle = accent;
  ctx.fillRect(centered ? x - 75 : x, y, 150, 14);
  y += 40;
  const write = (str, xx, yy, color, w) => {
    if (t.outline) {
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(6, parseInt(ctx.font.split(' ')[1], 10) * 0.12);
      ctx.strokeStyle = 'rgba(0,0,0,0.95)';
      ctx.strokeText(str, xx, yy, w);
      ctx.restore();
    }
    ctx.fillStyle = color;
    ctx.fillText(str, xx, yy, w);
  };
  if (t.shadow) {
    ctx.shadowColor = 'rgba(0,0,0,0.65)';
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 4;
  }
  if (statText && statSize) {
    ctx.font = `900 ${statSize}px ${S.head}`;
    write(statText, x - (centered ? 0 : 6), y - statSize * 0.1, accent, maxW + 40);
    y += statSize * 0.86 + 12;
  }
  ctx.font = `${S.headWeight || 900} ${size}px ${S.head}`;
  lines.forEach((l, i) => write(l, x, y + i * size * 0.98, t.color || '#ffffff', maxW + 20));
  y += lines.length * size * 0.98 + 8;
  if (sub) {
    ctx.font = `700 ${subSize}px ${S.body}`;
    write(sub, x, y, '#e2e8f0', maxW);
  }
  ctx.shadowColor = 'transparent';

  // Brand: bottom left (bottom right in the band layout).
  const lh = 56;
  const brandW = (t.logo ? (t.logo.naturalWidth / t.logo.naturalHeight) * lh + 16 : 0) + (t.name ? (ctx.font = `800 34px ${S.body}`, ctx.measureText(t.name).width) : 0);
  let bx = band ? TW - 48 - brandW : centered ? TW / 2 - brandW / 2 : 64;
  const by = band ? 36 : TH - 40 - lh;
  if (t.logo) {
    const lw = (t.logo.naturalWidth / t.logo.naturalHeight) * lh;
    ctx.drawImage(t.logo, bx, by, lw, lh);
    bx += lw + 16;
  }
  if (t.name) {
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.font = `800 34px ${S.body}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(t.name, bx, by + lh / 2 + 1);
  }
  ctx.restore();
}
