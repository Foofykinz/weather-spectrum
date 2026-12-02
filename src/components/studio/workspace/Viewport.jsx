import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

// The canvas viewport: the piece fitted to the space (as before) or shown at a
// zoom you pick (scroll or drag with Space held to move around), with optional
// rulers and a grid over it. Zooming here only changes how big the canvas is
// on screen: never the map's own framing and never the file. Rulers, grid and
// guides are HTML over the canvas, so they can't end up in an export.
//
// zoom: 'fit' or a scale (1 = actual size: one canvas pixel per screen pixel).
// fitStyle: the box the fitted canvas sits in. size: [w, h] canvas pixels.

export const ZOOMS = [0.1, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.5, 2, 3, 4];
export const nextZoom = (z, dir) => (dir > 0 ? ZOOMS.find((x) => x > z + 1e-6) ?? ZOOMS[ZOOMS.length - 1] : [...ZOOMS].reverse().find((x) => x < z - 1e-6) ?? ZOOMS[0]);

export function Viewport({ zoom, setZoom, fitStyle, size, rulers, grid, gridStep = 54, children, onScale }) {
  const outer = useRef(null);
  const inner = useRef(null);
  const [shown, setShown] = useState(1); // screen pixels per canvas pixel now
  const [panning, setPanning] = useState(false);
  const pan = useRef(null);
  // How big the canvas is on screen.
  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(() => {
      const s = el.getBoundingClientRect().width / size[0];
      if (s > 0) setShown(s);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [size]);
  useEffect(() => onScale?.(shown), [shown]); // eslint-disable-line react-hooks/exhaustive-deps
  // Space held: drag to move around (when zoomed in).
  useEffect(() => {
    const typing = (e) => ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName) || e.target?.isContentEditable;
    const down = (e) => {
      if (e.code === 'Space' && !typing(e) && zoom !== 'fit') {
        e.preventDefault();
        setPanning(true);
      }
    };
    const up = (e) => e.code === 'Space' && setPanning(false);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [zoom]);
  // Ctrl (or Cmd) and the wheel zoom the view around the pointer; the wheel alone stays the canvas's own.
  useEffect(() => {
    const el = outer.current;
    if (!el) return undefined;
    const onWheel = (e) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      e.stopPropagation();
      const cur = zoom === 'fit' ? shown : zoom;
      const next = Math.max(ZOOMS[0], Math.min(ZOOMS[ZOOMS.length - 1], cur * Math.exp(-e.deltaY * 0.0015)));
      const r = el.getBoundingClientRect();
      const fx = (e.clientX - r.left + el.scrollLeft) / cur;
      const fy = (e.clientY - r.top + el.scrollTop) / cur;
      setZoom(Math.round(next * 100) / 100);
      requestAnimationFrame(() => {
        el.scrollLeft = fx * next - (e.clientX - r.left);
        el.scrollTop = fy * next - (e.clientY - r.top);
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false, capture: true });
    return () => el.removeEventListener('wheel', onWheel, { capture: true });
  }, [zoom, shown, setZoom]);
  const startPan = (e) => {
    if (!(panning || e.button === 1) || zoom === 'fit') return;
    e.preventDefault();
    e.stopPropagation();
    pan.current = { x: e.clientX, y: e.clientY, sl: outer.current.scrollLeft, st: outer.current.scrollTop, id: e.pointerId };
    outer.current.setPointerCapture(e.pointerId);
  };
  const movePan = (e) => {
    const p = pan.current;
    if (!p) return;
    e.stopPropagation();
    outer.current.scrollLeft = p.sl - (e.clientX - p.x);
    outer.current.scrollTop = p.st - (e.clientY - p.y);
  };
  const endPan = (e) => {
    if (!pan.current) return;
    e.stopPropagation();
    pan.current = null;
  };
  const step = shown > 0 ? [50, 100, 200, 500, 1000].find((s) => s * shown >= 60) || 1000 : 100;
  const overlays = (
    <>
      {grid && (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage: 'linear-gradient(to right, rgba(148,163,184,0.18) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.18) 1px, transparent 1px)',
            backgroundSize: `${gridStep * shown}px ${gridStep * shown}px`,
          }}
          aria-hidden="true"
        />
      )}
      {rulers && (
        <div className="pointer-events-none absolute inset-0 text-[9px] tabular-nums text-slate-300" aria-hidden="true">
          <div className="absolute inset-x-0 top-0 h-4 bg-slate-950/70">
            {Array.from({ length: Math.floor(size[0] / step) + 1 }, (_, i) => (
              <span key={i} className="absolute top-0 h-full border-l border-slate-400/60 pl-0.5" style={{ left: i * step * shown }}>
                {i * step}
              </span>
            ))}
          </div>
          <div className="absolute inset-y-0 left-0 w-4 bg-slate-950/70">
            {Array.from({ length: Math.floor(size[1] / step) + 1 }, (_, i) => (
              <span key={i} className="absolute left-0 w-full border-t border-slate-400/60" style={{ top: i * step * shown }}>
                <span className="absolute left-0.5 top-0 origin-top-left -rotate-90 translate-y-6">{i * step}</span>
              </span>
            ))}
          </div>
        </div>
      )}
    </>
  );
  // One tree in both modes (only styles change), so the canvas inside is never remounted.
  const fit = zoom === 'fit';
  return (
    <div
      ref={outer}
      className={fit ? 'relative' : `relative w-full overflow-auto rounded-lg border border-slate-800 bg-slate-950 ${panning ? 'cursor-grab' : ''}`}
      style={fit ? fitStyle : { height: 'calc(100dvh - 15rem)', minHeight: 360 }}
      onPointerDownCapture={startPan}
      onPointerMoveCapture={movePan}
      onPointerUpCapture={endPan}
      onPointerCancelCapture={endPan}
      aria-label={fit ? undefined : 'Canvas viewport'}
    >
      <div className={fit ? '' : 'p-6'} style={fit ? undefined : { width: size[0] * zoom + 48 }}>
        <div ref={inner} className="relative" style={fit ? undefined : { width: size[0] * zoom }}>
          {children}
          {overlays}
        </div>
      </div>
    </div>
  );
}

export function ViewportBar({ zoom, setZoom, shown, rulers, setRulers, grid, setGrid, expanded, setExpanded }) {
  const pct = Math.round((zoom === 'fit' ? shown : zoom) * 100);
  const btn = (on) => `rounded-md border px-2 py-1 text-xs font-semibold ${on ? 'border-sky-400/70 bg-sky-400/15 text-sky-200' : 'border-slate-700/80 text-slate-300 hover:bg-slate-800'}`;
  const cur = zoom === 'fit' ? shown : zoom;
  return (
    <div className="flex flex-wrap items-center gap-1" role="group" aria-label="View">
      <button type="button" className={btn(zoom === 'fit')} onClick={() => setZoom('fit')} title="Fit the canvas to the space">
        Fit
      </button>
      <button type="button" className={btn(false)} onClick={() => setZoom(nextZoom(cur, -1))} aria-label="Zoom out the view" title="Zoom out (Ctrl+wheel)">
        −
      </button>
      <span className="w-12 text-center text-xs tabular-nums text-slate-300" aria-live="polite" title="How big the canvas is on screen (the file's size never changes)">
        {pct}%
      </span>
      <button type="button" className={btn(false)} onClick={() => setZoom(nextZoom(cur, 1))} aria-label="Zoom in the view" title="Zoom in (Ctrl+wheel); hold Space and drag to move around">
        +
      </button>
      <button type="button" className={btn(zoom === 1)} onClick={() => setZoom(1)} title="Actual size: one pixel of the file per screen pixel">
        100%
      </button>
      <span className="mx-1 h-4 w-px bg-slate-800" />
      <button type="button" className={btn(rulers)} onClick={() => setRulers(!rulers)} aria-pressed={rulers}>
        Rulers
      </button>
      <button type="button" className={btn(grid)} onClick={() => setGrid(!grid)} aria-pressed={grid}>
        Grid
      </button>
      {setExpanded && (
        <button type="button" className={`${btn(expanded)} hidden lg:inline-block`} onClick={() => setExpanded(!expanded)} aria-pressed={expanded} title="More room for the canvas (hides the library)">
          {expanded ? 'Show library' : 'Expand canvas'}
        </button>
      )}
    </div>
  );
}
