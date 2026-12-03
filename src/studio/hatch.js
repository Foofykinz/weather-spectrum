// SPC's hatched areas, drawn as a fill pattern (shared by the post, briefing and map layers).
// Hatching, denser with each intensity group: single lines (group 1, or SPC's old significant
// area), crossed (group 2), crossed and close (group 3).
const hatches = {};
export const hatchFor = (level = 1) => {
  const n = Math.max(1, Math.min(3, level));
  if (!hatches[n] && typeof document !== 'undefined') {
    const size = n === 3 ? 11 : 16;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d');
    g.strokeStyle = 'rgba(0,0,0,0.8)';
    g.lineWidth = n === 3 ? 2.2 : 2.5;
    g.beginPath();
    g.moveTo(0, size);
    g.lineTo(size, 0);
    if (n > 1) {
      g.moveTo(0, 0);
      g.lineTo(size, size);
    }
    g.stroke();
    hatches[n] = g.createPattern(c, 'repeat');
  }
  return hatches[n] || 'rgba(0,0,0,0.3)';
};
