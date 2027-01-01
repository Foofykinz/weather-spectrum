import React, { useState } from 'react';
import OnionTitle from './OnionTitle';
import SuggestionBox from './SuggestionBox';
import { KINDS } from '../../studio/onion/model';
import { readDraft } from '../../studio/onion/draft';

// The top of Alex's home page: the title, then a picture of each post he makes. One tap starts it
// with today's weather. Studio's own home page carries on underneath (StudioHome.jsx).
export default function OnionHero({ onMake, onClose, onLeave }) {
  const [draft] = useState(readDraft);
  return (
    <header data-onion-home>
      <div className="flex min-h-[32px] items-center justify-end gap-2">
        {onClose && (
          <button type="button" onClick={onClose} className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-200 hover:bg-slate-800">
            Back to the editor
          </button>
        )}
        <button type="button" onClick={onLeave} className="rounded-lg px-3 py-2 text-sm text-slate-400 hover:bg-slate-800 hover:text-white">
          Lock this device
        </button>
      </div>
      <div className="flex justify-center px-3 pb-10 pt-6 sm:pb-14 sm:pt-8">
        <OnionTitle />
      </div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-2xl font-bold text-white">Make a post</h2>
        {draft && (
          <button type="button" onClick={() => onMake({ resume: true })} className="min-h-[44px] rounded-lg border-2 border-[#fdf100] px-4 text-sm font-bold text-[#fdf100] hover:bg-[#fdf100] hover:text-slate-950" data-onion-resume>
            Keep working on your last post
          </button>
        )}
      </div>
      <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
        {KINDS.map((k) => (
          <li key={k.id}>
            <button type="button" onClick={() => onMake({ kind: k.id })} data-onion-kind={k.id} className="group block h-full w-full rounded-lg text-left focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-4 focus-visible:outline-[#fdf100]">
              <img src={`/onion/${k.id}.webp`} alt="" width="540" height="610" loading="lazy" className="aspect-[108/122] w-full rounded-lg bg-slate-900 object-cover ring-[#fdf100] group-hover:ring-4" />
              <span className="mt-2 block text-base font-bold text-white">{k.title}</span>
              <span className="block text-sm leading-snug text-slate-400">{k.blurb}</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-slate-500">The pictures are examples from past days. Each one opens with the weather as it is now.</p>
      <SuggestionBox />
      <h2 className="mt-14 text-2xl font-bold text-white">Everything else in Studio</h2>
      <p className="mt-1 text-sm text-slate-400">Videos, radar, statistics, your own forecasts and every other template.</p>
    </header>
  );
}
