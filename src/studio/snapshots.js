// Data kept as it was ("pinned"): an official product on a map, saved when you
// pin it, so a project shows that version from then on instead of the newest.
// Kept in this browser (IndexedDB 'snapshots'); a pinned product always keeps
// its own issue or scan time in its credit, so it never passes as current.
//
// Areas (outlooks, rainfall, warnings) are kept whole. A radar scan is kept as
// the archive key of that exact scan and loaded again from the NOAA archive; a
// satellite picture as the address of that exact time's imagery.
//
// snapshotOf(refId, data) -> a record to store (no DOM objects in it)
// loadSnapshot(id) -> data for the map, as when it was pinned

import { run, newId } from './db.js';
import { fetchLevel3Key } from '../radar/providers/level3';
import { RADAR_PRODUCTS } from './radarWarning';
import { inUseElsewhere } from './inUse.js';

export function snapshotOf(refId, data) {
  if (!data) throw new Error('There is nothing loaded to keep yet.');
  const base = { id: newId(), refId, savedAt: Date.now(), label: data.label, short: data.short, credit: data.credit, cite: data.cite };
  if (data.items) return { ...base, items: data.items.map((it) => ({ rings: it.rings, fill: it.fill, stroke: it.stroke, ...(it.hatch ? { hatch: it.hatch } : {}) })) };
  if (data.radar) {
    if (!data.scanKey) throw new Error("This radar scan can't be kept (its archive key is unknown).");
    return { ...base, site: data.site, scanKey: data.scanKey };
  }
  if (data.satellite) return { ...base, satellite: { ...data.satellite } };
  throw new Error("This product can't be kept.");
}

export const putSnapshot = (rec) => run('snapshots', 'readwrite', (s) => s.put(rec)).then(() => rec);
export const getSnapshot = (id) => run('snapshots', 'readonly', (s) => s.get(id));

export async function loadSnapshot(id) {
  const rec = await getSnapshot(id);
  if (!rec) throw new Error('The kept version is no longer saved in this browser.');
  const out = { id: rec.refId, label: rec.label, short: rec.short, credit: rec.credit, cite: rec.cite, pinnedAt: rec.savedAt };
  if (rec.items) return { ...out, items: rec.items };
  if (rec.satellite) return { ...out, satellite: rec.satellite };
  if (rec.scanKey) {
    let res;
    try {
      res = await fetchLevel3Key(rec.scanKey, RADAR_PRODUCTS.ref.colors, { drawSize: 1024 });
    } catch {
      throw new Error("The kept radar scan couldn't be loaded again from the NOAA archive.");
    }
    return { ...out, site: rec.site, scanKey: rec.scanKey, radar: { details: res.details } };
  }
  throw new Error('The kept version is damaged.');
}

// Kept versions nothing uses any more (no saved project, design or open tab), a day after they were made.
export async function sweepSnapshots(keep = new Set()) {
  const [projects, designs, snaps] = await Promise.all([run('projects', 'readonly', (s) => s.getAll()), run('designs', 'readonly', (s) => s.getAll()).catch(() => []), run('snapshots', 'readonly', (s) => s.getAll())]);
  const used = new Set([...keep, ...inUseElsewhere()]);
  const scan = (els) => {
    for (const e of els || []) for (const l of e?.map?.layers || []) if (l?.pin) used.add(l.pin);
  };
  for (const p of projects || []) scan(p.state?.composition?.elements);
  for (const d of designs || []) scan(d.elements);
  const old = (snaps || []).filter((r) => !used.has(r.id) && Date.now() - r.savedAt > 86400e3);
  for (const r of old) await run('snapshots', 'readwrite', (s) => s.delete(r.id));
  return old.length;
}
