import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { setFrame, MAP } from '../../../studio/canvas';
import { camForBox, boxOfCam, frameToWorld, lonLatToFrame } from '../../../studio/projection.js';
import { createEditor } from '../../../studio/forecast/editor.js';
import { boxOfFeatures } from '../../../studio/forecast/geo.js';
import { newForecast, migrateForecast, isForecastTemplate, forecastTemplate, newFeature } from '../../../studio/forecast/model.js';
import { publishProblems } from '../../../studio/forecast/integrity.js';
import { loadReference, radarSiteFor } from '../../../studio/forecast/references.js';
import { remembered, remember } from '../../../studio/remember';
import { overBudget, referenceBytes, REFERENCE_BUDGET } from '../../../studio/budget';

// A reference layer that hasn't loaded in this long is given up on (and can be tried again).
const REF_TIMEOUT_MS = 45000;
const withTimeout = (p, ms) =>
  new Promise((resolve, reject) => {
    const id = setTimeout(() => reject(new Error("It didn't load in time. Try Refresh.")), ms);
    p.then(
      (v) => {
        clearTimeout(id);
        resolve(v);
      },
      (err) => {
        clearTimeout(id);
        reject(err);
      }
    );
  });

// The custom forecast workspace's state for Studio: the forecast document
// (kept in Studio's snapshot, so undo, redo and saved projects include it),
// the editor (tools, selection, drawing) and how pointer and keys reach it.
//
// active: the forecast studio is showing; template: its template id.
// redraw: draws the preview now (Studio's drawAt). brandName: the kit's name.
export default function useForecast({ active, template, canvasRef, redraw, brandName }) {
  const [doc, setDocState] = useState(null);
  const docRef = useRef(doc);
  docRef.current = doc;
  const stash = useRef({}); // template id -> the forecast left there this session
  const [, setTick] = useState(0);
  const [notice, setNotice] = useState(null);
  const [focus, setFocus] = useState(null); // { id } a feature whose words to type
  const [settings, setSettingsState] = useState(() => ({ category: null, smoothing: 2, detail: 1.5, ...remembered('ws.studio.fcDraw', {}) }));
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const setSettings = (patch) =>
    setSettingsState((s) => {
      const next = { ...s, ...patch };
      remember('ws.studio.fcDraw', { smoothing: next.smoothing, detail: next.detail });
      return next;
    });
  const redrawRef = useRef(redraw);
  redrawRef.current = redraw;

  // live (drags): drawn from docRef on the next frame, React state at most once a frame.
  const docRaf = useRef(0);
  const setDoc = (next, { live = false } = {}) => {
    docRef.current = next;
    if (live) {
      redrawRef.current && requestAnimationFrame(() => redrawRef.current?.());
      if (!docRaf.current)
        docRaf.current = requestAnimationFrame(() => {
          docRaf.current = 0;
          setDocState(docRef.current);
        });
      return;
    }
    if (docRaf.current) {
      cancelAnimationFrame(docRaf.current);
      docRaf.current = 0;
    }
    setDocState(next);
  };
  const update = (fn) => setDoc(fn(docRef.current));

  // The map area and camera this forecast is drawn with now (frame pixels).
  // target: a map panel of the composition showing this forecast ({ box, view }
  // in canvas pixels and lon/lat), when you draw on it; otherwise the
  // template's own map. Either way, shapes are stored in lon/lat.
  const target = useRef(null);
  const view = () => {
    if (target.current) {
      const t = target.current;
      return { M: { ...t.box }, cam: camForBox(t.view, t.box, 1) };
    }
    setFrame('forecast');
    const M = { x: MAP.x, y: MAP.y, w: MAP.w, h: MAP.h };
    return { M, cam: camForBox(docRef.current.view, M, 1) };
  };
  const setTarget = (t) => {
    target.current = t || null;
  };
  const raf = useRef(0);
  const editor = useMemo(
    () =>
      createEditor({
        getDoc: () => docRef.current,
        setDoc,
        view,
        pxPerCss: () => {
          const c = canvasRef.current;
          const r = c?.getBoundingClientRect();
          return c && r?.width ? c.width / r.width : 1;
        },
        redraw: () => {
          if (raf.current) return;
          raf.current = requestAnimationFrame(() => {
            raf.current = 0;
            redrawRef.current?.();
          });
        },
        changed: () => setTick((n) => n + 1),
        settings: () => settingsRef.current,
        notify: (text) => {
          setNotice(text);
          clearTimeout(notifyTimer.current);
          notifyTimer.current = setTimeout(() => setNotice(null), 6000);
        },
        placed: (f) => setFocus({ id: f.id, at: Date.now() }),
      }),
    [] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const notifyTimer = useRef(0);

  // A forecast template picked: its document (the one left there this session, or a new one).
  useEffect(() => {
    if (!active || !isForecastTemplate(template)) return;
    const d = docRef.current;
    if (d && d.kind === template) return;
    if (d) stash.current[d.kind] = d;
    const next = stash.current[template] || newForecast(template);
    setDoc(next);
    editor.state.sel = null;
    editor.state.draft = null;
    editor.setTool(forecastTemplate(template).tool === 'temp' ? 'temp' : 'select');
  }, [active, template]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keys: the editor's shortcuts, ahead of Studio's (so Ctrl+Z takes back a
  // point while drawing instead of undoing the last finished change).
  useEffect(() => {
    if (!active) return undefined;
    const onKey = (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;
      if (!docRef.current) return;
      if (editor.key(e)) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [active, editor]);

  // Pointers on the preview (frame pixels), for Studio's handlers.
  const pointers = useRef(new Map());

  // The camera as Studio's framing sees it ({ cx, cy, k } in this shape), and setting it.
  const cam = () => view().cam;
  const setCam = (c) => {
    const { M } = view();
    const k = Math.max(2, Math.min(60000, c.k));
    update((d) => ({ ...d, view: boxOfCam({ ...c, k }, M) }));
  };
  // Zoom by f keeping the place under pt (frame pixels) where it is.
  const zoomAt = (pt, f) => {
    const { M, cam: c } = view();
    const k = Math.max(2, Math.min(60000, c.k * f));
    const w = frameToWorld(pt, c, M);
    setCam({ k, cx: w[0] - (pt[0] - M.x - M.w / 2) / k, cy: w[1] + (pt[1] - M.y - M.h / 2) / k });
  };
  const zoomTo = (box) => update((d) => ({ ...d, view: box }));
  const zoomToFeatures = (features) => {
    const b = boxOfFeatures(features);
    if (b) zoomTo(b);
  };

  const load = (st) => {
    const d = migrateForecast(st);
    if (!d) return;
    setDoc(d);
    editor.state.sel = null;
    editor.state.draft = null;
    setTick((n) => n + 1);
  };
  const reset = () => {
    if (!isForecastTemplate(template)) return;
    stash.current = {};
    setDoc(newForecast(template));
    editor.state.sel = null;
    editor.state.draft = null;
    editor.setTool('select');
  };

  // Official reference layers: loaded when turned on, never needed to draw a
  // forecast. Kept for the session within a memory budget (each radar scan is
  // several MB, one per radar the map has been near): the layers on now are
  // always kept, others let go oldest first.
  const refCache = useRef(new Map()); // key -> data (least recently used first)
  const refGenNow = useRef(0); // Refresh: what was loading before it is set aside
  const [refTick, setRefTick] = useState(0);
  const [refStatus, setRefStatus] = useState({}); // id -> 'loading' | error text
  const [refGen, setRefGen] = useState(0); // Refresh
  const refKey = (r, d) => (r.id === 'radar' ? `radar|${radarSiteFor(d.view)?.id || ''}` : r.id);
  const stillWanted = (r, key) => {
    const d = docRef.current;
    return !!d && d.refs.some((x) => x.id === r.id && x.on) && refKey(r, d) === key;
  };
  const wantKey = active && doc ? doc.refs.filter((r) => r.on).map((r) => refKey(r, doc)).join(',') : '';
  useEffect(() => {
    if (!wantKey) return;
    const d = docRef.current;
    const gen = refGenNow.current;
    const cache = refCache.current;
    const want = new Set(wantKey.split(','));
    for (const r of d.refs.filter((x) => x.on)) {
      const key = refKey(r, d);
      if (cache.has(key)) {
        const v = cache.get(key);
        cache.delete(key); // most recently used: to the end
        cache.set(key, v);
        if (v) setRefStatus((st) => (st[r.id] ? { ...st, [r.id]: null } : st)); // (the radar back to one already loaded)
        continue;
      }
      cache.set(key, null); // asked
      setRefStatus((st) => ({ ...st, [r.id]: 'loading' }));
      withTimeout(loadReference(r.id, { view: d.view }), REF_TIMEOUT_MS)
        .then((data) => {
          if (gen !== refGenNow.current) return; // refreshed meanwhile: the newer load counts
          cache.set(key, data);
          for (const k of overBudget([...cache].filter(([, v]) => v), { keep: want, budget: REFERENCE_BUDGET, sizeOf: referenceBytes })) cache.delete(k);
          if (stillWanted(r, key)) setRefStatus((st) => ({ ...st, [r.id]: null }));
          setRefTick((n) => n + 1);
        })
        .catch((err) => {
          if (gen !== refGenNow.current) return;
          cache.delete(key);
          // (Not for a radar the map has moved away from: its own status is the one shown.)
          if (stillWanted(r, key)) setRefStatus((st) => ({ ...st, [r.id]: err.message || "It couldn't be loaded." }));
        });
    }
  }, [wantKey, refGen]); // eslint-disable-line react-hooks/exhaustive-deps
  const refData = useMemo(() => (wantKey ? wantKey.split(',').map((k) => refCache.current.get(k)).filter(Boolean) : []), [wantKey, refTick]);
  // Newer versions of the layers that are on (live products change through the day).
  const refreshRefs = () => {
    refGenNow.current += 1;
    refCache.current.clear();
    setRefStatus({});
    setRefTick((n) => n + 1);
    setRefGen((n) => n + 1);
  };

  // The checklist follows the forecast without holding up drawing.
  const checkedDoc = useDeferredValue(doc);
  const problems = useMemo(() => (checkedDoc ? publishProblems(checkedDoc, { brandName }) : { errors: [], warnings: [] }), [checkedDoc, brandName]);
  // Development only: the end-to-end tests read and drive the forecast through this.
  if ((import.meta.env.DEV || import.meta.env.VITE_E2E) && typeof window !== 'undefined') window.__fx = { getDoc: () => docRef.current, setDoc, view, editor, settings: () => settingsRef.current, setSettings, refData, refStatus, lib: { newFeature, lonLatToFrame } };
  return {
    doc,
    getDoc: () => docRef.current,
    setDoc,
    update,
    editor,
    tool: editor.state.tool,
    sel: editor.state.sel,
    settings,
    setSettings,
    notice,
    setNotice,
    focus,
    setFocus,
    pointers: pointers.current,
    cam,
    setCam,
    zoomAt,
    zoomTo,
    zoomToFeatures,
    view,
    setTarget,
    load,
    reset,
    problems,
    refData,
    refStatus,
    refreshRefs,
  };
}
