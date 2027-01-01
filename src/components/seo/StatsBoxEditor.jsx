import React, { useState } from 'react';
import { LABEL_FONTS } from '../../posts/marks';
import { LABEL_MAX, LINE_MAX, STATS_NOTE, STATS_PRESETS, statsStyle, statsWords } from '../../warnings/statsBox';
import { statRows } from '../../warnings/post';
import { ColorRow, Slider, Section } from '../LabelStyleEditor';

// Options for the post's stats box (warnings/statsBox). box: the look (saved with templates);
// text: the wording (this post only). The numbers and the note at the bottom aren't options.
const chip = (on) =>
  `rounded-md border px-2 py-1 text-xs font-semibold ${on ? 'border-sky-400/70 bg-sky-400/15 text-sky-200' : 'border-slate-700/80 text-slate-300 hover:bg-slate-800'}`;
const head = 'text-[11px] font-semibold uppercase tracking-wide text-slate-500';
const input = 'w-full min-w-0 rounded-md border border-slate-700/80 bg-slate-950 px-2 py-1 text-xs text-slate-100';

export default function StatsBoxEditor({ info, shown, onShown, box, onBox, text, onText, onFont }) {
  const st = statsStyle(box);
  const set = (patch) => onBox({ ...box, ...patch });
  const [open, setOpen] = useState('words');
  const rows = statRows(info);
  const standard = statsWords(info, rows, {}, {});
  const changed = Object.keys(box).length > 0 || Object.keys(text).length > 0;
  const colorOf = (k, title) => (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs text-slate-400">
        <span>{title}</span>
        <button type="button" className={chip(!st[k])} onClick={() => set({ [k]: '' })} aria-label={`${title}: automatic`}>
          Auto
        </button>
      </div>
      <ColorRow value={st[k]} onChange={(c) => set({ [k]: c })} label={title} />
    </div>
  );
  return (
    <div className="space-y-1.5" data-stats-editor>
      <label className="flex items-center gap-1.5 pb-1 text-xs">
        <input type="checkbox" checked={shown} onChange={(e) => onShown(e.target.checked)} /> Show the stats box
      </label>
      {shown && (
        <>
          <div className="pb-1">
            <div className="mb-1 flex items-center justify-between">
              <span className={head}>Quick looks</span>
              {changed && (
                <button
                  type="button"
                  className="text-xs text-sky-300 hover:text-sky-200"
                  onClick={() => {
                    onBox({});
                    onText({});
                  }}
                >
                  Reset box
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1">
              {STATS_PRESETS.map((p) => (
                // (A look changes the colors; the font and the lines shown stay as picked.)
                <button key={p.id} type="button" className={chip(false)} onClick={() => onBox({ ...(box.font ? { font: box.font } : {}), ...(box.hide ? { hide: box.hide } : {}), ...p.box })}>
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <Section id="words" title="Wording and lines" open={open} setOpen={setOpen}>
            <label className="block text-xs text-slate-400">
              Under the number
              <input className={`${input} mt-1`} value={text.line ?? standard.line} maxLength={LINE_MAX} onChange={(e) => onText({ ...text, line: e.target.value })} />
            </label>
            {rows.map((r) => (
              <div key={r.id} className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={!st.hide[r.id]}
                  onChange={(e) => set({ hide: { ...st.hide, [r.id]: !e.target.checked } })}
                  aria-label={`Show ${r.label}`}
                />
                <input className={`${input} flex-1`} value={text[r.id] ?? r.label} maxLength={LABEL_MAX} disabled={!!st.hide[r.id]} onChange={(e) => onText({ ...text, [r.id]: e.target.value })} aria-label={`Label for ${r.label}`} />
                <span className="max-w-[50%] shrink-0 truncate text-slate-400" title={r.value}>{r.value}</span>
              </div>
            ))}
            <p className="text-[11px] leading-snug text-slate-500">
              The numbers come from the warnings listed on this page, so they can&apos;t be edited. &quot;{STATS_NOTE}&quot; always stays on the box. Templates save the look, not your wording.
            </p>
          </Section>

          <Section id="bg" title="Background" open={open} setOpen={setOpen}>
            <ColorRow value={st.bgColor} onChange={(c) => set({ bgColor: c })} label="Box color" />
            <Slider label="Opacity" value={st.bgOpacity} min={0} max={1} step={0.01} onChange={(v) => set({ bgOpacity: v })} format={(v) => `${Math.round(v * 100)}%`} />
          </Section>

          <Section id="text" title="Text colors and font" open={open} setOpen={setOpen}>
            {colorOf('numberColor', 'Big number')}
            {colorOf('textColor', 'Text')}
            {colorOf('labelColor', 'Labels')}
            <select
              value={st.font}
              onChange={(e) => {
                set({ font: e.target.value });
                onFont(e.target.value);
              }}
              aria-label="Stats box font"
              className={input}
            >
              {LABEL_FONTS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </Section>

          <Section id="accent" title="Side stripe" open={open} setOpen={setOpen}>
            <div className="flex flex-wrap gap-1">
              {[['auto', 'Auto'], ['off', 'Off'], ['color', 'Color']].map(([v, t]) => (
                <button key={v} type="button" className={chip(st.accent === v)} onClick={() => set({ accent: v })}>
                  {t}
                </button>
              ))}
            </div>
            {st.accent === 'color' && <ColorRow value={st.accentColor} onChange={(c) => set({ accentColor: c })} label="Side stripe color" />}
          </Section>

          <p className="pt-1 text-[11px] leading-snug text-slate-500">Drag the box on the picture to move it, or its corner handle to resize it.</p>
        </>
      )}
    </div>
  );
}
