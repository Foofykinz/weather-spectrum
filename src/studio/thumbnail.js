import { MAP, S, wrapText } from './canvas';

// YouTube thumbnails (1280 x 720) from a video: the map at one moment of it,
// filling the frame, with a big headline on the left, an optional big number
// above it, an accent bar, and the brand in the corner.

export const TW = 1280;
export const TH = 720;

// out: a 1280 x 720 canvas. frame: a finished 1080 x 1920 video frame (drawn
// without captions). opts: { headline, stat, logo (Image), name, accent }.
export function drawThumbnail(out, frame, { headline, stat, logo, name, accent }) {
  const ctx = out.getContext('2d');
  // The map, without its top corner badge and bottom credit strip, cropped to 16:9.
  const sw = MAP.w;
  const sh = Math.round((MAP.w * TH) / TW);
  const sy = MAP.y + Math.max(0, Math.round((MAP.h - sh) / 2));
  ctx.drawImage(frame, MAP.x, sy, sw, sh, 0, 0, TW, TH);

  // Darker on the left, where the words go.
  const g = ctx.createLinearGradient(0, 0, TW * 0.68, 0);
  g.addColorStop(0, 'rgba(4,8,16,0.88)');
  g.addColorStop(0.55, 'rgba(4,8,16,0.55)');
  g.addColorStop(1, 'rgba(4,8,16,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, TW, TH);
  const b = ctx.createLinearGradient(0, TH - 160, 0, TH);
  b.addColorStop(0, 'rgba(4,8,16,0)');
  b.addColorStop(1, 'rgba(4,8,16,0.7)');
  ctx.fillStyle = b;
  ctx.fillRect(0, TH - 160, TW, 160);

  // Headline: as big as fits in three lines on the left.
  const text = String(headline || '').toUpperCase().trim();
  const statText = String(stat || '').trim();
  let size = 120;
  let lines = [];
  for (;;) {
    ctx.font = `${S.headWeight || 900} ${size}px ${S.head}`;
    lines = text ? wrapText(ctx, text, 700) : [];
    // Every word kept: smaller until it fits (short headlines read best).
    if ((lines.length <= 3 && lines.length * size <= (statText ? 300 : 420)) || size <= 40) break;
    size -= 4;
  }
  const statSize = 176;
  const gap = 14;
  const blockH = 14 + 26 + (statText ? statSize * 0.86 + gap : 0) + lines.length * size;
  let y = (TH - 70 - blockH) / 2 + 10;
  const x = 64;
  ctx.fillStyle = accent;
  ctx.fillRect(x, y, 150, 14);
  y += 14 + 26;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.65)';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 4;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  if (statText) {
    ctx.fillStyle = accent;
    ctx.font = `900 ${statSize}px ${S.head}`;
    ctx.fillText(statText, x - 6, y - statSize * 0.1, 760);
    y += statSize * 0.86 + gap;
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = `${S.headWeight || 900} ${size}px ${S.head}`;
  lines.forEach((l, i) => ctx.fillText(l, x, y + i * size * 0.98, 760));
  ctx.restore();

  // Brand: bottom left.
  const lh = 56;
  let bx = x;
  const by = TH - 40 - lh;
  if (logo) {
    const lw = (logo.naturalWidth / logo.naturalHeight) * lh;
    ctx.drawImage(logo, bx, by, lw, lh);
    bx += lw + 16;
  }
  if (name) {
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.font = `800 34px ${S.body}`;
    ctx.textBaseline = 'middle';
    ctx.fillText(name, bx, by + lh / 2 + 1);
    ctx.textBaseline = 'alphabetic';
  }
}
