import React, { useState } from 'react';
import { ColorField, Segmented, Toggle, chipCls, labelCls } from './fields';
import { STATE_NAMES } from '../../../studio/stats/catalog';
import { COUNTY_SOURCES, PRODUCTS, REPORT_KINDS, OWN_DEFAULT_CLASSES } from '../../../studio/stats/county';

// The statistics map's other data (plan L5a, src/studio/stats/county.js): a state's counties
// shaded by NWS warnings, storm reports, damage surveys, an SPC outlook or your own values.
// Every change is one undo step through the editor.

const selCls = 'w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100 disabled:opacity-50';
const inCls = 'min-w-0 flex-1 rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-xs text-slate-100 disabled:opacity-50';
const Note = ({ children }) => <p className="rounded-md bg-slate-900 px-2 py-1 text-[11px] leading-snug text-slate-400">{children}</p>;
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

// countyNames: { 'OK109': 'Oklahoma', ... } once the outlines are in (null before).
export function CountyDataSection({ el, set, countyNames }) {
  const d = el.data || {};
  const q = d.q || {};
  const disabled = d.mode === 'pinned';
  const setQ = (patch) => {
    const next = { ...q, ...patch };
    for (const k of Object.keys(next)) if (next[k] == null) delete next[k];
    set({ data: { ...d, q: next } });
  };
  const setM = (patch) => set({ smap: { ...(el.smap || {}), ...patch } });
  const st = q.states?.[0] || 'OK';
  const countiesOf = (s) => (countyNames ? Object.entries(countyNames).filter(([k]) => k.startsWith(s)).sort((a, b) => a[1].localeCompare(b[1])) : []);
  const [nbState, setNbState] = useState('');
  const [pick, setPick] = useState('');
  const extra = q.extra || [];
  const dates = (
    <div className="space-y-1">
      <span className={labelCls}>Storm days (12Z to 12Z)</span>
      <div className="flex items-center gap-1.5">
        <input type="date" value={q.from || ''} disabled={disabled} onChange={(e) => setQ({ from: e.target.value || null, ...(q.to && e.target.value > q.to ? { to: e.target.value } : {}) })} className={inCls} aria-label="From" />
        <span className="text-[11px] text-slate-500">to</span>
        <input type="date" value={q.to || q.from || ''} min={q.from || undefined} disabled={disabled} onChange={(e) => setQ({ to: e.target.value || null })} className={inCls} aria-label="To" />
      </div>
    </div>
  );
  const classes = q.classes || OWN_DEFAULT_CLASSES;
  const values = q.values || {};
  return (
    <div className="space-y-2.5">
      <label className="flex items-center gap-2 text-xs text-slate-300">
        <span className="w-20 shrink-0 text-slate-400">State</span>
        <select value={st} disabled={disabled} onChange={(e) => setQ({ states: [e.target.value], extra: null, values: q.source === 'own' ? {} : q.values })} className={selCls} aria-label="State">
          {Object.entries(STATE_NAMES).map(([s, n]) => (
            <option key={s} value={s}>
              {n}
            </option>
          ))}
        </select>
      </label>

      {q.source === 'warnings' && (
        <>
          <label className="flex items-center gap-2 text-xs text-slate-300">
            <span className="w-20 shrink-0 text-slate-400">Product</span>
            <select value={`${q.phen || 'TO'}.${q.sig || 'W'}`} disabled={disabled} onChange={(e) => setQ({ phen: e.target.value.slice(0, 2), sig: e.target.value.slice(3) })} className={selCls} aria-label="Warning or watch">
              {Object.entries(PRODUCTS).map(([k, p]) => (
                <option key={k} value={k}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <Segmented label="Shows" value={q.measure === 'any' ? 'any' : 'count'} options={[['count', 'How many', 'How many times each county was named'], ['any', 'Warned or not', 'Each county named at least once, in the NWS color']]} onChange={(v) => !disabled && setQ({ measure: v })} />
          {dates}
        </>
      )}
      {q.source === 'reports' && (
        <>
          <div className="space-y-1">
            <span className={labelCls}>Reports of</span>
            <div className="flex flex-wrap gap-1">
              {Object.entries(REPORT_KINDS).map(([k, label]) => {
                const kinds = q.kinds?.length ? q.kinds : Object.keys(REPORT_KINDS);
                const on = kinds.includes(k);
                return (
                  <button key={k} type="button" disabled={disabled || (on && kinds.length === 1)} className={chipCls(on)} aria-pressed={on} onClick={() => setQ({ kinds: on ? kinds.filter((x) => x !== k) : [...kinds, k] })}>
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
          {dates}
        </>
      )}
      {q.source === 'surveys' && (
        <>
          {dates}
          <Toggle label="Draw the surveyed paths" checked={el.smap?.paths !== false} onChange={(v) => setM({ paths: v ? null : false })} />
        </>
      )}
      {q.source === 'outlook' && (
        <>
          <Segmented label="Day" value={String(q.day || 1)} options={[['1', 'Day 1'], ['2', 'Day 2'], ['3', 'Day 3']]} onChange={(v) => !disabled && setQ({ day: Number(v) })} />
          <Segmented label="Issued" value={q.at ? 'past' : 'now'} options={[['now', 'The current one'], ['past', 'In effect at a time']]} onChange={(v) => !disabled && setQ({ at: v === 'now' ? null : new Date(Date.now() - 86400e3).toISOString().slice(0, 16) + 'Z' })} />
          {q.at && (
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <span className="w-20 shrink-0 text-slate-400">At (UTC)</span>
              <input type="datetime-local" value={String(q.at).slice(0, 16)} disabled={disabled} onChange={(e) => e.target.value && setQ({ at: `${e.target.value}Z` })} className={inCls} aria-label="In effect at (UTC)" />
            </label>
          )}
        </>
      )}
      {q.source === 'own' && (
        <div className="space-y-1.5">
          <span className={labelCls}>Your categories</span>
          {classes.map((c, i) => (
            <div key={i} className="flex items-center gap-1.5">
              <input value={c.label} disabled={disabled} onChange={(e) => setQ({ classes: classes.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} className={inCls} aria-label={`Category ${i + 1} name`} />
              <div className="w-24 shrink-0">
                <ColorField value={c.color} alpha={false} onChange={(v) => setQ({ classes: classes.map((x, j) => (j === i ? { ...x, color: v } : x)) })} />
              </div>
              {classes.length > 1 && (
                <button
                  type="button"
                  disabled={disabled}
                  className="text-[11px] text-slate-500 hover:text-red-200"
                  aria-label={`Remove ${c.label}`}
                  onClick={() => {
                    // Counties set to it become not set; those after it move down one.
                    const next = {};
                    for (const [k, v] of Object.entries(values)) if (v === 'pending') next[k] = v;
                    else if (v < i) next[k] = v;
                    else if (v > i) next[k] = v - 1;
                    setQ({ classes: classes.filter((_, j) => j !== i), values: next });
                  }}
                >
                  ✕
                </button>
              )}
            </div>
          ))}
          {classes.length < 7 && (
            <button type="button" disabled={disabled} className={chipCls(false)} onClick={() => setQ({ classes: [...classes, { label: `Category ${classes.length + 1}`, color: '#94a3b8' }] })}>
              Add a category
            </button>
          )}
          <span className={labelCls}>Set a county</span>
          <div className="flex items-center gap-1.5">
            <select value={pick} onChange={(e) => setPick(e.target.value)} className={inCls} aria-label="County">
              <option value="">{countyNames ? 'Choose a county' : 'Loading counties...'}</option>
              {[...countiesOf(st), ...extra.map((k) => [k, `${countyNames?.[k] || k} (${k.slice(0, 2)})`])].map(([k, n]) => (
                <option key={k} value={k}>
                  {n}
                  {values[k] != null ? `: ${values[k] === 'pending' ? 'Pending' : classes[values[k]]?.label || ''}` : ''}
                </option>
              ))}
            </select>
            <select
              value={pick && values[pick] != null ? String(values[pick]) : ''}
              disabled={disabled || !pick}
              onChange={(e) => {
                const v = e.target.value;
                const next = { ...values };
                if (v === '') delete next[pick];
                else next[pick] = v === 'pending' ? 'pending' : Number(v);
                setQ({ values: next });
              }}
              className={inCls}
              aria-label="Its value"
            >
              <option value="">Not set</option>
              {classes.map((c, i) => (
                <option key={i} value={i}>
                  {c.label}
                </option>
              ))}
              <option value="pending">Pending (hatched)</option>
            </select>
          </div>
          <Note>Your own values are labeled as yours in the credit, never as an official product.</Note>
        </div>
      )}

      <div className="space-y-1">
        <span className={labelCls}>Across the state line</span>
        {extra.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {extra.map((k) => (
              <span key={k} className="flex items-center gap-1 rounded border border-slate-700 px-1 text-[11px] text-slate-300">
                {countyNames?.[k] || k}, {k.slice(0, 2)}
                {!disabled && (
                  <button type="button" className="text-slate-500 hover:text-white" onClick={() => setQ({ extra: extra.filter((x) => x !== k).length ? extra.filter((x) => x !== k) : null })} aria-label={`Remove ${countyNames?.[k] || k}`}>
                    ✕
                  </button>
                )}
              </span>
            ))}
          </div>
        )}
        <div className="flex items-center gap-1.5">
          <select value={nbState} disabled={disabled} onChange={(e) => setNbState(e.target.value)} className={inCls} aria-label="Neighboring state">
            <option value="">A neighbor's county: state</option>
            {Object.entries(STATE_NAMES)
              .filter(([s]) => s !== st)
              .map(([s, n]) => (
                <option key={s} value={s}>
                  {n}
                </option>
              ))}
          </select>
          <select value="" disabled={disabled || !nbState} onChange={(e) => e.target.value && setQ({ extra: [...extra, e.target.value] })} className={inCls} aria-label="Neighbor's county">
            <option value="">County</option>
            {countiesOf(nbState)
              .filter(([k]) => !extra.includes(k))
              .map(([k, n]) => (
                <option key={k} value={k}>
                  {n}
                </option>
              ))}
          </select>
        </div>
      </div>
      <Segmented label="County names" value={el.smap?.countyLabels || 'none'} options={[['none', 'None'], ['data', 'With data'], ['all', 'All that fit']]} onChange={(v) => setM({ countyLabels: v === 'none' ? null : v })} />
    </div>
  );
}
