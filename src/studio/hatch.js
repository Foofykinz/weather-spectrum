// SPC's hatched areas, drawn as a fill pattern (shared by the post, briefing and map layers).
// Hatching, denser with each intensity group: single lines (group 1, or SPC's old significant
// area), crossed (group 2), crossed and close (group 3). The weight is how heavy the lines are:
// light, medium (the default) or bold (the original, heavier look). The pattern (single,
// crossed, close) is what tells the groups apart, so it's the same at every weight.
export const HATCH_WEIGHTS = {
  light: { width: 1.2, alpha: 0.5 },
  medium: { width: 1.7, alpha: 0.65 },
  bold: { width: 2.5, alpha: 0.8 },
};
const hatches = {};
export const hatchFor = (level = 1, weight = 'medium') => {
  const n = Math.max(1, Math.min(3, level));
  const wt = HATCH_WEIGHTS[weight] ? weight : 'medium';
  const key = `${n}|${wt}`;
  if (!hatches[key] && typeof document !== 'undefined') {
    const { width, alpha } = HATCH_WEIGHTS[wt];
    const size = n === 3 ? 11 : 16;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d');
    g.strokeStyle = `rgba(0,0,0,${alpha})`;
    g.lineWidth = n === 3 ? width * 0.88 : width;
    g.beginPath();
    g.moveTo(0, size);
    g.lineTo(size, 0);
    if (n > 1) {
      g.moveTo(0, 0);
      g.lineTo(size, size);
    }
    g.stroke();
    hatches[key] = g.createPattern(c, 'repeat');
  }
  return hatches[key] || 'rgba(0,0,0,0.3)';
};
