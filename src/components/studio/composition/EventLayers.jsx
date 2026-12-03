import React from 'react';
import { Slider, Toggle, ColorField, chipCls } from './fields';
import { EVENT_HAZARDS, eventDefaults, eventClasses } from '../../../studio/stats/events';
import { STATE_NAMES } from '../../../studio/stats/catalog';

// Storm records on a map panel (stats/events.js): tornado tracks, hail and
// wind reports for dates you choose, with what each mark is said plainly.
const MINS = {
  tornado: [
    ['', 'Every rating'],
    ['1', '(E)F1 or stronger'],
    ['2', '(E)F2 or stronger'],
    ['3', '(E)F3 or stronger'],
    ['4', '(E)F4 or stronger'],
  ],
  hail: [
    ['', 'Every size'],
    ['1', '1 inch or larger'],
    ['2', '2 inches or larger'],
    ['3', '3 inches or larger'],
  ],
  wind: [
    ['', 'Every report'],
    ['65', '65 mph or more'],
    ['80', '80 mph or more'],
  ],
};
const sel = 'min-w-0 flex-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs';

// The records' colors (each rating, size or speed class, and unrated): the marks and the key both use them.
function EventColors({ hazard, mode, own, set }) {
  const cls = eventClasses(hazard, mode, own);
  const name = (r) => (hazard === 'tornado' ? `EF${r.label}` : r.label);
  return (
    <details className="text-xs text-slate-300">
      <summary className="cursor-pointer text-[11px] text-slate-400">Colors</summary>
      <div className="mt-1 space-y-1">
        {cls.rows.map((r, i) => (
          <ColorField key={i} label={name(r)} value={r.color} alpha={false} onChange={(v) => set({ ...(own || {}), [i]: v })} />
        ))}
        <ColorField label={hazard === 'tornado' ? 'Unrated' : 'Not given'} value={cls.unknown} alpha={false} onChange={(v) => set({ ...(own || {}), unknown: v })} />
        {own && Object.keys(own).length > 0 && (
          <button type="button" className="text-[11px] text-sky-300 hover:underline" onClick={() => set(null)}>
            Reset colors
          </button>
        )}
      </div>
    </details>
  );
}

export function EventLayers({ el, setMap, map }) {
  const m = el.map;
  const list = map.events(el);
  const finalYear = map.finalYear();
  const patch = (at, fn) => setMap({ layers: m.layers.map((l, j) => (j === at ? fn(l) : l)) });
  const setSpec = (at, p) => patch(at, (l) => ({ ...l, events: { ...l.events, ...p } }));
  return (
    <div className="space-y-1.5" aria-label="Storm records on this map">
      <span className="text-xs text-slate-400">Storm records on this map</span>
      {list.map(({ at, layer, status, why, failed, words }) => {
        const e = layer.events;
        return (
          <div key={at} className="space-y-1.5 rounded-md border border-slate-800 p-1.5">
            <div className="flex items-center gap-2">
              <select value={e.hazard} onChange={(x) => setSpec(at, { hazard: x.target.value, min: null, measured: false })} className={sel} aria-label="Storm records to show">
                {EVENT_HAZARDS.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.label}
                  </option>
                ))}
              </select>
              <button type="button" className="text-[11px] text-red-200 hover:underline" onClick={() => setMap({ layers: m.layers.filter((_, j) => j !== at) })}>
                Remove
              </button>
            </div>
            <div className="flex items-center gap-1.5 text-xs text-slate-300">
              <input type="date" value={e.from} min="1950-01-01" max={`${finalYear}-12-31`} onChange={(x) => x.target.value && setSpec(at, { from: x.target.value })} className={sel} aria-label="Records from" />
              <span className="text-slate-500">to</span>
              <input type="date" value={e.to} min="1950-01-01" max={`${finalYear}-12-31`} onChange={(x) => x.target.value && setSpec(at, { to: x.target.value })} className={sel} aria-label="Records to" />
            </div>
            <div className="flex items-center gap-1.5">
              <select value={(e.states || [])[0] || ''} onChange={(x) => setSpec(at, { states: x.target.value ? [x.target.value] : [] })} className={sel} aria-label="Records in">
                <option value="">Every state</option>
                {Object.entries(STATE_NAMES)
                  .sort((a, b) => a[1].localeCompare(b[1]))
                  .map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
              </select>
              <select value={e.min == null ? '' : String(e.min)} onChange={(x) => setSpec(at, { min: x.target.value === '' ? null : Number(x.target.value) })} className={sel} aria-label="Smallest shown">
                {MINS[e.hazard].map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            {e.hazard === 'wind' && <Toggle label="Measured gusts only" checked={!!e.measured} onChange={(v) => setSpec(at, { measured: v })} />}
            <Toggle label="Key on the map" checked={layer.key !== false} onChange={(v) => patch(at, (l) => ({ ...l, key: v }))} />
            <Slider label="Opacity" value={layer.opacity ?? 0.9} min={0.1} max={1} step={0.05} onChange={(v) => patch(at, (l) => ({ ...l, opacity: v }))} show={(v) => `${Math.round(v * 100)}%`} />
            <EventColors hazard={e.hazard} mode={m.basemap === 'terrain' ? 'light' : 'dark'} own={layer.colors} set={(colors) => patch(at, (l) => ({ ...l, colors }))} />
            <p className={`text-[11px] leading-snug ${status === 'unavailable' ? 'text-amber-200' : 'text-slate-500'}`} role="status">
              {status === 'loading' ? 'Loading the records...' : status === 'unavailable' ? `Not shown: ${why}` : `${words.title}. ${words.what}.`}
            </p>
            {failed && (
              <button type="button" className={chipCls(false)} onClick={() => map.retryEvents(e)}>
                Try again
              </button>
            )}
          </div>
        );
      })}
      <select
        value=""
        onChange={(x) => x.target.value && setMap({ layers: [...(m.layers || []), eventDefaults(x.target.value, finalYear)] })}
        className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs"
        aria-label="Add storm records"
      >
        <option value="">Add storm records...</option>
        {EVENT_HAZARDS.map((h) => (
          <option key={h.id} value={h.id}>
            {h.label}
          </option>
        ))}
      </select>
      <p className="text-[11px] leading-snug text-slate-500">From the Storm Prediction Center&apos;s records (final through {finalYear}). Tornado tracks are straight lines from where each began to where it ended, not surveyed paths; hail and wind are individual reports. The map&apos;s credit says so.</p>
    </div>
  );
}
