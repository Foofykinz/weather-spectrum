import React, { useRef } from 'react';

// The timeline: one block per script line (click to go there) and, with
// captions on, one block per caption. Drag anywhere to scrub; drag a caption
// to move it, or its edge to change its length (onCueTime(cue, from, to)).
// audio: [{ key, label, from, to, peaks, name, movable }] rows under the
// captions; a movable clip drags along the timeline (onAudioMove(key, from)).
// scenes: the finished scene list ({ uid, type, start, len, transition, label }), a row on top.
export default function Timeline({ script, cues, duration, time, onSeek, current, onCueTime, activeCue, audio, onAudioMove, scenes }) {
  const ref = useRef(null);
  const drag = useRef(null); // { mode: 'scrub' } | { mode: 'move' | 'start' | 'end', cue, x0, from0, to0 }
  if (!duration) return null;
  const pct = (s) => `${Math.max(0, Math.min(100, (s / duration) * 100))}%`;
  const secAt = (clientX) => {
    const r = ref.current.getBoundingClientRect();
    return Math.max(0, Math.min(duration, ((clientX - r.left) / r.width) * duration));
  };
  const perPx = () => duration / ref.current.getBoundingClientRect().width;
  const onDown = (e) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const clip = e.target.closest('[data-clip]');
    const row = clip && audio?.find((a) => a.key === clip.dataset.clip);
    if (row?.movable && onAudioMove) {
      drag.current = { mode: 'clip', row, x0: e.clientX, from0: row.from };
      return;
    }
    const el = e.target.closest('[data-cue]');
    const cue = el && cues?.find((c) => c.key === el.dataset.cue);
    if (cue && onCueTime) {
      const r = el.getBoundingClientRect();
      const edge = Math.min(10, r.width / 3);
      const mode = e.clientX - r.left < edge ? 'start' : r.right - e.clientX < edge ? 'end' : 'move';
      drag.current = { mode, cue, x0: e.clientX, from0: cue.from, to0: cue.to };
      onSeek(cue.from + 0.01);
      return;
    }
    drag.current = { mode: 'scrub' };
    onSeek(secAt(e.clientX));
  };
  const onMove = (e) => {
    const d = drag.current;
    if (!d) return;
    if (d.mode === 'scrub') return onSeek(secAt(e.clientX));
    const dt = (e.clientX - d.x0) * perPx();
    if (d.mode === 'clip') return onAudioMove(d.row.key, Math.max(0, Math.min(duration - 0.5, Math.round((d.from0 + dt) * 20) / 20)));
    const len = d.to0 - d.from0;
    let from = d.from0;
    let to = d.to0;
    if (d.mode === 'move') {
      from = Math.max(0, Math.min(duration - len, d.from0 + dt));
      to = from + len;
    } else if (d.mode === 'start') from = Math.max(0, Math.min(d.to0 - 0.3, d.from0 + dt));
    else to = Math.min(duration, Math.max(d.from0 + 0.3, d.to0 + dt));
    onCueTime(d.cue, Math.round(from * 20) / 20, Math.round(to * 20) / 20);
  };
  const end = () => {
    drag.current = null;
  };
  return (
    <div className="flex gap-2">
      <div className="w-14 shrink-0 space-y-1 pt-0.5 text-[11px] text-slate-500">
        {scenes && <div className="flex h-6 items-center">Scenes</div>}
        <div className="flex h-9 items-center">Script</div>
        {cues && <div className="flex h-6 items-center">Captions</div>}
        {audio?.map((a) => (
          <div key={a.key} className="flex h-7 items-center">
            {a.label}
          </div>
        ))}
      </div>
      <div ref={ref} className="relative flex-1 cursor-pointer touch-none select-none space-y-1" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={end} onPointerCancel={end}>
        {scenes && (
          <div className="relative h-6 overflow-hidden rounded bg-slate-900">
            {scenes.map((it, k) => (
              <div
                key={it.uid}
                className={`absolute inset-y-0.5 overflow-hidden rounded-sm border px-1.5 text-[10px] leading-[1.15rem] ${it.type === 'card' ? 'border-amber-300/50 bg-amber-300/20 text-amber-100' : 'border-indigo-300/40 bg-indigo-400/20 text-slate-200'}`}
                style={{ left: pct(it.start), width: `calc(${pct(it.len)} - 2px)` }}
                title={it.label}
              >
                {k > 0 && it.transition !== 'cut' && <span className="absolute inset-y-0 left-0 w-1 bg-white/40" />}
                <span className="block truncate">{`${k + 1}. ${it.label}`}</span>
              </div>
            ))}
          </div>
        )}
        <div className="relative h-9 overflow-hidden rounded bg-slate-900">
          {script?.map((s) => (
            <div
              key={s.key ?? s.at[0]}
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
          <div className="relative h-6 overflow-hidden rounded bg-slate-900">
            {cues.map((c) => {
              const now = time >= c.from && time < c.to;
              const tone = !c.on || !c.text.trim() ? 'border-slate-700 bg-transparent' : c.kind === 'yours' || c.kind === 'edited' ? 'border-amber-300/50 bg-amber-300/25' : 'border-slate-400/50 bg-slate-400/40';
              return (
                <div
                  key={c.key}
                  data-cue={c.key}
                  className={`absolute inset-y-0.5 cursor-grab rounded-sm border ${tone} ${now || activeCue === c.key ? 'ring-1 ring-amber-300' : ''}`}
                  style={{ left: pct(c.from), width: `calc(${pct(c.to - c.from)} - 1px)` }}
                  title={`${c.text}${c.kind === 'script' ? '' : ' (yours)'}. Drag to move; drag an edge to change its length.`}
                >
                  <span className="pointer-events-none absolute inset-y-0 left-0 w-1 cursor-ew-resize" />
                  <span className="pointer-events-none absolute inset-y-0 right-0 w-1 cursor-ew-resize" />
                </div>
              );
            })}
          </div>
        )}
        {audio?.map((a) => (
          <div key={a.key} className="relative h-7 overflow-hidden rounded bg-slate-900">
            <div
              data-clip={a.key}
              className={`absolute inset-y-0.5 overflow-hidden rounded-sm border ${a.key === 'voice' ? 'border-emerald-300/50 bg-emerald-400/15' : 'border-violet-300/50 bg-violet-400/15'} ${a.movable ? 'cursor-grab' : ''}`}
              style={{ left: pct(a.from), width: `calc(${pct(Math.min(duration, a.to) - a.from)} - 1px)` }}
              title={a.movable ? `${a.name}. Drag to move it.` : a.name}
            >
              {a.peaks && (
                <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 ${a.peaks.length} 100`} preserveAspectRatio="none" aria-hidden="true">
                  <path
                    d={Array.from(a.peaks, (v, i) => `M${i + 0.5} ${50 - v * 46}V${50 + v * 46}`).join('')}
                    stroke={a.key === 'voice' ? 'rgb(110 231 183 / 0.8)' : 'rgb(196 181 253 / 0.8)'}
                    strokeWidth="0.7"
                  />
                </svg>
              )}
              <span className="pointer-events-none relative block truncate px-1.5 text-[10px] leading-6 text-slate-200">{a.name}</span>
            </div>
          </div>
        ))}
        <div className="pointer-events-none absolute -bottom-0.5 -top-0.5 w-0.5 bg-amber-300" style={{ left: pct(time) }} />
      </div>
    </div>
  );
}
