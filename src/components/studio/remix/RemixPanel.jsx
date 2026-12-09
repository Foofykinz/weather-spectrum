import React, { useEffect, useRef, useState } from 'react';
import { btnClass } from '../ui';
import { LEVELS, INTENSITIES, LOCKS, remixBatch, hasLibrary, hasStarts } from '../../../studio/composition/remix/remix';
import { qualityProblems } from '../../../studio/composition/remix/quality';
import { wireframe, wireDistance, DISTINCT } from '../../../studio/composition/remix/wireframe';

// Remix: alternatives of the piece open now, drawn by Studio itself, from the
// same weather information. Nothing in the piece changes until "Use this"
// (one step: Undo puts the original back); "Save as a new project" leaves this
// project as it is. (studio/composition/remix; docs/studio-creative-engine-plan.md)
//
// base: { doc, why, empty, extents } (the piece as parts, or why it can't be remixed; empty: ids of bound
// words reading nothing now; extents: the lon/lat bounds of the weather on each map Studio knows)
// generate(base, opts) -> { candidates, dropped, why } (remix.js remixBatch by default);
// thumb(doc) -> { img, report, format }: drawn by Studio, with the renderer's report of what it drew.
// Only alternatives that pass the quality gate on what was drawn are offered (remix/quality.js):
// twice as many are made as shown, so the ones held back leave room for others.
// A piece with approved designs in the library (studio/composition/library) is offered those first:
// designed whole, then checked like any alternative; Automatic layouts are the recipes, as before.
const SHOW = 6;
// show(candidate | null): on the canvas (a preview only); use(candidate); saveCopy(candidate) -> project; openCopy(project); saveDesign(candidate)
export default function RemixPanel({ base, generate = (doc, opts) => remixBatch(doc, opts, SHOW * 2), thumb, show, use, saveCopy, openCopy, saveDesign, onClose, video = false, selection = [], selectionNames = '' }) {
  const [level, setLevel] = useState('everything');
  const [intensity, setIntensity] = useState('explore');
  const [locks, setLocks] = useState({});
  const library = !!base.doc && hasLibrary(base.doc, base);
  const starts = !!base.doc && hasStarts(base.doc, base.template); // a template's starting points (base.template)
  const [source, setSource] = useState('auto'); // 'auto' (approved designs, where there are any) | 'recipes'
  const [listSource, setListSource] = useState(null); // where the alternatives shown came from
  const [seed, setSeed] = useState(1);
  const [from, setFrom] = useState(null); // "More like this": the alternative it starts from
  const [list, setList] = useState(null); // [{ ...candidate, img }]
  const [picked, setPicked] = useState(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  const [saved, setSaved] = useState(null);
  const [originalImg, setOriginalImg] = useState(null);
  const run = useRef(0);
  const original = useRef([]); // the piece's own quality problems (a remix is judged on what it adds)
  const headRef = useRef(null);
  const start = from?.doc || base.doc;

  useEffect(() => {
    headRef.current?.focus();
    if (base.doc) {
      const t = thumb(base.doc);
      setOriginalImg(t.img);
      original.current = qualityProblems(base.doc, t.report, { extents: base.extents || {}, format: t.format });
    }
    return () => show(null);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);

  const elementOk = selection.length > 0;
  const go = async (nextSeed = seed, opts = {}) => {
    if (!start) return;
    const id = ++run.current;
    setBusy(true);
    setNote(null);
    setSaved(null);
    await new Promise((r) => setTimeout(r, 0)); // (the button shows it's working first)
    try {
      const lv = opts.level || level;
      const ask = (sd) => generate(opts.start || start, { level: lv, intensity: opts.intensity || intensity, locks, seed: sd, selection, empty: base.empty || [], extents: base.extents || {}, source, template: base.template || null, weather: base.weather || null });
      const out = ask(nextSeed);
      const withImgs = [];
      const held = [];
      const tried = new Set();
      // Short of six that pass: up to two more batches (other seeds, the same each time: deterministic).
      const queue = [...out.candidates];
      const later = [];
      for (let more = 1; queue.length || later.length || (more < 3 && withImgs.length < SHOW && !out.why); ) {
        if (!queue.length && (more >= 3 || withImgs.length >= SHOW) && later.length) {
          queue.push(...later.splice(0));
          continue;
        }
        if (!queue.length) {
          const extra = ask(nextSeed * 1000 + more++);
          queue.push(...extra.candidates.filter((c) => !tried.has(c.key)));
          out.dropped.push(...extra.dropped);
          continue;
        }
        const c = queue.shift();
        if (id !== run.current) return;
        if (withImgs.length >= SHOW) break;
        if (tried.has(c.key)) continue;
        tried.add(c.key);
        // (Across batches as within one: Explore and Transform offer a different composition each time.)
        const distinct = (opts.intensity || intensity) !== 'refine' && lv !== 'element';
        const wf = distinct ? wireframe(c.doc) : null;
        if (distinct && withImgs.some((x) => x.wf && wireDistance(x.wf, wf) < DISTINCT)) continue;
        // (Transform: a look not shown yet comes first; one already shown waits for the end.)
        if ((opts.intensity || intensity) === 'transform' && c.family && withImgs.some((x) => x.family === c.family) && !c.deferred) {
          tried.delete(c.key);
          later.push({ ...c, deferred: true });
          continue;
        }
        const t = thumb(c.doc);
        // The quality gate: what was drawn, not the boxes (words that don't fit, small print, a headline that doesn't lead).
        const problems = qualityProblems(c.doc, t.report, { extents: base.extents || {}, format: t.format, baseline: original.current });
        if (problems.length) {
          held.push({ key: c.key, problems });
          continue;
        }
        withImgs.push({ ...c, img: t.img, wf });
        setList(withImgs.slice());
        await new Promise((r) => setTimeout(r, 0));
      }
      if (import.meta.env.DEV || import.meta.env.VITE_E2E) window.__remixHeld = held; // (the end-to-end tests)
      setListSource(out.source || null);
      if (out.why) setNote(out.why);
      else if (!withImgs.length) setNote(`No alternative passed the checks with these locks (${out.dropped.length + held.length} tried). Unlock something, or try another intensity.`);
      setList(withImgs);
      setPicked(null);
      show(null);
      // Imagery still arriving: draw them again once (the first pictures can be missing tiles).
      setTimeout(() => {
        if (id !== run.current) return;
        setList((l) => l && l.map((c) => ({ ...c, img: thumb(c.doc).img || c.img })));
      }, 1500);
    } finally {
      if (id === run.current) setBusy(false);
    }
  };
  const pick = (c) => {
    setPicked(c);
    setSaved(null);
    show(c);
  };
  const seg = (on) => `flex-1 rounded-md px-2 py-1.5 text-xs font-semibold ${on ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-slate-200'}`;

  return (
    <>
      {/* (The canvas shows the alternative you pick; editing waits until Remix is closed.) */}
      <div className="fixed inset-0 z-40" aria-hidden="true" />
      <section role="dialog" aria-modal="false" aria-labelledby="remix-title" data-remix className="fixed inset-x-0 bottom-0 z-50 flex max-h-[72dvh] flex-col rounded-t-2xl border-t border-slate-700 bg-slate-950 shadow-2xl lg:inset-y-0 lg:left-auto lg:right-0 lg:max-h-none lg:w-[420px] lg:rounded-none lg:border-l lg:border-t-0">
        <header className="flex items-center gap-2 border-b border-slate-800 px-4 py-3">
          <div className="min-w-0 flex-1">
            <h2 id="remix-title" ref={headRef} tabIndex={-1} className="text-base font-bold text-white outline-none">
              Remix
            </h2>
            <p className="text-xs leading-snug text-slate-400">Same weather, new design. Your piece stays as it is until you pick Use this.</p>
          </div>
          <button type="button" className={btnClass('quiet', 'sm')} onClick={onClose}>
            Close
          </button>
        </header>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3">
          {!base.doc ? (
            <p className="rounded-lg border border-slate-700 bg-slate-900 p-3 text-sm text-slate-300" role="status">
              {base.why}
            </p>
          ) : (
            <>
              <fieldset>
                <legend className="mb-1 text-xs font-semibold text-slate-400">What to remix</legend>
                <div className="flex gap-1 rounded-lg bg-slate-900 p-1" role="radiogroup">
                  {LEVELS.map(([id, label, blurb]) => (
                    <button key={id} type="button" role="radio" aria-checked={level === id} className={seg(level === id)} title={blurb} disabled={id === 'element' && !elementOk} onClick={() => setLevel(id)}>
                      {label.replace('Remix ', '').replace(/^./, (c) => c.toUpperCase())}
                    </button>
                  ))}
                </div>
                <p className="mt-1 text-xs text-slate-500">{level === 'element' ? `The selection: ${selectionNames}` : LEVELS.find((x) => x[0] === level)[2]}{!elementOk && level !== 'element' ? '. Select an element to remix just that.' : ''}</p>
              </fieldset>
              {library && level !== 'element' && (
                <fieldset>
                  <legend className="mb-1 text-xs font-semibold text-slate-400">Designs</legend>
                  <div className="flex gap-1 rounded-lg bg-slate-900 p-1" role="radiogroup">
                    {[
                      ['auto', starts ? 'Starting points' : 'Approved designs'],
                      ['recipes', 'Automatic layouts'],
                    ].map(([id, label]) => (
                      <button key={id} type="button" role="radio" aria-checked={source === id} className={seg(source === id)} onClick={() => setSource(id)} data-remix-source={id}>
                        {label}
                      </button>
                    ))}
                  </div>
                  <p className="mt-1 text-xs text-slate-500">{source === 'auto' ? (starts ? 'Designed starting points for this graphic, in every shape. Your words and brand come along.' : 'Layouts designed whole for this kind of piece, in every shape.') : 'New arrangements of its parts, made by rule.'}</p>
                </fieldset>
              )}
              <fieldset>
                <legend className="mb-1 text-xs font-semibold text-slate-400">How far</legend>
                <div className="flex gap-1 rounded-lg bg-slate-900 p-1" role="radiogroup">
                  {INTENSITIES.map(([id, label, blurb]) => (
                    <button key={id} type="button" role="radio" aria-checked={intensity === id} className={seg(intensity === id)} title={blurb} onClick={() => setIntensity(id)}>
                      {label}
                    </button>
                  ))}
                </div>
                <p className="mt-1 text-xs text-slate-500">{INTENSITIES.find((x) => x[0] === intensity)[2]}</p>
              </fieldset>
              <fieldset>
                <legend className="mb-1 text-xs font-semibold text-slate-400">Keep as they are</legend>
                <div className="flex flex-wrap gap-1.5">
                  {LOCKS.filter(([id]) => id !== 'motion' || video).map(([id, label]) =>
                    id === 'text' ? (
                      <span key={id} className="rounded-md border border-emerald-400/40 bg-emerald-400/10 px-2.5 py-1.5 text-xs font-semibold text-emerald-200" title="Remix never changes words, values, times or map data">
                        Words and data (always)
                      </span>
                    ) : (
                      <button key={id} type="button" aria-pressed={!!locks[id]} onClick={() => setLocks((l) => ({ ...l, [id]: !l[id] }))} className={`rounded-md border px-2.5 py-1.5 text-xs font-semibold ${locks[id] ? 'border-sky-400/70 bg-sky-400/15 text-sky-200' : 'border-slate-700 text-slate-300 hover:bg-slate-800'}`}>
                        {locks[id] ? 'Locked: ' : ''}
                        {label}
                      </button>
                    )
                  )}
                </div>
                <p className="mt-1 text-xs text-slate-500">Elements you've locked stay exactly where and as they are.</p>
              </fieldset>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className={btnClass('primary', 'md')}
                  disabled={busy}
                  onClick={() => {
                    const s = list ? seed + 1 : seed;
                    setSeed(s);
                    go(s);
                  }}
                  data-remix-go
                >
                  {busy ? 'Remixing...' : list ? 'Remix again' : 'Remix'}
                </button>
                {from && (
                  <button type="button" className={btnClass('quiet', 'sm')} onClick={() => setFrom(null)}>
                    Start from my piece again
                  </button>
                )}
              </div>
              {note && (
                <p className="rounded-lg border border-amber-400/40 bg-amber-400/10 p-2 text-xs text-amber-100" role="status">
                  {note}
                </p>
              )}
              {list && (
                <div>
                  <div className="mb-2 flex items-center gap-2">
                    <h3 className="flex-1 text-xs font-semibold text-slate-400">{from ? `More like "${from.label}"` : listSource === 'library' ? (starts ? 'Starting points' : 'Approved designs') : 'Alternatives'}</h3>
                    {starts && !from && listSource === 'library' && intensity !== 'refine' && <span className="text-xs text-slate-500">Remix again shows the next ones</span>}
                    {picked && (
                      <button type="button" className={btnClass('quiet', 'sm')} onPointerDown={() => show(null)} onPointerUp={() => show(picked)} onPointerLeave={() => show(picked)} onKeyDown={(e) => e.key === ' ' && show(null)} onKeyUp={(e) => e.key === ' ' && show(picked)} title="Hold to see your piece as it is">
                        Hold to compare
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2" role="list">
                    {originalImg && (
                      <button type="button" role="listitem" onClick={() => (setPicked(null), show(null))} aria-pressed={!picked} className={`overflow-hidden rounded-lg border text-left ${!picked ? 'border-sky-400' : 'border-slate-700 hover:border-slate-500'}`}>
                        <img src={originalImg} alt="Your piece as it is" className="block w-full bg-slate-900" />
                        <span className="block px-2 py-1 text-xs font-semibold text-slate-200">Your piece (original)</span>
                      </button>
                    )}
                    {list.map((c) => (
                      <button key={c.key} type="button" role="listitem" data-remix-option={c.key} onClick={() => pick(c)} aria-pressed={picked?.key === c.key} className={`overflow-hidden rounded-lg border text-left ${picked?.key === c.key ? 'border-orange-400 ring-1 ring-orange-400' : 'border-slate-700 hover:border-slate-500'}`}>
                        {c.img ? <img src={c.img} alt={c.label} className="block w-full bg-slate-900" /> : <span className="block aspect-[4/5] w-full animate-pulse bg-slate-800" />}
                        <span className="block px-2 pt-1 text-xs font-semibold text-slate-100">{c.label}</span>
                        {c.blurb && <span className="block px-2 pb-1 text-[11px] leading-snug text-slate-500">{c.blurb}</span>}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
        {picked && (
          <footer className="space-y-2 border-t border-slate-800 px-4 py-3" data-remix-actions>
            <p className="text-xs text-slate-400">
              Showing <span className="font-semibold text-slate-200">{picked.label}</span> on the canvas.
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={btnClass('primary', 'sm')} onClick={() => use(picked)}>
                Use this
              </button>
              <button
                type="button"
                className={btnClass('secondary', 'sm')}
                onClick={async () => {
                  try {
                    setSaved({ busy: true });
                    setSaved({ project: await saveCopy(picked) });
                  } catch (err) {
                    setSaved({ error: err.message });
                  }
                }}
              >
                Save as a new project
              </button>
              <button type="button" className={btnClass('secondary', 'sm')} onClick={() => saveDesign(picked).then(() => setSaved({ design: true }), (err) => setSaved({ error: err.message }))}>
                Save as my design
              </button>
              {level !== 'element' && !picked.library && (
                <button
                  type="button"
                  className={btnClass('quiet', 'sm')}
                  onClick={() => {
                    setFrom(picked);
                    const s = seed + 101;
                    setSeed(s);
                    go(s, { start: picked.doc, intensity: 'refine' });
                  }}
                >
                  More like this
                </button>
              )}
            </div>
            {saved?.project && (
              <p className="text-xs text-emerald-200" role="status">
                Saved as "{saved.project.name}". This project is unchanged.{' '}
                <button type="button" className="font-semibold underline" onClick={() => openCopy(saved.project)}>
                  Open the copy
                </button>
              </p>
            )}
            {saved?.design && (
              <p className="text-xs text-emerald-200" role="status">
                Saved to Elements &gt; Yours. Its weather data comes fresh wherever you use it.
              </p>
            )}
            {saved?.error && (
              <p className="text-xs text-red-300" role="alert">
                {saved.error}
              </p>
            )}
          </footer>
        )}
      </section>
    </>
  );
}
