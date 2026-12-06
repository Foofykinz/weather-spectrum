import React, { useEffect, useState } from 'react';

// Studio's shared interface pieces (docs/studio-creative-experience-plan.md, section 5).
// One primary action per area; secondary actions outlined; quiet ones as text.

const BTN = {
  // The main action of an area (Export, Open, Try it yourself). The brand gradient.
  primary: 'border border-transparent bg-gradient-to-r from-orange-500 to-amber-400 text-slate-950 shadow-sm shadow-orange-500/20 hover:from-orange-400 hover:to-amber-300',
  // An action that matters but isn't the main one.
  secondary: 'border border-slate-600 bg-slate-900 text-slate-100 hover:border-slate-500 hover:bg-slate-800',
  // Selected or "on" state of a choice, and the editor's own accent actions.
  accent: 'border border-sky-400/60 bg-sky-400/10 text-sky-100 hover:bg-sky-400/20',
  quiet: 'border border-transparent text-slate-300 hover:bg-slate-800 hover:text-white',
  danger: 'border border-red-500/50 text-red-200 hover:bg-red-500/10',
};
const SIZE = {
  sm: 'min-h-8 px-2.5 py-1 text-xs',
  md: 'min-h-9 px-3.5 py-1.5 text-sm',
  lg: 'min-h-11 px-5 py-2.5 text-base',
};

export const btnClass = (variant = 'secondary', size = 'md', extra = '') =>
  `inline-flex items-center justify-center gap-1.5 rounded-lg font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300 disabled:cursor-not-allowed disabled:opacity-40 ${BTN[variant]} ${SIZE[size]} ${extra}`;

export function Btn({ variant = 'secondary', size = 'md', className = '', type = 'button', children, ...rest }) {
  return (
    <button type={type} className={btnClass(variant, size, className)} {...rest}>
      {children}
    </button>
  );
}

// The editing mode that's on, what dragging does in it, and the way out.
// Shown over the canvas whenever Studio is in a mode other than plain selection.
// floating: over the canvas (clicks pass through except on its buttons; the detail is kept to two lines).
// actions: [{ label, onClick }] (buttons before Done, such as Zoom in and Zoom out).
export function ModeBar({ title, detail, onDone, doneLabel = 'Done', tone = 'sky', floating = false, actions = null }) {
  const tones = { sky: 'border-sky-400/50 bg-sky-950/80 text-sky-100', amber: 'border-amber-400/50 bg-amber-950/70 text-amber-100', violet: 'border-violet-400/50 bg-violet-950/70 text-violet-100' };
  return (
    <div className={`flex w-full items-center gap-3 rounded-lg border px-3 py-2 ${tones[tone]} ${floating ? 'pointer-events-none shadow-lg shadow-black/40 backdrop-blur' : ''}`} role="status" aria-live="polite" data-mode-bar>
      <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
        <span className="absolute inline-flex h-full w-full rounded-full bg-current opacity-60 motion-safe:animate-ping" />
        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-current" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{title}</p>
        {detail && <p className={`text-xs leading-snug opacity-80 ${floating ? 'line-clamp-2' : ''}`} title={floating ? detail : undefined}>{detail}</p>}
      </div>
      {(actions || []).map((a) => (
        <button key={a.label} type="button" onClick={a.onClick} className="pointer-events-auto shrink-0 rounded-md bg-white/10 px-3 py-1.5 text-xs font-semibold hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">
          {a.label}
        </button>
      ))}
      {onDone && (
        <button type="button" onClick={onDone} className="pointer-events-auto shrink-0 rounded-md bg-white/10 px-3 py-1.5 text-xs font-semibold hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">
          {doneLabel}
        </button>
      )}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, children, action }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-700 px-4 py-6 text-center">
      {Icon && <Icon className="h-6 w-6 text-slate-500" aria-hidden="true" />}
      <p className="text-sm font-semibold text-slate-200">{title}</p>
      {children && <p className="max-w-xs text-xs leading-snug text-slate-400">{children}</p>}
      {action}
    </div>
  );
}

// Tips shown once, kept as seen in this browser (ws.studio.hints).
const HINTS_KEY = 'ws.studio.hints';
export const hintSeen = (id) => {
  try {
    return !!JSON.parse(localStorage.getItem(HINTS_KEY) || '{}')[id];
  } catch {
    return true; // storage unavailable: no tips rather than the same one every time
  }
};
export const markHint = (id) => {
  try {
    const all = JSON.parse(localStorage.getItem(HINTS_KEY) || '{}');
    all[id] = Date.now();
    localStorage.setItem(HINTS_KEY, JSON.stringify(all));
  } catch {
    // not remembered
  }
};
export const resetHints = () => {
  try {
    localStorage.removeItem(HINTS_KEY);
  } catch {
    // nothing to reset
  }
};

// A once-only tip with an optional "Show me" lesson link. Dismissed for good with ×.
export function Hint({ id, title, children, onLearn, learnLabel = 'Show me how' }) {
  const [gone, setGone] = useState(() => hintSeen(id));
  if (gone) return null;
  const close = () => {
    markHint(id);
    setGone(true);
  };
  return (
    <div className="relative rounded-lg border border-violet-400/40 bg-violet-500/10 px-3 py-2 pr-8 text-xs text-violet-100" role="note" data-hint={id}>
      <p className="font-semibold">{title}</p>
      {children && <p className="mt-0.5 leading-snug text-violet-100/80">{children}</p>}
      {onLearn && (
        <button
          type="button"
          className="mt-1 font-semibold text-violet-200 underline underline-offset-2 hover:text-white"
          onClick={() => {
            close();
            onLearn();
          }}
        >
          {learnLabel}
        </button>
      )}
      <button type="button" onClick={close} className="absolute right-1.5 top-1.5 rounded px-1.5 py-0.5 text-[11px] font-semibold text-violet-200 hover:bg-violet-400/20">
        Got it
      </button>
    </div>
  );
}

// Phones: a row of the panel's sections (Data, Scenes, Map, Brand kit...) at its top. Tapping one
// opens it if it's closed and scrolls to it. Read from the panel itself ([data-section]), so it always
// matches what this studio shows.
export function SectionJump({ scrollRef, className = '' }) {
  const [list, setList] = useState([]);
  useEffect(() => {
    const root = scrollRef.current;
    if (!root) return undefined;
    const read = () => {
      const next = [...root.querySelectorAll('[data-section]')].map((s) => ({ id: s.dataset.section, title: s.querySelector(':scope > button > span')?.textContent || s.dataset.section }));
      setList((old) => (old.map((x) => x.id + x.title).join() === next.map((x) => x.id + x.title).join() ? old : next));
    };
    read();
    const mo = new MutationObserver(read);
    mo.observe(root, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, [scrollRef]);
  if (list.length < 2) return null;
  const go = (id) => {
    const root = scrollRef.current;
    const sec = root?.querySelector(`[data-section="${id}"]`);
    if (!sec) return;
    const head = sec.querySelector(':scope > button');
    if (head?.getAttribute('aria-expanded') === 'false') head.click();
    requestAnimationFrame(() => {
      const bar = root.querySelector('[data-section-jump]');
      root.scrollTo({ top: root.scrollTop + sec.getBoundingClientRect().top - root.getBoundingClientRect().top - (bar?.offsetHeight || 0), behavior: 'smooth' });
    });
  };
  return (
    <nav className={`sticky top-0 z-10 flex gap-1.5 overflow-x-auto border-b [scrollbar-width:none] border-slate-800 bg-slate-950/95 px-3 py-2 backdrop-blur ${className}`} aria-label="Jump to a section" data-section-jump>
      {list.map((x) => (
        <button key={x.id} type="button" onClick={() => go(x.id)} className="shrink-0 whitespace-nowrap rounded-full border border-slate-700/80 px-3 py-1.5 text-xs font-semibold text-slate-300 active:bg-slate-800">
          {x.title}
        </button>
      ))}
    </nav>
  );
}
