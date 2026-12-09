import React, { Suspense, lazy } from 'react';
import { Eye, EyeOff, Lock, Unlock, ChevronUp, ChevronDown } from 'lucide-react';
import { boxIn, newElement, REQUIRED_TYPES } from '../../../studio/composition/document';
const NO_TYPES = new Set(); // (every element can move in a video: owner, 2026-12-08)
import { lockedUp } from '../../../studio/composition/geometry';
import { keepsRatio } from '../../../studio/composition/editor';
import { NumberField, ColorField, Slider, Segmented, Toggle, Group, chipCls } from './fields';
import { MAP_REGIONS } from '../../../studio/composition/presets';
import { ENTRANCES, EXITS, animatable, KEY_SNAP } from '../../../studio/composition/animate';
import { EventLayers } from './EventLayers';
// The map's Layers and transparency controls: loaded when a map is first selected (not in Studio's main chunk).
const MapLayersSection = lazy(() => import('./MapLayers').then((m) => ({ default: m.MapLayersSection })));
// The statistics parts' sections: loaded when one is first selected (not in Studio's main chunk).
const stat = (name) => lazy(() => import('./StatsSection').then((m) => ({ default: m[name] })));
const StatDataSection = stat('StatDataSection');
const StatWordsSection = stat('StatWordsSection');
const StatFormSection = stat('StatFormSection');
const StatLookSection = stat('StatLookSection');
const StatLegendSection = stat('StatLegendSection');
const loadingNote = <p className="text-[11px] text-slate-500">Loading…</p>;
import { DAYS, fetchOutlookText, quoteOf, quoteWords } from '../../../studio/spcText';

// The properties of what's selected on the canvas, and the list of elements.
// Every control changes the document through the composition editor
// (src/studio/composition/editor.js), so each change is one undo step and is
// drawn exactly as it will export.

export const TYPE_NAMES = { callout: 'Callout', value: 'Weather value', table: 'Table', text: 'Text', rect: 'Box', ellipse: 'Circle', line: 'Arrow', image: 'Image', clip: 'Clip', map: 'Map', legend: 'Legend', credit: 'Source credit', validity: 'Valid times', designation: 'Designation', group: 'Group', template: 'Template', chart: 'Chart', statmap: 'Statistics map', stat: 'Data card' };
export const nameOf = (el) => el.name || (el.type === 'text' ? String(el.text || '').slice(0, 40) || 'Text' : TYPE_NAMES[el.type] || el.type);
const pct = (v) => `${Math.round(v * 100)}%`;
const sec = (v) => `${v.toFixed(1)} s`;

// How an element moves in a video (animate.js): how it comes in and goes out,
// and keyframes. motion: { keyTime(el) -> the moment on its clock the preview
// is on, or null; span(el) -> { start, len } of its clock in the video;
// seek(t); viewNow(el) -> a map's view on screen }.
// A small sample of an entrance or exit: a block that moves the same way when you point at it
// (still for anyone who asks for reduced motion).
const SAMPLE_CSS = `
.ws-ms{position:relative;width:26px;height:20px;border-radius:4px;background:#0f172a;border:1px solid #334155;overflow:hidden;flex-shrink:0}
.ws-ms i{position:absolute;left:7px;top:5px;width:10px;height:8px;border-radius:2px;background:#38bdf8}
.ws-ms:hover i,label:hover .ws-ms i{animation:var(--a) 0.9s ease-out infinite}
@keyframes ws-in-fade{from{opacity:0}to{opacity:1}} @keyframes ws-in-rise{from{transform:translateY(10px);opacity:0}to{transform:none;opacity:1}}
@keyframes ws-in-drop{from{transform:translateY(-10px);opacity:0}to{transform:none;opacity:1}} @keyframes ws-in-left{from{transform:translateX(-14px)}to{transform:none}}
@keyframes ws-in-right{from{transform:translateX(14px)}to{transform:none}} @keyframes ws-in-pop{from{transform:scale(0.2)}70%{transform:scale(1.15)}to{transform:none}}
@keyframes ws-in-draw{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0 0 0 0)}}
@keyframes ws-out-fade{to{opacity:0}} @keyframes ws-out-rise{to{transform:translateY(-10px);opacity:0}} @keyframes ws-out-drop{to{transform:translateY(10px);opacity:0}}
@keyframes ws-out-left{to{transform:translateX(-14px)}} @keyframes ws-out-right{to{transform:translateX(14px)}} @keyframes ws-out-pop{to{transform:scale(0.1)}}
@media (prefers-reduced-motion: reduce){.ws-ms i{animation:none!important}}`;
function MotionSample({ kind, side }) {
  if (kind === 'none') return <span className="ws-ms opacity-40" aria-hidden="true"><style>{SAMPLE_CSS}</style><i /></span>;
  return (
    <span className="ws-ms" style={{ '--a': `ws-${side}-${kind}` }} aria-hidden="true" title="Point here to see the motion">
      <style>{SAMPLE_CSS}</style>
      <i />
    </span>
  );
}

function MotionSection({ el, editor, motion }) {
  const A = editor.actions;
  const an = el.anim || {};
  const kt = motion.keyTime(el);
  const span = motion.span(el);
  const keys = an.keys || [];
  const here = kt != null ? keys.find((k) => Math.abs(k.t - kt) <= KEY_SNAP) : null;
  const pick = (label, list, spec, side) => (
    <div className="space-y-1">
      <label className="flex items-center gap-2 text-xs text-slate-300">
        <span className="w-20 shrink-0 text-slate-400">{label}</span>
        <select value={spec?.kind || 'none'} onChange={(e) => A.setAnim(el.id, { [side]: { kind: e.target.value, dur: spec?.dur || 0.6 } })} className="min-w-0 flex-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs" aria-label={label}>
          {list.map(([v, t]) => (
            <option key={v} value={v}>
              {t}
            </option>
          ))}
        </select>
        {/* What the motion looks like (a small sample that moves on hover), and the real thing on the canvas. */}
        <MotionSample kind={spec?.kind || 'none'} side={side} />
        {motion.preview && (
          <button type="button" className={chipCls(false)} disabled={!spec || spec.kind === 'none'} onClick={() => motion.preview(el, side, spec)} title={`Plays how it ${side === 'in' ? 'comes in' : 'goes out'} on the preview`}>
            Preview
          </button>
        )}
      </label>
      {spec && spec.kind !== 'none' && <Slider label="Taking" value={spec.dur || 0.6} min={0.2} max={3} step={0.1} onChange={(v) => A.setAnim(el.id, { [side]: { ...spec, dur: v } })} show={sec} />}
    </div>
  );
  return (
    <Group title="Motion">
      {pick('Comes in', ENTRANCES, an.in, 'in')}
      {pick('Goes out', EXITS, an.out, 'out')}
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            className={chipCls(false)}
            disabled={kt == null || !!here}
            onClick={() => A.setKey(el.id, kt, el.type === 'map' ? { view: motion.viewNow(el) } : {})}
            title={kt == null ? 'Move the preview to a moment when it shows' : 'Keeps how it looks at this moment; move, resize or turn it at other moments for more'}
          >
            {kt == null ? 'Add a keyframe' : `Add a keyframe at ${kt.toFixed(1)} s`}
          </button>
          {keys.length > 0 && (
            <button type="button" className={chipCls(false)} onClick={() => A.setAnim(el.id, { keys: [] })}>
              Remove all
            </button>
          )}
        </div>
        {keys.length > 0 && (
          <ul className="flex flex-wrap gap-1" aria-label="Keyframes">
            {keys.map((k) => (
              <li key={k.t} className={`flex items-center rounded border text-[11px] ${here === k ? 'border-sky-400/70 bg-sky-400/15 text-sky-200' : 'border-slate-700 text-slate-300'}`}>
                <button type="button" className="px-1.5 py-0.5 tabular-nums" onClick={() => motion.seek(span.start + k.t)} title="Go to this keyframe">
                  {k.t.toFixed(1)} s
                </button>
                <button type="button" className="px-1 text-slate-500 hover:text-red-200" onClick={() => A.removeKey(el.id, k.t)} aria-label={`Remove the keyframe at ${k.t.toFixed(1)} s`}>
                  ✕
                </button>
              </li>
            ))}
          </ul>
        )}
        {here && <Slider label="Opacity here" value={here.opacity ?? 1} min={0} max={1} step={0.05} onChange={(v) => A.setKey(el.id, here.t, { opacity: v })} show={pct} />}
        <p className="text-[11px] leading-snug text-slate-500">
          {keys.length
            ? el.type === 'map'
              ? 'Moving, resizing or turning it, or moving the map (Move the map), at another moment adds a keyframe there; it glides between them.'
              : 'Moving, resizing or turning it at another moment adds a keyframe there; it glides between them.'
            : el.type === 'map'
              ? 'A keyframe keeps this place and this view of the map. Add one, go to a later moment and move the map: the camera glides between them.'
              : 'A keyframe keeps how it looks at this moment. Add one, go to a later moment and move it: it glides between them.'}
        </p>
      </div>
    </Group>
  );
}

// A map panel: its region, background, labels, the official products on it
// (with their state: loading, shown, or why not) and moving its geography.
export function MapSection({ el, set, map }) {
  const m = el.map;
  const setMap = (patch) => set({ map: { ...m, ...patch } });
  const products = map.products(el);
  const region = MAP_REGIONS.find((r) => ['w', 'e', 's', 'n'].every((k) => Math.abs(r.box[k] - m.view[k]) < 1e-6));
  const groups = [...new Set(map.references.map((r) => r.group))];
  return (
    <Group title="Map">
      <label className="flex items-center gap-2 text-xs text-slate-300">
        <span className="w-20 shrink-0 text-slate-400">Region</span>
        <select value={region?.id || ''} onChange={(e) => e.target.value && map.setView(el, MAP_REGIONS.find((r) => r.id === e.target.value).box)} className="min-w-0 flex-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs" aria-label="Map region">
          {!region && <option value="">Your framing</option>}
          {MAP_REGIONS.map((r) => (
            <option key={r.id} value={r.id}>
              {r.label}
            </option>
          ))}
        </select>
      </label>
      <div className="flex flex-wrap gap-1">
        <button type="button" className={chipCls(map.mode === el.id)} onClick={() => map.setMode(map.mode === el.id ? null : el.id)} aria-pressed={map.mode === el.id} title="Drag on the map to move it; pinch, scroll or the zoom buttons zoom. Double-click a map to start; Escape to stop.">
          {map.mode === el.id ? 'Done moving the map' : 'Move the map'}
        </button>
        {map.mode === el.id && map.zoom && (
          <>
            <button type="button" className={chipCls(false)} onClick={() => map.zoom(el, 1.25)}>
              Zoom in
            </button>
            <button type="button" className={chipCls(false)} onClick={() => map.zoom(el, 0.8)}>
              Zoom out
            </button>
          </>
        )}
        {m.link && (
          <button type="button" className={chipCls(false)} onClick={() => setMap({ link: null })} title="This map moves on its own again">
            Unlink
          </button>
        )}
      </div>
      {m.link && <p className="text-[11px] text-sky-200">Linked: moving this map moves the maps linked with it.</p>}
      <Segmented label="Background" value={m.basemap || 'plain'} options={[['plain', 'Plain'], ['terrain', 'Terrain'], ['night', 'Night']]} onChange={(v) => setMap({ basemap: v })} />
      <Toggle label="Cities and state names" checked={m.labels !== false} onChange={(v) => setMap({ labels: v })} />
      <Toggle label="Roads and small towns on close-ups" checked={!!m.roads} onChange={(v) => setMap({ roads: v })} />
      {(m.layers || []).some((l) => l.template) && (
        <Slider
          label="Template's weather areas"
          value={m.layers.find((l) => l.template).opacity ?? 1}
          min={0.1}
          max={1}
          step={0.05}
          onChange={(v) => setMap({ layers: m.layers.map((l) => (l.template ? { ...l, opacity: v } : l)) })}
          show={(v) => `${Math.round(v * 100)}%`}
        />
      )}
      <div className="space-y-1.5">
        <span className="text-xs text-slate-400">Official products on this map</span>
        {products.map((p, i) => (
          <div key={p.refId + i} className="space-y-1 rounded-md border border-slate-800 p-1.5">
            <div className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-xs text-slate-200">{p.label}</span>
              <button type="button" className="text-[11px] text-red-200 hover:underline" onClick={() => setMap({ layers: m.layers.filter((_, j) => j !== p.at) })}>
                Remove
              </button>
            </div>
            <p className={`text-[11px] ${p.status === 'failed' ? 'text-amber-200' : 'text-slate-500'}`} role="status">
              {p.status === 'loading' ? 'Loading...' : p.status === 'failed' ? `Not loaded: ${p.error} Saving will ask whether to leave it out or try again.` : p.status === 'empty' ? `Nothing to show: ${p.why} It isn't drawn or credited.` : p.data?.credit || 'Shown'}
            </p>
            {map.pin && (
              <div className="flex flex-wrap items-center gap-1.5">
                {p.ref.pin ? (
                  <>
                    <span className="text-[11px] text-amber-200">Kept as it was{p.data?.pinnedAt ? ` on ${new Date(p.data.pinnedAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}` : ''}</span>
                    <button type="button" className={chipCls(false)} onClick={() => map.unpin(el, p.at)} title="Show the newest version again">
                      Use the newest
                    </button>
                  </>
                ) : (
                  <button type="button" className={chipCls(false)} disabled={p.status !== 'ready'} onClick={() => map.pin(el, p.at, p.data)} title="This project keeps showing this version (its issue time stays in the credit)">
                    Keep this version
                  </button>
                )}
              </div>
            )}
            <Slider label="Opacity" value={p.ref.opacity ?? 0.6} min={0.1} max={1} step={0.05} onChange={(v) => setMap({ layers: m.layers.map((l, j) => (j === p.at ? { ...l, opacity: v } : l)) })} show={(v) => `${Math.round(v * 100)}%`} />
          </div>
        ))}
        <select
          value=""
          onChange={(e) => e.target.value && setMap({ layers: [...(m.layers || []), { ref: e.target.value, opacity: e.target.value === 'radar' ? 0.85 : e.target.value === 'satellite' ? 1 : 0.6 }] })}
          className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs"
          aria-label="Add an official product"
        >
          <option value="">Add an official product...</option>
          {groups.map((g) => (
            <optgroup key={g} label={g}>
              {map.references
                .filter((r) => r.group === g)
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
        <p className="text-[11px] leading-snug text-slate-500">Products load from their source each time and stay read-only; the map&apos;s credit names each one with its issue time.</p>
      </div>
      {map.events && <EventLayers el={el} setMap={setMap} map={map} />}
    </Group>
  );
}

// A weather value or table: which official value, live or pinned, and its source and time.
function DataSection({ el, set, data }) {
  const b = el.bind || {};
  const st = data.state(el);
  const setBind = (patch) => set({ bind: { ...b, ...patch } });
  const cur = data.bindable.find((x) => x.source === b.source && x.field === b.field);
  const cities = b.source === 'temps' ? data.cities() : [];
  const pinned = b.mode === 'pinned';
  return (
    <Group title="Data">
      {el.type === 'value' ? (
        <select value={cur?.id || ''} disabled={pinned} onChange={(e) => { const x = data.bindable.find((y) => y.id === e.target.value); setBind({ source: x.source, field: x.field, ...(x.source === 'temps' ? { offset: b.offset ?? 1 } : {}) }); }} className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs disabled:opacity-50" aria-label="Weather value">
          {data.bindable.map((x) => (
            <option key={x.id} value={x.id}>
              {x.label}
            </option>
          ))}
        </select>
      ) : (
        <Segmented label="Shows" value={b.field} options={[['high', 'Highs'], ['low', 'Lows']]} onChange={(v) => !pinned && setBind({ field: v })} />
      )}
      {b.source === 'temps' && el.type === 'value' && (
        <select value={b.city || ''} disabled={pinned} onChange={(e) => setBind({ city: e.target.value || null })} className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs disabled:opacity-50" aria-label="City">
          <option value="">{cities.length ? 'Pick a city' : 'Loading the cities...'}</option>
          {cities.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      )}
      {b.source === 'temps' && !pinned && <Segmented label="Day" value={b.offset ?? 1} options={[[0, 'Today'], [1, 'Tomorrow'], [2, 'Day 3']]} onChange={(v) => setBind({ offset: v })} />}
      {el.type === 'table' && !pinned && (
        <>
          <Slider label="Rows" value={b.rows || 8} min={3} max={20} step={1} onChange={(v) => setBind({ rows: v })} />
          <Segmented label="Order" value={b.order || 'desc'} options={[['desc', 'Warmest first'], ['asc', 'Coldest first']]} onChange={(v) => setBind({ order: v })} />
        </>
      )}
      {el.type === 'value' && (
        <div className="grid grid-cols-2 gap-1.5">
          <label className="flex items-center gap-1 text-xs text-slate-300">
            Before
            <input value={b.format?.prefix || ''} maxLength={20} onChange={(e) => setBind({ format: { ...b.format, prefix: e.target.value } })} className="min-w-0 flex-1 rounded border border-slate-700 bg-slate-900 px-1 py-0.5 text-xs" aria-label="Words before the value" />
          </label>
          <label className="flex items-center gap-1 text-xs text-slate-300">
            After
            <input value={b.format?.suffix || ''} maxLength={20} onChange={(e) => setBind({ format: { ...b.format, suffix: e.target.value } })} className="min-w-0 flex-1 rounded border border-slate-700 bg-slate-900 px-1 py-0.5 text-xs" aria-label="Words after the value" />
          </label>
          <Toggle label="Units (°F, %)" checked={b.format?.units !== false} onChange={(v) => setBind({ format: { ...b.format, units: v } })} />
        </div>
      )}
      <div className={`rounded-md px-2 py-1 text-[11px] leading-snug ${st.status === 'ready' ? 'bg-slate-900 text-slate-400' : st.status === 'loading' ? 'bg-slate-900 text-slate-400' : 'bg-amber-400/10 text-amber-200'}`} role="status">
        {st.status === 'loading' ? 'Loading...' : st.status === 'unavailable' ? `Unavailable: ${st.why}` : `${st.resolved.credit}.${pinned ? ` Kept as it was on ${new Date(st.resolved.pinnedAt).toLocaleString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })}.` : ' Live: updates with the source.'}`}
      </div>
      <Segmented
        label="Value"
        value={pinned ? 'pinned' : 'live'}
        options={[
          ['live', 'Live', 'The newest value from the source each time'],
          ['pinned', 'Pin this value', 'Keep exactly this value with its times (it will show as of then)'],
        ]}
        onChange={(v) => (v === 'pinned' ? data.pin(el) : data.live(el))}
      />
      <p className="text-[11px] leading-snug text-slate-500">The value comes from the source and can't be typed over. Style it any way you like; for your own numbers, use a text element.</p>
    </Group>
  );
}

export function Inspector({ editor, doc, format, selIds, overflow = [], clipped = [], fonts = [], duration = 0, isVideo = false, map = null, data = null, stats = null, onBrand = null, motion = null }) {
  const els = editor.view(doc);
  const sel = selIds.map((id) => els.find((e) => e.id === id)).filter(Boolean);
  const A = editor.actions;
  if (!sel.length) return null;
  if (sel.length > 1)
    return (
      <div className="space-y-3 rounded-lg border border-slate-800 p-2.5" aria-label="Selection">
        <p className="text-sm text-slate-200">{sel.length} selected</p>
        <Group title="Align">
          <div className="flex flex-wrap gap-1">
            {[
              ['left', 'Left'],
              ['hcenter', 'Center'],
              ['right', 'Right'],
              ['top', 'Top'],
              ['vmiddle', 'Middle'],
              ['bottom', 'Bottom'],
            ].map(([v, t]) => (
              <button key={v} type="button" className={chipCls(false)} onClick={() => A.align(v)}>
                {t}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1">
            <button type="button" className={chipCls(false)} disabled={sel.length < 3} onClick={() => A.distribute('x')} title="Equal gaps across (three or more)">
              Space across
            </button>
            <button type="button" className={chipCls(false)} disabled={sel.length < 3} onClick={() => A.distribute('y')} title="Equal gaps down (three or more)">
              Space down
            </button>
          </div>
        </Group>
        {map && sel.filter((e) => e.type === 'map').length >= 2 && (
          <Group title="Maps">
            <button type="button" className={chipCls(false)} onClick={() => map.link(sel.filter((e) => e.type === 'map'))} title="These maps show the same area and move together">
              Link these maps
            </button>
          </Group>
        )}
        {/* One map in the selection (a map just added comes selected with its credit): its settings, so products can be added right away. */}
        {map && sel.filter((e) => e.type === 'map').length === 1 && (() => {
          const m = sel.find((e) => e.type === 'map');
          return <MapSection el={m} set={(patch) => A.update(m.id, patch)} map={map} />;
        })()}
        <Actions editor={editor} sel={sel} onBrand={onBrand} />
      </div>
    );
  const el = sel[0];
  const st = el.style || {};
  const set = (patch) => A.update(el.id, patch);
  const setStyle = (patch) => A.update(el.id, { style: patch });
  const box = boxIn(doc, el, format);
  const isProtected = REQUIRED_TYPES.has(el.type); // (times, legend, designation: their own word controls; yours to hide or delete like anything)
  const over = overflow.find((o) => o.id === el.id);
  const cut = clipped.some((o) => o.id === el.id); // letters past the edge of the image: not in the file
  const locked = lockedUp(els, el); // itself or its group: nothing here changes it until it's unlocked (QA ST-011)
  return (
    <div className="space-y-3 rounded-lg border border-slate-800 p-2.5" aria-label={`${TYPE_NAMES[el.type] || 'Element'} properties`}>
      <div className="flex items-center gap-2">
        <span className="text-xs font-semibold text-slate-400">{TYPE_NAMES[el.type]}</span>
        <input value={el.name || ''} placeholder={nameOf(el)} maxLength={60} onChange={(e) => set({ name: e.target.value })} className="min-w-0 flex-1 rounded border border-slate-800 bg-transparent px-1.5 py-0.5 text-sm text-slate-100 focus:border-slate-600" aria-label="Element name" />
      </div>
      {locked && <p className="rounded-md bg-slate-800 px-2 py-1 text-[11px] leading-snug text-slate-200" role="status">Locked{el.locked ? '' : ' (its group is locked)'}: its place, size, words and look can&apos;t change. Unlock it below to edit it.</p>}
      <fieldset disabled={locked} className={`min-w-0 space-y-3 ${locked ? 'opacity-50' : ''}`} aria-label="Settings">
      {el.type !== 'group' && (
        <Group title="Position and size" aside={format !== doc.canvas.format ? <span className="text-[10px] text-slate-500">This shape only</span> : null}>
          <div className="grid grid-cols-2 gap-1.5">
            <NumberField label="X" value={box.x} onChange={(v) => A.setBox(el.id, { x: v })} title="Left edge (pixels)" />
            <NumberField label="Y" value={box.y} onChange={(v) => A.setBox(el.id, { y: v })} title="Top edge (pixels)" />
            <NumberField label="W" value={box.w} min={1} onChange={(v) => A.setBox(el.id, { w: v })} title="Width (pixels)" />
            <NumberField label="H" value={box.h} min={el.type === 'line' ? 0 : 1} onChange={(v) => A.setBox(el.id, { h: v })} title="Height (pixels)" />
            {el.type !== 'map' && <NumberField label="°" value={el.rotation || 0} min={-360} max={360} onChange={(v) => A.setBox(el.id, null, ((v % 360) + 360) % 360)} title="Rotation (degrees)" />}
          </div>
          {el.type !== 'line' && (
            <Toggle label="Keep proportions" checked={keepsRatio(el)} onChange={(v) => set({ keepRatio: v })} title="Width and height change together, on the canvas and here (Shift while dragging does the opposite)" />
          )}
          <div className="flex flex-wrap gap-1">
            {[
              ['left', 'Left'],
              ['hcenter', 'Center'],
              ['right', 'Right'],
              ['top', 'Top'],
              ['vmiddle', 'Middle'],
              ['bottom', 'Bottom'],
            ].map(([v, t]) => (
              <button key={v} type="button" className={chipCls(false)} onClick={() => A.align(v, true)} title={`Align to the canvas: ${t.toLowerCase()}`}>
                {t}
              </button>
            ))}
          </div>
        </Group>
      )}
      {el.type === 'group' && <GroupGeometry el={el} editor={editor} other={format !== doc.canvas.format} />}
      {el.type === 'map' && map && <MapSection el={el} set={set} map={map} />}
      {el.type === 'map' && map && (
        <Suspense fallback={loadingNote}>
          <MapLayersSection el={el} set={set} />
        </Suspense>
      )}
      {(el.type === 'value' || el.type === 'table') && data && <DataSection el={el} set={set} data={data} />}
      {(el.type === 'chart' || el.type === 'statmap' || el.type === 'stat') && stats && (
        <Suspense fallback={loadingNote}>
          <StatDataSection el={el} set={set} stats={stats} />
          <StatFormSection el={el} set={set} stats={stats} />
          <StatWordsSection el={el} set={set} />
          <StatLookSection el={el} setStyle={setStyle} stats={stats} fonts={fonts} />
        </Suspense>
      )}
      {el.type === 'legend' && el.source?.stat && (
        <Suspense fallback={loadingNote}>
          <StatLegendSection el={el} setStyle={setStyle} />
        </Suspense>
      )}
      {el.type === 'callout' && (
        <Group title="Callout">
          <textarea value={el.text || ''} rows={2} maxLength={200} onChange={(e) => set({ text: e.target.value })} className="w-full resize-y rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-sm text-slate-100" aria-label="Callout text" />
          <Slider label="Size" value={st.size || 34} min={14} max={80} step={1} onChange={(v) => setStyle({ size: v })} typed typedMin={6} typedMax={400} unit="px" />
          <ColorField label="Pointer" value={st.accent || '#38bdf8'} alpha={false} onChange={(v) => setStyle({ accent: v })} />
          <ColorField label="Background" value={st.fill || 'rgba(8,12,22,0.9)'} onChange={(v) => setStyle({ fill: v })} />
          <p className="text-[11px] leading-snug text-slate-500">Its pointer stays on its place on the map as you move or zoom the map. Drag the box anywhere.</p>
        </Group>
      )}
      {el.type === 'legend' && !el.source?.stat && (
        <Group title="Legend">
          <Segmented label="Layout" value={st.layout || 'horizontal'} options={[['horizontal', 'In a row'], ['vertical', 'In a column']]} onChange={(v) => setStyle({ layout: v })} />
          <Segmented label="Align" value={st.align === 'left' ? 'left' : 'center'} options={[['left', 'Left'], ['center', 'Center']]} onChange={(v) => setStyle({ align: v })} />
          <Slider label="Size" value={st.size || 24} min={14} max={60} step={1} onChange={(v) => setStyle({ size: v })} typed typedMin={6} typedMax={300} unit="px" />
          <ColorField label="Background" value={st.fill ?? null} allowNone onChange={(v) => setStyle({ fill: v })} />
          <p className="text-[11px] leading-snug text-slate-500">It lists the categories and fronts on its map, in their colors; change those in the forecast and the legend follows.</p>
        </Group>
      )}
      {(el.type === 'text' || el.type === 'value' || el.type === 'credit' || (isProtected && el.type !== 'legend')) && (
        <Group title="Text">
          {/* Words that come from the data (a template's title, facts or credit; a forecast's title; your brand
              name) are set where they come from, not here: a box here would change nothing. */}
          {el.type === 'text' && (el.source?.template || el.source?.forecast || el.source?.brand) && (
            <p className="text-[11px] leading-snug text-slate-400">
              {el.source?.brand
                ? 'Your brand name, from the brand kit.'
                : el.source?.forecast
                  ? 'Its words come from your forecast: change them in its details.'
                  : ['title', 'subtitle', 'fact'].includes(el.source?.template)
                    ? 'Its words come from the data and follow it. Change them above or double-click them on the picture.'
                    : 'Its words come from the data and follow it.'}
            </p>
          )}
          {el.type === 'text' && !(el.source?.template || el.source?.forecast || el.source?.brand) && <textarea value={el.text || ''} rows={3} maxLength={2000} onChange={(e) => set({ text: e.target.value })} className="w-full resize-y rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-sm text-slate-100" aria-label="Text" />}
          {el.type === 'text' && !(el.source?.template || el.source?.forecast || el.source?.brand) && <OfficialText el={el} set={set} doc={doc} add={A.add} />}
          {cut && <p className="rounded-md bg-red-500/10 px-2 py-1 text-[11px] text-red-200" role="status">Part of this text runs off the edge of the image, so that part isn&apos;t in the saved file. Move it inside, make the text smaller, or choose &quot;Shrink to fit&quot;.</p>}
          {over && (
            <p className="rounded-md bg-amber-400/10 px-2 py-1 text-[11px] text-amber-200">
              The text runs past its box ({over.lines.length} {over.lines.length === 1 ? 'line' : 'lines'}){st.fit === 'shrink' ? ', even at the smallest size "Shrink to fit" goes to (half the set size). Make the box bigger or the text shorter.' : '. Make the box bigger, the text smaller, or choose "Shrink to fit".'}
              {!cut && ' It is still drawn in full.'}
            </p>
          )}
          {fonts.length > 0 && (
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <span className="w-20 shrink-0 text-slate-400">Font</span>
              <select value={st.font || 'inter'} onChange={(e) => setStyle({ font: e.target.value })} className="min-w-0 flex-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs" aria-label="Font">
                {fonts.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <Slider label="Size" value={st.size || 48} min={10} max={240} step={1} onChange={(v) => setStyle({ size: v })} typed typedMin={6} typedMax={800} unit="px" />
          <Segmented label="Weight" value={st.weight || 700} options={[[400, 'Regular'], [600, 'Semi'], [800, 'Bold'], [900, 'Heavy']]} onChange={(v) => setStyle({ weight: v })} />
          <Segmented label="Align" value={st.align || 'center'} options={[['left', 'Left'], ['center', 'Center'], ['right', 'Right']]} onChange={(v) => setStyle({ align: v })} />
          <Segmented label="Vertical" value={st.valign || 'middle'} options={[['top', 'Top'], ['middle', 'Middle'], ['bottom', 'Bottom']]} onChange={(v) => setStyle({ valign: v })} />
          <Segmented label="Case" value={st.case || 'none'} options={[['none', 'As typed'], ['upper', 'AB'], ['title', 'Ab'], ['lower', 'ab']]} onChange={(v) => setStyle({ case: v })} />
          <Segmented label="Fit" value={st.fit || 'wrap'} options={[['wrap', 'Wrap', 'Lines wrap; text past the box is shown and flagged'], ['shrink', 'Shrink to fit', 'The size comes down until it fits'], ['none', 'No wrap', 'No wrapping: each line you type stays one line']]} onChange={(v) => setStyle({ fit: v })} />
          <Slider label="Line height" value={st.lineHeight || 1.15} min={0.8} max={2} step={0.05} onChange={(v) => setStyle({ lineHeight: v })} typed typedMin={0.6} typedMax={3} />
          <Slider label="Spacing" value={st.letterSpacing || 0} min={-4} max={20} step={0.5} onChange={(v) => setStyle({ letterSpacing: v })} typed typedMin={-20} typedMax={100} unit="px" />
          <ColorField label="Color" value={st.color || '#ffffff'} onChange={(v) => setStyle({ color: v })} />
          <ColorField label="Background" value={st.fill ?? null} allowNone onChange={(v) => setStyle({ fill: v })} />
          {st.fill && <Slider label="Corners" value={st.radius || 0} min={0} max={80} step={1} onChange={(v) => setStyle({ radius: v })} />}
          <Slider label="Padding" value={st.padding ?? 16} min={0} max={80} step={1} onChange={(v) => setStyle({ padding: v })} typed typedMin={0} typedMax={300} unit="px" />
          <ColorField label="Outline" value={st.stroke ?? null} allowNone onChange={(v) => setStyle({ stroke: v, strokeW: v ? st.strokeW || 3 : 0 })} />
          {st.stroke && <Slider label="Outline width" value={st.strokeW || 0} min={1} max={16} step={0.5} onChange={(v) => setStyle({ strokeW: v })} />}
        </Group>
      )}
      {(el.type === 'rect' || el.type === 'ellipse') && (
        <Group title="Fill and outline">
          <Segmented label="Fill" value={st.gradient ? 'gradient' : st.fill ? 'solid' : 'none'} options={[['none', 'None'], ['solid', 'Color'], ['gradient', 'Gradient']]} onChange={(v) => setStyle(v === 'none' ? { fill: null, gradient: null } : v === 'solid' ? { fill: st.fill || '#0b1220', gradient: null } : { gradient: st.gradient || { angle: 90, stops: [[0, '#0ea5e9'], [1, '#1e1b4b']] } })} />
          {st.fill && !st.gradient && <ColorField label="Color" value={st.fill} onChange={(v) => setStyle({ fill: v })} />}
          {st.gradient && (
            <>
              <ColorField label="From" value={st.gradient.stops[0][1]} onChange={(v) => setStyle({ gradient: { ...st.gradient, stops: [[0, v], st.gradient.stops[1]] } })} />
              <ColorField label="To" value={st.gradient.stops[1][1]} onChange={(v) => setStyle({ gradient: { ...st.gradient, stops: [st.gradient.stops[0], [1, v]] } })} />
              <Slider label="Angle" value={st.gradient.angle || 0} min={0} max={360} step={5} onChange={(v) => setStyle({ gradient: { ...st.gradient, angle: v } })} show={(v) => `${v}°`} />
            </>
          )}
          <ColorField label="Outline" value={st.stroke ?? null} allowNone onChange={(v) => setStyle({ stroke: v, strokeW: v ? st.strokeW || 4 : 0 })} />
          {st.stroke && <Slider label="Outline width" value={st.strokeW || 0} min={1} max={40} step={1} onChange={(v) => setStyle({ strokeW: v })} />}
          {el.type === 'rect' && <Slider label="Corners" value={st.radius || 0} min={0} max={200} step={1} onChange={(v) => setStyle({ radius: v })} />}
        </Group>
      )}
      {el.type === 'line' && (
        <Group title="Line">
          <ColorField label="Color" value={st.stroke || '#ffffff'} onChange={(v) => setStyle({ stroke: v })} />
          <Slider label="Width" value={st.strokeW || 8} min={1} max={48} step={1} onChange={(v) => setStyle({ strokeW: v })} />
          <Segmented label="Tip" value={st.head || 'none'} options={[['arrow', 'Arrow'], ['none', 'Plain']]} onChange={(v) => setStyle({ head: v })} />
          <Segmented label="Tail" value={st.tail || 'none'} options={[['arrow', 'Arrow'], ['none', 'Plain']]} onChange={(v) => setStyle({ tail: v })} />
          <Segmented label="Dash" value={st.dash ? 'dash' : 'solid'} options={[['solid', 'Solid'], ['dash', 'Dashed']]} onChange={(v) => setStyle({ dash: v === 'dash' ? [2, 1.6] : null })} />
        </Group>
      )}
      {(el.type === 'image' || el.type === 'clip') && (
        <Group title={el.type === 'image' ? 'Picture' : 'Clip'}>
          <Segmented label="Fit" value={st.fit || 'cover'} options={[['cover', 'Fill and crop'], ['contain', 'Whole'], ['fill', 'Stretch']]} onChange={(v) => setStyle({ fit: v })} />
          {(st.fit || 'cover') === 'cover' && (
            <>
              <Slider label="Focus across" value={(st.focus || [0.5, 0.5])[0]} min={0} max={1} step={0.01} onChange={(v) => setStyle({ focus: [v, (st.focus || [0.5, 0.5])[1]] })} show={pct} />
              <Slider label="Focus down" value={(st.focus || [0.5, 0.5])[1]} min={0} max={1} step={0.01} onChange={(v) => setStyle({ focus: [(st.focus || [0.5, 0.5])[0], v] })} show={pct} />
            </>
          )}
          <Slider label="Corners" value={st.radius || 0} min={0} max={200} step={1} onChange={(v) => setStyle({ radius: v })} />
          <ColorField label="Border" value={st.stroke ?? null} allowNone onChange={(v) => setStyle({ stroke: v, strokeW: v ? st.strokeW || 5 : 0 })} />
          {st.stroke && <Slider label="Border width" value={st.strokeW || 0} min={1} max={30} step={1} onChange={(v) => setStyle({ strokeW: v })} />}
          {el.type === 'clip' && <Slider label="Clip starts" value={el.trimIn || 0} min={0} max={Math.max(0, (el.clipDur || 1) - 0.5)} step={0.1} onChange={(v) => set({ trimIn: v })} show={sec} />}
          {el.type === 'clip' && <p className="text-[11px] text-slate-500">Shown without its sound. For a clip with sound, add it as a scene.</p>}
        </Group>
      )}
      {el.type !== 'group' && (
        <Group title="Effects">
          <Slider label="Opacity" value={el.opacity ?? 1} min={0.05} max={1} step={0.05} onChange={(v) => set({ opacity: v })} show={pct} />
          {'shadow' in st && <Toggle label="Shadow" checked={st.shadow} onChange={(v) => setStyle({ shadow: v })} />}
        </Group>
      )}
      {isVideo && duration > 0 && el.type !== 'group' && (() => {
        // An element of one of your scenes counts its times from that scene's start.
        const len = (el.scene && motion?.span(el)?.len) || duration;
        return (
          <Group title={el.scene ? 'When it shows in its scene' : 'When it shows'}>
            <div className="grid grid-cols-2 gap-1.5">
              <NumberField label="In" value={el.time?.from ?? 0} min={0} max={len} step={0.1} suffix="s" onChange={(v) => set({ time: { from: v, to: el.time?.to ?? null } })} title="Shows from (seconds)" />
              <NumberField label="Out" value={el.time?.to ?? Math.round(len * 10) / 10} min={0} max={len} step={0.1} suffix="s" onChange={(v) => set({ time: { from: el.time?.from ?? null, to: v } })} title="Shows until (seconds)" />
            </div>
            {el.time && (
              <button type="button" className={chipCls(false)} onClick={() => set({ time: null })}>
                {el.scene ? 'The whole scene' : 'The whole video'}
              </button>
            )}
          </Group>
        );
      })()}
      {isVideo && motion && animatable(el, NO_TYPES) && <MotionSection el={el} editor={editor} motion={motion} />}
      </fieldset>
      <Actions editor={editor} sel={sel} onBrand={onBrand} />
    </div>
  );
}

// A group's place, size and turn (QA ST-E01): the box around its members. Its size changes in
// proportion, members and their text sizes with it; turning moves each member round its middle.
function GroupGeometry({ el, editor, other }) {
  const A = editor.actions;
  const [turns, setTurns] = React.useState(0); // the turn field goes back to 0 after each turn
  const g = A.groupInfo(el.id);
  if (!g?.box) return null;
  const b = g.box;
  return (
    <Group title="Position and size" aside={other ? <span className="text-[10px] text-slate-500">This shape only</span> : null}>
      <div className="grid grid-cols-2 gap-1.5" data-group-geometry>
        <NumberField label="X" value={b.x} onChange={(v) => A.setGroup(el.id, { x: v })} title="Group left edge (pixels)" />
        <NumberField label="Y" value={b.y} onChange={(v) => A.setGroup(el.id, { y: v })} title="Group top edge (pixels)" />
        <NumberField label="W" value={b.w} min={8} onChange={(v) => A.setGroup(el.id, { w: v })} title="Group width (pixels; the height follows)" />
        <NumberField label="H" value={b.h} min={8} onChange={(v) => A.setGroup(el.id, { h: v })} title="Group height (pixels; the width follows)" />
        {g.turns && <NumberField key={turns} label="°" value={0} min={-360} max={360} onChange={(v) => { A.turnGroup(el.id, v); setTurns((n) => n + 1); }} title="Turn the group by (degrees)" />}
      </div>
      <p className="text-[11px] leading-snug text-slate-500">
        {g.locked
          ? 'Something in this group is locked, so it keeps its size and turn. Unlock it to change them.'
          : `Resizing keeps the group's proportions${other ? '; in this shape only the boxes change, because text sizes are shared by every shape' : ', and its text sizes, line widths and corners grow or shrink with it'}. ${g.turns ? 'Type a number in ° to turn it by that much.' : "It has a map in it, so it doesn't turn (maps face north)."}`}
      </p>
    </Group>
  );
}

// "Insert official text": SPC's own outlook headline or summary, as SPC wrote it (studio/spcText.js).
// The element remembers where its words came from (quote); the source credit names it while the
// text is shown. Edit the words freely afterwards: the credit then reads "Wording from".
// A small credit line right under the inserted official wording, like a citation: where it is from (its
// words come from the wording itself). Added only when the piece shows no credit of its own; yours to move,
// resize or delete. Placed from the text's own (base) box, so it follows the text into every shape.
export function quoteCredit(doc, textId) {
  const { w, h } = doc.canvas;
  const u = Math.min(w, h) / 1080;
  const t = doc.elements.find((e) => e.id === textId)?.box || { x: 40 * u, y: h - 100 * u, w: w - 80 * u, h: 0 };
  const ch = 74 * u; // (room for three lines at 18 px: the source line wraps rather than shrinking)
  const below = t.y + t.h + 6 * u;
  const y = below + ch <= h - 8 * u ? below : Math.max(8 * u, t.y - ch - 6 * u);
  return newElement('credit', { name: 'Wording credit', box: { x: t.x, y, w: Math.min(w - t.x, Math.max(t.w, 520 * u)), h: ch }, style: { size: 18 * u, color: 'rgba(255,255,255,0.9)', fill: 'rgba(0,0,0,0.5)', radius: 6 * u, padding: 6 * u, align: 'left', valign: 'top', fit: 'shrink', weight: 500 } });
}

function OfficialText({ el, set, doc, add }) {
  const [day, setDay] = React.useState(1);
  const [st, setSt] = React.useState({ busy: false, err: null, got: null });
  const run = React.useRef(0);
  const load = async (d) => {
    const id = ++run.current;
    setSt({ busy: true, err: null, got: null });
    try {
      const got = await fetchOutlookText(d);
      if (id === run.current) setSt({ busy: false, err: null, got });
    } catch (err) {
      if (id === run.current) setSt({ busy: false, err: err.message, got: null });
    }
  };
  const put = (words) => {
    set({ text: words, quote: quoteOf(st.got) });
    if (add && doc && !doc.elements.some((e) => e.type === 'credit' && !e.hidden)) add([quoteCredit(doc, el.id)], false);
  };
  return (
    <div className="space-y-1.5 rounded-md border border-slate-800 p-2" aria-label="Insert official text">
      <div className="flex items-center gap-1.5">
        <span className="flex-1 text-xs font-semibold text-slate-300">Insert official text</span>
        <select value={day} onChange={(e) => setDay(Number(e.target.value))} className="rounded-md border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-xs" aria-label="SPC outlook day">
          {DAYS.map((d) => (
            <option key={d} value={d}>
              SPC Day {d}
            </option>
          ))}
        </select>
        <button type="button" className={chipCls(false)} onClick={() => load(day)} disabled={st.busy} data-official-load>
          {st.busy ? 'Loading...' : 'Get'}
        </button>
      </div>
      {st.err && (
        <p className="text-[11px] leading-snug text-amber-200" role="status">
          {st.err}
        </p>
      )}
      {st.got && (
        <div className="space-y-1">
          <p className="text-[11px] leading-snug text-slate-500">Day {st.got.day} convective outlook, issued {st.got.issued || 'time not given'}:</p>
          {[
            ['Headline', st.got.headline],
            ['Summary', st.got.summary],
          ]
            .filter(([, w]) => w)
            .map(([label, w]) => (
              <button key={label} type="button" onClick={() => put(w)} className="block w-full rounded-md border border-slate-700 px-2 py-1 text-left text-[11px] leading-snug text-slate-200 hover:bg-slate-800" data-official-insert={label.toLowerCase()}>
                <span className="font-semibold text-slate-100">{label}: </span>
                {w}
              </button>
            ))}
        </div>
      )}
      {el.quote && <p className="text-[11px] leading-snug text-slate-500">Words from {quoteWords(el.quote)}. The source credit says so while this is shown.</p>}
    </div>
  );
}

function Actions({ editor, sel, onBrand }) {
  const A = editor.actions;
  const locked = sel.every((e) => e.locked);
  const hidden = sel.every((e) => e.hidden);
  const isGroup = sel.length === 1 && sel[0].type === 'group';
  return (
    <Group title="Arrange">
      <div className="flex flex-wrap gap-1">
        <button type="button" className={chipCls(false)} onClick={() => A.order('front')} title="Bring to front (Ctrl+Shift+])">
          To front
        </button>
        <button type="button" className={chipCls(false)} onClick={() => A.order('forward')} title="Bring forward (Ctrl+])">
          Forward
        </button>
        <button type="button" className={chipCls(false)} onClick={() => A.order('backward')} title="Send backward (Ctrl+[)">
          Backward
        </button>
        <button type="button" className={chipCls(false)} onClick={() => A.order('back')} title="Send to back (Ctrl+Shift+[)">
          To back
        </button>
      </div>
      <div className="flex flex-wrap gap-1">
        <button type="button" className={chipCls(false)} onClick={A.duplicate} title="Duplicate (Ctrl+D)">
          Duplicate
        </button>
        {onBrand && (
          <button type="button" className={chipCls(false)} onClick={() => onBrand(sel)} title="Your brand kit's font and colors on what's selected">
            Apply my brand
          </button>
        )}
        {sel.length > 1 && (
          <button type="button" className={chipCls(false)} onClick={A.group} title="Group (Ctrl+G)">
            Group
          </button>
        )}
        {isGroup && (
          <button type="button" className={chipCls(false)} onClick={A.ungroup} title="Ungroup (Ctrl+Shift+G)">
            Ungroup
          </button>
        )}
        <button type="button" className={chipCls(locked)} onClick={() => A.lock(!locked)} title="A locked element can't be picked on the canvas">
          {locked ? 'Unlock' : 'Lock'}
        </button>
        <button type="button" className={chipCls(hidden)} onClick={() => A.hide(!hidden)}>
          {hidden ? 'Show' : 'Hide'}
        </button>
        <button type="button" className="rounded-md border border-red-400/40 px-2 py-1 text-xs font-semibold text-red-200 hover:bg-red-500/15" onClick={A.remove} title="Delete">
          Delete
        </button>
      </div>
    </Group>
  );
}

// The elements, top of the stack first; groups with their members indented.
// Click to select (Shift adds); the eye and lock act at once; arrows reorder.
// Top of the stack first, each group's name above its own members (also top first).
const ordered = (items) => {
  const ids = new Set(items.map((e) => e.id));
  const kids = (parent) => items.filter((e) => (parent ? e.parent === parent : !e.parent || !ids.has(e.parent))).reverse();
  const out = [];
  const walk = (parent) => {
    for (const e of kids(parent)) {
      out.push(e);
      if (e.type === 'group') walk(e.id);
    }
  };
  walk(null);
  return out;
};
// follow: the selected row is scrolled into view in its box (the list kept beside the settings).
export function LayerList({ editor, doc, selIds, follow = false }) {
  const A = editor.actions;
  const list = React.useRef(null);
  const selKey = selIds.join(',');
  React.useEffect(() => {
    if (!follow || !list.current) return;
    const row = list.current.querySelector('[aria-pressed="true"]');
    const box = list.current.parentElement;
    if (row && box) {
      const r = row.getBoundingClientRect();
      const b = box.getBoundingClientRect();
      if (r.top < b.top || r.bottom > b.bottom) box.scrollTop += r.top - b.top - (b.height - r.height) / 2;
    }
  }, [follow, selKey]);
  const items = doc.elements.filter((e) => e.type !== 'template');
  if (!items.length) return null;
  const depth = (e) => {
    let n = 0;
    for (let p = e; p?.parent; p = doc.elements.find((x) => x.id === p.parent)) n++;
    return n;
  };
  return (
    <ol ref={list} className="space-y-0.5" aria-label="Layers">
      {ordered(items).map((e) => {
          const on = selIds.includes(e.id);
          return (
            <li key={e.id} className={`flex items-center gap-1 rounded-md border px-1.5 py-1 ${on ? 'border-sky-400/60 bg-sky-400/10' : 'border-transparent hover:bg-slate-900'}`} style={{ marginLeft: depth(e) * 14 }}>
              <button
                type="button"
                className="min-w-0 flex-1 truncate text-left text-sm text-slate-200"
                onClick={(ev) => A.select(ev.shiftKey ? (on ? selIds.filter((x) => x !== e.id) : [...selIds, e.id]) : [e.id])}
                aria-pressed={on}
              >
                <span className="mr-1.5 text-[11px] text-slate-500">{TYPE_NAMES[e.type]}</span>
                {e.type === 'text' || e.name ? nameOf(e) : ''}
              </button>
              <button type="button" className="rounded p-1 text-slate-400 hover:text-white" onClick={() => A.update(e.id, { hidden: !e.hidden })} aria-label={e.hidden ? `Show ${nameOf(e)}` : `Hide ${nameOf(e)}`}>
                {e.hidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
              <button type="button" className="rounded p-1 text-slate-400 hover:text-white" onClick={() => A.update(e.id, { locked: !e.locked })} aria-label={e.locked ? `Unlock ${nameOf(e)}` : `Lock ${nameOf(e)}`}>
                {e.locked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5 opacity-40" />}
              </button>
              <button
                type="button"
                className="rounded p-1 text-slate-400 hover:text-white"
                onClick={() => {
                  A.select([e.id]);
                  A.order('forward');
                }}
                aria-label={`Move ${nameOf(e)} up`}
              >
                <ChevronUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                className="rounded p-1 text-slate-400 hover:text-white"
                onClick={() => {
                  A.select([e.id]);
                  A.order('backward');
                }}
                aria-label={`Move ${nameOf(e)} down`}
              >
                <ChevronDown className="h-3.5 w-3.5" />
              </button>
            </li>
          );
        })}
    </ol>
  );
}
