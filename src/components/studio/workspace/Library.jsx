import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PRESETS, previewElements, canReplaceWith } from '../../../studio/composition/presets';
import { newComposition } from '../../../studio/composition/document';
import { selectionBounds } from '../../../studio/composition/geometry';
import { createRenderContext, renderComposition } from '../../../studio/composition/render';
import { getMedia } from '../../../studio/audio';
import { FONTS as POST_FONTS, loadFont } from '../../../radar/post';
import { STAT_FONTS, MORE_FONTS } from '../../../studio/stats/fonts';

// The fonts a piece's picture is drawn in: the same list and loader as the canvas, so a
// headline in Anton previews in Anton (drawn once in the fallback, then again when it's in).
const PREVIEW_FONTS = [...POST_FONTS, ...STAT_FONTS, ...MORE_FONTS];
const SYSTEM_FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
const previewFamily = (id) => {
  const def = PREVIEW_FONTS.find((f) => f.id === id);
  return def ? `${def.head || def.body}, ${SYSTEM_FONT}` : SYSTEM_FONT;
};
const previewFontsLoading = new Map(); // font id -> promise; at most one per font in the lists above
const previewFontsReady = (els) => {
  const ids = [...new Set(els.map((e) => e.style?.font).filter(Boolean))];
  return Promise.all(
    ids.map((id) => {
      const def = PREVIEW_FONTS.find((f) => f.id === id);
      if (!def?.css) return true;
      if (!previewFontsLoading.has(id)) previewFontsLoading.set(id, loadFont(def).catch(() => false));
      return previewFontsLoading.get(id);
    })
  );
};

// A small picture of a file in the media library (pictures; a mark for videos and sound).
function MediaThumb({ item }) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    if (!item.type.startsWith('image/')) return undefined;
    let alive = true;
    let u = null;
    getMedia(item.id).then((m) => {
      if (!alive || !m?.blob) return;
      u = URL.createObjectURL(m.blob);
      setUrl(u);
    });
    return () => {
      alive = false;
      if (u) URL.revokeObjectURL(u);
    };
  }, [item.id, item.type]);
  if (url) return <img src={url} alt="" className="h-10 w-14 shrink-0 rounded border border-slate-800 object-cover" />;
  return <span className="flex h-10 w-14 shrink-0 items-center justify-center rounded border border-slate-800 text-[10px] text-slate-500">{item.type.startsWith('video/') ? 'Video' : item.type.startsWith('audio/') ? 'Sound' : 'File'}</span>;
}

// The left library: templates (the existing catalog), design elements and
// your media, with search. Every element tile is drawn by the same renderer
// as the canvas, so what you see is what you add.

// A small picture of a preset, drawn by the composition renderer.
// (Statistics draw their real values: resources are the editor's, and tick
// changes as their records load.)
function PresetPreview({ id, accent, stat = null }) {
  const ref = useRef(null);
  const els0 = useMemo(() => previewElements(id, { w: 1080, h: 1350, accent, ...(stat ? { theme: stat.theme, year: stat.year } : {}) }), [id, accent, stat?.theme, stat?.year]);
  const [fontsIn, setFontsIn] = useState(0);
  useEffect(() => {
    let alive = true;
    previewFontsReady(els0).then(() => alive && setFontsIn((n) => n + 1));
    return () => {
      alive = false;
    };
  }, [els0]);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const els = els0;
    const b = selectionBounds(els.filter((e) => e.type !== 'group')) || { x: 0, y: 0, w: 1, h: 1 };
    const pad = 24;
    const w = Math.max(40, b.w + pad * 2);
    const h = Math.max(40, b.h + pad * 2);
    const moved = els.map((e) => ({ ...e, box: { ...e.box, x: e.box.x - b.x + pad, y: e.box.y - b.y + pad } }));
    // Shades are dark-to-clear: on the dark tile they'd vanish, so they're shown over a lighter ground.
    const bg = stat?.bg || (PRESETS.find((p) => p.id === id)?.group === 'Gradients' ? '#64748b' : '#0b1220');
    const doc = { ...newComposition({ size: [Math.round(w), Math.round(h)] }), canvas: { w: Math.round(w), h: Math.round(h), format: 'custom', background: { type: 'solid', color: bg } }, elements: moved };
    const k = Math.min(c.width / w, c.height / h);
    const off = document.createElement('canvas');
    off.width = Math.round(w);
    off.height = Math.round(h);
    renderComposition(createRenderContext({ ctx: off.getContext('2d'), mode: 'export', resources: { fontFamily: previewFamily, ...(stat?.resources || {}) } }), doc);
    const g = c.getContext('2d');
    g.fillStyle = bg;
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(off, (c.width - w * k) / 2, (c.height - h * k) / 2, w * k, h * k);
  }, [els0, stat?.tick, stat?.bg, fontsIn]); // eslint-disable-line react-hooks/exhaustive-deps
  return <canvas ref={ref} width={168} height={96} className="block h-12 w-[84px] shrink-0 rounded border border-slate-800" aria-hidden="true" />;
}

// stat: { theme, year, bg, resources, tick } for the statistics pieces' pictures.
// replaceName: the selected piece that Replace would swap (null: nothing to replace). hasKey: the piece
// has a key of its own, so a key piece can show it again.
export function Library({ stat = null, tab, setTab, templatesView, onAddPreset, onReplacePreset, replaceName = null, hasKey = false, hasStatMap = false, accent, addBlocked, onAddImage, onAddClip, canClip, assets = [], onReuseAsset, inForecast = false, designs = [], canApply = () => true, whyNot = () => '', onUseDesign, onDeleteDesign, media = null, onLoadMedia, onUseMedia, onRenameMedia, onDeleteMedia }) {
  useEffect(() => {
    if (tab === 'media') onLoadMedia?.();
  }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps
  const [mediaQ, setMediaQ] = useState('');
  const [mediaNote, setMediaNote] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [q, setQ] = useState('');
  const query = q.trim().toLowerCase();
  const presets = useMemo(() => PRESETS.filter((p) => !query || `${p.label} ${p.blurb} ${p.group}`.toLowerCase().includes(query)), [query]);
  // Words first, then shapes and design pieces, then what carries weather and data.
  const ORDER = ['Text', 'Headlines', 'Shapes', 'Gradients', 'Annotations', 'Broadcast', 'Cards', 'Keys', 'Weather data', 'Maps', 'Statistics'];
  const rank = (g) => (ORDER.includes(g) ? ORDER.indexOf(g) : ORDER.length);
  const groups = [...new Set(presets.map((p) => p.group))].sort((a, b) => rank(a) - rank(b));
  // Your saved designs that match, and the stock pieces: "nothing matches" only when neither does (QA ST-014).
  const myMatches = designs.filter((d) => !query || d.name.toLowerCase().includes(query));
  const clearSearch = () => setQ('');
  const noMatch = (what) => (
    <div className="space-y-1.5 px-1 py-2" role="status">
      <p className="text-sm text-slate-400">No {what} match &quot;{q.trim()}&quot;.</p>
      <button type="button" onClick={clearSearch} className="rounded border border-slate-700/80 px-2 py-0.5 text-xs font-semibold text-slate-300 hover:bg-slate-800">
        Clear search
      </button>
    </div>
  );
  const tabBtn = (id, label) => (
    <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`flex-1 rounded-md px-2 py-1 text-xs font-semibold ${tab === id ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-slate-200'}`}>
      {label}
    </button>
  );
  return (
    <div data-tour="library">
      <div className="sticky top-0 z-10 space-y-2 border-b border-slate-800 bg-slate-950 px-3 py-2.5">
        <div className="flex gap-1 rounded-lg border border-slate-800 bg-slate-900 p-1" role="tablist" aria-label="Library">
          {tabBtn('templates', 'Templates')}
          {tabBtn('elements', 'Elements')}
          {tabBtn('media', 'Media')}
        </div>
        {tab !== 'media' && <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tab === 'templates' ? 'Search templates' : 'Search elements'} className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-sm text-slate-100" aria-label={tab === 'templates' ? 'Search templates' : 'Search elements'} />}
      </div>
      {tab === 'templates' && templatesView(query, noMatch)}
      {tab === 'elements' && (
        <div className="space-y-3 px-3 py-3">
          {addBlocked && <p className="text-[11px] text-slate-500">{addBlocked}</p>}
          {replaceName && !addBlocked && <p className="text-[11px] leading-snug text-slate-400">Replace swaps {replaceName} for a piece below, in its place, with your words.</p>}
          {myMatches.length > 0 && (
            <div>
              <h3 className="pb-1 text-xs font-semibold text-slate-500">Yours</h3>
              <ul className="space-y-1">
                {myMatches.map((d) => (
                    <li key={d.id} className="flex items-center gap-1.5 rounded-md border border-slate-800 px-2 py-1">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm text-slate-200">{d.name}</span>
                        <span className="block text-[11px] text-slate-500">{d.kind === 'component' ? 'Component' : d.overTemplate ? 'Layout over a template' : 'Whole layout'}</span>
                        {d.kind !== 'component' && !canApply(d) && <span className="block text-[11px] leading-snug text-amber-200/90">{whyNot(d)}</span>}
                      </span>
                      <button type="button" disabled={!!addBlocked || !canApply(d)} onClick={() => onUseDesign(d)} className="rounded border border-slate-700/80 px-1.5 py-0.5 text-[11px] font-semibold text-slate-300 hover:bg-slate-800 disabled:opacity-40" title={canApply(d) ? '' : whyNot(d)}>
                        {d.kind === 'component' ? 'Insert' : 'Apply'}
                      </button>
                      {confirm === d.id ? (
                        <button type="button" onClick={() => (onDeleteDesign(d), setConfirm(null))} className="rounded border border-red-400/60 px-1.5 py-0.5 text-[11px] font-semibold text-red-200">
                          Delete?
                        </button>
                      ) : (
                        <button type="button" onClick={() => setConfirm(d.id)} className="rounded px-1 text-[11px] text-slate-500 hover:text-red-200" aria-label={`Delete ${d.name}`}>
                          ✕
                        </button>
                      )}
                    </li>
                  ))}
              </ul>
            </div>
          )}
          {groups.map((g) => (
            <div key={g}>
              <h3 className="pb-1 text-xs font-semibold text-slate-500">{g}</h3>
              <div className="space-y-1">
                {presets
                  .filter((p) => p.group === g)
                  .map((p) => {
                    const off = (p.needs === 'forecast' && !inForecast) || (p.needs === 'key' && !hasKey) || (p.needs === 'statmap' && !hasStatMap);
                    const why = p.needs === 'forecast' ? `${p.label}: open Custom forecasts to use it` : p.needs === 'statmap' ? `${p.label}: add a statistics map first` : `${p.label}: for a graphic whose map has a key`;
                    const swap = replaceName && onReplacePreset && canReplaceWith(p.id) && !addBlocked;
                    return (
                      <div key={p.id} className="flex items-center gap-1 rounded-md border border-transparent hover:border-slate-700 hover:bg-slate-900">
                        <button type="button" disabled={!!addBlocked || off} onClick={() => onAddPreset(p.id)} className="flex min-w-0 flex-1 items-center gap-2.5 px-1.5 py-1 text-left disabled:opacity-40" title={off ? why : `Add: ${p.label}`}>
                          <PresetPreview id={p.id} accent={accent} stat={p.group === 'Statistics' ? stat : null} />
                          <span className="min-w-0">
                            <span className="block text-sm text-slate-200">{p.label}</span>
                            <span className="block text-[11px] leading-snug text-slate-500">{p.blurb}</span>
                          </span>
                        </button>
                        {swap && (
                          <button type="button" onClick={() => onReplacePreset(p.id)} className="mr-1 shrink-0 rounded border border-slate-700/80 px-1.5 py-0.5 text-[11px] font-semibold text-slate-300 hover:bg-slate-800" title={`Replace ${replaceName} with ${p.label} (your words are kept)`} aria-label={`Replace with ${p.label}`} data-replace={p.id}>
                            Replace
                          </button>
                        )}
                      </div>
                    );
                  })}
              </div>
            </div>
          ))}
          {!presets.length && !myMatches.length && noMatch('elements')}
        </div>
      )}
      {tab === 'media' && (
        <div className="space-y-3 px-3 py-3">
          <div className="flex flex-wrap gap-1.5">
            <button type="button" disabled={!!addBlocked} onClick={onAddImage} className="rounded-md border border-slate-700/80 px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-800 disabled:opacity-40">
              Add an image
            </button>
            {canClip && (
              <button type="button" disabled={!!addBlocked} onClick={onAddClip} className="rounded-md border border-slate-700/80 px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-800 disabled:opacity-40">
                Add footage in a box
              </button>
            )}
          </div>
          {addBlocked && <p className="text-[11px] text-slate-500">{addBlocked}</p>}
          <p className="text-[11px] leading-snug text-slate-500">Your files stay in this browser. PNG, JPG or WebP pictures up to 20 MB; MP4 or WebM clips up to 300 MB.{canClip ? " Footage added here plays in a box over the picture; for a full-frame footage scene, use Scenes." : ""}</p>
          {media && (
            <div className="space-y-1.5">
              <h3 className="text-xs font-semibold text-slate-500">Your files ({media.length})</h3>
              <input value={mediaQ} onChange={(e) => setMediaQ(e.target.value)} placeholder="Search your files" className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-sm text-slate-100" aria-label="Search your files" />
              {mediaNote && <p className="rounded-md bg-amber-400/10 px-2 py-1 text-[11px] text-amber-200" role="status">{mediaNote}</p>}
              <ul className="space-y-1" aria-label="Your files">
                {media
                  .filter((m) => !mediaQ.trim() || m.name.toLowerCase().includes(mediaQ.trim().toLowerCase()))
                  .map((m) => (
                    <li key={m.id} className="flex items-center gap-2 rounded-md border border-slate-800 p-1">
                      <MediaThumb item={m} />
                      <span className="min-w-0 flex-1">
                        <input defaultValue={m.name} onBlur={(e) => e.target.value !== m.name && onRenameMedia(m, e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.value !== m.name && onRenameMedia(m, e.currentTarget.value)} className="w-full truncate rounded border border-transparent bg-transparent px-1 text-xs text-slate-200 hover:border-slate-700 focus:border-slate-600" aria-label={`Name of ${m.name || 'file'}`} />
                        <span className="block px-1 text-[10px] text-slate-500">{(m.size / 1048576).toFixed(1)} MB</span>
                      </span>
                      {(m.type.startsWith('image/') || (canClip && m.type.startsWith('video/'))) && (
                        <button type="button" disabled={!!addBlocked} onClick={() => onUseMedia(m)} className="rounded border border-slate-700/80 px-1.5 py-0.5 text-[11px] font-semibold text-slate-300 hover:bg-slate-800 disabled:opacity-40">
                          Use
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={async () => setMediaNote((await onDeleteMedia(m)) || null)}
                        className="rounded px-1 text-[11px] text-slate-500 hover:text-red-200"
                        aria-label={`Delete ${m.name || 'file'}`}
                        title="Delete from this browser (only when nothing saved uses it)"
                      >
                        ✕
                      </button>
                    </li>
                  ))}
              </ul>
            </div>
          )}
          {!media && assets.length > 0 && (
            <div>
              <h3 className="pb-1 text-xs font-semibold text-slate-500">In this project</h3>
              <ul className="space-y-1">
                {assets.map((a) => (
                  <li key={a.id} className="flex items-center gap-2 text-sm text-slate-300">
                    <span className="w-12 shrink-0 text-[11px] text-slate-500">{a.kind === 'video' ? 'Clip' : 'Image'}</span>
                    <span className="min-w-0 flex-1 truncate">{a.name || 'Untitled'}</span>
                    <button type="button" disabled={!!addBlocked} onClick={() => onReuseAsset(a)} className="rounded border border-slate-700/80 px-1.5 py-0.5 text-[11px] font-semibold text-slate-300 hover:bg-slate-800 disabled:opacity-40">
                      Use again
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// A menu at the pointer: items [{ label, run, disabled, danger, hint }] or 'sep'.
export function ContextMenu({ at, items, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    const close = (e) => {
      if (!ref.current?.contains(e.target)) onClose();
    };
    const key = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('pointerdown', close, true);
    window.addEventListener('keydown', key, true);
    window.addEventListener('blur', onClose);
    ref.current?.querySelector('button:not(:disabled)')?.focus();
    return () => {
      window.removeEventListener('pointerdown', close, true);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('blur', onClose);
    };
  }, [onClose]);
  const x = Math.min(at.x, window.innerWidth - 230);
  const y = Math.min(at.y, window.innerHeight - 24 * items.length - 20);
  return (
    <div ref={ref} role="menu" aria-label="Element menu" className="fixed z-50 w-56 rounded-lg border border-slate-700 bg-slate-900 py-1 shadow-2xl" style={{ left: x, top: Math.max(8, y) }}>
      {items.map((it, i) =>
        it === 'sep' ? (
          <div key={i} className="my-1 h-px bg-slate-800" />
        ) : (
          <button
            key={it.label}
            type="button"
            role="menuitem"
            disabled={it.disabled}
            onClick={() => {
              onClose();
              it.run();
            }}
            className={`flex w-full items-center justify-between px-3 py-1.5 text-left text-sm hover:bg-slate-800 focus:bg-slate-800 focus:outline-none disabled:opacity-40 ${it.danger ? 'text-red-200' : 'text-slate-200'}`}
          >
            {it.label}
            {it.hint && <span className="text-[11px] text-slate-500">{it.hint}</span>}
          </button>
        )
      )}
    </div>
  );
}
