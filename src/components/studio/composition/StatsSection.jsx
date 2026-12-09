import React, { Suspense, lazy, useState } from 'react';
import { ColorField, Slider, Segmented, Toggle, Group, chipCls, labelCls } from './fields';
import { HAZARDS, MEASURES, GROUPS, REGIONS, STATE_NAMES, MONTH_SHORT, measuresFor } from '../../../studio/stats/catalog';
import { HAIL_EDGES, WIND_EDGES } from '../../../studio/stats/agg';
import { normalizeQuery } from '../../../studio/stats/query';
import { RAMPS } from '../../../studio/stats/chartmath';
import { mapScale } from '../../../studio/stats/draw';
import { THEMES, THEME_IDS, themeStyle } from '../../../studio/stats/themes';
import { SourcePicker } from './CountySource';
// The county data panel: loaded when a county source is chosen (not in Studio's main chunk).
const CountyDataSection = lazy(() => import('./CountySection').then((m) => ({ default: m.CountyDataSection })));

// The inspector for statistics (src/studio/stats): what a chart, map or card
// shows (a small explorer: hazard, measure, grouping, dates, season, place,
// strength, comparison, units), where its numbers come from, kept values,
// and how it looks. Every change is one undo step through the editor.
//
// stats: { state(el), problem(el, state), index(), finalYear(), retry(el), pin(el), live(el), theme(id, withBackground) }

const selCls = 'w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100 disabled:opacity-50';
const inCls = 'min-w-0 flex-1 rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-xs text-slate-100 disabled:opacity-50';
const Row = ({ label, children }) => (
  <label className="flex items-center gap-2 text-xs text-slate-300">
    <span className="w-20 shrink-0 text-slate-400">{label}</span>
    {children}
  </label>
);
const Note = ({ children, warn = false }) => <p className={`rounded-md px-2 py-1 text-[11px] leading-snug ${warn ? 'bg-amber-400/10 text-amber-200' : 'bg-slate-900 text-slate-400'}`}>{children}</p>;

export const CHART_LABELS = [
  ['column', 'Columns'],
  ['bar', 'Bars (across)'],
  ['line', 'Line'],
  ['area', 'Area'],
  ['stacked', 'Stacked columns'],
  ['yoy', 'Year over year'],
  ['histogram', 'Histogram'],
  ['pie', 'Pie'],
  ['donut', 'Donut'],
  ['scatter', 'Scatter (two measures)'],
];
export const CARD_LABELS = [
  ['number', 'Big number'],
  ['compare', 'Comparison'],
  ['record', 'Record'],
  ['ranking', 'Ranking'],
  ['table', 'Table'],
  ['breakdown', 'Breakdown'],
  ['tally', 'Count banner'],
];
const RATINGS = [0, 1, 2, 3, 4, 5];
// Wind measurement types (SPC's mt, recorded from 2006): which reports a wind statistic counts.
const WIND_TYPE_CHOICES = [
  ['MG,EG,MS,ES,U', 'Every type'],
  ['MG', 'Measured gusts'],
  ['EG', 'Estimated gusts'],
  ['MG,EG', 'Gusts, measured or estimated'],
  ['MG,MS', 'Measured, gust or sustained'],
  ['MS,ES', 'Sustained winds'],
  ['U', 'Type not recorded (mostly before 2006)'],
];

// The period's quick choices from the latest final year.
function periods(Y) {
  return [
    ['y', String(Y), { from: `${Y}-01-01`, to: `${Y}-12-31` }],
    ['p', String(Y - 1), { from: `${Y - 1}-01-01`, to: `${Y - 1}-12-31` }],
    ['10', '10 years', { from: `${Y - 9}-01-01`, to: `${Y}-12-31` }],
    ['30', '30 years', { from: `${Y - 29}-01-01`, to: `${Y}-12-31` }],
    ['all', 'All years', { from: null, to: null }],
  ];
}

// ---- what it shows
export function StatDataSection({ el, set, stats }) {
  const d = el.data || {};
  const q = d.q || {};
  const s0 = stats.state(el);
  const pinned = d.mode === 'pinned';
  const Y = stats.finalYear();
  const ix = stats.index();
  const h = HAZARDS[q.hazard] ? q.hazard : 'tornado';
  const cov = ix?.coverage?.[h];
  const setData = (patch) => set({ data: { ...d, ...patch } });
  const setQ = (patch) => {
    const next = { ...q, ...patch };
    for (const k of Object.keys(next)) if (next[k] == null) delete next[k];
    setData({ q: next });
  };
  const measures = measuresFor(h).filter((m) => m.id !== 'warnings');
  const groups = el.type === 'statmap' ? ['state', 'county'] : Object.keys(GROUPS);
  const period = periods(Y).find(([, , p]) => (p.from || null) === (q.from || null) && (p.to || null) === (q.to || null))?.[0] || null;
  const months = q.months || [];
  const toggleMonth = (m) => {
    const next = months.includes(m) ? months.filter((x) => x !== m) : [...months, m].sort((a, b) => a - b);
    setQ({ months: next.length && next.length < 12 ? next : null });
  };
  const states = q.states || [];
  const region = Object.entries(REGIONS).find(([, r]) => r.states.length === states.length && r.states.every((x) => states.includes(x)))?.[0];
  const cmp = q.compare || null;
  const what = s0.status === 'ready' ? s0.result.measure.what : null;
  const units = q.units || {};
  const disabled = pinned;
  // A part bound to a map shows the map's data: it's changed on the map.
  if (d.from)
    return (
      <Group title="Statistic">
        <Note>Shows its map's data: select the map to change what it shows.</Note>
        <StatStatus el={el} s0={s0} stats={stats} bound />
      </Group>
    );
  // A statistics map's other data (county.js): warnings, reports, surveys, an outlook, your own.
  if (el.type === 'statmap' && q.source && q.source !== 'records')
    return (
      <Group title="Statistic">
        <SourcePicker el={el} set={set} />
        {pinned && <Note>Kept values: what this showed on {new Date(d.pinned.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}. Go back to live to change them.</Note>}
        <Suspense fallback={<p className="text-[11px] text-slate-500">Loading…</p>}>
          <CountyDataSection el={el} set={set} countyNames={stats.countyNames?.() || null} />
        </Suspense>
        <StatStatus el={el} s0={s0} stats={stats} />
      </Group>
    );
  return (
    <Group title="Statistic">
      {el.type === 'statmap' && <SourcePicker el={el} set={set} />}
      {pinned && (
        <Note>
          Kept values: what this showed on {new Date(d.pinned.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} (data version {d.pinned.version}). Go back to live to change the statistic.
        </Note>
      )}
      <Segmented label="Of" value={h} options={Object.entries(HAZARDS).map(([id, x]) => [id, id === 'tornado' ? 'Tornadoes' : id === 'hail' ? 'Hail' : 'Wind', x.label])} onChange={(v) => !disabled && setQ({ hazard: v, measure: MEASURES[q.measure]?.hazards.includes(v) ? q.measure : 'count', min: null, max: null, scale: null, windTypes: null, windType: null })} />
      <Row label="Measure">
        <select value={q.measure || 'count'} disabled={disabled} onChange={(e) => setQ({ measure: e.target.value })} className={selCls} aria-label="Measure">
          {measures.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}: {m.about(h).charAt(0).toLowerCase() + m.about(h).slice(1)}
            </option>
          ))}
        </select>
      </Row>
      <Row label="Grouped">
        <select
          value={q.group || 'none'}
          disabled={disabled}
          onChange={(e) => {
            const g = e.target.value;
            if (el.type === 'statmap') set({ data: { ...d, q: { ...q, group: g } }, smap: { ...(el.smap || {}), level: g, labels: g === 'county' ? 'none' : el.smap?.labels || 'both' } });
            else setQ({ group: g, split: g === 'class' ? null : q.split });
          }}
          className={selCls}
          aria-label="Grouped"
        >
          {groups.map((g) => (
            <option key={g} value={g}>
              {GROUPS[g]}
            </option>
          ))}
        </select>
      </Row>
      {el.type === 'chart' && ['month', 'year', 'state'].includes(q.group) && h === 'tornado' && (q.measure || 'count') === 'count' && <Toggle label="Split each bar by rating (stacked)" checked={q.split === 'class'} onChange={(v) => !disabled && setQ({ split: v ? 'class' : null })} />}
      {el.type === 'chart' && ['month', 'year', 'state'].includes(q.group) && h !== 'tornado' && (q.measure || 'count') === 'count' && <Toggle label={`Split each bar by ${h === 'hail' ? 'size' : 'speed'} (stacked)`} checked={q.split === 'class'} onChange={(v) => !disabled && setQ({ split: v ? 'class' : null })} />}
      <div className="space-y-1">
        <span className={labelCls}>When</span>
        <div className="flex flex-wrap gap-1">
          {periods(Y).map(([id, label, p]) => (
            <button key={id} type="button" disabled={disabled} className={chipCls(period === id)} aria-pressed={period === id} onClick={() => setQ(p)}>
              {label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          <input type="date" value={q.from || ''} min={cov ? `${cov.first}-01-01` : undefined} max={cov ? `${cov.last}-12-31` : undefined} disabled={disabled} onChange={(e) => setQ({ from: e.target.value || null })} className={inCls} aria-label="From" />
          <span className="text-[11px] text-slate-500">to</span>
          <input type="date" value={q.to || ''} min={cov ? `${cov.first}-01-01` : undefined} max={cov ? `${cov.last}-12-31` : undefined} disabled={disabled} onChange={(e) => setQ({ to: e.target.value || null })} className={inCls} aria-label="To" />
        </div>
        <div className="flex flex-wrap gap-0.5" role="group" aria-label="Months">
          {MONTH_SHORT.map((m, i) => (
            <button key={m} type="button" disabled={disabled} className={`${chipCls(months.includes(i + 1))} px-1.5 py-0.5 text-[10px]`} aria-pressed={months.includes(i + 1)} onClick={() => toggleMonth(i + 1)}>
              {m}
            </button>
          ))}
        </div>
        <p className="text-[10px] text-slate-500">{months.length ? 'Only these months in each year.' : 'All months. Pick months for a season.'}{cov ? ` Records: ${cov.first} to ${cov.last}.` : ''}</p>
      </div>
      <div className="space-y-1">
        <span className={labelCls}>Where</span>
        <select
          value={region ? `r:${region}` : states.length === 1 ? `s:${states[0]}` : states.length ? 'custom' : ''}
          disabled={disabled}
          onChange={(e) => {
            const v = e.target.value;
            if (!v) setQ({ states: null });
            else if (v.startsWith('r:')) setQ({ states: [...REGIONS[v.slice(2)].states] });
            else if (v.startsWith('s:')) setQ({ states: [v.slice(2)] });
          }}
          className={selCls}
          aria-label="Where"
        >
          <option value="">The whole country</option>
          {states.length > 1 && !region && <option value="custom">{states.length} states</option>}
          <optgroup label="Regions">
            {Object.entries(REGIONS).map(([id, r]) => (
              <option key={id} value={`r:${id}`}>
                {r.label}
              </option>
            ))}
          </optgroup>
          <optgroup label="One state">
            {Object.entries(STATE_NAMES).map(([st, n]) => (
              <option key={st} value={`s:${st}`}>
                {n}
              </option>
            ))}
          </optgroup>
        </select>
        {states.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {states.map((st) => (
              <span key={st} className="flex items-center gap-1 rounded border border-slate-700 px-1 text-[11px] text-slate-300">
                {st}
                {!disabled && (
                  <button type="button" className="text-slate-500 hover:text-white" onClick={() => setQ({ states: states.filter((x) => x !== st).length ? states.filter((x) => x !== st) : null })} aria-label={`Remove ${STATE_NAMES[st]}`}>
                    ✕
                  </button>
                )}
              </span>
            ))}
            {!disabled && (
              <select value="" onChange={(e) => e.target.value && setQ({ states: [...states, e.target.value] })} className="rounded border border-slate-700 bg-slate-900 px-1 text-[11px] text-slate-300" aria-label="Add a state">
                <option value="">Add a state</option>
                {Object.entries(STATE_NAMES)
                  .filter(([st]) => !states.includes(st))
                  .map(([st, n]) => (
                    <option key={st} value={st}>
                      {n}
                    </option>
                  ))}
              </select>
            )}
          </div>
        )}
      </div>
      <div className="space-y-1">
        <span className={labelCls}>{h === 'tornado' ? 'Ratings' : h === 'hail' ? 'Sizes' : 'Speeds'}</span>
        {h === 'tornado' && (
          <>
            <div className="flex items-center gap-1.5">
              <select value={q.min ?? ''} disabled={disabled} onChange={(e) => setQ({ min: e.target.value === '' ? null : Number(e.target.value) })} className={inCls} aria-label="Weakest rating">
                <option value="">Any rating (unrated too)</option>
                {RATINGS.map((m) => (
                  <option key={m} value={m}>
                    (E)F{m} or stronger
                  </option>
                ))}
              </select>
              <select value={q.max ?? ''} disabled={disabled} onChange={(e) => setQ({ max: e.target.value === '' ? null : Number(e.target.value) })} className={inCls} aria-label="Strongest rating">
                <option value="">No upper limit</option>
                {RATINGS.map((m) => (
                  <option key={m} value={m}>
                    up to (E)F{m}
                  </option>
                ))}
              </select>
            </div>
            <Segmented label="Scale" value={q.scale || 'both'} options={[['both', 'F and EF'], ['F', 'F only', 'Before February 2007'], ['EF', 'EF only', 'From February 2007']]} onChange={(v) => !disabled && setQ({ scale: v === 'both' ? null : v })} />
            <Toggle label="Include SPC's estimated 1953-1982 ratings" checked={q.estimated !== false} onChange={(v) => !disabled && setQ({ estimated: v ? null : false })} title="Some 1953-1982 ratings were estimated later from damage and path length" />
          </>
        )}
        {h === 'hail' && (
          <select value={q.min ?? ''} disabled={disabled} onChange={(e) => setQ({ min: e.target.value === '' ? null : Number(e.target.value) })} className={selCls} aria-label="Smallest size">
            <option value="">Any size</option>
            {HAIL_EDGES.map((x) => (
              <option key={x} value={x}>
                {x.toFixed(2)} in. or larger
              </option>
            ))}
          </select>
        )}
        {h === 'wind' && (
          <>
            <select value={q.min ?? ''} disabled={disabled} onChange={(e) => setQ({ min: e.target.value === '' ? null : Number(e.target.value) })} className={selCls} aria-label="Lowest speed">
              <option value="">Any speed (damage reports too)</option>
              {WIND_EDGES.map((x) => (
                <option key={x} value={x}>
                  {x} kt ({Math.round(x * 1.15078)} mph) or more
                </option>
              ))}
            </select>
            <Row label="Measured as">
              <select
                value={(normalizeQuery(q).windTypes || []).join(',')}
                disabled={disabled}
                onChange={(e) => setQ({ windTypes: e.target.value.split(','), windType: null })}
                className={selCls}
                aria-label="Wind measurement type"
                title="SPC records the measurement type from 2006 on; earlier reports have none"
              >
                {WIND_TYPE_CHOICES.map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </select>
            </Row>
          </>
        )}
      </div>
      <div className="space-y-1">
        <span className={labelCls}>Compared with</span>
        <Segmented
          value={cmp?.kind || 'none'}
          options={[
            ['none', 'Nothing'],
            ['prev', 'Period before', 'The same dates one year earlier (or the period just before)'],
            ['avg', 'Average', 'The average over the years you choose (the record, for strongest and largest)'],
          ]}
          onChange={(v) => !disabled && setQ({ compare: v === 'none' ? null : v === 'prev' ? { kind: 'prev' } : { kind: 'avg', from: cmp?.from || Y - 30, to: cmp?.to || Y - 1 } })}
        />
        {cmp?.kind === 'avg' && (
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <input type="number" value={cmp.from} min={cov?.first} max={cov?.last} disabled={disabled} onChange={(e) => setQ({ compare: { ...cmp, from: Number(e.target.value) } })} className={inCls} aria-label="Average from year" />
            to
            <input type="number" value={cmp.to} min={cov?.first} max={cov?.last} disabled={disabled} onChange={(e) => setQ({ compare: { ...cmp, to: Number(e.target.value) } })} className={inCls} aria-label="Average to year" />
          </div>
        )}
      </div>
      {q.group && q.group !== 'none' && (
        <div className="space-y-1">
          <span className={labelCls}>Order</span>
          <Segmented value={q.sort === 'key' ? 'key' : 'value'} options={[['value', 'By value'], ['key', q.group === 'month' || q.group === 'year' ? 'In time order' : q.group === 'class' ? 'In class order' : 'By name']]} onChange={(v) => !disabled && setQ({ sort: v === 'key' ? 'key' : null })} />
          <Segmented value={q.order === 'asc' ? 'asc' : 'desc'} options={[['desc', 'Highest first'], ['asc', 'Lowest first']]} onChange={(v) => !disabled && setQ({ order: v === 'asc' ? 'asc' : null })} />
          <Row label="Show">
            <select value={q.limit || ''} disabled={disabled} onChange={(e) => setQ({ limit: e.target.value ? Number(e.target.value) : null })} className={selCls} aria-label="How many">
              <option value="">All</option>
              {[3, 5, 10, 15, 20, 25].map((n) => (
                <option key={n} value={n}>
                  Top {n}
                </option>
              ))}
            </select>
          </Row>
        </div>
      )}
      {(what === 'speed' || what === 'size' || what === 'length' || what === 'width') && (
        <Segmented
          label="Units"
          value={units[what] || { speed: 'mph', size: 'in', length: 'mi', width: 'yd' }[what]}
          options={{ speed: [['mph', 'mph'], ['kt', 'kt'], ['kmh', 'km/h']], size: [['in', 'inches'], ['cm', 'cm']], length: [['mi', 'miles'], ['km', 'km']], width: [['yd', 'yards'], ['m', 'meters']] }[what]}
          onChange={(v) => !disabled && setQ({ units: { ...units, [what]: v } })}
        />
      )}
      {el.type === 'chart' && el.chart?.kind === 'scatter' && (
        <Row label="Across">
          <select value={d.qy?.measure || 'fat'} disabled={disabled} onChange={(e) => setData({ qy: { measure: e.target.value } })} className={selCls} aria-label="Second measure (up the side)">
            {measures
              .filter((m) => m.id !== (q.measure || 'count'))
              .map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
          </select>
        </Row>
      )}
      <StatStatus el={el} s0={s0} stats={stats} />
    </Group>
  );
}

// Where the numbers come from, how many records, and live or kept.
function StatStatus({ el, s0, stats, bound = false }) {
  const [open, setOpen] = useState(false);
  const d = el.data || {};
  const pinned = d.mode === 'pinned';
  const problem = s0.status === 'ready' ? stats.problem(el, s0) : null;
  if (s0.status === 'loading') return <Note>Loading the records...</Note>;
  if (s0.status === 'unavailable')
    return (
      <div className="space-y-1">
        <Note warn>Can't be shown: {s0.why}</Note>
        {s0.failed && (
          <button type="button" className={chipCls(false)} onClick={() => stats.retry(el)}>
            Try again
          </button>
        )}
      </div>
    );
  const r = s0.result;
  const p = r.provenance;
  return (
    <div className="space-y-1.5">
      {problem && <Note warn>{problem}</Note>}
      {r.source ? (
        <Note>
          {r.measure.about}. {[p.where, p.when].filter(Boolean).join(', ')}. {p.source}
          {p.status === 'preliminary' ? `, preliminary (read ${p.updated})` : p.status === 'issued' ? `, issued ${p.updated}` : p.status === 'yours' ? '' : ` (read ${p.updated})`}.
        </Note>
      ) : (
        <Note>
          {r.measure.about}. {p.where}, {p.when}.{p.filter ? ` ${p.filter}.` : ''} {r.tier === 'summary' ? 'From the monthly summaries' : `From ${Number(r.records || 0).toLocaleString('en-US')} individual records`}. {p.source}, {p.status} (updated {p.updated}).
        </Note>
      )}
      <button type="button" className="text-[11px] text-sky-300 hover:underline" onClick={() => setOpen(!open)} aria-expanded={open}>
        {open ? 'Hide the method and limits' : 'Method and limits'}
      </button>
      {open && (
        <ul className="list-disc space-y-0.5 pl-4 text-[11px] leading-snug text-slate-400">
          {p.method && (
            <li>
              {p.method}. Data version {p.version}.
            </li>
          )}
          {p.limitations.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      )}
      {!bound && (
      <Segmented
        label="Values"
        value={pinned ? 'pinned' : 'live'}
        options={[
          ['live', 'Live', 'Follows the records as they are updated'],
          ['pinned', 'Keep these', 'Keeps exactly these values, with their data version in the credit'],
        ]}
        onChange={(v) => (v === 'pinned' ? !pinned && stats.pin(el) : pinned && stats.live(el))}
      />
      )}
    </div>
  );
}

// ---- words on the element
export function StatWordsSection({ el, set }) {
  const card = el.type === 'stat';
  const input = (key, label, ph) => (
    <Row label={label}>
      <input value={el[key] === 'auto' || el[key] === 'off' ? '' : el[key] || ''} placeholder={ph} maxLength={160} onChange={(e) => set({ [key]: e.target.value || (key === 'sub' || key === 'note' ? 'auto' : '') })} className={inCls} aria-label={label} />
    </Row>
  );
  return (
    <Group title="Words">
      {card ? input('label', 'Label', 'What the number is (automatic)') : input('title', 'Title', 'None')}
      {card ? input('sub', 'Below', 'Where and when (automatic)') : input('subtitle', 'Second line', 'None')}
      {card && <Toggle label="Line under the label" checked={el.sub !== 'off'} onChange={(v) => set({ sub: v ? 'auto' : 'off' })} />}
      {input('note', 'Footnote', 'Period and limits (automatic)')}
      <Toggle label="Footnote" checked={el.note !== 'off'} onChange={(v) => set({ note: v ? 'auto' : 'off' })} />
      <p className="text-[11px] leading-snug text-slate-500">
        {el.data?.q?.source === 'own' ? 'Your own values are set on the map, under Statistic.' : "Numbers come from the data and can't be typed over."} The automatic footnote carries the limits that matter for this statistic.
      </p>
    </Group>
  );
}

// ---- how it's drawn
export function StatFormSection({ el, set, stats }) {
  const s0 = stats.state(el);
  const rows = s0.status === 'ready' ? s0.result.rows : [];
  if (el.type === 'chart') {
    const c = el.chart || {};
    const setC = (patch) => set({ chart: { ...c, ...patch } });
    return (
      <Group title="Chart">
        <Row label="Kind">
          <select value={c.kind || 'column'} onChange={(e) => setC({ kind: e.target.value })} className={selCls} aria-label="Chart kind">
            {CHART_LABELS.map(([v, t]) => (
              <option key={v} value={v}>
                {t}
              </option>
            ))}
          </select>
        </Row>
        <Segmented label="Values" value={c.labels || 'auto'} options={[['auto', 'Some', 'The largest and the highlighted, or all when they fit'], ['all', 'All'], ['top', 'Largest'], ['none', 'None']]} onChange={(v) => setC({ labels: v })} />
        <Toggle label="Gridlines and axis" checked={c.grid !== false} onChange={(v) => setC({ grid: v })} />
        <Toggle label="Legend (two series or more)" checked={c.legend !== false} onChange={(v) => setC({ legend: v })} />
        <Toggle label="Axis title" checked={c.axisTitle !== false} onChange={(v) => setC({ axisTitle: v })} />
        {c.axisTitle !== false && (
          <Row label="Axis words">
            <input value={c.yTitle || ''} placeholder="Automatic" maxLength={60} onChange={(e) => setC({ yTitle: e.target.value || null })} className={inCls} aria-label="Axis title" />
          </Row>
        )}
        {rows.length > 1 && (
          <>
            <Row label="Highlight">
              <select value={c.highlight ?? ''} onChange={(e) => setC({ highlight: e.target.value || null })} className={selCls} aria-label="Highlight">
                <option value="">Nothing</option>
                {rows.map((r) => (
                  <option key={String(r.key)} value={String(r.key)}>
                    {r.label}
                  </option>
                ))}
              </select>
            </Row>
            <Row label="Note on">
              <select value={c.annotate?.key ?? ''} onChange={(e) => setC({ annotate: e.target.value ? { key: e.target.value, text: c.annotate?.text || '' } : null })} className={selCls} aria-label="Annotate">
                <option value="">Nothing</option>
                {rows.map((r) => (
                  <option key={String(r.key)} value={String(r.key)}>
                    {r.label}
                  </option>
                ))}
              </select>
            </Row>
            {c.annotate?.key != null && (
              <Row label="Note">
                <input value={c.annotate.text || ''} maxLength={80} onChange={(e) => setC({ annotate: { ...c.annotate, text: e.target.value } })} className={inCls} aria-label="Annotation" />
              </Row>
            )}
          </>
        )}
      </Group>
    );
  }
  if (el.type === 'statmap') {
    const m = el.smap || {};
    const setM = (patch) => set({ smap: { ...m, ...patch } });
    const cl = m.classes || { method: 'auto', n: 5 };
    const rating = s0.status === 'ready' && s0.result.measure.what === 'rating';
    const src = el.data?.q?.source && el.data.q.source !== 'records' ? el.data.q.source : null;
    const category = s0.status === 'ready' && s0.result.measure.what === 'category';
    // A county source (county.js): its classes are the product's (or yours), so only counts get class choices.
    if (src)
      return (
        <Group title="Map">
          {rating && <Toggle label="Every rating in the legend (even with none)" checked={!!m.allClasses} onChange={(v) => setM({ allClasses: v })} />}
          {category && src !== 'own' && <Toggle label="Every category in the legend (even with none)" checked={!!m.allClasses} onChange={(v) => setM({ allClasses: v })} />}
          {!rating && !category && (
            <>
              <Row label="Classes">
                <select value={cl.method || 'auto'} onChange={(e) => setM({ classes: { ...cl, method: e.target.value } })} className={selCls} aria-label="How values are put into classes">
                  <option value="auto">Automatic</option>
                  <option value="natural">Natural breaks</option>
                  <option value="quantile">Equal counts (quantiles)</option>
                  <option value="equal">Equal steps</option>
                  <option value="manual">My own breaks</option>
                </select>
              </Row>
              {cl.method !== 'manual' && <Slider label="How many" value={cl.n || 5} min={2} max={7} step={1} onChange={(v) => setM({ classes: { ...cl, n: v } })} />}
              {cl.method === 'manual' && (
                <Row label="Breaks">
                  <input defaultValue={(cl.breaks || []).join(', ')} placeholder="e.g. 1, 3, 5" onBlur={(e) => setM({ classes: { ...cl, breaks: e.target.value.split(/[,\s]+/).map(Number).filter(Number.isFinite) } })} className={inCls} aria-label="Class breaks (each value starts the next class above it)" />
                </Row>
              )}
            </>
          )}
          <p className="text-[11px] leading-snug text-slate-500">
            {src === 'own' ? 'Your categories and colors are set under Statistic. Pending is hatched; counties not set are left plain.' : "Colors and categories are the product's own. None (a real zero) is colored apart from hatched unknown or pending and from plain not set."}
          </p>
        </Group>
      );
    return (
      <Group title="Map">
        <Segmented label="Labels" value={m.labels || 'both'} options={[['both', 'Name and value'], ['abbr', 'Name'], ['value', 'Value'], ['none', 'None']]} onChange={(v) => setM({ labels: v })} />
        {rating ? (
          <Toggle label="Every rating in the legend (even with none)" checked={!!m.allClasses} onChange={(v) => setM({ allClasses: v })} />
        ) : (
          <>
            <Row label="Classes">
              <select value={cl.method || 'auto'} onChange={(e) => setM({ classes: { ...cl, method: e.target.value } })} className={selCls} aria-label="How values are put into classes">
                <option value="auto">Automatic</option>
                <option value="natural">Natural breaks</option>
                <option value="quantile">Equal counts (quantiles)</option>
                <option value="equal">Equal steps</option>
                <option value="preset">Standard sizes or speeds</option>
                <option value="manual">My own breaks</option>
              </select>
            </Row>
            {cl.method !== 'manual' && cl.method !== 'preset' && <Slider label="How many" value={cl.n || 5} min={2} max={7} step={1} onChange={(v) => setM({ classes: { ...cl, n: v } })} />}
            {cl.method === 'manual' && (
              <Row label="Breaks">
                <input
                  defaultValue={(cl.breaks || []).join(', ')}
                  placeholder="e.g. 10, 25, 50, 100"
                  onBlur={(e) => setM({ classes: { ...cl, breaks: e.target.value.split(/[,\s]+/).map(Number).filter(Number.isFinite) } })}
                  className={inCls}
                  aria-label="Class breaks (each value starts the next class above it)"
                />
              </Row>
            )}
          </>
        )}
        <Toggle label="Alaska, Hawaii and Puerto Rico" checked={m.insets !== false} onChange={(v) => setM({ insets: v })} />
        <p className="text-[11px] leading-snug text-slate-500">Choosing states under Where frames the map on them. No records and "unknown" are colored apart from the values, and named in the legend.</p>
      </Group>
    );
  }
  const card = el.card || {};
  const setCard = (patch) => set({ card: { ...card, ...patch } });
  return (
    <Group title="Card">
      <Row label="Kind">
        <select value={card.kind || 'number'} onChange={(e) => setCard({ kind: e.target.value })} className={selCls} aria-label="Card kind">
          {CARD_LABELS.map(([v, t]) => (
            <option key={v} value={v}>
              {t}
            </option>
          ))}
        </select>
      </Row>
      {(card.kind === 'ranking' || card.kind === 'table') && <Slider label="Rows" value={card.rank || 5} min={3} max={15} step={1} onChange={(v) => setCard({ rank: v })} />}
      {(card.kind || 'number') === 'number' && (el.data?.q?.group || 'none') !== 'none' && <Toggle label="Show the leader (not the total)" checked={card.pick === 'first'} onChange={(v) => setCard({ pick: v ? 'first' : null })} />}
    </Group>
  );
}

// ---- the look: a design preset, then each color, typeface and size
// Each class's own color on a statistics map (an EF rating, a size or a range): the map and its
// legend both use it. Reset goes back to the color scale.
function ClassColors({ el, st, setStyle, stats }) {
  const result = stats.state(el)?.result;
  if (!result) return null;
  const { classes } = mapScale(el, result);
  if (!classes?.length) return null;
  const own = st.classColors || {};
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between">
        <span className={labelCls}>Each color (map and legend)</span>
        {Object.keys(own).length > 0 && (
          <button type="button" className="text-[11px] text-sky-300 hover:underline" onClick={() => setStyle({ classColors: null })}>
            Reset to the color scale
          </button>
        )}
      </div>
      {classes.map((c) => (
        <ColorField key={c.key} label={c.label} value={c.color} alpha={false} onChange={(v) => setStyle({ classColors: { ...own, [c.key]: v }, theme: null })} />
      ))}
    </div>
  );
}

export function StatLookSection({ el, setStyle, stats, fonts = [] }) {
  const st = el.style || {};
  const [withBg, setWithBg] = useState(true);
  const font = (key, label) => (
    <Row label={label}>
      <select value={st[key] || 'inter'} onChange={(e) => setStyle({ [key]: e.target.value })} className={selCls} aria-label={label}>
        {fonts.map((f) => (
          <option key={f.id} value={f.id}>
            {f.label}
          </option>
        ))}
      </select>
    </Row>
  );
  return (
    <Group title="Look">
      <div className="space-y-1">
        <Row label="Preset">
          <select value={st.theme || ''} onChange={(e) => e.target.value && setStyle({ ...keepSizes(st, themeStyle(e.target.value, el.type)) })} className={selCls} aria-label="Design preset">
            {!st.theme && <option value="">Custom</option>}
            {THEME_IDS.map((id) => (
              <option key={id} value={id}>
                {THEMES[id].label}
              </option>
            ))}
          </select>
        </Row>
        <div className="flex flex-wrap items-center gap-1.5 pl-[88px]">
          <button type="button" className={chipCls(false)} onClick={() => stats.theme(st.theme || 'broadcast', withBg)} title="Every chart, map, card and legend in this piece, the titles a statistics template made, and the background">
            Use on the whole piece
          </button>
          <label className="flex items-center gap-1 text-[11px] text-slate-400">
            <input type="checkbox" checked={withBg} onChange={(e) => setWithBg(e.target.checked)} />
            background too
          </label>
        </div>
        {st.theme && <p className="pl-[88px] text-[10px] text-slate-500">{THEMES[st.theme].note}</p>}
      </div>
      <Segmented label="Page" value={st.mode === 'light' ? 'light' : 'dark'} options={[['dark', 'Dark'], ['light', 'Light']]} onChange={(v) => setStyle({ mode: v, theme: null })} />
      {font('titleFont', 'Headline type')}
      {font('font', 'Text type')}
      <ColorField label="Text" value={st.color || '#ffffff'} onChange={(v) => setStyle({ color: v, theme: null })} />
      <ColorField label="Second text" value={st.sub || '#b6c2dc'} onChange={(v) => setStyle({ sub: v, theme: null })} />
      <ColorField label="Accent" value={st.accent || '#ff7a18'} alpha={false} onChange={(v) => setStyle({ accent: v, theme: null })} />
      {el.type !== 'stat' && (
        <Row label="Colors">
          <select value={st.ramp || 'ember'} onChange={(e) => setStyle({ ramp: e.target.value, classColors: null, theme: null })} className={selCls} aria-label="Color scale">
            {Object.entries(RAMPS).map(([id, r]) => (
              <option key={id} value={id}>
                {r.label}
              </option>
            ))}
          </select>
        </Row>
      )}
      {el.type === 'statmap' && <ClassColors el={el} st={st} setStyle={setStyle} stats={stats} />}
      {el.type === 'statmap' && (
        <>
          <ColorField label="No records" value={st.zero || '#1a2a4d'} onChange={(v) => setStyle({ zero: v, theme: null })} />
          <ColorField label="Unknown" value={st.unknown || '#3b4a6b'} onChange={(v) => setStyle({ unknown: v, theme: null })} />
          <ColorField label="Borders" value={st.line || 'rgba(5,11,26,0.9)'} onChange={(v) => setStyle({ line: v, theme: null })} />
          <Slider label="Border width" value={st.lineW ?? 1.2} min={0} max={4} step={0.1} onChange={(v) => setStyle({ lineW: v })} />
          <Slider label="Label size" value={st.mapLabelSize || 20} min={8} max={32} step={1} onChange={(v) => setStyle({ mapLabelSize: v })} />
        </>
      )}
      {el.type === 'chart' && <Segmented label="Bars" value={st.barFill === 'gradient' ? 'gradient' : 'solid'} options={[['solid', 'Solid'], ['gradient', 'Gradient']]} onChange={(v) => setStyle({ barFill: v, theme: null })} />}
      {el.type === 'chart' && <Slider label="Bar corners" value={st.barRadius ?? 8} min={0} max={30} step={1} onChange={(v) => setStyle({ barRadius: v })} />}
      {el.type !== 'statmap' && <Slider label="Glow" value={st.glow || 0} min={0} max={1} step={0.05} onChange={(v) => setStyle({ glow: v, theme: null })} show={(v) => `${Math.round(v * 100)}%`} />}
      <ColorField label="Background" value={st.fill ?? null} allowNone onChange={(v) => setStyle({ fill: v, theme: null })} />
      <ColorField label="Outline" value={st.stroke && st.strokeW ? st.stroke : null} allowNone onChange={(v) => setStyle({ stroke: v, strokeW: v ? st.strokeW || 1.5 : 0, theme: null })} />
      {st.fill && <Slider label="Corners" value={st.radius || 0} min={0} max={60} step={1} onChange={(v) => setStyle({ radius: v })} />}
      <Toggle label="Accent bar on top" checked={!!st.accentBar} onChange={(v) => setStyle({ accentBar: v, theme: null })} />
      <Slider label="Padding" value={st.padding ?? 36} min={0} max={90} step={1} onChange={(v) => setStyle({ padding: v })} />
      {el.type !== 'stat' && <Slider label="Title size" value={st.titleSize || 44} min={16} max={120} step={1} onChange={(v) => setStyle({ titleSize: v })} />}
      {el.type === 'stat' && <Slider label="Number size" value={st.valueSize || 150} min={30} max={320} step={2} onChange={(v) => setStyle({ valueSize: v })} />}
      {el.type === 'chart' && <Slider label="Label size" value={st.labelSize || 22} min={10} max={48} step={1} onChange={(v) => setStyle({ labelSize: v })} />}
      <Slider label="Small text" value={st.subSize || 26} min={12} max={60} step={1} onChange={(v) => setStyle({ subSize: v })} />
    </Group>
  );
}
// A preset's colors and type over an element, keeping the sizes you set.
function keepSizes(st, next) {
  const out = { ...next };
  for (const k of ['padding', 'titleSize', 'subSize', 'valueSize', 'labelSize', 'axisSize', 'legendSize', 'noteSize', 'eyebrowSize', 'mapLabelSize', 'radius', 'barRadius']) if (st?.[k] != null) out[k] = st[k];
  return out;
}

// ---- a statistics map's legend
export function StatLegendSection({ el, setStyle }) {
  const st = el.style || {};
  return (
    <Group title="Legend">
      <Segmented label="Layout" value={st.layout || 'horizontal'} options={[['horizontal', 'In a row'], ['vertical', 'In a column']]} onChange={(v) => setStyle({ layout: v })} />
      <Slider label="Size" value={st.size || 24} min={12} max={60} step={1} onChange={(v) => setStyle({ size: v })} />
      <ColorField label="Text" value={st.color || '#ffffff'} onChange={(v) => setStyle({ color: v })} />
      <ColorField label="Background" value={st.fill ?? null} allowNone onChange={(v) => setStyle({ fill: v })} />
      <p className="text-[11px] leading-snug text-slate-500">It shows its map's classes and colors, and what no records and unknown look like. Change those on the map; the legend follows.</p>
    </Group>
  );
}
