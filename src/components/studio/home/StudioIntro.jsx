import React, { useEffect, useRef, useState } from 'react';
import { X, Check, ChevronDown, ChevronUp, ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Maximize2, Minimize2 } from 'lucide-react';
import { SAME_WEATHER } from '../../../studio/gallery';
import { Btn, btnClass } from '../ui';

// The hands-on introduction (docs/studio-creative-experience-plan.md, M3). It runs in the real
// editor on a real sample (2024's final tornado records), as an untitled piece: nothing is saved
// unless you save it, and your own projects are never touched. A docked card, not a modal: the
// canvas and panels stay usable. Each step moves on when you've done it (or with Next/Skip).
//
// api (from Studio): doc, view(), sel, theme, themes, setTheme, select, moveBy, scaleBy,
// openElements, add, brand, saveDesign, home, sampleNote.

export const INTRO_KEY = 'ws.studio.intro.v1';

const STEPS = ['possible', 'style', 'move', 'add', 'brand', 'done'];
const DEMO_BRANDS = [
  { id: 'bold', label: 'Bold', style: { font: 'barlow', title: '#fde047', text: '#ffffff', accent: '#f97316' }, swatch: ['#fde047', '#f97316'] },
  { id: 'classic', label: 'Classic', style: { font: 'playfair', title: '#ffffff', text: '#e2e8f0', accent: '#38bdf8' }, swatch: ['#ffffff', '#38bdf8'] },
  { id: 'fresh', label: 'Fresh', style: { font: 'montserrat', title: '#a7f3d0', text: '#f0fdf4', accent: '#10b981' }, swatch: ['#a7f3d0', '#10b981'] },
];
const headlineOf = (els) => els.find((e) => e.type === 'text' && e.statRole === 'title') || els.find((e) => e.type === 'text');
const sameBox = (a, b) => a && b && ['x', 'y', 'w', 'h'].every((k) => Math.abs((a[k] || 0) - (b[k] || 0)) < 0.5);

export default function StudioIntro({ api, onClose }) {
  const [step, setStep] = useState(0);
  const [done, setDone] = useState({});
  const [small, setSmall] = useState(false);
  const base = useRef({});
  const id = STEPS[step];
  const card = useRef(null);

  // What each step watches: the starting state is kept when the step opens.
  useEffect(() => {
    const els = api.view();
    const h = headlineOf(els);
    base.current = { theme: api.theme, head: h ? { id: h.id, box: { ...h.box } } : null, count: api.doc.elements.length };
    card.current?.querySelector('h2')?.focus({ preventScroll: true });
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const b = base.current;
    if (id === 'style' && api.theme && b.theme && api.theme !== b.theme) setDone((d) => ({ ...d, style: true }));
    if (id === 'move' && b.head) {
      const now = api.view().find((e) => e.id === b.head.id);
      if (now && !sameBox(now.box, b.head.box)) setDone((d) => ({ ...d, move: true }));
    }
    if (id === 'add' && api.doc.elements.length > b.count) setDone((d) => ({ ...d, add: true }));
  }, [api.doc, api.theme, id]); // eslint-disable-line react-hooks/exhaustive-deps
  // A step done moves on by itself after a moment (Next is there too).
  useEffect(() => {
    if (!done[id] || id === 'brand' || id === 'done') return undefined;
    const t = setTimeout(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), 1400);
    return () => clearTimeout(t);
  }, [done, id]);

  const next = () => setStep((s) => Math.min(s + 1, STEPS.length - 1));
  const head = base.current.head;
  const progress = (
    <ol className="flex gap-1" aria-label={`Step ${step + 1} of ${STEPS.length}`}>
      {STEPS.map((s, i) => (
        <li key={s} className={`h-1.5 flex-1 rounded-full ${i < step || done[s] ? 'bg-orange-400' : i === step ? 'bg-orange-400/50' : 'bg-slate-700'}`} />
      ))}
    </ol>
  );
  const doneMark = done[id] && (
    <p className="flex items-center gap-1.5 text-sm font-semibold text-emerald-300" role="status">
      <Check className="h-4 w-4" aria-hidden="true" />
      Nice. That&apos;s it.
    </p>
  );

  const wide = id === 'possible' || id === 'done';
  return (
    <div
      ref={card}
      role="region"
      aria-label="Studio introduction"
      data-intro={id}
      className={`fixed z-40 rounded-2xl border border-orange-400/40 bg-slate-950/95 shadow-2xl shadow-black/50 backdrop-blur ${
        wide ? 'inset-x-2 bottom-[4.5rem] sm:inset-x-auto sm:bottom-6 sm:left-1/2 sm:w-[640px] sm:-translate-x-1/2' : 'inset-x-2 bottom-[4.5rem] sm:inset-x-auto sm:bottom-6 sm:left-6 sm:w-[380px]'
      } lg:bottom-6`}
    >
      <div className="flex items-center gap-2 border-b border-slate-800 px-4 py-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-orange-300">
          Intro · {step + 1} of {STEPS.length}
        </span>
        <span className="flex-1" />
        <button type="button" className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white" onClick={() => setSmall((v) => !v)} aria-label={small ? 'Show the intro card' : 'Make the intro card small'} aria-expanded={!small}>
          {small ? <ChevronUp className="h-4 w-4" aria-hidden="true" /> : <ChevronDown className="h-4 w-4" aria-hidden="true" />}
        </button>
        <button type="button" className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white" onClick={() => onClose('skip')} aria-label="Close the intro">
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      {!small && (
        <div className="max-h-[42dvh] space-y-3 overflow-y-auto px-4 py-3 sm:max-h-[60dvh]">
          {progress}
          {id === 'possible' && (
            <>
              <h2 tabIndex={-1} className="text-xl font-bold text-white outline-none">
                Same weather. Endless possibilities.
              </h2>
              <p className="text-sm text-slate-300">Studio gives you the weather data and creative tools. You decide how the story looks.</p>
              <div className="grid grid-cols-4 gap-2">
                {SAME_WEATHER.map((src, i) => (
                  <img key={src} src={src} alt={`The same 2024 tornado records, design ${i + 1} of 4`} className="aspect-[4/5] w-full rounded-lg border border-slate-800 bg-slate-900 object-cover" loading="lazy" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />
                ))}
              </div>
              <p className="text-[11px] text-slate-500">Four designs made in Studio from the same records: tornadoes by month in 2024 (NOAA/NWS SPC, final).</p>
              <div className="flex flex-wrap gap-2">
                <Btn variant="primary" onClick={next}>
                  Try it yourself
                </Btn>
                <Btn variant="quiet" onClick={() => onClose('skip')}>
                  Skip and start creating
                </Btn>
              </div>
            </>
          )}
          {id === 'style' && (
            <>
              <h2 tabIndex={-1} className="text-lg font-bold text-white outline-none">
                Change the whole look
              </h2>
              <p className="text-sm text-slate-300">You&apos;re not limited to the original design. Choose a different style and see how differently the same information can be presented.</p>
              <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Design style">
                {api.themes.map(([tid, label]) => (
                  <button key={tid} type="button" role="radio" aria-checked={api.theme === tid} onClick={() => api.setTheme(tid)} className={btnClass(api.theme === tid ? 'accent' : 'secondary', 'sm', 'justify-start')}>
                    {label}
                  </button>
                ))}
              </div>
              {doneMark}
            </>
          )}
          {id === 'move' && (
            <>
              <h2 tabIndex={-1} className="text-lg font-bold text-white outline-none">
                Move and resize something
              </h2>
              <p className="text-sm text-slate-300">See the headline? Select it and move it somewhere new. Try resizing it too, with the handles on its corners. This is your canvas.</p>
              {head && (
                <div className="space-y-1.5 rounded-lg bg-slate-900 p-2">
                  <p className="text-[11px] text-slate-400">Or use these buttons (no dragging needed):</p>
                  <div className="flex flex-wrap gap-1">
                    <Btn size="sm" onClick={() => api.select(head.id)}>
                      Select the headline
                    </Btn>
                    {[
                      [ArrowUp, 0, -40, 'Move up'],
                      [ArrowDown, 0, 40, 'Move down'],
                      [ArrowLeft, -40, 0, 'Move left'],
                      [ArrowRight, 40, 0, 'Move right'],
                    ].map(([Icon, dx, dy, l]) => (
                      <Btn key={l} size="sm" variant="quiet" onClick={() => api.moveBy(head.id, dx, dy)} aria-label={`${l} the headline`} title={l}>
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </Btn>
                    ))}
                    <Btn size="sm" variant="quiet" onClick={() => api.scaleBy(head.id, 1.15)} aria-label="Make the headline bigger" title="Bigger">
                      <Maximize2 className="h-4 w-4" aria-hidden="true" />
                    </Btn>
                    <Btn size="sm" variant="quiet" onClick={() => api.scaleBy(head.id, 0.87)} aria-label="Make the headline smaller" title="Smaller">
                      <Minimize2 className="h-4 w-4" aria-hidden="true" />
                    </Btn>
                  </div>
                  <p className="text-[11px] text-slate-500">With a keyboard: select it, then the arrow keys move it (Shift for bigger steps).</p>
                </div>
              )}
              {doneMark}
            </>
          )}
          {id === 'add' && (
            <>
              <h2 tabIndex={-1} className="text-lg font-bold text-white outline-none">
                Add something new
              </h2>
              <p className="text-sm text-slate-300">Your design doesn&apos;t have to end with the template. Add something new and tell the story your way.</p>
              <div className="flex flex-wrap gap-1.5">
                {[
                  ['headline', 'Text'],
                  ['arrow', 'Arrow'],
                  ['panel', 'Shape'],
                  ['badge', 'Number badge'],
                  ['map', 'Map'],
                ].map(([pid, l]) => (
                  <Btn key={pid} size="sm" onClick={() => api.add(pid)}>
                    + {l}
                  </Btn>
                ))}
              </div>
              <Btn size="sm" variant="quiet" onClick={api.openElements}>
                Browse every element (charts, data cards, maps, broadcast pieces)
              </Btn>
              {doneMark}
            </>
          )}
          {id === 'brand' && (
            <>
              <h2 tabIndex={-1} className="text-lg font-bold text-white outline-none">
                Make it recognizably yours
              </h2>
              <p className="text-sm text-slate-300">Give every post a recognizable identity. Save your favorite colors, fonts and logo in a brand kit, then use them across your creations.</p>
              <p className="text-[11px] text-slate-500">Try an example identity (nothing is saved as a brand kit):</p>
              <div className="flex flex-wrap gap-1.5">
                {DEMO_BRANDS.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => {
                      api.brand(b.style);
                      setDone((d) => ({ ...d, brand: b.id }));
                    }}
                    className={btnClass(done.brand === b.id ? 'accent' : 'secondary', 'sm')}
                    aria-pressed={done.brand === b.id}
                  >
                    <span className="flex gap-0.5" aria-hidden="true">
                      {b.swatch.map((c) => (
                        <span key={c} className="h-3 w-3 rounded-full" style={{ background: c }} />
                      ))}
                    </span>
                    {b.label}
                  </button>
                ))}
              </div>
              {done.brand && (
                <Btn variant="primary" onClick={next}>
                  Next
                </Btn>
              )}
            </>
          )}
          {id === 'done' && (
            <>
              <h2 tabIndex={-1} className="text-2xl font-bold text-white outline-none">
                Look what you made.
              </h2>
              <p className="text-sm text-slate-300">One starting design. Your own creative choices. Something completely yours.</p>
              <p className="text-[11px] text-slate-500">{api.sampleNote}</p>
              <div className="flex flex-wrap gap-2">
                <Btn variant="primary" onClick={() => onClose('done')}>
                  Keep creating
                </Btn>
                <Btn
                  onClick={async () => {
                    await api.saveDesign();
                    onClose('done');
                  }}
                >
                  Save as my design
                </Btn>
                <Btn
                  variant="quiet"
                  onClick={() => {
                    onClose('done');
                    api.home();
                  }}
                >
                  Create something new
                </Btn>
              </div>
            </>
          )}
          {!['possible', 'done', 'brand'].includes(id) && !done[id] && (
            <div className="flex justify-end">
              <Btn variant="quiet" size="sm" onClick={next}>
                Skip this step
              </Btn>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
