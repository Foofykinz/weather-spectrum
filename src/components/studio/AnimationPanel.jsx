import React, { useEffect, useState } from 'react';
import { animTemplate } from '../../studio/animation/templates';
import { PRESETS } from '../../studio/animation/presets';
import { RAMPS } from '../../studio/animation/ramps';
import { STATES } from '../../warnings/history';

// Animation Corner's settings for the template being edited (src/studio/animation).
// Everything here writes the composition's doc.anim through anim.update(), so it is
// saved with the project and undoable like any other edit.

const chip = (on) =>
  `rounded-md border px-2 py-1 text-xs transition ${on ? 'border-sky-400/70 bg-sky-500/15 text-sky-100' : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'}`;
const label = 'mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-400';
const input = 'w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100 focus:border-sky-400 focus:outline-none';
// The smallest report a template includes (data.min, in the records' own units: hail inches,
// wind knots, tornado rating). null = every record.
const MIN_CHOICES = {
  hail: [[null, 'All reports'], [1, '1 in or larger'], [2, '2 in or larger (significant)'], [3, '3 in or larger']],
  wind: [[null, 'All reports'], [50, '58 mph or more'], [65, '75 mph or more (significant)']],
  tornado: [[null, 'All tornadoes'], [1, 'F1/EF1 or stronger'], [2, 'F2/EF2 or stronger (significant)']],
};
const LOWER48 = Object.keys(STATES).filter((s) => !['AK', 'HI', 'DC', 'PR'].includes(s)).sort();

function Num({ value, onChange, min, max, step = 1, suffix }) {
  const [v, setV] = useState(String(value ?? ''));
  useEffect(() => setV(String(value ?? '')), [value]);
  return (
    <span className="flex items-center gap-1">
      <input
        className={`${input} w-16`}
        type="number"
        min={min}
        max={max}
        step={step}
        value={v}
        onChange={(e) => setV(e.target.value)}
        onBlur={() => {
          const n = Math.max(min, Math.min(max, +v));
          if (Number.isFinite(n)) onChange(n);
          else setV(String(value));
        }}
      />
      {suffix && <span className="text-[11px] text-slate-500">{suffix}</span>}
    </span>
  );
}

export default function AnimationPanel({ anim, template }) {
  const t = animTemplate(template);
  const spec = anim.spec;
  const region = spec?.data?.region || { kind: 'national' };
  const [area, setArea] = useState(region);
  useEffect(() => setArea(region), [JSON.stringify(region)]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!t || !spec) return null;
  const d = spec.data || {};
  const pb = spec.playback || {};
  const look = spec.look || {};
  // Lightning: more than 62 days goes a day at a time (hourly and 10-minute steps hold every
  // 10-minute frame in memory; the daily archive holds one frame a day, up to a year).
  const spanDays = (dd) => Math.round((Date.parse(`${dd.to}T00:00:00Z`) - Date.parse(`${dd.from}T00:00:00Z`)) / 86400000) + 1;
  const setData = (patch) => {
    const next = { ...d, ...patch };
    if (t.product === 'lightning' && (next.step || 60) < 1440 && spanDays(next) > 62) patch = { ...patch, step: 1440 };
    anim.update({ data: patch });
  };
  const longLightning = t.product === 'lightning' && spanDays(d) > 62;
  const isDensity = t.kind === 'density';
  const isReveal = t.kind === 'reveal';
  const p = anim.progress;
  return (
    <div className="space-y-4" data-anim-panel data-anim-status={anim.status}>
      {anim.status === 'loading' && (
        <p className="text-xs text-slate-400" role="status">
          Loading {p ? `${p.what} (${p.done} of ${p.total})` : 'the records'}…
        </p>
      )}
      {anim.status === 'error' && (
        <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-xs text-amber-100" role="alert">
          {anim.error}
          {anim.code === 'NO_ARCHIVE' && <p className="mt-1 text-amber-200/80">Animation Corner only shows observed data: days not yet processed into the archive are not drawn as empty.</p>}
        </div>
      )}

      <div>
        <span className={label}>Look</span>
        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map((x) => (
            <button key={x.id} type="button" title={x.blurb} className={chip((spec.preset || 'cinematic') === x.id)} onClick={() => anim.relayout({ preset: x.id })}>
              {x.label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <span className={label}>Area</span>
        <div className="mb-2 flex flex-wrap gap-1.5">
          {[
            ['national', 'Lower 48'],
            ['states', 'State'],
            ['radius', 'Around a point'],
            ['box', 'Custom box'],
          ].map(([k, l]) => (
            <button
              key={k}
              type="button"
              className={chip(area.kind === k)}
              onClick={() =>
                setArea(
                  k === 'national' ? { kind: 'national' } : k === 'states' ? { kind: 'states', states: region.states || ['KS'] } : k === 'radius' ? { kind: 'radius', center: region.center || [-97.52, 35.47], miles: region.miles || 150, label: region.label || 'Oklahoma City' } : { kind: 'box', box: region.box || { w: -104, e: -90, s: 33, n: 42 }, label: region.label || 'Custom area' }
                )
              }
            >
              {l}
            </button>
          ))}
        </div>
        {area.kind === 'states' && (
          <select className={input} multiple size={5} value={area.states} onChange={(e) => setArea({ kind: 'states', states: [...e.target.selectedOptions].map((o) => o.value) })} aria-label="States">
            {LOWER48.map((s) => (
              <option key={s} value={s}>
                {STATES[s]}
              </option>
            ))}
          </select>
        )}
        {area.kind === 'radius' && (
          <div className="grid grid-cols-2 gap-2 text-xs text-slate-300">
            <label>
              Place name
              <input className={input} value={area.label || ''} onChange={(e) => setArea({ ...area, label: e.target.value })} />
            </label>
            <label>
              Miles
              <input className={input} type="number" min={10} max={600} value={area.miles} onChange={(e) => setArea({ ...area, miles: +e.target.value })} />
            </label>
            <label>
              Latitude
              <input className={input} type="number" step={0.01} value={area.center[1]} onChange={(e) => setArea({ ...area, center: [area.center[0], +e.target.value] })} />
            </label>
            <label>
              Longitude
              <input className={input} type="number" step={0.01} value={area.center[0]} onChange={(e) => setArea({ ...area, center: [+e.target.value, area.center[1]] })} />
            </label>
          </div>
        )}
        {area.kind === 'box' && (
          <div className="grid grid-cols-4 gap-1.5 text-[11px] text-slate-400">
            {['w', 'e', 's', 'n'].map((k) => (
              <label key={k}>
                {{ w: 'West', e: 'East', s: 'South', n: 'North' }[k]}
                <input className={input} type="number" step={0.1} value={area.box[k]} onChange={(e) => setArea({ ...area, box: { ...area.box, [k]: +e.target.value } })} />
              </label>
            ))}
          </div>
        )}
        {JSON.stringify(area) !== JSON.stringify(region) && (
          <button type="button" className="mt-2 rounded-md bg-sky-600 px-3 py-1 text-xs font-semibold text-white hover:bg-sky-500" onClick={() => setData({ region: area })}>
            Show this area
          </button>
        )}
        <p className="mt-1 text-[11px] leading-snug text-slate-500">The map, the counts and the chart all use the same area{isDensity ? ' (grid cells whose centre is inside it)' : t.product === 'tornado' ? ' (a tornado counts once if any part of its record is inside)' : ''}.</p>
      </div>

      <div>
        <span className={label}>Dates</span>
        <div className="grid grid-cols-2 gap-2 text-xs text-slate-300">
          <label>
            From
            <input className={input} type="date" value={d.from} onChange={(e) => e.target.value && setData({ from: e.target.value })} />
          </label>
          <label>
            To
            <input className={input} type="date" value={d.to} onChange={(e) => e.target.value && setData({ to: e.target.value })} />
          </label>
        </div>
        {t.product === 'lightning' && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {[
              [10, '10 minutes'],
              [60, 'Hourly'],
              [1440, 'Daily'],
            ].map(([s, l]) => (
              <button key={s} type="button" className={`${chip((d.step || 60) === s)} disabled:cursor-not-allowed disabled:opacity-40`} disabled={longLightning && s < 1440} title={longLightning && s < 1440 ? 'Up to 62 days at this step: choose 62 days or fewer' : undefined} onClick={() => setData({ step: s })}>
                {l}
              </button>
            ))}
          </div>
        )}
        {t.product === 'lightning' && <p className="mt-1 text-[11px] leading-snug text-slate-500">Times are UTC. Up to a year a day at a time, or 62 days hourly or every 10 minutes. Only days processed into the lightning archive can be shown; a day that isn't there is reported, never drawn as no lightning.</p>}
        {MIN_CHOICES[t.product] && !(isReveal && t.product === 'tornado') && (
          <div className="mt-2">
            <span className="mb-1 block text-[11px] text-slate-400">{t.product === 'tornado' ? 'Weakest rating shown' : 'Smallest report shown'}</span>
            <div className="flex flex-wrap gap-1.5" data-anim-min>
              {MIN_CHOICES[t.product].map(([v, l]) => (
                <button key={String(v)} type="button" className={chip((d.min ?? null) === v)} onClick={() => setData({ min: v })}>
                  {l}
                </button>
              ))}
            </div>
          </div>
        )}
        {(t.product === 'hail' || t.product === 'wind') && <p className="mt-1 text-[11px] leading-snug text-slate-500">Up to 5 years. Reports have dates but no times, so they appear a day at a time. Years after SPC's final records are preliminary (NCEI where published, then SPC) and can't be mixed with final years.</p>}
      </div>

      <div>
        <span className={label}>Timing</span>
        <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs text-slate-300">
          {!isReveal && (
            <label className="flex items-center justify-between gap-2">
              Main part
              <Num value={pb.run} min={4} max={120} onChange={(v) => anim.update({ playback: { run: v } })} suffix="s" />
            </label>
          )}
          {isReveal && (
            <>
              <label className="flex items-center justify-between gap-2">
                {t.product === 'tornado' ? 'Each rating' : 'Each size'}
                <Num value={pb.category} min={0.8} max={10} step={0.1} onChange={(v) => anim.update({ playback: { category: v } })} suffix="s" />
              </label>
              <label className="flex items-center justify-between gap-2">
                {t.product === 'tornado' ? 'All tracks' : 'All reports'}
                <Num value={pb.all} min={0.5} max={10} step={0.1} onChange={(v) => anim.update({ playback: { all: v } })} suffix="s" />
              </label>
            </>
          )}
          <label className="flex items-center justify-between gap-2">
            Opening
            <Num value={pb.intro} min={0} max={10} step={0.5} onChange={(v) => anim.update({ playback: { intro: v } })} suffix="s" />
          </label>
          <label className="flex items-center justify-between gap-2">
            Hold at end
            <Num value={pb.hold} min={0} max={10} step={0.5} onChange={(v) => anim.update({ playback: { hold: v } })} suffix="s" />
          </label>
          <label className="flex items-center justify-between gap-2">
            Closing
            <Num value={pb.outro} min={0} max={15} step={0.5} onChange={(v) => anim.update({ playback: { outro: v } })} suffix="s" />
          </label>
        </div>
        {!isReveal && (
          <label className="mt-2 flex items-start gap-2 text-xs text-slate-300">
            <input type="checkbox" className="mt-0.5" checked={!!pb.compress} onChange={(e) => anim.update({ playback: { compress: e.target.checked } })} />
            <span>
              Pass quickly through quiet periods
              {pb.compress && <span className="block text-[11px] text-amber-300/90">Time runs unevenly: busy stretches are slowed, quiet ones sped up. Say so when you share it.</span>}
            </span>
          </label>
        )}
        {anim.anim && <p className="mt-1 text-[11px] text-slate-500">Video length {anim.anim.length().toFixed(1)} s.</p>}
      </div>

      {(isDensity || t.kind === 'tracks' || t.kind === 'reports') && (
        <div>
          <span className={label}>Data look</span>
          {isDensity && (
            <>
              <div className="mb-2 flex flex-wrap gap-1.5">
                {Object.entries(RAMPS).map(([id, r]) => (
                  <button key={id} type="button" className={chip((look.ramp || 'spectrum') === id)} onClick={() => anim.update({ look: { ramp: id } })}>
                    {r.label}
                  </button>
                ))}
              </div>
              <div className="mb-2 flex flex-wrap gap-1.5">
                {[
                  ['both', 'Recent + accumulated'],
                  ['cumulative', 'Accumulated only'],
                  ['recent', 'Recent only (pulse)'],
                ].map(([id, l]) => (
                  <button key={id} type="button" className={chip((look.mode || 'both') === id)} onClick={() => anim.update({ look: { mode: id } })}>
                    {l}
                  </button>
                ))}
              </div>
            </>
          )}
          <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs text-slate-300">
            <label className="flex items-center justify-between gap-2">
              Glow
              <input type="range" min={0} max={1} step={0.05} value={look.glow ?? 0.5} onChange={(e) => anim.update({ look: { glow: +e.target.value } })} aria-label="Glow" />
            </label>
            <label className="flex items-center justify-between gap-2">
              Stays bright for
              <Num value={look.persist ?? 3} min={1} max={30} onChange={(v) => anim.update({ look: { persist: v } })} suffix={t.product === 'lightning' ? 'steps' : 'days'} />
            </label>
            <label className="col-span-2 flex items-center gap-2">
              <input type="checkbox" checked={look.notes !== false} onChange={(e) => anim.update({ look: { notes: e.target.checked } })} />
              Highlights (busiest day, largest, round counts)
            </label>
            <label className="col-span-2 flex items-center gap-2">
              <input type="checkbox" checked={look.outline !== false} onChange={(e) => anim.update({ look: { outline: e.target.checked } })} />
              Outline the area
            </label>
          </div>
          <p className="mt-1 text-[11px] leading-snug text-slate-500">Glow is a look only: the counts, the legend and the chart come from the records, not from the picture.</p>
        </div>
      )}
    </div>
  );
}
