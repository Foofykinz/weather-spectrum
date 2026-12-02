import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { remembered, remember } from '../../studio/remember';

// A collapsible group in the properties panel (open or closed is remembered).
export default function Section({ id, title, aside, open: openDefault = true, children }) {
  const [open, setOpen] = useState(() => remembered(`ws.studio.sec.${id}`, openDefault));
  return (
    <section className="border-b border-slate-800/80" data-section={id}>
      <button
        type="button"
        onClick={() =>
          setOpen((o) => {
            remember(`ws.studio.sec.${id}`, !o);
            return !o;
          })
        }
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm font-semibold text-slate-100 hover:bg-slate-900/60"
      >
        <span className="flex-1">{title}</span>
        {aside && <span className="text-xs font-normal text-slate-500">{aside}</span>}
        <ChevronDown className={`h-4 w-4 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <div className="space-y-3 px-4 pb-4">{children}</div>}
    </section>
  );
}
