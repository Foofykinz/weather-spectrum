import React, { useRef } from 'react';

// The timeline: one block per script line (click to go there) and, with
// captions on, one tick per caption. Drag anywhere on it to scrub.
export default function Timeline({ script, cues, duration, time, onSeek, current }) {
  const ref = useRef(null);
  const dragging = useRef(false);
  if (!duration) return null;
  const pct = (s) => `${Math.max(0, Math.min(100, (s / duration) * 100))}%`;
  const seekAt = (e) => {
    const r = ref.current.getBoundingClientRect();
    onSeek(Math.max(0, Math.min(duration, ((e.clientX - r.left) / r.width) * duration)));
  };
  const end = () => {
    dragging.current = false;
  };
  return (
    <div className="flex gap-2">
      <div className="w-14 shrink-0 space-y-1 pt-0.5 text-[11px] text-slate-500">
        <div className="flex h-9 items-center">Script</div>
        {cues && <div className="flex h-3 items-center">Captions</div>}
      </div>
      <div
        ref={ref}
        className="relative flex-1 cursor-pointer touch-none select-none space-y-1"
        onPointerDown={(e) => {
          dragging.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          seekAt(e);
        }}
        onPointerMove={(e) => dragging.current && seekAt(e)}
        onPointerUp={end}
        onPointerCancel={end}
        aria-hidden="true"
      >
        <div className="relative h-9 overflow-hidden rounded bg-slate-900">
          {script?.map((s) => (
            <div
              key={s.at[0]}
              className={`absolute inset-y-1 overflow-hidden rounded-sm border px-1.5 text-[11px] leading-7 ${
                current === s ? 'border-sky-300/70 bg-sky-400/35 text-white' : s.text.trim() ? 'border-sky-400/25 bg-sky-400/15 text-slate-300' : 'border-slate-700 bg-transparent text-slate-600'
              }`}
              style={{ left: pct(s.at[0]), width: `calc(${pct(s.at[1] - s.at[0])} - 2px)` }}
              title={s.text}
            >
              <span className="block truncate">{s.text.trim() || 'No line'}</span>
            </div>
          ))}
        </div>
        {cues && (
          <div className="relative h-3 overflow-hidden rounded bg-slate-900">
            {cues.map((c, i) => (
              <div key={i} className={`absolute inset-y-0.5 rounded-sm ${time >= c.from && time < c.to ? 'bg-amber-300/80' : 'bg-slate-500/50'}`} style={{ left: pct(c.from), width: `calc(${pct(c.to - c.from)} - 1px)` }} title={c.text} />
            ))}
          </div>
        )}
        <div className="pointer-events-none absolute -bottom-0.5 -top-0.5 w-0.5 bg-amber-300" style={{ left: pct(time) }} />
      </div>
    </div>
  );
}
