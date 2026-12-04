import React, { useState } from 'react';
import { MousePointer2, Hand, Hexagon, Brush, Spline, Minus, Pencil, ArrowUpRight, Circle, MapPin, Type, Trash2, Copy, ZoomIn, ZoomOut, Thermometer, Navigation, Wind, Check, X } from 'lucide-react';
import { TOOLS, toolOf } from '../../../studio/forecast/editor.js';

// The drawing toolbar over the preview: the tools, the category new areas
// get, smoothing and detail for freehand drawing, and what the tool does.

const ICONS = { select: MousePointer2, pan: Hand, polygon: Hexagon, freehand: Brush, contour: Spline, line: Minus, freeline: Pencil, arrow: ArrowUpRight, circle: Circle, point: MapPin, text: Type, temp: Thermometer, motion: Navigation, wind: Wind };

// Small drawings of the analysis symbols (the toolbar shows what they draw).
function FrontIcon({ type }) {
  const c = { cold: '#3b82f6', warm: '#ef4444', stationary: '#ef4444', occluded: '#a855f7', dryline: '#d97706', trough: '#f59e0b', isobar: '#e2e8f0' }[type];
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true">
      <path d="M2 15 L22 15" stroke={type === 'stationary' ? 'url(#st)' : c} strokeWidth="2.2" strokeDasharray={type === 'trough' ? '4 3' : undefined} fill="none" />
      {type === 'stationary' && (
        <defs>
          <linearGradient id="st">
            <stop offset="50%" stopColor="#ef4444" />
            <stop offset="50%" stopColor="#3b82f6" />
          </linearGradient>
        </defs>
      )}
      {(type === 'cold' || type === 'occluded') && <path d="M4 15 L8 8 L12 15 Z" fill={type === 'cold' ? c : c} />}
      {type === 'cold' && <path d="M13 15 L17 8 L21 15 Z" fill={c} />}
      {(type === 'warm' || type === 'occluded') && <path d={type === 'warm' ? 'M5 15 A4 4 0 0 1 13 15 Z' : 'M14 15 A4 4 0 0 1 22 15 Z'} fill={c} />}
      {type === 'stationary' && (
        <>
          <path d="M3 15 A4 4 0 0 1 11 15 Z" fill="#ef4444" />
          <path d="M13 15 L17 22 L21 15 Z" fill="#3b82f6" />
        </>
      )}
      {type === 'dryline' && <path d="M5 15 A4 4 0 0 1 13 15 M14 15 A4 4 0 0 1 22 15" stroke={c} strokeWidth="1.8" fill="none" />}
      {type === 'isobar' && <text x="12" y="11" textAnchor="middle" fontSize="8" fill={c} fontWeight="700">1012</text>}
    </svg>
  );
}
const Letter = ({ ch, color }) => (
  <span className="flex h-4 w-4 items-center justify-center text-[15px] font-black leading-none" style={{ color }} aria-hidden="true">
    {ch}
  </span>
);

export default function ForecastToolbar({ fx, onZoom }) {
  const { editor, doc, settings, setSettings } = fx;
  const [analysis, setAnalysis] = useState(() => doc?.kind === 'fSurface');
  if (!doc) return null;
  const tool = editor.state.tool;
  const t = toolOf(tool);
  const showAnalysis = analysis || doc.kind === 'fSurface' || TOOLS.find((x) => x.id === tool)?.group === 'analysis';
  const btn = (on) => `flex h-9 min-w-9 items-center justify-center gap-1.5 rounded-md border px-2 text-xs font-semibold ${on ? 'border-sky-400/80 bg-sky-400/20 text-sky-100' : 'border-slate-700/80 text-slate-300 hover:bg-slate-800'}`;
  const toolBtn = (x) => {
    const Icon = ICONS[x.id];
    const icon = x.front ? <FrontIcon type={x.front} /> : x.symbol === 'H' ? <Letter ch="H" color="#60a5fa" /> : x.symbol === 'L' ? <Letter ch="L" color="#f87171" /> : Icon ? <Icon className="h-4 w-4" aria-hidden="true" /> : null;
    return (
      <button
        key={x.id}
        type="button"
        className={btn(tool === x.id)}
        aria-pressed={tool === x.id}
        aria-label={x.label}
        title={`${x.label}${x.key ? ` (${x.key.toUpperCase()})` : ''}${x.tip ? `: ${x.tip}` : ''}`}
        onClick={() => editor.setTool(x.id)}
      >
        {icon}
        {x.group === 'analysis' && <span className="hidden xl:inline">{x.label.replace(' front', '')}</span>}
      </button>
    );
  };
  const drafting = !!editor.state.draft;
  const catChoices = doc.categories;
  const usesCategory = ['polygon', 'freehand', 'contour', 'circle'].includes(tool);
  return (
    <div className="w-full space-y-2 rounded-xl border border-slate-800 bg-slate-900/70 p-2" role="toolbar" aria-label="Drawing tools">
      <div className="flex flex-wrap items-center gap-1">
        {TOOLS.filter((x) => !x.group).map(toolBtn)}
        <span className="mx-1 h-6 w-px bg-slate-700" aria-hidden="true" />
        <button type="button" className={btn(false)} onClick={() => onZoom(1.25)} aria-label="Zoom in" title="Zoom in (or scroll on the map)">
          <ZoomIn className="h-4 w-4" aria-hidden="true" />
        </button>
        <button type="button" className={btn(false)} onClick={() => onZoom(0.8)} aria-label="Zoom out" title="Zoom out">
          <ZoomOut className="h-4 w-4" aria-hidden="true" />
        </button>
        <span className="mx-1 h-6 w-px bg-slate-700" aria-hidden="true" />
        <button type="button" className={btn(false)} onClick={() => editor.duplicate()} disabled={!fx.sel} aria-label="Duplicate the selected shape" title="Duplicate (Ctrl+D)">
          <Copy className="h-4 w-4" aria-hidden="true" />
        </button>
        <button type="button" className={btn(false)} onClick={() => editor.deleteSelected()} disabled={!fx.sel} aria-label="Delete the selected shape or point" title="Delete (Delete key)">
          <Trash2 className="h-4 w-4" aria-hidden="true" />
        </button>
        <button type="button" className={`${btn(showAnalysis)} ml-auto`} onClick={() => setAnalysis((a) => !a)} aria-expanded={showAnalysis} title="Fronts, pressure centers, isobars, temperatures, storm motion and wind">
          Analysis tools
        </button>
      </div>
      {showAnalysis && <div className="flex flex-wrap items-center gap-1 border-t border-slate-800 pt-2">{TOOLS.filter((x) => x.group === 'analysis').map(toolBtn)}</div>}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-300">
        {usesCategory && (
          <label className="flex items-center gap-1.5">
            <span className="text-slate-400">New areas:</span>
            <select
              value={settings.category && catChoices.some((c) => c.id === settings.category) ? settings.category : ''}
              onChange={(e) => setSettings({ category: e.target.value || null })}
              className="rounded-md border border-slate-700 bg-slate-900 px-1.5 py-1 text-xs"
              aria-label="Category for new areas"
            >
              <option value="">No category</option>
              {catChoices.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
            {settings.category && <span className="h-3.5 w-3.5 rounded-sm" style={{ background: catChoices.find((c) => c.id === settings.category)?.color }} aria-hidden="true" />}
          </label>
        )}
        {(t.kind === 'stroke' || t.kind === 'clicks') && (
          <>
            <label className="flex items-center gap-1.5" title="Evens out a shaky hand. The area you drew is kept.">
              <span className="text-slate-400">Smoothing</span>
              <input type="range" min="0" max="8" step="1" value={settings.smoothing} onChange={(e) => setSettings({ smoothing: Number(e.target.value) })} className="w-20 accent-sky-400" aria-label="Smoothing" />
            </label>
            <label className="flex items-center gap-1.5" title="How closely freehand shapes follow your stroke. Fewer points are easier to edit. The area changes by less than 1%.">
              <span className="text-slate-400">Simplify</span>
              <input type="range" min="0.3" max="6" step="0.1" value={settings.detail} onChange={(e) => setSettings({ detail: Number(e.target.value) })} className="w-20 accent-sky-400" aria-label="Simplify" />
            </label>
          </>
        )}
        {/* Laid out whenever a click tool is on and shown while drawing, so the map
            never moves under the pointer when the first point goes down (QA ST-006). */}
        {t.kind === 'clicks' && (
          <span className={`flex gap-1 ${drafting ? '' : 'invisible'}`} aria-hidden={drafting ? undefined : 'true'}>
            <button type="button" className={btn(true)} onClick={() => editor.finishDraft()} tabIndex={drafting ? undefined : -1}>
              <Check className="h-4 w-4" aria-hidden="true" /> {t.closed ? 'Close area' : 'Finish'}
            </button>
            <button type="button" className={btn(false)} onClick={() => editor.cancelDraft()} tabIndex={drafting ? undefined : -1}>
              <X className="h-4 w-4" aria-hidden="true" /> Cancel
            </button>
          </span>
        )}
      </div>
      <div className="flex items-start gap-2">
        <p className="min-h-[2.1rem] flex-1 text-xs leading-snug text-slate-400" aria-live="polite">
          <span className="font-semibold text-slate-200">{t.label}.</span> {editor.hint()}
        </p>
        <details className="relative shrink-0 text-xs">
          <summary className="cursor-pointer select-none text-slate-400 hover:text-slate-200">Shortcuts</summary>
          <div className="absolute right-0 z-30 mt-1 w-64 rounded-lg border border-slate-700 bg-slate-900 p-3 text-slate-300 shadow-xl">
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
              {[
                ...TOOLS.filter((x) => x.key).map((x) => [x.key.toUpperCase(), x.label]),
                ['Enter', 'Finish the area or line'],
                ['Esc', 'Cancel drawing, then deselect'],
                ['Ctrl+Z', 'Undo (while drawing: the last point)'],
                ['Delete', 'Delete the selected point or shape'],
                ['Alt-click', 'Remove a point'],
                ['Ctrl+D', 'Duplicate'],
                ['[ and ]', 'Move down or up the list'],
                ['Arrows', 'Nudge (Shift: further)'],
                ['Scroll', 'Zoom around the pointer'],
                ['Two fingers', 'Move and zoom the map'],
              ].map(([k, l]) => (
                <React.Fragment key={k}>
                  <dt className="font-semibold text-slate-100">{k}</dt>
                  <dd>{l}</dd>
                </React.Fragment>
              ))}
            </dl>
          </div>
        </details>
      </div>
      {fx.notice && (
        <p className="rounded-md bg-amber-400/10 px-2 py-1 text-xs text-amber-200" role="status">
          {fx.notice}
        </p>
      )}
    </div>
  );
}
