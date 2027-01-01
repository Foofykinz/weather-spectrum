import React, { useEffect, useRef, useState } from 'react';
import { sendSuggestion, loadSuggestions } from '../../studio/onion/pass';
import { remembered, remember } from '../../studio/remember';

// Where Alex asks for changes to his studio, and sees what came of them. What he's typed is kept in
// this browser until it has really been sent.
const KEY = 'ws.onion.suggestion';
const LONGEST = 2000;
const STATUS = { new: ['Sent', 'bg-slate-700 text-white'], done: ['Done', 'bg-emerald-700 text-white'], declined: ['Not this time', 'bg-slate-800 text-slate-300'] };
const freshId = () => `s${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export default function SuggestionBox() {
  const [draft, setDraft] = useState(() => {
    const d = remembered(KEY, null);
    return typeof d?.text === 'string' && typeof d.id === 'string' ? d : { id: freshId(), text: '' };
  });
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null); // { text, bad }
  const [list, setList] = useState(null); // null: not loaded; else [{ id, text, at, status, reply }]
  const [failed, setFailed] = useState('');
  const live = useRef(true);
  const load = () =>
    loadSuggestions().then((r) => {
      if (!live.current) return;
      setFailed(r.ok ? '' : r.error);
      if (r.ok) setList((had) => [...(had || []).filter((s) => !r.body.suggestions.some((x) => x.id === s.id)), ...r.body.suggestions]);
    });
  useEffect(() => {
    live.current = true;
    load();
    return () => {
      live.current = false;
    };
  }, []);
  const type = (text) => {
    // (A new id once the words change after a try, so an edited one isn't taken for the first.)
    const d = { id: note?.bad ? freshId() : draft.id, text };
    setDraft(d);
    remember(KEY, d);
    setNote(null);
  };
  const send = async (e) => {
    e.preventDefault();
    if (busy || !draft.text.trim()) return;
    setBusy(true);
    setNote(null);
    const r = await sendSuggestion(draft.id, draft.text.trim());
    if (r.ok) remember(KEY, null);
    if (!live.current) return;
    setBusy(false);
    if (!r.ok) return setNote({ text: `${r.error} Your words are still here.`, bad: true });
    setList((had) => [r.body, ...(had || []).filter((s) => s.id !== r.body.id)]);
    setDraft({ id: freshId(), text: '' });
    setNote({ text: 'Sent. Thank you!' });
    if (failed) load(); // (it answers now: the earlier ones too)
  };
  return (
    <section className="mt-14" aria-labelledby="onion-suggest" data-onion-suggest>
      <h2 id="onion-suggest" className="text-2xl font-bold text-white">
        Suggestion box
      </h2>
      <div className="mt-4 grid gap-6 lg:grid-cols-2">
        <form onSubmit={send}>
          <label htmlFor="onion-suggestion" className="block text-base text-slate-300">
            What would you like added or changed?
          </label>
          <textarea
            id="onion-suggestion"
            value={draft.text}
            maxLength={LONGEST}
            rows={4}
            onChange={(e) => type(e.target.value)}
            disabled={busy}
            className="mt-2 w-full rounded-lg border-2 border-slate-600 bg-slate-900 px-4 py-3 text-base text-white focus:border-[#fdf100] focus:outline-none disabled:opacity-60"
          />
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <button type="submit" disabled={busy || !draft.text.trim()} className="min-h-[48px] rounded-lg bg-[#fdf100] px-5 text-base font-bold text-slate-950 hover:bg-white disabled:opacity-40">
              {busy ? 'Sending' : 'Send suggestion'}
            </button>
            <p role="status" className={`min-w-0 flex-1 text-sm ${note?.bad ? 'text-red-300' : 'text-emerald-300'}`}>
              {note?.text}
            </p>
          </div>
        </form>
        <div>
          <h3 className="text-base font-bold text-white">What you&apos;ve asked for</h3>
          {failed && <p className="mt-2 text-sm text-amber-200">{failed}</p>}
          {!failed && !list && <p className="mt-2 text-sm text-slate-400">Loading</p>}
          {list?.length === 0 && <p className="mt-2 text-sm text-slate-400">Nothing yet.</p>}
          {list?.length > 0 && (
            <ul className="mt-2 max-h-72 space-y-3 overflow-y-auto pr-2">
              {list.map((s) => {
                const [label, look] = STATUS[s.status] || STATUS.new;
                return (
                  <li key={s.id} className="border-b border-slate-800 pb-3" data-onion-suggestion={s.status}>
                    <div className="flex items-center gap-2 text-xs text-slate-400">
                      <span className={`rounded px-2 py-0.5 font-bold ${look}`}>{label}</span>
                      {new Date(s.at).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}
                    </div>
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm text-white">{s.text}</p>
                    {s.reply && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-[#fdf100]">{s.reply}</p>}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
