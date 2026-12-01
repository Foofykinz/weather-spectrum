import React, { useState } from 'react';
import { Check } from 'lucide-react';
import { remembered, remember } from '../../../studio/remember';
import { US_BOX } from '../../../studio/forecast/model.js';
import { checkTimes } from '../../../studio/forecast/times.js';

// First-time help: five steps from an empty map to a saved forecast, each
// ticked off as you do it (read from the forecast itself, not from clicks).
export default function ForecastGuide({ fx, saved }) {
  const [open, setOpen] = useState(() => remembered('ws.studio.fcGuide', true));
  const set = (v) => {
    setOpen(v);
    remember('ws.studio.fcGuide', v);
  };
  const d = fx.doc;
  if (!d) return null;
  if (!open)
    return (
      <button type="button" className="text-xs font-semibold text-sky-300 hover:underline" onClick={() => set(true)}>
        Show the quick guide
      </button>
    );
  const v = d.view;
  const framed = Math.abs(v.w - US_BOX.w) > 0.01 || Math.abs(v.e - US_BOX.e) > 0.01 || Math.abs(v.n - US_BOX.n) > 0.01;
  const drawn = d.features.length > 0;
  const categorized = !d.categories.length || d.features.some((f) => f.properties.category || f.properties.front || f.properties.role === 'point');
  const timed = !checkTimes(d.times).errors.length;
  const steps = [
    [framed, 'Frame your area', 'Pick a region in the Map panel, find a city, or scroll on the map to zoom.'],
    [drawn, 'Draw', 'Choose Area above the map, click around the area, then click the first point to close it.'],
    [categorized && drawn, 'Pick categories', 'Choose the category in "New areas" before drawing, or select a shape and set it. The legend follows.'],
    [timed, 'Set the times', 'In the Forecast panel: when it is issued and when it is valid, with the time zone.'],
    [saved, 'Save the image', 'The button under the panel. It checks that everything a finished forecast needs is there.'],
  ];
  const next = steps.findIndex(([done]) => !done);
  return (
    <div className="rounded-xl border border-sky-400/30 bg-sky-400/5 px-3 py-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <p className="text-xs font-semibold text-white">Your first forecast:</p>
        <ol className="flex flex-1 flex-wrap gap-x-3 gap-y-1" aria-label="Steps">
          {steps.map(([done, title], i) => (
            <li key={title} className={`flex items-center gap-1.5 text-xs ${i === next ? 'font-semibold text-sky-200' : done ? 'text-slate-300' : 'text-slate-500'}`} aria-current={i === next ? 'step' : undefined}>
              <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] ${done ? 'bg-emerald-400 text-slate-950' : i === next ? 'border border-sky-300 text-sky-200' : 'border border-slate-600 text-slate-400'}`}>{done ? <Check className="h-3 w-3" aria-hidden="true" /> : i + 1}</span>
              {title}
              {done && <span className="sr-only">(done)</span>}
            </li>
          ))}
        </ol>
        <button type="button" className="text-xs text-slate-400 hover:text-slate-200" onClick={() => set(false)}>
          Hide
        </button>
      </div>
      {next >= 0 ? <p className="mt-1 text-xs leading-snug text-slate-400">{steps[next][2]}</p> : <p className="mt-1 text-xs text-emerald-300">Done. For the next forecast period, use "Start the next forecast" in the Forecast panel: your drawing and design carry over, the times start empty.</p>}
    </div>
  );
}
