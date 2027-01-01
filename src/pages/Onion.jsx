import React, { useEffect, useRef, useState } from 'react';
import Studio from './Studio';
import OnionHero from '../components/onion/OnionHero';
import OnionTitle from '../components/onion/OnionTitle';
import { lazyPage } from '../utils/lazyPage';
import { storedPass, forgetPass, enter, checkPass } from '../studio/onion/pass';
import { loadLetters } from '../studio/onion/draw';

// The onion command center (docs/onion-command-center.md): Alex's private studio. A code to get in,
// then the title, one-tap makers for the posts Alex makes, and everything from Studio's own home
// page under them. Not linked anywhere and kept out of search engines.
const PostMaker = lazyPage(() => import('../components/onion/PostMaker'));

function Door({ onIn, note }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(note);
  const input = useRef(null);
  const go = async (e) => {
    e.preventDefault();
    if (!code.trim() || busy) return;
    setBusy(true);
    setError('');
    const r = await enter(code);
    setBusy(false);
    if (r.pass) return onIn();
    setError(r.error);
    input.current?.select();
  };
  return (
    <main className="flex min-h-[calc(100dvh-4rem)] flex-col items-center justify-center bg-[#050a16] px-5 py-12" data-onion-door>
      <OnionTitle />
      <form onSubmit={go} className="mt-10 w-full max-w-sm">
        <label htmlFor="onion-code" className="block text-base font-semibold text-white">
          Enter your code
        </label>
        <div className="mt-2 flex gap-2">
          <input
            id="onion-code"
            ref={input}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoComplete="current-password"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            autoFocus
            aria-describedby="onion-error"
            aria-invalid={!!error}
            className="min-h-[48px] min-w-0 flex-1 rounded-lg border-2 border-slate-600 bg-slate-900 px-4 text-lg text-white focus:border-[#fdf100] focus:outline-none"
          />
          <button type="submit" disabled={busy || !code.trim()} className="min-h-[48px] rounded-lg bg-[#fdf100] px-5 text-base font-bold text-slate-950 hover:bg-white disabled:opacity-40">
            {busy ? 'Checking' : 'Enter'}
          </button>
        </div>
        <p id="onion-error" role="alert" className="mt-3 min-h-[24px] text-sm text-red-300">
          {error}
        </p>
        <p className="text-sm text-slate-400">You only need it once on each device.</p>
      </form>
    </main>
  );
}

export default function Onion() {
  const [open, setOpen] = useState(() => !!storedPass());
  const [note, setNote] = useState('');
  const [making, setMaking] = useState(null); // { kind } or { resume: true }
  useEffect(() => {
    loadLetters();
  }, []);
  // A pass from before: open right away, and asked about meanwhile (a changed code ends it).
  useEffect(() => {
    const pass = open && storedPass();
    if (!pass) return undefined;
    let live = true;
    checkPass(pass).then((ok) => {
      if (!live || ok !== false) return;
      forgetPass();
      setNote('The code has changed. Enter the new one.');
      setMaking(null);
      setOpen(false);
    });
    return () => {
      live = false;
    };
  }, [open]);
  if (!open) return <Door note={note} onIn={() => setOpen(true)} />;
  return (
    <>
      <Studio
        hero={({ overlay, onClose }) => (
          <OnionHero
            key={making ? 'making' : 'home'} // (the saved draft is read again after making a post)
            onMake={setMaking}
            onClose={overlay ? onClose : null}
            onLeave={() => {
              forgetPass();
              setNote('');
              setOpen(false);
            }}
          />
        )}
      />
      {making && (
        <React.Suspense fallback={<div className="fixed inset-0 z-[60] bg-[#050a16]" aria-busy="true" />}>
          <PostMaker start={making} onClose={() => setMaking(null)} />
        </React.Suspense>
      )}
    </>
  );
}
