import React, { useEffect, useState } from 'react';
import { listProjects, deleteProject } from '../../studio/projects';

const when = (ms) => new Date(ms).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

// "My projects": every saved project in this browser, newest first.
export default function ProjectsPanel({ currentId, onOpen, onDuplicate, onNew, onClose }) {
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
                          onClick={() => onDuplicate(p).then(load)}
                          title={p.state?.forecast ? 'A copy for the next forecast period: the drawing and design are kept, the issue and valid times start empty' : 'A copy of this project'}
                        >
                          {p.state?.forecast ? 'Next forecast' : 'Copy'}
                        </button>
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
        </div>
      </div>
    </div>
  );
}
