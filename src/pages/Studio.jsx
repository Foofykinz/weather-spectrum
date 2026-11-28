import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FIRST_YEAR, loadTornadoWarnings } from '../warnings/history';
import { buildTopThree, stamp, W, H } from '../studio/topThree';
import { recordAnimation, renderMp4 } from '../studio/record';
import { useBrand, postTheme } from '../brand/brand';
import BrandPanel from '../components/BrandPanel';
import { saveFile, savedMessage, isPhone } from '../utils/saveFile';

// Private video studio: data-driven vertical shorts (1080 x 1920) with a timed
// voiceover script. Not linked anywhere and kept out of search engines
// (seo/meta.js, robots.txt); lock it with Cloudflare Access.
//
// Templates: "Top 3 tornado-warned states" (studio/topThree.js).

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

let statesPromise = null;
const loadStates = () =>
  (statesPromise ||= fetch('/data/states.json').then((r) => {
    if (!r.ok) throw new Error(`State outlines returned ${r.status}`);
    return r.json();
  }));

export default function Studio() {
  const now = useMemo(() => new Date(), []);
  const [kind, setKind] = useState('year');
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [hook, setHook] = useState('');
  const [data, setData] = useState({ status: 'idle' });
  const [recording, setRecording] = useState(null); // progress 0..1 while recording
  const [message, setMessage] = useState(null);
  const brandState = useBrand();
  const [brand, , { logoImg }] = brandState;
  const canvas = useRef(null);
  const playing = useRef(null);
  const [time, setTime] = useState(0);

  const period = kind === 'year' ? { kind: 'year', year } : { kind: 'month', year, month };
  const periodKey = JSON.stringify(period);

  // Load the warnings and the state outlines for the period.
  useEffect(() => {
    let alive = true;
    setData({ status: 'loading' });
    Promise.all([loadTornadoWarnings(period, now), loadStates()])
      .then(([list, states]) => alive && setData({ status: 'ok', list, states }))
      .catch((err) => alive && setData({ status: 'error', error: err.message }));
    return () => {
      alive = false;
    };
  }, [periodKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const T = postTheme(brand, logoImg);
  const video = useMemo(() => {
    if (data.status !== 'ok') return null;
    try {
      return buildTopThree(data.list, period, data.states, { hook: hook.trim() || null, accent: T.accentSolid, footer: T.footName, logo: T.logo }, now);
    } catch (err) {
      return { error: err.message };
    }
  }, [data, hook, T.accentSolid, T.footName, T.logo]); // eslint-disable-line react-hooks/exhaustive-deps

  const drawAt = (t) => {
    const c = canvas.current;
    if (!c || !video?.draw) return;
    video.draw(c.getContext('2d'), t);
  };
  useEffect(() => drawAt(time), [video, time]); // eslint-disable-line react-hooks/exhaustive-deps

  const stop = () => {
    if (playing.current) cancelAnimationFrame(playing.current);
    playing.current = null;
  };
  const play = () => {
    stop();
    const start = performance.now() - time * 1000;
    const tick = (n) => {
      const t = (n - start) / 1000;
      if (t >= video.duration) {
        setTime(video.duration);
        playing.current = null;
        return;
      }
      setTime(t);
      playing.current = requestAnimationFrame(tick);
    };
    if (time >= video.duration) setTime(0);
    playing.current = requestAnimationFrame(tick);
  };
  useEffect(() => stop, []);

  const fileName = (ext) => `top-3-tornado-warned-states-${kind === 'year' ? year : `${year}-${String(month).padStart(2, '0')}`}.${ext}`;
  const save = async () => {
    stop();
    setMessage(null);
    setRecording(0);
    try {
      const drawFrame = (t) => video.draw(canvas.current.getContext('2d'), t);
      // Frame by frame where the browser can encode video itself; otherwise recorded in real time.
      const made = (await renderMp4(canvas.current, drawFrame, video.duration, { onProgress: setRecording })) || (await recordAnimation(canvas.current, drawFrame, video.duration, { onProgress: setRecording }));
      const { blob, ext } = made;
      const name = fileName(ext);
      const file = new File([blob], name, { type: blob.type });
      if (isPhone() && navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file] });
        } catch {
          // closed the share sheet
        }
      } else {
        saveFile(blob, name);
        setMessage(savedMessage('Video'));
      }
    } catch (err) {
      setMessage(err.message);
    } finally {
      setRecording(null);
      setTime(0);
    }
  };
  const scriptText = video?.script ? video.script.map((s) => `${stamp(s.at[0])}-${stamp(s.at[1])}  ${s.text}`).join('\n') : '';
  const copyScript = async () => {
    try {
      await navigator.clipboard.writeText(scriptText);
      setMessage('Script copied.');
    } catch {
      setMessage("Couldn't copy automatically. Select the script and copy it.");
    }
  };

  const chip = (on) => `rounded-md border px-2.5 py-1.5 text-xs font-semibold ${on ? 'border-sky-400/70 bg-sky-400/15 text-sky-200' : 'border-slate-700/80 text-slate-300 hover:bg-slate-800'}`;
  const label = 'block text-[11px] font-semibold uppercase tracking-wide text-slate-400 mb-1.5';
  const years = [];
  for (let y = now.getFullYear(); y >= FIRST_YEAR; y--) years.push(y);
  const current = video?.script?.find((s) => time >= s.at[0] && time < s.at[1]);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200">
      <div className="mx-auto max-w-6xl px-4 py-6">
        <h1 className="text-2xl font-bold text-white">Studio</h1>
        <p className="mt-1 text-sm text-slate-400">Vertical shorts from real data, with a script to read for your voiceover.</p>

        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div>
            <div className="mx-auto w-full max-w-[360px]">
              <div className="relative overflow-hidden rounded-[28px] border border-slate-700 bg-black shadow-2xl">
                <canvas ref={canvas} width={W} height={H} className="block h-auto w-full" />
                {data.status === 'loading' && <div className="absolute inset-0 flex items-center justify-center text-sm text-slate-300">Loading warnings...</div>}
                {(data.status === 'error' || video?.error) && (
                  <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-red-300">{data.error || video.error}</div>
                )}
              </div>
              {video?.draw && (
                <div className="mt-3 flex items-center gap-2">
                  <button type="button" className={chip(true)} onClick={() => (playing.current ? stop() : play())} disabled={recording != null}>
                    {playing.current ? 'Pause' : 'Play'}
                  </button>
                  <input
                    type="range"
                    min="0"
                    max={video.duration}
                    step="0.05"
                    value={time}
                    onChange={(e) => {
                      stop();
                      setTime(Number(e.target.value));
                    }}
                    className="flex-1 accent-sky-400"
                    aria-label="Video time"
                  />
                  <span className="w-12 text-right text-xs tabular-nums text-slate-400">{stamp(Math.floor(time))}</span>
                </div>
              )}
              {current && <p className="mt-2 rounded-md bg-slate-900 px-3 py-2 text-sm text-slate-100">{current.text}</p>}
            </div>
          </div>

          <div className="space-y-5">
            <div>
              <span className={label}>Template</span>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" className={chip(true)}>Top 3 tornado-warned states</button>
              </div>
            </div>
            <div>
              <span className={label}>Period</span>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" className={chip(kind === 'year')} onClick={() => setKind('year')}>Year</button>
                <button type="button" className={chip(kind === 'month')} onClick={() => setKind('month')}>Month</button>
              </div>
              <div className="mt-2 flex gap-2">
                <select value={year} onChange={(e) => setYear(Number(e.target.value))} className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm">
                  {years.map((y) => (
                    <option key={y} value={y}>{y}</option>
                  ))}
                </select>
                {kind === 'month' && (
                  <select value={month} onChange={(e) => setMonth(Number(e.target.value))} className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm">
                    {MONTHS.map((m, i) => (
                      <option key={m} value={i + 1} disabled={year === now.getFullYear() && i > now.getMonth()}>{m}</option>
                    ))}
                  </select>
                )}
              </div>
            </div>
            <label className="block">
              <span className={label}>Hook (top text)</span>
              <input
                value={hook}
                onChange={(e) => setHook(e.target.value)}
                maxLength={90}
                placeholder={video?.phrase ? `The 3 states with the most tornado warnings ${video.phrase}` : ''}
                className="w-full rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm text-slate-100"
              />
            </label>

            {video?.script && (
              <div>
                <span className={label}>Voiceover script</span>
                <ol className="space-y-1.5 text-sm">
                  {video.script.map((s) => (
                    <li key={s.at[0]} className={`rounded-md px-2 py-1 ${current === s ? 'bg-sky-400/15 text-sky-100' : 'text-slate-300'}`}>
                      <span className="mr-2 text-xs tabular-nums text-slate-500">{stamp(s.at[0])}</span>
                      {s.text}
                    </li>
                  ))}
                </ol>
                <button type="button" className={`${chip(false)} mt-2`} onClick={copyScript}>Copy script</button>
                <p className="mt-2 text-[11px] leading-snug text-slate-500">
                  Counts include every warning that covered part of a state, so a warning across a state line counts for both states (as on the tornado warnings page).
                </p>
              </div>
            )}

            <BrandPanel brandState={brandState} />

            {video?.draw && (
              <button type="button" onClick={save} disabled={recording != null} className="w-full rounded-lg ws-spectrum px-4 py-2.5 font-semibold text-slate-950 disabled:opacity-60">
                {recording != null ? `Making video... ${Math.round(recording * 100)}%` : 'Save video'}
              </button>
            )}
            {recording != null && <p className="text-xs text-slate-400">Keep this tab open until the video is made.</p>}
            {message && <p className="text-xs text-emerald-300">{message}</p>}
          </div>
        </div>
      </div>
    </div>
  );
}
