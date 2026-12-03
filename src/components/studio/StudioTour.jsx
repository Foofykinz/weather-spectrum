import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Sparkles, Move, PenTool, History, Clapperboard, Palette, Save, PartyPopper, X } from 'lucide-react';

// A short guided tour of Studio for new visitors: one card at a time, each
// pointing at the part of Studio it's about (that part lit up, the rest
// dimmed). Skippable at any moment (Skip, Esc, or a click outside the card);
// shown once on a first visit, and again from "Tour" in the top bar.
// Where the part isn't on screen (a phone's closed drawer), the card sits in
// the middle on its own.

export const TOUR_KEY = 'ws.studio.tour.v1';

const STEPS = [
  {
    icon: Sparkles,
    kicker: 'Welcome to Studio',
    title: 'Weather graphics and videos, made from official data',
    body: 'Studio turns live NOAA data into posts and videos you can brand and design yourself. This quick tour shows you around in seven short cards.',
  },
  {
    icon: Sparkles,
    target: '[data-tour="tab-graphics"]',
    kicker: 'Getting started',
    title: 'Create your first branded weather graphic',
    body: 'Open Graphics and pick a template from the Library. It fills with today’s official data. Add your brand kit, then save it as an image.',
  },
  {
    icon: Move,
    target: '[aria-label="Preview"] canvas',
    kicker: 'Customize anything',
    title: 'Move, resize, restyle and add elements',
    body: 'Click anything on the preview to select it, drag it to move it, and pull the handles to resize or turn it. The panel on the right restyles it. Elements adds text, arrows, shapes, pictures, maps, weather values and tables. Customize layout turns a whole template into parts you can move.',
  },
  {
    icon: PenTool,
    target: '[data-tour="tab-forecast"]',
    kicker: 'Create your own forecast',
    title: 'Draw risk areas, set categories, get a legend',
    body: 'In Custom forecasts, draw your areas right on the map and choose the categories and colors; the legend builds itself. Studio labels it as an independent forecast, with issue and valid times, so it’s never mistaken for an official one.',
  },
  {
    icon: History,
    target: '[data-tour="library"]',
    kicker: 'Historical content',
    title: 'Turn weather history into posts people share',
    body: 'The History and engagement templates turn decades of NOAA storm records into ready-to-post pieces: this day in history, the busiest days, top states, season sweeps and tornado tracks. In Graphics, Statistics builds charts, maps by state or county and data cards from the same records, each with its source and method.',
  },
  {
    icon: Clapperboard,
    target: '[data-tour="tab-video"]',
    kicker: 'Video production',
    title: 'Animate graphics, add footage, narration and captions',
    body: 'Videos come with a script, captions and scenes you can reorder. Add your own clips, music or voice. Give any element an entrance, an exit or keyframes, and add scenes of your own.',
  },
  {
    icon: Palette,
    target: '[data-section="brand"]',
    kicker: 'Branding and templates',
    title: 'One consistent style, reused everywhere',
    body: 'A brand kit keeps your logo, colors and fonts, and “Apply my brand” puts them on anything you select. Save any layout as your own design, or a piece as a component, and reuse it in your next post.',
  },
  {
    icon: Save,
    target: '[data-tour="projects"]',
    kicker: 'Saving and exporting',
    title: 'Projects, backups and finished files',
    body: 'Save a project and Studio keeps saving it as you work. Projects lists everything, with backups you can download and restore. Save images as PNG, JPEG or transparent PNG, in every shape at once, and videos as MP4.',
  },
  {
    icon: PartyPopper,
    kicker: 'You’re ready',
    title: 'Go make something great',
    body: 'Start with a template, or with Custom forecasts. You can take this tour again any time from Tour in the top bar.',
    last: true,
  },
];

const CARD_W = 380;
const GAP = 16;
const MARGIN = 12;

// Where the lit part is, if it's on screen. -> { x, y, w, h } or null
function rectOf(sel) {
  if (!sel) return null;
  const el = document.querySelector(sel);
  if (!el) return null;
  let r = el.getBoundingClientRect();
  if (r.width < 4 || r.height < 4) return null;
  if (r.bottom < 0 || r.top > window.innerHeight || r.right < 0 || r.left > window.innerWidth) {
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    r = el.getBoundingClientRect();
  }
  // Only the part that's on screen (a long panel is lit as far as it shows).
  const x = Math.max(r.left, 4);
  const y = Math.max(r.top, 4);
  const w = Math.min(r.right, window.innerWidth - 4) - x;
  const h = Math.min(r.bottom, window.innerHeight - 4) - y;
  return w > 4 && h > 4 ? { x, y, w, h } : null;
}

// The card beside the lit part (right, left, below, above: the first that fits), else in the middle.
function placeCard(t, cw, ch) {
  const W = window.innerWidth;
  const H = window.innerHeight;
  const center = { left: (W - cw) / 2, top: Math.max(MARGIN, (H - ch) / 2) };
  if (!t || W < 640) return { ...center, centered: true };
  const clampY = (y) => Math.max(MARGIN, Math.min(H - ch - MARGIN, y));
  const clampX = (x) => Math.max(MARGIN, Math.min(W - cw - MARGIN, x));
  const pad = 8;
  if (t.x + t.w + pad + GAP + cw <= W - MARGIN) return { left: t.x + t.w + pad + GAP, top: clampY(t.y), side: 'right' };
  if (t.x - pad - GAP - cw >= MARGIN) return { left: t.x - pad - GAP - cw, top: clampY(t.y), side: 'left' };
  if (t.y + t.h + pad + GAP + ch <= H - MARGIN) return { left: clampX(t.x + t.w / 2 - cw / 2), top: t.y + t.h + pad + GAP, side: 'below' };
  if (t.y - pad - GAP - ch >= MARGIN) return { left: clampX(t.x + t.w / 2 - cw / 2), top: t.y - pad - GAP - ch, side: 'above' };
  return { ...center, centered: true };
}

export default function StudioTour({ onClose }) {
  const [i, setI] = useState(0);
  const [lit, setLit] = useState(null);
  const [pos, setPos] = useState(null);
  const card = useRef(null);
  const next = useRef(null);
  const step = STEPS[i];

  const measure = useCallback(() => {
    const t = rectOf(step.target);
    setLit(t);
    const c = card.current;
    const cw = Math.min(CARD_W, window.innerWidth - MARGIN * 2);
    setPos(placeCard(t, cw, c ? c.offsetHeight : 320));
  }, [step]);
  useLayoutEffect(measure, [measure]);
  useEffect(() => {
    // Once more after the card has its height, and whenever the window changes.
    const id = requestAnimationFrame(measure);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [measure]);
  // The main button takes the focus once the card is placed (a hidden card can't take it).
  const placed = !!pos;
  useEffect(() => {
    if (placed) next.current?.focus({ preventScroll: true });
  }, [i, placed]);

  const go = (d) => setI((n) => Math.max(0, Math.min(STEPS.length - 1, n + d)));
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose('skipped');
      } else if (e.key === 'ArrowRight') {
        e.stopPropagation();
        if (step.last) onClose('done');
        else go(1);
      } else if (e.key === 'ArrowLeft') {
        e.stopPropagation();
        go(-1);
      }
    };
    window.addEventListener('keydown', onKey, true); // before Studio's own shortcuts
    return () => window.removeEventListener('keydown', onKey, true);
  }, [step, onClose]);

  const Icon = step.icon;
  const pad = 8;
  const stepsShown = STEPS.length - 2; // the welcome and the last card aren't numbered
  return (
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label="Studio tour" aria-describedby="ws-tour-body">
      {/* The dim, with a lit window over the part this card is about (clicking the dim skips the tour). */}
      <div className="absolute inset-0" onClick={() => onClose('skipped')} aria-hidden="true">
        {lit && !pos?.centered ? (
          <div
            className="ws-tour-spot absolute rounded-xl"
            style={{ left: lit.x - pad, top: lit.y - pad, width: lit.w + pad * 2, height: lit.h + pad * 2 }}
          />
        ) : (
          <div className="absolute inset-0 bg-slate-950/75 backdrop-blur-[2px] transition-opacity" />
        )}
      </div>
      <div
        ref={card}
        key={i}
        className="ws-tour-pop absolute overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-950 shadow-2xl shadow-black/60"
        style={{ width: Math.min(CARD_W, window.innerWidth - MARGIN * 2), left: pos?.left ?? -9999, top: pos?.top ?? 0, visibility: pos ? 'visible' : 'hidden' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ws-spectrum h-1.5" />
        <div className="relative p-5">
          <div className="pointer-events-none absolute -right-10 -top-12 h-40 w-40 rounded-full bg-sky-400/10 blur-2xl" aria-hidden="true" />
          <div className="flex items-start gap-3">
            <span className="ws-spectrum flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-950 shadow-lg shadow-sky-500/20">
              <Icon className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-sky-300">
                {step.kicker}
                {i > 0 && !step.last && <span className="ml-2 font-semibold normal-case tracking-normal text-slate-500">{i} of {stepsShown}</span>}
              </p>
              <h2 className="mt-1 text-lg font-bold leading-snug text-white">{step.title}</h2>
            </div>
            <button type="button" onClick={() => onClose('skipped')} className="-mr-1 -mt-1 rounded-md p-1 text-slate-500 hover:bg-slate-800 hover:text-slate-200" aria-label="Close the tour">
              <X className="h-4 w-4" />
            </button>
          </div>
          <p id="ws-tour-body" className="mt-3 text-sm leading-relaxed text-slate-300">
            {step.body}
          </p>
          <div className="mt-4 flex items-center gap-1.5" aria-hidden="true">
            {STEPS.map((_, k) => (
              <span key={k} className={`h-1.5 rounded-full transition-all duration-300 ${k === i ? 'ws-spectrum w-5' : k < i ? 'w-1.5 bg-slate-500' : 'w-1.5 bg-slate-700'}`} />
            ))}
          </div>
          <div className="mt-3 flex items-center gap-2 whitespace-nowrap">
            {!step.last && (
              <button type="button" onClick={() => onClose('skipped')} className="mr-auto rounded-md px-1 py-1 text-xs font-semibold text-slate-400 hover:text-slate-200">
                Skip tour
              </button>
            )}
            {step.last && <span className="mr-auto" />}
            {i > 0 && (
              <button type="button" onClick={() => go(-1)} className="rounded-lg border border-slate-700 px-3 py-1.5 text-sm font-semibold text-slate-200 hover:bg-slate-800">
                Back
              </button>
            )}
            <button
              ref={next}
              type="button"
              onClick={() => (step.last ? onClose('done') : go(1))}
              className="ws-spectrum rounded-lg px-4 py-1.5 text-sm font-bold text-slate-950 shadow-lg shadow-sky-500/20 hover:brightness-110"
            >
              {step.last ? 'Start creating' : i === 0 ? 'Show me around' : 'Next'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
