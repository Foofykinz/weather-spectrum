// Your own layers on top of a video or graphic: text, boxes, circles,
// arrows and images. They're decoration you add; the template's map and
// data underneath are never layers and can't be moved or edited here.
//
// A layer: { id, type: 'text' | 'box' | 'circle' | 'arrow' | 'image',
//   anchor: 'map' | 'frame' (what its position is measured on: a layer
//   placed on the map stays on the map in any shape),
//   x, y, w, h (fractions of that area),
//   x2, y2 (arrows: the tip), text, size (px at 1080 wide), weight, color,
//   fill, stroke, strokeW, opacity, radius, shadow, align, mediaId (images),
//   from, to (videos: seconds it shows; null = the whole video), hidden }.
// Drawn in list order: later layers on top.

let n = 0;
export const newLayerId = () => `l${Date.now().toString(36)}${(n++).toString(36)}`;

export function newLayer(type, accent = '#38bdf8') {
  const base = { id: newLayerId(), type, opacity: 1, shadow: true, from: null, to: null };
  if (type === 'text') return { ...base, x: 0.2, y: 0.42, w: 0.6, h: 0.08, text: 'Your text', size: 64, weight: 800, color: '#ffffff', fill: null, align: 'center', radius: 12 };
  if (type === 'box') return { ...base, x: 0.3, y: 0.4, w: 0.4, h: 0.12, fill: 'rgba(8,12,22,0.75)', stroke: accent, strokeW: 4, radius: 18 };
  if (type === 'circle') return { ...base, x: 0.4, y: 0.4, w: 0.2, h: 0.2 * 0.5625, fill: null, stroke: accent, strokeW: 8 };
  if (type === 'arrow') return { ...base, x: 0.3, y: 0.55, x2: 0.55, y2: 0.42, stroke: accent, strokeW: 12, w: 0, h: 0 };
  return { ...base, x: 0.35, y: 0.35, w: 0.3, h: 0.2 }; // image: sized to the picture when it loads
}

// The areas layers are measured on: R = { frame: { x, y, w, h }, map: { x, y, w, h } } (frame pixels).
const areaOf = (l, R) => (l.anchor === 'map' && R.map ? R.map : R.frame);
// A layer in frame pixels.
export function toAbs(l, R) {
  const a = areaOf(l, R);
  const out = { x: a.x + l.x * a.w, y: a.y + l.y * a.h, w: l.w * a.w, h: l.h * a.h, x2: a.x + (l.x2 ?? 0) * a.w, y2: a.y + (l.y2 ?? 0) * a.h };
  // Circles and images keep their proportions in any shape (centered where they were).
  if (l.ratio && (l.type === 'circle' || l.type === 'image' || l.type === 'clip')) {
    const h = out.w / l.ratio;
    out.y += (out.h - h) / 2;
    out.h = h;
  }
  return out;
}
// Frame pixels back to a layer's fractions, measured on the map when its middle is on the map.
export function fromAbs(l, abs, R) {
  const cx = l.type === 'arrow' ? (abs.x + abs.x2) / 2 : abs.x + abs.w / 2;
  const cy = l.type === 'arrow' ? (abs.y + abs.y2) / 2 : abs.y + abs.h / 2;
  const m = R.map;
  const anchor = m && cx >= m.x && cx <= m.x + m.w && cy >= m.y && cy <= m.y + m.h ? 'map' : 'frame';
  const a = anchor === 'map' ? m : R.frame;
  const out = { ...l, anchor, x: (abs.x - a.x) / a.w, y: (abs.y - a.y) / a.h, w: abs.w / a.w, h: abs.h / a.h };
  if (l.type === 'arrow') Object.assign(out, { x2: (abs.x2 - a.x) / a.w, y2: (abs.y2 - a.y) / a.h });
  if (l.type === 'circle' || l.type === 'image' || l.type === 'clip') out.ratio = abs.w / abs.h;
  return out;
}
export const visibleAt = (l, t) => !l.hidden && (t == null || ((l.from == null || t >= l.from) && (l.to == null || t < l.to)));

// Draws the layers showing at time t (t = null: a graphic). images: mediaId -> Image.
export function drawLayers(ctx, layers, t, images = {}, R) {
  const fw = ctx.canvas.width;
  const k = fw / 1080; // sizes scale with the frame's width
  for (const l of layers || []) {
    if (!visibleAt(l, t)) continue;
    const A = toAbs(l, R);
    ctx.save();
    ctx.globalAlpha = l.opacity ?? 1;
    if (l.shadow) {
      ctx.shadowColor = 'rgba(0,0,0,0.55)';
      ctx.shadowBlur = 16 * k;
      ctx.shadowOffsetY = 4 * k;
    }
    const { x, y, w, h } = A;
    if (l.type === 'box' || (l.type === 'text' && l.fill)) {
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, (l.radius || 0) * k);
      if (l.fill) {
        ctx.fillStyle = l.fill;
        ctx.fill();
      }
      if (l.type === 'box' && l.stroke && l.strokeW) {
        ctx.shadowColor = 'transparent';
        ctx.strokeStyle = l.stroke;
        ctx.lineWidth = l.strokeW * k;
        ctx.stroke();
      }
    }
    if (l.type === 'circle') {
      ctx.beginPath();
      ctx.ellipse(x + w / 2, y + h / 2, Math.abs(w / 2), Math.abs(h / 2), 0, 0, Math.PI * 2);
      if (l.fill) {
        ctx.fillStyle = l.fill;
        ctx.fill();
      }
      if (l.stroke && l.strokeW) {
        ctx.strokeStyle = l.stroke;
        ctx.lineWidth = l.strokeW * k;
        ctx.stroke();
      }
    }
    if (l.type === 'arrow') drawArrow(ctx, x, y, A.x2, A.y2, (l.strokeW || 10) * k, l.stroke || '#ffffff');
    if (l.type === 'clip') {
      // Your clip in a box (picture in picture), cropped to fill it.
      const v = images[l.mediaId];
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 18 * k);
      ctx.fillStyle = '#000';
      ctx.fill();
      ctx.clip();
      if (v && v.readyState >= 2 && v.videoWidth) {
        const s = Math.max(w / v.videoWidth, h / v.videoHeight);
        ctx.drawImage(v, x + (w - v.videoWidth * s) / 2, y + (h - v.videoHeight * s) / 2, v.videoWidth * s, v.videoHeight * s);
      }
      ctx.restore();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = l.stroke || '#ffffff';
      ctx.lineWidth = (l.strokeW ?? 5) * k;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 18 * k);
      ctx.stroke();
    }
    if (l.type === 'image') {
      const img = images[l.mediaId];
      if (img) ctx.drawImage(img, x, y, w, h);
      else {
        ctx.strokeStyle = 'rgba(255,255,255,0.4)';
        ctx.setLineDash([10, 8]);
        ctx.strokeRect(x, y, w, h);
      }
    }
    if (l.type === 'text') {
      ctx.fillStyle = l.color || '#ffffff';
      ctx.font = `${l.weight || 800} ${Math.round((l.size || 64) * k)}px ${l.font || 'Inter, system-ui, sans-serif'}`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = l.align || 'center';
      const lines = String(l.text || '').split('\n');
      const lh = (l.size || 64) * k * 1.15;
      const tx = l.align === 'left' ? x + 18 * k : l.align === 'right' ? x + w - 18 * k : x + w / 2;
      lines.forEach((line, i) => ctx.fillText(line, tx, y + h / 2 + (i - (lines.length - 1) / 2) * lh, Math.max(20, w - 24 * k)));
    }
    ctx.restore();
  }
}

function drawArrow(ctx, x1, y1, x2, y2, lw, color) {
  const a = Math.atan2(y2 - y1, x2 - x1);
  const head = Math.max(18, lw * 2.6);
  const bx = x2 - Math.cos(a) * head * 0.85;
  const by = y2 - Math.sin(a) * head * 0.85;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(bx, by);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - Math.cos(a - 0.45) * head, y2 - Math.sin(a - 0.45) * head);
  ctx.lineTo(x2 - Math.cos(a + 0.45) * head, y2 - Math.sin(a + 0.45) * head);
  ctx.closePath();
  ctx.fill();
}

// What's under a point (frame pixels): the topmost layer showing, and which
// part (a corner handle, an arrow end, or the body). sel: the selected id
// (its handles are checked first).
export function hitLayer(layers, px, py, R, t, sel) {
  const tol = 22 * (R.frame.w / 1080);
  const list = (layers || []).filter((l) => visibleAt(l, t));
  const s = list.find((l) => l.id === sel);
  if (s) {
    const A = toAbs(s, R);
    if (s.type === 'arrow') {
      if (Math.hypot(px - A.x2, py - A.y2) < tol) return { id: s.id, part: 'tip' };
      if (Math.hypot(px - A.x, py - A.y) < tol) return { id: s.id, part: 'tail' };
    } else for (const [part, cx, cy] of corners(A)) if (Math.hypot(px - cx, py - cy) < tol) return { id: s.id, part };
  }
  for (let i = list.length - 1; i >= 0; i--) {
    const A = toAbs(list[i], R);
    if (list[i].type === 'arrow') {
      if (distToSegment(px, py, A.x, A.y, A.x2, A.y2) < tol) return { id: list[i].id, part: 'body' };
    } else if (px >= A.x && px <= A.x + A.w && py >= A.y && py <= A.y + A.h) return { id: list[i].id, part: 'body' };
  }
  return null;
}
const corners = (A) => [
  ['nw', A.x, A.y],
  ['ne', A.x + A.w, A.y],
  ['sw', A.x, A.y + A.h],
  ['se', A.x + A.w, A.y + A.h],
];
function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

// Snapping: a layer's edges and middle to the frame's edges and middle and
// to other layers', within a few pixels. Returns the snapped box and the
// guide lines to show ({ v: [x...], h: [y...] } in frame pixels).
export function snapBox(box, others, fw, fh) {
  // box and others: frame pixels { x, y, w, h }.
  const tol = 10 * (fw / 1080);
  const xs = [0, fw / 2, fw];
  const ys = [0, fh / 2, fh];
  for (const o of others) {
    xs.push(o.x, o.x + o.w / 2, o.x + o.w);
    ys.push(o.y, o.y + o.h / 2, o.y + o.h);
  }
  const guides = { v: [], h: [] };
  const fit = (vals, targets, list) => {
    let best = null;
    for (const v of vals)
      for (const t of targets) {
        const d = t - v;
        if (Math.abs(d) <= tol && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, t };
      }
    if (best) list.push(best.t);
    return best ? best.d : 0;
  };
  const dx = fit([box.x, box.x + box.w / 2, box.x + box.w], xs, guides.v);
  const dy = fit([box.y, box.y + box.h / 2, box.y + box.h], ys, guides.h);
  return { box: { ...box, x: box.x + dx, y: box.y + dy }, guides };
}

export function drawGuides(ctx, guides) {
  if (!guides) return;
  ctx.save();
  ctx.strokeStyle = 'rgba(244,114,182,0.9)';
  ctx.lineWidth = 2;
  ctx.setLineDash([10, 6]);
  for (const x of guides.v) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, ctx.canvas.height);
    ctx.stroke();
  }
  for (const y of guides.h) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(ctx.canvas.width, y);
    ctx.stroke();
  }
  ctx.restore();
}

// The selected layer's outline and handles (preview only, never in the file).
export function drawSelection(ctx, l, R) {
  if (!l) return;
  const A = toAbs(l, R);
  ctx.save();
  ctx.strokeStyle = '#38bdf8';
  ctx.fillStyle = '#ffffff';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([8, 6]);
  if (l.type === 'arrow') {
    ctx.beginPath();
    ctx.moveTo(A.x, A.y);
    ctx.lineTo(A.x2, A.y2);
    ctx.stroke();
    ctx.setLineDash([]);
    for (const [x, y] of [
      [A.x, A.y],
      [A.x2, A.y2],
    ]) {
      ctx.beginPath();
      ctx.arc(x, y, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else {
    ctx.strokeRect(A.x, A.y, A.w, A.h);
    ctx.setLineDash([]);
    for (const [, x, y] of corners(A)) {
      ctx.beginPath();
      ctx.rect(x - 10, y - 10, 20, 20);
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.restore();
}
