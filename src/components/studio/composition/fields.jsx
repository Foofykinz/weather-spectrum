import React, { createContext, useContext, useEffect, useState } from 'react';

// Your brand kit's colors, offered as one-tap swatches by every color field.
export const PaletteContext = createContext([]);

// Small, consistent controls for the inspector: labeled numbers, colors with
// opacity, segmented choices, sliders and toggles. Every one is connected to
// a real document change by its caller.

export const chipCls = (on) =>
  `rounded-md border px-2 py-1 text-xs font-semibold disabled:cursor-default disabled:opacity-40 ${on ? 'border-sky-400/70 bg-sky-400/15 text-sky-200' : 'border-slate-700/80 text-slate-300 hover:bg-slate-800'}`;
export const labelCls = 'block text-[11px] font-semibold uppercase tracking-wide text-slate-500';

// A number that applies on Enter or when the field loses focus (typing "1" on
// the way to "120" doesn't shrink anything); arrows step it, Shift by 10.
export function NumberField({ label, value, onChange, step = 1, min = -1e6, max = 1e6, suffix = '', width = 'w-full', disabled = false, title }) {
  const shown = Number.isFinite(value) ? String(Math.round(value * 100) / 100) : '';
  const [text, setText] = useState(shown);
  useEffect(() => setText(shown), [shown]);
  const commit = (raw) => {
    const n = Number(raw);
    if (raw === '' || !Number.isFinite(n)) return setText(shown);
    const v = Math.max(min, Math.min(max, n));
    if (v !== value) onChange(v);
    setText(String(Math.round(v * 100) / 100));
  };
  return (
    <label className={`flex items-center gap-1.5 ${width}`} title={title}>
      <span className="w-5 shrink-0 text-[11px] font-semibold text-slate-500">{label}</span>
      <input
        type="text"
        inputMode="decimal"
        value={text}
        disabled={disabled}
        onChange={(e) => setText(e.target.value)}
        onBlur={(e) => commit(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit(e.currentTarget.value);
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            commit(String((Number(text) || 0) + (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1)));
          }
        }}
        className="min-w-0 flex-1 rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-xs tabular-nums text-slate-100 disabled:opacity-50"
        aria-label={title || label}
      />
      {suffix && <span className="text-[11px] text-slate-500">{suffix}</span>}
    </label>
  );
}

// Colors as #rrggbb or rgba(); the picker sets the color, the slider its opacity.
export function parseColor(c) {
  if (!c) return { hex: '#ffffff', a: 1 };
  const m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(c);
  if (m) return { hex: `#${[m[1], m[2], m[3]].map((v) => Number(v).toString(16).padStart(2, '0')).join('')}`, a: m[4] != null ? Number(m[4]) : 1 };
  if (/^#[0-9a-f]{6}$/i.test(c)) return { hex: c.toLowerCase(), a: 1 };
  if (/^#[0-9a-f]{3}$/i.test(c)) return { hex: `#${c.slice(1).split('').map((x) => x + x).join('')}`.toLowerCase(), a: 1 };
  return { hex: '#ffffff', a: 1 };
}
export const colorOf = (hex, a) => {
  if (a >= 0.999) return hex;
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.round(a * 100) / 100})`;
};
export function ColorField({ label, value, onChange, alpha = true, allowNone = false }) {
  const on = value != null;
  const { hex, a } = parseColor(value);
  const palette = useContext(PaletteContext);
  return (
    <div className="space-y-1">
    <div className="flex items-center gap-2">
      {allowNone && <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked ? colorOf(hex, a) : null)} aria-label={`${label} on`} />}
      <input type="color" value={hex} disabled={!on} onChange={(e) => onChange(colorOf(e.target.value, a))} className="h-7 w-9 shrink-0 cursor-pointer rounded border border-slate-700 bg-transparent disabled:opacity-40" aria-label={label} />
      <span className="w-20 shrink-0 text-xs text-slate-300">{label}</span>
      {alpha && on && (
        <input type="range" min="0" max="1" step="0.05" value={a} onChange={(e) => onChange(colorOf(hex, Number(e.target.value)))} className="min-w-0 flex-1 accent-sky-400" aria-label={`${label} opacity`} />
      )}
    </div>
    {palette.length > 0 && (
      <div className="flex gap-1 pl-11" role="group" aria-label={`${label}: brand colors`}>
        {palette.map((c) => (
          <button key={c} type="button" onClick={() => onChange(colorOf(c, on ? a : 1))} className={`h-4 w-4 rounded border ${hex === c ? 'border-white' : 'border-slate-600'}`} style={{ background: c }} aria-label={`${label}: brand color ${c}`} title={c} />
        ))}
      </div>
    )}
    </div>
  );
}

// typed: the number beside the slider can be typed in too (QA ST-E02: exact text sizes), from
// typedMin to typedMax (the slider's own range unless set), in `unit`.
export function Slider({ label, value, min, max, step, onChange, show = (v) => String(v), typed = false, typedMin = min, typedMax = max, unit = '' }) {
  if (typed)
    return (
      <div className="flex items-center gap-2 text-xs text-slate-300">
        <span className="w-20 shrink-0">{label}</span>
        <input type="range" min={min} max={max} step={step} value={Math.max(min, Math.min(max, value))} onChange={(e) => onChange(Number(e.target.value))} className="min-w-0 flex-1 accent-sky-400" aria-label={label} />
        <TypedNumber label={label} value={value} min={typedMin} max={typedMax} step={step} unit={unit} onChange={onChange} />
      </div>
    );
  return (
    <label className="flex items-center gap-2 text-xs text-slate-300">
      <span className="w-20 shrink-0">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="min-w-0 flex-1 accent-sky-400" aria-label={label} />
      <span className="w-10 shrink-0 text-right tabular-nums text-slate-400">{show(value)}</span>
    </label>
  );
}

// A small number box: applies on Enter or leaving it, arrows step (Shift by 10).
function TypedNumber({ label, value, min, max, step, unit, onChange }) {
  const shown = Number.isFinite(value) ? String(Math.round(value * 100) / 100) : '';
  const [text, setText] = useState(shown);
  useEffect(() => setText(shown), [shown]);
  const commit = (raw) => {
    const n = Number(raw);
    if (raw === '' || !Number.isFinite(n)) return setText(shown);
    const v = Math.max(min, Math.min(max, n));
    if (v !== value) onChange(v);
    setText(String(Math.round(v * 100) / 100));
  };
  return (
    <span className="flex shrink-0 items-center gap-0.5">
      <input
        type="text"
        inputMode="decimal"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={(e) => commit(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit(e.currentTarget.value);
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            commit(String(Math.round(((Number(text) || 0) + (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1)) * 100) / 100));
          }
        }}
        className="w-12 rounded border border-slate-700 bg-slate-900 px-1 py-0.5 text-right text-xs tabular-nums text-slate-100"
        aria-label={`${label} (type a number)`}
        data-typed={label}
      />
      {unit && <span className="text-[10px] text-slate-500">{unit}</span>}
    </span>
  );
}

export function Segmented({ label, value, options, onChange }) {
  return (
    <div className="flex flex-wrap items-center gap-1" role="group" aria-label={label}>
      {label && <span className="w-20 shrink-0 text-xs text-slate-400">{label}</span>}
      {options.map(([v, t, tip]) => (
        <button key={String(v)} type="button" className={chipCls(value === v)} aria-pressed={value === v} onClick={() => onChange(v)} title={tip}>
          {t}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ label, checked, onChange, title }) {
  return (
    <label className="flex items-center gap-2 text-xs text-slate-300" title={title}>
      <input type="checkbox" checked={!!checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

export function Group({ title, children, aside }) {
  return (
    <section className="space-y-2 border-t border-slate-800 pt-2.5 first:border-t-0 first:pt-0">
      <div className="flex items-center justify-between">
        <h4 className={labelCls}>{title}</h4>
        {aside}
      </div>
      {children}
    </section>
  );
}
