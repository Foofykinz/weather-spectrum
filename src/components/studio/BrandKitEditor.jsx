import React, { useEffect, useRef, useState } from 'react';
import { readLogo } from '../../brand/brand';
import { FONTS as POST_FONTS } from '../../radar/post';
import { STAT_FONTS, MORE_FONTS } from '../../studio/stats/fonts';
import { BACKDROPS, DEFAULT_STYLE } from '../../studio/canvas';
import { SOCIALS, readFont, kitFontId } from '../../studio/brandKits';

// Every typeface Studio offers (the same list as its text elements).
const FONTS = [...POST_FONTS, ...STAT_FONTS, ...MORE_FONTS];

// Edits a copy of a brand kit; nothing changes until Save.
export default function BrandKitEditor({ kit: start, isNew, onSave, onDelete, onDuplicate, onClose }) {
  const [kit, setKit] = useState(() => ({ ...start, socials: { ...start.socials }, watermark: { ...start.watermark }, colors: { ...start.colors }, style: { ...start.style }, defaults: { ...start.defaults } }));
  const [error, setError] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const files = { logo: useRef(null), mark: useRef(null), watermark: useRef(null), font: useRef(null) };
  const set = (patch) => setKit((k) => ({ ...k, ...patch }));
  const setIn = (key, patch) => setKit((k) => ({ ...k, [key]: { ...k[key], ...patch } }));
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const pickImage = (key) => async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const url = await readLogo(file);
      if (key === 'watermark') setIn('watermark', { image: url, source: 'upload', on: true });
      else set({ [key]: url });
      setError(null);
    } catch (err) {
      setError(err.message);
    }
  };
  const pickFont = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const font = await readFont(file);
      setKit((k) => ({ ...k, font, style: { ...k.style, font: kitFontId(k) } }));
      setError(null);
    } catch (err) {
      setError(err.message);
    }
  };

  const label = 'block text-[11px] font-semibold uppercase tracking-wide text-slate-400 mb-1.5';
  const input = 'w-full rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm text-slate-100';
  const btn = 'rounded-md border border-slate-700/80 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:bg-slate-800';
  const chip = (on) => `rounded-md border px-2.5 py-1.5 text-xs font-semibold ${on ? 'border-sky-400/70 bg-sky-400/15 text-sky-200' : 'border-slate-700/80 text-slate-300 hover:bg-slate-800'}`;
  const group = 'space-y-3 border-t border-slate-800 pt-4';
  const imageSlot = (key, title, hint) => (
    <div>
      <span className={label}>{title}</span>
      <div className="flex items-center gap-2">
        <div className="flex h-12 w-28 items-center justify-center rounded bg-slate-800 p-1">
          {kit[key] ? <img src={kit[key]} alt={title} className="max-h-full max-w-full object-contain" /> : <span className="text-xs text-slate-500">None</span>}
        </div>
        <button type="button" className={btn} onClick={() => files[key].current?.click()}>
          {kit[key] ? 'Change' : 'Upload'}
        </button>
        {kit[key] && (
          <button type="button" className={btn} onClick={() => set({ [key]: null })}>
            Remove
          </button>
        )}
        <input ref={files[key]} type="file" accept="image/png,image/jpeg,image/webp" onChange={pickImage(key)} className="hidden" />
      </div>
      <p className="mt-1 text-[11px] leading-snug text-slate-500">{hint}</p>
    </div>
  );
  const fonts = [...FONTS, ...(kit.font ? [{ id: kitFontId(kit), label: kit.font.name }] : [])];
  const colorInput = (value, onChange, text) => (
    <label className="flex items-center gap-2 text-xs text-slate-300">
      <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="h-7 w-9 cursor-pointer rounded border border-slate-700 bg-transparent" />
      {text}
    </label>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 p-4 sm:p-8" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Brand kit" className="w-full max-w-2xl rounded-xl border border-slate-700 bg-slate-950 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3 border-b border-slate-800 px-5 py-3">
          <h2 className="flex-1 text-base font-semibold text-white">{isNew ? 'New brand kit' : 'Edit brand kit'}</h2>
          <button type="button" className={btn} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="rounded-md ws-spectrum px-3 py-1 text-xs font-bold text-slate-950" onClick={() => onSave(kit)}>
            Save kit
          </button>
        </div>
        <div className="space-y-4 p-5">
          <label className="block">
            <span className={label}>Kit name (only you see this)</span>
            <input className={input} value={kit.kitName} maxLength={40} onChange={(e) => set({ kitName: e.target.value })} />
          </label>

          <div className={group}>
            <p className="text-sm font-semibold text-white">On your content</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className={label}>Brand name</span>
                <input className={input} value={kit.brandName} maxLength={40} placeholder="Smith County Weather" onChange={(e) => set({ brandName: e.target.value })} />
              </label>
              <label className="block">
                <span className={label}>Handle or link</span>
                <input className={input} value={kit.handle} maxLength={60} placeholder="@smithcowx" onChange={(e) => set({ handle: e.target.value })} />
              </label>
            </div>
            <p className="text-[11px] leading-snug text-slate-500">Shown with your logo on maps and graphics. The data source credit always stays.</p>
          </div>

          <div className={group}>
            <p className="text-sm font-semibold text-white">Logos</p>
            <div className="grid gap-4 sm:grid-cols-2">
              {imageSlot('logo', 'Main logo', 'Thumbnails and graphics. A PNG with a see-through background looks best.')}
              {imageSlot('mark', 'Small mark (optional)', 'A square icon for the badge on video maps. Without one, the main logo is used.')}
            </div>
          </div>

          <div className={group}>
            <p className="text-sm font-semibold text-white">Watermark</p>
            <label className="flex items-center gap-2 text-sm text-slate-200">
              <input type="checkbox" checked={kit.watermark.on} onChange={(e) => setIn('watermark', { on: e.target.checked })} />
              Put a faint watermark on videos and graphics
            </label>
            {kit.watermark.on && (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  {[
                    ['logo', 'Main logo'],
                    ['mark', 'Small mark'],
                    ['upload', 'Its own image'],
                  ].map(([v, l]) => (
                    <button key={v} type="button" className={chip(kit.watermark.source === v)} onClick={() => (v === 'upload' && !kit.watermark.image ? files.watermark.current?.click() : setIn('watermark', { source: v }))}>
                      {l}
                    </button>
                  ))}
                  <input ref={files.watermark} type="file" accept="image/png,image/jpeg,image/webp" onChange={pickImage('watermark')} className="hidden" />
                  {kit.watermark.source === 'upload' && kit.watermark.image && (
                    <button type="button" className={btn} onClick={() => files.watermark.current?.click()}>
                      Change image
                    </button>
                  )}
                </div>
                <label className="flex items-center gap-3 text-xs text-slate-300">
                  Strength
                  <input type="range" min="0.05" max="0.5" step="0.05" value={kit.watermark.opacity} onChange={(e) => setIn('watermark', { opacity: Number(e.target.value) })} className="flex-1 accent-sky-400" aria-label="Watermark strength" />
                  <span className="w-9 text-right tabular-nums">{Math.round(kit.watermark.opacity * 100)}%</span>
                </label>
                <p className="text-[11px] leading-snug text-slate-500">Small, at the top right of the map, and faint (50% at most), so it never hides the weather underneath.</p>
              </div>
            )}
          </div>

          <div className={group}>
            <p className="text-sm font-semibold text-white">Colors and type</p>
            <div className="grid grid-cols-2 gap-2">
              {colorInput(kit.colors.primary, (v) => setIn('colors', { primary: v }), 'Main color (graphics headers)')}
              {colorInput(kit.colors.accent, (v) => setIn('colors', { accent: v }), 'Accent')}
              {colorInput(kit.style.title, (v) => setIn('style', { title: v }), 'Title text')}
              {colorInput(kit.style.text, (v) => setIn('style', { text: v }), 'Body text')}
              {colorInput(kit.style.accent || kit.colors.accent, (v) => setIn('style', { accent: v }), 'Numbers')}
              {colorInput(kit.style.bg, (v) => setIn('style', { bg: v }), 'Video background')}
            </div>
            <div>
              <span className={label}>Font</span>
              <div className="flex flex-wrap gap-1.5">
                {fonts.map((f) => (
                  <button key={f.id} type="button" className={chip(kit.style.font === f.id)} onClick={() => setIn('style', { font: f.id })}>
                    {f.label}
                  </button>
                ))}
                <button type="button" className={btn} onClick={() => files.font.current?.click()}>
                  {kit.font ? 'Change your font' : 'Upload your font'}
                </button>
                <input ref={files.font} type="file" accept=".ttf,.otf,.woff,.woff2" onChange={pickFont} className="hidden" />
              </div>
              <p className="mt-1 text-[11px] leading-snug text-slate-500">An uploaded font is used for titles. Only upload fonts you&apos;re licensed to use.</p>
            </div>
            <button type="button" className={btn} onClick={() => setIn('style', { ...DEFAULT_STYLE, font: kit.style.font })}>
              Reset text colors
            </button>
          </div>

          <div className={group}>
            <p className="text-sm font-semibold text-white">Defaults for new pieces</p>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="w-20 text-xs text-slate-400">Map</span>
              {Object.entries(BACKDROPS)
                .filter(([, b]) => !b.hidden)
                .map(([id, b]) => (
                  <button key={id} type="button" className={chip(kit.defaults.backdrop === id)} onClick={() => setIn('defaults', { backdrop: id })}>
                    {b.label}
                  </button>
                ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="w-20 text-xs text-slate-400">Header</span>
              {[
                ['bar', 'Bar'],
                ['banner', 'Banner'],
              ].map(([v, l]) => (
                <button key={v} type="button" className={chip(kit.defaults.headerStyle === v)} onClick={() => setIn('defaults', { headerStyle: v })}>
                  {l}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-200">
              <input type="checkbox" checked={kit.defaults.captions} onChange={(e) => setIn('defaults', { captions: e.target.checked })} />
              Captions on in videos
            </label>
          </div>

          <div className={group}>
            <p className="text-sm font-semibold text-white">Social handles</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {SOCIALS.map(([k, l]) => (
                <label key={k} className="block">
                  <span className={label}>{l}</span>
                  <input className={input} value={kit.socials[k] || ''} maxLength={60} onChange={(e) => setIn('socials', { [k]: e.target.value })} />
                </label>
              ))}
              <label className="block">
                <span className={label}>Website</span>
                <input className={input} value={kit.website} maxLength={80} onChange={(e) => set({ website: e.target.value })} />
              </label>
            </div>
            <p className="text-[11px] leading-snug text-slate-500">Kept with the kit for your post descriptions. They aren&apos;t drawn on the content.</p>
          </div>

          {error && <p className="text-sm text-amber-300">{error}</p>}
          {!isNew && (
            <div className="flex flex-wrap items-center gap-2 border-t border-slate-800 pt-4">
              <button type="button" className={btn} onClick={() => onDuplicate(kit)}>
                Copy this kit
              </button>
              <span className="flex-1" />
              {confirmDelete ? (
                <>
                  <span className="text-xs text-slate-300">Delete this kit?</span>
                  <button type="button" className="rounded-md border border-red-400/60 px-2.5 py-1 text-xs font-semibold text-red-200 hover:bg-red-500/20" onClick={() => onDelete(kit)}>
                    Delete
                  </button>
                  <button type="button" className={btn} onClick={() => setConfirmDelete(false)}>
                    Keep
                  </button>
                </>
              ) : (
                <button type="button" className={btn} onClick={() => setConfirmDelete(true)}>
                  Delete kit
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
