import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Eye, EyeOff, Lock, Unlock, ChevronUp, ChevronDown, Trash2, Plus, LocateFixed } from 'lucide-react';
import Section from '../Section';
import { featureLabel, FRONT_NAMES, REGIONS } from '../../../studio/forecast/model.js';
import { newCatId, presetCategories, UNITS, rangeText, checkCategories, PRESETS, renumber, byOrder } from '../../../studio/forecast/categories.js';
import { ZONES, formatWall, timeOf, setTime, wallNote } from '../../../studio/forecast/times.js';
import { checkGeometry, repairPolygon, MI } from '../../../studio/forecast/geo.js';
import { wordingProblem, designation } from '../../../studio/forecast/integrity.js';
import { POINT_SYMBOLS, FRONT_TYPES } from '../../../studio/forecast/symbols.js';
import { loadCities, cityList } from '../../../studio/canvas';
import { REFERENCES } from '../../../studio/forecast/references.js';
import { toGeoJSON, fromGeoJSON } from '../../../studio/forecast/geojson.js';
import { asTemplate } from '../../../studio/forecast/model.js';
import { remembered, remember } from '../../../studio/remember';
import { saveFile } from '../../../utils/saveFile';

// The custom forecast's properties: what it is and when it's for, your
// shapes, categories and legend, and the map. Everything here edits the
// forecast document (useForecast), so it's all in undo and saved projects.

const inputCls = 'w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-slate-100';
const smallInput = 'rounded-md border border-slate-700 bg-slate-900 px-1.5 py-1 text-xs text-slate-100';
const labelCls = 'block text-[11px] font-semibold uppercase tracking-wide text-slate-400 mb-1.5';
const chip = (on) => `rounded-md border px-2.5 py-1.5 text-xs font-semibold disabled:cursor-default disabled:opacity-40 ${on ? 'border-sky-400/70 bg-sky-400/15 text-sky-200' : 'border-slate-700/80 text-slate-300 hover:bg-slate-800'}`;
const iconBtn = 'rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100 disabled:opacity-30';
const PRESET_NAMES = { severe: 'Threat levels', probability: 'Chances (%)', snow: 'Snowfall', ice: 'Ice', rain: 'Rainfall', flood: 'Flood risk', temps: 'Temperatures', timing: 'Arrival times', ptype: 'Precipitation type' };

// A text field that flags wording an independent forecast can't use.
const Words = React.forwardRef(function Words({ value, onChange, strict = true, multiline = false, ...rest }, ref) {
  const problem = wordingProblem(value, strict);
  const id = React.useId();
  const El = multiline ? 'textarea' : 'input';
  return (
    <div>
      <El ref={ref} value={value || ''} onChange={(e) => onChange(e.target.value)} className={`${inputCls} ${problem ? 'border-red-400/70' : ''}`} aria-invalid={!!problem} aria-describedby={problem ? id : undefined} {...rest} />
      {problem && (
        <p id={id} className="mt-1 text-[11px] leading-snug text-red-300" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
});

export function ForecastDetails({ fx, brandName, onNext }) {
  const { doc, update } = fx;
  const t = doc.times;
  const setT = (patch) => update((d) => ({ ...d, times: { ...d.times, ...patch } }));
  // From the instant the times mean, so "12 hours" across a clock change is 12 real hours.
  const addHours = (key, h, to) => {
    const d = timeOf(t, key);
    return setTime(t, to, d ? new Date(d.getTime() + h * 3600e3) : null);
  };
  const issuedNow = () => {
    const d = new Date();
    d.setMinutes(Math.floor(d.getMinutes() / 15) * 15, 0, 0);
    return setTime(t, 'issued', d);
  };
  const des = designation(doc, brandName);
  return (
    <>
      <div>
        <span className={labelCls}>Title</span>
        <Words value={doc.title} onChange={(v) => update((d) => ({ ...d, title: v }))} maxLength={80} aria-label="Title" />
      </div>
      <div>
        <span className={labelCls}>Second line</span>
        <Words value={doc.subtitle} onChange={(v) => update((d) => ({ ...d, subtitle: v }))} maxLength={90} placeholder="For example: Tuesday night into Wednesday" aria-label="Second line" />
      </div>
      <div>
        <span className={labelCls}>Shown as</span>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className={chip(doc.creator.mode !== 'byline')} onClick={() => update((d) => ({ ...d, creator: { ...d.creator, mode: 'independent' } }))}>
            Independent forecast
          </button>
          <button type="button" className={chip(doc.creator.mode === 'byline')} onClick={() => update((d) => ({ ...d, creator: { ...d.creator, mode: 'byline' } }))}>
            Forecast by your name
          </button>
        </div>
        <div className="mt-1.5">
          <Words value={doc.creator.name} onChange={(v) => update((d) => ({ ...d, creator: { ...d.creator, name: v } }))} maxLength={60} placeholder={brandName ? `${brandName} (from your brand kit)` : 'Your name or brand'} aria-label="Your name" />
        </div>
        <p className="mt-1 text-[11px] leading-snug text-slate-500">
          Printed at the top: <span className="font-semibold text-slate-300">{des.sub ? `${des.main} · ${des.sub}` : des.main}</span>. Every saved image carries this "Independent forecast" label; it can't be turned off. The source credit under the map adds that it is not a National Weather Service product; in a customized layout you can hide that credit, and the checklist says so when you do.
        </p>
      </div>
      <div className="space-y-2">
        <span className={labelCls}>Times</span>
        <label className="flex items-center gap-2 text-xs text-slate-300">
          <span className="w-16 shrink-0 text-slate-400">Time zone</span>
          <select value={t.tz} onChange={(e) => setT({ tz: e.target.value })} className={`${smallInput} flex-1`} aria-label="Time zone">
            {ZONES.map(([z, l]) => (
              <option key={z} value={z}>
                {l}
              </option>
            ))}
          </select>
        </label>
        {[
          ['issued', 'Issued'],
          ['validFrom', 'Valid from'],
          ['validTo', 'Valid to'],
        ].map(([k, l]) => (
          <TimeField key={k} k={k} label={l} t={t} setT={setT} />
        ))}
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className={chip(false)} onClick={() => setT(issuedNow())} title="Sets the issue time to now (to the quarter hour)">
            Issued now
          </button>
          <button type="button" className={chip(false)} onClick={() => t.issued && setT(addHours('issued', 0, 'validFrom'))} disabled={!timeOf(t, 'issued')}>
            Valid from issue time
          </button>
          {[12, 24, 48, 72].map((h) => (
            <button key={h} type="button" className={chip(false)} disabled={!timeOf(t, 'validFrom')} onClick={() => setT(addHours('validFrom', h, 'validTo'))}>
              {h} hours
            </button>
          ))}
        </div>
        {onNext && (doc.features.length > 0 || t.issued) && (
          <button type="button" className={chip(false)} onClick={onNext} title="A new, unsaved forecast with this drawing, categories and design. The times start empty; the saved project stays as it is.">
            Start the next forecast
          </button>
        )}
        {doc.basedOn && (
          <p className="rounded-md bg-sky-400/10 px-2 py-1 text-[11px] leading-snug text-sky-200">
            Started from {doc.basedOn.title ? `"${doc.basedOn.title}"` : 'an earlier forecast'}
            {doc.basedOn.issued ? `, issued ${formatWall(doc.basedOn.issued, doc.basedOn.tz || t.tz)}` : ''}. Its times were cleared: set this forecast's own.
          </p>
        )}
      </div>
    </>
  );
}

// One of the forecast's times. A time the clocks skip for daylight saving is
// named as the problem; one they show twice says which it is and lets you pick.
function TimeField({ k, label, t, setT }) {
  const note = wallNote(t, k);
  const id = React.useId();
  return (
    <div>
      <label className="flex items-center gap-2 text-xs text-slate-300">
        <span className="w-16 shrink-0 text-slate-400">{label}</span>
        <input type="datetime-local" value={t[k] || ''} onChange={(e) => setT({ [k]: e.target.value, later: { ...(t.later || {}), [k]: false } })} className={`${smallInput} flex-1 ${note.error ? 'border-red-400/70' : ''}`} aria-label={label} aria-invalid={!!note.error} aria-describedby={note.error || note.note ? id : undefined} />
      </label>
      {note.error && (
        <p id={id} className="ml-[4.5rem] mt-1 text-[11px] leading-snug text-red-300" role="alert">
          {note.error}
        </p>
      )}
      {note.note && (
        <div id={id} className="ml-[4.5rem] mt-1 text-[11px] leading-snug text-amber-200">
          {note.note}
          <span className="ml-1 inline-flex gap-1" role="group" aria-label={`Which ${label.toLowerCase()} time`}>
            {note.choices.map((abbr, i) => (
              <button key={i} type="button" className={chip(note.which === i)} aria-pressed={note.which === i} onClick={() => setT({ later: { ...(t.later || {}), [k]: i === 1 } })}>
                {i ? 'Second' : 'First'} ({abbr})
              </button>
            ))}
          </span>
        </div>
      )}
    </div>
  );
}

// ---------- shapes

function Color({ value, onChange, label }) {
  return <input type="color" value={/^#[0-9a-f]{6}$/i.test(value || '') ? value : '#ffffff'} onChange={(e) => onChange(e.target.value)} className="h-7 w-9 cursor-pointer rounded border border-slate-700 bg-slate-900" aria-label={label} title={label} />;
}
function Row({ label, children }) {
  return (
    <label className="flex items-center gap-2 text-xs text-slate-300">
      <span className="w-20 shrink-0 text-slate-400">{label}</span>
      <span className="flex flex-1 flex-wrap items-center gap-1.5">{children}</span>
    </label>
  );
}

function FeatureProps({ fx, f }) {
  const { doc, update, editor } = fx;
  const p = f.properties;
  const set = (patch) => update((d) => ({ ...d, features: d.features.map((x) => (x.id === f.id ? { ...x, properties: { ...x.properties, ...patch } } : x)) }));
  const ref = useRef(null);
  useEffect(() => {
    if (fx.focus?.id === f.id && ref.current) {
      ref.current.focus();
      ref.current.select?.();
      fx.setFocus(null);
    }
  }, [fx.focus, f.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const chk = useMemo(() => checkGeometry(f.geometry), [f.geometry]);
  const cats = doc.categories;
  const area = p.role === 'zone' || p.role === 'circle';
  const catSelect = (
    <select value={p.category || ''} onChange={(e) => set({ category: e.target.value || null })} className={`${smallInput} flex-1`} aria-label="Category">
      <option value="">No category</option>
      {cats.map((c) => (
        <option key={c.id} value={c.id}>
          {c.label}
        </option>
      ))}
    </select>
  );
  const ownColors = (
    <>
      <Row label="Fill">
        <Color value={p.fill || '#38bdf8'} onChange={(v) => set({ fill: v })} label="Fill color" />
        <input type="range" min="0" max="1" step="0.05" value={p.fillOpacity ?? 0.4} onChange={(e) => set({ fillOpacity: Number(e.target.value) })} className="flex-1 accent-sky-400" aria-label="Fill opacity" />
      </Row>
      <Row label="Outline">
        <Color value={p.stroke || p.fill || '#38bdf8'} onChange={(v) => set({ stroke: v })} label="Outline color" />
        <input type="range" min="0" max="12" step="0.5" value={p.strokeWidth ?? 3} onChange={(e) => set({ strokeWidth: Number(e.target.value) })} className="flex-1 accent-sky-400" aria-label="Outline thickness" />
      </Row>
    </>
  );
  const dash = (
    <Row label="Line style">
      {['solid', 'dashed', 'dotted'].map((d) => (
        <button key={d} type="button" className={chip((p.dash || 'solid') === d)} onClick={() => set({ dash: d })}>
          {d[0].toUpperCase() + d.slice(1)}
        </button>
      ))}
    </Row>
  );
  return (
    <div className="space-y-2 rounded-lg border border-sky-400/30 bg-slate-900/60 p-2.5">
      <div className="flex items-center gap-1.5">
        <input value={p.name || ''} onChange={(e) => set({ name: e.target.value })} placeholder={featureLabel(f, cats)} className={`${smallInput} flex-1`} aria-label="Shape name (for this list)" />
        <button type="button" className={iconBtn} onClick={() => set({ hidden: !p.hidden })} aria-label={p.hidden ? 'Show' : 'Hide'} title={p.hidden ? 'Show' : 'Hide'}>
          {p.hidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
        <button type="button" className={iconBtn} onClick={() => set({ locked: !p.locked })} aria-label={p.locked ? 'Unlock' : 'Lock'} title={p.locked ? 'Unlock' : 'Lock (it can’t be moved or picked on the map)'}>
          {p.locked ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
        </button>
      </div>
      {area && (
        <>
          <Row label="Category">{catSelect}</Row>
          {p.category && cats.some((c) => c.id === p.category) ? (
            <p className="text-[11px] leading-snug text-slate-500">Colors come from the category, so every area in it matches the legend. Edit them under Categories.</p>
          ) : (
            ownColors
          )}
          {p.category && !cats.some((c) => c.id === p.category) && <p className="text-[11px] text-red-300">Its category isn&apos;t in this forecast. Pick one, or No category.</p>}
          {dash}
          {p.role === 'zone' && (
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input type="checkbox" checked={!!p.smooth} onChange={(e) => set({ smooth: e.target.checked })} />
              Smooth outline (a curve through its points)
            </label>
          )}
          {p.role === 'circle' && (
            <Row label="Radius">
              <input type="number" min="0.1" step="0.5" value={Math.round(((p.radius || 0) / MI) * 10) / 10} onChange={(e) => set({ radius: Math.max(0, Number(e.target.value) || 0) * MI })} className={`${smallInput} w-20`} aria-label="Radius in miles" />
              <span className="text-slate-500">miles on the ground</span>
            </Row>
          )}
        </>
      )}
      {p.role === 'line' && p.front && (
        <>
          <Row label="Type">
            <select value={p.front} onChange={(e) => set({ front: e.target.value })} className={`${smallInput} flex-1`} aria-label="Line type">
              {FRONT_TYPES.map((k) => (
                <option key={k} value={k}>
                  {FRONT_NAMES[k]}
                </option>
              ))}
            </select>
          </Row>
          {p.front !== 'isobar' && p.front !== 'trough' && (
            <button type="button" className={chip(!!p.flip)} onClick={() => set({ flip: !p.flip })} title="Puts the symbols on the other side of the line">
              Flip symbols to the other side
            </button>
          )}
          {p.front === 'isobar' && (
            <Row label="Pressure">
              <input ref={ref} value={p.label ?? ''} onChange={(e) => set({ label: e.target.value.slice(0, 8) })} placeholder="1012" className={`${smallInput} w-24`} aria-label="Isobar pressure (mb)" />
              <span className="text-slate-500">mb</span>
            </Row>
          )}
          <label className="flex items-center gap-2 text-xs text-slate-300">
            <input type="checkbox" checked={!!p.smooth} onChange={(e) => set({ smooth: e.target.checked })} />
            Smooth curve
          </label>
        </>
      )}
      {p.role === 'line' && !p.front && (
        <>
          <Row label="Category">{catSelect}</Row>
          {!p.category && (
            <Row label="Color">
              <Color value={p.stroke || '#ffffff'} onChange={(v) => set({ stroke: v })} label="Line color" />
            </Row>
          )}
          <Row label="Thickness">
            <input type="range" min="1" max="16" step="0.5" value={p.strokeWidth ?? 4} onChange={(e) => set({ strokeWidth: Number(e.target.value) })} className="flex-1 accent-sky-400" aria-label="Line thickness" />
          </Row>
          {dash}
          <Row label="Label">
            <Words strict={false} value={p.label} onChange={(v) => set({ label: v.slice(0, 40) })} aria-label="Line label" />
          </Row>
          <label className="flex items-center gap-2 text-xs text-slate-300">
            <input type="checkbox" checked={!!p.smooth} onChange={(e) => set({ smooth: e.target.checked })} />
            Smooth curve
          </label>
        </>
      )}
      {p.role === 'arrow' && (
        <>
          <Row label="Color">
            <Color value={p.stroke || '#ffffff'} onChange={(v) => set({ stroke: v })} label="Arrow color" />
            <input type="range" min="3" max="24" step="1" value={p.strokeWidth ?? 10} onChange={(e) => set({ strokeWidth: Number(e.target.value) })} className="flex-1 accent-sky-400" aria-label="Arrow thickness" />
          </Row>
          <Row label={p.kind === 'arrow' ? 'Label' : 'Speed'}>
            <input ref={ref} value={p.label || ''} onChange={(e) => set({ label: e.target.value.slice(0, 30) })} placeholder={p.kind === 'arrow' ? '' : '35 mph'} className={`${smallInput} flex-1`} aria-label={p.kind === 'arrow' ? 'Arrow label' : 'Speed'} />
          </Row>
        </>
      )}
      {p.role === 'point' && (
        <>
          <Row label="Symbol">
            <select value={p.symbol || 'dot'} onChange={(e) => set({ symbol: e.target.value })} className={`${smallInput} flex-1`} aria-label="Symbol">
              {POINT_SYMBOLS.map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </Row>
          {(p.symbol === 'H' || p.symbol === 'L' || p.symbol === 'temp') && (
            <Row label={p.symbol === 'temp' ? 'Temperature' : 'Pressure'}>
              <input
                ref={ref}
                inputMode="decimal"
                value={p.value ?? ''}
                onChange={(e) => set({ value: e.target.value.replace(/[^0-9.-]/g, '').slice(0, 6) })}
                placeholder={p.symbol === 'temp' ? '72' : '1024'}
                className={`${smallInput} w-20`}
                aria-label={p.symbol === 'temp' ? 'Temperature' : 'Pressure (mb)'}
              />
              <span className="text-slate-500">{p.symbol === 'temp' ? '°' : 'mb'}</span>
            </Row>
          )}
          {p.symbol === 'temp' && <Row label="Color by">{catSelect}</Row>}
          {p.symbol !== 'H' && p.symbol !== 'L' && (
            <Row label="Label">
              <Words strict={false} value={p.label} onChange={(v) => set({ label: v.slice(0, 40) })} aria-label="Point label" />
            </Row>
          )}
          {!p.category && (
            <Row label="Color">
              <Color value={p.color || '#ffffff'} onChange={(v) => set({ color: v })} label="Point color" />
            </Row>
          )}
          <Row label="Size">
            <input type="range" min="0.6" max="2" step="0.1" value={p.size || 1} onChange={(e) => set({ size: Number(e.target.value) })} className="flex-1 accent-sky-400" aria-label="Symbol size" />
          </Row>
        </>
      )}
      {p.role === 'text' && (
        <>
          <Words strict={false} multiline rows={2} value={p.text} onChange={(v) => set({ text: v.slice(0, 120) })} aria-label="Label words" ref={ref} />
          <Row label="Size">
            <input type="range" min="18" max="96" step="1" value={p.size || 40} onChange={(e) => set({ size: Number(e.target.value) })} className="flex-1 accent-sky-400" aria-label="Text size" />
            <Color value={p.color || '#ffffff'} onChange={(v) => set({ color: v })} label="Text color" />
          </Row>
          <Row label="Style">
            <button type="button" className={chip((p.weight || 800) >= 800)} onClick={() => set({ weight: (p.weight || 800) >= 800 ? 600 : 800 })}>
              Bold
            </button>
            <button type="button" className={chip(!p.bg && p.halo !== false)} onClick={() => set({ bg: null, halo: true })}>
              Outline
            </button>
            <button type="button" className={chip(!!p.bg)} onClick={() => set({ bg: p.bg ? null : 'rgba(8,12,22,0.82)' })}>
              Box
            </button>
          </Row>
        </>
      )}
      {!chk.ok && <p className="text-[11px] text-red-300">{chk.errors[0]}</p>}
      {chk.crossings > 0 && area && (
        <div className="flex items-center gap-2 rounded-md bg-amber-400/10 px-2 py-1.5 text-[11px] text-amber-200">
          <span className="flex-1">{chk.warnings[0]} Where it crosses, the fill can look different from what you meant.</span>
          <button
            type="button"
            className={chip(false)}
            onClick={() => {
              const g = repairPolygon(f.geometry);
              if (g) update((d) => ({ ...d, features: d.features.map((x) => (x.id === f.id ? { ...x, geometry: g } : x)) }));
            }}
          >
            Fix crossing
          </button>
        </div>
      )}
      <div className="flex flex-wrap gap-1.5 pt-1">
        <button type="button" className={chip(false)} onClick={() => editor.reorder(f.id, 'top')} title="Draw it above the other shapes (areas stay in category order)">
          To front
        </button>
        <button type="button" className={chip(false)} onClick={() => editor.reorder(f.id, 'bottom')}>
          To back
        </button>
        <button type="button" className={chip(false)} onClick={() => editor.duplicate(f.id)}>
          Duplicate
        </button>
        <button type="button" className={chip(false)} onClick={() => fx.zoomToFeatures([f])}>
          Zoom to it
        </button>
        <button type="button" className="rounded-md border border-red-400/50 px-2.5 py-1.5 text-xs font-semibold text-red-200 hover:bg-red-500/15" onClick={() => editor.deleteSelected()}>
          Delete
        </button>
      </div>
    </div>
  );
}

// GeoJSON in and out.
function ShapeFiles({ fx, brandName }) {
  const { doc, update } = fx;
  const file = useRef(null);
  const [msg, setMsg] = useState(null);
  const slug = (t) => String(t || 'forecast').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'forecast';
  const exportFile = () => {
    const gj = toGeoJSON(doc, { brandName });
    saveFile(new Blob([JSON.stringify(gj)], { type: 'application/geo+json' }), `${slug(doc.title)}${doc.times.validFrom ? `-${doc.times.validFrom.slice(0, 10)}` : ''}.geojson`);
    setMsg(`Saved ${gj.features.length} shape${gj.features.length === 1 ? '' : 's'} as GeoJSON.`);
  };
  const importFile = async (f) => {
    setMsg(null);
    if (!f) return;
    if (f.size > 10e6) return setMsg('That file is over 10 MB. Simplify it first.');
    try {
      const r = fromGeoJSON(await f.text(), doc);
      if (!r.features.length) return setMsg(`Nothing in that file could be used${r.problems[0] ? `: ${r.problems[0]}` : '.'}`);
      update((d) => ({ ...d, categories: [...d.categories, ...r.categories], features: [...d.features, ...r.features] }));
      fx.zoomToFeatures(r.features);
      setMsg(`Added ${r.features.length} shape${r.features.length === 1 ? '' : 's'}${r.categories.length ? ` and ${r.categories.length} categor${r.categories.length === 1 ? 'y' : 'ies'}` : ''}.${r.skipped ? ` Skipped ${r.skipped} that couldn't be used${r.problems[0] ? ` (${r.problems[0].replace(/\.$/, '')})` : ''}.` : ''} Times in a file are never imported.`);
    } catch (err) {
      setMsg(err.message);
    }
  };
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap gap-1.5">
        <button type="button" className={chip(false)} onClick={() => file.current?.click()} title="Add shapes from a GeoJSON file (areas, lines, points)">
          Import GeoJSON
        </button>
        <button type="button" className={chip(false)} onClick={exportFile} disabled={!doc.features.length} title="Your shapes as GeoJSON, with their categories and the forecast's times">
          Export GeoJSON
        </button>
      </div>
      <input ref={file} type="file" accept=".geojson,.json,application/geo+json,application/json" className="hidden" onChange={(e) => importFile(e.target.files?.[0]).finally(() => (e.target.value = ''))} aria-label="GeoJSON file" />
      {msg && <p className="text-[11px] leading-snug text-sky-200" role="status">{msg}</p>}
    </div>
  );
}

// One row of the shape list (drawn again only when its shape changes).
const ShapeRow = React.memo(function ShapeRow({ f, label, color, on, first, last, act }) {
  const p = f.properties;
  return (
    <li className={`flex items-center gap-1.5 rounded-md px-1.5 py-1 ${on ? 'bg-sky-400/15' : 'hover:bg-slate-800/70'}`}>
      <span className="h-3 w-3 shrink-0 rounded-sm border border-white/20" style={{ background: color || p.fill || p.stroke || p.color || '#94a3b8' }} aria-hidden="true" />
      <button type="button" className={`min-w-0 flex-1 truncate text-left text-xs ${p.hidden ? 'text-slate-500 line-through' : 'text-slate-200'}`} onClick={() => act.current.select(f.id)} aria-current={on ? 'true' : undefined}>
        {label}
      </button>
      <button type="button" className={iconBtn} onClick={() => act.current.set(f.id, { hidden: !p.hidden })} aria-label={p.hidden ? `Show ${label}` : `Hide ${label}`}>
        {p.hidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
      </button>
      <button type="button" className={iconBtn} onClick={() => act.current.set(f.id, { locked: !p.locked })} aria-label={p.locked ? `Unlock ${label}` : `Lock ${label}`}>
        {p.locked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
      </button>
      <button type="button" className={iconBtn} onClick={() => act.current.reorder(f.id, 1)} aria-label={`Move ${label} up`} disabled={first}>
        <ChevronUp className="h-3.5 w-3.5" />
      </button>
      <button type="button" className={iconBtn} onClick={() => act.current.reorder(f.id, -1)} aria-label={`Move ${label} down`} disabled={last}>
        <ChevronDown className="h-3.5 w-3.5" />
      </button>
    </li>
  );
});

export function ForecastShapes({ fx, brandName = '' }) {
  const { doc, editor, update } = fx;
  const sel = doc.features.find((f) => f.id === fx.sel);
  const list = doc.features.slice().reverse(); // top of the stack first
  const set = (id, patch) => update((d) => ({ ...d, features: d.features.map((x) => (x.id === id ? { ...x, properties: { ...x.properties, ...patch } } : x)) }));
  // The rows' actions, the same object every time (so unchanged rows aren't redrawn).
  const act = useRef(null);
  act.current = { select: (id) => editor.select(id), set, reorder: (id, d) => editor.reorder(id, d) };
  // The file controls stay in one place (so what they last said stays shown).
  const body = !doc.features.length ? (
    <p className="rounded-lg border border-dashed border-slate-700 px-3 py-4 text-center text-xs leading-relaxed text-slate-400">
      Nothing drawn yet. Pick a tool above the map, such as <span className="font-semibold text-slate-200">Area</span>, choose a category, and click around the area on the map. Your shapes are listed here.
    </p>
  ) : (
    <>
      <ul className="max-h-56 space-y-0.5 overflow-y-auto" aria-label="Your shapes">
        {list.map((f, i) => (
          <ShapeRow key={f.id} f={f} label={featureLabel(f, doc.categories)} color={doc.categories.find((x) => x.id === f.properties.category)?.color} on={f.id === fx.sel} first={i === 0} last={i === list.length - 1} act={act} />
        ))}
      </ul>
      {sel ? <FeatureProps key={sel.id} fx={fx} f={sel} /> : <p className="text-[11px] text-slate-500">Select a shape on the map or in the list to change it.</p>}
      <p className="text-[11px] leading-snug text-slate-500">Areas draw in category order (higher categories on top, so nested areas show the higher value); lines, symbols and labels draw over areas in list order.</p>
    </>
  );
  return (
    <>
      {body}
      <ShapeFiles fx={fx} brandName={brandName} />
    </>
  );
}

// ---------- your own forecast templates (look, categories, legend and map; never shapes or times)

const TPL_KEY = 'ws.studio.fcTemplates';
export function ForecastTemplates({ fx, onUse }) {
  const [list, setList] = useState(() => remembered(TPL_KEY, []));
  const [name, setName] = useState('');
  const [msg, setMsg] = useState(null);
  const save = (next) => {
    setList(next);
    remember(TPL_KEY, next);
  };
  const add = () => {
    const n = name.trim() || fx.doc.title || 'My template';
    try {
      save([...list.filter((t) => t.name !== n), asTemplate(fx.doc, n)].slice(-30));
      setName('');
      setMsg(`Saved "${n}". It keeps the categories, legend, title, map and framing, without shapes or times.`);
    } catch {
      setMsg("It couldn't be saved in this browser.");
    }
  };
  return (
    <div className="space-y-1.5">
      <span className={labelCls}>My templates</span>
      {list.length > 0 && (
        <ul className="space-y-1">
          {list
            .slice()
            .reverse()
            .map((t) => (
              <li key={t.name} className="flex items-center gap-1.5 text-xs text-slate-200">
                <span className="min-w-0 flex-1 truncate" title={t.name}>
                  {t.name}
                </span>
                <button type="button" className={chip(false)} onClick={() => onUse(t.doc)} title="A new forecast with this template's look and categories. Nothing drawn; set its times.">
                  Use
                </button>
                <button type="button" className={iconBtn} onClick={() => save(list.filter((x) => x.name !== t.name))} aria-label={`Delete template ${t.name}`}>
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
        </ul>
      )}
      <div className="flex gap-1.5">
        <input value={name} onChange={(e) => setName(e.target.value.slice(0, 50))} placeholder={fx.doc.title || 'Template name'} className={`${smallInput} min-w-0 flex-1`} aria-label="Template name" />
        <button type="button" className={chip(false)} onClick={add}>
          Save as template
        </button>
      </div>
      {msg && <p className="text-[11px] leading-snug text-sky-200">{msg}</p>}
    </div>
  );
}

// ---------- categories and legend

function CategoryRow({ c, i, n, used, problems, onChange, onMove, onRemove }) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const num = (v) => (v === '' ? null : Number(v));
  return (
    <li className="rounded-md border border-slate-800 bg-slate-900/50">
      <div className="flex items-center gap-1.5 p-1.5">
        <Color value={c.color} onChange={(v) => onChange({ color: v, outline: c.outline === c.color ? v : c.outline })} label={`${c.label} color`} />
        <input value={c.label} onChange={(e) => onChange({ label: e.target.value.slice(0, 40) })} className={`${smallInput} min-w-0 flex-1 ${wordingProblem(c.label, true) ? 'border-red-400/70' : ''}`} aria-label="Legend label" />
        <span className="w-6 text-right text-[10px] tabular-nums text-slate-500" title="Shapes using it">
          {used || ''}
        </span>
        <button type="button" className={iconBtn} onClick={() => onMove(1)} disabled={i === n - 1} aria-label="Draw higher (later in the legend)" title="Higher: drawn on top, later in the legend">
          <ChevronUp className="h-3.5 w-3.5" />
        </button>
        <button type="button" className={iconBtn} onClick={() => onMove(-1)} disabled={i === 0} aria-label="Draw lower" title="Lower">
          <ChevronDown className="h-3.5 w-3.5" />
        </button>
        <button type="button" className={`${iconBtn} text-[11px]`} onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          More
        </button>
      </div>
      {(problems || []).map((p) => (
        <p key={p} className="px-2 pb-1 text-[11px] text-red-300">
          {p}
        </p>
      ))}
      {wordingProblem(c.label, true) && <p className="px-2 pb-1 text-[11px] text-red-300">{wordingProblem(c.label, true)}</p>}
      {open && (
        <div className="space-y-1.5 border-t border-slate-800 p-2">
          <Row label="Short name">
            <input value={c.name || ''} onChange={(e) => onChange({ name: e.target.value.slice(0, 30) })} className={`${smallInput} flex-1`} aria-label="Short name" />
          </Row>
          <Row label="Value">
            <input value={c.min ?? ''} onChange={(e) => onChange({ min: num(e.target.value) })} inputMode="decimal" className={`${smallInput} w-16`} aria-label="From" placeholder={c.units === 'time' ? 'min' : 'from'} />
            <span className="text-slate-500">to</span>
            <input value={c.max ?? ''} onChange={(e) => onChange({ max: num(e.target.value) })} inputMode="decimal" className={`${smallInput} w-16`} aria-label="To" placeholder="to" />
            <select value={c.units} onChange={(e) => onChange({ units: e.target.value })} className={smallInput} aria-label="Units">
              {UNITS.map(([u, l]) => (
                <option key={u} value={u}>
                  {l}
                </option>
              ))}
            </select>
          </Row>
          {c.units === 'time' && <p className="text-[11px] text-slate-500">Times are minutes after midnight in the forecast's time zone (900 is 3 PM).</p>}
          {rangeText(c) && (
            <p className="text-[11px] text-slate-500">
              Range: {rangeText(c)}{' '}
              <button type="button" className="text-sky-300 hover:underline" onClick={() => onChange({ label: rangeText(c) })}>
                Use as label
              </button>
            </p>
          )}
          <Row label="Fill">
            <input type="range" min="0.1" max="1" step="0.05" value={c.fillOpacity ?? 0.55} onChange={(e) => onChange({ fillOpacity: Number(e.target.value) })} className="flex-1 accent-sky-400" aria-label="Fill opacity" />
            <span className="w-8 text-right tabular-nums text-slate-500">{Math.round((c.fillOpacity ?? 0.55) * 100)}%</span>
          </Row>
          <Row label="Outline">
            <Color value={c.outline || c.color} onChange={(v) => onChange({ outline: v })} label="Outline color" />
            <input type="range" min="0" max="10" step="0.5" value={c.outlineWidth ?? 3} onChange={(e) => onChange({ outlineWidth: Number(e.target.value) })} className="flex-1 accent-sky-400" aria-label="Outline thickness" />
          </Row>
          {confirm ? (
            <div className="flex items-center gap-2 text-xs text-slate-300">
              <span>{used ? `${used} shape${used === 1 ? '' : 's'} use it and will have no category.` : 'Remove it?'}</span>
              <button type="button" className="rounded-md border border-red-400/60 px-2 py-1 font-semibold text-red-200" onClick={onRemove}>
                Remove
              </button>
              <button type="button" className={chip(false)} onClick={() => setConfirm(false)}>
                Keep
              </button>
            </div>
          ) : (
            <button type="button" className="flex items-center gap-1 text-xs text-red-300 hover:underline" onClick={() => setConfirm(true)}>
              <Trash2 className="h-3.5 w-3.5" /> Remove category
            </button>
          )}
        </div>
      )}
    </li>
  );
}

export function ForecastCategories({ fx }) {
  const { doc, update } = fx;
  const cats = byOrder(doc.categories);
  const counts = useMemo(() => {
    const m = {};
    for (const f of doc.features) if (f.properties.category) m[f.properties.category] = (m[f.properties.category] || 0) + 1;
    return m;
  }, [doc.features]);
  const check = useMemo(() => checkCategories(doc.categories), [doc.categories]);
  const setCats = (list) => update((d) => ({ ...d, categories: renumber(list) }));
  const [preset, setPreset] = useState('');
  return (
    <>
      {!cats.length && <p className="text-xs text-slate-400">No categories yet. Add one, or start from a set below. Areas without a category use their own colors and aren't in the legend.</p>}
      <ul className="space-y-1.5">
        {cats
          .map((c, i) => (
            <CategoryRow
              key={c.id}
              c={c}
              i={i}
              n={cats.length}
              used={counts[c.id] || 0}
              problems={check.byId[c.id]}
              onChange={(patch) => setCats(cats.map((x) => (x.id === c.id ? { ...x, ...patch } : x)))}
              onMove={(dir) => {
                const list = cats.slice();
                const [x] = list.splice(i, 1);
                list.splice(i + dir, 0, x);
                setCats(list);
              }}
              onRemove={() =>
                update((d) => ({
                  ...d,
                  categories: renumber(byOrder(d.categories).filter((x) => x.id !== c.id)),
                  features: d.features.map((f) => (f.properties.category === c.id ? { ...f, properties: { ...f.properties, category: null } } : f)),
                  legend: { ...d.legend, hidden: (d.legend.hidden || []).filter((h) => h !== c.id) },
                }))
              }
            />
          ))
          .reverse()}
      </ul>
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          className={`${chip(false)} flex items-center gap-1`}
          onClick={() => setCats([...cats, { id: newCatId(), name: 'New category', label: `Category ${cats.length + 1}`, min: null, max: null, units: cats[cats.length - 1]?.units ?? '', color: '#38bdf8', fillOpacity: 0.55, outline: '#38bdf8', outlineWidth: 3 }])}
        >
          <Plus className="h-3.5 w-3.5" /> Add category
        </button>
        <select value={preset} onChange={(e) => setPreset(e.target.value)} className={smallInput} aria-label="Category set">
          <option value="">Start from a set...</option>
          {Object.keys(PRESETS)
            .filter((k) => k !== 'none')
            .map((k) => (
              <option key={k} value={k}>
                {PRESET_NAMES[k] || k}
              </option>
            ))}
        </select>
        {preset && (
          <button
            type="button"
            className={chip(false)}
            onClick={() => {
              update((d) => ({ ...d, categories: [...byOrder(d.categories), ...presetCategories(preset)].map((c, i) => ({ ...c, order: i })) }));
              setPreset('');
            }}
            title="Adds the set's categories after yours"
          >
            Add set
          </button>
        )}
      </div>
      {check.warnings.map((w) => (
        <p key={w} className="text-[11px] text-amber-200">
          {w}
        </p>
      ))}
      <p className="text-[11px] leading-snug text-slate-500">The top of the list draws on top. Changing a category changes every shape in it. The legend lists the categories on the map, in this order (lowest first).</p>
    </>
  );
}

export function ForecastLegend({ fx }) {
  const { doc, update } = fx;
  const L = doc.legend;
  const set = (patch) => update((d) => ({ ...d, legend: { ...d.legend, ...patch } }));
  const used = new Set(doc.features.filter((f) => !f.properties.hidden).map((f) => f.properties.category).filter(Boolean));
  return (
    <>
      <label className="flex items-center gap-2 text-xs text-slate-300">
        <input type="checkbox" checked={L.show !== false} onChange={(e) => set({ show: e.target.checked })} disabled={L.show !== false && used.size > 0} />
        Show the legend {L.show !== false && used.size > 0 && <span className="text-slate-500">(needed: the map uses categories)</span>}
      </label>
      <div>
        <span className={labelCls}>Heading</span>
        <Words value={L.heading} onChange={(v) => set({ heading: v.slice(0, 60) })} aria-label="Legend heading" />
      </div>
      <Row label="Place">
        {[
          ['below', 'Under the map'],
          ['tl', 'Map, top left'],
          ['tr', 'Top right'],
          ['bl', 'Bottom left'],
          ['br', 'Bottom right'],
        ].map(([v, l]) => (
          <button key={v} type="button" className={chip((L.position || 'below') === v)} onClick={() => set({ position: v })}>
            {l}
          </button>
        ))}
      </Row>
      <Row label="Layout">
        {[
          ['auto', 'Automatic'],
          ['horizontal', 'Across'],
          ['vertical', 'Down'],
        ].map(([v, l]) => (
          <button key={v} type="button" className={chip((L.layout || 'auto') === v)} onClick={() => set({ layout: v })}>
            {l}
          </button>
        ))}
      </Row>
      <Row label="Swatches">
        {[
          ['square', 'Squares'],
          ['round', 'Circles'],
          ['line', 'Lines'],
        ].map(([v, l]) => (
          <button key={v} type="button" className={chip((L.swatch || 'square') === v)} onClick={() => set({ swatch: v })}>
            {l}
          </button>
        ))}
      </Row>
      <Row label="Font">
        <button type="button" className={chip(L.font !== 'head')} onClick={() => set({ font: 'body' })}>
          Text font
        </button>
        <button type="button" className={chip(L.font === 'head')} onClick={() => set({ font: 'head' })}>
          Title font
        </button>
      </Row>
      <Row label="Size">
        <input type="range" min="0.7" max="1.5" step="0.05" value={L.size || 1} onChange={(e) => set({ size: Number(e.target.value) })} className="flex-1 accent-sky-400" aria-label="Legend size" />
      </Row>
      {L.position && L.position !== 'below' && (
        <Row label="Panel">
          <Color value={L.background || '#0b1220'} onChange={(v) => set({ background: v })} label="Legend background" />
          <input type="range" min="0" max="1" step="0.05" value={L.opacity ?? 0.85} onChange={(e) => set({ opacity: Number(e.target.value) })} className="flex-1 accent-sky-400" aria-label="Legend background opacity" />
        </Row>
      )}
      <label className="flex items-center gap-2 text-xs text-slate-300">
        <input type="checkbox" checked={!!L.showRanges} onChange={(e) => set({ showRanges: e.target.checked })} />
        Show each category's value range and units
      </label>
      <label className="flex items-center gap-2 text-xs text-slate-300">
        <input type="checkbox" checked={!!L.showUnused} onChange={(e) => set({ showUnused: e.target.checked })} />
        Also list categories not on the map (the full scale)
      </label>
      {L.showUnused && (
        <div className="flex flex-wrap gap-1.5">
          {byOrder(doc.categories).map((c) => {
            const off = (L.hidden || []).includes(c.id);
            return (
              <button
                key={c.id}
                type="button"
                className={chip(!off)}
                disabled={used.has(c.id)}
                title={used.has(c.id) ? 'On the map, so it stays in the legend' : off ? 'Not listed' : 'Listed'}
                onClick={() => set({ hidden: off ? L.hidden.filter((h) => h !== c.id) : [...(L.hidden || []), c.id] })}
              >
                {c.label}
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}

// ---------- map

export function ForecastMap({ fx }) {
  const { doc, update } = fx;
  const m = doc.map;
  const set = (patch) => update((d) => ({ ...d, map: { ...d.map, ...patch } }));
  const [q, setQ] = useState('');
  const [found, setFound] = useState([]);
  useEffect(() => {
    if (q.trim().length < 2) return setFound([]);
    let alive = true;
    loadCities().then(() => {
      if (!alive) return;
      const s = q.trim().toLowerCase();
      setFound((cityList() || []).filter(([name]) => name.toLowerCase().startsWith(s)).slice(0, 8));
    });
    return () => {
      alive = false;
    };
  }, [q]);
  const goTo = (lon, lat, spanMi = 120) => {
    const dLat = spanMi / 69;
    const dLon = spanMi / (69 * Math.cos((lat * Math.PI) / 180));
    fx.zoomTo({ w: lon - dLon, e: lon + dLon, s: lat - dLat, n: lat + dLat });
  };
  const toggles = [
    ['states', 'State lines'],
    ['stateLabels', 'State names'],
    ['counties', 'County lines'],
    ['cities', 'Cities'],
    ['towns', 'Small towns (close up)'],
    ['interstates', 'Interstates'],
    ['highways', 'US and state highways'],
  ];
  return (
    <>
      <div>
        <span className={labelCls}>Region</span>
        <div className="flex flex-wrap gap-1.5">
          {REGIONS.map((r) => (
            <button key={r.id} type="button" className={chip(false)} onClick={() => fx.zoomTo({ ...r.box })}>
              {r.label}
            </button>
          ))}
          <button type="button" className={`${chip(false)} flex items-center gap-1`} onClick={() => fx.zoomToFeatures(doc.features)} disabled={!doc.features.length}>
            <LocateFixed className="h-3.5 w-3.5" /> Fit my forecast
          </button>
        </div>
      </div>
      <div className="relative">
        <span className={labelCls}>Go to a place</span>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="City name" className={inputCls} aria-label="Find a city" />
        {found.length > 0 && (
          <ul className="absolute z-20 mt-1 w-full overflow-hidden rounded-md border border-slate-700 bg-slate-900 shadow-xl">
            {found.map(([name, st, lon, lat]) => (
              <li key={`${name}-${st}-${lon}`}>
                <button
                  type="button"
                  className="block w-full px-2.5 py-1.5 text-left text-sm text-slate-200 hover:bg-slate-800"
                  onClick={() => {
                    goTo(lon, lat);
                    setQ('');
                  }}
                >
                  {name}, {st}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-1">
        {toggles.map(([k, l]) => (
          <label key={k} className="flex items-center gap-2 text-xs text-slate-300">
            <input type="checkbox" checked={!!m[k]} onChange={(e) => set({ [k]: e.target.checked })} />
            {l}
          </label>
        ))}
      </div>
      <Row label="Colors">
        <span className="flex items-center gap-1 text-[11px] text-slate-500">
          Lines <Color value={m.boundary} onChange={(v) => set({ boundary: v })} label="Boundary line color" />
        </span>
        <span className="flex items-center gap-1 text-[11px] text-slate-500">
          Names <Color value={m.labelColor} onChange={(v) => set({ labelColor: v })} label="Place name color" />
        </span>
        <span className="flex items-center gap-1 text-[11px] text-slate-500">
          Land <Color value={m.land} onChange={(v) => set({ land: v })} label="Land color (Plain map)" />
        </span>
        <span className="flex items-center gap-1 text-[11px] text-slate-500">
          Water <Color value={m.water} onChange={(v) => set({ water: v })} label="Water and background color (Plain map)" />
        </span>
      </Row>
      <p className="text-[11px] leading-snug text-slate-500">Land and water colors apply to the Plain map. Roads, towns and counties load only for the area you're looking at. Scroll on the map or use the zoom buttons to zoom.</p>
    </>
  );
}

// What stands between the forecast and a saved image.
// Errors block saving; warnings don't (a note on what the file will or won't have), so
// with only warnings it is ready to save, and says so above them.
export function ForecastChecklist({ problems }) {
  if (!problems.errors.length && !problems.warnings.length) return <p className="text-xs text-emerald-300">Ready to save: valid times, designation and legend are in place.</p>;
  return (
    <div className="space-y-1">
      {!problems.errors.length && <p className="text-xs text-emerald-300">Ready to save: valid times, designation and legend are in place.</p>}
      {problems.errors.map((e) => (
        <p key={e} className="text-xs leading-snug text-red-300">
          {e}
        </p>
      ))}
      {problems.warnings.map((w) => (
        <p key={w} className="text-xs leading-snug text-amber-200">
          {w}
        </p>
      ))}
    </div>
  );
}

// ---------- official reference layers

// layout: a customized forecast's maps ({ maps: [{ id, name, locked, refs: [{ id, opacity }] }], set(refId, on, opacity) }).
// Then the image has what those maps have, so these controls show and set the maps'
// layers (every map with the forecast on it); otherwise they set the forecast's own.
export function ForecastReferences({ fx, layout = null }) {
  const { doc, update } = fx;
  const prefOf = (id) => doc.refs.find((r) => r.id === id);
  const set = (id, patch) =>
    update((d) => {
      const has = d.refs.some((r) => r.id === id);
      const refs = has ? d.refs.map((r) => (r.id === id ? { ...r, ...patch } : r)) : [...d.refs, { id, on: false, opacity: id === 'radar' ? 0.85 : id === 'satellite' ? 1 : 0.5, inExport: true, ...patch }];
      return { ...d, refs };
    });
  const groups = [...new Set(REFERENCES.map((r) => r.group))];
  // On a customized layout: on which maps a layer is.
  const mapsWith = (id) => (layout ? layout.maps.filter((m) => m.refs.some((r) => r.id === id)) : []);
  const isOn = (id) => (layout ? mapsWith(id).length > 0 : !!prefOf(id)?.on);
  const opacityOf = (id) => (layout ? mapsWith(id)[0]?.refs.find((r) => r.id === id)?.opacity : prefOf(id)?.opacity) ?? (id === 'radar' ? 0.85 : id === 'satellite' ? 1 : 0.5);
  const toggle = (id, on) => {
    set(id, { on }); // (also what's drawn while you edit)
    layout?.set(id, on, opacityOf(id));
  };
  const setOpacity = (id, v) => {
    set(id, { opacity: v });
    layout?.set(id, true, v);
  };
  const anyOn = layout ? layout.maps.some((m) => m.refs.length) : doc.refs.some((r) => r.on);
  return (
    <>
      <p className="text-[11px] leading-snug text-slate-500">
        Official products to compare against while you draw. They are read-only, load from NOAA each time, and keep their own source and issue time, which are printed on the image whenever they're in it. They are never part of your forecast or your legend.
      </p>
      {layout && (
        <p className="rounded-md bg-sky-400/10 px-2 py-1.5 text-[11px] leading-snug text-sky-200">
          In this customized layout, what's on the {layout.maps.length === 1 ? 'map' : 'maps'} is what's in the saved image. A layer checked here goes on {layout.maps.length === 1 ? `"${layout.maps[0].name}"` : `all ${layout.maps.length} forecast maps`}; select a map to change its layers on their own.
          {layout.maps.some((m) => m.locked) ? ' Locked maps are left as they are.' : ''}
        </p>
      )}
      {anyOn && (
        <button type="button" className={chip(false)} onClick={fx.refreshRefs}>
          Load the newest versions
        </button>
      )}
      {groups.map((g) => (
        <div key={g}>
          <span className={labelCls}>{g}</span>
          <ul className="space-y-1">
            {REFERENCES.filter((r) => r.group === g).map((r) => {
              const p = prefOf(r.id);
              const on = isOn(r.id);
              const status = fx.refStatus[r.id];
              const data = fx.refData.find((x) => x.id === r.id) || null;
              const where = layout && on && layout.maps.length > 1 ? mapsWith(r.id) : null;
              return (
                <li key={r.id} className={`rounded-md ${on ? 'border border-slate-700 bg-slate-900/60 p-1.5' : ''}`}>
                  <label className="flex items-center gap-2 text-xs text-slate-200">
                    <input type="checkbox" checked={on} onChange={(e) => toggle(r.id, e.target.checked)} />
                    <span className="flex-1">{r.label}</span>
                    {on && status === 'loading' && <span className="text-[10px] text-slate-500">Loading...</span>}
                  </label>
                  {on && status && status !== 'loading' && <p className="mt-1 text-[11px] text-amber-200">Couldn&apos;t load: {status}</p>}
                  {on && data?.empty && <p className="mt-1 text-[11px] text-slate-400">Nothing to show: {data.empty} It isn&apos;t drawn or credited.</p>}
                  {on && (
                    <div className="mt-1.5 space-y-1 pl-5">
                      <Row label={r.id === 'satellite' ? 'Strength' : 'Opacity'}>
                        <input type="range" min="0.1" max="1" step="0.05" value={opacityOf(r.id)} onChange={(e) => setOpacity(r.id, Number(e.target.value))} className="flex-1 accent-sky-400" aria-label={`${r.label} opacity`} />
                      </Row>
                      {where && <p className="text-[11px] text-slate-400">On {where.length === layout.maps.length ? `all ${where.length} maps` : `${where.map((m) => `"${m.name}"`).join(', ')} (${where.length} of ${layout.maps.length} maps)`}</p>}
                      {!layout && (
                        <label className="flex items-center gap-2 text-[11px] text-slate-400">
                          <input type="checkbox" checked={p?.inExport !== false} onChange={(e) => set(r.id, { inExport: e.target.checked })} />
                          In the saved image (off: only while you draw)
                        </label>
                      )}
                      {data?.credit && <p className="text-[10px] leading-snug text-slate-500">{data.credit}</p>}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      <p className="text-[11px] leading-snug text-slate-500">Satellite replaces the map imagery while it's on. Radar comes from the radar nearest the middle of your map.</p>
    </>
  );
}
