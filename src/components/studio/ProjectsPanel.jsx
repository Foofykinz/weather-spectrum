import React, { useEffect, useRef, useState } from 'react';
import { listProjects, deleteProject } from '../../studio/projects';
import { makeBackup, restoreBackup, BACKUP_EXT } from '../../studio/backup';
import { saveFile } from '../../utils/saveFile';

const mb = (n) => `${Math.max(0.1, Math.round(n / 104857.6) / 10)} MB`;

// How much this browser holds for Studio, backups and restoring, and asking the browser to keep it.
function Storage({ onRestored }) {
  const [est, setEst] = useState(null);
  const [kept, setKept] = useState(null);
  const [withFiles, setWithFiles] = useState(true);
  const [busy, setBusy] = useState(null);
  const [note, setNote] = useState(null);
  const file = useRef(null);
  const measure = () => {
    navigator.storage?.estimate?.().then(setEst).catch(() => {});
    navigator.storage?.persisted?.().then(setKept).catch(() => {});
  };
  useEffect(measure, []);
  const backUp = async () => {
    setNote(null);
    setBusy('Making the backup...');
    try {
      const { blob, counts, name } = await makeBackup({ media: withFiles, onProgress: (d, t) => t && setBusy(`Making the backup: file ${Math.min(d + 1, t)} of ${t}...`) });
      saveFile(blob, name);
      setNote(`Backup saved: ${counts.projects} projects, ${counts.designs} designs, ${counts.brandKits} brand kits${withFiles ? `, ${counts.media} files` : ' (your files left out)'}, ${mb(blob.size)}.`);
    } catch (err) {
      setNote(err.message);
    } finally {
      setBusy(null);
    }
  };
  const restore = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setNote(null);
    setBusy('Checking the backup...');
    try {
      const r = await restoreBackup(f, { onProgress: (d, t, phase) => setBusy(phase === 'checking' ? `Checking file ${Math.min(d + 1, t)} of ${t}...` : `Saving ${t} items...`) });
      const a = r.added;
      setNote(
        `Restored ${a.projects} projects, ${a.designs} designs, ${a.brandKits} brand kits and ${a.media} files.${r.kept ? ` ${r.kept} already here were left as they are.` : ''}${r.skipped.length ? ` Left out: ${r.skipped.slice(0, 3).join('; ')}${r.skipped.length > 3 ? ` and ${r.skipped.length - 3} more` : ''}.` : ''}`
      );
      onRestored?.();
      measure();
    } catch (err) {
      setNote(err.message);
    } finally {
      setBusy(null);
    }
  };
  const btn = 'rounded-md border border-slate-700/80 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-40';
  return (
    <section className="mt-6 space-y-2 border-t border-slate-800 pt-4" aria-label="Storage and backups">
      <h3 className="text-sm font-semibold text-slate-200">Storage and backups</h3>
      <p className="text-xs text-slate-500">
        {est?.usage != null ? `Studio and this site use ${mb(est.usage)} of about ${mb(est.quota || 0)} this browser allows.` : "This browser doesn't say how much storage is used."}{' '}
        {kept ? 'The browser keeps it even when space runs low.' : 'The browser may clear it if space runs low; a backup keeps your work safe.'}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={btn} disabled={!!busy} onClick={backUp}>
          Save a backup
        </button>
        <label className="flex items-center gap-1.5 text-xs text-slate-300">
          <input type="checkbox" checked={withFiles} onChange={(e) => setWithFiles(e.target.checked)} />
          With your files (pictures, clips, sound)
        </label>
        <button type="button" className={btn} disabled={!!busy} onClick={() => file.current?.click()}>
          Restore from a backup
        </button>
        <input ref={file} type="file" accept={`${BACKUP_EXT},.json,application/json,application/octet-stream`} className="hidden" onChange={restore} aria-label="Backup file" />
        {kept === false && navigator.storage?.persist && (
          <button type="button" className={btn} onClick={() => navigator.storage.persist().then(setKept).catch(() => {})} title="Ask the browser not to clear Studio's storage when space runs low">
            Keep my work in this browser
          </button>
        )}
      </div>
      {(busy || note) && (
        <p className="text-xs text-slate-300" role="status">
          {busy || note}
        </p>
      )}
    </section>
  );
}

const when = (ms) => new Date(ms).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

// "My projects": every saved project in this browser, newest first.
export default function ProjectsPanel({ currentId, onOpen, onDuplicate, onEdition, onNew, onClose, onRestored }) {
  const [list, setList] = useState(null);
  const [error, setError] = useState(null);
  const [confirm, setConfirm] = useState(null); // id waiting for "Delete?"
  const load = () =>
    listProjects()
      .then(setList)
      .catch((err) => setError(err.message));
  useEffect(() => {
    load();
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const btn = 'rounded-md border border-slate-700/80 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:bg-slate-800';
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 p-4 sm:p-8" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="My projects" className="w-full max-w-4xl rounded-xl border border-slate-700 bg-slate-950 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3 border-b border-slate-800 px-5 py-3">
          <h2 className="flex-1 text-base font-semibold text-white">My projects</h2>
          <button type="button" className={btn} onClick={onNew}>
            New project
          </button>
          <button type="button" className={btn} onClick={onClose}>
            Close
          </button>
        </div>
        <div className="p-5">
          <p className="mb-4 text-xs leading-snug text-slate-500">
            Saved in this browser only. A project keeps your choices, your wording and your design. The data loads again from the source when you open it, so live templates show the newest data.
          </p>
          {error && <p className="text-sm text-red-300">{error}</p>}
          {!error && list === null && <p className="text-sm text-slate-400">Loading...</p>}
          {list?.length === 0 && <p className="text-sm text-slate-400">No saved projects yet. Use "Save project" in the top bar to keep what you're working on.</p>}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
            {list?.map((p) => (
              <div key={p.id} className={`flex flex-col overflow-hidden rounded-lg border ${p.id === currentId ? 'border-sky-400/70' : 'border-slate-800'} bg-slate-900`}>
                <button type="button" className="block bg-black" onClick={() => onOpen(p)} aria-label={`Open ${p.name}`}>
                  {p.preview ? <img src={p.preview} alt="" className="mx-auto block max-h-48 w-auto" /> : <div className="h-32" />}
                </button>
                <div className="flex flex-1 flex-col gap-1 p-2.5">
                  <p className="truncate text-sm font-semibold text-white" title={p.name}>
                    {p.name}
                  </p>
                  <p className="truncate text-[11px] text-slate-500">{p.label}</p>
                  <p className="text-[11px] text-slate-500">Edited {when(p.updated)}</p>
                  <div className="mt-auto flex flex-wrap gap-1.5 pt-1.5">
                    {confirm === p.id ? (
                      <>
                        <span className="text-xs text-slate-300">Delete?</span>
                        <button
                          type="button"
                          className="rounded-md border border-red-400/60 px-2 py-1 text-xs font-semibold text-red-200 hover:bg-red-500/20"
                          onClick={() =>
                            deleteProject(p.id)
                              .then(load)
                              .catch((err) => setError(err.message))
                              .finally(() => setConfirm(null))
                          }
                        >
                          Delete
                        </button>
                        <button type="button" className={btn} onClick={() => setConfirm(null)}>
                          Keep
                        </button>
                      </>
                    ) : (
                      <>
                        <button type="button" className={btn} onClick={() => onOpen(p)}>
                          Open
                        </button>
                        <button
                          type="button"
                          className={btn}
                          onClick={() => onDuplicate(p).then(load).catch((err) => setError(err.message))}
                          title={p.forecast ? 'A copy for the next forecast period: the drawing and design are kept, the issue and valid times start empty' : 'A copy of this project'}
                        >
                          {p.forecast ? 'Next forecast' : 'Copy'}
                        </button>
                        {!p.forecast && onEdition && (
                          <button type="button" className={btn} onClick={() => onEdition(p)} title="The same design and words with today's data: what followed the day it was saved moves on to now, saved as a new project">
                            New edition
                          </button>
                        )}
                        <button type="button" className={btn} onClick={() => setConfirm(p.id)}>
                          Delete
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
          <Storage
            onRestored={() => {
              load();
              onRestored?.();
            }}
          />
        </div>
      </div>
    </div>
  );
}
