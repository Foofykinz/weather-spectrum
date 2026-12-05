// What the editor draws over the preview (never into a file): the selection's
// outline and handles, snap guides and the marquee. ov: editor.overlay().
export function drawEditorOverlay(ctx, ov, k = 1) {
  if (!ov) return;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const line = (pts, close = true) => {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    if (close) ctx.closePath();
  };
  for (const b of ov.boxes) {
    line(b.corners);
    ctx.lineWidth = 2 * k;
    ctx.strokeStyle = b.locked ? 'rgba(251,191,36,0.9)' : '#38bdf8';
    ctx.setLineDash(b.type === 'group' ? [8 * k, 6 * k] : []);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  const h = ov.handles;
  if (h?.points) {
    for (const [x, y] of h.points) {
      ctx.beginPath();
      ctx.arc(x, y, 8 * k, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.lineWidth = 2 * k;
      ctx.strokeStyle = '#0284c7';
      ctx.stroke();
    }
  } else if (h) {
    const s = h.size;
    if (h.rotate) {
      line([h.at.n, h.rotate], false);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.5 * k;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(h.rotate[0], h.rotate[1], s * 0.8, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#0284c7';
      ctx.stroke();
      // While a group turns: by how much so far.
      if (ov.turned != null) {
        ctx.font = `700 ${Math.round(14 * k)}px Inter, system-ui, sans-serif`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        const t = `${ov.turned > 0 ? '+' : ''}${ov.turned}°`;
        const w = ctx.measureText(t).width + 10 * k;
        ctx.fillStyle = 'rgba(2,6,23,0.85)';
        ctx.fillRect(h.rotate[0] + s, h.rotate[1] - 11 * k, w, 22 * k);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(t, h.rotate[0] + s + 5 * k, h.rotate[1]);
      }
    }
    for (const [x, y] of Object.values(h.at)) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x - s / 2, y - s / 2, s, s);
      ctx.lineWidth = 1.5 * k;
      ctx.strokeStyle = '#0284c7';
      ctx.strokeRect(x - s / 2, y - s / 2, s, s);
    }
  }
  for (const g of ov.guides || []) {
    ctx.beginPath();
    if (g.x != null) {
      ctx.moveTo(g.x, 0);
      ctx.lineTo(g.x, ctx.canvas.height);
    } else {
      ctx.moveTo(0, g.y);
      ctx.lineTo(ctx.canvas.width, g.y);
    }
    ctx.strokeStyle = '#f472b6';
    ctx.lineWidth = 1.5 * k;
    ctx.stroke();
  }
  if (ov.marquee) {
    const m = ov.marquee;
    ctx.fillStyle = 'rgba(56,189,248,0.12)';
    ctx.fillRect(m.x, m.y, m.w, m.h);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.5 * k;
    ctx.strokeRect(m.x, m.y, m.w, m.h);
  }
  ctx.restore();
}
