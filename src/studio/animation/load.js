// Loads what an Animation Corner spec needs and returns its view + region.
// Heavy product modules are imported on demand (Studio stays lean).

import { regionOf } from './region.js';
import { stateShapes } from '../stats/prelim.js';
import { createStatsStore } from '../stats/store.js';

let shapesP = null; // decoded state outlines, once per session (small, ~0.5 MB)
export function loadStateShapes() {
  shapesP ||= fetch('/data/stats/geo-states.json')
    .then((r) => {
      if (!r.ok) throw new Error(`State outlines: HTTP ${r.status}`);
      return r.json();
    })
    .then(stateShapes)
    .catch((e) => {
      shapesP = null; // never cache a failure
      throw e;
    });
  return shapesP;
}

let store = null;
const statsStore = () => (store ||= createStatsStore({ base: '/data/stats' }));

export async function loadAnimation(spec, { signal, onProgress } = {}) {
  const shapes = await loadStateShapes();
  const region = regionOf(spec.data?.region || { kind: 'national' }, shapes);
  const d = spec.data || {};
  if (spec.product === 'lightning') {
    const [{ loadLightning }, { createLightningView }] = await Promise.all([import('./products/lightning.js'), import('./products/lightningView.js')]);
    const data = await loadLightning({ from: d.from, to: d.to, region, stepMinutes: d.step || 60, signal, onProgress });
    if (!data.frames.length) throw Object.assign(new Error(`No lightning archive is available for ${d.from}${d.to !== d.from ? ` to ${d.to}` : ''} yet.`), { code: 'NO_ARCHIVE' });
    return { view: createLightningView(data, { region }), region };
  }
  if (spec.product === 'mesh') {
    const [{ loadMesh }, { createMeshView }] = await Promise.all([import('./products/mesh.js'), import('./products/meshView.js')]);
    const data = await loadMesh({ from: d.from, to: d.to, region, signal, onProgress });
    if (!data.frames.length) throw Object.assign(new Error(`No radar hail (MESH) days are in the archive for ${d.from} to ${d.to} yet.`), { code: 'NO_ARCHIVE' });
    return { view: createMeshView(data, spec, { region }), region };
  }
  const [{ loadEventRecords }, { createEventsView }] = await Promise.all([import('./products/events.js'), import('./products/eventsView.js')]);
  const rec = await loadEventRecords({ hazard: spec.product, region, from: d.from, to: d.to, store: statsStore(), min: d.min ?? null, signal, onProgress });
  if (!rec.items.length) throw new Error(`No ${spec.product === 'tornado' ? 'tornadoes' : `${spec.product} reports`} on record for ${region.label} in that time.`);
  return { view: createEventsView(rec, spec, { region }), region };
}
