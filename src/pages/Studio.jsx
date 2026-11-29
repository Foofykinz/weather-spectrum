import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FIRST_YEAR, loadTornadoWarnings } from '../warnings/history';
import { W, H, stamp, MONTHS, BACKDROPS, DEFAULT_BACKDROP, SAFE_BOTTOM, SAFE_RIGHT, loadCities, setStyle, setFrame, tilesSettled, siteLogoImage, setMapLabels, DEFAULT_STYLE } from '../studio/canvas';
import { FONTS, loadFont } from '../radar/post';
import { buildLiveNow, buildLiveOne, warningTime } from '../studio/live';
import { fetchLiveWarnings, loadShapes } from '../radar/providers/warnings';
import { fetchOutlook } from '../broadcast/spc';
import { buildOutlook } from '../studio/outlook';
import { buildReports, loadStormReports, stormDay } from '../studio/reports';
import { buildOnThisDay } from '../studio/history';
import { historyOn, buildEpisodeDay, buildLandfall } from '../studio/weatherHistory';
import { drawCaptions, CAPTION_Y } from '../studio/captions';
import { loadTornadoDays, latestTrackDay } from '../studio/tornadoTracks';
import { buildTracksReel } from '../studio/tracksReel';
import { paced } from '../studio/pacing';
import { drawThumbnail, TW, TH } from '../studio/thumbnail';
import {
  loadSevere, buildSeverePost, loadRain, buildRainPost, RAIN_PERIODS, loadFlood, buildFloodPost, loadSnow, buildSnowPost, SNOW_KINDS, loadTemps, buildTempsPost,
} from '../studio/posts';
import {
  buildTracksBriefing, loadAlerts, alertShapes, buildAlertsBriefing, loadThreat, buildThreatBriefing, THREATS, loadSatellite, buildSatelliteBriefing, SAT_REGIONS, hitCallout, lonLatAt,
} from '../studio/briefing';
import { buildTopThree } from '../studio/topThree';
import { buildBusiestDay } from '../studio/busiestDay';
import { buildMonthRisk, buildSeasonSweep, HAZARDS } from '../studio/climo';
import { buildYearVsYear } from '../studio/yearVsYear';
import SUMMARY from '../seo/climatology-summary.json';
import { recordAnimation, renderMp4 } from '../studio/record';
import { useBrand, postTheme } from '../brand/brand';
import BrandPanel from '../components/BrandPanel';
import { saveFile, savedMessage, isPhone } from '../utils/saveFile';

// Private video studio: data-driven vertical shorts (1080 x 1920) with a timed
// voiceover script. Not linked anywhere and kept out of search engines
// (seo/meta.js, robots.txt); lock it with Cloudflare Access.
//
// Templates (src/studio). Live: Warnings right now, One warning, Severe risk
// outlook, Storm reports. Content: On this day, Top 3 tornado-warned states,
// Busiest tornado warning day, Where tornadoes happen in a month, Season month
// by month, This year vs last year.

const TEMPLATES = [
  { id: 'live', label: 'Warnings right now', uses: 'live', group: 'live' },
  { id: 'liveOne', label: 'One warning', uses: 'live', group: 'live' },
  { id: 'outlook', label: 'Severe risk outlook', uses: 'outlook', group: 'live' },
  { id: 'reports', label: 'Storm reports', uses: 'reports', group: 'live' },
  { id: 'onthisday', label: 'This day in weather history', uses: 'history', group: 'content' },
  { id: 'tracksReel', label: 'Tornado tracks', uses: 'tracks', group: 'content' },
  { id: 'top3', label: 'Top 3 tornado-warned states', uses: 'period', group: 'content' },
  { id: 'busiest', label: 'Busiest tornado warning day', uses: 'period', group: 'content' },
  { id: 'month', label: 'Where they happen in a month', uses: 'climo-month', group: 'content' },
  { id: 'sweep', label: 'Season month by month', uses: 'climo', group: 'content' },
  { id: 'yoy', label: 'This year vs last year', uses: 'yoy', group: 'content' },
  { id: 'bAlerts', label: 'Warnings & advisories', uses: 'post', group: 'posts', briefing: true },
  { id: 'bThreat', label: 'Severe threat', uses: 'post', group: 'posts', briefing: true },
  { id: 'bSat', label: 'Satellite', uses: 'post', group: 'posts', briefing: true },
  { id: 'bTracks', label: 'Tornado tracks', uses: 'post', group: 'posts', briefing: true },
  { id: 'pSevere', label: 'Severe risk', uses: 'post', group: 'posts' },
  { id: 'pRain', label: 'Rain totals', uses: 'post', group: 'posts' },
  { id: 'pFlood', label: 'Flooding rain risk', uses: 'post', group: 'posts' },
  { id: 'pSnow', label: 'Snow and ice chances', uses: 'post', group: 'posts' },
  { id: 'pTemps', label: 'Highs and lows', uses: 'post', group: 'posts' },
];
const NO_ITEMS = [];
// Days each forecast post offers.
const POST_DAYS = { pSevere: 8, pFlood: 5, pSnow: 3 };
const GROUPS = [
  { id: 'live', label: 'Live' },
  { id: 'content', label: 'Content' },
  { id: 'posts', label: 'Posts' },
];
const SIZES = [
  { label: 'Small', title: 0.85, text: 0.9 },
  { label: 'Medium', title: 1, text: 1 },
  { label: 'Large', title: 1.15, text: 1.1 },
];

// Remembered in this browser: design settings only, never wording.
const remembered = (key, fallback) => {
  try {
    const v = JSON.parse(localStorage.getItem(key) || 'null');
    return v ?? fallback;
  } catch {
    return fallback;
  }
};
const remember = (key, v) => {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    // not remembered
  }
};
// "Warnings right now" leaves out river flood and marine warnings, which can
// run for days and would crowd out the storms.
const LIVE_SKIP = new Set(['Flood Warning', 'Special Marine Warning']);

const climCache = new Map();
const loadClim = (hazard) => {
  if (!climCache.has(hazard))
    climCache.set(
      hazard,
      fetch(`/data/climatology/${hazard}.json`).then((r) => {
        if (!r.ok) throw new Error(`Climatology returned ${r.status}`);
        return r.json();
      })
    );
  return climCache.get(hazard);
};

let statesPromise = null;
const loadStates = () =>
  (statesPromise ||= fetch('/data/states.json').then((r) => {
    if (!r.ok) throw new Error(`State outlines returned ${r.status}`);
    return r.json();
  }));

export default function Studio() {
  const now = useMemo(() => new Date(), []);
  const [template, setTemplateState] = useState(() => {
    const t = remembered('ws.studio.template', 'top3');
    return TEMPLATES.some((x) => x.id === t) ? t : 'top3';
  });
  const setTemplate = (t) => {
    setTemplateState(t);
    remember('ws.studio.template', t);
    remember(`ws.studio.last.${TEMPLATES.find((x) => x.id === t).group}`, t);
  };
  // YouTube thumbnail (a Posts item): made from one of the videos, so the
  // template stays that video while the Posts tab is shown.
  const [thumbMode, setThumbMode] = useState(false);
  const tplGroup = TEMPLATES.find((x) => x.id === template).group;
  const group = thumbMode ? 'posts' : tplGroup;
  const [style, setStyleState] = useState(() => ({ ...DEFAULT_STYLE, ...remembered('ws.studio.style', {}) }));
  const setTextStyle = (patch) =>
    setStyleState((st) => {
      const next = { ...st, ...patch };
      remember('ws.studio.style', next);
      return next;
    });
  const fontDef = FONTS.find((f) => f.id === style.font) || FONTS[0];
  const [fontReady, setFontReady] = useState(false);
  useEffect(() => {
    let alive = true;
    setFontReady(false);
    loadFont(fontDef)
      .catch(() => false)
      .then(() => alive && setFontReady(true));
    return () => {
      alive = false;
    };
  }, [fontDef]);
  const [backdrop, setBackdropState] = useState(() => {
    try {
      return BACKDROPS[localStorage.getItem('ws.studio.backdrop')] ? localStorage.getItem('ws.studio.backdrop') : DEFAULT_BACKDROP;
    } catch {
      return DEFAULT_BACKDROP;
    }
  });
  const setBackdrop = (b) => {
    setBackdropState(b);
    try {
      localStorage.setItem('ws.studio.backdrop', b);
    } catch {
      // not remembered
    }
  };
  const [imageryReady, setImageryReady] = useState(false);
  const [showSafe, setShowSafe] = useState(false);
  const [hazard, setHazard] = useState('tornado');
  const [kind, setKind] = useState('year');
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [hook, setHook] = useState('');
  const [liveTick, setLiveTick] = useState(0); // Refresh
  const [liveKey, setLiveKey] = useState(null); // the warning picked for One warning
  const [outlookDay, setOutlookDay] = useState(1);
  const [reportsBack, setReportsBack] = useState(0); // 0 = today's storm day, 1 = yesterday's
  const [histMo, setHistMo] = useState(now.getMonth() + 1);
  const [histDy, setHistDy] = useState(now.getDate());
  const [histKey, setHistKey] = useState(null); // the tornado picked for On this day
  const [postDay, setPostDay] = useState(1);
  const [rainLayer, setRainLayer] = useState(9);
  const [rainZoom, setRainZoom] = useState(false);
  const [snowKind, setSnowKind] = useState(4);
  const [tempWhich, setTempWhich] = useState('high');
  const [tempOffset, setTempOffset] = useState(1);
  // Briefing posts: which alert, threat and region; title and second line (this
  // post only, never saved); header style (a design setting, remembered).
  const [alertEvent, setAlertEvent] = useState(null);
  const [threatKind, setThreatKind] = useState('torn');
  const [threatDay, setThreatDay] = useState(1);
  const [satRegion, setSatRegion] = useState('us');
  const [alertsWide, setAlertsWide] = useState(false);
  const [trackDay, setTrackDay] = useState(null); // YYYY-MM-DD; null = the newest surveyed day
  const [trackDays, setTrackDays] = useState(1);
  const [tracksBusiest, setTracksBusiest] = useState(false);
  const [brief, setBrief] = useState(() => ({ title: '', subtitle: '', headerStyle: remembered('ws.studio.headerStyle', 'bar') }));
  const briefRef = useRef(brief);
  briefRef.current = brief;
  const [, setCalloutTick] = useState(0); // re-render the callout list after edits
  const drag = useRef(null);
  const [captions, setCaptionsState] = useState(() => remembered('ws.studio.captions', true));
  const setCaptions = (v) => {
    setCaptionsState(v);
    remember('ws.studio.captions', v);
  };
  const [data, setData] = useState({ status: 'idle' });
  const [recording, setRecording] = useState(null); // progress 0..1 while recording
  const [message, setMessage] = useState(null);
  const brandState = useBrand();
  const [brand, , { logoImg }] = brandState;
  const canvas = useRef(null);
  const playing = useRef(null);
  const [time, setTime] = useState(0);

  const uses = TEMPLATES.find((x) => x.id === template).uses;
  // The year vs last year picker starts the year after the first one; a period
  // in the current year can't be in a future month.
  useEffect(() => {
    if (uses === 'yoy' && year <= FIRST_YEAR) setYear(FIRST_YEAR + 1);
    if (uses === 'period' && kind === 'month' && year === now.getFullYear() && month > now.getMonth() + 1) setMonth(now.getMonth() + 1);
  }, [uses, kind, year, month]); // eslint-disable-line react-hooks/exhaustive-deps
  const period = kind === 'year' ? { kind: 'year', year } : { kind: 'month', year, month };
  const loadKey = JSON.stringify(
    uses === 'period'
      ? ['p', period]
      : uses === 'yoy'
        ? ['y', year]
        : uses === 'live'
          ? ['l', liveTick]
          : uses === 'outlook'
            ? ['o', outlookDay, liveTick]
            : uses === 'reports'
              ? ['r', reportsBack, liveTick]
              : uses === 'history'
                ? ['h', histMo, histDy]
                : uses === 'tracks'
                ? ['t', trackDay, trackDays]
                : uses === 'post'
                  ? ['ps', template, template === 'pRain' ? rainLayer : template === 'pTemps' ? 0 : Math.min(postDay, POST_DAYS[template] || 1), template === 'pSnow' ? snowKind : 0, liveTick, template === 'bAlerts' ? alertEvent : template === 'bThreat' ? `${threatKind}${threatDay}` : template === 'bSat' ? satRegion : template === 'bTracks' ? `${trackDay}|${trackDays}` : 0]
                  : ['c', hazard]
  );
  const isPost = tplGroup === 'posts';
  const isBriefing = !!TEMPLATES.find((x) => x.id === template).briefing;
  const postDayN = Math.min(postDay, POST_DAYS[template] || 1);
  const isLive = uses === 'live' || uses === 'outlook' || uses === 'reports';

  // Load what the template needs, and the state outlines.
  useEffect(() => {
    let alive = true;
    setData({ status: 'loading' });
    const job =
      uses === 'live'
        ? Promise.all([fetchLiveWarnings(), loadCities()]).then(([live]) => ({ live, asOf: new Date() }))
        : uses === 'outlook'
        ? Promise.all([fetchOutlook(outlookDay), loadCities()]).then(([outlook]) => ({ outlook, asOf: new Date() }))
        : uses === 'reports'
        ? (() => {
            const day = stormDay(new Date(), reportsBack);
            return Promise.all([loadStormReports(day), loadCities()]).then(([reports]) => ({ reports, day, asOf: new Date() }));
          })()
        : uses === 'history'
        ? Promise.all([historyOn(histMo, histDy), loadCities(), loadShapes().catch(() => null)]).then(([histItems, , shapes]) => ({ histItems, shapes }))
        : uses === 'tracks'
        ? trackDay
          ? Promise.all([loadTornadoDays(trackDay, trackDays), loadCities()]).then(([tracks]) => ({ tracks }))
          : new Promise(() => {}) // waits for the newest surveyed day, which reloads
        : uses === 'post'
        ? Promise.all([
            template === 'bAlerts'
              ? loadAlerts(liveTick).then(async (d) => {
                  const event = alertEvent && d.events.some((e) => e.event === alertEvent) ? alertEvent : d.events[0]?.event;
                  return { ...d, event, shapes: event ? await alertShapes(d.alerts, event) : [] };
                })
              : template === 'bThreat'
              ? loadThreat(threatDay, threatKind)
              : template === 'bSat'
              ? loadSatellite(satRegion)
              : template === 'bTracks'
              ? trackDay
                ? loadTornadoDays(trackDay, trackDays)
                : new Promise(() => {}) // waits for the newest surveyed day (below), which reloads
              : template === 'pSevere'
              ? loadSevere(postDayN)
              : template === 'pRain'
                ? loadRain(rainLayer)
                : template === 'pFlood'
                  ? loadFlood(postDayN)
                  : template === 'pSnow'
                    ? loadSnow(postDayN, snowKind)
                    : loadTemps(),
            loadCities(),
          ]).then(([post]) => ({ post, asOf: new Date() }))
        : uses === 'period'
        ? loadTornadoWarnings(period, now).then((list) => ({ list }))
        : uses === 'yoy'
          ? Promise.all([loadTornadoWarnings({ kind: 'year', year }, now), loadTornadoWarnings({ kind: 'year', year: year - 1 }, now)]).then(([list, prev]) => ({ list, prev }))
          : loadClim(hazard).then((clim) => ({ clim }));
    Promise.all([job, loadStates()])
      .then(([d, states]) => alive && setData({ status: 'ok', ...d, states, key: loadKey }))
      .catch((err) => alive && setData({ status: 'error', error: err.message }));
    return () => {
      alive = false;
    };
  }, [loadKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const T = postTheme(brand, logoImg);
  // Active warnings for the picker: most urgent first, newest first within a type.
  const liveList = useMemo(
    () => (data.live ? data.live.slice().sort((a, b) => a.type.rank - b.type.rank || Date.parse(b.sent) - Date.parse(a.sent)) : []),
    [data.live]
  );
  // Stable when there's no list: a new [] each render would rebuild the video every render (and run the browser out of memory).
  const histList = data.histItems || NO_ITEMS;
  const video = useMemo(() => {
    if (data.status !== 'ok') return null;
    try {
      if (data.key !== loadKey) return null;
      const o = { hook: hook.trim() || null, accent: style.accent || T.accentSolid, footer: T.footName, logo: T.logo, backdrop };
      setFrame(isBriefing ? 'briefing' : isPost ? 'post' : 'video');
      if (isPost) {
        const po = { ...o, states: data.states, brief: () => briefRef.current };
        if (template === 'bAlerts') return buildAlertsBriefing(data.post, po, alertsWide);
        if (template === 'bThreat') return buildThreatBriefing(data.post, po);
        if (template === 'bSat') return buildSatelliteBriefing(data.post, po);
        if (template === 'bTracks') return buildTracksBriefing(data.post, po, tracksBusiest);
        if (template === 'pSevere') return buildSeverePost(data.post, po);
        if (template === 'pRain') return buildRainPost(data.post, po, rainZoom);
        if (template === 'pFlood') return buildFloodPost(data.post, po);
        if (template === 'pSnow') return buildSnowPost(data.post, po);
        return buildTempsPost(data.post, tempWhich, tempOffset, po);
      }
      if (template === 'live') return buildLiveNow(data.live.filter((w) => !LIVE_SKIP.has(w.type.event)), data.states, o, data.asOf);
      if (template === 'liveOne') return buildLiveOne(liveList.find((w) => w.key === liveKey) || liveList[0], data.states, o, data.asOf);
      if (template === 'tracksReel') return buildTracksReel(data.tracks, data.states, o, tracksBusiest);
      if (template === 'outlook') return buildOutlook(data.outlook, outlookDay, data.states, o);
      if (template === 'reports') return buildReports(data.reports, data.day, data.states, o, reportsBack === 0);
      if (template === 'onthisday') {
        const it = histList.find((x) => x.key === histKey) || histList[0];
        if (!it) throw new Error('Nothing notable on record for this date. Try another date.');
        if (it.type === 'tornado') return buildOnThisDay(it.item, it.dayCount, data.states, o);
        if (it.type === 'hurricane') return buildLandfall(it.item, data.states, o);
        return buildEpisodeDay(it.item, data.shapes, data.states, o);
      }
      if (template === 'top3') return buildTopThree(data.list, period, data.states, o, now);
      if (template === 'busiest') return buildBusiestDay(data.list, period, data.states, o, now);
      if (template === 'month') return buildMonthRisk(data.clim, SUMMARY, hazard, month - 1, data.states, o);
      if (template === 'sweep') return buildSeasonSweep(data.clim, SUMMARY, hazard, data.states, o);
      return buildYearVsYear(data.list, data.prev, year, o, now);
    } catch (err) {
      return { error: err.message };
    }
  }, [data, template, month, hook, backdrop, liveKey, histList, histKey, rainZoom, tempWhich, tempOffset, alertsWide, tracksBusiest, style.accent, T.accentSolid, T.footName, T.logo]); // eslint-disable-line react-hooks/exhaustive-deps
  // Your own wording for script lines (index -> text), for this video only; never saved.
  const [edits, setEdits] = useState({});
  // Kept while the script's own words stay the same (a new title doesn't clear them); a different script starts fresh.
  const scriptKey = video?.script ? video.script.map((s) => s.text).join('|') : '';
  useEffect(() => setEdits({}), [scriptKey]);
  const edited = useMemo(() => (video?.script ? video.script.map((s, i) => (edits[i] != null ? { ...s, text: edits[i] } : s)) : null), [video, edits]);
  // Timing fitted to the script (paced.js): parts hold until their line has been read.
  const timed = useMemo(() => (video?.draw && !video.still && edited ? paced(video, edited) : null), [video, edited]);
  const script = timed ? timed.script : edited;
  const duration = timed ? timed.duration : video?.duration || 0;
  const drawVideo = (ctx, t) => (timed ? timed.draw(ctx, t) : video.draw(ctx, t));
  // Download the map imagery the video uses, then draw it.
  useEffect(() => {
    let alive = true;
    setImageryReady(false);
    if (!video?.draw) return undefined;
    (video.preload ? video.preload() : Promise.resolve()).then(() => {
      if (!alive) return;
      setImageryReady(true);
      setTime((t) => t + 1e-6); // redraw with the imagery in
    });
    return () => {
      alive = false;
    };
  }, [video]);
  // A new template or topic starts the preview from the beginning.
  useEffect(() => setTime(0), [template, loadKey, month]);
  // Tornado tracks start on the newest surveyed storm day.
  useEffect(() => {
    if ((template !== 'bTracks' && template !== 'tracksReel') || trackDay) return undefined;
    let alive = true;
    latestTrackDay()
      .then((d) => {
        if (!alive) return;
        if (d) setTrackDay(d);
        else setData({ status: 'error', error: "The NWS damage survey service couldn't be reached." });
      })
      .catch(() => alive && setData({ status: 'error', error: "The NWS damage survey service couldn't be reached." }));
    return () => {
      alive = false;
    };
  }, [template, trackDay]);
  useEffect(() => setBrief((b) => ({ ...b, title: '', subtitle: '' })), [template]);
  useEffect(() => {
    if (video?.briefing) drawAt(0);
  }, [brief]); // eslint-disable-line react-hooks/exhaustive-deps

  // Dragging a callout (its box, or the dot it points at) on the preview.
  const canvasPoint = (e) => {
    const r = canvas.current.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * canvas.current.width, ((e.clientY - r.top) / r.height) * canvas.current.height];
  };
  const onPointerDown = (e) => {
    if (!video?.briefing) return;
    const [x, y] = canvasPoint(e);
    setFrame('briefing');
    const hit = hitCallout(canvas.current.getContext('2d'), video.callouts, video.cam, x, y);
    if (!hit) return;
    const c = video.callouts[hit.i];
    drag.current = { ...hit, dx: hit.part === 'box' ? x - c.box.x : 0, dy: hit.part === 'box' ? y - c.box.y : 0 };
    canvas.current.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e) => {
    if (!drag.current || !video?.briefing) return;
    const [x, y] = canvasPoint(e);
    const c = video.callouts[drag.current.i];
    setFrame('briefing');
    if (drag.current.part === 'box') c.box = { x: x - drag.current.dx, y: y - drag.current.dy };
    else c.at = lonLatAt(video.cam, Math.max(8, Math.min(x, W - 8)), Math.max(204, Math.min(y, 196 + 880 - 8))); // the dot stays on the map
    drawAt(0);
  };
  const onPointerUp = () => {
    drag.current = null;
  };
  const editCallout = (i, patch) => {
    if (patch === null) video.callouts.splice(i, 1);
    else Object.assign(video.callouts[i], patch);
    setCalloutTick((n) => n + 1);
    drawAt(0);
  };
  const addCallout = () => {
    setFrame('briefing');
    const at = lonLatAt(video.cam, W / 2, 196 + 440);
    video.callouts.push({ text: 'Label', at, box: { x: 80, y: 260 }, color: style.accent || T.accentSolid });
    setCalloutTick((n) => n + 1);
    drawAt(0);
  };

  const drawAt = (t) => {
    const c = canvas.current;
    if (!c || !video?.draw) return;
    setFrame(video.briefing ? 'briefing' : video.still ? 'post' : 'video');
    setStyle(style, fontDef, captions && !video.still ? video.captionY || CAPTION_Y : null, T.accentSolid);
    const ctx = c.getContext('2d');
    drawVideo(ctx, t);
    if (captions && !video.still) drawCaptions(ctx, script, t, video.captionY);
  };
  useEffect(() => {
    drawAt(time);
    if (playing.current) return undefined;
    // Paused or scrubbed: a second draw at the same spot counts as a still
    // camera, which downloads the sharp tiles for it; draw again when they arrive.
    let alive = true;
    const raf = requestAnimationFrame(() => {
      if (!alive) return;
      drawAt(time);
      tilesSettled().then(() => alive && !playing.current && drawAt(time));
    });
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
  }, [video, time, style, fontReady, captions, script]); // eslint-disable-line react-hooks/exhaustive-deps

  const stop = () => {
    if (playing.current) cancelAnimationFrame(playing.current);
    playing.current = null;
  };
  const play = () => {
    stop();
    const from = time >= duration ? 0 : time; // at the end: start over
    const start = performance.now() - from * 1000;
    const tick = (n) => {
      const t = (n - start) / 1000;
      if (t >= duration) {
        setTime(duration);
        playing.current = null;
        return;
      }
      setTime(t);
      playing.current = requestAnimationFrame(tick);
    };
    setTime(from);
    playing.current = requestAnimationFrame(tick);
  };
  useEffect(() => stop, []);

  const fileName = (ext) =>
    `${video.fileBase}${uses === 'period' ? `-${kind === 'year' ? year : `${year}-${String(month).padStart(2, '0')}`}` : ''}.${ext}`;
  // Thumbnail (YouTube, 1280 x 720) from the moment the preview is on: null
  // when closed; the words are for this thumbnail only (never saved).
  const [thumb, setThumb] = useState(null); // { headline, stat, edited }
  const [thumbUrl, setThumbUrl] = useState(null);
  const thumbCanvas = useRef(null);
  // The headline starts as the video's title (until you type your own).
  useEffect(() => {
    if (!thumbMode) setThumb(null);
    else setThumb((t) => (t?.edited ? t : { headline: video?.title || '', stat: t?.stat || '', edited: false }));
  }, [thumbMode, video?.title]); // eslint-disable-line react-hooks/exhaustive-deps
  const renderThumb = () => {
    if (!thumb || !video?.draw || video.still) return null;
    const frame = document.createElement('canvas');
    frame.width = W;
    frame.height = 1920;
    setFrame('video');
    setStyle(style, fontDef, null, T.accentSolid);
    setMapLabels(false); // the map without names and tags, so the headline reads clean
    try {
      drawVideo(frame.getContext('2d'), time);
    } finally {
      setMapLabels(true);
    }
    const out = thumbCanvas.current || (thumbCanvas.current = document.createElement('canvas'));
    out.width = TW;
    out.height = TH;
    drawThumbnail(out, frame, {
      headline: thumb.headline,
      stat: thumb.stat,
      logo: T.logo || (T.branded ? null : siteLogoImage()),
      name: T.footName,
      accent: style.accent || T.accentSolid,
    });
    drawAt(time); // the preview back as it was
    return out;
  };
  useEffect(() => {
    if (!thumb) return undefined;
    const id = setTimeout(() => {
      const out = renderThumb();
      if (out) setThumbUrl(out.toDataURL('image/jpeg', 0.85));
    }, 150);
    return () => clearTimeout(id);
  }, [thumb, time, video, style, fontReady, imageryReady, T.logo, T.footName]); // eslint-disable-line react-hooks/exhaustive-deps
  const saveThumb = async () => {
    const out = renderThumb();
    if (!out) return;
    const blob = await new Promise((res) => out.toBlob(res, 'image/png'));
    if (blob) await deliver(blob, `${video.fileBase}-thumbnail.png`, 'Image');
  };

  // A finished file waiting for a tap on phones: { blob, name, kind }.
  const [ready, setReady] = useState(null);
  useEffect(() => setReady(null), [video]);
  // Phones: the share sheet (Save to Photos). If the browser won't open it
  // (the tap that started this was too long ago), a "Save to phone" button
  // waits for a fresh tap; if sharing isn't possible at all, a download.
  // Everything else: a download.
  const deliver = async (blob, name, kind) => {
    const file = new File([blob], name, { type: blob.type });
    if (isPhone() && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
        setReady(null);
        setMessage(null);
        return;
      } catch (err) {
        if (err.name === 'AbortError') return; // closed the share sheet
        if (err.name === 'NotAllowedError' && !ready) {
          setReady({ blob, name, kind });
          setMessage(`Your ${kind.toLowerCase()} is ready. Tap "Save to phone".`);
          return;
        }
      }
    }
    saveFile(blob, name);
    setReady(null);
    setMessage(savedMessage(kind));
  };
  const saveImage = async () => {
    setMessage(null);
    try {
      drawAt(0);
      const blob = await new Promise((res, rej) => canvas.current.toBlob((b) => (b ? res(b) : rej(new Error("The image couldn't be made."))), 'image/png'));
      const name = `${video.fileBase}.png`;
      await deliver(blob, name, 'Image');
    } catch (err) {
      setMessage(err.message);
    }
  };
  const save = async () => {
    stop();
    setMessage(null);
    setRecording(0);
    try {
      setFrame('video');
      setStyle(style, fontDef, captions ? video.captionY || CAPTION_Y : null, T.accentSolid);
      const drawFrame = (t) => {
        const ctx = canvas.current.getContext('2d');
        drawVideo(ctx, t);
        if (captions) drawCaptions(ctx, script, t, video.captionY);
      };
      // Frame by frame where the browser can encode video itself; otherwise recorded in real time.
      const made = (await renderMp4(canvas.current, drawFrame, duration, { onProgress: setRecording })) || (await recordAnimation(canvas.current, drawFrame, duration, { onProgress: setRecording }));
      const { blob, ext } = made;
      const name = fileName(ext);
      // Phones: a fresh tap opens the share sheet (making the video takes too
      // long for the Save tap to still count), so it waits on "Save to phone".
      if (isPhone()) {
        setReady({ blob, name, kind: 'Video' });
        setMessage('Your video is ready. Tap "Save to phone".');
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
  const scriptText = script ? script.filter((s) => s.text.trim()).map((s) => `${stamp(s.at[0])}-${stamp(s.at[1])}  ${s.text}`).join('\n') : '';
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
  const current = script?.find((s) => time >= s.at[0] && time < s.at[1]);
  // Date, days and area for the tornado tracks post and Reel.
  const trackControls = (
<div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <input
                        type="date"
                        value={trackDay || ''}
                        max={new Date().toISOString().slice(0, 10)}
                        onChange={(e) => e.target.value && setTrackDay(e.target.value)}
                        className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-sm text-slate-100"
                        aria-label="Storm day"
                      />
                      {[1, 2, 3].map((n) => (
                        <button key={n} type="button" className={chip(trackDays === n)} onClick={() => setTrackDays(n)}>
                          {n === 1 ? '1 day' : `${n} days`}
                        </button>
                      ))}
                    </div>
                    <div className="flex gap-1.5">
                      <button type="button" className={chip(!tracksBusiest)} onClick={() => setTracksBusiest(false)}>
                        All tornadoes
                      </button>
                      <button type="button" className={chip(tracksBusiest)} onClick={() => setTracksBusiest(true)}>
                        Busiest area
                      </button>
                    </div>
                    <p className="text-[11px] leading-snug text-slate-500">
                      Days run midnight to midnight Central Standard Time, as in the SPC record. Through 2025: SPC's official tornado record, with NWS survey paths where they exist. 2026: preliminary NWS surveys, which can take a few days to appear.
                    </p>
                    {video?.warnings?.map((w) => (
                      <p key={w} className="rounded-md bg-amber-400/10 px-2 py-1 text-[11px] leading-snug text-amber-200">
                        Check the date: {w}
                      </p>
                    ))}
                  </div>
  );

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200">
      <div className="mx-auto max-w-6xl px-4 py-6">
        <h1 className="text-2xl font-bold text-white">Studio</h1>
        <p className="mt-1 text-sm text-slate-400">Vertical shorts from real data, with a script to read for your voiceover.</p>

        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div>
            <div className="mx-auto w-full max-w-[360px]">
              {thumbMode && (
                <div className="relative overflow-hidden rounded-xl border border-slate-700 bg-black shadow-2xl" style={{ aspectRatio: '16 / 9' }}>
                  {thumbUrl && video?.draw && <img src={thumbUrl} alt="Thumbnail preview" className="block h-full w-full" />}
                  {(data.status === 'loading' || !thumbUrl) && !video?.error && data.status !== 'error' && <div className="absolute inset-0 flex items-center justify-center text-sm text-slate-300">Loading...</div>}
                  {(data.status === 'error' || video?.error) && <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-red-300">{data.error || video.error}</div>}
                </div>
              )}
              <div className={`relative overflow-hidden rounded-[28px] border border-slate-700 bg-black shadow-2xl ${thumbMode ? 'hidden' : ''}`}>
                <canvas
                  ref={canvas}
                  width={W}
                  height={isPost ? 1350 : 1920}
                  className={`block h-auto w-full ${video?.briefing ? 'cursor-grab touch-none' : ''}`}
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp}
                  onPointerCancel={onPointerUp}
                />
                {showSafe && !isPost && (
                  // Roughly what TikTok, Reels and Shorts cover. Preview only, not in the video.
                  <div className="pointer-events-none absolute inset-0">
                    <div className="absolute inset-x-0 bottom-0 border-t border-dashed border-amber-300 bg-amber-400/25" style={{ top: `${(SAFE_BOTTOM / H) * 100}%` }} />
                    <div className="absolute right-0 border-l border-dashed border-amber-300 bg-amber-400/15" style={{ left: `${(SAFE_RIGHT / W) * 100}%`, top: '45%', bottom: `${100 - (SAFE_BOTTOM / H) * 100}%` }} />
                  </div>
                )}
                {data.status === 'loading' && <div className="absolute inset-0 flex items-center justify-center bg-black/50 text-sm text-slate-300">Loading...</div>}
                {(data.status === 'error' || video?.error) && (
                  <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-red-300">{data.error || video.error}</div>
                )}
              </div>
              {video?.draw && !video.still && (
                <div className="mt-3 flex items-center gap-2">
                  {thumbMode ? (
                    <span className="text-xs font-semibold text-slate-400">Moment</span>
                  ) : (
                    <>
                      <button type="button" className={chip(true)} onClick={() => (playing.current ? stop() : play())} disabled={recording != null}>
                        {playing.current ? 'Pause' : 'Play'}
                      </button>
                      <button type="button" className={chip(showSafe)} onClick={() => setShowSafe((v) => !v)} title="Show what TikTok, Reels and Shorts cover">
                        Safe zone
                      </button>
                      <button type="button" className={chip(captions)} onClick={() => setCaptions(!captions)} title="Captions from the script, burned into the video">
                        Captions
                      </button>
                    </>
                  )}
                  <input
                    type="range"
                    min="0"
                    max={duration}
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
              {current && !thumbMode && <p className="mt-2 rounded-md bg-slate-900 px-3 py-2 text-sm text-slate-100">{current.text}</p>}
            </div>
          </div>

          <div className="space-y-5">
            <div className="grid grid-cols-3 gap-1 rounded-lg border border-slate-700/80 bg-slate-900 p-1">
              {GROUPS.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  className={`rounded-md px-3 py-2 text-sm font-semibold ${group === g.id ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-slate-200'}`}
                  onClick={() => {
                    if (group === g.id) return;
                    setThumbMode(false);
                    if (tplGroup !== g.id) setTemplate(remembered(`ws.studio.last.${g.id}`, null) || TEMPLATES.find((x) => x.group === g.id).id);
                  }}
                >
                  {g.label}
                </button>
              ))}
            </div>
            <div>
              <span className={label}>Template</span>
              <div className="flex flex-wrap gap-1.5">
                {TEMPLATES.filter((x) => x.group === group).map((x) => (
                  <button
                    key={x.id}
                    type="button"
                    className={chip(template === x.id && !thumbMode)}
                    onClick={() => {
                      setThumbMode(false);
                      setTemplate(x.id);
                    }}
                  >
                    {x.label}
                  </button>
                ))}
                {group === 'posts' && (
                  <button
                    type="button"
                    className={chip(thumbMode)}
                    onClick={() => {
                      setThumbMode(true);
                      if (tplGroup === 'posts') {
                        const last = remembered('ws.studio.last.content', null);
                        setTemplate(TEMPLATES.some((x) => x.id === last) ? last : 'top3');
                      }
                    }}
                  >
                    YouTube thumbnail
                  </button>
                )}
              </div>
              {thumbMode && (
                <div className="mt-2">
                  <span className={label}>Made from</span>
                  <select
                    value={template}
                    onChange={(e) => setTemplate(e.target.value)}
                    className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm"
                    aria-label="Made from"
                  >
                    {TEMPLATES.filter((x) => x.group !== 'posts').map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.label}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-[11px] leading-snug text-slate-500">Use the same settings as your video, then pick the moment under the preview.</p>
                </div>
              )}
            </div>
            {isPost && (
              <div className="space-y-3">
                {template === 'bAlerts' && data.post?.events && (
                  <div>
                    <span className={label}>Alert</span>
                    <select
                      value={data.post.event || ''}
                      onChange={(e) => setAlertEvent(e.target.value)}
                      className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm"
                      aria-label="Alert"
                    >
                      {data.post.events.map((x) => (
                        <option key={x.event} value={x.event}>
                          {`${x.event} (${x.n})`}
                        </option>
                      ))}
                    </select>
                    <div className="mt-1.5 flex gap-1.5">
                      <button type="button" className={chip(!alertsWide)} onClick={() => setAlertsWide(false)}>
                        Busiest area
                      </button>
                      <button type="button" className={chip(alertsWide)} onClick={() => setAlertsWide(true)}>
                        Whole US
                      </button>
                    </div>
                  </div>
                )}
                {template === 'bThreat' && (
                  <div className="flex flex-wrap gap-1.5">
                    {THREATS.map((t) => (
                      <button key={t.id} type="button" className={chip(threatKind === t.id)} onClick={() => setThreatKind(t.id)}>
                        {t.label}
                      </button>
                    ))}
                    <span className="w-2" />
                    {[
                      [1, 'Today'],
                      [2, 'Tomorrow'],
                    ].map(([d, l]) => (
                      <button key={d} type="button" className={chip(threatDay === d)} onClick={() => setThreatDay(d)}>
                        {l}
                      </button>
                    ))}
                  </div>
                )}
                {template === 'bTracks' && trackControls}
                {template === 'bSat' && (
                  <div className="flex flex-wrap gap-1.5">
                    {SAT_REGIONS.map((r) => (
                      <button key={r.id} type="button" className={chip(satRegion === r.id)} onClick={() => setSatRegion(r.id)}>
                        {r.label}
                      </button>
                    ))}
                  </div>
                )}
                {isBriefing && video?.briefing && (
                  <div className="space-y-2 rounded-lg border border-slate-700/80 p-3">
                    <input
                      value={brief.title}
                      onChange={(e) => setBrief((b) => ({ ...b, title: e.target.value }))}
                      maxLength={60}
                      placeholder={video.defaults.title}
                      className="w-full rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm text-slate-100"
                      aria-label="Title"
                    />
                    <input
                      value={brief.subtitle}
                      onChange={(e) => setBrief((b) => ({ ...b, subtitle: e.target.value }))}
                      maxLength={70}
                      placeholder={video.defaults.subtitle || 'Second line'}
                      className="w-full rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm text-slate-100"
                      aria-label="Second line"
                    />
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs text-slate-400">Header</span>
                      {[
                        ['bar', 'Bar'],
                        ['banner', 'Banner'],
                      ].map(([v, l]) => (
                        <button
                          key={v}
                          type="button"
                          className={chip(brief.headerStyle === v)}
                          onClick={() => {
                            remember('ws.studio.headerStyle', v);
                            setBrief((b) => ({ ...b, headerStyle: v }));
                          }}
                        >
                          {l}
                        </button>
                      ))}
                    </div>
                    <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-400">Callouts (drag them on the preview)</span>
                    {video.callouts.map((c, i) => (
                      <div key={i} className="flex gap-1.5">
                        <textarea
                          value={c.text}
                          rows={2}
                          onChange={(e) => editCallout(i, { text: e.target.value })}
                          className="flex-1 resize-none rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-sm text-slate-100"
                          aria-label={`Callout ${i + 1}`}
                        />
                        <button type="button" className={chip(false)} onClick={() => editCallout(i, null)}>
                          Remove
                        </button>
                      </div>
                    ))}
                    {video.callouts.length < 4 && (
                      <button type="button" className={chip(false)} onClick={addCallout}>
                        Add callout
                      </button>
                    )}
                  </div>
                )}
                {POST_DAYS[template] && (
                  <div>
                    <span className={label}>Day</span>
                    <div className="flex flex-wrap gap-1.5">
                      {Array.from({ length: POST_DAYS[template] }, (_, i) => i + 1).map((d) => (
                        <button key={d} type="button" className={chip(postDayN === d)} onClick={() => setPostDay(d)}>
                          {d === 1 ? 'Today' : d === 2 ? 'Tomorrow' : `Day ${d}`}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {template === 'pRain' && (
                  <div>
                    <span className={label}>Period</span>
                    <div className="flex flex-wrap gap-1.5">
                      {RAIN_PERIODS.map((r) => (
                        <button key={r.id} type="button" className={chip(rainLayer === r.id)} onClick={() => setRainLayer(r.id)}>
                          {r.label}
                        </button>
                      ))}
                      <button type="button" className={chip(rainZoom)} onClick={() => setRainZoom(!rainZoom)}>
                        Zoom to heaviest rain
                      </button>
                    </div>
                  </div>
                )}
                {template === 'pSnow' && (
                  <div>
                    <span className={label}>Amount</span>
                    <div className="flex flex-wrap gap-1.5">
                      {SNOW_KINDS.map((k) => (
                        <button key={k.id} type="button" className={chip(snowKind === k.id)} onClick={() => setSnowKind(k.id)}>
                          {k.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {template === 'pTemps' && (
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      ['high', 'Highs'],
                      ['low', 'Lows'],
                    ].map(([v, l]) => (
                      <button key={v} type="button" className={chip(tempWhich === v)} onClick={() => setTempWhich(v)}>
                        {l}
                      </button>
                    ))}
                    <span className="w-2" />
                    {[
                      [0, tempWhich === 'high' ? 'Today' : 'Tonight'],
                      [1, 'Tomorrow'],
                      [2, 'Day 3'],
                    ].map(([v, l]) => (
                      <button key={v} type="button" className={chip(tempOffset === v)} onClick={() => setTempOffset(v)}>
                        {l}
                      </button>
                    ))}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" className={chip(false)} onClick={() => setLiveTick((n) => n + 1)} disabled={data.status === 'loading'}>
                    Refresh
                  </button>
                  <span className="text-xs text-slate-400">
                    {data.status === 'loading' ? 'Loading...' : data.asOf ? `Loaded ${data.asOf.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}` : ''}
                  </span>
                </div>
              </div>
            )}
            {uses === 'tracks' && trackControls}
            {uses === 'outlook' && (
              <div>
                <span className={label}>Outlook</span>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    [1, 'Today'],
                    [2, 'Tomorrow'],
                    [3, 'Day 3'],
                  ].map(([d, l]) => (
                    <button key={d} type="button" className={chip(outlookDay === d)} onClick={() => setOutlookDay(d)}>
                      {l}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {uses === 'reports' && (
              <div>
                <span className={label}>Storm day (from 6 AM CST / 7 AM CDT)</span>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    [0, 'Today'],
                    [1, 'Yesterday'],
                  ].map(([b, l]) => (
                    <button key={b} type="button" className={chip(reportsBack === b)} onClick={() => setReportsBack(b)}>
                      {l}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {uses === 'history' && (
              <div>
                <span className={label}>Date</span>
                <div className="flex flex-wrap gap-2">
                  <select
                    value={histMo}
                    onChange={(e) => {
                      const m = Number(e.target.value);
                      setHistMo(m);
                      setHistDy((d) => Math.min(d, [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1])); // no February 31
                    }} className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm" aria-label="Month">
                    {MONTHS.map((m, i) => (
                      <option key={m} value={i + 1}>{m}</option>
                    ))}
                  </select>
                  <select value={histDy} onChange={(e) => setHistDy(Number(e.target.value))} className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm" aria-label="Day">
                    {Array.from({ length: [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][histMo - 1] }, (_, i) => (
                      <option key={i} value={i + 1}>{i + 1}</option>
                    ))}
                  </select>
                </div>
                {histList.length > 0 ? (
                  <select
                    value={histKey && histList.some((x) => x.key === histKey) ? histKey : histList[0].key}
                    onChange={(e) => setHistKey(e.target.value)}
                    className="mt-2 w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm"
                    aria-label="Event"
                  >
                    {histList.map((x) => (
                      <option key={x.key} value={x.key}>
                        {`${x.year}: ${x.label}${x.deaths ? `, ${x.deaths} ${x.deaths === 1 ? 'death' : 'deaths'}` : ''}`}
                      </option>
                    ))}
                  </select>
                ) : (
                  data.histItems && <p className="mt-1.5 text-[11px] text-slate-500">Nothing notable on record for this date.</p>
                )}
              </div>
            )}
            {isLive && (
              <div>
                <span className={label}>{uses === 'live' ? 'Live warnings' : 'Latest data'}</span>
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" className={chip(false)} onClick={() => setLiveTick((n) => n + 1)} disabled={data.status === 'loading'}>
                    Refresh
                  </button>
                  <span className="text-xs text-slate-400">
                    {data.status === 'loading'
                      ? 'Loading...'
                      : data.asOf
                        ? `As of ${data.asOf.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}${uses === 'live' ? `: ${liveList.length} in effect` : uses === 'reports' && data.reports ? `: ${data.reports.length} reports` : ''}`
                        : ''}
                  </span>
                </div>
                {template === 'live' && <p className="mt-1.5 text-[11px] leading-snug text-slate-500">River flood and marine warnings are left out.</p>}
                {template === 'liveOne' && liveList.length > 0 && (
                  <select
                    value={liveKey && liveList.some((w) => w.key === liveKey) ? liveKey : liveList[0].key}
                    onChange={(e) => setLiveKey(e.target.value)}
                    className="mt-2 w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm"
                    aria-label="Warning"
                  >
                    {liveList.map((w) => (
                      <option key={w.key} value={w.key}>
                        {`${w.type.short}: ${(w.area || '').split(';')[0]}${(w.area || '').includes(';') ? ' and more' : ''}, until ${warningTime(w)}`}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}
            {uses === 'period' && (
              <div>
                <span className={label}>Period</span>
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" className={chip(kind === 'year')} onClick={() => setKind('year')}>Year</button>
                  <button type="button" className={chip(kind === 'month')} onClick={() => setKind('month')}>Month</button>
                </div>
              </div>
            )}
            {(uses === 'period' || uses === 'yoy' || uses === 'climo-month') && (
              <div className="flex flex-wrap gap-2">
                {uses !== 'climo-month' && (
                  <select value={year} onChange={(e) => setYear(Number(e.target.value))} className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm" aria-label="Year">
                    {years.filter((y) => uses !== 'yoy' || y > FIRST_YEAR).map((y) => (
                      <option key={y} value={y}>{uses === 'yoy' ? `${y} vs ${y - 1}` : y}</option>
                    ))}
                  </select>
                )}
                {((uses === 'period' && kind === 'month') || uses === 'climo-month') && (
                  <select value={month} onChange={(e) => setMonth(Number(e.target.value))} className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm" aria-label="Month">
                    {MONTHS.map((m, i) => (
                      <option key={m} value={i + 1} disabled={uses === 'period' && year === now.getFullYear() && i > now.getMonth()}>{m}</option>
                    ))}
                  </select>
                )}
              </div>
            )}
            {uses !== 'yoy' && (
              <div>
                <span className={label}>Map</span>
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(BACKDROPS).map(([id, b]) => (
                    <button key={id} type="button" className={chip(backdrop === id)} onClick={() => setBackdrop(id)}>{b.label}</button>
                  ))}
                </div>
              </div>
            )}
            {(uses === 'climo' || uses === 'climo-month') && (
              <div>
                <span className={label}>Hazard</span>
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(HAZARDS).map(([id, h]) => (
                    <button key={id} type="button" className={chip(hazard === id)} onClick={() => setHazard(id)}>{h.label}</button>
                  ))}
                </div>
              </div>
            )}
            {!isPost && (
            <label className="block">
              <span className={label}>Hook (top text)</span>
              <input
                value={hook}
                onChange={(e) => setHook(e.target.value)}
                maxLength={90}
                placeholder="Leave empty for the standard title"
                className="w-full rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm text-slate-100"
              />
            </label>
            )}

            {video?.script && !thumbMode && (
              <div>
                <span className={label}>Voiceover script</span>
                <p className="mb-1.5 text-[11px] leading-snug text-slate-500">Edit any line: the captions follow. Clear a line to drop its caption.</p>
                <ol className="space-y-1.5 text-sm">
                  {script.map((s, i) => (
                    <li key={s.at[0]} className={`rounded-md px-2 py-1 ${current === s ? 'bg-sky-400/15' : ''}`}>
                      <div className="mb-0.5 flex items-center justify-between">
                        <span className="text-xs tabular-nums text-slate-500">{stamp(s.at[0])}</span>
                        {edits[i] != null && (
                          <button type="button" className="text-[11px] text-sky-300 hover:underline" onClick={() => setEdits(({ [i]: _, ...rest }) => rest)}>
                            Reset
                          </button>
                        )}
                      </div>
                      <textarea
                        value={s.text}
                        rows={Math.min(5, Math.max(2, Math.ceil(s.text.length / 42)))}
                        onChange={(e) => setEdits((ed) => ({ ...ed, [i]: e.target.value }))}
                        className={`w-full resize-y rounded border bg-slate-900 px-2 py-1 text-sm leading-snug ${current === s ? 'border-sky-400/50 text-sky-100' : 'border-slate-700 text-slate-200'}`}
                        aria-label={`Script line ${i + 1}`}
                      />
                    </li>
                  ))}
                </ol>
                <button type="button" className={`${chip(false)} mt-2`} onClick={copyScript}>Copy script</button>
                {(template === 'top3' || template === 'busiest') && (
                  <p className="mt-2 text-[11px] leading-snug text-slate-500">
                    State counts include every warning that covered part of a state, so a warning across a state line counts for both (as on the tornado warnings page).
                  </p>
                )}
              </div>
            )}

            <div>
              <span className={label}>Text style</span>
              <div className="space-y-2.5 rounded-lg border border-slate-700/80 p-3">
                <div className="flex flex-wrap gap-1.5">
                  {FONTS.map((f) => (
                    <button key={f.id} type="button" className={chip(style.font === f.id)} onClick={() => setTextStyle({ font: f.id })}>
                      {f.label}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="w-12 text-xs text-slate-400">Title</span>
                  {SIZES.map((z) => (
                    <button key={z.label} type="button" className={chip(style.titleScale === z.title)} onClick={() => setTextStyle({ titleScale: z.title })}>
                      {z.label}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="w-12 text-xs text-slate-400">Text</span>
                  {SIZES.map((z) => (
                    <button key={z.label} type="button" className={chip(style.textScale === z.text)} onClick={() => setTextStyle({ textScale: z.text })}>
                      {z.label}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    ['title', 'Title color', style.title],
                    ['text', 'Text color', style.text],
                    ['accent', 'Numbers', style.accent || T.accentSolid],
                    ['bg', 'Background', style.bg],
                  ].map(([k, l, v]) => (
                    <label key={k} className="flex items-center gap-2 text-xs text-slate-300">
                      <input type="color" value={v} onChange={(e) => setTextStyle({ [k]: e.target.value })} className="h-7 w-9 cursor-pointer rounded border border-slate-700 bg-transparent" />
                      {l}
                    </label>
                  ))}
                </div>
                <button type="button" className={chip(false)} onClick={() => setTextStyle(DEFAULT_STYLE)}>
                  Reset style
                </button>
              </div>
            </div>

            <BrandPanel brandState={brandState} />

            {video?.draw && video.still && (
              <button type="button" onClick={saveImage} disabled={!imageryReady || !fontReady} className="w-full rounded-lg ws-spectrum px-4 py-2.5 font-semibold text-slate-950 disabled:opacity-60">
                {!fontReady ? 'Loading font...' : imageryReady ? 'Save image' : 'Loading map imagery...'}
              </button>
            )}
            {video?.draw && !video.still && !thumbMode && (
              <button type="button" onClick={save} disabled={recording != null || !imageryReady || !fontReady} className="w-full rounded-lg ws-spectrum px-4 py-2.5 font-semibold text-slate-950 disabled:opacity-60">
                {recording != null ? `Making video... ${Math.round(recording * 100)}%` : !fontReady ? 'Loading font...' : imageryReady ? 'Save video' : 'Loading map imagery...'}
              </button>
            )}
            {thumbMode && thumb && video?.draw && !video.still && (
              <div className="space-y-2 rounded-lg border border-slate-700/80 p-3">
                <span className={label}>YouTube thumbnail</span>
                <p className="text-[11px] leading-snug text-slate-500">1280 x 720. Short headlines (3 to 5 words) read best.</p>
                <input
                  value={thumb.headline}
                  onChange={(e) => setThumb((t) => ({ ...t, headline: e.target.value, edited: true }))}
                  maxLength={60}
                  placeholder="Headline"
                  className="w-full rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm text-slate-100"
                  aria-label="Thumbnail headline"
                />
                <input
                  value={thumb.stat}
                  onChange={(e) => setThumb((t) => ({ ...t, stat: e.target.value }))}
                  maxLength={12}
                  placeholder="Big number (optional), e.g. 104"
                  className="w-full rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm text-slate-100"
                  aria-label="Thumbnail number"
                />
                <div className="flex gap-2">
                  <button type="button" onClick={saveThumb} className="flex-1 rounded-lg ws-spectrum px-3 py-2 text-sm font-semibold text-slate-950">
                    Save thumbnail
                  </button>
                </div>
              </div>
            )}
            {ready && (
              <div className="space-y-1.5">
                <button type="button" onClick={() => deliver(ready.blob, ready.name, ready.kind)} className="w-full rounded-lg ws-spectrum px-4 py-3 text-base font-bold text-slate-950">
                  Save to phone
                </button>
                <button
                  type="button"
                  onClick={() => {
                    saveFile(ready.blob, ready.name);
                    setMessage(savedMessage(ready.kind));
                    setReady(null);
                  }}
                  className="w-full text-center text-xs text-sky-300 underline"
                >
                  Download the file instead
                </button>
              </div>
            )}
            {recording != null && <p className="text-xs text-slate-400">Keep this tab open until the video is made.</p>}
            {message && <p className="text-xs text-emerald-300">{message}</p>}
          </div>
        </div>
      </div>
    </div>
  );
}
