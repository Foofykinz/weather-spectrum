// The map projection every Studio map uses: spherical (Web) Mercator in
// degrees. World x is longitude; world y is the Mercator latitude, also in
// degrees, so tile maths and the camera ({ cx, cy, k }: the world point in the
// middle of the map and map pixels per world degree) stay simple.
//
// No DOM here: the forecast geometry tests import it in Node.

const RAD = Math.PI / 180;
// Web Mercator's limit (the y of the edge of the world at zoom 0).
export const MAX_LAT = 85.0511287798;
const clampLat = (lat) => Math.max(-MAX_LAT, Math.min(MAX_LAT, lat));

// [lon, lat] -> world [x, y]
export const lonLatToWorld = ([lon, lat]) => [lon, Math.log(Math.tan(Math.PI / 4 + (clampLat(lat) * RAD) / 2)) / RAD];
// world [x, y] -> [lon, lat]
export const worldToLonLat = ([x, y]) => [x, Math.atan(Math.sinh(y * RAD)) / RAD];

// World <-> pixels of a map area M ({ x, y, w, h } in frame pixels) seen by cam.
export const worldToFrame = ([wx, wy], cam, M) => [M.x + M.w / 2 + (wx - cam.cx) * cam.k, M.y + M.h / 2 - (wy - cam.cy) * cam.k];
export const frameToWorld = ([fx, fy], cam, M) => [cam.cx + (fx - M.x - M.w / 2) / cam.k, cam.cy - (fy - M.y - M.h / 2) / cam.k];
export const lonLatToFrame = (p, cam, M) => worldToFrame(lonLatToWorld(p), cam, M);
export const frameToLonLat = (p, cam, M) => worldToLonLat(frameToWorld(p, cam, M));

// A pointer's client position -> frame pixels of a canvas shown at any CSS
// size. rect: the canvas's getBoundingClientRect(); the canvas keeps its own
// pixel size (the export size), so the device pixel ratio never enters.
export const clientToFrame = (clientX, clientY, rect, canvasW, canvasH) => [((clientX - rect.left) / rect.width) * canvasW, ((clientY - rect.top) / rect.height) * canvasH];

// The camera that shows a lon/lat box ({ w, e, s, n }) whole in map area M
// (pad < 1 leaves a margin). The box is the geographic framing; each shape
// fits it, so the same area shows in every format.
export function camForBox(box, M, pad = 1) {
  const [x0, y0] = lonLatToWorld([box.w, box.s]);
  const [x1, y1] = lonLatToWorld([box.e, box.n]);
  const k = Math.min(M.w / Math.max(1e-9, x1 - x0), M.h / Math.max(1e-9, y1 - y0)) * pad;
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, k };
}
// The lon/lat box a camera shows in map area M (the inverse of camForBox, pad 1).
export function boxOfCam(cam, M) {
  const [w, n] = worldToLonLat([cam.cx - M.w / 2 / cam.k, cam.cy + M.h / 2 / cam.k]);
  const [e, s] = worldToLonLat([cam.cx + M.w / 2 / cam.k, cam.cy - M.h / 2 / cam.k]);
  return { w, e, s, n };
}
