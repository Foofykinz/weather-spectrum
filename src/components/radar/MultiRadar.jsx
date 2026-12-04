import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { ArrowLeft, Zap, Play, ChevronDown, AlertTriangle, Shield, Image as ImageIcon } from 'lucide-react';
import RadarMap from './RadarMap';
import RadarLegend from './RadarLegend';
import ProductMenu from './ProductMenu';
import GlmStatus from './GlmStatus';
import WarningsStatus from './WarningsStatus';
import LoopControls from './LoopControls';
import LayoutSwitch from './LayoutSwitch';
import { useWarningsHistory } from '../../radar/useWarningsHistory';
import { RADAR_PRODUCTS, getProduct, productGroups, LEVEL3_TILTS, menuProductId } from '../../radar/products';
import { STATIONS } from '../../radar/stations';
import { useRadarFrame, freshnessOf } from '../../radar/useRadarFrame';
import { useRefPalette } from '../../radar/palettes';
import { snapshotMap } from '../../radar/snapshot';
import PostMaker from './PostMaker';

// Multi-panel radar: 2 or 4 synchronized maps. Each panel picks its own
// product and tilt; the radar station, map position, lightning and the loop
// timeline are shared. Level III panels (decoded in the browser) stay on
// their latest scan during a loop.

export const PANEL_DEFAULTS = ['site-reflectivity', 'site-velocity', 'site-cc', 'site-zdr'];
const PANEL_KEYS = ['product', 'p2', 'p3', 'p4'];
const TILT_KEYS = ['tilt', 't2', 't3', 't4'];
const SITE_PRODUCTS = RADAR_PRODUCTS.filter((p) => p.scope === 'site');
const LOOP_FRAMES = 10;
const FRAME_MS = 700;
const LAST_FRAME_HOLD = 3;
const LOOP_TOLERANCE_MS = 90 * 1000;

const zulu = (d) => `${String(d.getUTCHours()).padStart(2, '0')}${String(d.getUTCMinutes()).padStart(2, '0')}Z`;
const dot = { live: 'bg-emerald-400', delayed: 'bg-amber-400', stale: 'bg-red-500', unknown: 'bg-slate-500' };

// Drawing size for browser-decoded scans: enough pixels for this panel only
// (keeps memory down when four panels are open on a phone).
function useDrawSize(ref) {
  const [size, setSize] = useState(1024);
  useEffect(() => {
    if (!ref.current) return undefined;
    const measure = () => {
      const r = ref.current.getBoundingClientRect();
      const px = Math.max(r.width, r.height) * Math.min(window.devicePixelRatio || 1, 2) * 1.2;
      setSize(Math.max(768, Math.min(2048, Math.round(px / 256) * 256)));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}

function RadarPanel({ index, product, tilt, station, onPick, onSelectStation, shared, loop, mapRef, report }) {
  const box = useRef(null);
  const drawSize = useDrawSize(box);
  const tiltKey = product.tiltLetter ? tilt || 'N0' : undefined;
  const frame = useRadarFrame(product, product.scope === 'site' ? station : null, tiltKey, drawSize);
  const groups = useMemo(() => productGroups().map(([g, list]) => [g, list.filter((p) => p.scope === 'site')]).filter(([, l]) => l.length), []);

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);
  const dropRef = useRef(null);
  useEffect(() => {
    if (!menuOpen) return undefined;
    // Close on a press outside the menu (the tilt pop-out lives in <body>, so ignore menus there too).
    const down = (e) => {
      if (!menuRef.current?.contains(e.target) && !dropRef.current?.contains(e.target) && !e.target.closest?.('[role="menu"]')) setMenuOpen(false);
    };
    document.addEventListener('pointerdown', down, true);
    return () => document.removeEventListener('pointerdown', down, true);
  }, [menuOpen]);

  const looping = loop && loop.specs;
  const shownTime = looping ? loop.times[loop.index] : frame.validTime;
  const f = freshnessOf(product, frame.validTime, shared.now);
  const elev = frame.details?.elevation ? `${frame.details.elevation}°` : product.elevation;
  report({ time: frame.status === 'ok' ? shownTime : null, frame: frame.status === 'ok' ? frame : null }); // for a post

  return (
    <div ref={box} className="ws-multi-panel relative min-h-0 min-w-0 overflow-hidden bg-[#0b0f17]">
      <RadarMap
        product={product}
        layer={frame.status === 'ok' ? frame.layer : null}
        details={frame.status === 'ok' ? frame.details : null}
        opacity={shared.opacity}
        initialView={shared.initialView}
        onViewChange={shared.onViewChange}
        showStations
        station={station}
        onSelectStation={onSelectStation}
        onTileErrors={() => {}}
        onBasemapError={() => {}}
        lightning={shared.lightningOn}
        onLightningStatus={index === 0 ? shared.onLightningStatus : undefined}
        warnings={shared.warningsOn}
        watches={shared.watchesOn}
        warningsFrame={shared.warningsFrame}
        onWarningsStatus={index === 0 ? shared.onWarningsStatus : undefined}
        animation={looping ? { specs: loop.specs, index: loop.index, onLoaded: loop.onLoaded, holdUntilLoaded: true } : null}
        syncGroup={shared.syncGroup}
        primary={index === 0}
        splitBasemap={false}
        basemap={shared.basemap}
        keepInitialView={shared.keepInitialView}
        mapRef={mapRef}
      />

      <div className="pointer-events-none absolute top-0 left-0 right-0 z-[1000] p-1.5 flex flex-col items-start gap-1">
        <div ref={menuRef} className="pointer-events-auto relative max-w-full">
          <button
            type="button"
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              setMenuOpen((o) => (o ? false : { left: r.left, top: r.bottom + 4 }));
            }}
            aria-expanded={!!menuOpen}
            aria-label={`Panel ${index + 1} product`}
            className="ws-glass flex max-w-[11rem] sm:max-w-[15rem] items-center gap-1 rounded-md border border-slate-700/80 bg-slate-900/90 backdrop-blur px-2 py-1 text-xs font-semibold text-slate-100 shadow-lg hover:bg-slate-800"
          >
            <span className="truncate">{getProduct(menuProductId(product.id)).name}</span>
            <ChevronDown className="w-3.5 h-3.5 shrink-0 text-slate-400" aria-hidden />
          </button>
          {menuOpen &&
            createPortal(
            <div
              ref={dropRef}
              style={{ left: Math.min(menuOpen.left, window.innerWidth - 264), top: menuOpen.top, maxHeight: window.innerHeight - menuOpen.top - 8 }}
              className="fixed z-[2000] w-64 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-lg border border-slate-700 bg-slate-900 shadow-2xl text-sm text-slate-200 pb-1">
              <ProductMenu
                groups={groups}
                productId={product.id}
                tiltParam={tiltKey}
                station={station}
                showDetails={false}
                onPick={(id, t) => {
                  setMenuOpen(false);
                  onPick(id, t);
                }}
              />
            </div>,
            document.body
          )}
        </div>
        <div className="ws-glass pointer-events-auto rounded-md border border-slate-700/80 bg-slate-900/90 backdrop-blur px-2 py-1 text-[11px] leading-tight shadow-lg tabular-nums">
          {frame.status === 'ok' && shownTime ? (
            <span className="flex items-center gap-1.5 text-slate-200">
              <span className={`inline-block w-1.5 h-1.5 rounded-full ${dot[looping ? 'unknown' : f.level]}`} aria-hidden />
              {zulu(shownTime)}
              {!looping && <span className="text-slate-400">· {Math.max(0, Math.floor(f.ageMin))} min</span>}
              {elev && <span className="text-slate-400">· {elev}</span>}
            </span>
          ) : frame.status === 'error' ? (
            <span className="text-red-300">{frame.error?.code === 'NO_DATA' ? `Not available for ${station?.icao}` : 'Unavailable'}</span>
          ) : (
            <span className="text-slate-400">Loading…</span>
          )}
          {loop && !looping && frame.status === 'ok' && <span className="block text-amber-300">Latest scan, not animated</span>}
        </div>
      </div>

      <div className="pointer-events-none absolute left-1.5 right-12 bottom-6 z-[1000] sm:right-auto sm:w-72">
        <div className="pointer-events-auto">
          <RadarLegend product={product} frame={frame} compact />
        </div>
      </div>
    </div>
  );
}

export default function MultiRadar({ layout, params, updateParams, station, onSelectStation, onLayout, initialView, onViewChange, opacity, basemap = 'dark', now, keepInitialView = false }) {
  const panels = PANEL_KEYS.slice(0, layout).map((k, i) => {
    const p = getProduct(params.get(k) || PANEL_DEFAULTS[i]);
    return p.scope === 'site' ? p : getProduct(PANEL_DEFAULTS[i]); // panels are single-radar views
  });
  const tilts = TILT_KEYS.slice(0, layout).map((k) => (LEVEL3_TILTS.includes(params.get(k)) ? params.get(k) : 'N0'));
  const lightningOn = params.get('ltg') === '1';
  const [lightningStatus, setLightningStatus] = useState(null);
  const warningsOn = params.get('warn') !== '0';
  const watchesOn = params.get('watch') !== '0';
  const alertsOn = warningsOn || watchesOn;
  const [warningsStatus, setWarningsStatus] = useState(null);
  const syncGroup = useMemo(() => ({ maps: new Set(), syncing: false }), []);

  // ---- synchronized loop
  const [anim, setAnim] = useState(null); // { ref: [Date], perPanel: [{ times, specs } | null], index, playing, loaded, hold }
  const [loopError, setLoopError] = useState(null);
  const req = useRef(null);
  const warningsAtTime = useWarningsHistory(anim?.ref, alertsOn && !!anim);
  const panelKey = panels.map((p) => p.id).join(',');
  const stopLoop = useCallback(() => {
    req.current?.abort();
    setAnim(null);
  }, []);
  const palette = useRefPalette(); // a color table change ends the loop (drawn in the old colors)
  useEffect(() => stopLoop, [panelKey, station?.id, layout, palette, stopLoop]);

  const startLoop = async () => {
    req.current?.abort();
    const c = new AbortController();
    req.current = c;
    setLoopError(null);
    try {
      const perPanel = await Promise.all(
        panels.map(async (p) => {
          if (!p.frames) return null;
          const times = await p.frames(station, LOOP_FRAMES, c.signal);
          return times.length ? { times, specs: times.map((t) => p.layer(station, t)) } : null;
        })
      );
      if (c.signal.aborted) return;
      const ref = perPanel.find(Boolean)?.times;
      if (!ref || ref.length < 2) throw new Error('No panel in this view can be animated.');
      // Starts on the newest frame and plays once every panel's frames are in.
      setAnim({ ref, perPanel, index: ref.length - 1, playing: true, loaded: {}, hold: 0 });
    } catch (err) {
      if (err.name !== 'AbortError') setLoopError(err.message);
    }
  };

  useEffect(() => {
    if (!anim?.playing) return undefined;
    const id = setInterval(() => {
      setAnim((a) => {
        if (!a?.playing) return a;
        const whole = a.perPanel.every((pp, i) => !pp || (a.loaded[i] || 0) >= pp.specs.length);
        if (!whole) return a.index === a.ref.length - 1 ? a : { ...a, index: a.ref.length - 1 }; // still downloading
        if (a.index < a.ref.length - 1) return { ...a, index: a.index + 1 };
        if (a.hold < LAST_FRAME_HOLD) return { ...a, hold: a.hold + 1 };
        return { ...a, index: 0, hold: 0 };
      });
    }, FRAME_MS);
    return () => clearInterval(id);
  }, [anim?.playing]);
  const onLoaded = useCallback((i, n) => setAnim((a) => (a ? { ...a, loaded: { ...a.loaded, [i]: Math.max(a.loaded[i] || 0, n) } } : a)), []);

  // Frames downloaded, for the progress counter: the slowest animated panel, in frames of the shared loop.
  const loadedFrames = (a) =>
    Math.min(a.ref.length, ...a.perPanel.map((pp, i) => (pp ? Math.floor(((a.loaded[i] || 0) * a.ref.length) / pp.specs.length) : a.ref.length)));

  // Each animated panel shows its newest frame at or before the shared time.
  const loopFor = (i) => {
    if (!anim) return null;
    const pp = anim.perPanel[i];
    if (!pp) return {}; // panel present in the loop but not animated
    const t = anim.ref[anim.index].getTime() + LOOP_TOLERANCE_MS;
    let idx = 0;
    pp.times.forEach((d, j) => {
      if (d.getTime() <= t) idx = j;
    });
    return { specs: pp.specs, times: pp.times, index: idx, onLoaded: (n) => onLoaded(i, n) };
  };

  // ---- Post: every panel side by side (or 2 x 2) in one picture or video.
  const mapRefs = useRef(PANEL_KEYS.map(() => ({ current: null })));
  const panelNow = useRef([]); // each panel's { time, frame } as shown
  const animRef = useRef(null);
  animRef.current = anim;
  const [post, setPost] = useState(null); // { busy } | { error } | { snap, base }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const postAlerts = (map) => {
    const ws = alertsOn ? map?._wsWarnings : null;
    return ws ? { ...ws, warnings: warningsOn ? ws.warnings || [] : [], watches: watchesOn ? ws.watches || [] : [], zones: [] } : null;
  };
  const snapAll = async (scale) => {
    const maps = panels.map((_, i) => mapRefs.current[i].current);
    if (maps.some((m) => !m)) throw new Error('The radar panels are still loading.');
    const snaps = [];
    for (const m of maps) snaps.push(await snapshotMap(m, scale));
    return { maps, snaps };
  };
  const openPost = async () => {
    setAnim((a) => (a ? { ...a, playing: false } : a));
    setPost({ busy: true });
    try {
      await sleep(400); // a paused loop's frame settles
      const { maps, snaps } = await snapAll();
      const panes = panels.map((p, i) => ({ snap: snaps[i], product: p, time: panelNow.current[i]?.time || null, frame: panelNow.current[i]?.frame || null }));
      const first = panes.find((p) => p.time);
      if (!first) throw new Error('No panel has a scan yet.');
      setPost({ snap: snaps[0], base: { product: first.product, station, time: first.time, past: false, frame: first.frame, alerts: postAlerts(maps[0]), panes } });
    } catch (err) {
      setPost({ error: err.message || 'The panels could not be copied.' });
    }
  };
  // Video: the shared loop, scan by scan, every panel copied at each step.
  const makeVideoFrames = async (onProgress) => {
    let a = animRef.current;
    if (!a) {
      onProgress('Loading scans...');
      const perPanel = await Promise.all(
        panels.map(async (p) => {
          if (!p.frames) return null;
          const times = await p.frames(station, LOOP_FRAMES);
          return times.length ? { times, specs: times.map((t) => p.layer(station, t)) } : null;
        })
      );
      const ref = perPanel.find(Boolean)?.times;
      if (!ref || ref.length < 2) throw new Error('No panel in this view has a loop to make a video from.');
      a = { ref, perPanel, index: ref.length - 1, playing: false, loaded: {}, hold: 0 };
      setAnim(a);
    } else setAnim((x) => ({ ...x, playing: false }));
    const wait = async (ok, ms) => {
      for (let t = 0; t < ms && !ok(); t += 100) await sleep(100);
    };
    onProgress('Loading scans...');
    await wait(() => {
      const c = animRef.current;
      return c && c.perPanel.every((pp, i) => !pp || (c.loaded[i] || 0) >= pp.specs.length);
    }, 90000);
    const box = mapRefs.current[0].current?.getContainer().getBoundingClientRect();
    const scale = box ? Math.min(2, Math.max(1, 1200 / Math.min(box.height, box.width))) : 2;
    const out = [];
    const n = a.ref.length;
    for (let k = 0; k < n; k++) {
      onProgress(`Drawing scan ${k + 1}/${n}`);
      setAnim((x) => ({ ...x, index: k, playing: false, hold: 0 }));
      const t = a.ref[k].getTime();
      await wait(() => animRef.current?.index === k, 3000);
      await wait(() => {
        const w = mapRefs.current[0].current?._wsWarnings;
        return !alertsOn || (w && !w.loading && w.at?.getTime?.() === t);
      }, 15000);
      await sleep(500); // the frame fades in
      const { maps, snaps } = await snapAll(scale);
      const panes = panels.map((p, i) => ({ snap: snaps[i], product: p, time: panelNow.current[i]?.time || a.ref[k], frame: panelNow.current[i]?.frame || null }));
      out.push({ snap: snaps[0], panes, time: a.ref[k], alerts: postAlerts(maps[0]) });
    }
    return out;
  };

  const shared = { now, opacity, basemap, initialView, onViewChange, lightningOn, onLightningStatus: setLightningStatus, warningsOn, watchesOn, onWarningsStatus: setWarningsStatus, warningsFrame: anim ? warningsAtTime(anim.ref[anim.index]) : undefined, syncGroup, keepInitialView };
  const pickPanel = (i, id, t) => updateParams({ [PANEL_KEYS[i]]: id, [TILT_KEYS[i]]: t });
  const canLoop = panels.some((p) => p.frames);

  return (
    <div className="fixed inset-0 z-[55] flex flex-col bg-[#0b0f17] text-slate-200">
      <div className="ws-no-scrollbar flex items-center gap-1.5 overflow-x-auto border-b border-white/10 bg-slate-900/95 px-2 py-1.5">
        <Link to="/" aria-label="Weather Spectrum home" className="flex items-center gap-1 rounded-md border border-slate-700/80 px-2 py-1.5 text-xs font-semibold hover:bg-slate-800">
          <ArrowLeft className="w-4 h-4" />
        </Link>
        <LayoutSwitch layout={layout} onChange={onLayout} />
        <select
          value={station?.id || ''}
          onChange={(e) => onSelectStation(e.target.value)}
          aria-label="Radar station"
          className="min-w-0 max-w-[9rem] sm:max-w-[14rem] rounded-md border border-slate-700/80 bg-slate-900 px-1.5 py-1.5 text-xs text-slate-100"
        >
          {STATIONS.map((s) => (
            <option key={s.id} value={s.id}>
              {s.icao} · {s.name}, {s.state}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => updateParams({ ltg: lightningOn ? null : '1' })}
          aria-pressed={lightningOn}
          title="Lightning (GOES GLM satellite flashes)"
          className={`flex items-center gap-1 whitespace-nowrap rounded-md border px-2 py-1.5 text-xs font-semibold ${lightningOn ? 'ws-glass-active border-sky-400/70 bg-sky-400/15 text-sky-200' : 'border-slate-700/80 hover:bg-slate-800'}`}
        >
          <Zap className="w-4 h-4" />
          <span className="hidden sm:inline">Lightning</span>
        </button>
        <button
          type="button"
          onClick={() => updateParams({ warn: warningsOn ? '0' : null })}
          aria-pressed={warningsOn}
          title="NWS warning polygons (tornado, severe thunderstorm, flash flood and more)"
          className={`flex items-center gap-1 whitespace-nowrap rounded-md border px-2 py-1.5 text-xs font-semibold ${warningsOn ? 'ws-glass-active border-sky-400/70 bg-sky-400/15 text-sky-200' : 'border-slate-700/80 hover:bg-slate-800'}`}
        >
          <AlertTriangle className="w-4 h-4" />
          <span className="hidden sm:inline">Warnings</span>
        </button>
        <button
          type="button"
          onClick={() => updateParams({ watch: watchesOn ? '0' : null })}
          aria-pressed={watchesOn}
          title="Tornado and severe thunderstorm watches"
          className={`flex items-center gap-1 whitespace-nowrap rounded-md border px-2 py-1.5 text-xs font-semibold ${watchesOn ? 'ws-glass-active border-sky-400/70 bg-sky-400/15 text-sky-200' : 'border-slate-700/80 hover:bg-slate-800'}`}
        >
          <Shield className="w-4 h-4" />
          <span className="hidden sm:inline">Watches</span>
        </button>
        <button
          type="button"
          onClick={openPost}
          disabled={post?.busy}
          title="Make a post with every panel side by side"
          className="flex items-center gap-1 whitespace-nowrap rounded-md border border-slate-700/80 px-2 py-1.5 text-xs font-semibold hover:bg-slate-800 disabled:opacity-40"
        >
          <ImageIcon className="w-4 h-4" />
          <span className="hidden sm:inline">{post?.busy ? 'Preparing...' : 'Post'}</span>
        </button>
        {canLoop && !anim && (
          <button type="button" onClick={startLoop} title="Play the last 10 scans in all panels" className="flex items-center gap-1 whitespace-nowrap rounded-md border border-slate-700/80 px-2 py-1.5 text-xs font-semibold hover:bg-slate-800">
            <Play className="w-4 h-4" />
            <span className="hidden sm:inline">Loop</span>
          </button>
        )}
      </div>

      <div className={`grid flex-1 min-h-0 gap-px bg-slate-700 ${layout === 4 ? 'grid-cols-2 grid-rows-2' : 'grid-rows-2 md:grid-rows-1 md:grid-cols-2'}`}>
        {panels.map((p, i) => (
          <RadarPanel
            key={i}
            index={i}
            product={p}
            tilt={tilts[i]}
            station={station}
            onPick={(id, t) => pickPanel(i, id, t)}
            onSelectStation={onSelectStation}
            shared={shared}
            loop={loopFor(i)}
            mapRef={mapRefs.current[i]}
            report={(r) => (panelNow.current[i] = r)}
          />
        ))}
      </div>

      {/* Loop and lightning status sit in a strip under the panels instead of over them. */}
      {post?.snap && <PostMaker snap={post.snap} base={post.base} makeVideoFrames={makeVideoFrames} onClose={() => setPost(null)} />}
      {(anim || loopError || post?.error || lightningOn || alertsOn) && (
        <div className="flex flex-col gap-1.5 border-t border-white/10 bg-slate-950 p-1.5 sm:flex-row sm:items-start">
          {anim && (
            <div className="sm:flex-1 sm:max-w-xl">
              <LoopControls
                anim={{ times: anim.ref, index: anim.index, playing: anim.playing, loaded: loadedFrames(anim) }}
                onToggle={() => setAnim((a) => ({ ...a, playing: !a.playing }))}
                onScrub={(i) => setAnim((a) => ({ ...a, index: i, playing: false, hold: 0 }))}
                onLive={stopLoop}
              />
            </div>
          )}
          {post?.error && <p className="rounded-lg border border-amber-700/60 bg-slate-900/90 px-3 py-1.5 text-xs text-amber-300">Post: {post.error}</p>}
          {loopError && !anim && <p className="rounded-lg border border-amber-700/60 bg-slate-900/90 px-3 py-1.5 text-xs text-amber-300">Loop unavailable: {loopError}</p>}
          {alertsOn && (
            <div className="sm:w-80">
              <WarningsStatus status={warningsStatus} now={now} compact />
            </div>
          )}
          {lightningOn && (
            <div className="sm:w-80">
              <GlmStatus status={lightningStatus} now={now} compact />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export { SITE_PRODUCTS };
