import React from 'react';
import { COUNTY_SOURCES, OWN_DEFAULT_CLASSES } from '../../../studio/stats/countyKinds';

// The statistics map's "Data" choice (plan L5a), kept apart from the county data panel
// (CountySection.jsx), which is loaded only when a county source is chosen.

export const selCls = 'w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100 disabled:opacity-50';
const ymd = (t) => new Date(t).toISOString().slice(0, 10);
// The last whole storm day (12Z to 12Z) before now.
export const lastStormDay = (now = Date.now()) => ymd(now - 12 * 3600e3 - 86400e3);

// The query a source starts with (the state kept).
export function sourceDefaults(source, q = {}, now = Date.now()) {
  const states = q.states?.length ? [q.states[0]] : ['OK'];
  const day = q.from || lastStormDay(now);
  const base = { source, states, group: 'county', ...(q.extra?.length ? { extra: q.extra } : {}) };
  if (source === 'warnings') return { ...base, phen: 'TO', sig: 'W', measure: 'count', from: day, to: q.to || day };
  if (source === 'reports') return { ...base, from: day, to: q.to || day };
  if (source === 'surveys') return { ...base, from: day, to: q.to || day };
  if (source === 'outlook') return { ...base, day: 1, at: null };
  if (source === 'own') return { ...base, classes: OWN_DEFAULT_CLASSES.map((c) => ({ ...c })), values: {} };
  return { hazard: 'tornado', measure: 'count', group: 'county', states };
}

// The "Data" choice at the top of a statistics map's Statistic section.
export function SourcePicker({ el, set }) {
  const d = el.data || {};
  const q = d.q || {};
  const source = q.source || 'records';
  return (
    <label className="flex items-center gap-2 text-xs text-slate-300">
      <span className="w-20 shrink-0 text-slate-400">Data</span>
      <select
        value={source}
        disabled={d.mode === 'pinned'}
        onChange={(e) => set({ data: { ...d, q: sourceDefaults(e.target.value, q) }, smap: { ...(el.smap || {}), level: 'county', labels: 'none' } })}
        className={selCls}
        aria-label="Data"
      >
        {Object.entries(COUNTY_SOURCES).map(([id, s]) => (
          <option key={id} value={id}>
            {s.label}
          </option>
        ))}
      </select>
    </label>
  );
}
