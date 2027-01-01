import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Image as ImageIcon } from 'lucide-react';
import { TEMPLATES } from '../../../studio/registry';
import { FINAL_YEAR } from '../../../studio/stats/defaults';
import { GALLERY, TECHNIQUES } from '../../../studio/gallery';
import { listProjects } from '../../../studio/projects';
import { listDesigns } from '../../../studio/designStore';
import { listKits } from '../../../brand/kits';
import { remembered, remember } from '../../../studio/remember';
import { Btn, btnClass, EmptyState } from '../ui';

// Studio's home screen (docs/studio-creative-experience-plan.md, M2): what can be made,
// grouped by what you want to do, your recent work, and real examples to start from.
// Every choice is a "recipe" handed to the editor (onStart); nothing here writes a project.
//
// overlay: opened from the editor's Home button (the editor stays underneath, unchanged).

export const HOME_SKIP = 'ws.studio.home.skip';
const kindOf = (id) => {
  const g = TEMPLATES.find((x) => x.id === id)?.group;
  return g === 'posts' ? 'Graphic' : g === 'forecast' ? 'Your forecast' : 'Video';
};
const labelOf = (id) => TEMPLATES.find((x) => x.id === id)?.label || id;

const PATHS = [
  {
    id: 'breaking',
    title: 'Breaking weather',
    blurb: 'Accurate, publishable content from what the NWS has in effect right now.',
    tone: 'from-red-500/25 to-orange-500/10 border-red-400/40',
    items: [
      { template: 'bRadar', label: 'Warning on radar', featured: true, blurb: 'A warning over its latest radar scan. The fastest way to a post.' },
      { template: 'bAlerts', label: 'Tornado, severe and other warnings', blurb: 'NWS warnings and advisories in NWS colors.' },
      { template: 'liveOne', label: 'One warning up close' },
      { template: 'radarLoop', label: 'Warning on a radar loop' },
      { template: 'live', label: 'Every warning right now' },
      { template: 'reports', label: 'Storm reports' },
      { template: 'bSat', label: 'Satellite image' },
    ],
  },
  {
    id: 'animation',
    title: 'Animation Corner',
    blurb: 'Weather records animated on the map: lightning from satellite, tornadoes by rating, a year of hail and wind. Pick one, choose a place and time, export the video.',
    tone: 'from-fuchsia-500/20 to-indigo-500/10 border-fuchsia-400/30',
    items: [
      { template: 'animLightning', featured: true, blurb: 'Every flash a GOES satellite detected, building into a density map.' },
      { template: 'animLightningMonth', blurb: 'All of May 2025, a day at a time.' },
      { template: 'animTornadoReveal', format: '4x5', blurb: 'Every Kansas tornado since 1950, rating by rating.' },
      { template: 'animHailSwaths' },
      { template: 'animHailReports' },
      { template: 'animHailBySize' },
      { template: 'animSigHail' },
      { template: 'animWindReports' },
      { template: 'animSigWind' },
      { template: 'animTornadoYear' },
      // Warning evolution reuses Outbreak Replay and the time-frame warning map (same engine, same rules).
      { template: 'outbreakReplay', label: 'Warning evolution: an outbreak replayed', blurb: 'Radar, tornado warnings and reports through an event, as they were issued.' },
      { template: 'warnFrame', label: 'Warnings through a time frame', blurb: 'Every tornado warning of a day or a span, counted by hour and by state.' },
    ],
  },
  {
    id: 'official',
    title: 'Official forecasts',
    blurb: 'Graphics of SPC, WPC and NWS products exactly as issued, with their source and time.',
    tone: 'from-sky-500/20 to-sky-500/5 border-sky-400/30',
    items: [{ template: 'pSevere' }, { template: 'bThreat' }, { template: 'pRain' }, { template: 'pFlood' }, { template: 'pSnow' }, { template: 'pTemps' }, { template: 'outlook' }],
  },
  {
    id: 'own',
    title: 'Your own forecast',
    blurb: "You draw it. Studio labels it as an independent forecast, with issue and valid times, so it's never mistaken for an official one.",
    tone: 'from-amber-500/20 to-amber-500/5 border-amber-400/30',
    items: [{ template: 'fBlank' }, { template: 'fSevere' }, { template: 'fSnow' }, { template: 'fRain' }, { template: 'fTemps' }, { template: 'fTiming' }, { template: 'fSurface' }],
  },
  {
    id: 'history',
    title: 'Weather history',
    blurb: 'Decades of NOAA storm records turned into stories people share.',
    tone: 'from-violet-500/20 to-violet-500/5 border-violet-400/30',
    items: [{ template: 'onthisday' }, { template: 'bTracks' }, { template: 'tracksReel' }, { template: 'sEvent', label: 'Historical outbreak recap' }, { template: 'busiest' }, { template: 'sweep' }],
  },
  {
    id: 'video',
    title: 'Video and social',
    blurb: 'Reels, TikToks and Shorts in the vertical shape, or landscape for YouTube. Scenes, captions, music and your own footage.',
    tone: 'from-pink-500/20 to-pink-500/5 border-pink-400/30',
    items: [
      { template: 'top3', format: '9x16', label: 'Top 3 tornado-warned states (vertical)' },
      { template: 'onthisday', format: '9x16', label: 'This day in history (vertical)' },
      { template: 'radarLoop', format: '9x16', label: 'Warning on radar (vertical)' },
      { template: 'tracksReel', format: '16x9', label: 'Tornado tracks (landscape)' },
      { template: 'sweep', format: '16x9', label: 'Season month by month (landscape)' },
      { thumb: true, label: 'YouTube thumbnail', kind: 'Graphic' },
    ],
  },
];

// Questions the records can answer (only ones the statistics engine supports).
const QUESTIONS = [
  { q: 'Which months have the most tornadoes?', template: 'sMonths' },
  { q: 'Which states recorded the largest hail?', template: 'sHail' },
  { q: 'What was the strongest tornado in each state?', template: 'sStrongest' },
  { q: 'Which states were the most active?', template: 'sStates' },
  { q: 'How strong were the year’s tornadoes?', template: 'sIntensity' },
  { q: 'How did a year compare with the one before?', template: 'sYoy' },
  { q: 'What is one state’s tornado history?', template: 'sState' },
  { q: 'Where do tornadoes, hail or wind happen in a given month?', template: 'month' },
];

const GALLERY_FILTERS = [
  ['all', 'Everything'],
  ['designs', 'Finished designs'],
  ['stats', 'Statistics and history'],
  ['live', 'Breaking and official'],
  ['own', 'Your own forecasts'],
  ['video', 'Videos'],
];
const galleryGroup = (g) => (g.kind === 'piece' ? 'designs' : g.kind === 'video' ? 'video' : g.kind === 'stats' ? 'stats' : TEMPLATES.find((x) => x.id === g.recipe.template)?.group === 'forecast' ? 'own' : 'live');

function Preview({ src, alt, className = '' }) {
  const [bad, setBad] = useState(false);
  if (bad)
    return (
      <div className={`flex items-center justify-center bg-slate-900 text-slate-600 ${className}`}>
        <ImageIcon className="h-6 w-6" aria-hidden="true" />
      </div>
    );
  return <img src={src} alt={alt} loading="lazy" decoding="async" onError={() => setBad(true)} className={`bg-slate-950 object-contain ${className}`} />;
}

function GalleryCard({ g, onStart }) {
  const [how, setHow] = useState(false);
  const [watching, setWatching] = useState(false); // a video example playing in the card
  return (
    <article className="flex flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-900/60" data-gallery={g.id}>
      {watching ? (
        <div className="relative aspect-[4/5] overflow-hidden bg-black">
          {/* Muted to start (browsers allow that to play by itself); the controls turn the sound on. */}
          <video src={g.video} poster={g.preview} className="h-full w-full object-contain" controls autoPlay muted playsInline preload="metadata" aria-label={`${g.title}, a video made in Studio`} data-gallery-video />
        </div>
      ) : (
        <button type="button" onClick={() => onStart({ ...g.recipe })} className="group relative block aspect-[4/5] overflow-hidden" aria-label={`Open "${g.title}" as an editable design`}>
          <Preview src={g.preview} alt={`${g.title}, made in Studio`} className="h-full w-full transition-transform duration-300 group-hover:scale-[1.02] motion-reduce:transition-none" />
          <span className="absolute left-2 top-2 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">Made in Studio</span>
          {g.video && <span className="absolute right-2 top-2 rounded bg-orange-500/90 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">Video</span>}
        </button>
      )}
      <div className="flex flex-1 flex-col gap-2 p-3">
        <div>
          <h3 className="text-sm font-semibold text-white">{g.title}</h3>
          <p className="text-xs leading-snug text-slate-400">{g.blurb}</p>
          {g.note && <p className="mt-1 text-[11px] leading-snug text-amber-200/80">{g.note}</p>}
          {g.source && <p className="mt-1 text-[11px] leading-snug text-slate-500">Data: {g.source}</p>}
        </div>
        {how && (
          <ul className="space-y-1 rounded-lg bg-slate-950/70 p-2 text-[11px] leading-snug text-slate-300">
            {g.techniques.map((t) => (
              <li key={t}>{TECHNIQUES[t]}</li>
            ))}
            <li className="text-slate-500">
              {g.kind === 'piece' ? `Made in Studio from ${labelOf(g.recipe.template)}, saved whole. Opens as this exact piece, new and untitled; this example is never changed.` : `Starts from: ${labelOf(g.recipe.template)}. Opens as a new, untitled piece; this example is never changed.`}
            </li>
            {g.video && <li className="text-slate-500">Saved with Studio&apos;s Save video, then made smaller for this page (Studio saves full size).</li>}
          </ul>
        )}
        <div className="mt-auto flex flex-wrap gap-1.5">
          <Btn variant="primary" size="sm" onClick={() => onStart({ ...g.recipe })}>
            Open editable design
          </Btn>
          {g.video && (
            <Btn variant="secondary" size="sm" onClick={() => setWatching((v) => !v)} aria-pressed={watching}>
              {watching ? 'Stop' : 'Watch'}
            </Btn>
          )}
          <Btn variant="quiet" size="sm" onClick={() => setHow((v) => !v)} aria-expanded={how}>
            How it was made
          </Btn>
        </div>
      </div>
    </article>
  );
}

export function Gallery({ onStart, limit = 0 }) {
  const [filter, setFilter] = useState('all');
  const list = GALLERY.filter((g) => filter === 'all' || galleryGroup(g) === filter);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Show examples">
        {GALLERY_FILTERS.map(([id, l]) => (
          <button key={id} type="button" role="radio" aria-checked={filter === id} onClick={() => setFilter(id)} className={btnClass(filter === id ? 'accent' : 'quiet', 'sm')}>
            {l}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {(limit ? list.slice(0, limit) : list).map((g) => (
          <GalleryCard key={g.id} g={g} onStart={onStart} />
        ))}
      </div>
    </div>
  );
}

// A path box: its title and what it's for, opened to show its choices (open or closed is remembered).
const OPEN_KEY = 'ws.studio.home.open';
function PathBox({ id, title, blurb, tone, className = '', children }) {
  const [open, setOpenState] = useState(() => !!remembered(OPEN_KEY, {})[id]);
  const setOpen = (v) => {
    setOpenState(v);
    remember(OPEN_KEY, { ...remembered(OPEN_KEY, {}), [id]: v });
  };
  return (
    <section className={`flex flex-col rounded-2xl border bg-gradient-to-br ${tone} ${className}`} aria-labelledby={`path-${id}`} data-path={id}>
      <h2 id={`path-${id}`}>
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls={`path-${id}-list`} className="flex w-full items-start gap-3 rounded-2xl p-4 text-left hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-300">
          <span className="min-w-0 flex-1">
            <span className="block text-base font-bold text-white">{title}</span>
            <span className="mt-1 block text-xs font-normal leading-snug text-slate-300">{blurb}</span>
          </span>
          <span className="shrink-0 pt-0.5 text-xs font-semibold text-slate-300">{open ? 'Hide' : 'Show'}</span>
        </button>
      </h2>
      {open && (
        <div id={`path-${id}-list`} className="px-4 pb-4">
          {children}
        </div>
      )}
    </section>
  );
}

function PathCard({ p, onStart }) {
  return (
    <PathBox id={p.id} title={p.title} blurb={p.blurb} tone={p.tone}>
      <ul className="space-y-1">
        {p.items.map((it) => {
          const label = it.label || labelOf(it.template);
          const recipe = it.thumb ? { thumb: true } : { template: it.template, ...(it.format ? { format: it.format } : {}) };
          return (
            <li key={label}>
              <button
                type="button"
                onClick={() => onStart(recipe)}
                className={`group flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-300 ${it.featured ? 'bg-white/10 font-semibold text-white' : 'text-slate-100'}`}
              >
                <span className="min-w-0 flex-1">
                  <span className="block">{label}</span>
                  {it.blurb && <span className="block text-[11px] font-normal leading-snug text-slate-300">{it.blurb}</span>}
                </span>
                <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wide text-slate-400">{it.kind || kindOf(it.template)}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </PathBox>
  );
}

// hero: another page's own top, in place of Studio's (The onion command center, pages/Onion.jsx):
// ({ overlay, onClose }) => node. That page always opens on its home screen.
export default function StudioHome({ onStart, onClose = null, overlay = false, hero = null }) {
  const [projects, setProjects] = useState(null);
  const [designs, setDesigns] = useState(0);
  const [kits, setKits] = useState([]);
  const [skip, setSkip] = useState(() => remembered(HOME_SKIP, false));
  const root = useRef(null);
  useEffect(() => {
    let alive = true;
    listProjects()
      .then((l) => alive && setProjects(l))
      .catch(() => alive && setProjects([]));
    listDesigns()
      .then((l) => alive && setDesigns(l.length))
      .catch(() => {});
    listKits()
      .then((l) => alive && setKits(l || []))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => {
    if (!overlay) return undefined;
    root.current?.focus();
    const esc = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [overlay, onClose]);
  const recent = useMemo(() => (projects || []).slice(0, 4), [projects]);
  const lastTemplate = remembered('ws.studio.template', null);

  return (
    <div
      ref={root}
      tabIndex={-1}
      className={`${overlay ? 'fixed inset-0 z-50 overflow-y-auto' : 'min-h-[calc(100dvh-4rem)]'} bg-slate-950 text-slate-200 outline-none`}
      role={overlay ? 'dialog' : 'main'}
      aria-modal={overlay ? 'true' : undefined}
      aria-label="Studio home"
      data-studio-home
    >
      <div className="mx-auto max-w-7xl space-y-10 px-4 pb-24 pt-6 sm:px-6 lg:px-8">
        {/* Hero */}
        {hero ? hero({ overlay, onClose }) : <header className="relative overflow-hidden rounded-3xl border border-slate-800 bg-[radial-gradient(ellipse_at_top_left,rgba(249,115,22,0.18),transparent_55%),radial-gradient(ellipse_at_bottom_right,rgba(56,189,248,0.14),transparent_55%)] px-5 py-8 sm:px-10 sm:py-12">
          {overlay && (
            <button type="button" onClick={onClose} className="absolute right-3 top-3 rounded-lg px-3 py-2 text-sm font-semibold text-slate-200 hover:bg-slate-800 hover:text-white">
              Back to the editor
            </button>
          )}
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-orange-300">Weather Spectrum Studio</p>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-white sm:text-5xl">What will you create today?</h1>
          <p className="mt-3 max-w-2xl text-base text-slate-300 sm:text-lg">Real weather data. Powerful creative tools. Your imagination.</p>
          <div className="mt-6 flex flex-wrap gap-2">
            <Btn variant="primary" size="lg" onClick={() => onStart({ template: 'bRadar' })}>
              Warning on radar
            </Btn>
            <Btn variant="secondary" size="lg" onClick={() => onStart({ template: 'sMonths', theme: 'broadcast', format: '4x5', year: 2024, intro: true })}>
              New here? Try the hands-on intro
            </Btn>
            <Btn variant="secondary" size="lg" onClick={() => onStart({ template: 'sBlank', format: '4x5', theme: 'broadcast' })}>
              Blank canvas
            </Btn>
          </div>
          <p className="mt-3 text-xs text-slate-400">Every template is a starting point: change the colors, fonts and layout, move and resize every part, add your own maps, images and text.</p>
        </header>}

        {/* Returning: recent work */}
        {recent.length > 0 && (
          <section aria-labelledby="home-recent" className="space-y-3">
            <div className="flex items-end justify-between gap-2">
              <h2 id="home-recent" className="text-lg font-bold text-white">
                Continue editing
              </h2>
              {overlay && (
                <Btn variant="quiet" size="sm" onClick={onClose}>
                  Back to what I was editing
                </Btn>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {recent.map((p) => (
                <div key={p.id} className="flex flex-col gap-1.5" data-recent={p.id}>
                <button type="button" onClick={() => onStart({ project: p })} className="group overflow-hidden rounded-xl border border-slate-800 bg-slate-900/60 text-left hover:border-slate-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-300">
                  <div className="aspect-video overflow-hidden bg-slate-900">{p.preview ? <img src={p.preview} alt="" className="h-full w-full object-contain" /> : <div className="flex h-full items-center justify-center text-xs text-slate-600">No preview</div>}</div>
                  <div className="p-2.5">
                    <p className="truncate text-sm font-semibold text-white">{p.name}</p>
                    <p className="truncate text-[11px] text-slate-500">
                      {p.label} · {new Date(p.updated).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                    </p>
                  </div>
                </button>
                <Btn variant="quiet" size="sm" onClick={() => onStart({ project: p, edition: true })} title={p.forecast ? 'A copy for the next forecast period: the drawing and design are kept, the times start empty' : "The same design and words with today's data, as a new project"}>
                  {p.forecast ? 'Next forecast' : 'New edition'}
                </Btn>
                </div>
              ))}
            </div>
            <p className="text-[11px] text-slate-500">Made something you post again and again? <span className="text-slate-300">New edition</span> keeps the design and your words and moves its data on to today.</p>
          </section>
        )}

        {/* What do you want to make? */}
        <section aria-labelledby="home-paths" className="space-y-3">
          <h2 id="home-paths" className="text-lg font-bold text-white">
            Start from what you want to make
          </h2>
          <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
            {PATHS.slice(0, 3).map((p) => (
              <PathCard key={p.id} p={p} onStart={onStart} />
            ))}
            {/* Statistics: questions the records can answer. */}
            <PathBox id="stats" title="Ask the records" blurb={`Charts, maps and data cards from the NOAA/NWS Storm Prediction Center's severe weather database. Final records run through ${FINAL_YEAR}; every piece names its source, period and method.`} tone="border-emerald-400/30 from-emerald-500/20 to-emerald-500/5">
              <ul className="space-y-1">
                {QUESTIONS.map((x) => (
                  <li key={x.q}>
                    <button type="button" onClick={() => onStart({ template: x.template })} className="group flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm text-slate-100 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-300">
                      <span className="min-w-0 flex-1">{x.q}</span>
                    </button>
                  </li>
                ))}
              </ul>
              <Btn variant="secondary" size="sm" className="mt-3 self-start" onClick={() => onStart({ template: 'sBlank', format: '4x5', theme: 'broadcast' })}>
                Build your own from the records
              </Btn>
            </PathBox>
            {PATHS.slice(3).map((p) => (
              <PathCard key={p.id} p={p} onStart={onStart} />
            ))}
          </div>
        </section>

        {/* Inspiration */}
        <section aria-labelledby="home-gallery" className="space-y-3">
          <div>
            <h2 id="home-gallery" className="text-lg font-bold text-white">
              Inspiration
            </h2>
            <p className="text-sm text-slate-400">Real designs made in Studio. Open one and it becomes a new piece of yours: change the weather, the words, the look, anything.</p>
          </div>
          <Gallery onStart={onStart} />
        </section>

        {/* Yours: brands and designs */}
        <section aria-labelledby="home-yours" className="grid gap-4 md:grid-cols-3">
          <h2 id="home-yours" className="sr-only">
            Your brand and designs
          </h2>
          <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4">
            <div className="mb-2 flex items-center gap-2">
              <h3 className="font-bold text-white">Brand kits</h3>
            </div>
            {kits.length ? (
              <ul className="mb-3 flex flex-wrap gap-1.5">
                {kits.map((k) => (
                  <li key={k.id} className="flex items-center gap-1.5 rounded-full border border-slate-700 px-2 py-1 text-xs text-slate-200">
                    <span className="h-3 w-3 rounded-full" style={{ background: k.colors?.accent || '#38bdf8' }} aria-hidden="true" />
                    {k.kitName || 'Untitled kit'}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mb-3 text-xs leading-snug text-slate-400">Save your logo, colors and fonts once and use them on everything you make.</p>
            )}
            <Btn variant="secondary" size="sm" onClick={() => onStart({ studio: 'graphics', open: 'brand' })}>
              {kits.length ? 'Manage brand kits' : 'Create a brand kit'}
            </Btn>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4">
            <div className="mb-2 flex items-center gap-2">
              <h3 className="font-bold text-white">My designs</h3>
            </div>
            <p className="mb-3 text-xs leading-snug text-slate-400">{designs ? `${designs} saved ${designs === 1 ? 'design or component' : 'designs and components'}, in the editor's Elements > Yours.` : 'Your designs will appear here when you save a layout you love (Save layout as my design in the editor).'}</p>
            <Btn variant="secondary" size="sm" onClick={() => onStart({ studio: 'graphics', open: 'designs' })}>
              Open my designs
            </Btn>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4">
            <div className="mb-2 flex items-center gap-2">
              <h3 className="font-bold text-white">Projects</h3>
            </div>
            {projects && !projects.length ? (
              <EmptyState title="No saved projects yet">Projects are work you can come back to and edit. Save one from the editor and it keeps saving as you work.</EmptyState>
            ) : (
              <p className="mb-3 text-xs leading-snug text-slate-400">{projects ? `${projects.length} saved in this browser, with backups you can download and restore.` : 'Loading...'}</p>
            )}
            {projects?.length > 0 && (
              <Btn variant="secondary" size="sm" onClick={() => onStart({ open: 'projects', studio: 'graphics' })}>
                All projects
              </Btn>
            )}
          </div>
        </section>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-4 text-sm">
          {!hero && <label className="flex items-center gap-2 text-slate-300">
            <input
              type="checkbox"
              checked={skip}
              onChange={(e) => {
                setSkip(e.target.checked);
                remember(HOME_SKIP, e.target.checked);
              }}
            />
            Open Studio straight into the editor next time
          </label>}
          {!overlay && lastTemplate && TEMPLATES.some((x) => x.id === lastTemplate) && (
            <Btn variant="quiet" onClick={() => onStart({ template: lastTemplate, resume: true })}>
              Go to the editor ({labelOf(lastTemplate)})
            </Btn>
          )}
          {overlay && (
            <Btn variant="quiet" onClick={onClose}>
              Back to the editor
            </Btn>
          )}
        </footer>
      </div>
    </div>
  );
}
