import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

// Typing straight onto the canvas: a text field laid exactly over a text
// element (or a callout's label), in its font, size, color, alignment and
// turn, so the words are edited where they are. The canvas draws the element
// without its words meanwhile, so nothing shows twice.
// Enter: a new line. Ctrl/Cmd+Enter or clicking away: keep. Esc: put back.
//
// el: the element as shown now (its box in the shape); canvas: the canvas;
// k: the shape's style scale; family(fontId) -> a CSS font family.

// Words you can type over: your own text and callouts, and the title and
// second line a template or forecast fills in (typing sets your own).
export function inlineEditable(el) {
  if (!el || el.locked || el.hidden) return false;
  if (el.type === 'callout' || (el.type === 'text' && !el.source)) return true;
  const s = el.type === 'text' && el.source;
  return !!s && (s.template === 'title' || s.template === 'subtitle' || s.forecast === 'title' || s.forecast === 'subtitle');
}

export default function InlineText({ el, canvas, k = 1, family, value, onChange, onDone }) {
  const area = useRef(null);
  const [, setTick] = useState(0);
  // Follows the canvas when the page scrolls or the window changes.
  useEffect(() => {
    const again = () => setTick((n) => n + 1);
    window.addEventListener('scroll', again, true);
    window.addEventListener('resize', again);
    return () => {
      window.removeEventListener('scroll', again, true);
      window.removeEventListener('resize', again);
    };
  }, []);
  useEffect(() => {
    const t = area.current;
    if (!t) return;
    t.focus({ preventScroll: true });
    t.select();
  }, []);
  // As tall as its words (so they sit where the canvas would put them).
  useLayoutEffect(() => {
    const t = area.current;
    if (!t) return;
    t.style.height = '0px';
    t.style.height = `${t.scrollHeight}px`;
  });
  if (!canvas) return null;
  const r = canvas.getBoundingClientRect();
  const s = r.width / canvas.width; // screen pixels per canvas pixel
  const st = el.style || {};
  const callout = el.type === 'callout';
  // A callout's words sit right of its accent stripe, left-aligned (as render.js draws them).
  const inset = callout ? 22 * k * s : 0;
  const pad = (callout ? 10 : st.padding ?? 0) * k * s;
  const size = (st.size || (callout ? 34 : 48)) * k * s;
  const valign = callout ? 'middle' : st.valign || 'middle';
  const box = el.box;
  return (
    <div
      className="fixed z-30 flex rounded-sm outline outline-2 outline-offset-2 outline-sky-400"
      style={{
        left: r.left + box.x * s + inset,
        top: r.top + box.y * s,
        width: Math.max(8, box.w * s - inset),
        height: Math.max(8, box.h * s),
        padding: pad,
        alignItems: valign === 'top' ? 'flex-start' : valign === 'bottom' ? 'flex-end' : 'center',
        transform: el.rotation ? `rotate(${el.rotation}deg)` : undefined,
        transformOrigin: `${box.w * s / 2 - inset}px ${box.h * s / 2}px`,
      }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <textarea
        ref={area}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => onDone(true)}
        onKeyDown={(e) => {
          e.stopPropagation(); // Studio's shortcuts (delete, nudge, undo) stay out of typing
          if (e.key === 'Escape') {
            e.preventDefault();
            onDone(false);
          } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            onDone(true);
          }
        }}
        rows={1}
        spellCheck
        aria-label="Edit the text"
        className="block w-full resize-none overflow-hidden border-0 bg-transparent p-0 caret-sky-300 outline-none selection:bg-sky-400/40"
        style={{
          font: `${st.weight || (callout ? 800 : 700)} ${size}px ${family(st.font)}`,
          lineHeight: callout ? 1.24 : st.lineHeight || 1.15,
          letterSpacing: callout ? undefined : `${(st.letterSpacing || 0) * k * s}px`,
          color: st.color || '#ffffff',
          textAlign: callout ? 'left' : st.align || 'center',
          textTransform: st.case === 'upper' ? 'uppercase' : st.case === 'lower' ? 'lowercase' : st.case === 'title' ? 'capitalize' : 'none',
          textShadow: st.shadow ? `0 ${2 * s}px ${8 * s}px rgba(0,0,0,0.6)` : 'none',
        }}
      />
    </div>
  );
}
