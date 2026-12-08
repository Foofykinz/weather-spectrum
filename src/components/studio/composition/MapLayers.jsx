import React from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { ColorField, Slider, Segmented, Toggle, Group, chipCls } from './fields';
import { MAP_MODES, MAP_LAYERS, cleanLayering, resolveLayering } from '../../../studio/mapLayering';
import { BACKDROPS } from '../../../studio/canvas';

// A map's layers and transparency (src/studio/mapLayering.js): the map's mode (full, muted,
// transparent, weather only), each layer on its own (shown or not, opacity, color, line width),
// the place names' look, and the map's shape (mask, edge fade, wash). Every change goes through
// the composition editor (one undo step each) and draws exactly as it exports. A map with no
// layering draws as it always has: "Standard map" puts it back.
const pct = (v) => `${Math.round(v * 100)}%`;
const FADES = [
  ['', 'None'],
  ['all', 'All edges'],
  ['round', 'Soft oval'],
  ['ends', 'Top and bottom'],
  ['top', 'Top'],
  ['bottom', 'Bottom'],
  ['left', 'Left'],
  ['right', 'Right'],
];

export function MapLayersSection({ el, set }) {
  const m = el.map;
  const lay = cleanLayering(m.layering);
  const R = resolveLayering(m.layering) || resolveLayering({ mode: 'full' });
  const setLay = (patch) => set({ map: { ...m, layering: cleanLayering({ ...(lay || { mode: 'full' }), ...patch }) } });
  const setLayer = (id, patch) => setLay({ [id]: { ...(lay?.[id] || {}), ...patch } });
  const bd = BACKDROPS[m.basemap || 'plain'] || {};
  const imagery = !!bd.url;
  // What each switch shows now (a mode leaves some to the map's own settings).
  const own = {
    states: m.look?.states !== false,
    counties: m.look ? !!m.look.counties : !!bd.counties,
    roads: !!m.roads,
    cities: m.labels !== false,
    stateLabels: m.labels !== false && m.stateLabels !== false,
  };
  const shown = (id) => R[id].show ?? own[id];
  const rows = MAP_LAYERS.filter((l) => (l.id === 'imagery' ? imagery : l.id === 'land' || l.id === 'water' ? !imagery || !shown('imagery') : true));
  return (
    <Group title="Layers and transparency" aside={lay ? <button type="button" className="text-[11px] text-sky-300 hover:underline" onClick={() => set({ map: { ...m, layering: null } })}>Standard map</button> : null}>
      <Segmented label="Map" value={lay ? lay.mode : ''} options={MAP_MODES.map((x) => [x.id, x.label, x.blurb])} onChange={(v) => setLay({ mode: v })} />
      {lay?.mode === 'muted' && <Slider label="Ground" value={lay.opacity ?? 0.45} min={0} max={1} step={0.05} onChange={(v) => setLay({ opacity: v })} show={pct} />}
      {lay && (lay.mode === 'transparent' || lay.mode === 'data') && <p className="text-[11px] leading-snug text-slate-500">What&apos;s under the map shows through it: move a photo, gradient or shape beneath it in Layers.</p>}
      <details className="rounded-md border border-slate-800 p-1.5" open={!!lay}>
        <summary className="cursor-pointer text-xs text-slate-300">Each layer</summary>
        <div className="mt-1.5 space-y-2">
          {rows.map((l) => {
            const on = shown(l.id);
            const r = R[l.id];
            return (
              <div key={l.id} className="space-y-1" data-map-layer={l.id}>
                <div className="flex items-center gap-2">
                  <button type="button" className="text-slate-300 hover:text-white" onClick={() => setLayer(l.id, { show: !on })} aria-pressed={on} aria-label={`${on ? 'Hide' : 'Show'} ${l.label}`} title={on ? 'Hide' : 'Show'}>
                    {on ? <Eye size={14} /> : <EyeOff size={14} />}
                  </button>
                  <span className={`text-xs ${on ? 'text-slate-200' : 'text-slate-500'}`}>{l.label}</span>
                </div>
                {on && l.id !== 'cities' && l.id !== 'stateLabels' && (
                  <div className="space-y-1 pl-6">
                    <Slider label="Opacity" value={r.alpha ?? 1} min={l.min || 0.05} max={1} step={0.05} onChange={(v) => setLayer(l.id, { opacity: v })} show={pct} />
                    {l.color && <ColorField label="Color" value={r.color || null} alpha={false} allowNone onChange={(v) => setLayer(l.id, { color: v || undefined })} />}
                    {l.width && <Slider label="Width" value={r.width ?? (l.id === 'states' ? 1.6 : 0.9)} min={l.width[0]} max={l.width[1]} step={0.1} onChange={(v) => setLayer(l.id, { width: v })} show={(v) => `${v.toFixed(1)} px`} />}
                  </div>
                )}
                {l.id === 'weather' && !on && <p className="pl-6 text-[11px] leading-snug text-amber-200">The weather is hidden on this map. Saving will point it out: a weather graphic without its weather can mislead.</p>}
              </div>
            );
          })}
          {imagery && <Slider label="Color" value={1 - (lay?.gray || 0)} min={0} max={1} step={0.05} onChange={(v) => setLay({ gray: 1 - v })} show={pct} />}
        </div>
      </details>
      <details className="rounded-md border border-slate-800 p-1.5">
        <summary className="cursor-pointer text-xs text-slate-300">Place names</summary>
        <div className="mt-1.5 space-y-1.5">
          <ColorField label="Color" value={lay?.labels?.color || null} alpha={false} allowNone onChange={(v) => setLay({ labels: { ...(lay?.labels || {}), color: v || undefined } })} />
          <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Outline">
            <span className="w-20 shrink-0 text-xs text-slate-400">Outline</span>
            {[['', 'Automatic'], ['none', 'None']].map(([v, t]) => (
              <button key={t} type="button" className={chipCls((lay?.labels?.outline || '') === v)} onClick={() => setLay({ labels: { ...(lay?.labels || {}), outline: v || undefined } })}>
                {t}
              </button>
            ))}
          </div>
          {lay?.labels?.outline !== 'none' && <ColorField label="Outline color" value={lay?.labels?.outline && lay.labels.outline !== 'none' ? lay.labels.outline : null} alpha={false} allowNone onChange={(v) => setLay({ labels: { ...(lay?.labels || {}), outline: v || undefined } })} />}
          <Toggle label="Soft shadow" checked={!!lay?.labels?.shadow} onChange={(v) => setLay({ labels: { ...(lay?.labels || {}), shadow: v } })} />
        </div>
      </details>
      <details className="rounded-md border border-slate-800 p-1.5">
        <summary className="cursor-pointer text-xs text-slate-300">Shape and edges</summary>
        <div className="mt-1.5 space-y-1.5">
          <Segmented label="Shape" value={lay?.mask || 'rect'} options={[['rect', 'Box'], ['circle', 'Circle'], ['ellipse', 'Oval'], ['arch', 'Arch']]} onChange={(v) => setLay({ mask: v })} />
          <label className="flex items-center gap-2 text-xs text-slate-300">
            <span className="w-20 shrink-0 text-slate-400">Edge fade</span>
            <select value={lay?.fade?.sides || ''} onChange={(e) => setLay({ fade: e.target.value ? { sides: e.target.value, size: lay?.fade?.size ?? 0.18 } : undefined })} className="min-w-0 flex-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs" aria-label="Edge fade">
              {FADES.map(([v, t]) => (
                <option key={t} value={v}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          {lay?.fade && <Slider label="Fade size" value={lay.fade.size} min={0.02} max={0.5} step={0.01} onChange={(v) => setLay({ fade: { ...lay.fade, size: v } })} show={pct} />}
          <Slider label="Edge shade" value={R.shade} min={0} max={1} step={0.05} onChange={(v) => setLay({ shade: v })} show={pct} />
          <Toggle label="Edge line" checked={R.frame} onChange={(v) => setLay({ frame: v })} />
          <Toggle label="Color wash over the ground" checked={!!lay?.wash} onChange={(v) => setLay({ wash: v ? { from: '#1e3a8a', to: '#7c3aed', angle: 90, opacity: 0.35 } : undefined })} />
          {lay?.wash && (
            <div className="space-y-1 pl-2">
              <ColorField label="From" value={lay.wash.from} alpha={false} onChange={(v) => setLay({ wash: { ...lay.wash, from: v } })} />
              <ColorField label="To" value={lay.wash.to} alpha={false} onChange={(v) => setLay({ wash: { ...lay.wash, to: v } })} />
              <Slider label="Angle" value={lay.wash.angle} min={0} max={360} step={5} onChange={(v) => setLay({ wash: { ...lay.wash, angle: v } })} show={(v) => `${v}°`} />
              <Slider label="Strength" value={lay.wash.opacity} min={0.05} max={1} step={0.05} onChange={(v) => setLay({ wash: { ...lay.wash, opacity: v } })} show={pct} />
            </div>
          )}
          <p className="text-[11px] leading-snug text-slate-500">The weather&apos;s colors are never changed: a wash lies over the ground only, under the weather.</p>
        </div>
      </details>
    </Group>
  );
}
