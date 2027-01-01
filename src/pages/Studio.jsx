import { hatchFor } from '../studio/hatch';
import React, { Fragment, Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Home } from 'lucide-react';
import { FIRST_YEAR, STATES, loadTornadoWarnings } from '../warnings/history';
import { FONT, creditBox, withImagery, worldStates, graphicLayout, videoLayout, W, H, stamp, MONTHS, BACKDROPS, DEFAULT_BACKDROP, SAFE_BOTTOM, SAFE_RIGHT, loadCities, cityList, setStyle, setFrame, tilesSettled, siteLogoImage, setMapLabels, DEFAULT_STYLE, setCamAdjust, adjustCam, viewCam, collectCams, preloadBackdrop, FORMATS, setVideoFormat, captionSpot, setGraphicFormat, GRAPHIC_USES, MAP, setRoads, toFrame, setPixelRatio, tilesPending, pixelRatio, S as drawStyle } from '../studio/canvas';
import { FONTS as POST_FONTS, loadFont } from '../radar/post';
import { buildLiveNow, buildLiveOne, warningTime } from '../studio/live';
import { fetchLiveWarnings, loadShapes } from '../radar/providers/warnings';
import { fetchOutlook, outlookUnreachable } from '../broadcast/spc';
import { buildOutlook } from '../studio/outlook';
import { buildReports, loadStormReports, stormDay } from '../studio/reports';
import { buildOnThisDay } from '../studio/history';
import { historyOn, buildEpisodeDay, buildLandfall } from '../studio/weatherHistory';
import { drawCaptions, CAPTION_Y, CAPTION_TOP_Y, CAPTION_PRESETS, DEFAULT_CAPTION_STYLE, buildCues, captionFile } from '../studio/captions';
import { loadTornadoDays, latestTrackDay } from '../studio/tornadoTracks';
import { buildTracksReel } from '../studio/tracksReel';
import { paced } from '../studio/pacing';
import { baseScenes, defaultItems, compose, minLen, newUid, TRANSITIONS, CARD_KINDS, CAMERA_MODES } from '../studio/scenes';
// What each scene camera does, in a line under its buttons.
const CAMERA_HELP = {
  auto: "The template's own camera moves.",
  adjust: "The template's moves, shifted and zoomed by you.",
  custom: 'Your own move: frame the first and last view and Studio glides between them.',
};
import { drawThumbnail, TW, TH, THUMB_LAYOUTS, THUMB_DEFAULTS } from '../studio/thumbnail';
import {
  loadSevere, buildSeverePost, loadRain, buildRainPost, RAIN_PERIODS, loadFlood, buildFloodPost, loadSnow, buildSnowPost, SNOW_KINDS, loadTemps, buildTempsPost,
} from '../studio/posts';
import {
  buildTracksBriefing, loadAlerts, alertShapes, buildAlertsBriefing, defaultAlertColor, loadThreat, buildThreatBriefing, THREATS, threatDays, loadSatellite, buildSatelliteBriefing, SAT_REGIONS, hitCallout, lonLatAt,
} from '../studio/briefing';
import { buildTopThree } from '../studio/topThree';
import { liveWarningInfo, pastWarningInfo, loadRadarScans, buildRadarWarning, RADAR_ARCHIVE_START } from '../studio/radarWarning';
import { paneRects } from '../studio/layouts';
import { loadRadarLoop, buildRadarLoop } from '../studio/radarLoop';
import { newComposition, newElement, boxIn, sizeIn, mapBox } from '../studio/composition/document';
import { exportAdvice } from '../studio/composition/advice';
import { createCompositionEditor } from '../studio/composition/editor';
import { windowAt, poseAt, posedBox } from '../studio/composition/animate';
import { hitTest } from '../studio/composition/geometry';
import { createRenderContext, renderComposition, createMapPanels } from '../studio/composition/render';
import { geoBounds } from '../studio/composition/remix/views';
import { startsFor, startOf } from '../studio/composition/library/startList'; // (the applier loads when one is picked)
import { drawEditorOverlay } from '../studio/composition/overlay';
import { toSnapshotV3, elementFromLayer } from '../studio/composition/migrate';
import { forecastParts, postParts, briefingParts, calloutSig } from '../studio/composition/convert';
import { drawBriefingFacts } from '../studio/briefing';
import { drawPostLegend } from '../studio/posts';
import { designFrom, applyDesign, designFits } from '../studio/composition/designs';
import { listDesigns, putDesign, deleteDesign } from '../studio/designStore';
import { Inspector, LayerList, MapSection } from '../components/studio/composition/Inspector';
import InlineText, { inlineEditable } from '../components/studio/composition/InlineText';
import { Viewport, ViewportBar } from '../components/studio/workspace/Viewport';
import { Library, ContextMenu } from '../components/studio/workspace/Library';
import { presetElements, replacePlan, canBeReplaced } from '../studio/composition/presets';
import { createStatsStore } from '../studio/stats/store';
import { isCountySource, windowOf as countyWindow } from '../studio/stats/countyKinds';
import { loadEvents, paintEvents, drawEventKeys, eventWords, eventProblem } from '../studio/stats/events';
import { isStat, isStatLegend, pinData, liveData, statCredit, statIssues, recordDetails, pieceTheme, themePatches, FINAL_YEAR } from '../studio/stats/elements';
import { chartProblem } from '../studio/stats/draw';
import { STAT_FONTS, MORE_FONTS } from '../studio/stats/fonts';
import { THEMES, THEME_IDS } from '../studio/stats/themes';
import { statsDocument, isStatTemplate, STAT_TEMPLATES, PRELIM_TEMPLATES, DEFAULT_EVENT, DEFAULT_STATE } from '../studio/stats/templates';
import { STATE_NAMES, HAZARDS as STAT_HAZARDS } from '../studio/stats/catalog';
import { buildBusiestDay } from '../studio/busiestDay';
import { buildMonthRisk, buildSeasonSweep, HAZARDS } from '../studio/climo';
import { buildYearVsYear } from '../studio/yearVsYear';
import SUMMARY from '../seo/climatology-summary.json';
// Loaded when first needed: the video encoder (with mp4-muxer) when a video is saved, the brand kit editor when it opens.
const loadRecorder = () => import('../studio/record');
const BrandKitEditor = lazy(() => import('../components/studio/BrandKitEditor'));
const StudioTour = lazy(() => import('../components/studio/StudioTour'));
const StudioHome = lazy(() => import('../components/studio/home/StudioHome'));
const LearnCenter = lazy(() => import('../components/studio/home/LearnCenter'));
const StudioIntro = lazy(() => import('../components/studio/home/StudioIntro'));
const INTRO_KEY = 'ws.studio.intro.v1'; // (home/StudioIntro.jsx) finished or skipped
const TOUR_KEY = 'ws.studio.tour.v1'; // (StudioTour.jsx) seen: not shown again on its own
import { newKit, kitTheme, useImage, kitFontDef, kitFontId, ensureKitFont, drawWatermark } from '../studio/brandKits';
import { useKits, setActiveKit, saveKit as storeKit, removeKit as dropKit, reloadKits } from '../brand/kits';
import { listMedia, renameMedia, deleteMediaSafely } from '../studio/audio';
import { publishInUse, startInUse } from '../studio/inUse';
import { mediaRefsOf } from '../studio/mediaRefs';
import { postTextOf, ownFacts, factRoom } from '../studio/postText';
import { snapshotOf, putSnapshot, loadSnapshot, sweepSnapshots } from '../studio/snapshots';
import { PaletteContext } from '../components/studio/composition/fields';
import { putMedia, getMedia, sweepMedia, decodeAudio, peaksOf, playMix, stopMix, renderMix, startMic, speechParts, joinParts, MAX_AUDIO_BYTES } from '../studio/audio';
import { saveFile, savedMessage, isPhone, shareToSave, saveAll } from '../utils/saveFile';
import { TEMPLATES, THUMB_ITEM, CATEGORIES, POST_DAYS, SIZES } from '../studio/registry';
import { remembered, remember } from '../studio/remember';
import Section from '../components/studio/Section';
import Timeline from '../components/studio/Timeline';
import ProjectsPanel from '../components/studio/ProjectsPanel';
import { putProject, getProject, newProjectId, previewOf, migrateSnapshot, SNAPSHOT_VERSION } from '../studio/projects';
import { fetchBuffered } from '../utils/fetchTimeout.js';
import { encodeSnapshot, decodeSnapshot, sameSnapshot, trimHistory } from '../studio/undoHistory';
import { overBudget, audioBytes, imageBytes, AUDIO_BUDGET, IMAGE_BUDGET } from '../studio/budget';
import useForecast from '../components/studio/forecast/useForecast';
import ForecastToolbar from '../components/studio/forecast/ForecastToolbar';
import { ForecastDetails, ForecastShapes, ForecastCategories, ForecastLegend, ForecastMap, ForecastChecklist, ForecastReferences, ForecastTemplates } from '../components/studio/forecast/ForecastPanel';
import ForecastGuide from '../components/studio/forecast/ForecastGuide';
import { toolOf } from '../studio/forecast/editor.js';
import { nextEdition, editionMessage } from '../studio/series';
import { ModeBar, Hint, btnClass, SectionJump } from '../components/studio/ui';
import { quoteWords } from '../studio/spcText';
const RemixPanel = lazy(() => import('../components/studio/remix/RemixPanel'));
import { relayout } from '../studio/stats/relayout';
import { buildForecastGraphic, forecastCredit, paintForecastAreas, drawForecastMarks, drawForecastLegend, drawLegendColumns, drawLegendRows, marksKeepOut, hasLegend } from '../studio/forecast/render';
import { byOrder } from '../studio/forecast/categories';
import { placesByCategory, placeLabel, PLACES_SOURCE } from '../studio/forecast/places';
import { withAreaOpacity, areaOpacityIn } from '../studio/forecast/shapes';
import { designation as forecastDesignation } from '../studio/forecast/integrity';
import { validText, issuedText } from '../studio/forecast/times';
import { forNewPeriod, migrateForecast } from '../studio/forecast/model';
import { referenceOf, loadReference, radarSiteFor, satelliteBackdrop, REFERENCES } from '../studio/forecast/references';
import { createMapData } from '../studio/composition/mapData';
import { applyCommand } from '../studio/composition/commands';
import { textStylePatches } from '../studio/composition/restyle';
import { resolveBinding, tableRows, pinNow, BINDABLE } from '../studio/composition/bindings';
import { camForBox, boxOfCam, frameToWorld, lonLatToWorld } from '../studio/projection';
import { loadEvent, loadFrame, frameKey, frameRange, FRAME_ZONES, FRAME_MAX_DAYS, packEvent, unpackEvent, focusStorm } from '../studio/outbreak/archive';
import { sameWarning } from '../studio/outbreak/vtec.js';
import { frameDocument, FRAME_PRESETS } from '../studio/outbreak/frameDocument';
import { madeOf, rebind } from '../studio/outbreak/relayout';
import { zoneForStates } from '../studio/zones';
import { createReplay, stormPlace } from '../studio/outbreak/replay';
import { useAnimation } from '../studio/animation/useAnimation';
const AnimationPanel = lazy(() => import('../components/studio/AnimationPanel'));
import { loadTornadoEvent, TORNADO_EVENTS, eventBySlug } from '../studio/tornado/data';
import { createSiteRadar } from '../studio/tornado/siteRadar';
import { tornadoDocument, presetsFor as tornadoPresetsFor, TORNADO_PRESETS } from '../studio/tornado/document';
import { PRODUCT_WORDS } from '../studio/tornado/select';
import { getStation } from '../radar/stations';
import { replayDocument, REPLAY_PRESETS, retime, withPresetReplay, withoutPresetReplay } from '../studio/outbreak/document';
import { paintTimeline, paintLegend, paintBars, paintStates, paintTimeLegend, binsOf, statesOf as frameStates } from '../studio/outbreak/draw';
import { CAMERA_MODES as REPLAY_CAMERAS, highlights } from '../studio/outbreak/camera';
import { LEGENDS } from '../radar/legends';

// Private video studio: data-driven vertical shorts (1080 x 1920) with a timed
// voiceover script. Not linked anywhere and kept out of search engines
// (seo/meta.js, robots.txt); lock it with Cloudflare Access.
//
// Templates (src/studio). Live: Warnings right now, One warning, Severe risk
// outlook, Storm reports. Content: On this day, Top 3 tornado-warned states,
// Busiest tornado warning day, Where tornadoes happen in a month, Season month
// by month, This year vs last year.

// Fonts: the standard ones and the statistics presets' (loaded only when used).
const FONTS = [...POST_FONTS, ...STAT_FONTS, ...MORE_FONTS];

const NO_ITEMS = [];
// The places in each area of a forecast (for a legend that lists them), worded, per forecast and
// count. Cached by the forecast object (an edit makes a new one) and the place list.
let measuring = null; // a canvas for measuring words (the forecast marks' label boxes)
const measureCtx = () => (measuring ||= document.createElement('canvas').getContext('2d'));
// A forecast map's places to name (most severe area first, then the largest others), in world
// coordinates; cached by the forecast object, the place list and the count.
const picksCache = new WeakMap();
function pickList(doc, cities, n) {
  let m = picksCache.get(doc);
  if (!m || m.cities !== cities) picksCache.set(doc, (m = { cities, by: new Map() }));
  if (!m.by.has(n)) {
    const by = placesByCategory(doc, cities, { n });
    // (The map labels a place by its name alone: one name once, so Kansas City, MO and Kansas
    // City, KS never read as the same place twice. Key places first, highest level first; then
    // cities by size. The legend names both, with their states.)
    const named = new Set();
    const key = byOrder(doc.categories || []).reverse().flatMap((c) => by.get(c.id) || []).filter((p) => !named.has(p.name) && (named.add(p.name), true));
    const context = cities.slice(0, 80).filter(([nm]) => !named.has(nm) && (named.add(nm), true));
    m.by.set(n, [...key.map((p) => ({ at: lonLatToWorld([p.lon, p.lat]), name: p.name, key: true })), ...context.map(([nm, , lon, lat]) => ({ at: lonLatToWorld([lon, lat]), name: nm, key: false }))]);
  }
  return m.by.get(n);
}
const placesCache = new WeakMap();
function placesFor(doc, cities, n, withState = true) {
  let m = placesCache.get(doc);
  if (!m || m.cities !== cities) placesCache.set(doc, (m = { cities, by: new Map() }));
  const key = `${n}|${withState}`;
  if (!m.by.has(key)) m.by.set(key, new Map([...placesByCategory(doc, cities, { n })].map(([id, list]) => [id, list.map((p) => (withState ? placeLabel(p) : p.name))])));
  return m.by.get(key);
}
// A saved project's warning that can't be found: shown as unavailable, never replaced by another.
const MISSING_WARNING = "The warning you picked (here, on the radar or in a saved project) isn't available any more: it has ended, or isn't in the record for this date. Nothing has been put in its place: pick a warning from the list to continue.";
// Starting points (docs/studio-creative-experience-plan.md, "one way to start something").
const isStillTemplate = (id) => ['posts', 'forecast'].includes(TEMPLATES.find((x) => x.id === id)?.group);
const statsOver = (r) => Object.fromEntries(['theme', 'year', 'state', 'from', 'to'].filter((k) => r?.[k] != null && r[k] !== '').map((k) => [k, k === 'year' ? Number(r[k]) : r[k]]));
// /studio?template=sMonths&theme=cinematic&format=1x1&year=2024, /studio?warning=<VTEC key>, /studio?intro=1,
// /studio?template=tornadoReplay&event=<slug> (a tornado radar replay page's video).
function recipeFromUrl() {
  if (typeof window === 'undefined') return null;
  const q = new URLSearchParams(window.location.search);
  if (q.get('warning')) return { template: 'bRadar', warning: q.get('warning'), from: 'radar' };
  if (q.get('event') && eventBySlug(q.get('event'))) return { template: 'tornadoReplay', ...(q.get('format') ? { format: q.get('format') } : {}), data: { tornadoSlug: q.get('event') } };
  const r = Object.fromEntries(['template', 'theme', 'format', 'year', 'state', 'from', 'to', 'intro'].filter((k) => q.get(k)).map((k) => [k, q.get(k)]));
  if (r.template && !TEMPLATES.some((x) => x.id === r.template)) delete r.template;
  if (r.theme && !THEME_IDS.includes(r.theme)) delete r.theme;
  return Object.keys(r).length ? r : null;
}
// A briefing's callouts as built from the data: saved or carried-over callout
// edits go back only onto the same data.
const withCalloutBase = (v) => {
  if (v?.callouts) v.calloutBase = JSON.stringify(v.callouts.map((c) => [c.text, c.at]));
  return v;
};
const freshHistory = () => ({ past: [], future: [], last: null, base: null, timer: 0, lastUserAt: -Infinity });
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

// The text to post with a graphic (postText.js): written from it, editable, copied with one click.
// Your edits are kept until the graphic's own words change.
function PostText({ text, onCopied }) {
  const [mine, setMine] = useState(null);
  useEffect(() => setMine(null), [text]);
  const value = mine ?? text;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      onCopied?.('Post text copied.');
    } catch {
      onCopied?.("Couldn't copy automatically. Select the text and copy it.");
    }
  };
  if (!text) return null;
  return (
    <div className="space-y-1 pt-2">
      <span className="text-xs font-semibold text-slate-300">Text for your post</span>
      <textarea value={value} onChange={(e) => setMine(e.target.value)} rows={Math.min(10, value.split(String.fromCharCode(10)).length + 1)} className="w-full resize-y rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm leading-snug text-slate-100" aria-label="Text for your post" />
      <div className="flex items-center gap-2">
        <button type="button" onClick={copy} className="rounded-md border border-slate-700/80 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:bg-slate-800">
          Copy post text
        </button>
        {mine != null && (
          <button type="button" onClick={() => setMine(null)} className="text-[11px] text-sky-300 hover:underline">
            Reset
          </button>
        )}
      </div>
    </div>
  );
}

// Your color for one alert type (the NWS's until you pick one), with a way back to it.
function AlertColorPick({ event, fallback, colors, onColors }) {
  const own = colors[event];
  return (
    <div className="mt-1.5 flex items-center gap-2 text-xs">
      <input
        type="color"
        value={(own || fallback || '#38bdf8').toLowerCase()}
        onChange={(e) => onColors((c) => ({ ...c, [event]: e.target.value }))}
        aria-label={`${event} color`}
        className="h-7 w-9 shrink-0 cursor-pointer rounded border border-slate-700 bg-transparent p-0"
      />
      <span className="flex-1 text-slate-300">{own ? 'Your color' : 'Color (NWS)'}</span>
      {own && (
        <button
          type="button"
          className="text-sky-300 hover:text-sky-200"
          onClick={() =>
            onColors((c) => {
              const { [event]: _, ...rest } = c;
              return rest;
            })
          }
        >
          Use NWS color
        </button>
      )}
    </div>
  );
}

function StudioEditor({ initial = null, hero = null }) {
  const renderAt = performance.now(); // when this update started (see the undo history)
  const now = useMemo(() => new Date(), []);
  const [template, setTemplateState] = useState(() => {
    // /studio?forecast=fSnow (or =1): straight into a custom forecast template (links from the landing pages).
    const q = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('forecast') : null;
    const isFc = (id) => TEMPLATES.some((x) => x.id === id && x.group === 'forecast');
    if (q) return isFc(q) ? q : isFc(remembered('ws.studio.last.forecast', null)) ? remembered('ws.studio.last.forecast', null) : 'fBlank';
    // A starting point from the home screen, the gallery, the intro or a link (?template=, ?warning=).
    if (initial?.template && TEMPLATES.some((x) => x.id === initial.template)) return initial.template;
    const t = remembered('ws.studio.template', 'top3');
    return TEMPLATES.some((x) => x.id === t) ? t : 'top3';
  });
  const setTemplate = (t) => {
    setTemplateState(t);
    setPostView(null);
    setBrief((b) => ({ ...b, title: '', subtitle: '', facts: '' }));
    remember('ws.studio.template', t);
    const g = TEMPLATES.find((x) => x.id === t).group;
    remember(`ws.studio.last.${g === 'posts' || g === 'forecast' ? g : 'video'}`, t);
  };
  // A starting point's statistics settings, used by the first layout (see the statistics effect).
  const pendingStats = useRef(initial?.template && isStatTemplate(initial.template) ? statsOver(initial) : null);
  // YouTube thumbnail (a Posts item): made from one of the videos, so the
  // template stays that video while the Posts tab is shown.
  const [thumbMode, setThumbMode] = useState(false);
  const tplGroup = TEMPLATES.find((x) => x.id === template).group;
  const group = thumbMode ? 'posts' : tplGroup;
  const [style, setStyleState] = useState(() => ({ ...DEFAULT_STYLE, ...remembered('ws.studio.style', {}) }));
  const setTextStyle = (patch) => {
    // A customized layout: each element has its own font, sizes and colors, so the change goes
    // to them too (one undo step), or it would show nowhere.
    if (compRef.current.elements.length && !templateShown()) {
      const patches = textStylePatches(compRef.current, style, patch);
      if (Object.keys(patches).length) {
        markUser();
        setComp(applyCommand(compRef.current, { type: 'updateMany', patches }));
      }
    }
    return setStyleState((st) => {
      const next = { ...st, ...patch };
      remember('ws.studio.style', next);
      return next;
    });
  };
  // Brand kits, shared with the site's post makers (brand/kits.js): the active one brands
  // everything here and there; none = the Weather Spectrum look. Another tab picking a
  // kit applies its look here too.
  const applyKitRef = useRef(null);
  const { kits, kit, error: kitLoadError } = useKits((k) => applyKitRef.current?.(k));
  const kitId = kit?.id || null;
  const setKitId = (id) => setActiveKit(id);
  const [kitEditor, setKitEditor] = useState(null); // { kit, isNew }
  const [kitError, setKitError] = useState(null);
  const fontDef = useMemo(() => {
    const own = kits.find((k) => k.font && kitFontId(k) === style.font);
    return FONTS.find((f) => f.id === style.font) || (own ? kitFontDef(own) : null) || FONTS[0];
  }, [style.font, kits]);
  const [fontReady, setFontReady] = useState(false);
  useEffect(() => {
    let alive = true;
    setFontReady(false);
    (fontDef.kit ? ensureKitFont(fontDef.kit) : loadFont(fontDef))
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
  // The Map section's choice: the template's map and, once the layout is customized, every map panel
  // (each panel can still be set on its own in its inspector). Loading a project or a kit uses setBackdrop alone.
  const chooseBackdrop = (b) => {
    setBackdrop(b);
    const doc = compRef.current;
    const maps = (doc?.elements || []).filter((e) => e.type === 'map' && e.map.basemap !== b);
    if (!maps.length) return;
    markUser();
    setComp(applyCommand(doc, { type: 'updateMany', patches: Object.fromEntries(maps.map((e) => [e.id, { map: { ...e.map, basemap: b } }])) }));
  };
  const [imageryReady, setImageryReady] = useState(false);
  const readyVideo = useRef(null); // the piece whose map imagery has loaded
  const [showSafe, setShowSafe] = useState(false);
  const [libOpen, setLibOpen] = useState(false); // the template list on phones
  // The workspace: view zoom ('fit' or a scale), rulers, grid, panel widths
  // and what's collapsed (remembered), the library's tab, the phone drawer
  // that's open, and the element menu.
  const [viewZoom, setViewZoom] = useState('fit');
  const [viewShown, setViewShown] = useState(1);
  const [rulers, setRulersState] = useState(() => remembered('ws.studio.rulers', false));
  const [gridOn, setGridState] = useState(() => remembered('ws.studio.grid', false));
  const setRulers = (v) => {
    setRulersState(v);
    remember('ws.studio.rulers', v);
  };
  const setGrid = (v) => {
    setGridState(v);
    remember('ws.studio.grid', v);
  };
  const [panels, setPanelsState] = useState(() => ({ left: 248, right: 368, leftOpen: true, ...remembered('ws.studio.panels', {}) }));
  const setPanels = (patch) =>
    setPanelsState((p) => {
      const next = { ...p, ...patch };
      remember('ws.studio.panels', next);
      return next;
    });
  const [libTab, setLibTab] = useState('templates');
  const [sheet, setSheet] = useState(null); // phones: 'library' | 'properties' | null
  // Phones: drawers open at half height so the design stays in view; Taller (or dragging the top edge up) for more room.
  const [sheetTall, setSheetTall] = useState(false);
  const sheetDrag = useRef(null);
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && !window.matchMedia('(min-width: 1024px)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const on = () => setNarrow(!mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  const halfSheet = narrow && (sheet === 'properties' || sheet === 'library') && !sheetTall;
  // The room above a half-height drawer, measured: from the top of the preview to the drawer's top
  // edge. (It was a fixed guess at the header's height, and once the header grew a row the design
  // ran under the drawer.) null: not measured yet (the guess is used for the first frame).
  const fitBox = useRef(null);
  const [sheetRoom, setSheetRoom] = useState(null);
  useLayoutEffect(() => {
    if (!halfSheet) {
      setSheetRoom(null);
      return undefined;
    }
    const measure = () => {
      const box = fitBox.current;
      const head = [...document.querySelectorAll('[data-sheet-head]')].find((x) => x.offsetParent);
      if (!box || !head) return;
      // (offsetTop: where the drawer rests; its slide-in animation moves what getBoundingClientRect sees.)
      const room = Math.floor(head.parentElement.offsetTop - box.getBoundingClientRect().top - 12);
      setSheetRoom((r) => (r === room ? r : room));
    };
    measure();
    const raf = requestAnimationFrame(measure); // (after the drawer and the hidden bars have laid out)
    window.addEventListener('resize', measure);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', measure);
    };
  }, [halfSheet, sheet]);
  const panelScroll = useRef(null); // the properties panel's scrolling part (phones: the section row)
  const [menu, setMenu] = useState(null); // { x, y }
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
  // Your own color for each alert type ({ 'Tornado Watch': '#00ffff' }): the Warnings & advisories
  // and Warning on radar posts. Remembered in this browser and kept with a project.
  const [alertColors, setAlertColors] = useState(() => {
    const v = remembered('ws.studio.alertColors', {});
    return v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, c]) => /^#[0-9a-f]{6}$/i.test(c))) : {};
  });
  useEffect(() => remember('ws.studio.alertColors', alertColors), [alertColors]);
  const [threatKind, setThreatKind] = useState('torn');
  const [threatDay, setThreatDay] = useState(1);
  // The threat outlook's look: area color strength (0.3-1) and hatching weight (hatch.js).
  const [threatFill, setThreatFill] = useState(0.6);
  const [threatHatch, setThreatHatch] = useState('medium');
  const [satRegion, setSatRegion] = useState('us');
  // Warning on radar: live or a past tornado warning; one panel or two.
  const [radarSrc, setRadarSrc] = useState('live');
  const [radarKey, setRadarKey] = useState(() => initial?.warning || null); // (?warning=: the warning picked on the radar)
  const [radarDate, setRadarDate] = useState('2024-05-06');
  const [radarPanes, setRadarPanes] = useState('ref');
  const [radarProd, setRadarProd] = useState('ref'); // the loop video's product
  const [alertsWide, setAlertsWide] = useState(false);
  const [trackDay, setTrackDay] = useState(null); // YYYY-MM-DD; null = the newest surveyed day
  const [trackDays, setTrackDays] = useState(1);
  const [tracksBusiest, setTracksBusiest] = useState(false);
  // Outbreak Replay: the day (UTC date the event starts on) and the preset its layout starts from.
  const [replayDate, setReplayDate] = useState('2026-12-05');
  const [replayPreset, setReplayPreset] = useState('cinematic');
  const [replayLoad, setReplayLoad] = useState(null); // loading progress: { done, total, what }
  // The event kept with the project (a media id): a reopened replay shows exactly what was saved.
  const [replayKept, setReplayKept] = useState(null);
  // One storm of the event ('' = the whole event): a tornado warning's key; its storm is found from
  // the loaded warnings (focusStorm), so choosing one loads nothing new.
  const [replayStorm, setReplayStorm] = useState('');
  const lastReplayData = useRef(null);
  // Tornado warnings in a time frame (the still): a day (local midnight to midnight) or a custom
  // frame, its time zone ('auto': where most warnings were), a state or all; and the preset.
  const [frameSpec, setFrameSpec] = useState({ mode: 'day', day: '2026-12-05', from: '2026-12-05T12:00', to: '2026-12-06T06:00', zone: 'auto', state: '' });
  const [framePreset, setFramePreset] = useState('numbers');
  const isFrame = template === 'warnFrame';
  // Tornado replay: the event (a tornado radar replay page's slug) and the preset.
  const [tornadoSlug, setTornadoSlug] = useState(() => (eventBySlug(initial?.data?.tornadoSlug) ? initial.data.tornadoSlug : TORNADO_EVENTS[0]?.slug || ''));
  const [tornadoPreset, setTornadoPreset] = useState('cinematic');
  const isTornado = template === 'tornadoReplay';
  // Your words for a template: title, second line and facts (one per line); empty = the template's own.
  const [brief, setBrief] = useState(() => ({ title: '', subtitle: '', facts: '', headerStyle: remembered('ws.studio.headerStyle', 'bar') }));
  const briefRef = useRef(brief);
  briefRef.current = brief;
  // The fact lines shown: yours when you've typed them, else the template's (which follow the data).
  const factsOf = (tp) => {
    const own = ownFacts(briefRef.current.facts);
    if (!own.length || !tp?.factLines?.length) return tp?.factLines || [];
    return tp.kind === 'post' ? own.slice(0, factRoom(tp.factLines)) : own;
  };
  const [, setCalloutTick] = useState(0); // re-render the callout list after edits
  const [rebuild, setRebuild] = useState(0); // New project: callouts back to the data's own
  // Undo history (see "Projects and undo" below), and wording waiting for its
  // data to load (a saved project or an undo): { edits, callouts, fresh }.
  const hist = useRef(freshHistory());
  const pending = useRef({ edits: null, callouts: null, fresh: false });
  const drag = useRef(null);
  const [captions, setCaptionsState] = useState(() => remembered('ws.studio.captions', true));
  const setCaptions = (v) => {
    setCaptionsState(v);
    remember('ws.studio.captions', v);
  };
  const [capStyle, setCapStyleState] = useState(() => ({ ...DEFAULT_CAPTION_STYLE, ...remembered('ws.studio.capStyle', {}) }));
  const setCapStyle = (patch) =>
    setCapStyleState((cs) => {
      const next = { ...cs, ...patch };
      remember('ws.studio.capStyle', next);
      return next;
    });
  // What the template's data loader last gave, tagged with the load it belongs to
  // (loadKey, below). Read it as `data`, which is only ever the current load's.
  const [loaded, setData] = useState({ status: 'idle', key: null });
  const [recording, setRecording] = useState(null); // progress 0..1 while recording
  const [message, setMessage] = useState(null);
  // Audio: your music and voiceover (files kept in this browser) and how they play.
  const [audio, setAudio] = useState(null); // { music: { mediaId, name, volume, fadeIn, fadeOut, trim, loop, duck }, voice: { mediaId, name, volume, start } }
  const [bufs, setBufs] = useState({}); // mediaId -> { buffer, peaks } | { loading } | { error }
  const [micRec, setMicRec] = useState(null); // while recording: { mic }
  const [audioMsg, setAudioMsg] = useState(null);
  useEffect(() => {
    [audio?.music?.mediaId, audio?.voice?.mediaId]
      .filter((id) => id && !bufs[id])
      .forEach((id) => {
        setBufs((b) => ({ ...b, [id]: { loading: true } }));
        getMedia(id)
          .then((m) => {
            if (!m) throw new Error('This audio file is no longer saved in this browser.');
            return decodeAudio(m.blob);
          })
          .then((buffer) => setBufs((b) => ({ ...b, [id]: { buffer, peaks: peaksOf(buffer, 2000) } })))
          .catch((err) => setBufs((b) => ({ ...b, [id]: { error: err.message } })));
      });
  }, [audio?.music?.mediaId, audio?.voice?.mediaId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    sweepMedia().catch(() => {}); // files added an hour ago or more and never saved in a project
  }, []);
  const mixTracks = () => {
    const m = audio?.music && bufs[audio.music.mediaId]?.buffer;
    const v = audio?.voice && bufs[audio.voice.mediaId]?.buffer;
    // Your clip scenes' own sound, where you kept it.
    const clips = (comp?.items || [])
      .filter((it) => it.type === 'clip' && it.sound > 0 && bufs[it.mediaId]?.buffer)
      .map((it) => ({ buffer: bufs[it.mediaId].buffer, at: it.start, offset: it.trimIn || 0, dur: it.len, volume: it.sound }));
    return { music: m ? { ...audio.music, buffer: m } : null, voice: v ? { ...audio.voice, buffer: v } : null, clips };
  };
  const audioLoading = [audio?.music?.mediaId, audio?.voice?.mediaId].some((id) => id && bufs[id]?.loading);
  // What Save video will make in this browser, said before it's pressed (QA ST-119): { label, why } | null.
  const [videoOut, setVideoOut] = useState(null);
  const logoImg = useImage(kit?.logo);
  const markImg = useImage(kit?.mark);
  const watermarkImg = useImage(kit?.watermark?.on ? (kit.watermark.source === 'upload' ? kit.watermark.image : kit.watermark.source === 'mark' ? kit.mark || kit.logo : kit.logo) : null);
  const canvas = useRef(null);
  const playing = useRef(null);
  const [time, setTime] = useState(0);

  const uses = TEMPLATES.find((x) => x.id === template).uses;
  const [format, setFormatState] = useState(() => (initial?.format && FORMATS[initial.format] && !isStillTemplate(initial.template) ? initial.format : FORMATS[remembered('ws.studio.format', '9x16')] ? remembered('ws.studio.format', '9x16') : '9x16'));
  const setFormat = (f) => {
    setFormatState(f);
    remember('ws.studio.format', f);
  };
  // The shape videos are built and drawn in (thumbnails: the landscape frame, the widest map).
  const vFormat = thumbMode ? '16x9' : format;
  setVideoFormat(vFormat, { noMap: uses === 'yoy' });
  const vSize = FORMATS[vFormat].size;
  // Graphics have their own shape (4:5 as they came).
  const [gFormat, setGFormatState] = useState(() => (initial?.format && FORMATS[initial.format] && isStillTemplate(initial.template) ? initial.format : FORMATS[remembered('ws.studio.gformat', '4x5')] ? remembered('ws.studio.gformat', '4x5') : '4x5'));
  const setGFormat = (f) => {
    setGFormatState(f);
    remember('ws.studio.gformat', f);
  };
  setGraphicFormat(gFormat);
  // Roads and small towns on close-ups (a design setting).
  const [roads, setRoadsState] = useState(() => remembered('ws.studio.roads', true));
  const setRoadsOn = (on) => {
    setRoadsState(on);
    remember('ws.studio.roads', on);
  };
  setRoads(roads);
  const gSize = FORMATS[gFormat].size;
  // Custom forecasts (src/studio/forecast): the document, the editor and the tools.
  const redrawNow = useRef(null);
  const fx = useForecast({ active: tplGroup === 'forecast', template, canvasRef: canvas, redraw: () => redrawNow.current?.(), brandName: kit?.brandName || '' });
  const fcLook = fx.doc ? JSON.stringify(fx.doc.map) : '';
  const fcReady = !!fx.doc && fx.doc.kind === template;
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
            : uses === 'radarLoop'
            ? ['rl', radarSrc, radarKey, radarDate, radarProd, liveTick]
            : uses === 'reports'
              ? ['r', reportsBack, liveTick]
              : uses === 'history'
                ? ['h', histMo, histDy]
                : uses === 'tracks'
                ? ['t', trackDay, trackDays]
                : uses === 'replay'
                ? template === 'warnFrame'
                  ? ['wf', frameKey(frameSpec), replayKept]
                  : template === 'tornadoReplay'
                    ? ['tr', tornadoSlug]
                    : ['rp', replayDate, replayKept]
                : uses === 'anim'
                ? ['an', template]
                : uses === 'post'
                  ? ['ps', template, template === 'pRain' ? rainLayer : template === 'pTemps' ? 0 : Math.min(postDay, POST_DAYS[template] || 1), template === 'pSnow' ? snowKind : 0, liveTick, template === 'bAlerts' ? alertEvent : template === 'bThreat' ? `${threatKind}${threatDay}` : template === 'bSat' ? satRegion : template === 'bTracks' ? `${trackDay}|${trackDays}` : template === 'bRadar' ? `${radarSrc}|${radarKey}|${radarDate}|${radarPanes}` : 0]
                  : uses === 'forecast'
                    ? ['f']
                    : uses === 'stats'
                      ? ['s']
                      : ['c', hazard]
  );
  // Right after a change of template or setting, until the loader below runs,
  // the stored data still belongs to the previous one (another template's
  // data has other fields): never read it as this one's. (QA ST-004)
  const data = useMemo(() => (loaded.key === loadKey ? loaded : { status: 'loading', key: loadKey }), [loaded, loadKey]);
  // Custom forecasts are graphics too (shapes, export), drawn from your own forecast.
  const isForecast = tplGroup === 'forecast';
  const isPost = tplGroup === 'posts' || isForecast;
  const shapeNow = useRef('9x16');
  shapeNow.current = thumbMode ? '16x9' : isPost ? gFormat : vFormat; // the shape your elements are shown and edited in
  const fcBlocked = isForecast && fx.problems.errors.length > 0; // not finished: no image yet
  const isBriefing = !!TEMPLATES.find((x) => x.id === template).briefing;
  const postDayN = Math.min(postDay, POST_DAYS[template] || 1);
  const isLive = uses === 'live' || uses === 'outlook' || uses === 'reports' || (uses === 'radarLoop' && radarSrc === 'live');

  // Load what the template needs, and the state outlines.
  useEffect(() => {
    let alive = true;
    // Replay loads are cancelled when what's loaded changes (another project, day or event): their
    // requests stop, and a tornado replay's radar made for a load nobody will use is let go.
    const loadCtl = new AbortController();
    let madeSite = null;
    let adopted = false;
    setData({ status: 'loading', key: loadKey });
    // The warnings to pick from (with drawn areas), and the one picked (Warning on radar).
    const pickRadarWarning = async () => {
      let list;
      if (radarSrc === 'live') {
        list = (await fetchLiveWarnings()).filter((w) => w.geometry).map(liveWarningInfo);
        if (!list.length) throw new Error('No warnings with a drawn area are in effect right now. Try a past tornado warning.');
      } else {
        const [y, m, d] = radarDate.split('-').map(Number);
        const day = (w) => new Date(w.issued.getTime() - 6 * 3600e3).toISOString().slice(0, 10); // the day in Central Standard Time
        list = (await loadTornadoWarnings({ kind: 'month', year: y, month: m }, now)).filter((w) => day(w) === radarDate).map(pastWarningInfo);
        if (!list.length) throw new Error(`No tornado warnings on record for ${new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric' })}.`);
      }
      // A warning picked before (a saved project's) is used only if it's still there: never another in its place.
      return { list, warn: radarKey ? list.find((w) => w.key === radarKey) || null : list[0] };
    };
    const job =
      uses === 'forecast'
        ? loadCities().then(() => ({ asOf: new Date() })) // your own forecast: nothing official to load
        : uses === 'stats' || uses === 'anim'
        ? Promise.resolve({ asOf: new Date() }) // statistics (element by element) and Animation Corner load their own records
        : uses === 'radarLoop'
        ? Promise.all([pickRadarWarning(), loadCities()]).then(async ([{ list, warn }]) => ({ list, warn, loop: warn ? await loadRadarLoop(warn, radarProd) : null, asOf: new Date() }))
        : uses === 'live'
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
        : uses === 'replay'
        ? Promise.all([
            (replayKept && template !== 'tornadoReplay'
              ? // The event kept with this project: as it was loaded, never quietly replaced by today's archive.
                lastReplayData.current?.keptId === replayKept
                ? Promise.resolve(lastReplayData.current)
                : getMedia(replayKept).then((m) => {
                    if (!m?.blob) throw Object.assign(new Error("The event kept with this project is no longer in this browser, so it can't be shown as saved. Load the archive again to replay the day as the archive has it now."), { code: 'KEPT_GONE' });
                    return unpackEvent(m.blob).then((ev) => Object.assign(ev, { keptId: replayKept }));
                  })
              : template === 'tornadoReplay'
                ? loadTornadoEvent(tornadoSlug, { signal: loadCtl.signal, onProgress: (done, total, what) => alive && setReplayLoad({ done, total, what }) }).then(async (ev) => {
                    // The event's radar: reflectivity first (every preset shows it); the others when a map needs them.
                    ev.siteRadar = madeSite = createSiteRadar({ site: getStation(eventBySlug(tornadoSlug).radar), level3: ev.level3, win: ev.win });
                    await ev.siteRadar.ensure('ref', (done, total) => alive && setReplayLoad({ done, total, what: `${ev.site.icao} reflectivity scans` }));
                    return ev;
                  })
              : template === 'warnFrame'
                ? loadFrame(frameSpec, { signal: loadCtl.signal, zoneOf: zoneForStates, onProgress: (done, total, what) => alive && setReplayLoad({ done, total, what }) })
                : loadEvent({ date: replayDate }, { signal: loadCtl.signal, onProgress: (done, total, what) => alive && setReplayLoad({ done, total, what }) })
            ).then((ev) => {
              if (ev.frame && !ev.lives.length) throw new Error(`No tornado warnings were issued ${ev.frame.mode === 'range' ? 'in this time frame' : 'on this day'}${ev.frame.state ? ` in ${STATES[ev.frame.state] || ev.frame.state}` : ''}, as the NWS archive has it. Try another ${ev.frame.mode === 'range' ? 'time frame' : 'day'}.`);
              if (ev.siteRadar) {
                lastReplayData.current = ev;
                return ev;
              }
              if (!ev.event) throw new Error(`No tornado warnings are on record for ${new Date(`${replayDate}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric' })} (from midnight UTC that day to noon UTC the next). Try another date.`);
              lastReplayData.current = ev;
              return ev;
            }),
            loadCities(),
          ]).then(([replayEvent]) => (alive && setReplayLoad(null), { replayEvent, asOf: new Date() }))
        : uses === 'tracks'
        ? trackDay
          ? Promise.all([loadTornadoDays(trackDay, trackDays), loadCities()]).then(([tracks]) => ({ tracks }))
          : new Promise(() => {}) // waits for the newest surveyed day, which reloads
        : uses === 'post'
        ? Promise.all([
            template === 'bRadar'
              ? (async () => {
                  const { list, warn } = await pickRadarWarning();
                  const radar = warn ? await loadRadarScans(warn, radarPanes, warn.live ? new Date() : new Date(warn.issued.getTime() + 60e3)) : null;
                  return { list, warn, radar };
                })()
              : template === 'bAlerts'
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
      .then(([d, states]) => {
        if (!alive) return;
        adopted = true; // (the loaded event's radar now belongs to the data: let go when it changes)
        setData({ status: 'ok', ...d, states, key: loadKey });
      })
      .catch((err) => alive && setData({ status: 'error', error: err.message, key: loadKey }));
    return () => {
      alive = false;
      loadCtl.abort();
      if (!adopted) madeSite?.dispose();
    };
  }, [loadKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const T = kitTheme(kit, logoImg);
  const badgeLogo = kit ? markImg || logoImg : null; // the badge on video maps: the small mark when there is one
  // Active warnings for the picker: most urgent first, newest first within a type.
  const liveList = useMemo(
    () => (data.live ? data.live.slice().sort((a, b) => a.type.rank - b.type.rank || Date.parse(b.sent) - Date.parse(a.sent)) : []),
    [data.live]
  );
  // Stable when there's no list: a new [] each render would rebuild the video every render (and run the browser out of memory).
  const histList = data.histItems || NO_ITEMS;
  // Outbreak Replay: the loaded event, frame by frame (src/studio/outbreak/replay.js). Its settings
  // live in the composition (doc.replay) and are applied by the effect after the composition.
  const replay = useMemo(() => {
    const ev = data.replayEvent;
    if (!ev) return null;
    return createReplay((!ev.frame && !ev.siteRadar && replayStorm && focusStorm(ev, replayStorm)) || ev, {});
  }, [data.replayEvent, replayStorm]);
  useEffect(() => () => replay?.dispose(), [replay]);
  // A tornado replay's radar belongs to its loaded event (replays made from it come and go with the
  // storm choice): let go, with its loads cancelled, when another event is loaded or Studio closes.
  useEffect(() => {
    const site = data.replayEvent?.siteRadar;
    return () => site?.dispose();
  }, [data.replayEvent]);
  // Radar tiles arriving: the still preview draws again (once a frame at most).
  useEffect(() => {
    if (!replay) return undefined;
    let raf = 0;
    const off = replay.radar.onChange(() => {
      if (replay.site) setSiteTick((n) => n + 1);
      if (raf || drawMode.current === 'export') return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        if (drawMode.current !== 'export') redrawNow.current?.();
      });
    });
    return () => {
      off();
      cancelAnimationFrame(raf);
    };
  }, [replay]); // eslint-disable-line react-hooks/exhaustive-deps
  const [replayTick, setReplayTick] = useState(0); // the replay's settings changed (its length too)
  const [, setSiteTick] = useState(0); // a tornado replay's radar product loaded (its status shows)
  const replayT = useRef(0); // the video time being drawn (the replay's words follow it)
  const lastSiteScans = useRef(""); // (export) the scans the previous tornado replay frame drew
  // Your own elements over the piece: a composition document
  // (src/studio/composition) edited by the composition editor. The template's
  // graphic is its locked "template" element (drawn by the template).
  // (Declared before the piece is built: Animation Corner's settings live in it.)
  const blankComposition = (format) => {
    const d = newComposition({ format, kind: 'graphic' });
    return { ...d, canvas: { ...d.canvas, background: { type: 'template' } }, elements: [newElement('template', { id: 'template', name: 'Template', locked: true, box: { x: 0, y: 0, w: d.canvas.w, h: d.canvas.h } })] };
  };
  const [cdoc, setCompState] = useState(() => blankComposition('9x16'));
  const compRef = useRef(cdoc);
  compRef.current = cdoc;
  // Animation Corner (src/studio/animation): loads its data, drives its controller and lays out
  // its composition; the composition holds its settings (doc.anim).
  const anim = useAnimation({ active: uses === 'anim', template, cdoc, setComp: (d) => setComp(d), format: vFormat });
  // Builds the piece from the data (the template's own graphic or video).
  // Also called for another shape when customizing a layout (its camera there).
  const buildPiece = () => {
    if (data.status !== 'ok') return null;
    try {
      if (data.key !== loadKey) return null;
      const o = { hook: hook.trim() || null, accent: style.accent || T.accentSolid, footer: T.footName, logo: isPost ? T.logo : badgeLogo, branded: T.branded, backdrop };
      setFrame(isForecast ? 'forecast' : isBriefing ? 'briefing' : isPost ? 'post' : 'video');
      if (isForecast) {
        if (!fcReady) return null;
        return buildForecastGraphic({ getDoc: () => typingGetDoc(), refs: fx.refData, opts: { ...o, logo: T.logo, states: data.states, brandName: kit?.brandName || '' }, look: JSON.parse(fcLook) });
      }
      // A statistics graphic: the composition is the piece (the template only lays it out); this draws its background.
      if (uses === 'stats')
        return {
          still: true,
          duration: 0,
          fileBase: `statistics-${(TEMPLATES.find((x) => x.id === template)?.label || 'graphic').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`,
          title: TEMPLATES.find((x) => x.id === template)?.label || '',
          parts: { kind: 'stats' },
          draw: (ctx) => {
            const bg = compRef.current.canvas.background;
            const W = ctx.canvas.width;
            const H = ctx.canvas.height;
            ctx.save();
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            if (bg?.type === 'gradient') {
              const a = ((bg.angle || 0) * Math.PI) / 180;
              const r = (Math.abs(Math.cos(a)) * W + Math.abs(Math.sin(a)) * H) / 2;
              const g = ctx.createLinearGradient(W / 2 - Math.cos(a) * r, H / 2 - Math.sin(a) * r, W / 2 + Math.cos(a) * r, H / 2 + Math.sin(a) * r);
              for (const [at, c] of bg.stops) g.addColorStop(at, c);
              ctx.fillStyle = g;
            } else ctx.fillStyle = bg?.type === 'solid' ? bg.color : '#0b1220';
            ctx.fillRect(0, 0, W, H);
            ctx.restore();
          },
        };
      // Animation Corner: the composition is the piece; its controller draws the maps and its own elements.
      if (uses === 'anim') return anim.piece();
      // Outbreak Replay: the composition is the piece (laid out per preset and shape); this draws its background.
      if (uses === 'replay' && replay?.still) {
        // Tornado warnings in a time frame: a still; the composition is the piece.
        const f = replay.frame;
        return {
          still: true,
          duration: 0,
          fileBase: `tornado-warnings-${f.mode === 'range' ? `${f.from.replace('T', '-').replace(':', '')}-to-${f.to.replace('T', '-').replace(':', '')}` : f.day}${f.state ? `-${f.state.toLowerCase()}` : ''}`,
          title: 'Tornado warnings',
          parts: { kind: 'replay', replay },
          draw: (ctx) => {
            ctx.save();
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.fillStyle = compRef.current.canvas.background?.color || '#070b14';
            ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
            ctx.restore();
          },
        };
      }
      if (uses === 'replay') {
        if (!replay || replay.still) return null;
        return {
          duration: replay.length(),
          fileBase: replay.site ? `tornado-replay-${data.replayEvent.date}` : `outbreak-replay-${replayDate}${replay?.storm ? `-${replay.storm.key.split('.').filter((x, i) => i === 0 || i === 3).join('-').toLowerCase()}` : ''}`,
          title: replay.site ? 'Tornado replay' : 'Outbreak Replay',
          parts: { kind: 'replay', replay },
          draw: (ctx) => {
            ctx.save();
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.fillStyle = '#05080f';
            ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
            ctx.restore();
          },
        };
      }
      if (isPost) {
        const po = { ...o, states: data.states, brief: () => typingBrief() }; // (read at each draw: typing over a title draws it blank)
        if (template === 'bRadar') {
          if (!data.post.warn) throw new Error(MISSING_WARNING);
          const own = alertColors[data.post.warn.title];
          return buildRadarWarning(own ? { ...data.post.warn, color: own } : data.post.warn, data.post.radar, po);
        }
        if (template === 'bAlerts') return buildAlertsBriefing(data.post, { ...po, alertColor: alertColors[data.post.event] }, alertsWide);
        if (template === 'bThreat') return buildThreatBriefing(data.post, { ...po, threatLook: { fill: threatFill, hatch: threatHatch } });
        if (template === 'bSat') return buildSatelliteBriefing(data.post, po);
        if (template === 'bTracks') return buildTracksBriefing(data.post, po, tracksBusiest);
        if (template === 'pSevere') return buildSeverePost(data.post, po);
        if (template === 'pRain') return buildRainPost(data.post, po, rainZoom);
        if (template === 'pFlood') return buildFloodPost(data.post, po);
        if (template === 'pSnow') return buildSnowPost(data.post, po);
        return buildTempsPost(data.post, tempWhich, tempOffset, po);
      }
      if (template === 'live') return buildLiveNow(data.live.filter((w) => !LIVE_SKIP.has(w.type.event)), data.states, o, data.asOf);
      if (template === 'liveOne') {
        const w = liveKey ? liveList.find((x) => x.key === liveKey) : liveList[0];
        if (!w) throw new Error(liveList.length ? MISSING_WARNING : 'No warnings are in effect right now.');
        return buildLiveOne(w, data.states, o, data.asOf);
      }
      if (template === 'tracksReel') return buildTracksReel(data.tracks, data.states, o, tracksBusiest);
      if (template === 'radarLoop') {
        if (!data.warn) throw new Error(MISSING_WARNING);
        return buildRadarLoop(data.warn, data.loop, data.states, o);
      }
      if (template === 'outlook') return buildOutlook(data.outlook, outlookDay, data.states, o);
      if (template === 'reports') return buildReports(data.reports, data.day, data.states, o, reportsBack === 0);
      if (template === 'onthisday') {
        const it = histKey ? histList.find((x) => x.key === histKey) : histList[0];
        if (!it && histList.length) throw new Error("The event saved with this project isn't on record for this date any more. Nothing has been put in its place: pick one from the list.");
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
  };
  const video = useMemo(() => withCalloutBase(buildPiece()), [vFormat, gFormat, rebuild, replay, replayTick, anim.anim, anim.tick, data, template, month, hook, backdrop, liveKey, histList, histKey, rainZoom, tempWhich, tempOffset, alertsWide, alertColors, tracksBusiest, threatFill, threatHatch, style.accent, T.accentSolid, T.footName, T.logo, T.branded, badgeLogo, fcReady, fcLook, kit?.brandName, fx.refData]); // eslint-disable-line react-hooks/exhaustive-deps
  // Your own wording for script lines (index -> text). Kept in saved projects only.
  const [edits, setEdits] = useState({});
  // Your caption edits on the script's captions ({ key: { orig, text, dFrom, dTo, on } }) and captions you added.
  const [capEdits, setCapEdits] = useState({});
  const [capExtra, setCapExtra] = useState([]);
  const [sceneItems, setSceneItems] = useState(null); // your scene list (scenes.js), or null
  // Your video clips: mediaId -> a muted <video> (its sound goes through the mix).
  const clipEls = useRef(new Map());
  const [clipTick, setClipTick] = useState(0); // a clip loaded or landed on a frame: draw again
  // While a video is being made, its own players (fresh, loaded for it).
  const exportEls = useRef(null);
  // For drawing: while a video is being made, the frame is drawn from its players.
  const ensureClip = (id) => (exportEls.current ? exportEls.current.get(id) || null : previewClip(id));
  // The preview's own player for a clip. Moving the preview (scrubbing, playing, editing while a
  // video is made) seeks only these, never the players the video is being made from: the saved
  // frames showed the preview's moment of a clip when it did (scripts/e2e/render-overlap.mjs).
  const previewClip = (id) => {
    if (!id || clipEls.current.has(id)) return clipEls.current.get(id) || null;
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    clipEls.current.set(id, v);
    v.addEventListener('loadeddata', () => setClipTick((n) => n + 1));
    v.addEventListener('seeked', () => setClipTick((n) => n + 1));
    getMedia(id)
      .then((m) => {
        if (m && clipEls.current.get(id) === v) v.src = URL.createObjectURL(m.blob); // (not if it was let go meanwhile)
      })
      .catch(() => {});
    return v;
  };
  // A clip player lets go of its file (the file stays saved in this browser).
  const releaseClip = (v) => {
    v.pause();
    if (v.src.startsWith('blob:')) URL.revokeObjectURL(v.src);
    v.removeAttribute('src');
    v.load();
  };
  const clipSource = useMemo(() => ({ get: (id) => ensureClip(id) }), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(
    () => () => {
      for (const v of clipEls.current.values()) releaseClip(v);
      clipEls.current.clear();
    },
    [] // eslint-disable-line react-hooks/exhaustive-deps
  );
  // Outbreak Replay: the composition's replay settings drive the replay (its length too).
  const replayCfg = JSON.stringify(cdoc.replay || null);
  useEffect(() => {
    if (!replay || !cdoc.replay) return;
    replay.set(cdoc.replay);
    setReplayTick((n) => n + 1);
  }, [replay, replayCfg]); // eslint-disable-line react-hooks/exhaustive-deps
  // ...and its layout: made when an event loads for the template, or another preset is chosen
  // (not when a saved project of it opens: its own layout stays).
  // A storm's kicker: "TORNADO WARNING · SILOAM SPRINGS, AR" (its place as its first warning gave it).
  const stormKicker = (rp) => {
    const p = stormPlace(rp);
    return `${rp.tornado.length === 1 ? 'TORNADO WARNING' : 'TORNADO WARNINGS'}${p ? ` · ${p.toUpperCase()}` : ''}`;
  };
  const replayInfo = (rp) => {
    const a = rp.stats(1e9);
    return {
      date: replayDate,
      storm: rp.storm?.key,
      kicker: rp.storm ? stormKicker(rp) : undefined,
      title: rp.dates(),
      sub: rp.region(),
      // (One storm is framed with the country around it: where it came from before its warning, and
      // the radar around it, not only the warned area.)
      box: rp.storm ? [rp.event.box[0] - 0.6, rp.event.box[1] - 0.45, rp.event.box[2] + 0.6, rp.event.box[3] + 0.45] : rp.event.box || [-104, 29, -88, 38],
      core: rp.storm ? null : rp.core(),
      counts: { pds: a.pds, observed: a.observed, emergencies: a.emergencies, reports: rp.reports.length },
      playback: cdoc.replay?.playback,
    };
  };
  // The time frame's layout: its title from the frame itself, its counts for which counters show.
  const frameInfo = (rp) => {
    const a = rp.stats(0);
    const f = rp.frame;
    const title = f.mode === 'range' ? rp.dates() : new Date(f.start).toLocaleDateString('en-US', { timeZone: rp.zone, month: 'long', day: 'numeric', year: 'numeric' });
    // (The data's own key, as asked for: 'auto' stays 'auto', so the kept copy matches.)
    const key = data.replayEvent?.date || frameKey(f);
    return {
      date: key,
      kicker: f.state ? `TORNADO WARNINGS · ${(STATES[f.state] || f.state).toUpperCase()}` : 'TORNADO WARNINGS',
      title,
      box: rp.event.box || [-104, 29, -88, 38],
      core: rp.core(),
      counts: { pds: a.pds, observed: a.observed, emergencies: a.emergencies },
      per: binsOf(rp).per,
      states: frameStates(rp).length,
      colorBy: compRef.current.replay?.frame && compRef.current.replayTemplate?.date === key ? compRef.current.replay.look?.warnings?.colorBy : undefined,
    };
  };
  // A tornado replay's layout: the event page's place, date, rating and facts; the path framed.
  const tornadoInfo = (rp) => {
    const te = rp.tornadoEvent;
    const ev = data.replayEvent;
    return {
      date: ev.date,
      place: te.place,
      dateText: te.dateText,
      rating: te.rating,
      box: ev.event.box,
      facts: te.facts,
      switchAt: rp.firstObserved(),
      dualPol: te.dualPol,
      playback: compRef.current.replay?.tornado ? compRef.current.replay.playback : undefined,
    };
  };
  const startReplay = (pick = isFrame ? framePreset : isTornado ? tornadoPreset : replayPreset, { fresh = false } = {}) => {
    if (!replay) return;
    // (A preset kept to the owner's own copy is never laid out on the site, whatever asks for it.)
    const preset = !import.meta.env.DEV && REPLAY_PRESETS.some((p) => p.local && p.id === pick) ? 'cinematic' : pick;
    const any = compRef.current.elements.some((e) => e.type !== 'template');
    if (any) markUser();
    compEditor.state.sel = [];
    // (What the template wrote, so new data later changes only that: relayout.js.)
    const marked = (d) => ({ ...d, replayTemplate: { ...d.replayTemplate, name: d.name, made: madeOf(d) } });
    // New data (another day, time frame, state or event) for a piece already made: your piece stays,
    // pointed at the new data. (Another preset, or another template's piece, is laid out afresh.)
    const keep = fresh && keepLayout.current;
    keepLayout.current = false;
    const kept = (next) => (keep ? rebind(compRef.current, next) : null);
    if (replay.still) {
      const info = frameInfo(replay);
      const next = marked(frameDocument(preset, gFormat, info));
      const mine = kept(next);
      if (mine) {
        setComp(mine);
        // A starting point frames the new data's warnings (your edits, words and brand stay).
        if (startOf(mine)) restart(mine, info.box);
        return;
      }
      // Another preset keeps the colors you chose (and the kept copy of the data).
      if (!fresh && compRef.current.replay?.date === info.date) next.replay = { ...next.replay, ...compRef.current.replay, preset, look: { ...compRef.current.replay.look, warnings: { ...(compRef.current.replay.look?.warnings || {}), colorBy: next.replay.look.warnings.colorBy } } };
      setComp(next);
      return;
    }
    if (replay.site) {
      const info = tornadoInfo(replay);
      // (A preset the event can't have, Debris signature without dual-pol, falls back to Cinematic.)
      const id = tornadoPresetsFor(info).some((p) => p.id === preset) ? preset : 'cinematic';
      const next = marked(tornadoDocument(id, vFormat, info));
      const mine = kept(next);
      if (mine) return setComp(mine);
      if (!fresh && compRef.current.replay?.tornado && compRef.current.replay.date === info.date) next.replay = { ...compRef.current.replay, preset: id };
      setComp(next);
      return;
    }
    const next = marked(replayDocument(preset, vFormat, replayInfo(replay)));
    const mine = kept(next);
    if (mine) return setComp(mine);
    // Another preset keeps your timing, look and layers (a fresh start doesn't).
    const was = compRef.current.replay?.preset;
    if (!fresh && compRef.current.replay?.date === replayDate && sameWarning(compRef.current.replay.storm || '', replayStorm)) next.replay = { ...compRef.current.replay, preset };
    // (Another storm of the same data: the data's kept copy stays.)
    else if (compRef.current.replay?.date === replayDate && compRef.current.replay.kept && !compRef.current.replay.frame) Object.assign(next.replay, { kept: compRef.current.replay.kept, keptAt: compRef.current.replay.keptAt });
    // (Raw and Warnings only set their own timing, layers and look; leaving one puts those back.)
    if (was && was !== preset) next.replay = withoutPresetReplay(was, next.replay);
    next.replay = withPresetReplay(preset, next.replay);
    setComp(next);
  };
  // Set when you change the data of a piece you've made (not when a template is picked or a
  // project opened): the next layout keeps your piece.
  const keepLayout = useRef(false);
  // The loaded event is kept with the piece as soon as it's laid out (one small file), so saving
  // and reopening shows exactly this. The doc names it (doc.replay.kept).
  const keepReplay = async (ev) => {
    const blob = await packEvent(ev);
    const id = await putMedia(blob, ev.frame ? `Tornado warnings data, ${ev.frame.mode === 'range' ? `${ev.frame.from} to ${ev.frame.to}` : ev.frame.day}` : `Outbreak Replay data, ${replayDate}`);
    ev.keptId = id;
    lastReplayData.current = ev;
    const cur = compRef.current;
    if (!cur.replay || cur.replay.date !== ev.date) return;
    setComp({ ...cur, replay: { ...cur.replay, kept: id, keptAt: ev.loaded } });
    setReplayKept(id);
  };
  useEffect(() => {
    const ev = data.replayEvent;
    // (A tornado replay's archive doesn't change: it's loaded again, not kept.)
    if (uses !== 'replay' || !ev || ev.siteRadar || !cdoc.replay || cdoc.replay.kept || cdoc.replay.date !== ev.date) return;
    keepReplay(ev).catch(() => {}); // (not kept: the piece still works; it reloads from the archive when reopened)
  }, [data.replayEvent, cdoc.replay?.kept, cdoc.replay?.date, template]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (uses === 'replay' && cdoc.replay?.kept && cdoc.replay.kept !== replayKept) setReplayKept(cdoc.replay.kept);
  }, [cdoc.replay?.kept, template]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (uses !== 'replay' || !replay) return;
    const rt = compRef.current.replayTemplate;
    if (replay.site) {
      const same = rt?.date === data.replayEvent?.date && !!compRef.current.replay?.tornado;
      if (same && rt?.preset === tornadoPreset) return;
      startReplay(tornadoPreset, { fresh: !same });
      return;
    }
    if (replay.still) {
      // (A replay's layout or another frame's: laid out again for this one.)
      const key = data.replayEvent?.date || frameKey(replay.frame);
      if (rt?.date === key && rt?.preset === framePreset && compRef.current.replay?.frame) return;
      startReplay(framePreset, { fresh: rt?.date !== key || !compRef.current.replay?.frame });
      return;
    }
    // (A project saved before canonical warning keys names its storm without the year: the same storm.)
    const same = rt?.date === replayDate && sameWarning(rt?.storm || '', replay.storm?.key || '');
    if (same && rt?.preset === replayPreset && !compRef.current.replay?.frame) return;
    startReplay(replayPreset, { fresh: !same || !!compRef.current.replay?.frame });
  }, [replay, replayPreset, framePreset, tornadoPreset, template]); // eslint-disable-line react-hooks/exhaustive-deps
  const [, setCompTick] = useState(0); // the selection changed
  const compRaf = useRef(0);
  const setComp = (next, { live = false } = {}) => {
    compRef.current = next;
    if (live) {
      // During a drag: drawn on the next frame, React state at most once a frame.
      requestAnimationFrame(() => redrawNow.current?.());
      if (!compRaf.current)
        compRaf.current = requestAnimationFrame(() => {
          compRaf.current = 0;
          setCompState(compRef.current);
        });
      return;
    }
    if (compRaf.current) {
      cancelAnimationFrame(compRaf.current);
      compRaf.current = 0;
    }
    setCompState(next);
  };
  const clipboard = useRef(null);
  // ---------- Time in videos (animate.js): what's on screen at the frame last drawn, and where.
  const clock = useRef(0); // the moment last drawn
  const compNow = useRef(null); // the scene list's timeline (compose)
  const durNow = useRef(0);
  const sceneSpan = (uid) => {
    const it = compNow.current?.items.find((x) => x.uid === uid);
    return it ? { start: it.start, len: it.len } : null;
  };
  const moving = () => !!videoNow.current?.draw && !videoNow.current.still;
  const shapeK = () => {
    const doc = compRef.current;
    const f = shapeNow.current;
    return doc.variants?.[f]?.k ?? sizeIn(doc, f)[0] / doc.canvas.w;
  };
  // An element as it is now (box in the shape given): its motion applied, or null when it isn't showing.
  const poseEl = (el) => {
    const t = moving() ? clock.current : null;
    const w = windowAt(el, t, { scene: sceneSpan, duration: durNow.current });
    if (!w) return null;
    if (!el.anim || t == null) return el;
    const p = poseAt(el, w);
    return { ...el, box: posedBox(el.box, p, shapeK()), rotation: p.rotation, ...(p.view ? { map: { ...el.map, view: p.view } } : {}) };
  };
  // The moment on an element's own clock the preview is on (null: not showing, or a still).
  const keyTime = (el) => {
    if (!moving()) return null;
    const w = windowAt(el, clock.current, { scene: sceneSpan, duration: durNow.current });
    return w ? Math.round(w.local * 100) / 100 : null;
  };
  // Your scene on screen now (a "Your scene" in the scene list), or null.
  const layoutNow = () => (moving() ? compNow.current?.items.find((x) => x.type === 'layout' && clock.current >= x.start && clock.current < x.start + x.len) || null : null);
  // New elements join the scene on screen: their times counted from its start.
  const adopt = (els) => {
    const it = layoutNow();
    if (!it) return els.map((e) => (e.scene ? { ...e, scene: undefined } : e));
    const local = (x) => (x == null ? x : Math.max(0, Math.min(it.len, Math.round((x - it.start) * 10) / 10)));
    return els.map((e) => ({ ...e, scene: it.uid, ...(e.time && !e.scene ? { time: { from: local(e.time.from), to: local(e.time.to) } } : {}) }));
  };
  const histBoundary = useRef(null);
  const compEditor = useMemo(
    () =>
      createCompositionEditor({
        pose: (el) => poseEl(el),
        keyTime: (el) => keyTime(el),
        shapeK: () => shapeK(),
        adopt: (els) => adopt(els),
        getDoc: () => compRef.current,
        setDoc: setComp,
        format: () => shapeNow.current,
        pxPerScreen: () => {
          const c = canvas.current;
          const r = c?.getBoundingClientRect();
          return c && r?.width ? c.width / r.width : 1;
        },
        redraw: () => requestAnimationFrame(() => redrawNow.current?.()),
        changed: () => setCompTick((n) => n + 1),
        notify: (text) => setMessage(text),
        // A typed value (position, size, rotation) is its own undo step, however quickly the next follows (QA ST-114).
        boundary: () => histBoundary.current?.(),
        clipboard: { get: () => clipboard.current, set: (v) => (clipboard.current = v) },
      }),
    [] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const selIds = compEditor.state.sel;
  // The elements you added (everything but the template's own graphic).
  const userEls = useMemo(() => cdoc.elements.filter((e) => e.type !== 'template'), [cdoc]);
  const compReport = useRef({ overflow: [], missing: [], clipped: [] });
  // The areas layers are measured on, in frame pixels (call after the frame is set).
  const layerAreas = () => {
    const c = canvas.current;
    return { frame: { x: 0, y: 0, w: c?.width || 1080, h: c?.height || 1920 }, map: { x: MAP.x, y: MAP.y, w: MAP.w, h: MAP.h } };
  };
  const [layerImgs, setLayerImgs] = useState({}); // mediaId -> Image
  // The end-to-end tests: old-style layers (layers.js) set as elements, as a saved project's would be.
  const testLayers = useRef([]);
  const setUserLayers = (v) => {
    const list = typeof v === 'function' ? v(testLayers.current) : v;
    testLayers.current = list;
    const R = layerAreas();
    const els = list.map((l) => elementFromLayer(l, R)).filter(Boolean);
    const base = rebased({ ...compRef.current, elements: compRef.current.elements.filter((e) => e.type === 'template') }); // measured in the shape on screen
    setComp({ ...base, elements: [...base.elements, ...els] });
  };
  if ((import.meta.env.DEV || import.meta.env.VITE_E2E) && typeof window !== 'undefined') window.__studio = { setUserLayers, comp: () => compRef.current, compEditor }; // the end-to-end tests
  // Your framing of a graphic's map: { px, py, zoom } on top of the template's (null = as it comes).
  const [postView, setPostView] = useState(null);
  const [camMode, setCamMode] = useState(false); // dragging the preview frames the map
  const [camKey, setCamKey] = useState('start'); // which view of a "start and end" scene you're framing
  const setCaps = (c) => {
    setCapEdits(c?.edits || {});
    setCapExtra(c?.extra || []);
  };
  // Kept while the script's own words stay the same (a new title doesn't clear them); a different script starts fresh.
  const scriptKey = video?.script ? video.script.map((s) => s.text).join('|') : '';
  useEffect(() => {
    const p = pending.current.edits;
    if (p && scriptKey) {
      pending.current.edits = null;
      if (p.key === scriptKey) {
        hist.current.lastUserAt = -Infinity; // part of the restore, not a new change
        setEdits(p.list);
        setCaps(p.caps);
        setSceneItems(p.scenes || null);
        return;
      }
      if (p.notify && (Object.keys(p.list).length || Object.keys(p.caps?.edits || {}).length || p.caps?.extra?.length || p.scenes))
        setMessage(`The data has changed since this project was saved, so your script, caption and scene edits were set aside${(p.scenes || []).some((x) => x.type === 'layout') ? ' (your own scenes are kept, at the end)' : ''}.`);
      const mine = (p.scenes || []).filter((x) => x.type === 'layout');
      setEdits({});
      setCaps(null);
      setSceneItems(mine.length ? [...defaultItems(sceneList), ...mine] : null);
      return;
    }
    setEdits({});
    setCaps(null);
    // Your own scenes don't depend on the template's data: they stay (at the end).
    setSceneItems((cur) => {
      const mine = (cur || []).filter((x) => x.type === 'layout');
      return mine.length ? [...defaultItems(sceneList), ...mine] : null;
    });
  }, [scriptKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const edited = useMemo(() => (video?.script ? video.script.map((s, i) => ({ ...(edits[i] != null ? { ...s, text: edits[i] } : s), src: i, key: String(i) })) : null), [video, edits]);
  // Timing fitted to the script (paced.js): parts hold until their line has been read.
  const timed = useMemo(() => (video?.draw && !video.still && edited ? paced(video, edited) : null), [video, edited]);
  // Scenes (scenes.js): the template's parts in your order, lengths and
  // transitions, with your cards. null = the template as it comes.
  const sceneList = useMemo(() => (timed ? baseScenes(timed) : []), [timed]);
  const cardBrand = useMemo(
    () => ({ logo: T.logo, siteLogo: !T.branded, name: kit ? kit.brandName : 'Weather Spectrum', handle: kit ? kit.handle : 'theweatherspectrum.com' }),
    [T.logo, T.branded, kit] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const layoutRef = useRef(null); // draws your scene's elements (set where drawElements is)
  const comp = useMemo(() => (timed ? compose(timed, sceneList, sceneItems || defaultItems(sceneList), cardBrand, clipSource, (ctx, it, local) => layoutRef.current?.(ctx, it, local)) : null), [timed, sceneList, sceneItems, cardBrand, clipSource]);
  compNow.current = comp;
  const script = comp ? comp.script : edited;
  const duration = comp ? comp.duration : video?.duration || 0;
  durNow.current = duration;
  const drawVideo = (ctx, t) => (comp ? comp.draw(ctx, t) : video.draw(ctx, t));
  const cues = useMemo(() => (script && video?.draw && !video.still ? buildCues(script, { edits: capEdits, extra: capExtra }, duration) : []), [script, video, capEdits, capExtra, duration]);
  // Where captions sit: a template's own spot, or the bottom (or top) of the map.
  const capSpot = captionSpot(vFormat, uses === 'yoy', capStyle.pos, video?.captionY);
  const capY = capSpot.y;
  const capAt = { x: capSpot.x, maxW: capSpot.maxW, down: capStyle.pos === 'top' && !video?.captionY };
  // Download the map imagery the video uses, then draw it.
  useEffect(() => {
    let alive = true;
    setImageryReady(false);
    if (!video?.draw) return undefined;
    (video.preload ? video.preload() : Promise.resolve()).then(() => {
      if (!alive) return;
      setImageryReady(true);
      readyVideo.current = video;
      setTime((t) => t + 1e-6); // redraw with the imagery in
    });
    return () => {
      alive = false;
    };
  }, [video]);
  // A new template or topic starts the preview from the beginning.
  useEffect(() => setTime(0), [template, loadKey, month]);
  // A statistics template lays itself out when chosen (not when a saved project of it opens);
  // leaving one for another template takes its layout away (it was that template's content) and
  // shows the new template under the elements you added yourself (undo brings the layout back).
  const studioOfTemplate = (id) => {
    const g = TEMPLATES.find((x) => x.id === id)?.group;
    return g === 'forecast' ? 'forecast' : g === 'posts' ? 'graphics' : 'video';
  };
  useEffect(() => {
    let cur = compRef.current;
    // A whole layout belongs to the studio it was made for (its card says so, and won't apply
    // elsewhere): going to another studio takes it off, and says so; Undo puts it back. Elements
    // you add yourself still come along, as they do between any templates. (QA ST-118)
    // (Kept through template changes within its studio: layoutStudio stays when layoutOn goes.)
    if (cur.layoutStudio && cur.layoutStudio !== studioOfTemplate(template)) {
      const { layoutOn, layoutIds = [], layoutName, layoutStudio, ...rest } = cur; // eslint-disable-line no-unused-vars
      const gone = new Set(layoutIds);
      for (let grew = true; grew; ) {
        grew = false;
        for (const e of rest.elements) if (e.parent && gone.has(e.parent) && !gone.has(e.id)) (gone.add(e.id), (grew = true));
      }
      markUser();
      cur = {
        ...rest,
        canvas: { ...rest.canvas, background: { type: 'template' } },
        variants: Object.fromEntries(Object.entries(rest.variants || {}).map(([f, v]) => [f, { ...v, boxes: Object.fromEntries(Object.entries(v.boxes || {}).filter(([id]) => !gone.has(id))) }])),
        elements: rest.elements.filter((e) => !gone.has(e.id)).map((e) => (e.type === 'template' ? { ...e, hidden: false } : e)),
      };
      setComp(cur);
      setMessage(`Your layout${layoutName ? ` "${layoutName}"` : ''} was made for ${layoutStudio === 'graphics' ? 'Graphics' : layoutStudio === 'forecast' ? 'Custom forecasts' : 'Video'}, so it was taken off here. Undo (Ctrl+Z) puts it back.`);
    }
    if (isStatTemplate(template)) {
      // A starting point's settings (a design style, a year...) apply to the first layout only.
      const over = pendingStats.current;
      pendingStats.current = null;
      if (cur.statsTemplate?.id !== template || over) startStatsTemplate(template, over || {}, { fresh: !!over });
      return;
    }
    // Another template than the one a whole layout was applied on: the new template shows
    // under your elements (opening a saved project of it changes nothing).
    if (cur.layoutOn && cur.layoutOn !== template) {
      const { layoutOn, statsTemplate, ...rest } = cur;
      setComp({ ...rest, canvas: { ...rest.canvas, background: { type: 'template' } }, elements: rest.elements.map((e) => (e.type === 'template' ? { ...e, hidden: false } : e)) });
      return;
    }
    if (cur.replayTemplate && template !== 'outbreakReplay' && template !== 'warnFrame') {
      // Leaving Outbreak Replay: its layout goes (it was that template's content); your own elements stay.
      const { replayTemplate, replay: _rp, ...rest } = cur; // eslint-disable-line no-unused-vars
      const layout = new Set(replayTemplate.ids || []);
      setComp({ ...rest, canvas: { ...rest.canvas, background: { type: 'template' } }, elements: rest.elements.filter((e) => !layout.has(e.id)).map((e) => (e.type === 'template' ? { ...e, hidden: false } : e)) });
      return;
    }
    if (cur.statsTemplate) {
      const { statsTemplate, ...rest } = cur;
      const layout = new Set(statsTemplate.ids || []);
      const kept = rest.elements.filter((e) => !layout.has(e.id));
      // A legend or credit left without what it explains goes too.
      const ids = new Set(kept.map((e) => e.id));
      const elements = kept
        .filter((e) => !(isStatLegend(e) && !ids.has(e.source.map)))
        .filter((e) => !(e.type === 'credit' && e.source?.data && !kept.some((x) => x.type === 'value' || x.type === 'table' || isStat(x))))
        .map((e) => (e.type === 'template' ? { ...e, hidden: false } : e));
      const keptVariants = Object.fromEntries(Object.entries(rest.variants || {}).map(([f, v]) => [f, { ...v, boxes: Object.fromEntries(Object.entries(v.boxes || {}).filter(([id]) => !layout.has(id))) }]));
      setComp({ ...rest, variants: keptVariants, canvas: { ...rest.canvas, background: { type: 'template' } }, elements });
    }
  }, [template]); // eslint-disable-line react-hooks/exhaustive-deps
  // Tornado tracks start on the newest surveyed storm day.
  useEffect(() => {
    if ((template !== 'bTracks' && template !== 'tracksReel') || trackDay) return undefined;
    let alive = true;
    latestTrackDay()
      .then((d) => {
        if (!alive) return;
        if (d) setTrackDay(d);
        else setData({ status: 'error', error: "The NWS damage survey service couldn't be reached.", key: loadKey });
      })
      .catch(() => alive && setData({ status: 'error', error: "The NWS damage survey service couldn't be reached.", key: loadKey }));
    return () => {
      alive = false;
    };
  }, [template, trackDay]);
  useEffect(() => {
    if (video?.briefing || video?.still) drawAt(0); // your words (title, second line, facts) show at once
  }, [brief]); // eslint-disable-line react-hooks/exhaustive-deps

  // Dragging a callout (its box, or the dot it points at) on the preview.
  const canvasPoint = (e) => {
    const r = canvas.current.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * canvas.current.width, ((e.clientY - r.top) / r.height) * canvas.current.height];
  };
  // The camera the graphic is drawn with (your framing on the template's).
  const shownCam = () => {
    setCamAdjust(postView ? (cam) => adjustCam(cam, postView) : null);
    const cam = viewCam(video.cam);
    setCamAdjust(null);
    return cam;
  };
  // An element or one of the selection's handles under the point?
  const compHit = (p) => {
    const tol = 6 * (compEditor.handleAt ? 1 : 1);
    return !!(compEditor.handleAt(p) || hitTest(compEditor.view(), p, { tol }));
  };
  // A composition with only the template takes the shape you're in as its own (nothing to keep elsewhere).
  const rebased = (doc) => {
    if (doc.elements.some((e) => e.type !== 'template') || doc.canvas.format === shapeNow.current) return doc;
    const [w, h] = sizeIn(doc, shapeNow.current);
    return { ...doc, canvas: { ...doc.canvas, format: shapeNow.current, w, h }, variants: {}, elements: doc.elements.map((e) => (e.type === 'template' ? { ...e, box: { x: 0, y: 0, w, h } } : e)) };
  };
  // Adds elements placed in the shape being shown (and selects them).
  // New elements made in the shape shown, as the document keeps them (its own shape's boxes; the
  // shape shown keeps the exact ones).
  const placeNew = (els) => {
    const doc = rebased(compRef.current);
    if (doc !== compRef.current) compRef.current = doc;
    if (shapeNow.current === doc.canvas.format) return els;
    // Made in another shape than the composition's own: that shape keeps the exact box; the others get it mapped.
    const here = sizeIn(doc, shapeNow.current);
    const list = els.map((e) => ({ ...e, box: mapBox(e.box, here, [doc.canvas.w, doc.canvas.h], e.type) }));
    let d = doc;
    for (const e of els) d = { ...d, variants: { ...d.variants, [shapeNow.current]: { size: here, boxes: { ...(d.variants?.[shapeNow.current]?.boxes || {}), [e.id]: e.box } } } };
    compRef.current = d;
    return list;
  };
  const addElements = (els) => {
    let list = placeNew(els);
    // Weather values and tables come with one shared, required "Data sources" credit.
    const bound = list.some((e) => e.type === 'value' || e.type === 'table' || isStat(e));
    if (bound && !compRef.current.elements.some((e) => e.type === 'credit' && e.source?.data)) {
      const [fw, fh] = sizeIn(compRef.current, compRef.current.canvas.format);
      const u = fw / 1080;
      // Above the template's own credit (never on it).
      const tc = video?.draw && !video.forecast && !thumbMode && templateShown() ? creditBox() : null;
      const y = Math.max(20 * u, Math.min(fh - 64 * u, (tc ? tc.y : fh) - 56 * u));
      list = [...list, newElement('credit', { name: 'Data sources', source: { data: true }, box: { x: 40 * u, y, w: fw - 80 * u, h: 44 * u }, style: { size: 20 * u, color: '#ffffff', fill: 'rgba(0,0,0,0.55)', align: 'center', padding: 10 * u, fit: 'shrink', weight: 500, radius: 8 * u } })];
    }
    markUser();
    compEditor.actions.add(adopt(list));
  };
  // Custom forecasts: the drawing tools get the pointer; two fingers (or the
  // Move tool, or Frame the map) move the map instead.
  // The topmost map panel showing your forecast under a point, or null.
  const forecastPanelAt = (p) => {
    const els = compEditor.view(compRef.current);
    for (let i = els.length - 1; i >= 0; i--) {
      const e = els[i];
      if (e.type === 'map' && !e.hidden && (e.map.layers || []).some((l) => l.forecast) && inBox(e.box, p)) return e;
    }
    return null;
  };
  const forecastDown = (e) => {
    const pt = canvasPoint(e);
    // Drawing on a forecast panel draws your forecast through that panel's view (stored in lon/lat as always).
    const panel = fx.pointers.size === 0 ? forecastPanelAt(pt) : null;
    fx.setTarget(panel ? { box: panel.box, view: panel.map.view } : null);
    if (panel && (camMode || fx.editor.state.tool === 'pan') && fx.pointers.size === 0) {
      // Moving the map on a panel moves that panel's view, not the main one.
      mapGesture.current = { el: mapEl(panel.id), b: panel.box, p0: pt, cam: camForBox(panel.map.view, panel.box, 1) };
      canvas.current.setPointerCapture(e.pointerId);
      return undefined;
    }
    fx.pointers.set(e.pointerId, pt);
    if (fx.pointers.size >= 2) {
      fx.editor.cancelGesture();
      const [first] = [...fx.pointers.entries()].filter(([id]) => id !== e.pointerId);
      if (first && !camGesture.current?.pts.has(first[0])) camGesture.current = { pts: new Map([first]) };
      return camDown(e);
    }
    if (camMode || fx.editor.state.tool === 'pan') return camDown(e);
    if (fx.editor.state.tool === 'select' && compHit(pt)) {
      fx.editor.select(null);
      compEditor.down(pt, e);
      canvas.current.setPointerCapture(e.pointerId);
      return undefined;
    }
    if (selIds.length) compEditor.actions.clear();
    if (fx.editor.down(pt, e)) canvas.current.setPointerCapture(e.pointerId);
    return undefined;
  };
  // ---------- Moving a map panel's geography ("Move the map": double-click a map, or the button).
  const [mapMode, setMapModeState] = useState(null); // a map element's id
  const mapModeRef = useRef(null);
  mapModeRef.current = mapMode;
  const mapGesture = useRef(null);
  const setMapMode = (id) => {
    setMapModeState(id);
    if (id) compEditor.actions.select([id]);
    requestAnimationFrame(() => redrawNow.current?.());
  };
  const mapEl = (id) => compRef.current.elements.find((e) => e.id === id && e.type === 'map');
  // A new view for a map (and every map linked with it). live: during a drag.
  const setMapView = (el, view, live = false) => {
    const doc = compRef.current;
    // A map with a camera move: the view at this moment is a key.
    const keyed = doc.elements.find((e) => e.id === el.id)?.anim?.keys?.some((k) => k.view);
    const kt = keyed ? keyTime(el) : null;
    if (kt != null) {
      if (!live) markUser();
      return setComp(applyCommand(doc, { type: 'setKey', id: el.id, t: kt, patch: { view } }), { live });
    }
    // A shape with its own view of this map (a customized layout's): that shape's view changes.
    const own = doc.variants?.[shapeNow.current]?.views?.[el.id];
    if (own && !el.map.link) {
      const v = doc.variants[shapeNow.current];
      if (!live) markUser();
      return setComp({ ...doc, variants: { ...doc.variants, [shapeNow.current]: { ...v, views: { ...v.views, [el.id]: view } } } }, { live });
    }
    const patches = {};
    for (const e of doc.elements) if (e.type === 'map' && (e.id === el.id || (el.map.link && e.map.link === el.map.link))) patches[e.id] = { map: { ...e.map, view } };
    if (!live) markUser();
    setComp(applyCommand(doc, { type: 'updateMany', patches }), { live });
  };
  const linkMaps = (maps) => {
    const link = `k${Date.now().toString(36)}`;
    const view = maps[0].map.view;
    markUser();
    setComp(applyCommand(compRef.current, { type: 'updateMany', patches: Object.fromEntries(maps.map((m) => [m.id, { map: { ...m.map, link, view } }])) }));
  };
  const shownEl = (el) => compEditor.view().find((e) => e.id === el.id);
  const panelBox = (el) => shownEl(el)?.box || boxIn(compRef.current, el, shapeNow.current);
  // The view a map shows in this shape now (a camera move's, its own there, or the map's).
  const viewOfMap = (el) => {
    const s = shownEl(el);
    if (s && s.map !== el.map) return s.map.view;
    return compRef.current.variants?.[shapeNow.current]?.views?.[el.id] || el.map.view;
  };
  const inBox = (b, p) => p[0] >= b.x && p[0] <= b.x + b.w && p[1] >= b.y && p[1] <= b.y + b.h;
  // -> handled?
  const mapDown = (e, p) => {
    const el = mapMode && mapEl(mapMode);
    if (!el) return false;
    // A second finger while one is moving the map: a pinch (wherever it lands).
    if (mapGesture.current?.pts?.size) {
      mapGesture.current.pts.set(e.pointerId, p);
      mapRebase(mapGesture.current);
      canvas.current.setPointerCapture(e.pointerId);
      return true;
    }
    const b = panelBox(el);
    if (!inBox(b, p)) {
      setMapMode(null); // a click outside the map ends moving it
      return false;
    }
    // One finger (or the mouse) moves the map; a second finger on it pinches to zoom.
    mapGesture.current = { el, b, pts: new Map([[e.pointerId, p]]) };
    mapRebase(mapGesture.current);
    canvas.current.setPointerCapture(e.pointerId);
    return true;
  };
  // The gesture starts again from where the map is now (a finger was added or lifted).
  const mapRebase = (g) => {
    g.cam = g.view ? camForBox(g.view, g.b, 1) : camForBox(viewOfMap(g.el), g.b, 1);
    g.base = new Map(g.pts);
    g.p0 = [...g.pts.values()][0];
  };
  const mapMove = (p, id) => {
    const g = mapGesture.current;
    if (!g) return false;
    let cam;
    if (g.pts && id != null && g.pts.has(id)) g.pts.set(id, p);
    if (g.pts && g.pts.size >= 2) {
      // Pinch: the place under the fingers' midpoint stays under it, the zoom follows their spread.
      const [[ia, a], [ib, c]] = [...g.pts.entries()];
      const a0 = g.base.get(ia) || a;
      const c0 = g.base.get(ib) || c;
      const d0 = Math.hypot(c0[0] - a0[0], c0[1] - a0[1]) || 1;
      const k = Math.max(3, Math.min(60000, g.cam.k * (Math.hypot(c[0] - a[0], c[1] - a[1]) / d0)));
      const m0 = [(a0[0] + c0[0]) / 2, (a0[1] + c0[1]) / 2];
      const m = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];
      const w = frameToWorld(m0, g.cam, g.b);
      cam = { k, cx: w[0] - (m[0] - g.b.x - g.b.w / 2) / k, cy: w[1] + (m[1] - g.b.y - g.b.h / 2) / k };
    } else {
      const q = g.pts ? [...g.pts.values()][0] : p;
      cam = { cx: g.cam.cx - (q[0] - g.p0[0]) / g.cam.k, cy: g.cam.cy + (q[1] - g.p0[1]) / g.cam.k, k: g.cam.k };
    }
    g.view = boxOfCam(cam, g.b);
    setMapView(g.el, g.view, true);
    return true;
  };
  const mapUp = (id) => {
    const g = mapGesture.current;
    if (!g) return false;
    if (g.pts && id != null) {
      g.pts.delete(id);
      // A finger still down: it goes on moving the map from here.
      if (g.pts.size) {
        mapRebase(g);
        return true;
      }
    }
    mapGesture.current = null;
    if (g.view) setMapView(g.el, g.view);
    return true;
  };
  // The zoom buttons: in or out around the map's middle (one undo step each).
  const mapZoom = (el, f) => {
    if (!el) return;
    const b = panelBox(el);
    const cam = camForBox(viewOfMap(el), b, 1);
    setMapView(el, boxOfCam({ ...cam, k: Math.max(3, Math.min(60000, cam.k * f)) }, b));
  };
  const mapWheel = (e, p) => {
    const el = mapMode && mapEl(mapMode);
    if (!el) return false;
    return panelWheel(e, p, el);
  };
  // The wheel over a map panel zooms its geography around the pointer.
  const panelWheel = (e, p, el) => {
    const b = panelBox(el);
    if (!inBox(b, p)) return false;
    e.preventDefault();
    const cam = camForBox(viewOfMap(el), b, 1);
    const k = Math.max(3, Math.min(60000, cam.k * Math.exp(-e.deltaY * 0.0015)));
    const w = frameToWorld(p, cam, b);
    setMapView(el, boxOfCam({ k, cx: w[0] - (p[0] - b.x - b.w / 2) / k, cy: w[1] + (p[1] - b.y - b.h / 2) / k }, b));
    return true;
  };
  // ---------- Typing on the canvas: double-click a text (or a callout) to edit its words in place.
  // { id, text, field?: 'title' | 'subtitle', of?: 'forecast' | 'template', el? (a template's own title: where it's drawn) }
  const [inlineEdit, setInlineEdit] = useState(null);
  const inlineRef = useRef(null);
  inlineRef.current = inlineEdit;
  // Which words an element shows: its own, or a title or second line it's filled with.
  const wordsOf = (el) => {
    const s = el.type === 'text' ? el.source : null;
    if (s?.forecast === 'title' || s?.forecast === 'subtitle') return { field: s.forecast, of: 'forecast', text: String(fx.getDoc()?.[s.forecast] || '') };
    if (s?.template === 'title' || s?.template === 'subtitle') return { field: s.template, of: 'template', text: briefRef.current[s.template] || videoNow.current?.parts?.[s.template] || '' };
    return { text: el.text ?? '' };
  };
  const startInline = (el) => {
    stop();
    if (!String(el.id).startsWith('tpl:')) compEditor.actions.select([el.id]);
    setInlineEdit({ id: el.id, ...wordsOf(el), ...(String(el.id).startsWith('tpl:') ? { el } : {}) });
  };
  // keep: save the words (one undo step); otherwise as they were.
  const finishInline = (keep) => {
    const ed = inlineRef.current;
    if (!ed) return;
    inlineRef.current = null;
    setInlineEdit(null);
    if (!keep) return;
    if (ed.of === 'forecast') {
      const doc = fx.getDoc();
      if (doc && String(doc[ed.field] || '') !== ed.text) fx.setDoc({ ...doc, [ed.field]: ed.text.trim() });
      return;
    }
    if (ed.of === 'template') {
      // The template's own words again when you type them back (or clear them).
      const own = videoNow.current?.parts?.[ed.field] || '';
      const mine = ed.text.trim() === own.trim() ? '' : ed.text.trim();
      if (mine !== (briefRef.current[ed.field] || '')) setBrief((b) => ({ ...b, [ed.field]: mine }));
      return;
    }
    const cur = compRef.current.elements.find((e) => e.id === ed.id);
    if (cur && cur.text !== ed.text) {
      markUser();
      compEditor.actions.update(ed.id, { text: ed.text });
    }
  };
  // While a template's title (or a forecast's) is typed over, the template draws it blank
  // (a zero-width space keeps the layout as it is), so the words don't show twice.
  const BLANK = '\u200b';
  const typingBrief = () => {
    const ed = inlineRef.current;
    return ed?.of === 'template' ? { ...briefRef.current, [ed.field]: BLANK } : briefRef.current;
  };
  const typingGetDoc = () => {
    const ed = inlineRef.current;
    const doc = fx.getDoc();
    return ed?.of === 'forecast' && doc ? { ...doc, [ed.field]: BLANK } : doc;
  };
  // A template's own title and second line, where it draws them now (for typing over them
  // before Customize layout): the same places Customize layout would put them.
  const templateWords = () => {
    if (!templateShown() || !video?.draw || !video.still) return [];
    try {
      let els = [];
      const dummy = { w: -100, e: -90, s: 30, n: 40 };
      if (isForecast && fx.doc) els = forecastParts({ doc: fx.getDoc(), layout: graphicLayout('forecast', gFormat), style, accent: style.accent || T.accentSolid, backdrop, refs: [], logo: !!T.logo });
      else if (video.parts?.kind === 'briefing') {
        const L = graphicLayout('briefing', gFormat);
        els = briefingParts({ parts: { ...video.parts, callouts: [] }, layout: L, base: L, view: dummy, style: { ...style, backdrop }, headerStyle: brief.headerStyle, logo: !!T.logo, title: brief.title || null, subtitle: brief.subtitle || null });
      } else if (video.parts?.kind === 'post') els = postParts({ parts: video.parts, layout: graphicLayout('post', gFormat), view: dummy, style, backdrop, logo: !!T.logo });
      return els.filter((e) => e.type === 'text' && (e.source?.template === 'title' || e.source?.template === 'subtitle' || e.source?.forecast === 'title' || e.source?.forecast === 'subtitle')).map((e) => ({ ...e, id: `tpl:${e.source.template || e.source.forecast}` }));
    } catch {
      return [];
    }
  };
  useEffect(() => {
    requestAnimationFrame(() => redrawNow.current?.()); // its words off the canvas while typing, and back after
  }, [inlineEdit?.id]);
  // Gone while typing (undone, deleted, another template): stop.
  useEffect(() => {
    if (inlineEdit && !inlineEdit.el && !cdoc.elements.some((e) => e.id === inlineEdit.id)) setInlineEdit(null);
  }, [cdoc, inlineEdit]);
  const onDoubleClick = (e) => {
    if (video?.forecast && fx.editor.state.tool !== 'select') return;
    const p = canvasPoint(e);
    const hit = hitTest(compEditor.view(), p, { tol: 2 });
    if (inlineEditable(hit)) return startInline(hit);
    if (hit?.type === 'map') return setMapMode(hit.id);
    if (!hit) {
      const own = templateWords().find((w) => p[0] >= w.box.x && p[0] <= w.box.x + w.box.w && p[1] >= w.box.y && p[1] <= w.box.y + w.box.h);
      if (own) startInline(own);
    }
  };
  // The inspector's Motion: an element's clock, and going to a moment.
  const previewStop = useRef(0);
  const motionApi = {
    keyTime,
    span: (el) => (el.scene ? sceneSpan(el.scene) : null) || { start: 0, len: duration },
    seek: (t) => seek(t),
    viewNow: (el) => viewOfMap(el),
    // Plays an element's entrance (from its start) or exit (up to its end) on the preview, then pauses.
    preview: (el, side, spec) => {
      const sp = (el.scene ? sceneSpan(el.scene) : null) || { start: 0, len: duration };
      const dur = spec?.dur || 0.6;
      const from = side === 'in' ? sp.start : Math.max(sp.start, sp.start + sp.len - dur - 0.5);
      stop();
      seek(from);
      play({ from });
      clearTimeout(previewStop.current);
      previewStop.current = setTimeout(() => {
        stop();
        setTime((t) => t + 1e-6); // (the Play button shows again)
      }, (dur + 0.9) * 1000);
    },
  };
  // Plays part of the video on the preview (a camera move, say), then pauses at its end.
  const playSpan = (from, len) => {
    stop();
    seek(from);
    play({ from });
    clearTimeout(previewStop.current);
    previewStop.current = setTimeout(() => {
      stop();
      setTime((t) => t + 1e-6);
    }, (len + 0.15) * 1000);
  };
  const mapApi = {
    products: (el) => panelProducts(el),
    references: REFERENCES,
    mode: mapMode,
    setMode: setMapMode,
    setView: (el, view) => setMapView(el, view),
    zoom: (el, f) => mapZoom(mapEl(el.id) || el, f),
    // Keep a product as it is now (pin) or go back to the newest.
    pin: async (el, i, data) => {
      try {
        const rec = await putSnapshot(snapshotOf(el.map.layers[i].ref, data));
        markUser();
        compEditor.actions.update(el.id, { map: { ...el.map, layers: el.map.layers.map((l, j) => (j === i ? { ...l, pin: rec.id } : l)) } });
      } catch (err) {
        setMessage(err.message);
      }
    },
    unpin: (el, i) => {
      markUser();
      compEditor.actions.update(el.id, { map: { ...el.map, layers: el.map.layers.map((l, j) => (j === i ? { ...l, pin: null } : l)) } });
    },
    link: linkMaps,
    // Storm records on a panel: [{ at, spec, status, why, words }].
    events: (el) =>
      (el.map.layers || [])
        .map((l, at) => ({ l, at }))
        .filter(({ l }) => l.events)
        .map(({ l, at }) => {
          const s0 = eventState(l.events);
          return { at, layer: l, status: s0.status, why: s0.why, failed: s0.failed, words: s0.status === 'ready' ? eventWords(l.events, s0.data) : null };
        }),
    retryEvents: (spec) => {
      eventStates.current.delete(JSON.stringify(spec));
      statsChanged();
    },
    finalYear: () => statIndex.current?.coverage?.tornado?.last || FINAL_YEAR,
  };
  const onPointerDown = (e) => {
    if (mapMode && mapDown(e, canvasPoint(e))) return undefined;
    if (video?.forecast && fx.doc) return forecastDown(e);
    if (camMode) return camDown(e);
    const p0 = canvasPoint(e);
    if (compHit(p0)) {
      stop();
      compEditor.down(p0, e);
      canvas.current.setPointerCapture(e.pointerId);
      return;
    }
    const [x, y] = p0;
    const hit = video?.briefing && templateShown() ? (setFrame('briefing'), hitCallout(canvas.current.getContext('2d'), video.callouts, shownCam(), x, y)) : null;
    if (!hit) {
      // Empty canvas: a drag selects what it surrounds; a click clears the selection.
      compEditor.down(p0, e);
      canvas.current.setPointerCapture(e.pointerId);
      return;
    }
    compEditor.actions.clear();
    const c = video.callouts[hit.i];
    drag.current = { ...hit, dx: hit.part === 'box' ? x - c.box.x : 0, dy: hit.part === 'box' ? y - c.box.y : 0 };
    canvas.current.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e) => {
    if (mapGesture.current) return mapMove(canvasPoint(e), e.pointerId);
    if (video?.forecast && fx.doc) {
      if (fx.pointers.has(e.pointerId)) fx.pointers.set(e.pointerId, canvasPoint(e));
      if (camGesture.current?.pts.has(e.pointerId)) return camMove(e);
      if (!compEditor.state.gesture) return fx.editor.move(canvasPoint(e));
    } else if (camMode) return camMove(e);
    if (compEditor.state.gesture) {
      compEditor.move(canvasPoint(e), e);
      return;
    }
    if (!drag.current || !video?.briefing) return;
    const [x, y] = canvasPoint(e);
    const c = video.callouts[drag.current.i];
    setFrame('briefing');
    if (drag.current.part === 'box') c.box = { x: x - drag.current.dx, y: y - drag.current.dy };
    else c.at = lonLatAt(shownCam(), Math.max(MAP.x + 8, Math.min(x, MAP.x + MAP.w - 8)), Math.max(MAP.y + 8, Math.min(y, MAP.y + MAP.h - 8))); // the dot stays on the map
    drawAt(0);
  };
  const onPointerUp = (e) => {
    if (mapUp(e.pointerId)) return undefined;
    if (video?.forecast && fx.doc) {
      fx.pointers.delete(e.pointerId);
      if (camGesture.current?.pts.has(e.pointerId)) return camUp(e);
      if (!compEditor.state.gesture) return fx.editor.up(canvasPoint(e));
    } else if (camMode) return camUp(e);
    if (compEditor.state.gesture) {
      compEditor.up(canvasPoint(e));
      return;
    }
    if (drag.current) setCalloutTick((n) => n + 1); // a moved callout counts as a change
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
    const at = lonLatAt(shownCam(), MAP.x + MAP.w / 2, MAP.y + MAP.h / 2);
    video.callouts.push({ text: 'Label', at, box: { x: 80, y: 260 }, color: style.accent || T.accentSolid });
    setCalloutTick((n) => n + 1);
    drawAt(0);
  };

  const prevVideo = useRef(null);
  useEffect(() => {
    const prev = prevVideo.current;
    prevVideo.current = video;
    const fresh = pending.current.fresh && video;
    if (fresh) pending.current.fresh = false;
    if (!video?.callouts) return;
    const p = pending.current.callouts;
    let list = null;
    if (fresh) list = null;
    else if (p) {
      pending.current.callouts = null;
      if (p.base === video.calloutBase) list = p.list;
      else if (p.notify) setMessage('The data has changed since this project was saved, so your callouts were set back to the data.');
    } else if (prev?.callouts && prev !== video && prev.calloutBase === video.calloutBase) list = prev.callouts;
    if (list) {
      if (p) hist.current.lastUserAt = -Infinity; // a restore; carrying edits over is part of your change
      video.callouts.splice(0, video.callouts.length, ...list.map((c) => ({ ...c, box: c.box && { ...c.box } })));
      setCalloutTick((n) => n + 1);
    }
  }, [video]);

  // Your elements, through the composition renderer (the same for the
  // preview and every file). mode: 'preview' | 'export'.
  const compMaps = useRef(null);
  const statesFor = useRef({ src: null, world: {} });
  const fontsLoading = useRef(new Map()); // font id -> promise
  // The places a forecast map names (map.places 'forecast'): see drawPicks in canvas.js.
  const forecastPicks = (doc, el, k, markLook) => {
    const m = el.map;
    const n = Math.max(1, Math.min(6, m.placeCount ?? 2));
    return {
      list: pickList(doc, cityList(), n),
      keyPx: (m.labelSize || 24) * k,
      ctxPx: (m.contextSize || Math.round((m.labelSize || 24) * 0.8)) * k,
      ctxMax: m.contextCount ?? 4,
      font: m.labelFont ? fontFamilyOf(m.labelFont) : null,
      avoid: (cam, M) => marksKeepOut(measureCtx(), doc, cam, M, markLook),
    };
  };
  const fontFamilyOf = (id) => {
    const own = kits.find((k) => k.font && kitFontId(k) === id);
    const def = FONTS.find((f) => f.id === id) || (own ? kitFontDef(own) : null);
    if (!def) return FONT;
    if (!fontsLoading.current.has(id)) {
      const p = (def.kit ? ensureKitFont(def.kit) : loadFont(def)).catch(() => false);
      fontsLoading.current.set(id, p);
      p.then(() => requestAnimationFrame(() => redrawNow.current?.())); // drawn again once it's in
    }
    // The face itself (a display-only face such as Bebas Neue lists the system font as its "body"
    // for the radar Post maker's small print; an element set to Bebas is drawn in Bebas).
    return `${def.head || def.body}, ${FONT}`;
  };
  // Every font your elements use, loaded at the weights they're drawn in, before
  // any file is made (an element's font loads on its own after you pick it, and
  // a file made before it arrived came out in the fallback: QA ST-012).
  // -> the names of any that failed.
  const elementFontsReady = async () => {
    const weights = new Map(); // font id -> weights drawn
    for (const e of compRef.current.elements) {
      if (e.hidden) continue;
      for (const id of [e.style?.font, e.style?.titleFont].filter(Boolean)) {
        if (!weights.has(id)) weights.set(id, new Set([700, 800]));
        if (e.style?.weight) weights.get(id).add(e.style.weight);
      }
    }
    const ids = [...weights.keys()];
    ids.forEach(fontFamilyOf); // starts any not asked for yet
    const ok = await Promise.all(ids.map((id) => fontsLoading.current.get(id) || true));
    await Promise.all(
      ids.flatMap((id) => {
        const own = kits.find((k) => k.font && kitFontId(k) === id);
        const def = FONTS.find((f) => f.id === id) || (own ? kitFontDef(own) : null);
        if (!def) return [];
        return [...new Set([def.body, def.head].filter(Boolean))].flatMap((fam) => [...weights.get(id)].map((w) => document.fonts.load(`${w} 40px ${fam}`).catch(() => null)));
      })
    );
    return ids.filter((id, i) => ok[i] === false).map((id) => FONTS.find((f) => f.id === id)?.label || id);
  };
  // Before a file: fonts in, or a plain reason why not (never a silent fallback).
  const fontsForExport = async () => {
    const failed = await elementFontsReady();
    if (failed.length) throw new Error(`Not saved: the font ${failed.join(', ')} couldn't be loaded. Check your connection and try again, or pick another font.`);
  };
  // Map panels' official products (mapData.js): shared, budgeted, with states.
  const [mapTick, setMapTick] = useState(0);
  const mapData = useRef(null);
  mapData.current ||= createMapData({
    // A pinned product ("pin:<id>") loads the version you kept, never the newest.
    load: (refId, { view }) => (refId.startsWith('pin:') ? loadSnapshot(refId.slice(4)) : loadReference(refId, { view })),
    keyOf: (refId, view) => (refId === 'radar' ? `radar|${radarSiteFor(view)?.id || ''}` : refId),
    onChange: () => {
      setMapTick((n) => n + 1);
      requestAnimationFrame(() => redrawNow.current?.());
    },
  });
  const dataIds = useRef(new WeakMap());
  const dataSeq = useRef(0);
  const idOfData = (d) => {
    if (!dataIds.current.has(d)) dataIds.current.set(d, ++dataSeq.current);
    return dataIds.current.get(d);
  };
  // A panel's products now: [{ ref (its settings), refId, label, status, data, error }].
  const panelProducts = (el) => {
    // at: the product's place in the panel's layers (which also hold forecasts, templates and storm records).
    const list = (el.map.layers || []).map((l, at) => ({ l, at })).filter(({ l }) => l.ref);
    const got = mapData.current.want(list.map(({ l }) => ({ refId: l.pin ? `pin:${l.pin}` : l.ref, view: el.map.view })));
    // status 'empty': loaded, with nothing to draw right now (no risk areas today): not drawn, not credited, not a failure.
    return list.map(({ l, at }, i) => ({ ref: l, at, refId: l.ref, label: REFERENCES.find((r) => r.id === l.ref)?.label || l.ref, ...got[i], ...(got[i].data?.empty ? { status: 'empty', why: got[i].data.empty } : {}) }));
  };
  // Official products added on a customized post's maps (all of them, or one panel's), loaded and ready.
  const addedProducts = (panel) =>
    (panel ? [panel] : compRef.current.elements.filter((m) => m.type === 'map'))
      .flatMap((m) => panelProducts(m))
      .filter((p) => p.status === 'ready' && p.data);
  // ...and where they came from: briefly on the graphic's credit line, in full (with issue times) in the post's text.
  const addedCredit = (panel, full = false) => {
    const cites = [...new Set(addedProducts(panel).map((p) => (full ? p.data.cite || p.data.credit : p.data.short || p.data.label)).filter(Boolean))];
    return cites.length ? ` Also on the map: ${cites.join('; ')}.` : '';
  };
  // A customized post's key: the template's swatches, then those of every official product added
  // on its maps, so the graphic never shows an area it doesn't explain (hail chances over a wind
  // template, say). The products' labels name them ("Hail 15%"), so they can't pass for the template's.
  const withAdded = (own = []) => {
    const items = [...own];
    for (const p of addedProducts()) for (const it of p.data.legend || []) if (!items.some((o) => o.label === it.label)) items.push(it);
    // General thunderstorms leads, as on SPC's own maps.
    const g = items.findIndex((i) => i.label === 'General thunderstorms');
    if (g > 0) items.unshift(...items.splice(g, 1));
    return items;
  };
  // What a panel draws: areas, radar, and a satellite picture as its background.
  // The band of a map left clear by what's drawn over it (a design's key panel, lower third,
  // shades, words across it): the radar's label strip and color bar go there, not under them.
  // Only covers across a good part of the map's width count; with none, the map's own box.
  const clearBand = (box, covers) => {
    let top = box.y;
    let bot = box.y + box.h;
    for (const o of covers || []) {
      if (o.w < box.w * 0.3 || o.x >= box.x + box.w || o.x + o.w <= box.x) continue;
      if (o.y + o.h / 2 > box.y + box.h / 2) bot = Math.min(bot, o.y);
      else top = Math.max(top, o.y + o.h);
    }
    return bot - top >= Math.min(160, box.h) ? { x: box.x, y: top, w: box.w, h: bot - top } : box;
  };
  const panelData = (el, rc, box) => {
    // An Outbreak Replay's map: radar, warnings and reports at this frame's moment.
    const rp = videoNow.current?.parts?.replay;
    if (rp && el.map.replay) return rp.mapData(el, rc?.time ?? clock.current ?? 0, { s: rc?.k || 1, pr: pixelRatio(), box });
    const out = { layers: [], radar: null, backdrop: null };
    // A customized post's map: the template's own data (its current build), and its marks over the map.
    const tp = videoNow.current?.parts;
    const paneOf = (el.map.layers || []).find((l) => l.template && l.pane != null);
    if (tp?.panes && paneOf) {
      // A warning on radar's panel: its scan, the warning's outline, its label strip and color bar.
      const p = tp.panes[paneOf.pane];
      if (p) {
        out.radar = { details: p.details };
        out.dim = 0.35;
        out.outlines = tp.outlines || [];
        out.after = (ctx, cam, box) => p.after(ctx, clearBand(box, rc?.keepOut));
      }
    } else if (tp && (el.map.layers || []).some((l) => l.template)) {
      // The template's own weather areas (an outlook's rings): their opacity is the panel's to set.
      const tl = el.map.layers.find((l) => l.template);
      const op = Math.max(0.05, Math.min(1, tl.opacity ?? 1));
      // (Keyed by the data too: another day's rings are painted afresh, never the last day's.)
      out.layers.push(...(tp.layers || []).map((L) => ({ ...L, key: `${L.key ?? L.id}|${idOfData(L.items || L)}`, ...(op === 1 ? {} : { alpha: (L.alpha ?? 1) * op }) })));
      out.points = tp.points || [];
      out.paths = tp.paths || [];
      if (tp.extra) out.after = (ctx, cam, box) => tp.extra(ctx, cam, box);
    }
    // This project's custom forecast, when the panel shows it: its areas, then its lines, points and labels.
    const doc = fxNow.current?.doc;
    if (doc && (el.map.layers || []).some((l) => l.forecast)) {
      // (A design may set the areas' fill opacity on the map: the legend reads the same.)
      const shownDoc = withAreaOpacity(doc, el.map.areaOpacity);
      out.layers.push({ id: 'fc-areas', key: `${idOfData(doc.features)}|${idOfData(doc.categories)}|${el.map.areaOpacity ?? ''}`, paint: (c, px) => paintForecastAreas(c, px, shownDoc) });
      // A design's look for the labels on its arrows and lines (sizes follow the shape's scale).
      const k = rc?.k || 1;
      const mk = el.map.marks;
      const markLook = mk ? { font: mk.font ? fontFamilyOf(mk.font) : null, label: mk.label ? { ...mk.label, size: (mk.label.size || 26) * k, borderW: (mk.label.borderW || 0) * k } : null } : null;
      out.after = (ctx, cam, box) => drawForecastMarks(ctx, doc, cam, box, markLook);
      // A map naming the forecast's own places: those in its areas first (most severe first), then
      // the largest others for bearings; clear of the forecast's marks.
      if (el.map.places === 'forecast' && cityList()) out.picks = forecastPicks(doc, el, k, markLook);
    }
    for (const p of panelProducts(el)) {
      if (p.status !== 'ready' || !p.data) continue;
      const a = Math.max(0.05, Math.min(1, p.ref.opacity ?? 0.6));
      if (p.data.items) out.layers.push({ id: `ref-${p.refId}`, key: `${p.refId}|${idOfData(p.data)}|${a}`, items: p.data.items, fill: (it) => (it.hatch ? hatchFor(it.hatch) : it.fill), stroke: (it) => it.stroke || 'rgba(255,255,255,0.7)', lineWidth: 2, alpha: a });
      if (p.data.radar && !out.radar) out.radar = { details: p.data.radar.details, alpha: a };
      if (p.data.satellite && !out.backdrop) out.backdrop = satelliteBackdrop(p.data.satellite, a);
    }
    // Storm records (tornado tracks, hail and wind reports), over everything else on the panel.
    const evs = (el.map.layers || []).filter((l) => l.events).map((l) => ({ l, s: eventState(l.events) })).filter((x) => x.s.status === 'ready');
    if (evs.length) {
      // The marks under the map's labels (painted once per view); the keys over the panel, stacked.
      const mode = el.map.basemap === 'terrain' ? 'light' : 'dark';
      evs.forEach(({ l, s }, i) => out.layers.push({ id: `ev-${i}`, key: `${idOfData(s.data)}|${mode}|${JSON.stringify(l.colors || {})}`, alpha: Math.max(0.05, Math.min(1, l.opacity ?? 0.9)), paint: (c, px) => paintEvents(c, px, s.data, { mode, colors: l.colors }) }));
      const keyed = evs.filter(({ l }) => l.key !== false).map(({ l, s }) => ({ data: s.data, spec: l.events, colors: l.colors }));
      const before = out.after;
      if (keyed.length)
        out.after = (ctx, cam, box) => {
          before?.(ctx, cam, box);
          drawEventKeys(ctx, box, keyed, { mode });
        };
    }
    return out;
  };
  // Weather values and tables (bindings.js): one load per source, shared, with states.
  const bindData = useRef(null);
  bindData.current ||= createMapData({
    load: (src) =>
      src === 'warnings'
        ? fetchLiveWarnings().then((list) => ({ list, asOf: new Date() }))
        : src === 'spc1'
          ? fetchOutlook(1).then((o) => {
              if (!o) throw new Error(outlookUnreachable(1) ? "SPC couldn't be reached." : "SPC's day 1 outlook isn't available right now.");
              return { outlook: o, asOf: new Date() };
            })
          : src === 'temps'
            ? loadTemps()
            : Promise.reject(new Error('Unknown source.')),
    onChange: () => {
      setMapTick((n) => n + 1);
      requestAnimationFrame(() => redrawNow.current?.());
    },
  });
  // A bound element now: { status: 'ready' | 'loading' | 'unavailable', resolved?, why? }.
  const bindingState = (el) => {
    const b = el.bind || {};
    const solve = el.type === 'table' ? tableRows : resolveBinding;
    if (b.mode === 'pinned') {
      const r = solve(b, null);
      return r.unavailable ? { status: 'unavailable', why: r.unavailable } : { status: 'ready', resolved: r };
    }
    const [e] = bindData.current.want([{ refId: b.source }]);
    if (e.status === 'loading') return { status: 'loading' };
    if (e.status === 'failed') return { status: 'unavailable', why: e.error };
    const r = solve(b, e.data);
    return r.unavailable ? { status: 'unavailable', why: r.unavailable } : { status: 'ready', resolved: r };
  };
  const tableOf = (el) => {
    const s0 = bindingState(el);
    if (s0.status !== 'ready') return { unavailable: s0.status === 'loading' ? 'Loading' : s0.why };
    const r = s0.resolved;
    return { label: `${el.bind.field === 'low' ? 'Lows' : 'Highs'}, ${r.period || ''}`, rows: r.rows.map((x) => ({ name: x.st ? `${x.city}, ${x.st}` : x.city, text: `${x.value}${x.units}` })) };
  };
  const tempsCities = () => {
    const [e] = bindData.current.want([{ refId: 'temps' }]);
    return e.status === 'ready' ? e.data.cities.map((c) => c.name) : [];
  };
  const dataApi = {
    bindable: BINDABLE,
    state: bindingState,
    cities: tempsCities,
    pin: (el) => {
      const s0 = bindingState(el);
      if (s0.status !== 'ready') return;
      markUser();
      compEditor.actions.update(el.id, { bind: { ...el.bind, mode: 'pinned', pinned: pinNow(s0.resolved) } });
    },
    live: (el) => {
      markUser();
      compEditor.actions.update(el.id, { bind: { ...el.bind, mode: 'live', pinned: null } });
    },
  };
  // ---------- Statistics from the historical records (src/studio/stats): one
  // store (bounded caches; nothing loads until a statistic asks), each
  // element's state by its query, outlines and a record's where and when.
  const statsChanged = () => {
    setMapTick((n) => n + 1);
    requestAnimationFrame(() => redrawNow.current?.());
  };
  const statsStore = useRef(null);
  statsStore.current ||= createStatsStore();
  const statStates = useRef(new Map()); // query key -> { status, result, second, why }
  const statIndex = useRef(null); // the records' index, once loaded (version, coverage)
  const statKey = (d) => JSON.stringify([d?.q || null, d?.qy || null]);
  // An element's statistic now: { status: 'ready' | 'loading' | 'unavailable', result, second, why }.
  const statState = (el) => {
    // A part bound to a map (data.from: the map's id: a county table, banner or card) shows the map's data.
    const host = el.data?.from ? (drawingDoc.current || compRef.current).elements.find((m) => m.id === el.data.from && m.type === 'statmap') : null;
    if (el.data?.from && !host) return { status: 'unavailable', why: 'The map it was made for is gone. Remove it, or add the parts again from a map.' };
    const d = host ? host.data || {} : el.data || {};
    if (d.mode === 'pinned' && d.pinned?.result) return { status: 'ready', result: d.pinned.result, second: d.pinned.second || null, pinned: d.pinned };
    const key = statKey(d);
    const hit = statStates.current.get(key);
    // (A county source with recent dates is read again after 10 minutes: the store's own freshness.)
    if (hit && !(hit.expires && hit.expires < Date.now())) return hit;
    const s0 = hit?.status === 'ready' ? { ...hit, expires: null } : { status: 'loading' }; // a refresh shows what it had meanwhile
    statStates.current.set(key, s0);
    const store = statsStore.current;
    Promise.all([store.query(d.q || {}), d.qy ? store.query({ ...d.q, ...d.qy }) : null, store.index().catch(() => null)]).then(([r, r2, ix]) => {
      if (ix) statIndex.current = ix;
      const err = r?.error || r2?.error;
      const recent = isCountySource(d.q) && (d.q.source === 'outlook' ? !d.q.at : !countyWindow(d.q).error && countyWindow(d.q).end > Date.now() - 3 * 86400e3);
      statStates.current.set(key, err ? { status: 'unavailable', why: /[.!?]$/.test(err) ? err : `${err}.`, failed: !!(r?.failed || r2?.failed) } : { status: 'ready', result: r, second: r2 || null, ...(recent ? { expires: Date.now() + 10 * 60e3 } : {}) });
      // Results the store keeps (64): states for the queries in use stay, the oldest others go.
      while (statStates.current.size > 96) statStates.current.delete(statStates.current.keys().next().value);
      statsChanged();
    });
    return s0;
  };
  // Outlines: the states for any statistics map; the counties only for a county map.
  const statGeoRef = useRef({ states: null, counties: null, asked: new Set() });
  const statGeo = (el) => {
    const g = statGeoRef.current;
    const want = (kind) => {
      if (g[kind] || g.asked.has(kind)) return;
      g.asked.add(kind);
      statsStore.current
        .outlines(kind)
        .then((x) => {
          g[kind] = x;
          statsChanged();
        })
        .catch(() => g.asked.delete(kind));
    };
    if (el?.type === 'statmap' || isStatLegend(el)) want('states');
    if (el?.type === 'statmap' && el.smap?.level === 'county') want('counties');
    return g;
  };
  const statDetailsRef = useRef(new Map());
  const statDetails = (ref, q) => {
    const key = `${q.hazard}|${ref[0]}|${ref[1]}`;
    const m = statDetailsRef.current;
    if (m.has(key)) return m.get(key);
    m.set(key, null);
    const store = statsStore.current;
    Promise.all([store.year(q.hazard, ref[0]), store.countyNames()])
      .then(([rows, names]) => {
        m.set(key, recordDetails(q.hazard, ref[0], rows[ref[1]], names));
        if (m.size > 200) m.delete(m.keys().next().value);
        statsChanged();
      })
      .catch(() => m.delete(key));
    return null;
  };
  // Storm records on map panels (stats/events.js): one load per distinct layer setting, kept (48 at most).
  const eventStates = useRef(new Map()); // JSON of the layer's events -> { status, data, why }
  const eventState = (spec) => {
    const key = JSON.stringify(spec);
    const hit = eventStates.current.get(key);
    if (hit) return hit;
    const finalYear = statIndex.current?.coverage?.tornado?.last || FINAL_YEAR;
    const why = eventProblem(spec, finalYear);
    const s0 = why ? { status: 'unavailable', why } : { status: 'loading' };
    eventStates.current.set(key, s0);
    while (eventStates.current.size > 48) eventStates.current.delete(eventStates.current.keys().next().value);
    if (!why)
      Promise.all([loadEvents(spec, statsStore.current, finalYear), statsStore.current.index().catch(() => null)])
        .then(([data, ix]) => {
          if (ix) statIndex.current = ix; // the credit's update date
          eventStates.current.set(key, { status: 'ready', data });
        })
        .catch((err) => eventStates.current.set(key, { status: 'unavailable', why: err.message || String(err), failed: true }))
        .finally(statsChanged);
    return s0;
  };
  // A drawing's own refusal (a pie of a maximum, say), for the export checks.
  const statProblem = (el, s) => (el.type === 'chart' && s.status === 'ready' ? chartProblem(el.chart?.kind || 'column', s.result) : null);
  const statsApi = {
    state: statState,
    // County names once the outlines are in (they're asked for here): { 'OK109': 'Oklahoma', ... }.
    countyNames: () => statGeo({ type: 'statmap', smap: { level: 'county' } }).counties?.names || null,
    problem: statProblem,
    index: () => statIndex.current,
    finalYear: () => statIndex.current?.coverage?.tornado?.last || FINAL_YEAR,
    // Ask again after a failed load (the network was down, say).
    retry: (el) => {
      statStates.current.delete(statKey(el.data));
      statsChanged();
    },
    pin: (el) => {
      const s0 = statState(el);
      // (A county source's version is its own: an outlook's issue time, else the day it was read. Never the records'.)
      const data = pinData(el.data, s0, s0.result?.source ? s0.result.provenance.version || `read ${s0.result.provenance.updated}` : s0.result?.provenance?.version || statIndex.current?.version || 'unknown');
      if (!data) return;
      markUser();
      compEditor.actions.update(el.id, { data });
    },
    live: (el) => {
      markUser();
      compEditor.actions.update(el.id, { data: liveData(el.data) });
    },
    // A design preset over the whole piece (statistics, their legends, words made in a preset's roles, the background).
    theme: (themeId, withBackground) => {
      const { patches, background } = themePatches(compRef.current, themeId, { background: withBackground });
      if (!patches.length && !background) return;
      markUser();
      let doc = applyCommand(compRef.current, { type: 'updateMany', patches: Object.fromEntries(patches) });
      if (background) doc = { ...doc, canvas: { ...doc.canvas, background } };
      setComp(doc);
    },
    themes: THEMES,
  };
  // ---------- Statistics templates (stats/templates.js): the composition is the
  // piece. Choosing one lays it out (in every shape); its settings rebuild it.
  // Either replaces your elements as one step: Undo puts them back.
  const statsParams = (over = {}) => {
    const prev = compRef.current.statsTemplate || {};
    return {
      theme: pieceTheme(compRef.current) || prev.theme || 'broadcast',
      year: prev.year || statsApi.finalYear(),
      state: prev.state || DEFAULT_STATE,
      from: prev.from || DEFAULT_EVENT.from,
      to: prev.to || DEFAULT_EVENT.to,
      logo: !!T.logo,
      ...over,
    };
  };
  // fresh: starting over (your colors go too); otherwise laid out again with them.
  const startStatsTemplate = (id, over = {}, { fresh = false } = {}) => {
    const any = compRef.current.elements.some((e) => e.type !== 'template');
    const hadOwn = any && !compRef.current.statsTemplate;
    compEditor.state.sel = [];
    if (any) markUser(); // (a first layout on an empty piece isn't a change to undo)
    const params = statsParams(over);
    // A preliminary year only where the template can show one (tornadoes, nothing compared): else the newest final year.
    if (params.year > statsApi.finalYear() && !PRELIM_TEMPLATES.includes(id)) params.year = statsApi.finalYear();
    let next = statsDocument(id, params, gFormat);
    // Laid out again (another year, state or dates): the elements you added and the changes you
    // made to the layout's pieces stay, in this shape and the others (QA ST-115, stats/relayout.js).
    const prev = compRef.current.statsTemplate;
    if (prev?.id === id && !fresh) next = relayout(compRef.current, next);
    setComp(next);
    if (hadOwn) setMessage("This template's layout took the place of your elements. Undo (Ctrl+Z) puts them back.");
  };
  // The words of a bound element: a map's credit names exactly what that map draws.
  // Is the template drawing itself? (Not once you've customized its layout into elements.)
  const templateShown = () => compRef.current.elements.some((e) => e.type === 'template' && !e.hidden);
  // A customized post's map follows the data as the template's does: when the data's framing
  // changes (another day, another hazard), a map you haven't moved is framed on the new areas.
  // A map you've moved or zoomed stays where you put it.
  const autoViews = useRef({}); // map id -> the view (JSON) it was last framed to for you
  const lastCam = useRef(null);
  useEffect(() => {
    const tp = video?.parts;
    const cam = tp?.cam ? JSON.stringify(tp.cam) : null;
    if (!cam || cam === lastCam.current) return;
    const had = lastCam.current;
    lastCam.current = cam;
    if (!had) return;
    const doc = compRef.current;
    const patches = {};
    for (const m of doc?.elements || []) {
      if (m.type !== 'map' || !(m.map.layers || []).some((l) => l.template && l.pane == null)) continue;
      if (autoViews.current[m.id] !== JSON.stringify(m.map.view)) continue;
      const view = boxOfCam(tp.cam, m.box);
      autoViews.current[m.id] = JSON.stringify(view);
      patches[m.id] = { map: { ...m.map, view } };
    }
    if (Object.keys(patches).length) setComp(applyCommand(doc, { type: 'updateMany', patches }));
  }, [video]); // eslint-disable-line react-hooks/exhaustive-deps
  // A customized briefing's callouts follow the data too: switch to another alert (or its
  // area moves) and each callout takes the new data's words, color and spot; one the new
  // data doesn't have goes. While the data is the same, your wording and style stay.
  useEffect(() => {
    const tp = video?.parts;
    const doc = compRef.current;
    // Only a piece that has callouts at all: a statistics or replay piece (no callout list, e.g. the
    // template shown before a saved piece opens) never deletes yours.
    if (!tp || !Array.isArray(tp.callouts)) return;
    if (!doc?.elements.some((e) => (e.type === 'callout' && e.source?.template === 'callout') || e.dataColor)) return;
    const now = (tp.callouts || []).filter((c) => c.text);
    const patches = {};
    const gone = [];
    // The header's accent bar, banner and second line: in the new data's color, unless you've recolored them.
    if (tp.color)
      for (const e of doc.elements) {
        if (!e.dataColor || e.dataColor === tp.color) continue;
        const key = e.type === 'text' ? 'color' : 'fill';
        if (String(e.style?.[key] || '').toLowerCase() === e.dataColor.toLowerCase()) patches[e.id] = { dataColor: tp.color, style: { [key]: tp.color } };
        else patches[e.id] = { dataColor: tp.color }; // yours: left as you made it
      }
    for (const e of doc.elements) {
      if (e.type !== 'callout' || e.source?.template !== 'callout') continue;
      const c = now[e.source.i];
      if (!c) {
        gone.push(e.id);
        continue;
      }
      const sig = calloutSig(tp.title, c);
      const color = c.color || tp.color || null;
      if (sig !== e.source.sig) patches[e.id] = { text: c.text, at: c.at, source: { ...e.source, sig, color }, style: { accent: color || e.style?.accent } };
      else if (color && color !== e.source.color) patches[e.id] = { source: { ...e.source, color }, style: { accent: color } }; // your alert color
    }
    let next = doc;
    if (Object.keys(patches).length) next = applyCommand(next, { type: 'updateMany', patches });
    if (gone.length) next = applyCommand(next, { type: 'remove', ids: gone });
    if (next !== doc) setComp(next);
  }, [video]); // eslint-disable-line react-hooks/exhaustive-deps
  const videoNow = useRef(null);
  videoNow.current = video;
  // The piece being drawn (an alternative in Remix, or a thumbnail's), else the project's: bound
  // words look up their map panel and values in the piece they're drawn in.
  const drawingDoc = useRef(null);
  const drawnDoc = () => drawingDoc.current || compRef.current;
  // Official wording you inserted (Insert official text: studio/spcText.js) is credited on the piece's
  // first shown source credit, once, while that text is shown.
  const boundText = (el) => {
    const t = boundWords(el);
    if (el.type !== 'credit') return t;
    const d = drawnDoc();
    const firstCredit = d.elements.find((e) => e.type === 'credit' && !e.hidden);
    if (!firstCredit || firstCredit.id !== el.id) return t;
    const quotes = [...new Set(d.elements.filter((e) => e.type === 'text' && e.quote && !e.hidden && String(e.text || '').trim()).map((e) => quoteWords(e.quote)))];
    if (!quotes.length) return t;
    return `${t ? `${t} ` : ''}Wording from ${quotes.join('; ')}.`;
  };
  const boundWords = (el) => {
    // An Outbreak Replay's words: its clock, counts and closing lines at the moment drawn; its credit.
    if (el.source?.replay) {
      const rp = videoNow.current?.parts?.replay;
      if (!rp) return null;
      if (el.type === 'credit') {
        const panel = drawnDoc().elements.find((e) => e.id === el.source.map);
        const imagery = panel ? BACKDROPS[panel.map.basemap]?.credit : null;
        return `${rp.credit()}${imagery ? ` Imagery: ${imagery}.` : ''}${panel?.map.roads ? ' Roads and places: US Census.' : ''}`;
      }
      return rp.words(el.source.replay, replayT.current);
    }
    // A customized forecast's own words: its title and second line, its credit; your brand name.
    if (el.source?.brand === 'name') return T.footName || (T.branded ? null : 'theweatherspectrum.com');
    // A customized post's words: always the template's current ones (they follow the data).
    if (el.source?.template && el.source.template !== true) {
      const tp = videoNow.current?.parts;
      if (!tp) return null;
      // (A briefing's title and second line: yours when you've typed them, as in the template.)
      if (el.source.template === 'title') return briefRef.current.title || tp.title || null;
      if (el.source.template === 'subtitle') return briefRef.current.subtitle || tp.subtitle || ''; // (none: blank, not "Your text")
      if (el.source.template === 'fact') return factsOf(tp)[el.source.i] || ''; // (none for this data: blank, not "Your text")
      if (el.source.template === 'credit') {
        const panel = drawnDoc().elements.find((e) => e.id === el.source.map);
        return `${withImagery(tp.credit, panel ? panel.map.basemap : backdrop)}${addedCredit(panel)}${panel?.map.roads ? ' Roads and places: US Census.' : ''}`;
      }
    }
    if (el.type === 'legend' && el.source?.template) {
      const tp = videoNow.current?.parts;
      return tp?.legendItems?.length || tp?.legend?.length || factsOf(tp).length ? 'legend' : null;
    }
    if (el.source?.forecast === 'title' || el.source?.forecast === 'subtitle' || el.source?.forecast === 'credit') {
      const doc = fxNow.current?.doc;
      if (!doc) return null;
      if (el.source.forecast === 'title') return String(doc.title || '').trim() || 'Forecast';
      if (el.source.forecast === 'subtitle') return String(doc.subtitle || '').trim(); // (none: blank, not "Your text")
      const panel = drawnDoc().elements.find((e) => e.id === el.source.map);
      const shown = panel ? panelProducts(panel).filter((p) => p.status === 'ready' && p.data?.credit) : [];
      const bd = panel ? (shown.find((p) => p.data.satellite) ? null : panel.map.basemap) : backdrop;
      // Places listed or labeled from the forecast's areas: where the place list comes from.
      const placesShown = drawnDoc().elements.some((e) => !e.hidden && ((e.type === 'legend' && e.source?.forecast && ['columns', 'rows'].includes(e.style?.layout) && e.style?.places > 0) || (e.type === 'map' && e.map?.places === 'forecast')));
      return [forecastCredit(doc, bd, kit?.brandName || ''), shown.length ? `Official products shown for reference: ${shown.map((p) => p.data.cite || p.data.credit).join('; ')}.` : '', placesShown ? `${PLACES_SOURCE}.` : ''].filter(Boolean).join(' ');
    }
    // A custom forecast's own required pieces: its designation, times and legend.
    if (el.source?.forecast) {
      const doc = fxNow.current?.doc;
      if (!doc) return null;
      if (el.type === 'designation') {
        const d = forecastDesignation(doc, kit?.brandName || '');
        return d.sub ? `${d.main} · ${d.sub}` : d.main;
      }
      // (A design may show the two apart: part 'valid' or 'issued'; the save check wants both shown.)
      if (el.type === 'validity') {
        const part = el.style?.part;
        return [part !== 'valid' ? issuedText(doc.times || {}) : '', part !== 'issued' ? validText(doc.times || {}) : ''].filter(Boolean).join(' · ') || null;
      }
      if (el.type === 'legend') return hasLegend(doc) ? 'legend' : null;
    }
    if (el.type === 'value') {
      const s0 = bindingState(el);
      return s0.status === 'ready' ? s0.resolved.text : s0.status === 'loading' ? '…' : 'Unavailable';
    }
    if (isStatLegend(el)) return drawnDoc().elements.some((e) => e.id === el.source.map) ? 'legend' : null;
    if (el.type === 'credit' && el.source?.data) {
      // Every weather value and table in this piece, with its source and time; every statistic's source, once, with its data version.
      const stats = statCredit(drawnDoc().elements.filter((x) => isStat(x) && !x.hidden).map((x) => ({ el: x, state: statState(x) })));
      const credits = [];
      for (const e of drawnDoc().elements.filter((x) => (x.type === 'value' || x.type === 'table') && !x.hidden)) {
        const s0 = bindingState(e);
        if (s0.status === 'ready' && s0.resolved.credit) credits.push(`${s0.resolved.credit}${e.bind.mode === 'pinned' ? ` (kept from ${new Date(s0.resolved.pinnedAt).toLocaleString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })})` : ''}`);
      }
      return credits.length || stats.length ? `Data: ${[...new Set([...credits, ...stats])].join('; ')}.` : null;
    }
    if (el.type !== 'credit' || !el.source?.map) return el.text ?? null;
    const panel = drawnDoc().elements.find((e) => e.id === el.source.map);
    if (!panel) return null;
    const ready = panelProducts(panel).filter((p) => p.status === 'ready' && p.data?.credit);
    const imagery = BACKDROPS[panel.map.basemap]?.credit;
    const parts = [];
    if (ready.length) parts.push(`Data: ${ready.map((p) => p.data.credit).join('; ')}.`);
    if (imagery && !ready.some((p) => p.data.satellite)) parts.push(`Imagery: ${imagery}.`);
    if (panel.map.roads) parts.push('Roads and places: US Census.');
    // Storm records: what each mark is, and the records' source.
    const evs = (panel.map.layers || []).filter((l) => l.events).map((l) => ({ l, s: eventState(l.events) })).filter((x) => x.s.status === 'ready');
    if (evs.length) parts.push(`${evs.map(({ l, s }) => eventWords(l.events, s.data).credit).join('; ')}. Source: NOAA/NWS Storm Prediction Center Severe Weather Database (final${statIndex.current?.source?.updated ? `, updated ${statIndex.current.source.updated}` : ''}).`);
    return parts.join(' ') || null;
  };
  // Problems on the frame just drawn (call right after drawing it): required information covered, off the edge, too small or faint.
  // (Times, legends and the designation no longer stop a save: placed, sized, hidden or deleted as
  // you choose. Owner, 2026-12-08: "we don't need to babysit people". What still stops one: official
  // alert wording on your own forecast, and weather values that are loading or unavailable.)
  // (Nothing you choose stops a save: owner, 2026-12-08, "no blocks to saving". What's still
  // loading is waited for, so the file isn't missing what you asked for.)
  const frameIssues = () => dataIssues().filter((p) => p.loading);
  // A save refused for a reason that can go away (QA ST-008): the message says
  // why, and is taken down as soon as that reason is gone, so an old "Not saved"
  // never sits beside a ready piece. still(): is the reason still there?
  const refusal = useRef(null); // { text, still }
  const refuse = (text, still) => Object.assign(new Error(text), { still });
  // A problem on the frame: still there while the same element has the same problem.
  // (Contrast is measured only on the frame being saved: that one lasts until the piece changes.)
  const refuseFor = (issues) => {
    const first = issues[0];
    const text = `Not saved: ${first.message}${issues.length > 1 ? ` (${issues.length - 1} more to fix)` : ''}`;
    const same = (q) => q.id === first.id && q.message === first.message;
    const doc = compRef.current;
    const measured = !frameIssues(false).some(same);
    // Every problem that has a fix: offered as "Fix it and save" (only when all of them do).
    const fixes = issues.every((q) => q.fix) ? issues : null;
    return Object.assign(refuse(text, () => (measured ? compRef.current === doc : frameIssues(false).some(same))), { fixes });
  };
  const showError = (err) => {
    setMessage(err.message);
    refusal.current = err.still ? { text: err.message, still: err.still, fixes: err.fixes || null } : null;
  };
  // The save that was refused, to make again once it's fixed.
  const lastSave = useRef(null);
  // "Fix it and save": each problem's own fix (integrity.js), applied as ordinary edits (undo puts
  // them back), then the same save again. The checks run again as always.
  const fixAndSave = async () => {
    const r = refusal.current;
    if (!r?.fixes) return;
    const A = compEditor.actions;
    const done = [];
    markUser(); // your edit: an undo step and unsaved work, however the button was pressed
    for (const q of r.fixes) {
      const f = q.fix;
      if (f.box) A.setBox(q.id, f.box);
      if (f.style) A.update(q.id, { style: f.style });
      if (f.opacity != null) A.update(q.id, { opacity: f.opacity });
      if (!done.includes(f.what)) done.push(f.what);
    }
    refusal.current = null;
    setMessage(`Fixed: ${done.join('; ')}. Saving...`);
    await new Promise((res) => setTimeout(res, 50)); // (drawn with the changes first)
    const again = lastSave.current;
    if (again) await again({ fixed: done });
  };
  useEffect(() => {
    const r = refusal.current;
    if (!r) return;
    if (message !== r.text) refusal.current = null;
    else if (!r.still()) {
      refusal.current = null;
      setMessage(null);
    }
  });
  // Your wording anywhere in this piece (elements, script and caption edits,
  // scene cards, titles, thumbnail words). Independent forecasts follow the
  // forecast rules (no official alert names); everything else may talk about
  // real official products but not present itself as one. -> [{ id, message }]
  // Weather values and tables that can't be shown as they are: never exported loading or unavailable.
  const dataIssues = () =>
    compRef.current.elements
      .filter((e) => (e.type === 'value' || e.type === 'table') && !e.hidden)
      .flatMap((e) => {
        const s0 = bindingState(e);
        const name = e.name || (e.type === 'table' ? 'A table' : 'A weather value');
        if (s0.status === 'loading') return [{ id: e.id, message: `${name} is still loading.`, loading: true }];
        if (s0.status === 'unavailable') return [{ id: e.id, message: `${name} is unavailable: ${s0.why} Pin an earlier value, choose another, or remove it.` }];
        return [];
      })
      .concat(statIssues(compRef.current.elements, statState, statProblem))
      .concat(
        compRef.current.elements
          .filter((e) => e.type === 'map' && !e.hidden)
          .flatMap((e) =>
            (e.map.layers || [])
              .filter((l) => l.events)
              .flatMap((l) => {
                const s0 = eventState(l.events);
                const name = `${e.name || 'A map'}'s storm records`;
                if (s0.status === 'loading') return [{ id: e.id, message: `${name} are still loading.`, loading: true }];
                if (s0.status === 'unavailable') return [{ id: e.id, message: `${name} can't be shown: ${s0.why} Change them or remove them.` }];
                return [];
              })
          )
      );
  // onlyScene: a scene of yours (drawn by the scene list, inside its transitions); otherwise what belongs to no scene.
  // Remix: an alternative shown on the canvas in place of the piece (a preview; the project is unchanged),
  // drawn with map panels of its own (let go when Remix closes).
  const remixShown = useRef(null);
  const remixMaps = useRef(null);
  const remixPanels = () => (remixMaps.current ||= createMapPanels({ states: () => statesFor.current.world, data: (el, rc, box) => panelData(el, rc, box), budget: 96 * 1024 * 1024 }));
  const drawMode = useRef('preview');
  const sceneReport = useRef(null);
  // over: { doc, maps } to draw another composition (a Remix candidate) with its own map panels.
  const drawElements = (ctx, t, mode, onlyScene = null, over = null) => {
    const doc = over?.doc || remixShown.current?.doc || compRef.current;
    const was = drawingDoc.current;
    drawingDoc.current = doc === compRef.current ? null : doc;
    try {
      return drawElementsIn(ctx, t, mode, onlyScene, over, doc);
    } finally {
      drawingDoc.current = was;
    }
  };
  const drawElementsIn = (ctx, t, mode, onlyScene, over, doc) => {
    const panels = over?.maps || (remixShown.current ? remixPanels() : null);
    replayT.current = t ?? 0;
    const main = ctx.canvas === canvas.current;
    if (!doc.elements.some((e) => e.type !== 'template')) {
      if (main && !onlyScene) compReport.current = sceneReport.current || { overflow: [], missing: [], clipped: [] };
      return;
    }
    if (statesFor.current.src !== data.states && data.states) statesFor.current = { src: data.states, world: worldStates(data.states) };
    compMaps.current ||= createMapPanels({ states: () => statesFor.current.world, data: (el, rc, box) => panelData(el, rc, box) });
    const maps = panels || compMaps.current;
    const rc = createRenderContext({
      ctx,
      mode,
      time: video?.still ? null : t,
      format: shapeNow.current,
      resources: {
        scene: sceneSpan,
        duration: durNow.current,
        onlyScene,
        transparent: transparentNow.current,
        images: (id) => (id === 'brand:logo' ? T.logo || (T.branded ? null : siteLogoImage()) : layerImgs[id] || null),
        videos: (id) => (exportEls.current || clipEls.current).get(id) || null,
        maps,
        fontFamily: fontFamilyOf,
        text: boundText,
        table: tableOf,
        stat: statState,
        statGeo,
        statDetails,
        // An Outbreak Replay's timeline and legend.
        replay: (c, el, b, rc) => {
          const rp = videoNow.current?.parts?.replay;
          if (!rp) return false;
          if (rp.paintElement?.(c, el, b, rc)) return true; // (Animation Corner's own elements)
          const wl = doc.replay?.look?.warnings || {};
          if (el.replay?.kind === 'legend' && rp.still && wl.colorBy === 'time') paintTimeLegend(c, b, rp, el.style || {}, rc?.k || 1, { look: wl });
          else if (el.replay?.kind === 'legend' && rp.site && el.replay.map) {
            // A tornado replay: the color bar of what its map shows at this moment.
            const m = doc.elements.find((x) => x.id === el.replay.map);
            const p = rp.productAt(m?.map?.replay, rc?.time ?? 0);
            const bar = p === 'vel' ? { stops: LEGENDS['nws-vel'].stops, max: 100, ticks: [-50, 0, 50], units: 'kt' } : p === 'cc' ? { stops: LEGENDS['nws-cc'].stops, max: 1.05, ticks: [0.4, 0.8, 1], units: 'CC' } : { stops: LEGENDS['iem-n0q-dbz'].stops.filter(([v]) => v >= 5), ticks: [20, 40, 60], units: 'dBZ' };
            paintLegend(c, b, rp, el.style || {}, rc?.k || 1, { ...bar, look: wl });
          } else if (el.replay?.kind === 'legend') paintLegend(c, b, rp, el.style || {}, rc?.k || 1, { stops: el.replay.radar ? LEGENDS['iem-n0q-dbz'].stops.filter(([v]) => v >= 5) : null, look: wl });
          else if (el.replay?.kind === 'bars') paintBars(c, b, rp, { ...(el.style || {}), per: el.replay.per }, rc?.k || 1, { look: wl });
          else if (el.replay?.kind === 'states') paintStates(c, b, rp, el.style || {}, rc?.k || 1, { names: STATES });
          else paintTimeline(c, b, rp, rc?.time ?? 0, el.style || {}, rc?.k || 1);
          return true;
        },
        // A forecast's legend: its categories and fronts, laid out in the element's box.
        legend: (c, el, b, rc) => {
          if (el.source?.template) {
            // A customized post's legend: the template's own swatches, in this box, its words in the
            // element's own color (the swatches keep the data's colors).
            const tp = videoNow.current?.parts;
            const was = { text: drawStyle.text, sub: drawStyle.sub, body: drawStyle.body };
            // Only when the color was chosen on purpose (Remix sets ownColor): older projects stored a
            // fixed color the drawing never used, and must keep rendering as they did.
            if (el.style?.ownColor && el.style?.color) Object.assign(drawStyle, { text: el.style.color, sub: el.style.sub || el.style.color });
            if (el.style?.ownColor && el.style?.font) drawStyle.body = fontFamilyOf(el.style.font);
            try {
              if (tp?.kind === 'briefing') {
                drawBriefingFacts(c, withAdded(tp.legend), factsOf(tp), b, ((el.style?.scale || 1) * (el.style?.size || 27)) / 27 * (rc?.k || 1), el.style?.align || 'center');
                return true;
              }
              // The template's swatches and those of the official products added on its maps.
              const items = withAdded(tp?.legendItems);
              if (!items.length) return true;
              drawPostLegend(c, items, b, ((el.style?.scale || 1) * (el.style?.size || 28)) / 28 * (rc?.k || 1));
              return true;
            } finally {
              Object.assign(drawStyle, was);
            }
          }
          const doc0 = fxNow.current?.doc;
          if (!el.source?.forecast || !doc0) return false;
          // Its swatches as the map shows the areas (a design's area opacity, when it sets one).
          const doc = withAreaOpacity(doc0, areaOpacityIn(drawnDoc()));
          const st = el.style || {};
          if (st.fill) {
            c.save();
            c.beginPath();
            c.roundRect(b.x, b.y, b.w, b.h, st.radius || 0);
            c.fillStyle = st.fill;
            c.fill();
            c.restore();
          }
          // Columns or rows (a design's): each category with its bar, name and the places in its areas.
          if (st.layout === 'columns' || st.layout === 'rows') {
            const k = rc?.k || 1;
            const pad = (st.padding ?? 0) * k;
            const rows = st.layout === 'rows';
            const n = Math.max(0, Math.min(6, Math.round(st.places || 0)));
            const cl = n ? cityList() : null;
            const places = n && cl ? placesFor(doc0, cl, n, st.placeState ?? !rows) : null;
            const size = st.size || 24;
            const box = { x: b.x + pad, y: b.y + pad, w: b.w - pad * 2, h: b.h - pad * 2 };
            const common = {
              order: st.order || 'desc',
              heading: st.heading,
              places,
              sizes: { label: size * k, place: (st.placeSize || Math.round(size * (rows ? 0.84 : 0.88))) * k, head: (st.headSize || Math.round(size * (rows ? 0.64 : 0.66))) * k },
              colors: { text: st.ownColor && st.color ? st.color : drawStyle.text, muted: st.sub || drawStyle.muted, place: st.placeColor || (st.ownColor && st.color) || drawStyle.text },
              font: st.font ? fontFamilyOf(st.font) : null,
            };
            const r = rows
              ? drawLegendRows(c, doc, box, { ...common, rowH: (st.rowH || 76) * k, inline: st.placesInline !== false, nameW: (st.nameW || 260) * k, tick: st.tick || 'bar', rule: st.rule === undefined ? 'rgba(148,170,205,0.18)' : st.rule, sep: st.sep })
              : drawLegendColumns(c, doc, box, { ...common, gap: (st.gap ?? 24) * k, bar: st.bar || 'graded', barH: (st.barH ?? 14) * k, align: st.align === 'center' ? 'center' : 'left' });
            return { overflow: r.overflow, missing: n && !cl ? 'places' : null };
          }
          const pad = st.padding ?? 12;
          // scale: how big the legend's type is drawn (1 = as the forecast template draws it at 1080 wide).
          // (The inspector's Size sets st.size: 24 is the template's own.)
          const sc = (st.scale || 1) * ((st.size || 24) / 24) * (rc?.k || 1);
          c.save();
          c.translate(b.x + pad, b.y + pad);
          c.scale(sc, sc);
          // Its words in the element's own color (the swatches keep the categories' colors).
          // (Its heading too: on a light page the default pale gray heading can't be read.)
          const was = { text: drawStyle.text, muted: drawStyle.muted, body: drawStyle.body };
          if (st.ownColor && st.color) Object.assign(drawStyle, { text: st.color, muted: st.sub || st.color });
          if (st.ownColor && st.font) drawStyle.body = fontFamilyOf(st.font);
          try {
            drawForecastLegend(c, doc, { x: 0, y: 0, w: (b.w - pad * 2) / sc, h: (b.h - pad * 2) / sc }, { vertical: st.layout === 'vertical', align: st.align === 'left' ? 'left' : 'center', valign: st.valign === 'top' ? 'top' : 'middle', order: st.order, heading: st.heading, swatch: st.swatch });
          } finally {
            Object.assign(drawStyle, was);
            c.restore();
          }
          return true;
        },
      },
    });
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    try {
      // A transparent image leaves out the background (the canvas color and a full-size background box at the bottom).
      const bgEl = (e) => e.role === 'background' || (e.type === 'rect' && e.locked && e.name === 'Background' && e.box.x <= 0 && e.box.y <= 0 && e.box.w >= doc.canvas.w && e.box.h >= doc.canvas.h);
      // The text being typed on the canvas is drawn without its words (the text field shows them).
      const typing = mode === 'preview' ? inlineRef.current?.id : null;
      const shown = doc.elements.filter((e) => e.type !== 'template' && !(transparentNow.current && bgEl(e))).map((e) => (e.id === typing ? { ...e, text: ' ', source: undefined } : e)); // (a bound title too: its words come from its source)
      const r = renderComposition(rc, { ...doc, elements: shown });
      if (main && onlyScene) sceneReport.current = r;
      else if (main) compReport.current = sceneReport.current ? { overflow: [...sceneReport.current.overflow, ...r.overflow], missing: [...sceneReport.current.missing, ...r.missing], clipped: [...(sceneReport.current.clipped || []), ...(r.clipped || [])] } : r;
      return r; // (what was drawn: Remix's quality gate reads it)
    } finally {
      ctx.restore();
    }
  };
  layoutRef.current = (ctx, it, local) => drawElements(ctx, it.start + local, drawMode.current, it.uid);
  // clean: for the file (no selection outline or guides).
  const drawAt = (t, clean = false) => {
    const c = canvas.current;
    if (!c || !video?.draw) return;
    clock.current = t;
    drawMode.current = clean ? 'export' : 'preview';
    sceneReport.current = null;
    setFrame(video.frame || (video.briefing ? 'briefing' : video.still ? 'post' : 'video'));
    setStyle(style, fontDef, captions && !video.still ? capY : null, T.accentSolid);
    const ctx = c.getContext('2d');
    if (video.forecast) video.mode = clean ? 'export' : 'preview'; // reference layers you keep out of the file
    setCamAdjust(video.still && postView ? (cam) => adjustCam(cam, postView) : null);
    const showing = remixShown.current; // a Remix alternative shown in place of the piece (nothing in the project changes)
    try {
      // The template draws itself, unless you've customized its layout (then your elements are the whole piece).
      if (templateShown() && !showing) drawVideo(ctx, t);
      else ctx.clearRect(0, 0, c.width, c.height);
    } finally {
      setCamAdjust(null);
      toFrame(ctx); // (frame units, at the pixel ratio a large image is drawn at)
    }
    drawWatermark(ctx, watermarkImg, kit?.watermark);
    drawElements(ctx, t, clean ? 'export' : 'preview');
    // What has to stay readable (a forecast's designation, times and credit) goes over your layers.
    if (video.overlay && templateShown() && !showing) {
      video.overlay(ctx);
      toFrame(ctx);
    }
    if (captions && !video.still) drawCaptions(ctx, cues, t, capY, capStyle, capAt);
    if (!clean && video.forecast && !showing) fx.editor.drawOverlay(ctx);
    if (!clean && !showing) drawEditorOverlay(ctx, compEditor.overlay(), compPx());
    if (!clean && mapMode && mapEl(mapMode)) {
      // Moving a map: its edge in amber (preview only).
      const b = panelBox(mapEl(mapMode));
      const k = compPx();
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 4 * k;
      ctx.setLineDash([12 * k, 8 * k]);
      ctx.strokeRect(b.x + 2 * k, b.y + 2 * k, b.w - 4 * k, b.h - 4 * k);
      ctx.setLineDash([]);
      ctx.font = `700 ${Math.round(15 * k)}px Inter, system-ui, sans-serif`;
      const label = 'Moving the map: drag, scroll to zoom, Esc when done';
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = 'rgba(251,191,36,0.95)';
      ctx.fillRect(b.x + 10 * k, b.y + 10 * k, tw + 20 * k, 30 * k);
      ctx.fillStyle = '#0b1220';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, b.x + 20 * k, b.y + 25 * k);
      ctx.restore();
    }
  };
  // Canvas pixels per screen pixel (the selection's lines and handles keep their size on screen).
  const compPx = () => {
    const c = canvas.current;
    const r = c?.getBoundingClientRect();
    return c && r?.width ? c.width / r.width : 1;
  };
  useEffect(() => {
    drawAt(time);
    if (playing.current) {
      const now = clipsAt(time);
      for (const { v, at } of now) {
        if (Math.abs(v.currentTime - at) > 0.3) v.currentTime = at;
        if (v.paused) v.play().catch(() => {});
      }
      for (const v of clipEls.current.values()) if (!now.some((c) => c.v === v) && !v.paused) v.pause();
      return undefined;
    }
    if (clipsAt(time).length) syncClips(time).then(() => !playing.current && drawAt(time));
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
  }, [video, time, style, fontReady, captions, cues, capStyle, capY, watermarkImg, kit?.watermark, postView, roads, cdoc, selIds, layerImgs, clipTick, fx.doc]); // eslint-disable-line react-hooks/exhaustive-deps
  redrawNow.current = () => drawAt(time);
  if ((import.meta.env.DEV || import.meta.env.VITE_E2E) && typeof window !== 'undefined') window.__studio = { ...window.__studio, drawAt, video, setPixelRatio, pixelRatio, seek: (t) => seek(t), timeline: () => compNow.current, clock: () => clock.current, creditWords: (id, over = null) => { const d = over || remixShown.current?.doc || compRef.current; const c = d.elements.find((e) => (id ? e.id === id : e.type === 'credit' && e.source?.data)); if (!c) return null; drawingDoc.current = d === compRef.current ? null : d; try { return boundText(c); } finally { drawingDoc.current = null; } }, remixBaseDoc: () => remixBase().doc, snapshot: () => decodeSnapshot(snapRef.current.entry), statOf: (id) => { const el = compRef.current.elements.find((e) => e.id === id); const s0 = el ? statState(el) : null; return s0 && { status: s0.status, why: s0.why || null, source: s0.result?.source || null, about: s0.result?.measure.about || null, total: s0.result?.total?.value ?? null, rows: (s0.result?.allRows || s0.result?.rows || []).map((r) => [r.key, r.status, r.text]), paths: s0.result?.paths?.length || 0 }; } }; // the end-to-end tests
  // The end-to-end tests and benchmarks (scripts/e2e/audit-bench.mjs): how long each update took, and what's held in memory.
  useEffect(() => {
    if (!(import.meta.env.DEV || import.meta.env.VITE_E2E)) return;
    const p = (window.__studioPerf ||= { renders: [] });
    p.renders.push(performance.now() - renderAt);
    if (p.renders.length > 2000) p.renders.splice(0, 1000);
  });

  // forExport: the players of the video being made; otherwise the preview's.
  const clipsAt = (t, forExport = false) => {
    const player = forExport ? (id) => exportEls.current?.get(id) || null : previewClip;
    const out = [];
    for (const it of comp?.items || []) if (it.type === 'clip' && t >= it.start && t < it.start + it.len) out.push({ v: player(it.mediaId), at: (it.trimIn || 0) + (t - it.start) });
    for (const l of compRef.current.elements) {
      const from = l.time?.from ?? null;
      const to = l.time?.to ?? null;
      if (l.type === 'clip' && l.asset && !l.hidden && (from == null || t >= from) && (to == null || t < to)) out.push({ v: player(l.asset), at: (l.trimIn || 0) + (t - (from || 0)) });
    }
    return out.filter((c) => c.v);
  };
  // Puts each clip on its frame for time t. forExport: the saved video's players, on the exact frame.
  const syncClips = (t, forExport = false) =>
    Promise.all(
      clipsAt(t, forExport).map(({ v, at }) => {
        const want = Math.min(Math.max(0, at), Math.max(0, (v.duration || at) - 0.02));
        if (Math.abs(v.currentTime - want) <= (forExport ? 0.002 : 0.12) && v.readyState >= 2) return null;
        // Lands on the frame (one retry if the player stalls).
        const once = () =>
          new Promise((res) => {
            const done = (ok) => {
              v.removeEventListener('seeked', onSeeked);
              clearTimeout(id);
              res(ok);
            };
            const onSeeked = () => done(true);
            const id = setTimeout(() => done(false), 2500);
            v.addEventListener('seeked', onSeeked);
            v.currentTime = want;
          });
        return once().then((ok) => (ok ? null : once()));
      })
    );
  const stop = () => {
    if (playing.current) cancelAnimationFrame(playing.current);
    playing.current = null;
    stopMix();
    for (const v of clipEls.current.values()) v.pause();
  };
  // opts: { from, silent } (silent: no sound, while recording a voiceover).
  const play = (opts = {}) => {
    stop();
    const from = opts.from ?? (time >= duration ? 0 : time); // at the end: start over
    if (!opts.silent) {
      const tr = mixTracks();
      if (tr.music || tr.voice || tr.clips.length) playMix(tr, from, duration);
    }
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
  // Plays from..until (one scene), then stops there.
  const playRange = (from, until) => {
    play({ from });
    const id = setInterval(() => {
      if (!playing.current) return clearInterval(id);
      if (performance.now() - started > (until - from) * 1000) {
        clearInterval(id);
        stop();
        setTime(Math.max(from, until - 0.05));
      }
    }, 50);
    const started = performance.now();
  };
  useEffect(() => stop, []);
  // Fresh players for making a video (nothing half-done from previewing can hold them up).
  const openExportClips = async () => {
    const ids = new Set([...(comp?.items || []).filter((it) => it.type === 'clip').map((it) => it.mediaId), ...compRef.current.elements.filter((l) => l.type === 'clip' && l.asset).map((l) => l.asset)]);
    if (!ids.size) return;
    const m = new Map();
    for (const id of ids) {
      const rec = await getMedia(id);
      if (!rec) continue;
      const v = document.createElement('video');
      v.muted = true;
      v.playsInline = true;
      v.preload = 'auto';
      await new Promise((res) => {
        const t = setTimeout(res, 15000);
        v.addEventListener(
          'loadeddata',
          () => {
            clearTimeout(t);
            res();
          },
          { once: true }
        );
        v.src = URL.createObjectURL(rec.blob);
      });
      m.set(id, v);
    }
    exportEls.current = m;
  };
  const closeExportClips = () => {
    for (const v of exportEls.current?.values() || []) {
      v.pause();
      URL.revokeObjectURL(v.src);
      v.removeAttribute('src');
    }
    exportEls.current = null;
  };
  const seek = (t) => {
    stop();
    setTime(t);
  };

  const fileName = (ext) =>
    `${video.fileBase}${uses === 'period' ? `-${kind === 'year' ? year : `${year}-${String(month).padStart(2, '0')}`}` : ''}${!video.still && format !== '9x16' ? `-${format}` : ''}.${ext}`;
  // Thumbnail (YouTube, 1280 x 720) from the moment the preview is on: null
  // when closed; the words are for this thumbnail only (never saved).
  const [thumb, setThumb] = useState(null); // { headline, stat, edited }
  const [thumbUrl, setThumbUrl] = useState(null);
  // Your photo for the thumbnail (kept in this browser, like layer images).
  const [thumbPhoto, setThumbPhoto] = useState(null);
  useEffect(() => {
    setThumbPhoto(null);
    if (!thumb?.photoId) return undefined;
    let alive = true;
    getMedia(thumb.photoId)
      .then((m) => {
        if (!m || !alive) return;
        const img = new Image();
        const url = URL.createObjectURL(m.blob);
        img.onload = () => {
          URL.revokeObjectURL(url); // the picture stays decoded in img
          if (alive) setThumbPhoto(img);
        };
        img.onerror = () => URL.revokeObjectURL(url);
        img.src = url;
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [thumb?.photoId]);
  const thumbCanvas = useRef(null);
  // The headline starts as the video's title (until you type your own).
  useEffect(() => {
    if (!thumbMode) setThumb(null);
    else setThumb((t) => (t?.edited ? t : { ...THUMB_DEFAULTS, ...(t || {}), headline: video?.title || '', stat: t?.stat || '', sub: t?.sub || '', edited: false }));
  }, [thumbMode, video?.title]); // eslint-disable-line react-hooks/exhaustive-deps
  const renderThumb = () => {
    if (!thumb || !video?.draw || video.still) return null;
    const frame = document.createElement('canvas');
    [frame.width, frame.height] = vSize;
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
      ...THUMB_DEFAULTS,
      ...thumb,
      photo: thumb.photoId ? thumbPhoto : null,
      logo: T.logo || (T.branded ? null : siteLogoImage()),
      name: T.footName,
      accent: style.accent || T.accentSolid,
    });
    drawAt(time); // the preview back as it was
    return out;
  };
  // While a large image or video is being made (drawn at pixel ratio 2), the thumbnail waits:
  // drawn meanwhile it came out at that ratio, and switching the ratio for it would make the
  // export's map caches start over (scripts/e2e/render-overlap.mjs).
  const largeExportDone = async () => {
    while (pixelRatio() !== 1) await new Promise((r) => setTimeout(r, 250));
  };
  useEffect(() => {
    if (!thumb) return undefined;
    let alive = true;
    const id = setTimeout(async () => {
      await largeExportDone();
      if (!alive) return;
      const out = renderThumb();
      if (out) setThumbUrl(out.toDataURL('image/jpeg', 0.85));
    }, 150);
    return () => {
      alive = false;
      clearTimeout(id);
    };
  }, [thumb, time, video, style, fontReady, imageryReady, T.logo, T.footName, thumbPhoto]); // eslint-disable-line react-hooks/exhaustive-deps
  const saveThumb = async () => {
    if (pixelRatio() !== 1) {
      setMessage('The thumbnail is saved as soon as the video being made is done.');
      await largeExportDone();
    }
    const out = renderThumb();
    if (!out) return;
    const blob = await new Promise((res) => out.toBlob(res, 'image/png'));
    if (blob) await deliver(blob, `${video.fileBase}-thumbnail.png`, 'Image');
  };

  // A finished file waiting for a tap on phones: { blob, name, kind }.
  const [ready, setReady] = useState(null);
  const [fcSaved, setFcSaved] = useState(false); // the first forecast image saved (the guide's last step)
  useEffect(() => setReady(null), [video]);
  // Phones: the share sheet (Save to Photos). If the browser won't open it
  // (the tap that started this was too long ago), a "Save to phone" button
  // waits for a fresh tap; if sharing isn't possible at all, a download.
  // Everything else: a download.
  const deliver = async (blob, name, kind) => {
    const file = new File([blob], name, { type: blob.type });
    if (shareToSave() && navigator.canShare?.({ files: [file] })) {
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
  // Reference layers set to be in the image that couldn't be loaded: before
  // anything is saved, you choose to try again, leave them out, or cancel.
  const fxNow = useRef(fx);
  fxNow.current = fx;
  const [refChoice, setRefChoice] = useState(null); // { labels, resolve }
  // -> [label with the reason]: a forecast's reference layers and your map panels' products that failed.
  const failedLabels = () => {
    const f = fxNow.current;
    const out = [];
    // (A customized forecast's image has what its maps have: their products, below. QA ST-117.)
    if (isForecast && f.doc && templateShown())
      for (const r of (f.getDoc().refs || []).filter((x) => x.on && x.inExport !== false && !f.refData.some((d) => d.id === x.id) && f.refStatus[x.id] && f.refStatus[x.id] !== 'loading')) out.push(`${referenceOf(r.id)?.label || r.id}: ${f.refStatus[r.id]}`);
    for (const el of compRef.current.elements.filter((e) => e.type === 'map' && !e.hidden))
      for (const p of panelProducts(el).filter((x) => x.status === 'failed')) out.push(`${p.label} (${el.name || 'map'}): ${p.error}`);
    return out;
  };
  const failedRefs = failedLabels;
  // Your map panels' products still loading (a file never shows half the data).
  const loadingProducts = () => compRef.current.elements.filter((e) => e.type === 'map' && !e.hidden).flatMap((el) => panelProducts(el).filter((p) => p.status === 'loading').map((p) => p.label));
  // -> 'go' (nothing failed, or you chose to leave them out) | 'cancel'.
  const askAboutRefs = () =>
    new Promise((resolve) => {
      const failed = failedLabels();
      if (!failed.length) return resolve('go');
      setRefChoice({ labels: failed, resolve });
    });
  const retryRefs = async () => {
    const pending = refChoice;
    setRefChoice(null);
    fxNow.current.refreshRefs();
    mapData.current.refresh();
    const t0 = Date.now();
    await new Promise((r) => setTimeout(r, 400));
    while (Date.now() - t0 < 50000 && Object.values(fxNow.current.refStatus).some((v) => v === 'loading')) await new Promise((r) => setTimeout(r, 300));
    while (Date.now() - t0 < 50000 && loadingProducts().length) await new Promise((r) => setTimeout(r, 300));
    const failed = failedLabels();
    if (!failed.length) return pending.resolve('go');
    setRefChoice({ ...pending, labels: failed });
  };
  // ---------- What an image is saved as: PNG, JPEG (smaller), or PNG with a transparent background
  // (only when the piece is all your elements: a template draws its own background).
  const [imageType, setImageTypeState] = useState(() => remembered('ws.studio.imageType', 'png'));
  const setImageType = (v) => {
    remember('ws.studio.imageType', v);
    setImageTypeState(v);
  };
  const canTransparent = () => !templateShown();
  const typeNow = () => (imageType === 'transparent' && !canTransparent() ? 'png' : imageType);
  // Image size: standard, or large (twice the pixels each way, drawn sharp at that size, never
  // scaled up). Large needs the canvas to stay within what browsers reliably allow (4,096 a side,
  // 16.7 million pixels).
  const [imageScale, setImageScaleState] = useState(() => (remembered('ws.studio.imageScale', 1) === 2 ? 2 : 1));
  const setImageScale = (v) => {
    remember('ws.studio.imageScale', v);
    setImageScaleState(v);
  };
  // The layers list kept in view while editing an element (QA ST-E02), remembered.
  const [layersPinned, setLayersPinnedState] = useState(() => remembered('ws.studio.layersPinned', false) === true);
  const setLayersPinned = (v) => {
    remember('ws.studio.layersPinned', v);
    setLayersPinnedState(v);
  };
  // Video size: standard, or large (twice the pixels each way: 4K for 9:16 and 16:9), drawn sharp at
  // that size frame by frame. Only where the browser can encode H.264 at that size (level 5.1: up
  // to 4,096 a side, 36,864 macroblocks); never recorded in real time, which would drop frames.
  const [videoScale, setVideoScaleState] = useState(() => (remembered('ws.studio.videoScale', 1) === 2 ? 2 : 1));
  const setVideoScale = (v) => {
    remember('ws.studio.videoScale', v);
    setVideoScaleState(v);
  };
  const canLargeVideo = () => vSize[0] * 2 <= 4096 && vSize[1] * 2 <= 4096 && Math.ceil((vSize[0] * 2) / 16) * Math.ceil((vSize[1] * 2) / 16) <= 36864;
  const videoScaleNow = () => (videoScale === 2 && canLargeVideo() && videoOut?.large?.ok ? 2 : 1);
  const largeVideoName = () => (Math.max(vSize[0], vSize[1]) * 2 === 3840 ? '4K' : 'Large');
  const canLarge = () => gSize[0] * 2 <= 4096 && gSize[1] * 2 <= 4096 && gSize[0] * gSize[1] * 4 <= 16.7e6;
  const scaleNow = () => (imageScale === 2 && canLarge() ? 2 : 1);
  const transparentNow = useRef(false);
  const cancelExport = useRef(false);
  const makeImage = async () => {
    // An independent forecast is only saved finished: times, designation, honest wording.
    let missing = [];
    if (video?.forecast) {
      const first = fx.problems.errors[0];
      if (first) throw refuse(first, () => fxNow.current.problems.errors.includes(first));
    }
    if (video?.forecast && templateShown()) {
      // Reference layers set to be in the image: never saved half-loaded.
      const inImage = (fx.getDoc().refs || []).filter((r) => r.on && r.inExport !== false);
      const loading = inImage.find((r) => fx.refStatus[r.id] === 'loading');
      if (loading) throw refuse(`${referenceOf(loading.id)?.label || 'A reference layer'} is still loading. Wait for it, or turn off "In the saved image" for it.`, () => fxNow.current.refStatus[loading.id] === 'loading');
      missing = inImage.filter((r) => !fx.refData.some((x) => x.id === r.id)).map((r) => referenceOf(r.id)?.label || r.id);
    }
    const busy = loadingProducts();
    if (busy.length) throw refuse(`${busy[0]} is still loading on a map. Wait for it, or remove it from the map.`, () => loadingProducts().includes(busy[0]));
    // Products on your maps that couldn't load, left out as you chose (askAboutRefs): named in the result.
    for (const el of compRef.current.elements.filter((e) => e.type === 'map' && !e.hidden)) for (const p of panelProducts(el).filter((x) => x.status === 'failed')) missing.push(`${p.label} (${el.name || 'map'})`);
    await fontsForExport();
    await compMaps.current?.ready();
    // A large image: the canvas holds twice the pixels while the file is made, and everything is
    // drawn at that ratio (sharp map imagery, lines and text); put back as it was afterwards.
    const scale = scaleNow();
    const cv = canvas.current;
    const [w0, h0] = [cv.width, cv.height];
    if (scale !== 1) {
      setPixelRatio(scale);
      cv.width = w0 * scale;
      cv.height = h0 * scale;
    }
    let blob;
    const type = typeNow();
    try {
      drawAt(0, true);
      // Sharp map tiles and radar (a forecast's reference imagery can take longer). A large image
      // needs about four times the tiles, one level finer: it waits longer, and draws twice.
      const wait = (video?.forecast ? 8000 : 2000) * (scale > 1 ? 4 : 1);
      await Promise.race([tilesSettled(), new Promise((r) => setTimeout(r, wait))]);
      drawAt(0, true);
      if (scale > 1) {
        await Promise.race([tilesSettled(), new Promise((r) => setTimeout(r, wait / 2))]);
        drawAt(0, true);
        // Never a large image with imagery missing: said, and the standard size offered.
        if (tilesPending() > 0) throw new Error('Map imagery for the large image is still loading. Try again in a moment, or save the standard size.');
      }
      const issues = frameIssues(true);
      if (issues.length) throw refuseFor(issues);
      try {
        // Transparent: drawn again without the background (the checks above ran on the full frame).
        if (type === 'transparent') {
          transparentNow.current = true;
          drawAt(0, true);
        }
        blob = await new Promise((res, rej) => canvas.current.toBlob((b) => (b ? res(b) : rej(new Error("The image couldn't be made."))), type === 'jpeg' ? 'image/jpeg' : 'image/png', 0.92));
      } finally {
        if (transparentNow.current) {
          transparentNow.current = false;
          drawAt(0, true);
        }
      }
    } finally {
      if (scale !== 1) {
        setPixelRatio(1);
        cv.width = w0;
        cv.height = h0;
        drawAt(clock.current ?? 0);
      }
    }
    return { blob, name: `${video.fileBase}${gFormat !== '4x5' ? `-${gFormat}` : ''}${scale > 1 ? '-large' : ''}${type === 'transparent' ? '-transparent' : ''}.${type === 'jpeg' ? 'jpg' : 'png'}`, missing };
  };
  const saveImage = async ({ fixed = null } = {}) => {
    lastSave.current = saveImage;
    setMessage(null);
    try {
      if ((await askAboutRefs()) === 'cancel') return setMessage('Not saved.');
      const { blob, name, missing } = await makeImage();
      await deliver(blob, name, 'Image');
      if (fixed?.length) setMessage((m) => `Fixed: ${fixed.join('; ')}. ${m || ''}`.trim());
      if (missing.length) setMessage((m) => `${m ? `${m} ` : ''}Left out of the image, as you chose: ${missing.join(', ')}.`);
      // Text past the edge of the image is cut there (allowed: a bleed can be on purpose), said plainly.
      const cut = (compReport.current.clipped || []).map((c) => compRef.current.elements.find((e) => e.id === c.id)).filter(Boolean);
      if (cut.length) setMessage((m) => `${m ? `${m} ` : ''}Note: ${cut.map((e) => e.name || 'a text element').join(', ')} runs off the edge of the image, so part of it is cut off in the file.`);
      if (isForecast) setFcSaved(true);
    } catch (err) {
      showError(err);
    }
  };
  // The video file: { blob, name }.
  const makeVideo = async ({ scale = 1 } = {}) => {
    const cv = canvas.current;
    const [w0, h0] = [cv.width, cv.height];
    try {
      // A large video: the canvas holds twice the pixels while it's made, everything drawn at that
      // ratio (map imagery a level finer, lines and text sharp); put back as it was afterwards.
      if (scale !== 1) {
        setPixelRatio(scale);
        cv.width = w0 * scale;
        cv.height = h0 * scale;
      }
      await fontsForExport(); // (batches call this directly)
      await openExportClips();
      setFrame('video');
      setStyle(style, fontDef, captions ? capY : null, T.accentSolid);
      const rp = video.parts?.replay || null;
      rp?.startExport?.();
      // (Development and the browser tests: where an export's time goes, per frame part.)
      const perf = import.meta.env.DEV || import.meta.env.VITE_E2E ? ((window.__studioPerf ||= { renders: [] }).export = { frames: 0, paint: 0, radar: 0, sharp: 0, tiles: 0, tileWaits: 0, tileTimeouts: 0, encode: 0, last: 0 }) : null;
      const lap = (k, t0) => perf && (perf[k] += performance.now() - t0);
      const drawFrame = async (t) => {
        if (cancelExport.current) throw new Error('Cancelled.');
        if (perf) {
          if (perf.last) perf.encode += performance.now() - perf.last; // between frames: the encoder
          perf.frames++;
        }
        let t0 = performance.now();
        await syncClips(t, true);
        const ctx = canvas.current.getContext('2d');
        const paint = () => {
          clock.current = t;
          drawMode.current = 'export';
          sceneReport.current = null;
          if (templateShown()) drawVideo(ctx, t);
          else ctx.clearRect(0, 0, canvas.current.width, canvas.current.height);
          toFrame(ctx); // (frame units, at the pixel ratio a large video is drawn at)
          drawWatermark(ctx, watermarkImg, kit?.watermark);
          drawElements(ctx, t, 'export');
          if (captions) drawCaptions(ctx, cues, t, capY, capStyle, capAt);
        };
        // An Outbreak Replay: every frame shows its own radar scan. A scan not here yet is
        // waited for and the frame drawn again (twice at most: the second wait covers a view
        // the first draw didn't know it needed).
        rp?.exact();
        paint();
        lap('paint', t0);
        t0 = performance.now();
        for (let i = 0; rp && i < 2 && (await rp.settle()); i++) {
          rp.exact();
          paint();
        }
        lap('radar', t0);
        t0 = performance.now();
        // A tornado replay: a frame showing a new scan waits for its sharp view of the map (drawn
        // from the scan's own data), then is drawn again, so the file never keeps the softer backup.
        if (rp?.site) {
          const k = rp.drawnKey();
          if (k && k !== lastSiteScans.current) {
            await tilesSettled();
            rp.exact();
            paint();
            lastSiteScans.current = rp.drawnKey();
          }
        }
        lap('sharp', t0);
        t0 = performance.now();
        // A replay's camera moves on its own (it isn't one of the views gathered beforehand): a frame
        // whose map imagery is still on its way waits for it (15 s at most) and is drawn again, so the
        // file never keeps a frame with a piece of the map missing. Frames already loaded don't wait.
        if (rp && tilesPending() > 0) {
          let late = false;
          await Promise.race([tilesSettled(), new Promise((r) => setTimeout(() => r((late = true)), 15000))]);
          if (perf) {
            perf.tileWaits++;
            if (late) perf.tileTimeouts++;
          }
          rp.exact();
          paint();
        }
        lap('tiles', t0);
        rp?.settle();
        if (perf) perf.last = performance.now();
      };
      // Frame by frame where the browser can encode video itself; otherwise recorded in real time.
      // (A large video needs every view's imagery a level finer: always gathered first.)
      if (scale !== 1 || video.radarLoop || comp?.items.some((it) => it.cam && it.cam.mode !== 'auto')) {
        const off = document.createElement('canvas');
        [off.width, off.height] = [vSize[0] * scale, vSize[1] * scale];
        const cams = collectCams(() => {
          for (let t = 0; t < duration; t += 0.4) (comp || video).draw(off.getContext('2d'), t);
        });
        await preloadBackdrop(backdrop, cams);
        await tilesSettled(); // map imagery, roads and radar drawn for every view the video holds still on
        setStyle(style, fontDef, captions ? capY : null, T.accentSolid);
      }
      const tr = mixTracks();
      const mix = tr.music || tr.voice || tr.clips.length ? await renderMix(tr, duration) : null;
      const { renderMp4, recordAnimation, mp4Support, bitrateFor } = await loadRecorder();
      if (scale !== 1) {
        // The finer map imagery for the first frame, and never a large video with imagery missing.
        await drawFrame(0);
        await Promise.race([tilesSettled(), new Promise((r) => setTimeout(r, 8000))]);
        if (tilesPending() > 0) throw new Error(`Map imagery for the ${largeVideoName()} video is still loading. Try again in a moment, or save the standard size.`);
      }
      let made = await renderMp4(canvas.current, drawFrame, duration, { onProgress: setRecording, audio: mix, bitrate: bitrateFor(cv.width, cv.height) });
      let why = null; // why it isn't an MP4, when it isn't (said with the result: QA ST-119)
      if (!made && scale !== 1) throw new Error(`This browser can't make a ${largeVideoName()} video frame by frame. Save the standard size.`);
      if (!made) {
        why = (await mp4Support(canvas.current.width, canvas.current.height, { audio: mix })).why || null;
        made = await recordAnimation(canvas.current, drawFrame, duration, { onProgress: setRecording, audio: mix });
      }
      const name = scale !== 1 ? fileName(made.ext).replace(/\.(\w+)$/, `-${largeVideoName().toLowerCase()}.$1`) : fileName(made.ext);
      // (An Outbreak Replay's scans drawn with tiles the archive couldn't give: said with the result.)
      const gaps = rp?.exportGaps?.() || null;
      return { blob: made.blob, name, label: `${made.label || made.ext.toUpperCase()}${scale !== 1 ? `, ${cv.width} × ${cv.height}` : ''}`, why: made.ext === 'mp4' ? null : why, gaps: gaps?.scans ? gaps : null };
    } finally {
      closeExportClips();
      if (scale !== 1) {
        setPixelRatio(1);
        cv.width = w0;
        cv.height = h0;
        drawAt(clock.current ?? 0);
      }
    }
  };
  const save = async ({ fixed = null } = {}) => {
    lastSave.current = save;
    stop();
    setMessage(null);
    const busy = loadingProducts();
    if (busy.length) return showError(refuse(`${busy[0]} is still loading on a map. Wait for it, or remove it from the map.`, () => loadingProducts().includes(busy[0])));
    if ((await askAboutRefs()) === 'cancel') return setMessage('Not saved.');
    cancelExport.current = false;
    setRecording(0);
    try {
      await fontsForExport();
      await compMaps.current?.ready();
      // The first frame, and a frame well into each of your scenes (each can have its own required pieces).
      const issues = [];
      for (const at of [0, ...(comp?.items || []).filter((x) => x.type === 'layout').map((x) => x.start + x.len * 0.6)]) {
        drawAt(at, true);
        for (const p of frameIssues(true)) if (!issues.some((q) => q.id === p.id && q.message === p.message)) issues.push(p);
      }
      drawAt(time);
      if (issues.length) throw refuseFor(issues);
      const { blob, name, label: madeAs, why, gaps } = await makeVideo({ scale: videoScaleNow() });
      // The file's type, said every time; and why it isn't an MP4 when it isn't. Radar tiles the
      // archive couldn't give are said too: those parts of the map are blank, never another scan.
      const gapWords = gaps ? ` Radar: ${gaps.scans} ${gaps.scans === 1 ? 'scan was' : 'scans were'} drawn without ${gaps.tiles} map ${gaps.tiles === 1 ? 'tile' : 'tiles'} the radar archive couldn't provide; ${gaps.tiles === 1 ? 'that part is' : 'those parts are'} blank, never filled from another scan. Saving again later may get them.` : '';
      const what = `${fixed?.length ? ` Fixed first: ${fixed.join('; ')}.` : ''} Format: ${madeAs}.${why ? ` Not MP4: ${why}${/AAC/.test(why) ? ' (without the sound it would be MP4)' : ''}.` : ''}${gapWords}`;
      // Phones: a fresh tap opens the share sheet (making the video takes too
      // long for the Save tap to still count), so it waits on "Save to phone".
      if (shareToSave()) {
        setReady({ blob, name, kind: 'Video' });
        setMessage(`Your video is ready. Tap "Save to phone".${what}`);
      } else {
        saveFile(blob, name);
        setMessage(`${savedMessage('Video')}${what}`);
      }
    } catch (err) {
      if (err.message === 'Cancelled.') setMessage('Cancelled. Nothing was saved.');
      else showError(err);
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

  // ---------- Brand kits: picking one applies its look to this piece.
  const applyKit = (k) => {
    setKitId(k ? k.id : null);
    const st = k ? { ...DEFAULT_STYLE, ...k.style } : DEFAULT_STYLE;
    setStyleState(st);
    remember('ws.studio.style', st);
    const d = k?.defaults;
    if (d) {
      if (BACKDROPS[d.backdrop] && !BACKDROPS[d.backdrop].hidden) setBackdrop(d.backdrop);
      setBrief((b) => ({ ...b, headerStyle: d.headerStyle || b.headerStyle }));
      setCaptions(d.captions !== false);
      if (d.captionStyle) setCapStyle({ ...DEFAULT_CAPTION_STYLE, ...d.captionStyle });
    }
  };
  applyKitRef.current = applyKit;
  const saveKit = async (k, apply = true) => {
    try {
      await storeKit(k);
      setKitEditor(null);
      setKitError(null);
      if (apply) applyKit(k);
    } catch (err) {
      setKitError(err.message);
    }
  };
  const removeKit = async (k) => {
    try {
      await dropKit(k.id);
      setKitEditor(null);
      if (kitId === k.id) applyKit(null);
    } catch (err) {
      setKitError(err.message);
    }
  };
  // This piece's text style, map, header and captions saved into the active kit.
  const styleIntoKit = () =>
    kit &&
    saveKit({ ...kit, style: { ...style }, defaults: { backdrop: BACKDROPS[backdrop]?.hidden ? kit.defaults.backdrop : backdrop, headerStyle: brief.headerStyle, captions, captionStyle: capStyle } }, false).then(() =>
      setMessage(`Saved this look to "${kit.kitName}".`)
    );

  // ---------- Projects and undo. The editor as one snapshot: data choices,
  // your wording and design, kept apart. Playback, time and panels aren't in it.
  const snapshot = {
    v: SNAPSHOT_VERSION, // 3: your elements in a composition document
    template,
    thumbMode,
    data: { hazard, kind, year, month, liveKey, outlookDay, reportsBack, histMo, histDy, histKey, postDay, rainLayer, rainZoom, snowKind, tempWhich, tempOffset, alertEvent, alertColors, threatKind, threatDay, threatFill, threatHatch, satRegion, alertsWide, trackDay, trackDays, tracksBusiest, radarSrc, radarKey, radarDate, radarPanes, radarProd, replayDate, replayPreset, replayKept, replayStorm, frameSpec, framePreset, tornadoSlug, tornadoPreset },
    words: {
      hook,
      edits: { key: scriptKey, list: edits, caps: { edits: capEdits, extra: capExtra }, scenes: sceneItems },
      title: brief.title,
      subtitle: brief.subtitle,
      facts: brief.facts || '',
      thumb,
      callouts: video?.callouts ? { base: video.calloutBase, list: video.callouts } : null,
    },
    media: audio,
    view: postView,
    composition: cdoc,
    // A custom forecast: your own geometry, categories, times and settings (never official data).
    forecast: isForecast ? fx.doc : null,
    design: { style, backdrop, headerStyle: brief.headerStyle, captions, captionStyle: capStyle, kitId, format, gFormat, roads },
  };
  // Kept incrementally (undoHistory.js): only what changed is made again, and
  // undo steps share everything that didn't change. snapVer counts changes.
  const snapEntry = encodeSnapshot(snapshot);
  const snapRef = useRef({ entry: null, ver: 0 });
  if (!sameSnapshot(snapEntry, snapRef.current.entry)) snapRef.current = { entry: snapEntry, ver: snapRef.current.ver + 1 };
  const snapNow = snapRef.current.entry;
  const snapVer = snapRef.current.ver;
  // A template's data settings (a project's, or a starting point's): only the ones given change.
  const applyDataSettings = (d) => {
    const setters = { hazard: setHazard, kind: setKind, year: setYear, month: setMonth, liveKey: setLiveKey, outlookDay: setOutlookDay, reportsBack: setReportsBack, histMo: setHistMo, histDy: setHistDy, histKey: setHistKey, postDay: setPostDay, rainLayer: setRainLayer, rainZoom: setRainZoom, snowKind: setSnowKind, tempWhich: setTempWhich, tempOffset: setTempOffset, alertEvent: setAlertEvent, alertColors: setAlertColors, threatKind: setThreatKind, threatDay: setThreatDay, threatFill: setThreatFill, threatHatch: setThreatHatch, satRegion: setSatRegion, alertsWide: setAlertsWide, trackDay: setTrackDay, trackDays: setTrackDays, tracksBusiest: setTracksBusiest, radarSrc: setRadarSrc, radarKey: setRadarKey, radarDate: setRadarDate, radarPanes: setRadarPanes, radarProd: setRadarProd, replayDate: setReplayDate, replayPreset: setReplayPreset, replayKept: setReplayKept, replayStorm: setReplayStorm, tornadoSlug: setTornadoSlug, tornadoPreset: setTornadoPreset, frameSpec: setFrameSpec, framePreset: setFramePreset };
    Object.entries(setters).forEach(([k, set]) => k in d && set(d[k]));
  };
  const applySnapshot = (st, notify = false) => {
    setTemplateState(st.template);
    remember('ws.studio.template', st.template);
    setThumbMode(!!st.thumbMode);
    applyDataSettings(st.data || {});
    const w = st.words || {};
    setHook(w.hook || '');
    setBrief((b) => ({ ...b, title: w.title || '', subtitle: w.subtitle || '', facts: w.facts || '', headerStyle: st.design?.headerStyle || b.headerStyle }));
    setThumb(w.thumb || null);
    // Script edits and callouts belong to the data they were written for:
    // back now if it's the same, or once it has loaded (and only if it matches).
    const e = w.edits || { key: '', list: {} };
    if (e.key && e.key === scriptKey) {
      pending.current.edits = null;
      setEdits(e.list);
      setCaps(e.caps);
      setSceneItems(e.scenes || null);
    } else {
      pending.current.edits = e.key ? { ...e, notify } : null;
      if (!e.key) {
        setCaps(null);
        setSceneItems(null);
      }
    }
    pending.current.fresh = false;
    if (w.callouts && video?.callouts && w.callouts.base === video.calloutBase) {
      pending.current.callouts = null;
      video.callouts.splice(0, video.callouts.length, ...w.callouts.list.map((c) => ({ ...c, box: c.box && { ...c.box } })));
      setCalloutTick((n) => n + 1);
    } else pending.current.callouts = w.callouts ? { ...w.callouts, notify } : null;
    if (st.forecast) fx.load(st.forecast);
    setAudio(st.media || null);
    setPostView(st.view || null);
    // Your elements: older projects' layers become a composition (migrate.js), each shape kept as it was.
    const v3 = toSnapshotV3(st, compEnv());
    testLayers.current = [];
    compEditor.state.sel = [];
    setComp(v3.composition || blankComposition(shapeNow.current));
    const ds = st.design || {};
    if (ds.style) {
      setStyleState({ ...DEFAULT_STYLE, ...ds.style });
      remember('ws.studio.style', { ...DEFAULT_STYLE, ...ds.style });
    }
    if (ds.backdrop && BACKDROPS[ds.backdrop] && !BACKDROPS[ds.backdrop].hidden) setBackdrop(ds.backdrop);
    if (typeof ds.captions === 'boolean') setCaptions(ds.captions);
    if (ds.captionStyle) setCapStyle({ ...DEFAULT_CAPTION_STYLE, ...ds.captionStyle });
    if (FORMATS[ds.format]) setFormat(ds.format);
    if (FORMATS[ds.gFormat]) setGFormat(ds.gFormat);
    if (typeof ds.roads === 'boolean') setRoadsOn(ds.roads);
    if ('kitId' in ds) {
      const found = ds.kitId && kits.some((k) => k.id === ds.kitId);
      setKitId(found ? ds.kitId : null);
      if (ds.kitId && !found && notify) setMessage('The brand kit this project used was deleted, so it shows the Weather Spectrum look.');
    }
    hist.current.lastUserAt = -Infinity; // what follows is the restore, not a new change
  };

  // Undo history: a change made within 1.5 s of a click or key press is
  // yours; changes that follow on their own (data loading) aren't steps.
  // Each click (or drag) is its own step; typing is grouped, one step per pause.
  const [, setHistTick] = useState(0);
  // Changes of yours: how many made, and how many the last save (or open) covers.
  const changes = useRef({ made: 0, saved: 0 });
  const isDirty = () => changes.current.made > changes.current.saved;
  const settled = (upTo = changes.current.made) => (changes.current.saved = Math.max(changes.current.saved, upTo));
  const markUser = (e) => {
    const h = hist.current;
    if (e?.type === 'pointerdown') {
      h.gesture = (h.gesture || 0) + 1;
      h.input = 'pointer';
    } else if (e?.type === 'keydown' && h.input !== 'key') {
      h.gesture = (h.gesture || 0) + 1;
      h.input = 'key';
    }
    h.lastUserAt = performance.now();
  };
  const commit = () => {
    const h = hist.current;
    clearTimeout(h.timer);
    h.timer = 0;
    if (h.base != null && !sameSnapshot(h.base, h.last)) {
      h.past.push(h.base);
      h.future = [];
      trimHistory(h); // at most 100 steps, and a memory limit
      setHistTick((n) => n + 1);
    }
    h.base = null;
  };
  // Yours or not is judged from when this update started: rebuilding a
  // template and drawing the frame can take a while on a slow device.
  const byUser = renderAt - hist.current.lastUserAt < 1500;
  useEffect(() => {
    const h = hist.current;
    if (h.last !== null && !sameSnapshot(snapNow, h.last) && byUser) {
      changes.current.made++;
      if (h.base != null && h.baseGesture !== h.gesture) commit(); // a new click: a new step
      if (h.base == null) {
        h.base = h.last;
        h.baseGesture = h.gesture;
      }
      clearTimeout(h.timer);
      h.timer = setTimeout(commit, 600);
      setHistTick((n) => n + 1);
    }
    h.last = snapNow;
  }, [snapVer]); // eslint-disable-line react-hooks/exhaustive-deps
  histBoundary.current = () => {
    commit();
    hist.current.gesture = (hist.current.gesture || 0) + 1;
  };
  const step = (from, to) => {
    commit();
    const h = hist.current;
    if (!h[from].length) return;
    const st = h[from].pop();
    changes.current.made++; // an undo or redo is a change of yours too
    h[to].push(h.last);
    h.last = st;
    const keep = compEditor.state.sel.slice();
    applySnapshot(decodeSnapshot(st));
    // What you had selected stays selected, if it's still there (QA ST-114).
    const there = new Set((compRef.current?.elements || []).map((e) => e.id));
    compEditor.state.sel = keep.filter((id) => there.has(id));
    setHistTick((n) => n + 1);
  };
  const undo = () => step('past', 'future');
  const redo = () => step('future', 'past');
  if ((import.meta.env.DEV || import.meta.env.VITE_E2E) && typeof window !== 'undefined')
    window.__studio = { ...window.__studio, hist: () => hist.current, undo, redo, setAudio, setThumb, bufs: () => bufs, clipEls: () => clipEls.current, exportEls: () => exportEls.current, thumbUrl: () => thumbUrl, layerImgs: () => layerImgs, setUserLayers, markUser, remixDoc: () => remixShown.current?.doc || null, report: () => compReport.current };
  const canUndo = hist.current.past.length > 0 || hist.current.base != null;
  const canRedo = hist.current.future.length > 0;
  const keys = useRef(null);
  keys.current = { undo, redo };
  useEffect(() => {
    const onKey = (e) => {
      if (e.target?.closest?.('[aria-modal="true"]')) return; // a dialog's own keys (the tour, projects)
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return; // the field's own undo
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) {
        e.preventDefault();
        keys.current.undo();
      } else if ((k === 'z' && e.shiftKey) || k === 'y') {
        e.preventDefault();
        keys.current.redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  // Your elements' keys (nudge, duplicate, group, copy, paste, delete...), unless you're typing in a field.
  useEffect(() => {
    const onKey = (e) => {
      if (e.target?.closest?.('[aria-modal="true"]')) return; // a dialog's own keys (the tour, projects)
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;
      if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z' || e.key === 'y')) return; // undo and redo are Studio's
      if (e.key === 'Escape' && mapModeRef.current) {
        setMapModeState(null);
        requestAnimationFrame(() => redrawNow.current?.());
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      if (!compEditor.state.sel.length && !((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v' && clipboard.current)) return;
      markUser(e);
      if (compEditor.key(e)) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Saved projects (this browser). Untitled work isn't saved; once saved, every change is.
  const [project, setProject] = useState(null); // { id, name, created }
  const projectRef = useRef(null);
  projectRef.current = project;
  const projRev = useRef(null); // the saved revision this tab has (projects.js)
  const [showProjects, setShowProjects] = useState(false);
  // The tour: once for a new visitor (after Studio has drawn), and from "Tour" any time.
  // Not shown on its own any more: the home screen offers the hands-on intro; the tour is in Learn.
  const [showTour, setShowTour] = useState(false);
  const [showLearn, setShowLearn] = useState(false);
  const [learnLesson, setLearnLesson] = useState(null);
  const openLesson = (id) => {
    setLearnLesson(id);
    setShowLearn(true);
  };
  const closeTour = useCallback(() => {
    remember(TOUR_KEY, true);
    setShowTour(false);
  }, []);
  const [saveState, setSaveState] = useState(null); // 'saving' | 'saved' | an error
  const labelNow = thumbMode ? THUMB_ITEM.label : TEMPLATES.find((x) => x.id === template).label;
  // expectRev: the saved revision this tab is editing (projects.js refuses the
  // write if another tab saved in between). Left out for a brand-new project.
  const writeProject = (meta, expectRev) =>
    putProject(
      {
        ...meta,
        updated: Date.now(),
        template,
        label: labelNow,
        state: decodeSnapshot(snapNow),
        preview: projectPreview(),
        // Where a replay's data came from (docs/data-provenance.md), whatever the visible credit
        // says or whether it's shown: kept with the project, outside its state.
        ...(replay?.provenance ? { provenance: replay.provenance() } : {}),
      },
      { expectRev }
    );
  // The project's picture: the thumbnail, the graphic, or a video frame from
  // well into the video (the start is mostly titles and counts at zero).
  const projectPreview = () => {
    if (thumbMode) return previewOf(thumbCanvas.current);
    if (!video?.draw || video.still) return previewOf(canvas.current);
    const c = document.createElement('canvas');
    [c.width, c.height] = vSize;
    setFrame('video');
    setStyle(style, fontDef, null, T.accentSolid);
    drawVideo(c.getContext('2d'), duration * 0.6);
    drawAt(time); // the preview back as it was
    return previewOf(c);
  };
  const saveAsProject = async () => {
    const meta = { id: newProjectId(), name: `${labelNow}, ${new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`, created: Date.now() };
    setSaveState('saving');
    try {
      const upTo = changes.current.made;
      const saved = await writeProject(meta);
      projRev.current = saved.rev;
      settled(upTo);
      setProject(meta);
      setSaveState('saved');
      return true;
    } catch (err) {
      setSaveState(err.message);
      return false;
    }
  };
  // Saves run one after another (each one knows the revision the last one made).
  const saveChain = useRef(Promise.resolve());
  const saveTimer = useRef(0);
  const saveNow = () => {
    clearTimeout(saveTimer.current);
    saveTimer.current = 0;
    const run = saveChain.current.then(async () => {
      const meta = projectRef.current;
      if (!meta) return;
      const upTo = changes.current.made;
      try {
        const saved = await writeProject(meta, projRev.current);
        projRev.current = saved.rev;
        settled(upTo);
        setSaveState('saved');
      } catch (err) {
        if (err?.name === 'ProjectConflict') await onConflict(meta, err.stored);
        else setSaveState(err.message);
      }
    });
    saveChain.current = run.catch(() => {});
    return run;
  };
  // Another tab saved this project after this tab opened it. Changes made here
  // are kept as a copy (the other tab's newer save stays as it is), so neither
  // is lost; with no changes here, this tab shows the newer save.
  const onConflict = async (meta, stored) => {
    if (!isDirty()) {
      await openProject(stored);
      setMessage('This project was changed in another tab, so it now shows that newer version.');
      return;
    }
    const copy = { id: newProjectId(), name: `${meta.name} (changes from this tab)`.slice(0, 80), created: Date.now() };
    const upTo = changes.current.made;
    const saved = await writeProject(copy);
    projRev.current = saved.rev;
    settled(upTo);
    setProject(copy);
    setSaveState('saved');
    setMessage(`This project was also changed in another tab. Its newer version there was kept, and your changes here were saved as "${copy.name}", so nothing is lost.`);
  };
  const restoring = data.status === 'loading' || !!pending.current.edits || !!pending.current.callouts || (video?.draw && !imageryReady);
  useEffect(() => {
    // Only a change of yours is saved: opening a project, or its data loading,
    // writes nothing (a write would also make other tabs' copies out of date).
    if (!project || restoring || !isDirty()) return undefined;
    setSaveState('saving');
    saveTimer.current = setTimeout(saveNow, 1200);
    return () => clearTimeout(saveTimer.current);
  }, [snapVer, project, restoring]); // eslint-disable-line react-hooks/exhaustive-deps
  // A change of yours waiting to be saved goes into storage before another
  // project replaces it; untitled work asks first (Save, Discard, Keep editing).
  const [leaving, setLeaving] = useState(null); // { go, what } while asking
  const beforeReplacing = async (go, what) => {
    if (projectRef.current) {
      if (saveTimer.current || isDirty()) await saveNow();
      return go();
    }
    if (!isDirty()) return go();
    setLeaving({ go, what });
  };
  useEffect(() => {
    const warn = (e) => {
      if (projectRef.current ? !saveTimer.current : !isDirty()) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);
  const resetHistory = () => {
    clearTimeout(hist.current.timer);
    hist.current = freshHistory();
    setHistTick((n) => n + 1);
  };
  // p: the project list's entry (the body loads now) or a whole project.
  const openProject = async (entry) => {
    const p = entry.state ? entry : await getProject(entry.id).catch(() => null);
    if (!p?.state) return setMessage("That project couldn't be opened: it's no longer saved in this browser.");
    stop();
    setShowProjects(false);
    setMessage(null);
    resetHistory();
    clearTimeout(saveTimer.current);
    saveTimer.current = 0;
    applySnapshot(migrateSnapshot(p.state), true);
    projRev.current = p.rev ?? null;
    settled();
    // Saved by an older version: stored again in the current form once it has opened (checked like any save).
    if ((p.state.v || 1) < SNAPSHOT_VERSION) changes.current.made++;
    setProject({ id: p.id, name: p.name, created: p.created });
    setSaveState('saved');
    setTime(0);
  };
  // A copy; a forecast's copy is for a new forecast period, so its times are cleared.
  const duplicateProject = async (entry) => {
    const p = entry.state ? entry : await getProject(entry.id);
    if (!p) throw new Error("That project is no longer saved in this browser.");
    const st = migrateSnapshot(p.state);
    const fc = st.forecast;
    return putProject({ ...p, id: newProjectId(), name: `${p.name} (${fc ? 'next forecast' : 'copy'})`, created: Date.now(), updated: Date.now(), state: fc ? { ...st, forecast: forNewPeriod(fc) } : st });
  };
  // A new edition ("My series", studio/series.js): the same design and words, with the data that
  // followed "now" moved on to now; saved as its own project and opened, saying what moved.
  // A forecast's next edition is its next forecast period.
  const newEdition = async (entry) => {
    const p = entry.state ? entry : await getProject(entry.id).catch(() => null);
    if (!p?.state) return setMessage("That project couldn't be opened: it's no longer saved in this browser.");
    const st = migrateSnapshot(p.state);
    if (st.forecast) return duplicateProject(p).then(openProject);
    const e = nextEdition(st, p.updated || p.created || Date.now(), new Date());
    const rec = await putProject({ ...p, id: newProjectId(), name: e.name(p.name), created: Date.now(), updated: Date.now(), state: e.state });
    await openProject(rec);
    setMessage(`New edition of "${p.name}". ${editionMessage(e)}`);
    return rec;
  };
  const newProject = () => {
    stop();
    setShowProjects(false);
    clearTimeout(saveTimer.current);
    saveTimer.current = 0;
    projRev.current = null;
    settled();
    setProject(null);
    setSaveState(null);
    setMessage(null);
    setHook('');
    setEdits({});
    setCaps(null);
    setSceneItems(null);
    setAudio(null);
    setPostView(null);
    testLayers.current = [];
    compEditor.state.sel = [];
    setComp(uses === 'stats' ? statsDocument(template, statsParams(), gFormat) : blankComposition(shapeNow.current));
    setBrief((b) => ({ ...b, title: '', subtitle: '', facts: '' }));
    if (isForecast) fx.reset();
    setThumb(thumbMode ? { ...THUMB_DEFAULTS, headline: video?.title || '', stat: '', sub: '', edited: false } : null);
    pending.current = { edits: null, callouts: null, fresh: true };
    setRebuild((n) => n + 1);
    resetHistory();
  };

  const chip = (on) => `rounded-md border px-2.5 py-1.5 text-xs font-semibold disabled:cursor-default disabled:opacity-40 ${on ? 'border-sky-400/70 bg-sky-400/15 text-sky-200' : 'border-slate-700/80 text-slate-300 hover:bg-slate-800'}`;
  const label = 'block text-[11px] font-semibold uppercase tracking-wide text-slate-400 mb-1.5';
  const years = [];
  for (let y = now.getFullYear(); y >= FIRST_YEAR; y--) years.push(y);
  const current = script?.find((s) => time >= s.at[0] && time < s.at[1]);
  const saveCaptions = (kind) => {
    const name = fileName(kind);
    saveFile(new Blob([captionFile(cues, kind)], { type: kind === 'vtt' ? 'text/vtt' : 'application/x-subrip' }), name);
    setMessage(`Captions file saved (${name}).`);
  };

  // Where things are in the library.
  const studio = group === 'forecast' ? 'forecast' : group === 'posts' ? 'graphics' : 'video';
  const isVideoTpl = (x) => x.group !== 'posts' && x.group !== 'forecast';
  const activeId = thumbMode ? 'thumb' : template;
  const lastOf = (key, ok, fallback) => {
    const v = remembered(key, null);
    return TEMPLATES.some((x) => x.id === v && ok(x)) ? v : fallback;
  };
  const switchStudio = (s) => {
    if (s === studio) return;
    if (s === 'video') {
      setThumbMode(false);
      if (!isVideoTpl({ group: tplGroup })) setTemplate(lastOf('ws.studio.last.video', isVideoTpl, 'top3'));
    } else if (s === 'forecast') {
      setThumbMode(false);
      setTemplate(lastOf('ws.studio.last.forecast', (x) => x.group === 'forecast', 'fBlank'));
    } else {
      setThumbMode(false);
      setTemplate(lastOf('ws.studio.last.posts', (x) => x.group === 'posts', 'bAlerts'));
    }
  };
  const pick = (id) => {
    setLibOpen(false);
    if (id === 'thumb') {
      setThumbMode(true);
      if (!isVideoTpl({ group: tplGroup })) setTemplate(lastOf('ws.studio.last.video', isVideoTpl, 'top3'));
      return;
    }
    setThumbMode(false);
    setTemplate(id);
  };
  // A starting point (the home screen, the gallery, the intro): a new piece from a template,
  // a design style, a shape or a warning, or a saved project. Work that isn't saved is asked
  // about first, and an open project is saved and left as it is (never turned into the new piece).
  const [showHome, setShowHome] = useState(false);
  const [quick, setQuick] = useState(() => initial?.from === 'radar'); // the quick bar for a warning from the radar
  // A finished gallery design (galleryPiece.js): read from the site, opened as a new untitled piece.
  // Only the last example asked for opens (two quick clicks never open the older one last).
  const pieceAsked = useRef(0);
  const openGalleryPiece = async (url) => {
    const mine = ++pieceAsked.current;
    setMessage('Opening the example…');
    let text;
    try {
      const res = await fetchBuffered(url, { timeout: 20000 });
      if (!res.ok) throw new Error(String(res.status));
      text = await res.text();
    } catch {
      if (mine === pieceAsked.current) setMessage("This example couldn't be loaded. Check the connection and try again.");
      return undefined;
    }
    if (mine !== pieceAsked.current) return undefined;
    const { readGalleryPiece } = await import('../studio/galleryPiece'); // (only when an example opens)
    if (mine !== pieceAsked.current) return undefined;
    const got = readGalleryPiece(text, SNAPSHOT_VERSION);
    if (got.error) return setMessage(got.error);
    return beforeReplacing(() => {
      newProject();
      resetHistory();
      applySnapshot(migrateSnapshot(got.state), true);
      settled();
      setTime(0);
      setMessage(`An example, opened as a new untitled piece. ${got.data} Every part is yours to edit; the example itself is never changed.`);
    }, 'new');
  };
  const applyRecipe = (r) => {
    setShowHome(false);
    if (r.piece) return openGalleryPiece(r.piece);
    if (r.project) return beforeReplacing(() => (r.edition ? newEdition(r.project) : openProject(r.project)), 'open');
    if (!r.template && !r.studio && !r.thumb) return undefined;
    const go = () => {
      if (projectRef.current) newProject();
      if (r.warning) {
        setRadarSrc('live');
        setRadarKey(r.warning);
      }
      if (r.format && FORMATS[r.format]) (isStillTemplate(r.template) ? setGFormat : setFormat)(r.format);
      if (r.data) applyDataSettings(r.data); // (a gallery video: its storm day, year or date)
      if (r.thumb) return pick('thumb');
      if (!r.template) return switchStudio(r.studio);
      if (isStatTemplate(r.template)) {
        if (r.template === template && !thumbMode) startStatsTemplate(r.template, statsOver(r), { fresh: true });
        else pendingStats.current = statsOver(r);
      }
      pick(r.template);
      return undefined;
    };
    const then = () => {
      go();
      recipeExtras(r);
    };
    if (r.open && !r.template && !r.thumb) return recipeExtras(r); // (a panel to open: nothing replaced)
    return projectRef.current || isDirty() ? beforeReplacing(then, 'new') : then();
  };
  if ((import.meta.env.DEV || import.meta.env.VITE_E2E) && typeof window !== 'undefined') window.__studio = { ...window.__studio, recipe: (r) => applyRecipe(r) }; // (scripts/e2e/make-gallery-video.mjs)
  // What a starting point opens once it's there: the intro, the brand kits, your designs, the projects.
  const recipeExtras = (r) => {
    if (r.intro) {
      introStyle.current = remembered('ws.studio.style', null);
      setIntro(true);
    }
    if (r.open === 'projects') setShowProjects(true);
    if (r.open === 'designs') {
      setLibTab('elements');
      setPanels({ leftOpen: true });
      if (isPhone()) setSheet('library');
    }
    if (r.open === 'brand') {
      if (!kits.length) setKitEditor({ kit: newKit({ kitName: 'My brand', style: { ...style } }), isNew: true });
      else requestAnimationFrame(() => document.querySelector('[data-section="brand"]')?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
    }
  };
  // The hands-on intro (home/StudioIntro.jsx): a real sample, untitled (never saved unless you save it).
  const [intro, setIntro] = useState(false);
  const introStyle = useRef(null); // your remembered text style, put back when the intro ends
  const INTRO_RECIPE = { template: 'sMonths', theme: 'broadcast', format: '4x5', year: 2024, intro: true };
  const startIntro = () => applyRecipe(INTRO_RECIPE);
  const endIntro = (how) => {
    setIntro(false);
    remember(INTRO_KEY, how);
    // The example identities change the piece, not your defaults for next time.
    if (introStyle.current) remember('ws.studio.style', introStyle.current);
    else {
      try {
        localStorage.removeItem('ws.studio.style');
      } catch {
        // nothing to put back
      }
    }
  };
  const introApi = intro
    ? {
        doc: cdoc,
        view: () => compEditor.view(),
        theme: pieceTheme(cdoc),
        themes: THEME_IDS.map((id) => [id, THEMES[id].label]),
        setTheme: (id) => statsApi.theme(id, true),
        select: (id) => {
          compEditor.actions.select([id]);
          canvas.current?.focus?.();
        },
        moveBy: (id, dx, dy) => {
          const el = compEditor.view().find((e) => e.id === id);
          if (!el) return;
          markUser();
          compEditor.actions.select([id]);
          compEditor.actions.setBox(id, { ...el.box, x: el.box.x + dx, y: el.box.y + dy });
        },
        scaleBy: (id, k) => {
          const el = compEditor.view().find((e) => e.id === id);
          if (!el) return;
          markUser();
          compEditor.actions.select([id]);
          compEditor.actions.setBox(id, { ...el.box, w: el.box.w * k, h: el.box.h * k });
        },
        openElements: () => {
          setLibTab('elements');
          setPanels({ leftOpen: true });
          if (isPhone()) setSheet('library');
        },
        add: (id) => {
          markUser();
          addPreset(id);
        },
        brand: (st) => setTextStyle(st),
        saveDesign: () => saveDesign('layout'),
        home: () => setShowHome(true),
        sampleNote: "This sample uses real records: 2024's tornadoes by month (NOAA/NWS Storm Prediction Center, final). It isn't saved unless you save it.",
      }
    : null;
  // The starting point Studio opened with (the home screen or a link): the rest of it, once.
  const initialDone = useRef(false);
  useEffect(() => {
    if (initialDone.current || !initial) return;
    initialDone.current = true;
    if (initial.piece) return void openGalleryPiece(initial.piece); // a finished gallery design: the whole piece
    if (initial.data && !initial.project) applyDataSettings(initial.data); // (a gallery video: its storm day, year or date)
    if (initial.project) (initial.edition ? newEdition : openProject)(initial.project);
    else if (initial.thumb) pick('thumb');
    else if (initial.studio && !initial.template) switchStudio(initial.studio);
    recipeExtras(initial);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const activeInfo = thumbMode ? THUMB_ITEM : TEMPLATES.find((x) => x.id === template);
  const formatText = thumbMode ? 'YouTube thumbnail, 1280 x 720' : isPost ? `${FORMATS[gFormat].label} graphic, ${gSize[0]} x ${gSize[1]}` : `${FORMATS[format].label} video, ${vSize[0]} x ${vSize[1]}`;
  const aspect = thumbMode ? 16 / 9 : isPost ? gSize[0] / gSize[1] : vSize[0] / vSize[1];
  const isVideo = !!(video?.draw && !video.still);
  const hasSound = !!(audio?.music || audio?.voice || (comp?.items || []).some((it) => it.type === 'clip' && it.sound > 0));
  useEffect(() => {
    if (!isVideo || thumbMode) return undefined;
    let alive = true;
    const sound = hasSound ? { sampleRate: 48000, numberOfChannels: 2 } : null; // (the mix: renderMix)
    loadRecorder()
      .then(async ({ mp4Support, recordedType }) => {
        const sup = await mp4Support(vSize[0], vSize[1], { audio: sound });
        // A large (4K) video is made frame by frame only: can this browser encode that size?
        const large = sup.ok && canLargeVideo() ? await mp4Support(vSize[0] * 2, vSize[1] * 2, { audio: sound }) : { ok: false, why: sup.ok ? 'too big for this shape' : sup.why };
        if (!alive) return;
        if (sup.ok) setVideoOut({ label: sound ? 'MP4 (H.264 video, AAC audio)' : 'MP4 (H.264 video)', why: null, large });
        else {
          const rt = recordedType(sound);
          setVideoOut(rt ? { label: rt.label, why: rt.ext === 'mp4' ? null : sup.why, large } : { label: "nothing: this browser can't record video", why: null, large });
        }
      })
      .catch(() => alive && setVideoOut(null));
    return () => {
      alive = false;
    };
  }, [isVideo, thumbMode, hasSound, vSize[0], vSize[1]]); // eslint-disable-line react-hooks/exhaustive-deps

  // Date, days and area for the tornado tracks post and Reel.
  // A statistics template's settings: its look, and what it's about (a year, a state, an event's dates).
  const statsNeeds = STAT_TEMPLATES.find((x) => x.id === template)?.needs || [];
  const statsP = cdoc.statsTemplate || {};
  // The first year the template's records cover (hail and wind reports start in 1955): never offer earlier ones (QA ST-010).
  const statsFirstYear = Math.max(1950, ...cdoc.elements.flatMap((e) => [e.data?.q?.hazard, e.data?.qy?.hazard]).filter((h) => STAT_HAZARDS[h]).map((h) => STAT_HAZARDS[h].first));
  const finalYear = statsApi.finalYear();
  const statsControls = (
    <div className="space-y-2">
      <div>
        <span className={label}>Design style</span>
        {/* The styles, visible at once (swatches of each style's background and accent); the list below says what each is for. */}
        <div className="mb-1.5 grid grid-cols-3 gap-1" role="radiogroup" aria-label="Design style">
          {THEME_IDS.map((id) => {
            const t = THEMES[id];
            const bg = t.bg.type === 'solid' ? t.bg.color : `linear-gradient(135deg, ${t.bg.stops.map(([p, c]) => `${c} ${p * 100}%`).join(', ')})`;
            const on = (pieceTheme(cdoc) || 'broadcast') === id;
            return (
              <button key={id} type="button" role="radio" aria-checked={on} onClick={() => statsApi.theme(id, true)} title={`${t.label}: ${t.note}`} className={`overflow-hidden rounded-md border text-left ${on ? 'border-sky-400 ring-1 ring-sky-400' : 'border-slate-700 hover:border-slate-500'}`}>
                <span className="block h-6" style={{ background: bg }} aria-hidden="true" />
                <span className="block truncate px-1.5 py-0.5 text-[10px] font-semibold text-slate-200">{t.label}</span>
              </button>
            );
          })}
        </div>
        <select value={pieceTheme(cdoc) || 'broadcast'} onChange={(e) => statsApi.theme(e.target.value, true)} className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-sm text-slate-100" aria-label="Design preset for the piece">
          {THEME_IDS.map((id) => (
            <option key={id} value={id}>
              {THEMES[id].label}: {THEMES[id].note.toLowerCase()}
            </option>
          ))}
        </select>
      </div>
      {/* A whole layout of yours is applied here: its charts, maps and cards each say what they show, so the
          template's settings (which would lay the template's own layout out again) aren't offered. */}
      {cdoc.layoutOn === template && (
        <p className="rounded-md bg-sky-400/10 px-2 py-1.5 text-[11px] leading-snug text-sky-200">
          Your applied layout is showing. Select any chart, map or card in it to change its year or what it shows. "Start this template over" brings the template's own layout back (Undo returns yours).
        </p>
      )}
      {cdoc.layoutOn !== template && statsNeeds.includes('year') && (
        <div>
          <span className={label}>Year</span>
          <select value={statsP.year || finalYear} onChange={(e) => startStatsTemplate(template, { year: Number(e.target.value) })} className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-sm text-slate-100" aria-label="Year">
            {/* Years after the final records (tornado templates): preliminary, from the NWS damage surveys so far. */}
            {(PRELIM_TEMPLATES.includes(template) ? Array.from({ length: Math.max(0, new Date().getUTCFullYear() - finalYear) }, (_, i) => new Date().getUTCFullYear() - i) : []).map((y) => (
              <option key={y} value={y}>
                {y} so far (preliminary)
              </option>
            ))}
            {Array.from({ length: finalYear - statsFirstYear + 1 }, (_, i) => finalYear - i).map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
            {/* A project saved on a year before the records start: shown as what it is. */}
            {statsP.year && statsP.year < statsFirstYear && (
              <option value={statsP.year} disabled>
                {statsP.year} (no records before {statsFirstYear})
              </option>
            )}
          </select>
        </div>
      )}
      {cdoc.layoutOn !== template && statsNeeds.includes('state') && (
        <div>
          <span className={label}>State</span>
          <select value={statsP.state || DEFAULT_STATE} onChange={(e) => startStatsTemplate(template, { state: e.target.value })} className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-sm text-slate-100" aria-label="State">
            {Object.entries(STATE_NAMES)
              .filter(([st]) => st !== 'VI')
              .map(([st, n]) => (
                <option key={st} value={st}>
                  {n}
                </option>
              ))}
          </select>
        </div>
      )}
      {cdoc.layoutOn !== template && statsNeeds.includes('dates') && (
        <div>
          <span className={label}>Event dates</span>
          <div className="flex items-center gap-1.5">
            <input type="date" value={statsP.from || DEFAULT_EVENT.from} min="1950-01-01" max={`${finalYear}-12-31`} onChange={(e) => e.target.value && startStatsTemplate(template, { from: e.target.value, to: e.target.value > (statsP.to || DEFAULT_EVENT.to) ? e.target.value : statsP.to || DEFAULT_EVENT.to })} className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-sm text-slate-100" aria-label="Event from" />
            <span className="text-xs text-slate-400">to</span>
            <input type="date" value={statsP.to || DEFAULT_EVENT.to} min={statsP.from || DEFAULT_EVENT.from} max={`${finalYear}-12-31`} onChange={(e) => e.target.value && startStatsTemplate(template, { to: e.target.value })} className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-sm text-slate-100" aria-label="Event to" />
          </div>
        </div>
      )}
      <p className="text-[11px] leading-snug text-slate-500">
        From the Storm Prediction Center's records (final through {finalYear}){PRELIM_TEMPLATES.includes(template) ? `; ${finalYear + 1} on is preliminary, from the NWS damage surveys entered so far` : ''}. {statsNeeds.length && cdoc.layoutOn !== template ? `Changing the ${statsNeeds.join(' or ')} lays the template out again for the new data; the elements you added and the changes you made stay. ` : ''}Select any chart, map or card to change what it shows.
      </p>
      <button type="button" className={chip(false)} onClick={() => startStatsTemplate(template, {}, { fresh: true })}>
        Start this template over
      </button>
    </div>
  );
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
  // Outbreak Replay's settings (kept in the composition: undo, projects and every shape share them).
  const setReplaySettings = (patch) => {
    const cur = compRef.current;
    if (!cur.replay) return;
    markUser();
    const next = { ...cur.replay, ...patch, playback: { ...cur.replay.playback, ...(patch.playback || {}) } };
    let doc = { ...cur, replay: next };
    if (patch.playback) {
      const ps = retime(cur.elements, cur.replay.playback, next.playback);
      if (Object.keys(ps).length) doc = applyCommand(doc, { type: 'updateMany', patches: ps });
    }
    setComp(doc);
  };
  const rpS = cdoc.replay || null;
  // A fresh load of the day from the archive (the kept event is let go; the new one is kept).
  const reloadReplay = () => {
    const cur = compRef.current;
    if (cur.replay) {
      markUser();
      const { kept, keptAt, ...rest } = cur.replay; // eslint-disable-line no-unused-vars
      setComp({ ...cur, replay: rest });
    }
    lastReplayData.current = null;
    setReplayKept(null);
  };
  // The replay maps' camera (every replay map in the piece), one undo step.
  const setReplayCamera = (mode) => {
    const cur = compRef.current;
    const patches = {};
    for (const e of cur.elements) if (e.type === 'map' && e.map.replay) patches[e.id] = { map: { ...e.map, replay: { ...e.map.replay, camera: { ...(e.map.replay.camera || {}), mode } } } };
    if (!Object.keys(patches).length) return;
    markUser();
    setComp(applyCommand(cur, { type: 'updateMany', patches }));
  };
  // Key moments: the significant warnings (as the tour camera visits them); the busiest hour.
  const keyMoments = () => (replay ? highlights(replay.tornado).map((h) => h.at) : []);
  const busiestSlow = () => {
    const p = replay?.stats(1e9)?.peakAt;
    return p ? [{ from: p - 45 * 60e3, to: p + 45 * 60e3, rate: 0.5 }] : [];
  };
  const rpZone = replay?.zone;
  const rpWhen = (ms) => (rpZone ? new Date(ms).toLocaleString('en-US', { timeZone: rpZone, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }) : '');
  const replayControls = (
    <div className="space-y-2">
      {isTornado ? (
        <>
          <label className="flex flex-wrap items-center gap-1.5 text-xs text-slate-300">
            Event
            <select
              value={tornadoSlug}
              onChange={(e) => {
                keepLayout.current = !!compRef.current.replayTemplate?.made;
                setTornadoSlug(e.target.value);
              }}
              className="max-w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-sm text-slate-100"
              aria-label="Tornado event"
            >
              {TORNADO_EVENTS.map((ev) => (
                <option key={ev.slug} value={ev.slug}>
                  {ev.short} · {ev.dateText}
                </option>
              ))}
            </select>
          </label>
          <span className="text-xs text-slate-400">{data.status === 'loading' ? (replayLoad?.total > 1 ? `Reading ${replayLoad.what}: ${replayLoad.done} of ${replayLoad.total}` : 'Loading the archive...') : ''}</span>
          {replay?.site && (
            <p className="text-[11px] leading-snug text-slate-400" data-replay-found>
              From the archive: {replay.tornado.length} tornado warning{replay.tornado.length === 1 ? '' : 's'} over the path
              {replay.reports.length ? `, ${replay.reports.length} preliminary tornado report${replay.reports.length === 1 ? '' : 's'}` : ''}, and the {replay.site.site.icao} radar ({replay.site.level3 ? 'Level III, every low-level scan' : 'Level II, one scan per volume'}), {rpWhen(replay.event.start)} to {rpWhen(replay.event.end)}.{' '}
              {['ref', 'vel', 'cc']
                .filter((p) => replay.site.status(p) !== 'idle')
                .map((p) => `${PRODUCT_WORDS[p]}: ${replay.site.status(p) === 'ok' ? `${replay.site.scans(p).length} scans` : replay.site.status(p) === 'error' ? replay.site.error(p)?.message || 'not available' : 'loading...'}`)
                .join(' · ')}
            </p>
          )}
          {replay?.site && (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Tornado preset">
              {tornadoPresetsFor({ dualPol: replay.tornadoEvent.dualPol, switchAt: replay.firstObserved() }).map((p) => (
                <button key={p.id} type="button" title={p.blurb} className={chip(tornadoPreset === p.id)} onClick={() => (tornadoPreset === p.id ? startReplay(p.id) : setTornadoPreset(p.id))}>
                  {p.label}
                </button>
              ))}
            </div>
          )}
          {replay?.site && (
            <p className="text-[11px] leading-snug text-slate-500">
              The facts are the event page&apos;s (<a className="underline" href={`/events/${tornadoSlug}`} target="_blank" rel="noreferrer">its sources</a>), written in as text you can edit. The radar is the event&apos;s own: each frame one scan, at its own time.
            </p>
          )}
        </>
      ) : (
        <>
        <div className="flex flex-wrap items-center gap-1.5">
          <input
            type="date"
            value={replayDate}
            min="2008-01-01"
            max={new Date().toISOString().slice(0, 10)}
            onChange={(e) => {
              if (!e.target.value) return;
              keepLayout.current = !!compRef.current.replayTemplate?.made;
              setReplayKept(null);
              setReplayStorm('');
              setReplayDate(e.target.value);
            }}
            className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-sm text-slate-100"
            aria-label="Event date"
          />
          <span className="text-xs text-slate-400">{data.status === 'loading' ? (replayLoad?.total > 1 ? `Reading ${replayLoad.what}: ${replayLoad.done} of ${replayLoad.total}` : 'Loading the archive...') : ''}</span>
        </div>
        {replay && (
          <p className="text-[11px] leading-snug text-slate-400" data-replay-found>
            Found from the archive: {replay.tornado.length} tornado warning{replay.tornado.length === 1 ? '' : 's'}, {rpWhen(replay.event.start)} to {rpWhen(replay.event.end)}, in {replay.region(8)}.
            {!replay.storm && (data.replayEvent?.event?.left || []).length > 0 && ` Left out as separate storms: ${data.replayEvent.event.left.map((g) => `${g.count} warning${g.count === 1 ? '' : 's'} from ${g.offices.join(', ')} (${rpWhen(g.start)})`).join('; ')}.`}
            {data.replayEvent?.ongoing && ' This day is recent: the archive may still be filling in.'}
          </p>
        )}
        {replay && !replay.still && (
          <label className="flex flex-wrap items-center gap-1.5 text-xs text-slate-300">
            Storm
            <select
              value={replay.storm?.key || ''}
              onChange={(e) => {
                keepLayout.current = !!compRef.current.replayTemplate?.made;
                setReplayStorm(e.target.value);
              }}
              className="max-w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100"
              aria-label="Storm"
            >
              <option value="">The whole event</option>
              {data.replayEvent.lives
                .filter((l) => l.phen === 'TO')
                .sort((a, b) => a.issued - b.issued)
                .map((l) => {
                  const tag = l.steps.some((s) => s.damage === 'CATASTROPHIC') ? ' · tornado emergency' : l.steps.some((s) => s.damage === 'CONSIDERABLE') ? ' · PDS' : l.steps.some((s) => s.tornado === 'OBSERVED') ? ' · tornado observed' : '';
                  const place = l.steps[0]?.place || l.place;
                  return (
                    <option key={l.key} value={l.key}>
                      {rpWhen(l.issued)} · {l.office.replace(/^K/, '')} #{l.etn}{place ? ` · ${place}` : ''}{tag}
                    </option>
                  );
                })}
            </select>
          </label>
        )}
        {replay?.storm && (
          <p className="text-[11px] leading-snug text-slate-400" data-replay-storm>
            This storm: {replay.tornado.length === 1 ? 'its tornado warning' : `${replay.tornado.length} tornado warnings, each issued while the one before was in effect and over part of its area`}, {replay.tornado.map((l) => `${l.office.replace(/^K/, '')} #${l.etn}`).join(', ')}. The replay starts 20 minutes before the first. Other warnings nearby are drawn, not counted.
          </p>
        )}
        {replay && data.replayEvent?.keptId && (
          <p className="text-[11px] leading-snug text-slate-400" data-replay-kept>
            Kept with this piece as loaded {rpWhen(data.replayEvent.loaded)}, so it reopens exactly like this.{' '}
            <button type="button" className="text-slate-200 underline" onClick={reloadReplay}>
              Load the archive again
            </button>
          </p>
        )}
        {uses === 'replay' && data.status === 'error' && replayKept && (
          <button type="button" className={chip(false)} onClick={reloadReplay}>
            Load the archive again
          </button>
        )}
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Replay preset">
          {REPLAY_PRESETS.filter((p) => !p.local || import.meta.env.DEV).map((p) => (
            <button key={p.id} type="button" title={p.blurb} className={chip(replayPreset === p.id)} onClick={() => (replayPreset === p.id ? startReplay(p.id) : setReplayPreset(p.id))}>
              {p.label.replace(/ (Outbreak|Weather|Radar|Storm|Social Media) /, ' ').replace(' Replay', '')}
            </button>
          ))}
        </div>
        </>
      )}
      {rpS?.playback && !rpS.frame && (
        <>
          <label className="flex items-center gap-2 text-xs text-slate-300">
            Replay length
            <input type="range" min={10} max={120} step={1} value={rpS.playback.replay} onChange={(e) => setReplaySettings({ playback: { replay: Number(e.target.value) } })} aria-label="Replay length (seconds)" />
            <span className="tabular-nums">{rpS.playback.replay} s{replay ? `, ${Math.round(((replay.playback.end - replay.playback.start) / 60e3 / Math.max(1, rpS.playback.replay)) * 10) / 10} minutes a second` : ''}</span>
          </label>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className={chip(rpS.playback.open > 0)} onClick={() => setReplaySettings({ playback: { open: rpS.playback.open > 0 ? 0 : 3 } })}>Opening</button>
            <button type="button" className={chip(rpS.playback.close > 0)} onClick={() => setReplaySettings({ playback: { close: rpS.playback.close > 0 ? 0 : 6 } })}>Closing</button>
            {['radar', 'warnings', 'reports'].map((k) => (
              <button key={k} type="button" className={chip(rpS.layers?.[k] !== false)} onClick={() => setReplaySettings({ layers: { ...rpS.layers, [k]: rpS.layers?.[k] === false } })}>
                {k === 'radar' ? 'Radar' : k === 'warnings' ? 'Warnings' : 'Reports'}
              </button>
            ))}
            <button type="button" className={chip(!!rpS.look?.warnings?.footprint)} onClick={() => setReplaySettings({ look: { ...rpS.look, warnings: { ...(rpS.look?.warnings || {}), footprint: !rpS.look?.warnings?.footprint } } })}>
              Footprint all along
            </button>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-300">
            Camera
            <select value={cdoc.elements.find((e) => e.type === 'map' && e.map.replay)?.map.replay.camera?.mode || 'fixed'} onChange={(e) => setReplayCamera(e.target.value)} className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100" aria-label="Camera">
              {REPLAY_CAMERAS.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" title="Holds the clock for a moment at each PDS or emergency warning (or the first ones with a tornado observed)" className={chip(!!rpS.playback.keyHolds)} onClick={() => setReplaySettings({ playback: { keyHolds: !rpS.playback.keyHolds, holds: !rpS.playback.keyHolds ? keyMoments().map((at) => ({ at, len: 1.5 })) : (rpS.playback.holds || []).filter((h) => h.mine) } })}>
              Pause at key moments
            </button>
            <button type="button" hidden={isTornado} title="Half speed for 45 minutes either side of the most warnings in effect at once" className={chip((rpS.playback.slow || []).length > 0)} onClick={() => setReplaySettings({ playback: { slow: (rpS.playback.slow || []).length ? [] : busiestSlow() } })}>
              Slow the busiest hour
            </button>
            <button type="button" className={chip(false)} disabled={!replay} onClick={() => setReplaySettings({ playback: { holds: [...(rpS.playback.holds || []), { at: replay.moment(clock.current ?? 0).t, len: 2, mine: true }] } })}>
              Hold here
            </button>
          </div>
          {(rpS.playback.holds || []).some((h) => h.mine) && (
            <ul className="space-y-1 text-[11px] text-slate-400" aria-label="Your holds">
              {rpS.playback.holds.map((h, i) =>
                h.mine ? (
                  <li key={i} className="flex items-center gap-2">
                    Holds 2 s at {rpWhen(h.at)}
                    <button type="button" className="text-slate-300 underline" onClick={() => setReplaySettings({ playback: { holds: rpS.playback.holds.filter((_, j) => j !== i) } })}>
                      Remove
                    </button>
                  </li>
                ) : null
              )}
            </ul>
          )}
          <label className="flex items-center gap-2 text-xs text-slate-300">
            New warnings
            <select value={rpS.look?.warnings?.pulse || 'ring'} onChange={(e) => setReplaySettings({ look: { ...rpS.look, warnings: { ...(rpS.look?.warnings || {}), pulse: e.target.value } } })} className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100" aria-label="New warnings">
              <option value="ring">Ring</option>
              <option value="glow">Glow</option>
              <option value="flash">Flash</option>
              <option value="none">No mark</option>
            </select>
          </label>
        </>
      )}
      <p className="text-[11px] leading-snug text-slate-500" hidden={isTornado}>
        Radar is the national NEXRAD reflectivity composite, one real scan every 5 minutes. Warnings are the NWS&apos;s own polygons at their issued times, updated by each statement: areas warned, never tornado paths. Storm reports are preliminary.
      </p>
      {(data.replayEvent?.missing || []).length > 0 && (
        <p className="rounded-md bg-amber-400/10 px-2 py-1 text-[11px] leading-snug text-amber-200">
          Missing from the archive: {data.replayEvent.missing.filter((m) => m.what === 'radar scan').length} radar scan(s){data.replayEvent.missing.some((m) => m.what === 'statements') ? `; statements for ${data.replayEvent.missing.filter((m) => m.what === 'statements').length} warning(s) (shown from their issuance)` : ''}{data.replayEvent.missing.some((m) => m.what === 'reports') ? '; storm reports' : ''}{data.replayEvent.missing.some((m) => m.what === 'warnings') ? '; the warnings of a day the event may run into (it may have run longer than shown)' : ''}. The credit says so too.
        </p>
      )}
    </div>
  );
  // Tornado warnings in a time frame: the frame, its zone and state, the preset and the colors.
  const changeFrame = (patch) => {
    keepLayout.current = !!compRef.current.replayTemplate?.made;
    setReplayKept(null);
    setFrameSpec((f) => ({ ...f, ...patch }));
  };
  const frameErr = frameSpec.mode === 'range' ? frameRange(frameSpec, frameSpec.zone === 'auto' ? 'America/Chicago' : frameSpec.zone).error : null;
  const inputCls = 'rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-sm text-slate-100';
  const frameControls = (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Time frame kind">
        <button type="button" className={chip(frameSpec.mode !== 'range')} onClick={() => frameSpec.mode === 'range' && changeFrame({ mode: 'day' })}>One day</button>
        <button type="button" className={chip(frameSpec.mode === 'range')} onClick={() => frameSpec.mode !== 'range' && changeFrame({ mode: 'range', zone: frameSpec.zone === 'auto' ? 'America/Chicago' : frameSpec.zone })}>Time frame</button>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {frameSpec.mode === 'range' ? (
          <>
            <input type="datetime-local" value={frameSpec.from} min="2008-01-01T00:00" onChange={(e) => e.target.value && changeFrame({ from: e.target.value })} className={inputCls} aria-label="Start" />
            <span className="text-xs text-slate-400">to</span>
            <input type="datetime-local" value={frameSpec.to} min="2008-01-01T00:00" onChange={(e) => e.target.value && changeFrame({ to: e.target.value })} className={inputCls} aria-label="End" />
          </>
        ) : (
          <input type="date" value={frameSpec.day} min="2008-01-01" max={new Date().toISOString().slice(0, 10)} onChange={(e) => e.target.value && changeFrame({ day: e.target.value })} className={inputCls} aria-label="Day" />
        )}
        <select value={frameSpec.zone} onChange={(e) => changeFrame({ zone: e.target.value })} className={inputCls} aria-label="Time zone">
          {FRAME_ZONES.filter(([z]) => z !== 'auto' || frameSpec.mode !== 'range').map(([z, l]) => (
            <option key={z} value={z}>
              {z === 'auto' ? 'Time zone: where most warnings were' : `${l} time`}
            </option>
          ))}
        </select>
        <select value={frameSpec.state} onChange={(e) => changeFrame({ state: e.target.value })} className={inputCls} aria-label="State">
          <option value="">All states</option>
          {Object.entries(STATES).sort((a, b) => a[1].localeCompare(b[1])).map(([k, n]) => (
            <option key={k} value={k}>
              {n}
            </option>
          ))}
        </select>
      </div>
      {frameErr && <p className="rounded-md bg-amber-400/10 px-2 py-1 text-[11px] leading-snug text-amber-200">{frameErr}</p>}
      <span className="text-xs text-slate-400">{data.status === 'loading' ? (replayLoad?.total > 1 ? `Reading ${replayLoad.what}: ${replayLoad.done} of ${replayLoad.total}` : 'Loading the archive...') : ''}</span>
      {replay?.still && (
        <p className="text-[11px] leading-snug text-slate-400" data-replay-found>
          Found in the archive: {replay.tornado.length} tornado warning{replay.tornado.length === 1 ? '' : 's'} issued from {rpWhen(replay.frame.start)} to {rpWhen(replay.frame.end)}{replay.tornado.length ? `, in ${replay.region(8)}` : ''}.
          {data.replayEvent?.ongoing && ' This time frame is recent: the archive may still be filling in.'}
        </p>
      )}
      {replay?.still && data.replayEvent?.keptId && (
        <p className="text-[11px] leading-snug text-slate-400" data-replay-kept>
          Kept with this piece as loaded {rpWhen(data.replayEvent.loaded)}, so it reopens exactly like this.{' '}
          <button type="button" className="text-slate-200 underline" onClick={reloadReplay}>
            Load the archive again
          </button>
        </p>
      )}
      {data.status === 'error' && replayKept && (
        <button type="button" className={chip(false)} onClick={reloadReplay}>
          Load the archive again
        </button>
      )}
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Graphic preset">
        {FRAME_PRESETS.map((p) => (
          <button key={p.id} type="button" title={p.blurb} className={chip(framePreset === p.id)} onClick={() => (framePreset === p.id ? startReplay(p.id) : setFramePreset(p.id))}>
            {p.label}
          </button>
        ))}
      </div>
      {rpS?.frame && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Color the warned areas">
          {[['kind', 'Color by type'], ['time', 'Color by time issued']].map(([k, l]) => (
            <button key={k} type="button" className={chip((rpS.look?.warnings?.colorBy || 'kind') === k)} onClick={() => setReplaySettings({ look: { ...rpS.look, warnings: { ...(rpS.look?.warnings || {}), colorBy: k } } })}>
              {l}
            </button>
          ))}
        </div>
      )}
      <p className="text-[11px] leading-snug text-slate-500">
        Every NWS tornado warning issued in the {frameSpec.mode === 'range' ? 'time frame' : 'day (local midnight to midnight)'}, each counted once, with every statement read: upgrades to PDS or emergency, tornadoes observed, cancellations. Areas as issued, not tornado paths. A time frame can be up to {FRAME_MAX_DAYS} days.
      </p>
      {(data.replayEvent?.missing || []).some((m) => m.what === 'statements') && (
        <p className="rounded-md bg-amber-400/10 px-2 py-1 text-[11px] leading-snug text-amber-200">
          {data.replayEvent.missing.filter((m) => m.what === 'statements').length} warning(s) could only be read from the issuance (their statements didn&apos;t load): counted, shown to their original end, without later tags.
        </p>
      )}
    </div>
  );
  const refreshRow = (text) => (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className={chip(false)} onClick={() => setLiveTick((n) => n + 1)} disabled={data.status === 'loading'}>
        Refresh
      </button>
      <span className="text-xs text-slate-400">{data.status === 'loading' ? 'Loading...' : text}</span>
    </div>
  );
  const asOfText = data.asOf ? data.asOf.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '';

  // ---------- The data this piece shows (what to show, never how it looks).
  // The warning picker's data (only once it's this template's: another template's data can still be up while this one loads).
  const radarPick = [template === 'bRadar' ? data.post : template === 'radarLoop' ? data : null].find((d) => d && Array.isArray(d.list)) || null;
  const contentControls = (
    <>
      {thumbMode && (
        <div>
          <span className={label}>Made from</span>
          <select value={template} onChange={(e) => setTemplate(e.target.value)} className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm" aria-label="Made from">
            {TEMPLATES.filter(isVideoTpl).map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
          </select>
          <p className="mt-1 text-[11px] leading-snug text-slate-500">Use the same settings as your video, then pick the moment on the timeline under the preview.</p>
        </div>
      )}
      {(template === 'bRadar' || template === 'radarLoop') && (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {[
              ['live', 'In effect now'],
              ['past', 'Past tornado warning'],
            ].map(([v, l]) => (
              <button
                key={v}
                type="button"
                className={chip(radarSrc === v)}
                onClick={() => {
                  setRadarSrc(v);
                  setRadarKey(null);
                }}
              >
                {l}
              </button>
            ))}
          </div>
          {radarSrc === 'past' && (
            <input
              type="date"
              value={radarDate}
              min={RADAR_ARCHIVE_START.toISOString().slice(0, 10)}
              max={new Date().toISOString().slice(0, 10)}
              onChange={(e) => {
                if (!e.target.value) return;
                setRadarDate(e.target.value);
                setRadarKey(null);
              }}
              className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-sm text-slate-100"
              aria-label="Warning date"
            />
          )}
          {radarPick?.list?.length > 0 && (
            <select value={radarPick.warn?.key ?? ''} onChange={(e) => setRadarKey(e.target.value)} className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm" aria-label="Warning">
              {!radarPick.warn && (
                <option value="" disabled>
                  Choose a warning
                </option>
              )}
              {radarPick.list.map((w) => (
                <option key={w.key} value={w.key}>
                  {`${w.title}: ${w.area.slice(0, 2).join(', ') || 'area'}${w.area.length > 2 ? ' and more' : ''}, ${w.issued.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Chicago', timeZoneName: 'short' })}`}
                </option>
              ))}
            </select>
          )}
          {radarPick && !radarPick.warn && (
            <p className="rounded-md bg-amber-400/10 px-2 py-1 text-[11px] leading-snug text-amber-200" role="status">
              The warning saved with this project {radarSrc === 'live' ? 'is no longer in effect' : 'is not in the record for this date'}. Nothing has been put in its place: choose a warning above.
            </p>
          )}
          <div className="flex flex-wrap gap-1.5">
            {(template === 'radarLoop'
              ? [
                  ['ref', 'Reflectivity', radarProd, setRadarProd],
                  ['vel', 'Velocity', radarProd, setRadarProd],
                ]
              : [
                  ['ref', 'Reflectivity', radarPanes, setRadarPanes],
                  ['both', 'Reflectivity and velocity', radarPanes, setRadarPanes],
                ]
            ).map(([v, l, cur, set]) => (
              <button key={v} type="button" className={chip(cur === v)} onClick={() => set(v)}>
                {l}
              </button>
            ))}
          </div>
          <p className="text-[11px] leading-snug text-slate-500">
            {template === 'radarLoop'
              ? `The radar nearest the warning: its last ${10} scans ${radarSrc === 'live' ? 'up to now' : 'up to 8 minutes after the warning was issued'}, each one real (NOAA Level III, from April 2020 on). The outline shows from the first scan after the warning went out.`
              : `The radar nearest the warning, its newest scan ${radarSrc === 'live' ? 'now' : 'at the moment the warning was issued'} (NOAA Level III files, from April 2020 on), drawn bin by bin in the official colors.`}{' '}
            Past warnings: tornado warnings by day in Central time.
          </p>
          {data.post?.warn && <AlertColorPick event={data.post.warn.title} fallback={data.post.warn.color} colors={alertColors} onColors={setAlertColors} />}
        </div>
      )}
      {template === 'bAlerts' && data.post?.events && (
        <div>
          <span className={label}>Alert</span>
          <select value={data.post.event || ''} onChange={(e) => setAlertEvent(e.target.value)} className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm" aria-label="Alert">
            {data.post.events.map((x) => (
              <option key={x.event} value={x.event}>
                {`${x.event} (${x.n})`}
              </option>
            ))}
          </select>
          {data.post.event && <AlertColorPick event={data.post.event} fallback={defaultAlertColor(data.post.event)} colors={alertColors} onColors={setAlertColors} />}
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
            <button
              key={t.id}
              type="button"
              className={chip(threatKind === t.id)}
              onClick={() => {
                // SPC issues tornado, wind and hail for days 1-2 and any severe for day 3: the day follows.
                setThreatKind(t.id);
                if (!threatDays(t.id).includes(threatDay)) setThreatDay(threatDays(t.id)[0]);
              }}
            >
              {t.label}
            </button>
          ))}
          <span className="w-2" />
          {[
            [1, 'Today'],
            [2, 'Tomorrow'],
            [3, 'Day 3'],
          ].map(([d, l]) => (
            <button
              key={d}
              type="button"
              className={chip(threatDay === d)}
              onClick={() => {
                setThreatDay(d);
                if (!threatDays(threatKind).includes(d)) setThreatKind(d === 3 ? 'prob' : 'torn');
              }}
            >
              {l}
            </button>
          ))}
        </div>
      )}
      {template === 'bThreat' && (
        <div className="space-y-1.5">
          <label className="flex items-center gap-2 text-xs text-slate-300">
            <span className="w-20 shrink-0 text-slate-400">Area color</span>
            <input type="range" min="0.3" max="1" step="0.05" value={threatFill} onChange={(e) => setThreatFill(Number(e.target.value))} className="flex-1 accent-sky-400" aria-label="Outlook area color strength" />
            <span className="w-9 text-right tabular-nums text-slate-400">{Math.round(threatFill * 100)}%</span>
          </label>
          <div className="flex items-center gap-1.5 text-xs">
            <span className="w-20 shrink-0 text-slate-400">Hatching</span>
            {[
              ['light', 'Light'],
              ['medium', 'Medium'],
              ['bold', 'Bold'],
            ].map(([id, l]) => (
              <button key={id} type="button" className={chip(threatHatch === id)} aria-pressed={threatHatch === id} onClick={() => setThreatHatch(id)}>
                {l}
              </button>
            ))}
          </div>
          <p className="text-[11px] leading-snug text-slate-500">SPC&apos;s own colors and hatching patterns; this sets how strongly they show over the map. Intensity groups stay told apart by their pattern (single lines, crossed, close crossed).</p>
        </div>
      )}
      {(template === 'bTracks' || uses === 'tracks') && trackControls}
      {uses === 'replay' && (isFrame ? frameControls : replayControls)}
      {uses === 'anim' && (
        <Suspense fallback={<p className="text-xs text-slate-500">Loading Animation Corner…</p>}>
          <AnimationPanel anim={anim} template={template} />
        </Suspense>
      )}
      {template === 'bSat' && (
        <div className="flex flex-wrap gap-1.5">
          {SAT_REGIONS.map((r) => (
            <button key={r.id} type="button" className={chip(satRegion === r.id)} onClick={() => setSatRegion(r.id)}>
              {r.label}
            </button>
          ))}
        </div>
      )}
      {isPost && POST_DAYS[template] && (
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
      {isPost && uses !== 'stats' && refreshRow(asOfText ? `Loaded ${asOfText}` : '')}
      {uses === 'stats' && statsControls}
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
                setHistKey(null); // an event belongs to its date
                setHistDy((d) => Math.min(d, [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1])); // no February 31
              }}
              className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm"
              aria-label="Month"
            >
              {MONTHS.map((m, i) => (
                <option key={m} value={i + 1}>
                  {m}
                </option>
              ))}
            </select>
            <select value={histDy} onChange={(e) => (setHistDy(Number(e.target.value)), setHistKey(null))} className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm" aria-label="Day">
              {Array.from({ length: [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][histMo - 1] }, (_, i) => (
                <option key={i} value={i + 1}>
                  {i + 1}
                </option>
              ))}
            </select>
          </div>
          {histList.length > 0 ? (
            <select
              value={histKey ? (histList.some((x) => x.key === histKey) ? histKey : '') : histList[0].key}
              onChange={(e) => setHistKey(e.target.value)}
              className="mt-2 w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm"
              aria-label="Event"
            >
              {histKey && !histList.some((x) => x.key === histKey) && (
                <option value="" disabled>
                  Choose an event
                </option>
              )}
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
          {refreshRow(
            asOfText ? `As of ${asOfText}${uses === 'live' ? `: ${liveList.length} in effect` : uses === 'reports' && data.reports ? `: ${data.reports.length} reports` : ''}` : ''
          )}
          {template === 'live' && <p className="mt-1.5 text-[11px] leading-snug text-slate-500">River flood and marine warnings are left out.</p>}
          {template === 'liveOne' && liveList.length > 0 && (
            <select
              value={liveKey ? (liveList.some((w) => w.key === liveKey) ? liveKey : '') : liveList[0].key}
              onChange={(e) => setLiveKey(e.target.value)}
              className="mt-2 w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm"
              aria-label="Warning"
            >
              {liveKey && !liveList.some((w) => w.key === liveKey) && (
                <option value="" disabled>
                  Choose a warning
                </option>
              )}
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
            <button type="button" className={chip(kind === 'year')} onClick={() => setKind('year')}>
              Year
            </button>
            <button type="button" className={chip(kind === 'month')} onClick={() => setKind('month')}>
              Month
            </button>
          </div>
        </div>
      )}
      {(uses === 'period' || uses === 'yoy' || uses === 'climo-month') && (
        <div className="flex flex-wrap gap-2">
          {uses !== 'climo-month' && (
            <select value={year} onChange={(e) => setYear(Number(e.target.value))} className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm" aria-label="Year">
              {years
                .filter((y) => uses !== 'yoy' || y > FIRST_YEAR)
                .map((y) => (
                  <option key={y} value={y}>
                    {uses === 'yoy' ? `${y} vs ${y - 1}` : y}
                  </option>
                ))}
            </select>
          )}
          {((uses === 'period' && kind === 'month') || uses === 'climo-month') && (
            <select value={month} onChange={(e) => setMonth(Number(e.target.value))} className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm" aria-label="Month">
              {MONTHS.map((m, i) => (
                <option key={m} value={i + 1} disabled={uses === 'period' && year === now.getFullYear() && i > now.getMonth()}>
                  {m}
                </option>
              ))}
            </select>
          )}
        </div>
      )}
      {(uses === 'climo' || uses === 'climo-month') && (
        <div>
          <span className={label}>Hazard</span>
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(HAZARDS).map(([id, h]) => (
              <button key={id} type="button" className={chip(hazard === id)} onClick={() => setHazard(id)}>
                {h.label}
              </button>
            ))}
          </div>
        </div>
      )}
      {(template === 'top3' || template === 'busiest') && (
        <p className="text-[11px] leading-snug text-slate-500">
          State counts include every warning that covered part of a state, so a warning across a state line counts for both (as on the tornado warnings page).
        </p>
      )}
    </>
  );

  // ---------- Your words: kept apart from the data, and never saved.
  const scriptEditor = video?.script && (
    <div>
      <span className={label}>Voiceover script</span>
      <p className="mb-1.5 text-[11px] leading-snug text-slate-500">Written from the data. Edit any line: the captions follow. Clear a line to drop its caption.</p>
      <ol className="space-y-1.5 text-sm">
        {script.map((s) => (
          <li key={s.key ?? s.at[0]} className={`rounded-md px-2 py-1 ${current === s ? 'bg-sky-400/15' : ''}`}>
            <div className="mb-0.5 flex items-center justify-between">
              <button type="button" className="text-xs tabular-nums text-slate-500 hover:text-sky-300" onClick={() => seek(s.at[0])} title="Go to this line">
                {stamp(s.at[0])}
              </button>
              {edits[s.src] != null && (
                <span className="flex items-center gap-2">
                  <span className="text-[11px] text-amber-300/80">Your wording</span>
                  <button type="button" className="text-[11px] text-sky-300 hover:underline" onClick={() => setEdits(({ [s.src]: _, ...rest }) => rest)}>
                    Reset
                  </button>
                </span>
              )}
            </div>
            <textarea
              value={s.text}
              rows={Math.min(5, Math.max(2, Math.ceil(s.text.length / 42)))}
              onChange={(e) => setEdits((ed) => ({ ...ed, [s.src]: e.target.value }))}
              className={`w-full resize-y rounded border bg-slate-900 px-2 py-1 text-sm leading-snug ${current === s ? 'border-sky-400/50 text-sky-100' : 'border-slate-700 text-slate-200'}`}
              aria-label={`Script line ${s.src + 1}`}
            />
          </li>
        ))}
      </ol>
      <button type="button" className={`${chip(false)} mt-2`} onClick={copyScript}>
        Copy script
      </button>
    </div>
  );
  const hookInput = (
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
  );
  // The fact lines under the map: yours, one per line, in place of the template's (empty = the template's,
  // which follow the data). note: what else to know about this template's lines.
  const factsBox = (parts, note = '') =>
    !!parts?.factLines?.length && (
      <label className="block">
        <span className="mb-1 flex items-center gap-2 text-xs text-slate-400">
          Facts
          {brief.facts.trim() && (
            <button type="button" className="ml-auto text-sky-300 hover:text-sky-200" onClick={() => setBrief((b) => ({ ...b, facts: '' }))}>
              Use the template&apos;s
            </button>
          )}
        </span>
        <textarea
          value={brief.facts}
          onChange={(e) => setBrief((b) => ({ ...b, facts: e.target.value }))}
          // Starts from the template's lines to edit; left unchanged, they keep following the data.
          onFocus={() => !brief.facts.trim() && setBrief((b) => ({ ...b, facts: parts.factLines.join('\n') }))}
          onBlur={() => brief.facts.trim() === parts.factLines.join('\n') && setBrief((b) => ({ ...b, facts: '' }))}
          rows={Math.min(4, Math.max(2, parts.factLines.length))}
          maxLength={400}
          placeholder={parts.factLines.join('\n')}
          className="w-full resize-y rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm text-slate-100 placeholder:text-slate-500"
          aria-label="Facts"
        />
        <span className="mt-0.5 block text-[11px] text-slate-500">One fact per line. Yours stay as typed when the data updates. {note}</span>
      </label>
    );
  // A forecast post's title and second line: yours when you type them (on the canvas or here).
  // The text to post with a graphic (post or briefing): its words, callouts, facts and every source shown.
  const postTextFor = (parts, callouts = []) =>
    parts
      ? postTextOf(
          { ...parts, factLines: [...callouts.map((c) => String(c.text || '')), ...factsOf(parts)], credit: `${parts.credit || ''}${addedCredit(null, true)}` },
          brief,
          T.footName || (T.branded ? '' : 'theweatherspectrum.com'),
        )
      : '';
  const postWords = isPost && !isBriefing && !isForecast && video?.parts?.kind === 'post' && (
    <div className="space-y-1.5">
      <input
        value={brief.title}
        onChange={(e) => setBrief((b) => ({ ...b, title: e.target.value }))}
        maxLength={80}
        placeholder={video.parts.title}
        className="w-full rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm text-slate-100"
        aria-label="Title"
      />
      <input
        value={brief.subtitle}
        onChange={(e) => setBrief((b) => ({ ...b, subtitle: e.target.value }))}
        maxLength={90}
        placeholder={video.parts.subtitle || 'Second line'}
        className="w-full rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm text-slate-100"
        aria-label="Second line"
      />
      {factsBox(video.parts, `Up to ${factRoom(video.parts.factLines)} ${factRoom(video.parts.factLines) === 1 ? "line shows" : "lines show"}; more are left out.`)}
      <p className="text-[11px] text-slate-500">Leave empty for the template&apos;s own words. You can also double-click them on the preview.</p>
      <PostText text={postTextFor(video.parts)} onCopied={setMessage} />
    </div>
  );
  const briefingWords = isBriefing && video?.briefing && (
    <>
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
      {video.parts?.kind === 'briefing' && factsBox(video.parts)}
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
      {!video.noCallouts && <span className={label}>Callouts (drag them on the preview)</span>}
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
      {video.callouts.length < 4 && !video.noCallouts && (
        <button type="button" className={chip(false)} onClick={addCallout}>
          Add callout
        </button>
      )}
      <PostText text={postTextFor(video.parts, video.noCallouts ? [] : video.callouts)} onCopied={setMessage} />
    </>
  );
  const thumbPhotoFile = useRef(null);
  const pickThumbPhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/^image\//.test(file.type)) return setMessage('Pick an image file (PNG, JPG or WebP).');
    if (file.size > 20e6) return setMessage('That image is over 20 MB.');
    try {
      const id = await putMedia(file, file.name);
      markUser();
      setThumb((t) => ({ ...t, photoId: id, photoName: file.name }));
    } catch (err) {
      setMessage(err.message);
    }
  };
  const tIn = 'w-full rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm text-slate-100';
  const thumbWords = thumbMode && thumb && isVideo && (
    <>
      <input value={thumb.headline} onChange={(e) => setThumb((t) => ({ ...t, headline: e.target.value, edited: true }))} maxLength={60} placeholder="Headline" className={tIn} aria-label="Thumbnail headline" />
      <input value={thumb.sub || ''} onChange={(e) => setThumb((t) => ({ ...t, sub: e.target.value }))} maxLength={60} placeholder="Second line (optional)" className={tIn} aria-label="Thumbnail second line" />
      <input value={thumb.stat} onChange={(e) => setThumb((t) => ({ ...t, stat: e.target.value }))} maxLength={12} placeholder="Big number (optional), e.g. 104" className={tIn} aria-label="Thumbnail number" />
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="w-14 text-xs text-slate-400">Layout</span>
        {THUMB_LAYOUTS.map(([v, l]) => (
          <button key={v} type="button" className={chip((thumb.layout || 'left') === v)} onClick={() => setThumb((t) => ({ ...t, layout: v }))}>
            {l}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-300">
        {[
          ['upper', 'All caps'],
          ['outline', 'Outline'],
          ['shadow', 'Shadow'],
        ].map(([k, l]) => (
          <label key={k} className="flex items-center gap-1.5">
            <input type="checkbox" checked={thumb[k] ?? THUMB_DEFAULTS[k]} onChange={(e) => setThumb((t) => ({ ...t, [k]: e.target.checked }))} />
            {l}
          </label>
        ))}
        <label className="flex items-center gap-1.5">
          <input type="color" value={thumb.color || '#ffffff'} onChange={(e) => setThumb((t) => ({ ...t, color: e.target.value }))} className="h-6 w-8 cursor-pointer rounded border border-slate-700 bg-transparent" />
          Headline color
        </label>
      </div>
      <div className="space-y-1.5">
        <span className={label}>Your photo</span>
        {thumb.photoId ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="min-w-0 flex-1 truncate text-xs text-slate-300">{thumb.photoName || 'Photo'}</span>
            {[
              ['inset', 'Inset'],
              ['background', 'Background'],
            ].map(([v, l]) => (
              <button key={v} type="button" className={chip((thumb.photoMode || 'inset') === v)} onClick={() => setThumb((t) => ({ ...t, photoMode: v }))}>
                {l}
              </button>
            ))}
            <button type="button" className={chip(false)} onClick={() => setThumb((t) => ({ ...t, photoId: null, photoName: null }))}>
              Remove
            </button>
          </div>
        ) : (
          <button type="button" className={chip(false)} onClick={() => thumbPhotoFile.current?.click()}>
            Add a photo
          </button>
        )}
        <input ref={thumbPhotoFile} type="file" accept="image/png,image/jpeg,image/webp" onChange={pickThumbPhoto} className="hidden" aria-label="Thumbnail photo" />
      </div>
      <p className="text-[11px] leading-snug text-slate-500">Short headlines (3 to 5 words) read best: check the small sizes under the preview. Check any number you type against the video.</p>
    </>
  );

  // ---------- Captions: the script's, with your edits on top (marked as yours).
  const setCue = (cue, patch) => {
    if (cue.kind === 'yours') return setCapExtra((list) => list.map((x) => (x.id === cue.key ? { ...x, ...patch } : x)));
    const b = cue.base;
    setCapEdits((all) => {
      const e = { ...(all[cue.key] || {}), orig: b.text };
      if ('text' in patch) e.text = patch.text === b.text ? undefined : patch.text;
      if ('from' in patch) e.dFrom = Math.round((patch.from - b.from) * 100) / 100;
      if ('to' in patch) e.dTo = Math.round((patch.to - b.to) * 100) / 100;
      if ('on' in patch) e.on = patch.on;
      const next = { ...all };
      if (e.text === undefined && !e.dFrom && !e.dTo && e.on !== false) delete next[cue.key];
      else next[cue.key] = e;
      return next;
    });
  };
  const resetCue = (cue) => (cue.kind === 'yours' ? setCapExtra((l) => l.filter((x) => x.id !== cue.key)) : setCapEdits(({ [cue.key]: _, ...rest }) => rest));
  const addCue = () => {
    const from = Math.max(0, Math.min(time, duration - 1));
    setCapExtra((l) => [...l, { id: `u${Date.now().toString(36)}`, from: Math.round(from * 10) / 10, to: Math.round(Math.min(duration, from + 2) * 10) / 10, text: 'Your caption', on: true }]);
  };
  const capChanged = Object.keys(capEdits).length + capExtra.length;
  const numIn = 'w-16 rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-xs tabular-nums text-slate-200';
  const captionControls = (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" className={chip(captions)} onClick={() => setCaptions(!captions)}>
          {captions ? 'Captions on' : 'Captions off'}
        </button>
        <span className="text-[11px] text-slate-500">Burned into the video</span>
      </div>
      <p className="rounded-md border border-slate-800 bg-slate-900/60 px-2 py-1.5 text-[11px] leading-snug text-slate-400" data-caption-source>
        <span className="font-semibold text-slate-200">Where they come from:</span> the lines in Hook and script, timed to the video. They aren&apos;t a transcription of your voice. Recorded a voiceover? &ldquo;Line up captions with my voice&rdquo; in Audio moves them to where you speak.
      </p>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="w-14 text-xs text-slate-400">Style</span>
        {CAPTION_PRESETS.map(([v, l]) => (
          <button key={v} type="button" className={chip(capStyle.preset === v)} onClick={() => setCapStyle({ preset: v })}>
            {l}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="w-14 text-xs text-slate-400">Size</span>
        {[
          [0.85, 'Small'],
          [1, 'Medium'],
          [1.15, 'Large'],
        ].map(([v, l]) => (
          <button key={v} type="button" className={chip(capStyle.size === v)} onClick={() => setCapStyle({ size: v })}>
            {l}
          </button>
        ))}
      </div>
      {!video?.captionY && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="w-14 text-xs text-slate-400">Place</span>
          {[
            ['bottom', 'Bottom of map'],
            ['top', 'Top of map'],
          ].map(([v, l]) => (
            <button key={v} type="button" className={chip(capStyle.pos === v)} onClick={() => setCapStyle({ pos: v })}>
              {l}
            </button>
          ))}
        </div>
      )}
      {capStyle.preset !== 'highlight' && (
        <label className="flex items-center gap-2 text-xs text-slate-300">
          <input type="color" value={capStyle.color} onChange={(e) => setCapStyle({ color: e.target.value })} className="h-7 w-9 cursor-pointer rounded border border-slate-700 bg-transparent" />
          Caption color
        </label>
      )}
      <div>
        <span className={label}>Each caption</span>
        <ol className="max-h-[26rem] space-y-1.5 overflow-y-auto pr-1" aria-label="Captions">
          {cues.map((c) => {
            const now = time >= c.from && time < c.to;
            return (
              <li key={c.key} className={`rounded-md border px-2 py-1.5 ${now ? 'border-amber-300/50 bg-amber-300/10' : 'border-slate-800'}`}>
                <div className="mb-1 flex flex-wrap items-center gap-1.5">
                  <input type="checkbox" checked={c.on} onChange={(e) => setCue(c, { on: e.target.checked })} aria-label="Show this caption" title="Show this caption" />
                  <input type="number" step="0.1" min="0" max={duration} value={c.from.toFixed(1)} onChange={(e) => e.target.value !== '' && setCue(c, { from: Number(e.target.value) })} className={numIn} aria-label="Caption start (seconds)" />
                  <span className="text-xs text-slate-500">to</span>
                  <input type="number" step="0.1" min="0" max={duration} value={c.to.toFixed(1)} onChange={(e) => e.target.value !== '' && setCue(c, { to: Number(e.target.value) })} className={numIn} aria-label="Caption end (seconds)" />
                  <button type="button" className="text-[11px] text-slate-500 hover:text-sky-300" onClick={() => seek(c.from + 0.01)}>
                    Go
                  </button>
                  <span className="flex-1" />
                  {c.kind === 'yours' && <span className="text-[11px] text-amber-300/80">Added by you</span>}
                  {c.kind === 'edited' && <span className="text-[11px] text-amber-300/80">Your words</span>}
                  {c.kind === 'script' && c.retimed && <span className="text-[11px] text-slate-400">Retimed</span>}
                  {(c.kind !== 'script' || c.retimed || !c.on) && (
                    <button type="button" className="text-[11px] text-sky-300 hover:underline" onClick={() => resetCue(c)}>
                      {c.kind === 'yours' ? 'Remove' : 'Reset'}
                    </button>
                  )}
                </div>
                <input
                  value={c.text}
                  maxLength={90}
                  onChange={(e) => setCue(c, { text: e.target.value })}
                  className={`w-full rounded border bg-slate-900 px-2 py-1 text-sm ${c.on ? 'border-slate-700 text-slate-100' : 'border-slate-800 text-slate-500 line-through'}`}
                  aria-label="Caption text"
                />
              </li>
            );
          })}
        </ol>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <button type="button" className={chip(false)} onClick={addCue}>
          Add caption at {stamp(Math.floor(time))}
        </button>
        {capChanged > 0 && (
          <button type="button" className={chip(false)} onClick={() => setCaps(null)}>
            Reset all captions
          </button>
        )}
      </div>
      <p className="text-[11px] leading-snug text-slate-500">
        Drag a caption on the timeline to move it, or drag its edge to change its length. Edit a script line and its captions follow (your edits to that line's captions are set aside).
      </p>
    </div>
  );

  // ---------- Audio controls.
  const musicFile = useRef(null);
  const voiceFile = useRef(null);
  const setTrack = (k, patch) => setAudio((a) => (a?.[k] ? { ...a, [k]: { ...a[k], ...patch } } : a));
  const removeTrack = (k) =>
    setAudio((a) => {
      const n = { ...(a || {}) };
      delete n[k];
      return Object.keys(n).length ? n : null;
    });
  const addAudio = async (k, blob, name) => {
    const buffer = await decodeAudio(blob); // readable first
    const id = await putMedia(blob, name);
    setBufs((b) => ({ ...b, [id]: { buffer, peaks: peaksOf(buffer, 2000) } }));
    markUser(); // an undo step, however long decoding took
    setAudio((a) => ({
      ...(a || {}),
      [k]: k === 'music' ? { mediaId: id, name, volume: 0.5, fadeIn: 1, fadeOut: 2, trim: 0, loop: true, duck: true } : { mediaId: id, name, volume: 1, start: 0 },
    }));
    setAudioMsg(null);
  };
  const pickAudio = (k) => async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/^(audio|video)\//.test(file.type) && !/\.(mp3|m4a|aac|wav|ogg|oga|opus|flac|webm)$/i.test(file.name)) return setAudioMsg('Pick an audio file (MP3, M4A or WAV).');
    if (file.size > MAX_AUDIO_BYTES) return setAudioMsg('That file is over 60 MB. Try a shorter or smaller file.');
    try {
      await addAudio(k, file, file.name);
    } catch (err) {
      setAudioMsg(err.message);
    }
  };
  const startRecording = async () => {
    setAudioMsg(null);
    try {
      stop();
      const mic = await startMic();
      setMicRec({ mic });
      play({ from: 0, silent: true }); // the video plays while you talk
    } catch (err) {
      setAudioMsg(err.message);
    }
  };
  const stopRecording = async () => {
    const r = micRec;
    if (!r) return;
    setMicRec(null);
    stop();
    try {
      await addAudio('voice', await r.mic.stop(), 'Recorded voiceover');
    } catch (err) {
      setAudioMsg(err.message);
    }
  };
  // Recording stops a moment after the video ends.
  useEffect(() => {
    if (!micRec || !duration || time < duration) return undefined;
    const id = setTimeout(stopRecording, 700);
    return () => clearTimeout(id);
  }, [micRec, time, duration]); // eslint-disable-line react-hooks/exhaustive-deps
  // Captions moved to where the voice speaks: each script line's captions
  // spread over one stretch of speech (found by its pauses; nothing is transcribed).
  const lineUpCaptions = () => {
    const vb = audio?.voice && bufs[audio.voice.mediaId]?.buffer;
    if (!vb || !script) return;
    const lines = [];
    script.forEach((ln) => {
      const cs = cues.filter((c) => c.kind !== 'yours' && c.key.startsWith(`${ln.key}:`));
      if (cs.length) lines.push(cs);
    });
    const found = speechParts(vb);
    const parts = joinParts(found, lines.length);
    if (!parts) return setAudioMsg(`Found ${found.length} spoken ${found.length === 1 ? 'part' : 'parts'} for ${lines.length} script lines. Pause briefly between lines when you record, or move the captions by hand.`);
    const at = audio.voice.start;
    const r2 = (x) => Math.round(x * 100) / 100;
    setCapEdits((all) => {
      const next = { ...all };
      lines.forEach((cs, k) => {
        const a = cs[0].base.from;
        const b = cs[cs.length - 1].base.to;
        const pf = at + parts[k].from;
        const pt = at + parts[k].to;
        const map = (x) => pf + ((x - a) / Math.max(0.01, b - a)) * (pt - pf);
        for (const c of cs) next[c.key] = { ...(next[c.key] || {}), orig: c.base.text, dFrom: r2(map(c.base.from) - c.base.from), dTo: r2(map(c.base.to) - c.base.to) };
      });
      return next;
    });
    setAudioMsg({ ok: true, text: `Captions lined up with ${parts.length} spoken parts of your voiceover, found by its pauses. Check them on the timeline.` });
  };
  const mb = audio?.music && bufs[audio.music.mediaId];
  const vbuf = audio?.voice && bufs[audio.voice.mediaId];
  const voicePast = vbuf?.buffer ? audio.voice.start + vbuf.buffer.duration - duration : 0;
  const down = (peaks, n, at) => {
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = peaks[Math.min(peaks.length - 1, Math.max(0, Math.floor(at(i / n) * peaks.length)))];
    return out;
  };
  const audioRows = useMemo(() => {
    const rows = [];
    if (vbuf?.buffer) rows.push({ key: 'voice', label: 'Voice', from: audio.voice.start, to: audio.voice.start + vbuf.buffer.duration, peaks: down(vbuf.peaks, 240, (f) => f), name: audio.voice.name, movable: true });
    if (mb?.buffer) {
      const b = mb.buffer;
      const m = audio.music;
      const trim = Math.min(b.duration - 0.1, m.trim || 0);
      const playable = b.duration - trim;
      const end = m.loop ? duration : Math.min(duration, playable);
      rows.push({ key: 'music', label: 'Music', from: 0, to: end, peaks: down(mb.peaks, 240, (f) => (trim + (m.loop ? (f * end) % playable : f * end)) / b.duration), name: m.name });
    }
    return rows;
  }, [audio, vbuf, mb, duration]); // eslint-disable-line react-hooks/exhaustive-deps
  const slider = (text, value, min, max, step, onChange, show) => (
    <label className="flex items-center gap-2 text-xs text-slate-300">
      <span className="w-28 shrink-0">{text}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="flex-1 accent-sky-400" aria-label={text} />
      <span className="w-12 text-right tabular-nums text-slate-400">{show(value)}</span>
    </label>
  );
  const pctShow = (v) => `${Math.round(v * 100)}%`;
  const secShow = (v) => `${Math.round(v * 10) / 10} s`;
  const trackHead = (k, info) => (
    <div className="flex items-center gap-2">
      <span className="min-w-0 flex-1 truncate text-sm text-slate-100" title={audio[k].name}>
        {audio[k].name}
      </span>
      <span className={`text-xs ${info?.error ? 'text-amber-300' : 'text-slate-500'}`}>{info?.buffer ? stamp(Math.round(info.buffer.duration)) : info?.error ? 'Missing' : 'Loading...'}</span>
      <button type="button" className={chip(false)} onClick={() => removeTrack(k)}>
        Remove
      </button>
    </div>
  );
  const audioControls = (
    <div className="space-y-4">
      <div className="space-y-2">
        <span className={label}>Music</span>
        {audio?.music ? (
          <>
            {trackHead('music', mb)}
            {mb?.error && <p className="text-[11px] text-amber-300">{mb.error}</p>}
            {slider('Volume', audio.music.volume, 0, 1, 0.05, (v) => setTrack('music', { volume: v }), pctShow)}
            {mb?.buffer && slider('Start the song at', audio.music.trim, 0, Math.max(0, Math.floor(mb.buffer.duration - 1)), 0.5, (v) => setTrack('music', { trim: v }), secShow)}
            {slider('Fade in', audio.music.fadeIn, 0, 5, 0.5, (v) => setTrack('music', { fadeIn: v }), secShow)}
            {slider('Fade out', audio.music.fadeOut, 0, 5, 0.5, (v) => setTrack('music', { fadeOut: v }), secShow)}
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input type="checkbox" checked={audio.music.loop} onChange={(e) => setTrack('music', { loop: e.target.checked })} />
              Repeat if the song is shorter than the video
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input type="checkbox" checked={audio.music.duck} onChange={(e) => setTrack('music', { duck: e.target.checked })} />
              Lower the music while the voiceover plays
            </label>
          </>
        ) : (
          <button type="button" className={chip(false)} onClick={() => musicFile.current?.click()}>
            Add music
          </button>
        )}
        <input ref={musicFile} type="file" accept="audio/*,.mp3,.m4a,.wav,.ogg,.flac" onChange={pickAudio('music')} className="hidden" aria-label="Music file" />
      </div>
      <div className="space-y-2">
        <span className={label}>Voiceover</span>
        {micRec ? (
          <div className="flex items-center gap-2 rounded-md border border-red-400/50 bg-red-500/10 px-2.5 py-2">
            <span className="h-2 w-2 rounded-full bg-red-400" />
            <span className="text-sm text-red-100">Recording {stamp(Math.floor(time))}</span>
            <span className="flex-1" />
            <button type="button" className={chip(true)} onClick={stopRecording}>
              Stop recording
            </button>
          </div>
        ) : audio?.voice ? (
          <>
            {trackHead('voice', vbuf)}
            {vbuf?.error && <p className="text-[11px] text-amber-300">{vbuf.error}</p>}
            {slider('Volume', audio.voice.volume, 0, 1.5, 0.05, (v) => setTrack('voice', { volume: v }), pctShow)}
            {slider('Starts at', audio.voice.start, 0, Math.max(0, Math.floor(duration - 1)), 0.1, (v) => setTrack('voice', { start: v }), secShow)}
            {voicePast > 0.3 && <p className="text-[11px] text-amber-300">The voiceover runs {Math.round(voicePast * 10) / 10} s past the end of the video, so its end will be cut off.</p>}
            <div className="flex flex-wrap gap-1.5">
              <button type="button" className={chip(false)} onClick={lineUpCaptions} disabled={!vbuf?.buffer}>
                Line up captions with my voice
              </button>
              <button type="button" className={chip(false)} onClick={startRecording} disabled={recording != null}>
                Record again
              </button>
            </div>
          </>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className={chip(false)} onClick={startRecording} disabled={recording != null}>
              Record voiceover
            </button>
            <button type="button" className={chip(false)} onClick={() => voiceFile.current?.click()}>
              Upload voiceover
            </button>
          </div>
        )}
        <input ref={voiceFile} type="file" accept="audio/*,.mp3,.m4a,.wav,.ogg,.webm" onChange={pickAudio('voice')} className="hidden" aria-label="Voiceover file" />
        <p className="text-[11px] leading-snug text-slate-500">Recording plays the video while you talk, so you can read the script in time. Drag the voice clip on the timeline to move it.</p>
      </div>
      {audioMsg && <p className={`text-xs ${audioMsg.ok ? 'text-emerald-300' : 'text-amber-300'}`}>{audioMsg.text || audioMsg}</p>}
      <p className="text-[11px] leading-snug text-slate-500">Use music you have the rights to: platforms can mute videos with copyrighted songs. Your audio stays in this browser.</p>
    </div>
  );

  // ---------- Framing the map (camera). Drag the preview to move the map;
  // the wheel, a pinch or the buttons zoom. What you frame: a graphic's map,
  // or the scene under the playhead (its adjustment, or its start or end view).
  const sceneAt = (t) => comp?.items.find((x) => t >= x.start && t < x.start + x.len) || comp?.items[comp.items.length - 1];
  const camItem = !video?.still && comp ? sceneAt(time) : null;
  const camScene = camItem?.type === 'scene' ? camItem : null;
  const customKey = camScene?.cam?.mode === 'custom' ? (camKey === 'end' || (camKey !== 'start' && time - camScene.start > camScene.len / 2) ? 'end' : 'start') : null;
  // The template's own camera at a moment of its timeline (for "start and end").
  const templateCamAt = (t) => {
    const off = document.createElement('canvas');
    [off.width, off.height] = vSize;
    setFrame('video');
    setStyle(style, fontDef, null, T.accentSolid);
    const cams = collectCams(() => timed.draw(off.getContext('2d'), t));
    drawAt(time);
    const c = cams[cams.length - 1];
    return c ? { cx: c.cx, cy: c.cy, k: c.k } : null;
  };
  const setSceneCam = (it, mode) => {
    if (mode === 'auto') return setItem(it.uid, { cam: null });
    if (mode === 'adjust') return setItem(it.uid, { cam: { mode: 'adjust', px: 0, py: 0, zoom: 1 } });
    const start = templateCamAt(it.scene.from + 0.01);
    const end = templateCamAt(it.scene.to - 0.01);
    if (!start || !end) return setMessage('This scene has no map to frame.');
    setItem(it.uid, { cam: { mode: 'custom', start, end, ease: 'smooth' } });
  };
  // The view being framed and how to change it: { get, set, label } or null.
  const framing = () => {
    if (video?.forecast && fx.doc) return { get: () => fx.cam(), set: (v) => fx.setCam(v), kind: 'world', label: 'This forecast' };
    if (video?.still) return video.cam ? { get: () => postView || { px: 0, py: 0, zoom: 1 }, set: (v) => setPostView(v), kind: 'adjust', label: 'This graphic' } : null;
    if (!camScene) return null;
    const k = comp.items.indexOf(camScene) + 1;
    const c = camScene.cam;
    if (c?.mode === 'custom') return { get: () => c[customKey], set: (v) => setItem(camScene.uid, { cam: { ...c, [customKey]: v } }), kind: 'world', label: `Scene ${k}, ${customKey} view` };
    return { get: () => (c?.mode === 'adjust' ? c : { px: 0, py: 0, zoom: 1 }), set: (v) => setItem(camScene.uid, { cam: { mode: 'adjust', ...v } }), kind: 'adjust', label: `Scene ${k}` };
  };
  const pan = (v, kind, dx, dy) => (kind === 'world' ? { ...v, cx: v.cx - dx / v.k, cy: v.cy + dy / v.k } : { ...v, px: v.px + dx, py: v.py + dy });
  const zoomBy = (v, kind, f) => {
    if (kind === 'world') return { ...v, k: Math.max(1, Math.min(4000, v.k * f)) };
    const z = Math.max(0.3, Math.min(12, v.zoom * f));
    const g = z / v.zoom;
    return { px: v.px * g, py: v.py * g, zoom: z };
  };
  const camGesture = useRef(null);
  const camDown = (e) => {
    const fr = framing();
    if (!fr) return;
    stop();
    canvas.current.setPointerCapture(e.pointerId);
    const g = camGesture.current || { pts: new Map() };
    g.pts.set(e.pointerId, canvasPoint(e));
    g.fr = fr;
    g.v0 = fr.get();
    g.p0 = new Map(g.pts);
    camGesture.current = g;
  };
  const camMove = (e) => {
    const g = camGesture.current;
    if (!g || !g.pts.has(e.pointerId)) return;
    g.pts.set(e.pointerId, canvasPoint(e));
    const ids = [...g.pts.keys()];
    const [a, b] = ids.map((id) => g.pts.get(id));
    const [a0, b0] = ids.map((id) => g.p0.get(id));
    let v = g.v0;
    if (ids.length >= 2 && b && b0) {
      const f = Math.hypot(b[0] - a[0], b[1] - a[1]) / Math.max(10, Math.hypot(b0[0] - a0[0], b0[1] - a0[1]));
      v = zoomBy(v, g.fr.kind, f);
    } else v = pan(v, g.fr.kind, a[0] - a0[0], a[1] - a0[1]);
    g.fr.set(v);
  };
  const camUp = (e) => {
    const g = camGesture.current;
    if (!g) return;
    g.pts.delete(e.pointerId);
    if (!g.pts.size) camGesture.current = null;
    else {
      g.v0 = g.fr.get();
      g.p0 = new Map(g.pts);
    }
  };
  const zoomStep = (f) => {
    const fr = framing();
    if (fr) fr.set(zoomBy(fr.get(), fr.kind, f));
  };
  const resetFraming = () => {
    if (video?.forecast) return fx.zoomTo({ w: -125, e: -66.9, s: 24.4, n: 49.4 });
    if (video?.still) return setPostView(null);
    if (!camScene) return;
    if (camScene.cam?.mode === 'custom') setSceneCam(camScene, 'custom');
    else setItem(camScene.uid, { cam: null });
  };
  const wheelRef = useRef(null);
  wheelRef.current = (e) => {
    if (mapMode && mapWheel(e, canvasPoint(e))) return;
    if (video?.forecast && fx.doc) {
      // Forecasts: the wheel always zooms, around the place under the pointer
      // (on a forecast panel, that panel's view; otherwise the main map).
      e.preventDefault();
      markUser(e);
      const p = canvasPoint(e);
      const panel = forecastPanelAt(p);
      if (panel) return panelWheel(e, p, mapEl(panel.id));
      fx.setTarget(null);
      fx.zoomAt(p, Math.exp(-e.deltaY * 0.0015));
      return;
    }
    if (!camMode) return;
    e.preventDefault();
    markUser(e);
    zoomStep(Math.exp(-e.deltaY * 0.0015));
  };
  useEffect(() => {
    const c = canvas.current;
    if (!c) return undefined;
    const h = (e) => wheelRef.current(e);
    c.addEventListener('wheel', h, { passive: false });
    return () => c.removeEventListener('wheel', h);
  }, []);
  const fr0 = camMode ? framing() : null;
  const framingBar = (
    <div className="flex flex-wrap items-center gap-1.5">
      <button type="button" className={chip(camMode)} onClick={() => setCamMode(!camMode)} title="Drag the preview to move the map; scroll or pinch to zoom">
        Frame the map
      </button>
      {camMode && (
        <>
          <button type="button" className={chip(false)} onClick={() => zoomStep(1.25)} aria-label="Zoom in">
            Zoom in
          </button>
          <button type="button" className={chip(false)} onClick={() => zoomStep(0.8)} aria-label="Zoom out">
            Zoom out
          </button>
          <button type="button" className={chip(false)} onClick={resetFraming}>
            Reset
          </button>
          <span className="text-xs text-slate-400">{fr0 ? `${fr0.label}: drag to move, scroll or pinch to zoom` : 'This part has no map to frame'}</span>
        </>
      )}
    </div>
  );

  // ---------- Your video clips.
  const MAX_CLIP_BYTES = 300e6;
  const clipFile = useRef(null);
  const clipFor = useRef('scene'); // what the picked file becomes: 'scene' or 'layer'
  // Clip scenes with their sound kept: decode it for the mix (once).
  useEffect(() => {
    for (const it of sceneItems || [])
      if (it.type === 'clip' && it.sound > 0 && !bufs[it.mediaId]) {
        setBufs((b) => ({ ...b, [it.mediaId]: { loading: true } }));
        getMedia(it.mediaId)
          .then((m) => decodeAudio(m.blob))
          .then((buffer) => setBufs((b) => ({ ...b, [it.mediaId]: { buffer } })))
          .catch(() => setBufs((b) => ({ ...b, [it.mediaId]: { error: 'This clip has no sound the browser can read.' } })));
      }
  }, [sceneItems]); // eslint-disable-line react-hooks/exhaustive-deps
  const pickClip = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/^video\//.test(file.type)) return setMessage('Pick a video file (MP4 or WebM).');
    if (file.size > MAX_CLIP_BYTES) return setMessage('That clip is over 300 MB. Trim or shrink it first.');
    // Check the browser can play it, and how long it is.
    const probe = document.createElement('video');
    probe.preload = 'metadata';
    probe.muted = true;
    const url = URL.createObjectURL(file);
    const meta = await new Promise((res) => {
      probe.onloadedmetadata = () => res({ dur: probe.duration, w: probe.videoWidth, h: probe.videoHeight });
      probe.onerror = () => res(null);
      probe.src = url;
    });
    URL.revokeObjectURL(url);
    if (!meta || !Number.isFinite(meta.dur) || !meta.w) return setMessage("This browser can't play that video. Try an MP4 (H.264) file.");
    try {
      const id = await putMedia(file, file.name);
      previewClip(id);
      markUser();
      if (clipFor.current === 'layer') {
        const fw = canvas.current.width;
        const fh = canvas.current.height;
        const w = Math.round(fw * 0.42);
        const h = Math.round((w * meta.h) / meta.w);
        const from = Math.round(time * 10) / 10;
        addElements([newElement('clip', { name: file.name, asset: id, clipDur: meta.dur, trimIn: 0, box: { x: Math.round(fw * 0.52), y: Math.round(fh * 0.32), w, h }, time: { from, to: Math.round(Math.min(duration, from + meta.dur) * 10) / 10 } })]);
      } else
        editItems((list) => {
          const item = { uid: newUid(), type: 'clip', mediaId: id, name: file.name, clipDur: meta.dur, trimIn: 0, trimOut: Math.round(Math.min(meta.dur, 8) * 10) / 10, fit: 'cover', sound: 1, transition: 'cut' };
          const at = comp?.items.find((x) => time < x.start + x.len);
          const k = at ? list.findIndex((x) => x.uid === at.uid) : list.length - 1;
          list.splice(k + 1, 0, item);
          return list;
        });
    } catch (err) {
      setMessage(err.message);
    }
  };
  const addClip = (kind) => {
    clipFor.current = kind;
    clipFile.current?.click();
  };
  const clipInput = <input ref={clipFile} type="file" accept="video/mp4,video/webm,video/quicktime" onChange={pickClip} className="hidden" aria-label="Video clip" />;

  // ---------- Your designs and components (Elements > Yours), also the start of a scene of yours.
  const [designs, setDesigns] = useState([]);
  const reloadDesigns = () => listDesigns().then(setDesigns).catch(() => {});
  useEffect(() => {
    reloadDesigns();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- Scenes.
  const editItems = (fn) => setSceneItems(fn((sceneItems || defaultItems(sceneList)).map((x) => ({ ...x }))));
  // Your scene: elements you place and animate, after the scene the preview is on.
  // From a design: its elements in this video's shape; what's tied to its own
  // template or forecast (that template's map data, legend, words) can't show
  // here, so it's left out, and the message says what.
  const goToScene = useRef(null);
  const addLayout = (d = null) => {
    const uid = newUid();
    const item = { uid, type: 'layout', name: d ? d.name : 'Your scene', len: 5, transition: 'fade', bg: style.bg || '#0b1220' };
    let left = [];
    if (d) {
      const a = applyDesign(d);
      const doc = compRef.current;
      const fmt = doc.canvas.format;
      const tied = (e) => !!(e.source?.template || e.source?.forecast || (e.map?.layers || []).some((l) => l.template || l.forecast));
      let keep = a.elements.filter((e) => !tied(e));
      const ids = new Set(keep.map((e) => e.id));
      keep = keep.filter((e) => !(e.type === 'callout' && e.map && !ids.has(e.map)) && !(e.source?.map && !ids.has(e.source.map)));
      const kept = new Set(keep.map((e) => e.id));
      left = [...new Set(a.elements.filter((e) => !kept.has(e.id) && e.type !== 'group').map((e) => e.name || e.type))];
      const vb = a.variants?.[fmt];
      const els = keep.map((e) => ({
        ...e,
        scene: uid,
        time: null,
        parent: e.parent && kept.has(e.parent) ? e.parent : null,
        box: vb?.boxes?.[e.id] || mapBox(e.box, [a.canvas.w, a.canvas.h], [doc.canvas.w, doc.canvas.h], e.type),
        ...(e.type === 'map' && vb?.views?.[e.id] ? { map: { ...e.map, view: vb.views[e.id] } } : {}),
      }));
      if (!els.length) return setMessage(`Nothing in "${d.name}" can be shown in a video scene: ${left.join(', ')} belong to its own template.`);
      markUser();
      setComp(applyCommand(compRef.current, { type: 'add', elements: els }));
    }
    editItems((l) => {
      const at = comp?.items.find((x) => time < x.start + x.len);
      const k = at ? idxOf(l, at.uid) : l.length - 1;
      l.splice(k + 1, 0, item);
      return l;
    });
    goToScene.current = uid;
    setMessage(
      d
        ? `Added a scene from "${d.name}".${left.length ? ` Left out (they belong to its own template): ${left.slice(0, 4).join(', ')}${left.length > 4 ? ' and more' : ''}.` : ''}`
        : 'Added your scene. While it is on screen, anything you add belongs to it, with its times counted from its start.'
    );
  };
  // The preview goes to a scene just added.
  useEffect(() => {
    const uid = goToScene.current;
    const it = uid && comp?.items.find((x) => x.uid === uid);
    if (!it) return;
    goToScene.current = null;
    seek(it.start + Math.min(0.5, it.len / 2));
  }, [comp]); // eslint-disable-line react-hooks/exhaustive-deps
  const idxOf = (list, uid) => list.findIndex((x) => x.uid === uid);
  const moveItem = (uid, dir) =>
    editItems((l) => {
      const k = idxOf(l, uid);
      const j = k + dir;
      if (k < 0 || j < 0 || j >= l.length) return l;
      [l[k], l[j]] = [l[j], l[k]];
      return l;
    });
  const copyItem = (uid) => {
    const to = newUid();
    const src = (sceneItems || defaultItems(sceneList)).find((x) => x.uid === uid);
    // Your scene's elements are copied with it (required pieces stay required).
    if (src?.type === 'layout') {
      markUser();
      setComp(applyCommand(compRef.current, { type: 'copyScene', from: uid, to }));
    }
    editItems((l) => {
      const k = idxOf(l, uid);
      if (k >= 0) l.splice(k + 1, 0, { ...l[k], uid: to, ...(l[k].type === 'layout' ? { name: `${l[k].name || 'Your scene'} (copy)` } : {}) });
      return l;
    });
  };
  const removeItem = (uid) => {
    const list = sceneItems || defaultItems(sceneList);
    if (list.length < 2) return;
    // Your scene's elements go with it.
    if (list.find((x) => x.uid === uid)?.type === 'layout') {
      markUser();
      compEditor.actions.clear();
      setComp(applyCommand(compRef.current, { type: 'removeScene', scene: uid }));
    }
    editItems((l) => l.filter((x) => x.uid !== uid));
  };
  const setItem = (uid, patch) => editItems((l) => l.map((x) => (x.uid === uid ? { ...x, ...patch } : x)));
  const addCard = (kind) =>
    editItems((l) => {
      const card = { uid: newUid(), type: 'card', kind, title: kind === 'intro' ? video?.title || '' : kind === 'outro' ? cardBrand.name : 'Your title', sub: '', len: kind === 'title' ? 2.5 : 3, transition: 'fade' };
      if (kind === 'intro') return [card, ...l];
      if (kind === 'outro') return [...l, card];
      const at = comp?.items.find((x) => time < x.start + x.len);
      const k = at ? idxOf(l, at.uid) : l.length - 1;
      l.splice(k + 1, 0, card);
      return l;
    });
  // Small pictures of each scene (from well into it).
  const [sceneThumbs, setSceneThumbs] = useState({});
  useEffect(() => {
    if (!comp || !imageryReady || !fontReady || thumbMode) return undefined;
    const id = setTimeout(() => {
      const c = document.createElement('canvas');
      [c.width, c.height] = vSize;
      setFrame('video');
      setStyle(style, fontDef, null, T.accentSolid);
      const out = {};
      for (const it of comp.items) {
        comp.draw(c.getContext('2d'), it.start + it.len * 0.6);
        out[it.uid] = previewOf(c, 72);
        // A "start and end" camera move: its first and last views, so you can see the move without playing it.
        if (it.type === 'scene' && it.cam?.mode === 'custom') {
          comp.draw(c.getContext('2d'), it.start + 0.01);
          out[`${it.uid}:start`] = previewOf(c, 96);
          comp.draw(c.getContext('2d'), it.start + it.len - 0.02);
          out[`${it.uid}:end`] = previewOf(c, 96);
        }
      }
      redrawNow.current?.(); // the preview back as it is now (the time may have moved since this was scheduled)
      setSceneThumbs(out);
    }, 500);
    return () => clearTimeout(id);
  }, [comp, imageryReady, fontReady, style, thumbMode]); // eslint-disable-line react-hooks/exhaustive-deps
  // Phones: the top of a drawer (a handle, what it is, and closing it).
  const sheetHead = (title) => (
    <div
      className="relative flex shrink-0 touch-none items-center gap-1 border-b border-slate-800 px-4 pb-2 pt-4 lg:hidden"
      data-sheet-head
      onPointerDown={(e) => {
        if (e.target.closest('button')) return;
        sheetDrag.current = e.clientY;
      }}
      onPointerUp={(e) => {
        if (sheetDrag.current == null) return;
        const dy = e.clientY - sheetDrag.current;
        sheetDrag.current = null;
        if (dy < -30) setSheetTall(true);
        else if (dy > 40) sheetTall ? setSheetTall(false) : setSheet(null);
      }}
      onPointerCancel={() => (sheetDrag.current = null)}
    >
      <span className="absolute left-1/2 top-1.5 h-1 w-10 -translate-x-1/2 rounded-full bg-slate-700" aria-hidden="true" />
      <p className="min-w-0 flex-1 truncate text-sm font-semibold text-white">{title}</p>
      <button type="button" onClick={() => setSheetTall(!sheetTall)} className="rounded-lg px-2 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-800" aria-pressed={sheetTall} data-sheet-size>
        {sheetTall ? 'Shorter' : 'Taller'}
      </button>
      <button type="button" onClick={() => setSheet(null)} className="-mr-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-800">
        Close
      </button>
    </div>
  );
  const smallBtn = 'rounded border border-slate-700/80 px-1.5 py-0.5 text-[11px] font-semibold text-slate-300 hover:bg-slate-800 disabled:opacity-30';
  const sceneControls = comp && (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        <button type="button" className={chip(false)} onClick={() => addCard('intro')}>
          Add intro
        </button>
        <button type="button" className={chip(false)} onClick={() => addCard('title')} title="Added after the scene the preview is on">
          Add title card
        </button>
        <button type="button" className={chip(false)} onClick={() => addCard('outro')}>
          Add outro
        </button>
        <button type="button" className={chip(false)} onClick={() => addClip('scene')} title="Your own video, full frame, as a scene of its own after the one the preview is on">
          Add footage scene
        </button>
        <button type="button" className={chip(false)} onClick={() => addLayout()} title="A scene of your own elements, after the one the preview is on">
          Add your scene
        </button>
        {designs.some((d) => d.kind === 'layout') && (
          <select
            value=""
            onChange={(e) => {
              const d = designs.find((x) => String(x.id) === e.target.value);
              if (d) addLayout(d);
            }}
            className="rounded-md border border-slate-700/80 bg-slate-900 px-1.5 py-1 text-xs text-slate-300"
            aria-label="Add a scene from one of your designs"
          >
            <option value="">Scene from a design...</option>
            {designs
              .filter((d) => d.kind === 'layout')
              .map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
          </select>
        )}
        {sceneItems && (
          <button
            type="button"
            className={chip(false)}
            onClick={() => {
              // Back to the template's own scenes; your own scenes stay (at the end), with their elements.
              const mine = sceneItems.filter((x) => x.type === 'layout');
              setSceneItems(mine.length ? [...defaultItems(sceneList), ...mine] : null);
            }}
          >
            Reset scenes
          </button>
        )}
      </div>
      <p className="text-[11px] leading-snug text-slate-500" data-footage-help>
        Your own video can go in two ways: <span className="text-slate-300">a footage scene</span> plays full frame between scenes (here);{' '}
        <span className="text-slate-300">footage in a box</span> plays over the picture, from the moment the preview is on (Elements, Add).
      </p>
      <ol className="space-y-2" aria-label="Scenes">
        {comp.items.map((it, k) => {
          const on = time >= it.start && time < it.start + it.len;
          const sc = it.scene;
          const min = sc ? minLen(sc, timed.script) : 1;
          return (
            <li key={it.uid} className={`rounded-md border p-2 ${on ? 'border-sky-400/50 bg-sky-400/5' : 'border-slate-800'}`}>
              <div className="flex gap-2.5">
                <button type="button" className="h-16 w-9 shrink-0 overflow-hidden rounded bg-black" onClick={() => seek(it.start + 0.01)} aria-label={`Go to scene ${k + 1}`}>
                  {sceneThumbs[it.uid] && <img src={sceneThumbs[it.uid]} alt="" className="h-full w-full object-cover" />}
                </button>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-slate-100" title={sc ? sc.label : it.type === 'clip' ? it.name : it.title}>
                    {k + 1}. {sc ? sc.label : it.type === 'clip' ? `Your footage: ${it.name}` : it.type === 'layout' ? it.name || 'Your scene' : CARD_KINDS[it.kind]}
                  </p>
                  <p className="text-[11px] tabular-nums text-slate-500">
                    {stamp(Math.floor(it.start))} to {stamp(Math.floor(it.start + it.len))}, {it.len.toFixed(1)} s{sc && it.speed !== 1 ? `, ${it.speed > 1 ? 'faster' : 'slower'} than the template` : ''}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    <button type="button" className={smallBtn} onClick={() => moveItem(it.uid, -1)} disabled={k === 0}>
                      Up
                    </button>
                    <button type="button" className={smallBtn} onClick={() => moveItem(it.uid, 1)} disabled={k === comp.items.length - 1}>
                      Down
                    </button>
                    <button type="button" className={smallBtn} onClick={() => copyItem(it.uid)}>
                      Copy
                    </button>
                    <button type="button" className={smallBtn} onClick={() => removeItem(it.uid)} disabled={comp.items.length < 2}>
                      Remove
                    </button>
                    <button type="button" className={smallBtn} onClick={() => playRange(it.start, it.start + it.len)} disabled={recording != null || !!micRec}>
                      Play
                    </button>
                  </div>
                </div>
              </div>
              {it.type === 'clip' && (
                <div className="mt-2 space-y-1.5">
                  {slider('Starts at', it.trimIn || 0, 0, Math.max(0, (it.clipDur || 1) - 0.5), 0.1, (v) => setItem(it.uid, { trimIn: v, trimOut: Math.max(v + 0.5, it.trimOut) }), secShow)}
                  {slider('Ends at', it.trimOut, Math.min((it.trimIn || 0) + 0.5, it.clipDur || 1), it.clipDur || 1, 0.1, (v) => setItem(it.uid, { trimOut: v }), secShow)}
                  {slider('Its sound', it.sound ?? 1, 0, 1.5, 0.05, (v) => setItem(it.uid, { sound: v }), pctShow)}
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="w-12 shrink-0 text-xs text-slate-400">Fit</span>
                    {[
                      ['cover', 'Fill the frame'],
                      ['contain', 'Whole clip'],
                    ].map(([v, l]) => (
                      <button key={v} type="button" className={`${smallBtn} ${(it.fit || 'cover') === v ? 'border-sky-400/70 bg-sky-400/15 text-sky-200' : ''}`} onClick={() => setItem(it.uid, { fit: v })}>
                        {l}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {it.type !== 'clip' && (
              <label className="mt-2 flex items-center gap-2 text-xs text-slate-300">
                <span className="w-12 shrink-0">Length</span>
                <input
                  type="range"
                  min={Math.round(min * 10) / 10}
                  max={sc ? Math.max(Math.round(sc.len * 25) / 10, min + 1) : it.type === 'layout' ? 30 : 8}
                  step="0.1"
                  value={it.len}
                  onChange={(e) => (sc ? setItem(it.uid, { speed: sc.len / Number(e.target.value) }) : setItem(it.uid, { len: Number(e.target.value) }))}
                  className="flex-1 accent-sky-400"
                  aria-label={`Scene ${k + 1} length`}
                />
              </label>
              )}
              {sc && (
                <div className="mt-1.5 flex flex-wrap items-center gap-1">
                  <span className="w-12 shrink-0 text-xs text-slate-400">Camera</span>
                  {CAMERA_MODES.map(([v, l]) => (
                    <button key={v} type="button" className={`${smallBtn} ${(it.cam?.mode || 'auto') === v ? 'border-sky-400/70 bg-sky-400/15 text-sky-200' : ''}`} onClick={() => setSceneCam(it, v)}>
                      {l}
                    </button>
                  ))}
                  <span className="basis-full pl-12 text-[11px] leading-snug text-slate-500" data-cam-help>
                    {CAMERA_HELP[it.cam?.mode || 'auto']}
                  </span>
                </div>
              )}
              {sc && it.cam?.mode === 'adjust' && (
                <div className="mt-1 flex flex-wrap items-center gap-1 pl-12">
                  <button
                    type="button"
                    className={smallBtn}
                    onClick={() => {
                      seek(it.start + it.len / 2);
                      setCamMode(true);
                    }}
                  >
                    Frame it
                  </button>
                  <span className="text-[11px] text-slate-500">Moves and zooms the template&apos;s own camera.</span>
                </div>
              )}
              {sc && it.cam?.mode === 'custom' && (
                <div className="mt-1 space-y-1.5 pl-12" data-cam-move>
                  <div className="flex items-stretch gap-1.5">
                    {[
                      ['start', 'Start view', 'Frame the start', it.start + 0.01],
                      ['end', 'End view', 'Frame the end', it.start + it.len - 0.02],
                    ].map(([key, title, l, at], i) => (
                      <Fragment key={key}>
                        {i === 1 && (
                          <span className="self-center text-xs text-slate-500" aria-hidden="true">
                            to
                          </span>
                        )}
                        <div className={`min-w-0 flex-1 rounded border p-1 ${camMode && camScene?.uid === it.uid && customKey === key ? 'border-sky-400/70 bg-sky-400/10' : 'border-slate-700/80'}`} data-cam-view={key}>
                          <div className="mx-auto mb-1 h-24 max-w-full overflow-hidden rounded-sm bg-slate-800" style={{ aspectRatio: `${vSize[0]} / ${vSize[1]}` }}>
                            {sceneThumbs[`${it.uid}:${key}`] && <img src={sceneThumbs[`${it.uid}:${key}`]} alt={`${title} of scene ${k + 1}`} className="h-full w-full object-cover" />}
                          </div>
                          <button
                            type="button"
                            className={`${smallBtn} w-full ${camMode && camScene?.uid === it.uid && customKey === key ? 'border-sky-400/70 bg-sky-400/15 text-sky-200' : ''}`}
                            onClick={() => {
                              setCamKey(key);
                              seek(at);
                              setCamMode(true);
                            }}
                          >
                            {l}
                          </button>
                        </div>
                      </Fragment>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="text-[11px] text-slate-400">Pace</span>
                    {[
                      ['smooth', 'Smooth'],
                      ['linear', 'Steady'],
                    ].map(([v, l]) => (
                      <button key={v} type="button" className={`${smallBtn} ${(it.cam.ease || 'smooth') === v ? 'border-sky-400/70 bg-sky-400/15 text-sky-200' : ''}`} onClick={() => setItem(it.uid, { cam: { ...it.cam, ease: v } })}>
                        {l}
                      </button>
                    ))}
                    <button
                      type="button"
                      className={smallBtn}
                      onClick={() => {
                        setCamMode(false);
                        playSpan(it.start, it.len);
                      }}
                    >
                      Play the move
                    </button>
                  </div>
                </div>
              )}
              {k > 0 && (
                <div className="mt-1.5 flex flex-wrap items-center gap-1">
                  <span className="w-12 shrink-0 text-xs text-slate-400">Into it</span>
                  {TRANSITIONS.map(([v, l]) => (
                    <button key={v} type="button" className={`${smallBtn} ${it.transition === v ? 'border-sky-400/70 bg-sky-400/15 text-sky-200' : ''}`} onClick={() => setItem(it.uid, { transition: v })}>
                      {l}
                    </button>
                  ))}
                </div>
              )}
              {it.type === 'layout' && (
                <div className="mt-2 space-y-1.5">
                  <div className="flex items-center gap-1.5">
                    <input
                      value={it.name || ''}
                      maxLength={60}
                      onChange={(e) => setItem(it.uid, { name: e.target.value })}
                      placeholder="Scene name"
                      className="min-w-0 flex-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-sm text-slate-100"
                      aria-label={`Scene ${k + 1} name`}
                    />
                    <input type="color" value={/^#[0-9a-f]{6}$/i.test(it.bg || '') ? it.bg : '#0b1220'} onChange={(e) => setItem(it.uid, { bg: e.target.value })} className="h-7 w-9 shrink-0 cursor-pointer rounded border border-slate-700 bg-transparent" aria-label={`Scene ${k + 1} background`} title="Background" />
                  </div>
                  <p className="text-[11px] leading-snug text-slate-500">
                    {cdoc.elements.filter((e) => e.scene === it.uid).length} element(s). Go to it (its picture) to place and animate them: what you add while it is on screen belongs to it.
                  </p>
                </div>
              )}
              {it.type === 'card' && (
                <div className="mt-2 space-y-1.5">
                  <input
                    value={it.title}
                    maxLength={80}
                    onChange={(e) => setItem(it.uid, { title: e.target.value })}
                    placeholder="Title"
                    className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-sm text-slate-100"
                    aria-label={`${CARD_KINDS[it.kind]} title`}
                  />
                  <input
                    value={it.sub}
                    maxLength={100}
                    onChange={(e) => setItem(it.uid, { sub: e.target.value })}
                    placeholder="Second line (optional)"
                    className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-sm text-slate-100"
                    aria-label={`${CARD_KINDS[it.kind]} second line`}
                  />
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <p className="text-[11px] leading-snug text-slate-500">
        Each scene is a part of the template&apos;s own animation and shows exactly its data: moving, repeating or timing a scene never changes what it shows. A scene can&apos;t be shorter than its narration takes to read. Cards are your words on your branding. Your scenes are entirely yours: elements you place and animate.
      </p>
    </div>
  );

  // ---------- Your layers.
  const layerFile = useRef(null);
  useEffect(() => {
    userEls
      .filter((l) => l.type === 'image' && l.asset && !(l.asset in layerImgs))
      .map((l) => ({ mediaId: l.asset }))
      .forEach((l) => {
        setLayerImgs((m) => ({ ...m, [l.mediaId]: null }));
        getMedia(l.mediaId)
          .then((m) => {
            if (!m) return;
            const img = new Image();
            const url = URL.createObjectURL(m.blob);
            img.onload = () => {
              URL.revokeObjectURL(url); // the picture stays decoded in img
              setLayerImgs((all) => ({ ...all, [l.mediaId]: img }));
            };
            img.onerror = () => URL.revokeObjectURL(url);
            img.src = url;
          })
          .catch(() => {});
      });
  }, [userEls]); // eslint-disable-line react-hooks/exhaustive-deps
  // What your media holds in memory, within budgets (budget.js): clip players
  // whose clip is gone let go of their file, and decoded sound and pictures
  // nothing uses now go once their budget is full (they load again from this
  // browser's storage if an undo brings them back).
  useEffect(() => {
    const clipIds = new Set([...(sceneItems || []).filter((x) => x.type === 'clip').map((x) => x.mediaId), ...userEls.filter((x) => x.type === 'clip').map((x) => x.asset)].filter(Boolean));
    for (const [id, v] of clipEls.current)
      if (!clipIds.has(id)) {
        releaseClip(v);
        clipEls.current.delete(id);
      }
    for (const id of clipIds) previewClip(id); // ready before the preview reaches it (an undo can bring one back)
    const soundIds = new Set([audio?.music?.mediaId, audio?.voice?.mediaId, ...(sceneItems || []).filter((it) => it.type === 'clip' && it.sound > 0).map((it) => it.mediaId)].filter(Boolean));
    const dropSound = overBudget(Object.entries(bufs).filter(([, v]) => v?.buffer), { keep: soundIds, budget: AUDIO_BUDGET, sizeOf: (v) => audioBytes(v.buffer) });
    if (dropSound.length)
      setBufs((b) => {
        const next = { ...b };
        for (const id of dropSound) delete next[id];
        return next;
      });
    const imageIds = new Set(userEls.filter((l) => l.type === 'image').map((l) => l.asset));
    const dropImages = overBudget(Object.entries(layerImgs).filter(([, img]) => img), { keep: imageIds, budget: IMAGE_BUDGET, sizeOf: imageBytes });
    if (dropImages.length)
      setLayerImgs((m) => {
        const next = { ...m };
        for (const id of dropImages) delete next[id];
        return next;
      });
  }, [sceneItems, userEls, audio, bufs, layerImgs]); // eslint-disable-line react-hooks/exhaustive-deps
  // "Customize layout": your forecast's graphic broken into editable elements
  // (convert.js), placed as the template draws them in this shape; the data
  // stays bound and the required pieces stay required. Undo puts it back.
  // partsDoc(): the piece as parts (a new composition; nothing is changed), or null when this
  // template can't be taken apart. Remix starts from it too (studio/composition/remix).
  const partsDoc = () => {
    if (!isForecast && video?.parts?.kind === 'post') return postPartsDoc();
    if (!isForecast && video?.parts?.kind === 'briefing') return briefingPartsDoc();
    const doc = fx.getDoc();
    if (!isForecast || !doc) return null;
    const L = graphicLayout('forecast', gFormat);
    const des = forecastDesignation(doc, kit?.brandName || '');
    // Your logo where your brand kit has one; otherwise the name, as the template shows it.
    const parts = forecastParts({ doc, layout: L, style, accent: style.accent || T.accentSolid, backdrop, refs: doc.refs || [], logo: !!T.logo, badgeText: des.sub ? `${des.main} · ${des.sub}` : des.main });
    const cur = compRef.current;
    // Your own elements stay, on top, where they are in this shape.
    const mine = cur.elements.filter((e) => e.type !== 'template').map((e) => ({ ...e, box: boxIn(cur, e, gFormat) }));
    // Every other shape gets the template's own arrangement as its layout
    // (the same parts, in the same order), with its own type scale.
    const variants = {};
    for (const f of Object.keys(FORMATS)) {
      if (f === gFormat) continue;
      const Lf = graphicLayout('forecast', f);
      const pf = forecastParts({ doc, layout: Lf, style, accent: style.accent || T.accentSolid, backdrop, refs: doc.refs || [], logo: !!T.logo, badgeText: des.sub ? `${des.main} · ${des.sub}` : des.main });
      variants[f] = { size: [Lf.fw, Lf.fh], k: Lf.col.s / L.col.s, boxes: Object.fromEntries(parts.map((e, i) => [e.id, pf[i].box])) };
    }
    return { doc: { ...cur, kind: 'forecast', canvas: { ...cur.canvas, format: gFormat, w: L.fw, h: L.fh, background: { type: 'solid', color: style.bg || '#0b1220' } }, variants, elements: [...parts, ...mine] }, message: 'Every part of your forecast is now an element: move, resize or restyle any of them. The legend, designation and times stay required. Undo (Ctrl+Z) puts the template back.' };
  };
  const customizeLayout = () => {
    const next = partsDoc();
    if (!next) return;
    markUser();
    setComp(next.doc);
    compEditor.actions.clear();
    setMessage(next.message);
  };
  // ---------- Your designs and components (designs.js), kept in this browser.
  const saveDesign = async (kind) => {
    const doc = compRef.current;
    const sel = kind === 'component' ? compEditor.state.sel : null;
    const first = sel && doc.elements.find((e) => e.id === sel[0]);
    const name = kind === 'component' ? first?.name || 'My component' : `${activeInfo.label} layout, ${new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
    try {
      await putDesign(designFrom(doc, { name, kind, ids: sel, where: { studio, parts: video?.parts?.kind || null } }));
      await reloadDesigns();
      setMessage(kind === 'component' ? `Saved "${name}" to Elements > Yours.` : `Saved this layout to Elements > Yours. Its data, times and kept values aren't in it: they come fresh each time.`);
    } catch (err) {
      setMessage(err.message);
    }
  };
  // Can this design go on what's open now? (A customized forecast needs a forecast.)
  const designHere = () => ({ studio, parts: video?.parts?.kind || null, templateShown: !!video?.draw && !thumbMode && compRef.current.elements.some((e) => e.type === 'template'), forecast: isForecast && !!fx.doc });
  const fitOf = (d) => designFits(d, designHere());
  const canApply = (d) => fitOf(d).ok;
  const applyMyDesign = (d) => {
    const fit = fitOf(d);
    if (!fit.ok) return setMessage(fit.why);
    const a = applyDesign(d, { offset: d.kind === 'component' ? 24 : 0 });
    if (d.kind === 'component') return addElements(a.elements);
    const cur = compRef.current;
    markUser();
    if (d.overTemplate) {
      // Your elements over this template, as in the design (any elements of yours here now are replaced).
      const tpl = cur.elements.filter((e) => e.type === 'template');
      setComp({ ...cur, elements: [...tpl, ...a.elements], variants: a.variants, canvas: { ...cur.canvas, ...a.canvas, background: cur.canvas.background } });
    } else {
      // A whole layout of its own: it takes the place of what's here. The template stays in the
      // document, hidden under it, so another template can show again later; a statistics
      // template's own layout is replaced, so leaving it takes nothing of yours away.
      const tpl = cur.elements.filter((e) => e.type === 'template').map((e) => ({ ...e, hidden: true }));
      // layoutIds/layoutName/layoutStudio: what the layout brought, so leaving this studio takes it away (QA ST-118).
      setComp({ ...cur, kind: d.templateKind, canvas: a.canvas, variants: a.variants, elements: [...tpl, ...a.elements], layoutOn: template, layoutIds: a.elements.map((e) => e.id), layoutName: d.name, layoutStudio: studio, ...(cur.statsTemplate ? { statsTemplate: { ...cur.statsTemplate, ids: [] } } : {}) });
    }
    compEditor.actions.clear();
    setMessage(`Applied "${d.name}". Its weather values are live, and a forecast's words and times are this forecast's own.`);
  };
  const removeDesign = async (d) => {
    await deleteDesign(d.id);
    reloadDesigns();
  };
  // ---------- Remix (studio/composition/remix): alternatives from rules, drawn by Studio itself.
  const [remixOpen, setRemixOpen] = useState(false);
  // What Remix starts from: the piece's own composition, or (a template not yet taken apart) its parts.
  // The weather each map shows, where Studio knows its bounds (a custom forecast's areas, lines and
  // arrows): Remix frames the map on it. Other maps keep to their own view (views.js weatherExtent).
  const remixExtents = (doc) => {
    const fx = fxNow.current?.doc;
    const b = fx ? geoBounds(fx.features) : null;
    if (!b) return {};
    return Object.fromEntries(doc.elements.filter((e) => e.type === 'map' && (e.map?.layers || []).some((l) => l.forecast)).map((e) => [e.id, b]));
  };
  const remixBase = () => {
    if (thumbMode || !video?.draw) return { doc: null, why: 'Open a graphic, a custom forecast, a statistics piece or an Outbreak Replay to remix it.' };
    // Bound words that read nothing now (no second line): Remix gives them almost no room.
    const withEmpty = (doc) => {
      const was = drawingDoc.current;
      drawingDoc.current = doc;
      try {
        // template, weather: a template's starting points, framed on the weather it shows.
        return { doc, empty: doc.elements.filter((e) => e.type === 'text' && e.source && !e.hidden && boundText(e) === '').map((e) => e.id), extents: remixExtents(doc), template, weather: video?.parts?.extent || (isFrame && replay?.still ? boxWeather(replay.event?.box) : null) };
      } finally {
        drawingDoc.current = was;
      }
    };
    if (templateShown()) {
      const p = video?.parts || isForecast ? partsDoc() : null;
      if (p) return withEmpty(p.doc);
      return { doc: null, why: "This template draws itself as one picture, so Remix can't rearrange it yet. Graphics with Edit full design, custom forecasts, statistics and Outbreak Replay can be remixed." };
    }
    return withEmpty(compRef.current);
  };
  // A video's alternative is shown at a moment of the replay itself (not its opening card).
  const remixTime = (doc) => {
    const pb = doc.replay?.playback;
    if (pb && video && !video.still) return Math.min(durNow.current || 1, (pb.open || 0) + (pb.replay || 0) * 0.6);
    return clock.current || 0;
  };
  // An alternative drawn by Studio's own renderer, with the renderer's report of what it drew
  // (Remix's quality gate reads it: remix/quality.js): { img, report, format }. Drawn 720 px wide:
  // at 360 the type is a few pixels tall and whole-pixel font sizes skew what the gate measures
  // (a 17 px pill read as 11); it's shown at half that, sharp on high-density screens.
  const remixThumb = (doc) => {
    const f = shapeNow.current;
    const [w, h] = doc.canvas.format === f ? [doc.canvas.w, doc.canvas.h] : doc.variants?.[f]?.size || [doc.canvas.w, doc.canvas.h];
    const c = document.createElement('canvas');
    c.width = 720;
    c.height = Math.round((h / w) * 720);
    try {
      const report = drawElements(c.getContext('2d'), remixTime(doc), 'export', null, { doc, maps: remixPanels() });
      return { img: c.toDataURL('image/jpeg', 0.86), report: report || null, format: f };
    } catch {
      return { img: null, report: null, format: f };
    }
  };
  const remixShow = (c) => {
    remixShown.current = c ? { doc: c.doc } : null;
    requestAnimationFrame(() => redrawNow.current?.());
  };
  if ((import.meta.env.DEV || import.meta.env.VITE_E2E) && typeof window !== 'undefined') window.__studio = { ...window.__studio, remixShowDoc: (doc) => remixShow(doc ? { doc } : null), remixThumb: (doc) => remixThumb(doc), remixExtents: () => remixBase().extents }; // the end-to-end tests: any design in the preview
  const closeRemix = () => {
    remixShown.current = null;
    remixMaps.current?.dispose();
    remixMaps.current = null;
    setRemixOpen(false);
    requestAnimationFrame(() => redrawNow.current?.());
  };
  // A starting point (library/starts.js) for this graphic: your words, brand and additions kept.
  // The weather a time frame's starting point frames: every warning it counts (its box).
  const boxWeather = (box) => (Array.isArray(box) ? { w: box[0], s: box[1], e: box[2], n: box[3] } : null);
  // A piece in a starting point, after new data (another day or time frame): the same starting
  // point again, framed on the new warnings. (Skipped if you've moved on to something else.)
  const restart = async (doc, box) => {
    try {
      const { reframeStart } = await import('../studio/composition/library/starts');
      const out = compRef.current === doc ? reframeStart(doc, { weather: boxWeather(box), template }) : null;
      if (out && compRef.current === doc) setComp(out);
    } catch {
      // (The piece keeps its layout; only the map's framing is the old data's.)
    }
  };
  const pickStart = async (design) => {
    const b = remixBase();
    if (!b.doc) return setMessage(b.why || 'Load the graphic first, then pick a starting point.');
    let applyStart;
    try {
      ({ applyStart } = await import('../studio/composition/library/starts'));
    } catch {
      return setMessage("The starting points couldn't load (a lost connection or a new version of the site). Reload the page and try again.");
    }
    const { doc, problems } = applyStart(b.doc, design, { weather: b.weather, template: b.template || template });
    if (!doc) return setMessage(problems[0]?.message || `${design.name} doesn't fit this piece.`);
    useRemix({ doc, label: design.name });
  };
  const useRemix = (c) => {
    remixShown.current = null;
    markUser();
    setComp(c.doc);
    compEditor.actions.clear();
    closeRemix();
    setMessage(`Using "${c.label}". Every part is still yours to edit, and the weather is the same. Undo (Ctrl+Z) puts your piece back as it was.`);
  };
  // A new project with this alternative: this project (saved or not) stays exactly as it is.
  const saveRemixCopy = async (c) => {
    const st = decodeSnapshot(snapNow);
    const img = document.createElement('canvas');
    const f = shapeNow.current;
    const [w, h] = c.doc.canvas.format === f ? [c.doc.canvas.w, c.doc.canvas.h] : c.doc.variants?.[f]?.size || [c.doc.canvas.w, c.doc.canvas.h];
    img.width = 240;
    img.height = Math.round((h / w) * 240);
    drawElements(img.getContext('2d'), remixTime(c.doc), 'export', null, { doc: c.doc, maps: remixPanels() });
    const name = `${project?.name || labelNow} (remix: ${c.label})`.slice(0, 80);
    return putProject({ id: newProjectId(), name, created: Date.now(), updated: Date.now(), template, label: labelNow, state: { ...st, composition: c.doc }, preview: previewOf(img), ...(replay?.provenance ? { provenance: replay.provenance() } : {}) });
  };
  const openRemixCopy = (rec) => {
    closeRemix();
    beforeReplacing(() => openProject(rec).then(() => setMessage(`Opened "${rec.name}". The project you remixed is unchanged.`)), 'open the remixed copy');
  };
  const saveRemixDesign = async (c) => {
    await putDesign(designFrom(c.doc, { name: `${activeInfo.label}: ${c.label}`, kind: 'layout', where: { studio, parts: video?.parts?.kind || null } }));
    await reloadDesigns();
  };
  // A forecast post as parts, in every shape (each as the template lays it out there).
  const postPartsDoc = () => {
    const tp = video.parts;
    const L = graphicLayout('post', gFormat);
    // The template frames its map for each shape: its camera there becomes that shape's map view.
    const camIn = (f) => {
      setGraphicFormat(f);
      try {
        return buildPiece()?.parts?.cam || tp.cam;
      } finally {
        setGraphicFormat(gFormat);
        setFrame('post');
      }
    };
    const view = boxOfCam(tp.cam, L.map);
    const make = (Lf, v) => postParts({ parts: tp, layout: Lf, view: v, style, backdrop, logo: !!T.logo });
    const parts = make(L, view);
    const mapId = parts.find((e) => e.type === 'map').id;
    autoViews.current[mapId] = JSON.stringify(view);
    const variants = {};
    for (const f of Object.keys(FORMATS)) {
      if (f === gFormat) continue;
      const Lf = graphicLayout('post', f);
      const vf = boxOfCam(camIn(f), Lf.map);
      const pf = make(Lf, vf);
      variants[f] = { size: [Lf.fw, Lf.fh], k: Lf.col.s / L.col.s, boxes: Object.fromEntries(parts.map((e, i) => [e.id, pf[i].box])), views: { [mapId]: vf } };
    }
    const cur = compRef.current;
    const mine = cur.elements.filter((e) => e.type !== 'template').map((e) => ({ ...e, box: boxIn(cur, e, gFormat) }));
    return { doc: { ...cur, kind: 'graphic', canvas: { ...cur.canvas, format: gFormat, w: L.fw, h: L.fh, background: { type: 'solid', color: style.bg || '#0b1220' } }, variants, elements: [...parts, ...mine] }, message: 'Every part of this graphic is now an element: move, resize or restyle any of them. Its words, map, legend and facts still follow the data. Undo (Ctrl+Z) puts the template back.' };
  };
  // A briefing as parts, in every shape; its callouts become callout elements on their places.
  const briefingPartsDoc = () => {
    const tp = video.parts;
    const L = graphicLayout('briefing', gFormat);
    const partsIn = (f) => {
      setGraphicFormat(f);
      try {
        return buildPiece()?.parts || tp;
      } finally {
        setGraphicFormat(gFormat);
        setFrame('briefing');
      }
    };
    // The map's view (or each radar panel's), framed as the template frames it in that shape.
    const viewsOf = (pp, Lx, mine) => {
      const shown = (c) => (mine && postView ? adjustCam(c, postView) : c); // your framing, if you framed it
      if (!pp.panes?.length) return boxOfCam(shown(pp.cam), Lx.map);
      const rects = paneRects(Lx.map, pp.panes.length);
      return pp.panes.map((p, i) => boxOfCam(shown(p.cam), rects[i]));
    };
    const view = viewsOf(tp, L, true);
    const common = { parts: tp, base: L, style: { ...style, backdrop }, headerStyle: brief.headerStyle, logo: !!T.logo, title: brief.title || null, subtitle: brief.subtitle || null };
    const parts = briefingParts({ ...common, layout: L, view });
    const mapIds = parts.filter((e) => e.type === 'map').map((e) => e.id);
    if (!Array.isArray(view)) autoViews.current[mapIds[0]] = JSON.stringify(view);
    const variants = {};
    for (const f of Object.keys(FORMATS)) {
      if (f === gFormat) continue;
      const Lf = graphicLayout('briefing', f);
      const vf = viewsOf(partsIn(f), Lf, false);
      const pf = briefingParts({ ...common, layout: Lf, view: vf });
      const vs = Array.isArray(vf) ? vf : [vf];
      variants[f] = { size: [Lf.fw, Lf.fh], k: Lf.col.s / L.col.s, boxes: Object.fromEntries(parts.map((e, i) => [e.id, pf[i].box])), views: Object.fromEntries(mapIds.map((id, i) => [id, vs[i]])) };
    }
    const cur = compRef.current;
    const mine = cur.elements.filter((e) => e.type !== 'template').map((e) => ({ ...e, box: boxIn(cur, e, gFormat) }));
    return { doc: { ...cur, kind: 'graphic', canvas: { ...cur.canvas, format: gFormat, w: L.fw, h: L.fh, background: { type: 'solid', color: style.bg || '#0b1220' } }, variants, elements: [...parts, ...mine] }, message: 'Every part of this briefing is now an element. Callouts keep pointing at their places as the map moves. Undo (Ctrl+Z) puts the template back.' };
  };
  // A library design piece, sized for this canvas, in your accent color.
  // The piece's own key (a template's legend, or a custom forecast's): what a key piece shows again.
  // (A template that draws its own key: its swatches, read the same way; source { template }.)
  const ownKey = () => {
    const el = compRef.current.elements.find((e) => e.type === 'legend' && (e.source?.template || e.source?.forecast) && e.source?.map);
    if (el) return el;
    const tp = !video?.forecast && templateShown() ? video?.parts : null;
    return tp && (tp.kind === 'briefing' || tp.legendItems?.length) ? { source: { template: true } } : null;
  };
  // The one piece selected that Replace can swap (presets.js canBeReplaced), with its members, as shown.
  const replaceable = () => {
    if (selIds.length !== 1) return null;
    const els = compEditor.view();
    const top = els.find((e) => e.id === selIds[0]);
    if (!top) return null;
    const ids = new Set([top.id]);
    for (let grew = true; grew; ) {
      grew = false;
      for (const e of els) if (e.parent && ids.has(e.parent) && !ids.has(e.id)) ids.add(e.id), (grew = true);
    }
    const old = [top, ...els.filter((e) => ids.has(e.id) && e.id !== top.id)];
    return canBeReplaced(old) ? old : null;
  };
  const replacePreset = (id) => {
    const old = replaceable();
    if (!old) return;
    const [w, h] = [canvas.current.width, canvas.current.height];
    const fresh = presetElements(id, { w, h, accent: style.accent || T.accentSolid });
    const planned = replacePlan(old, fresh, { w, h });
    markUser();
    compEditor.actions.replace([old[0].id], adopt(placeNew(planned)));
  };
  // The statistics map a map's parts show (the selected one, else the only or first one).
  const hostMap = () => {
    const els = compRef.current.elements;
    const sel = compEditor.state.sel.map((id) => els.find((e) => e.id === id)).filter(Boolean);
    return sel.find((e) => e.type === 'statmap') || els.find((e) => e.type === 'statmap' && !e.hidden) || null;
  };
  const addPreset = (id) => {
    const needsMap = ['statCountyTable', 'statCountyBanner', 'statCountyCard'].includes(id);
    const map = needsMap ? hostMap() : null;
    if (needsMap && !map) return setMessage("A map's parts are added to a statistics map: add a map first.");
    const els = presetElements(id, { w: canvas.current.width, h: canvas.current.height, accent: style.accent || T.accentSolid, view: fx.doc?.view || null, theme: pieceTheme(compRef.current) || 'broadcast', year: statsApi.finalYear(), map });
    if (id === 'keyCard' || id === 'keyStrip') {
      // Another place for the piece's own key: it reads the same map (its colors are the data's).
      const key = ownKey();
      if (!key) return setMessage('A key piece shows the key of a graphic whose map has one.');
      els.find((e) => e.type === 'legend').source = { ...key.source };
    }
    if (id === 'forecastMap') {
      if (!isForecast || !fx.doc) return setMessage('Your forecast on a map is added from Custom forecasts.');
      // An independent forecast always says what it is and when it's valid: once in the piece, wherever you put them.
      const fw = canvas.current.width;
      const u = fw / 1080;
      const map = els[0];
      // (A custom forecast template already prints both, protected, over everything.)
      const have = (t) => !!video?.forecast || compRef.current.elements.some((e) => e.type === t && e.source?.forecast);
      if (!have('designation')) els.push(newElement('designation', { name: 'Independent forecast', source: { forecast: true }, box: { x: map.box.x, y: Math.max(10 * u, map.box.y - 52 * u), w: map.box.w, h: 44 * u }, style: { size: 24 * u, weight: 800, color: '#ffffff', fill: 'rgba(8,12,22,0.9)', align: 'center', padding: 10 * u, radius: 22 * u, fit: 'shrink' } }));
      if (!have('validity')) els.push(newElement('validity', { name: 'Forecast times', source: { forecast: true }, box: { x: map.box.x, y: Math.min(canvas.current.height - 46 * u, els[2].box.y + els[2].box.h + 8 * u), w: map.box.w, h: 40 * u }, style: { size: 20 * u, weight: 600, color: '#fbbf24', fill: 'rgba(8,12,22,0.85)', align: 'center', padding: 8 * u, radius: 10 * u, fit: 'shrink' } }));
    }
    addElements(els);
    setSheet(null); // (it comes selected: the panel shows just its settings)
  };
  // A picture or clip already in this project, added again.
  const reuseAsset = (a) => {
    const prev = userEls.find((e) => e.asset === a.id);
    if (!prev) return;
    const b = boxIn(compRef.current, prev, shapeNow.current);
    addElements([{ ...newElement(prev.type, { name: prev.name, asset: a.id, clipDur: prev.clipDur, trimIn: 0, box: { ...b, x: b.x + 30, y: b.y + 30 }, style: prev.style }), time: prev.time || null }]);
  };
  // ---------- The media library (every file in this browser).
  const [mediaList, setMediaList] = useState(null);
  const loadMedia = () => listMedia().then(setMediaList).catch(() => setMediaList([]));
  const addLibraryFile = async (m) => {
    const rec = await getMedia(m.id);
    if (!rec?.blob) return setMessage('That file is no longer here.');
    const fw = canvas.current.width;
    const fh = canvas.current.height;
    const url = URL.createObjectURL(rec.blob);
    try {
      if (m.type.startsWith('image/')) {
        const img = await new Promise((res, rej) => {
          const i = new Image();
          i.onload = () => res(i);
          i.onerror = () => rej(new Error("That picture couldn't be read."));
          i.src = url;
        });
        setLayerImgs((all) => ({ ...all, [m.id]: img }));
        const k = Math.min((fw * 0.4) / img.naturalWidth, (fh * 0.6) / img.naturalHeight);
        const w = Math.round(img.naturalWidth * k);
        const h = Math.round(img.naturalHeight * k);
        addElements([newElement('image', { name: m.name, asset: m.id, box: { x: Math.round((fw - w) / 2), y: Math.round((fh - h) / 2), w, h }, style: { fit: 'cover' } })]);
      } else if (m.type.startsWith('video/')) {
        const meta = await new Promise((res) => {
          const v = document.createElement('video');
          v.preload = 'metadata';
          v.muted = true;
          v.onloadedmetadata = () => res({ dur: v.duration, w: v.videoWidth, h: v.videoHeight });
          v.onerror = () => res(null);
          v.src = url;
        });
        if (!meta?.w) return setMessage("This browser can't play that video.");
        const w = Math.round(fw * 0.42);
        const from = Math.round(time * 10) / 10;
        addElements([newElement('clip', { name: m.name, asset: m.id, clipDur: meta.dur, trimIn: 0, box: { x: Math.round(fw * 0.52), y: Math.round(fh * 0.32), w, h: Math.round((w * meta.h) / meta.w) }, time: { from, to: Math.round(Math.min(duration, from + meta.dur) * 10) / 10 } })]);
      }
    } catch (err) {
      setMessage(err.message);
    } finally {
      URL.revokeObjectURL(url);
    }
  };
  const renameFile = (m, name) => renameMedia(m.id, name).then(loadMedia).catch((err) => setMessage(err.message));
  const deleteFile = async (m) => {
    const why = await deleteMediaSafely(m.id, openMedia.has(m.id));
    await loadMedia();
    return why;
  };
  // ---------- Other Studio tabs: the files this tab's work uses, so their cleanup and Delete leave them alone.
  useEffect(() => startInUse(), []);
  // Kept versions of products no saved work uses any more (and this tab's don't count as unused).
  useEffect(() => {
    sweepSnapshots(new Set(compRef.current.elements.flatMap((e) => (e.map?.layers || []).map((l) => l.pin)).filter(Boolean))).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // The files the open piece uses (mediaRefs.js: the same list as a saved project's).
  const openMedia = useMemo(() => mediaRefsOf({ composition: cdoc, media: audio, words: { thumb, edits: { scenes: sceneItems } } }), [cdoc, audio, sceneItems, thumb]);
  useEffect(() => {
    publishInUse([...openMedia, ...cdoc.elements.flatMap((e) => (e.map?.layers || []).map((l) => l.pin))]); // and kept product versions
  }, [openMedia, cdoc]);
  // ---------- Your brand on what's selected: its font, text color and accent.
  const brandPalette = kit ? [...new Set([kit.colors?.primary, kit.colors?.accent, kit.style?.accent, kit.style?.title, kit.style?.text, kit.style?.bg].filter((c) => /^#[0-9a-f]{6}$/i.test(c || '')).map((c) => c.toLowerCase()))] : [];
  const applyBrand = (sel) => {
    if (!kit) return setMessage('Pick a brand kit first (Brand kit, in the panel).');
    const accent = kit.style?.accent || kit.colors?.accent || T.accentSolid;
    const font = kit.font ? kitFontId(kit) : kit.style?.font || null;
    const patches = {};
    for (const e of sel) {
      if (e.type === 'text' || e.type === 'value') patches[e.id] = { style: { ...(font ? { font } : {}), color: e.type === 'value' ? accent : kit.style?.title || '#ffffff' } };
      else if (e.type === 'rect' || e.type === 'ellipse') patches[e.id] = { style: { stroke: accent } };
      else if (e.type === 'line') patches[e.id] = { style: { stroke: accent } };
      else if (e.type === 'callout') patches[e.id] = { style: { accent } };
      else if (isStat(e)) patches[e.id] = { style: { ...(font ? { font, titleFont: font } : {}), accent } };
      else if (isStatLegend(e) && font) patches[e.id] = { style: { font } };
    }
    if (!Object.keys(patches).length) return;
    markUser();
    compEditor.actions.select(sel.map((e) => e.id));
    setComp(applyCommand(compRef.current, { type: 'updateMany', patches }));
  };
  const projectAssets = [...new Map(userEls.filter((e) => (e.type === 'image' || e.type === 'clip') && e.asset).map((e) => [e.asset, { id: e.asset, kind: e.type === 'clip' ? 'video' : 'image', name: e.name }])).values()];
  // The element menu (right-click or long-press on the canvas).
  const menuItems = () => {
    const A = compEditor.actions;
    const n = selIds.length;
    const one = n === 1 ? compRef.current.elements.find((e) => e.id === selIds[0]) : null;
    return [
      { label: 'Duplicate', hint: 'Ctrl+D', run: A.duplicate, disabled: !n },
      { label: 'Copy', hint: 'Ctrl+C', run: A.copy, disabled: !n },
      { label: 'Paste', hint: 'Ctrl+V', run: A.paste, disabled: !clipboard.current },
      'sep',
      { label: 'Group', hint: 'Ctrl+G', run: A.group, disabled: n < 2 },
      { label: 'Ungroup', hint: 'Ctrl+Shift+G', run: A.ungroup, disabled: one?.type !== 'group' },
      'sep',
      { label: 'Bring to front', hint: 'Ctrl+Shift+]', run: () => A.order('front'), disabled: !n },
      { label: 'Bring forward', hint: 'Ctrl+]', run: () => A.order('forward'), disabled: !n },
      { label: 'Send backward', hint: 'Ctrl+[', run: () => A.order('backward'), disabled: !n },
      { label: 'Send to back', hint: 'Ctrl+Shift+[', run: () => A.order('back'), disabled: !n },
      'sep',
      { label: 'Center on the canvas', run: () => (A.align('hcenter', true), A.align('vmiddle', true)), disabled: !n },
      { label: one?.locked ? 'Unlock' : 'Lock', run: () => A.lock(!one?.locked), disabled: !one },
      { label: 'Delete', hint: 'Del', run: A.remove, disabled: !n, danger: true },
    ];
  };
  const onContextMenu = (e) => {
    const p = canvasPoint(e);
    const hit = hitTest(compEditor.view(), p, { tol: 6 });
    if (!hit && !selIds.length) return; // the browser's own menu on an empty spot
    e.preventDefault();
    if (hit && !selIds.includes(hit.id)) {
      let top = hit;
      while (top.parent) top = compRef.current.elements.find((x) => x.id === top.parent) || { parent: null, id: top.id };
      compEditor.actions.select([top.id]);
    }
    setMenu({ x: e.clientX, y: e.clientY });
  };
  // Dragging a panel's edge changes its width (remembered).
  const dragPanel = (side) => (e) => {
    e.preventDefault();
    const x0 = e.clientX;
    const w0 = panels[side];
    const move = (ev) => setPanels({ [side]: Math.max(side === 'left' ? 200 : 300, Math.min(side === 'left' ? 420 : 560, w0 + (side === 'left' ? ev.clientX - x0 : x0 - ev.clientX))) });
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  // A new element in the middle of what you see, in your accent color.
  const addLayer = (type) => {
    const fw = canvas.current.width;
    const fh = canvas.current.height;
    const accent = style.accent || T.accentSolid;
    const mid = (w, h) => ({ x: Math.round(fw / 2 - w / 2), y: Math.round(fh / 2 - h / 2), w, h });
    const el =
      type === 'text'
        ? newElement('text', { box: mid(Math.round(fw * 0.6), 150), text: 'Your text', style: { size: 64, weight: 800 } })
        : type === 'box'
          ? newElement('rect', { box: mid(Math.round(fw * 0.4), 180), style: { stroke: accent } })
          : type === 'circle'
            ? newElement('ellipse', { box: mid(260, 260), style: { stroke: accent } })
            : newElement('line', { box: mid(Math.round(fw * 0.3), 0), points: [[0, 0], [1, 0]], style: { stroke: accent, strokeW: 12, head: 'arrow' } });
    addElements([el]);
  };
  const pickLayerImage = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/^image\//.test(file.type)) return setMessage('Pick an image file (PNG, JPG or WebP).');
    if (file.size > 20e6) return setMessage('That image is over 20 MB.');
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = async () => {
      URL.revokeObjectURL(url); // the picture stays decoded in img
      try {
        const id = await putMedia(file, file.name);
        setLayerImgs((m) => ({ ...m, [id]: img }));
        const fw = canvas.current.width;
        const fh = canvas.current.height;
        // 40% of the width, at most 60% of the height, in the picture's own shape.
        const k = Math.min((fw * 0.4) / img.naturalWidth, (fh * 0.6) / img.naturalHeight);
        const w = Math.round(img.naturalWidth * k);
        const h = Math.round(img.naturalHeight * k);
        addElements([newElement('image', { name: file.name, asset: id, box: { x: Math.round((fw - w) / 2), y: Math.round((fh - h) / 2), w, h }, style: { fit: 'cover' } })]);
      } catch (err) {
        setMessage(err.message);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setMessage("That image couldn't be read.");
    };
    img.src = url;
  };
  // Where your elements are measured when older projects come in (migrate.js):
  // each shape's frame and the template's map area in it.
  const compEnv = () => ({
    groupOf: (id) => TEMPLATES.find((x) => x.id === id)?.group || 'content',
    areasFor: (kind, format, snap) => {
      const [fw, fh] = FORMATS[format].size;
      const tpl = TEMPLATES.find((x) => x.id === snap.template);
      if (kind === 'video') return { frame: { x: 0, y: 0, w: fw, h: fh }, map: videoLayout(format, tpl?.uses === 'yoy').map };
      const frameKind = kind === 'forecast' ? 'forecast' : tpl?.briefing ? 'briefing' : 'post';
      return { frame: { x: 0, y: 0, w: fw, h: fh }, map: graphicLayout(frameKind, format).map };
    },
  });
  const ELEMENT_BUTTONS = [
    ['text', 'Text'],
    ['box', 'Box'],
    ['circle', 'Circle'],
    ['arrow', 'Arrow'],
  ];
  // Why adding isn't possible right now, in words (instead of greyed-out buttons with no reason).
  const addBlocked = !video?.draw ? (data.status === 'loading' || (video && !video.error && !imageryReady) ? 'Elements can be added once the piece has loaded.' : 'Elements can be added once there is a piece to add them to.') : null;
  const fontChoices = useMemo(() => [...FONTS.map((f) => ({ id: f.id, label: f.label })), ...kits.filter((k) => k.font).map((k) => ({ id: kitFontId(k), label: `${k.kitName} font` }))], [kits]);
  const addBar = (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs text-slate-400">Add</span>
        {ELEMENT_BUTTONS.map(([ty, label]) => (
          <button key={ty} type="button" className={chip(false)} onClick={() => addLayer(ty)} disabled={!!addBlocked}>
            {label}
          </button>
        ))}
        <button type="button" className={chip(false)} onClick={() => layerFile.current?.click()} disabled={!!addBlocked}>
          Image
        </button>
        {isVideo && (
          <button type="button" className={chip(false)} onClick={() => addClip('layer')} disabled={!!addBlocked} title="Your own video in a box over the picture, from the moment the preview is on (a footage scene, full frame, is in Scenes)">
            Footage in a box
          </button>
        )}
        <input ref={layerFile} type="file" accept="image/png,image/jpeg,image/webp" onChange={pickLayerImage} className="hidden" aria-label="Layer image" />
      </div>
      {addBlocked && <p className="text-[11px] text-slate-500">{addBlocked}</p>}
      {!addBlocked && isForecast && fx.tool !== 'select' && userEls.length > 0 && (
        <p className="text-[11px] text-amber-200">
          To move or resize an element, pick the Select tool first (V). Your drawing tool is on.
        </p>
      )}
    </div>
  );
  // What has to be fixed before saving (each opens its element). Shown with the template's settings
  // and while editing an element, so picking a problem never hides the list.
  // One list for everything that reads "ready" or "not ready": the export runs
  // the same checks (plus contrast, measured on the frame it saves).
  const saveIssues = video?.draw && !thumbMode ? frameIssues(false) : []; // (only what's still loading: saving waits for it)
  // What the data says before saving (a value or records that can't be had, said, never blocking).
  const dataNotes = video?.draw && !thumbMode ? dataIssues() : [];
  const dataLoading = saveIssues.some((p) => p.loading); // the Save button says so before it's pressed
  // A customized forecast's reference layers are its maps' (what the image has): the
  // forecast's reference controls show and set those, on every map with the forecast on
  // it, so they can never read Off while a map still shows one (QA ST-117).
  const fcMaps = isForecast && !templateShown() ? cdoc.elements.filter((e) => e.type === 'map' && (e.map.layers || []).some((l) => l.forecast)) : null;
  const fcRefLayout = fcMaps && {
    maps: fcMaps.map((m) => ({ id: m.id, name: m.name || 'Map', locked: !!m.locked, refs: (m.map.layers || []).filter((l) => l.ref).map((l) => ({ id: l.ref, opacity: l.opacity })) })),
    set: (refId, on, opacity) => {
      markUser();
      const patches = {};
      for (const m of fcMaps) {
        if (m.locked) continue; // (a locked map stays as it is)
        const layers = m.map.layers || [];
        const has = layers.some((l) => l.ref === refId);
        if (on && !has) patches[m.id] = { map: { ...m.map, layers: [...layers, { ref: refId, opacity }] } };
        else if (!on && has) patches[m.id] = { map: { ...m.map, layers: layers.filter((l) => l.ref !== refId) } };
        else if (on && has && opacity != null) patches[m.id] = { map: { ...m.map, layers: layers.map((l) => (l.ref === refId ? { ...l, opacity } : l)) } };
      }
      if (Object.keys(patches).length) setComp(applyCommand(compRef.current, { type: 'updateMany', patches }));
    },
  };
  const fcRefsOn = fx.doc ? (fcRefLayout ? new Set(fcRefLayout.maps.flatMap((m) => m.refs.map((r) => r.id))).size : fx.doc.refs.filter((r) => r.on).length) : 0;
  // Official products that won't be in the file, said before Save is pressed (QA ST-117): one that
  // couldn't load (Save asks whether to leave it out or try again), and one with nothing to draw today.
  // What could mislead in the saved piece (L7: composition/advice.js): said here, never a block.
  const advice = (() => {
    if (!video?.draw || thumbMode) return [];
    const tp = video?.parts;
    // (A template's map whose piece has a key. Forecast highs print each city's value on its dot: no key needed.)
    const keyed = template !== 'pTemps' && ((tp?.legend || []).length > 0 || (tp?.legendItems || []).length > 0);
    return exportAdvice(cdoc, {
      // The words each part draws: a template's legend part also draws its fact lines (times among them).
      wordsOf: (el) => {
        if (el.type === 'legend' && el.source?.template) return factsOf(tp).join(' ');
        return el.type === 'validity' || el.type === 'designation' || el.source ? boundText(el) : null;
      },
      mapNeedsKey: (m) => (m.map?.layers || []).some((l) => l.forecast || (l.ref && l.ref !== 'satellite') || (l.template && keyed)),
      // A warning's radar panes are drawn with their scan time on each.
      mapSaysWhen: (m) => (m.map?.layers || []).some((l) => l.template) && (tp?.panes || []).length > 0,
    });
  })();
  const refNotes = (() => {
    if (!video?.draw || thumbMode) return [];
    const out = failedLabels().map((x) => `Couldn't load ${x} Saving will ask whether to leave it out or try again.`);
    if (isForecast && fx.doc && templateShown())
      for (const r of fx.doc.refs.filter((x) => x.on && x.inExport !== false)) {
        const d = fx.refData.find((x) => x.id === r.id);
        if (d?.empty) out.push(`Not in the image: ${referenceOf(r.id)?.label || r.id}. ${d.empty}`);
      }
    for (const el of compRef.current.elements.filter((e) => e.type === 'map' && !e.hidden)) for (const p of panelProducts(el).filter((x) => x.status === 'empty')) out.push(`Not in the image: ${p.label} (${el.name || 'map'}). ${p.why}`);
    // (A hidden or deleted credit is yours to choose, and isn't remarked on: owner, 2026-12-08.)
    return out;
  })();
  const issuesList =
    video?.draw &&
    !thumbMode &&
    (() => {
      const issues = dataNotes;
      return issues.length ? (
        <ul className="space-y-1 rounded-md bg-amber-400/10 px-2 py-1.5 text-[11px] leading-snug text-amber-200" role="status" aria-label="Before saving">
          {issues.map((p) => (
            <li key={p.id + p.message}>
              <button type="button" className={`text-left hover:underline ${selIds.includes(p.id) ? 'font-semibold text-amber-100' : ''}`} onClick={() => compEditor.actions.select([p.id])}>
                {p.message}
              </button>
            </li>
          ))}
        </ul>
      ) : null;
    })();
  const layerControls = (
    <div className="space-y-3">
      {addBar}
      {issuesList}
      {userEls.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className={chip(false)} onClick={() => saveDesign('layout')} title="Keep this arrangement to apply to other pieces (Elements > Yours)">
            Save layout as my design
          </button>
        </div>
      )}
      <LayerList editor={compEditor} doc={cdoc} selIds={selIds} />
      <p className="text-[11px] leading-snug text-slate-500">
        Click an element to edit it: its settings open here on their own (Shift adds to the selection). Drag to move it (it snaps to the middle, the edges and other elements; hold Alt to place it freely), drag a handle to resize or the round handle to rotate. Drag on an empty spot to select several. Arrow keys nudge, Ctrl+D duplicates, Ctrl+G groups, Delete removes. The template&apos;s map and data underneath stay locked.
      </p>
    </div>
  );

  // ---------- The panel while elements are selected: only their settings (another element
  // swaps them; Done or an empty spot on the canvas goes back to the template's settings).
  const editing = selIds.length > 0 && !!video?.draw && !thumbMode;
  const selEls = editing ? selIds.map((id) => compEditor.view(cdoc).find((e) => e.id === id)).filter(Boolean) : [];
  const oneEl = selEls.length === 1 ? selEls[0] : null;
  const bound = oneEl?.source?.template;
  const tpl = video?.parts;
  // The words an element shows, where they're set: a title's wording, the facts.
  const elementWords =
    tpl && (bound === 'title' || bound === 'subtitle') ? (
      <div className="space-y-1.5 rounded-lg border border-slate-800 p-2.5" aria-label="Words">
        <input
          value={brief.title}
          onChange={(e) => setBrief((b) => ({ ...b, title: e.target.value }))}
          maxLength={80}
          placeholder={video.defaults?.title || tpl.title}
          className="w-full rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm text-slate-100"
          aria-label="Title"
        />
        <input
          value={brief.subtitle}
          onChange={(e) => setBrief((b) => ({ ...b, subtitle: e.target.value }))}
          maxLength={90}
          placeholder={video.defaults?.subtitle || tpl.subtitle || 'Second line'}
          className="w-full rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm text-slate-100"
          aria-label="Second line"
        />
        <p className="text-[11px] text-slate-500">Leave empty for the template&apos;s own words, which follow the data.</p>
      </div>
    ) : tpl && (bound === 'fact' || (oneEl?.type === 'legend' && oneEl.source?.template && tpl.kind === 'briefing')) ? (
      <div className="rounded-lg border border-slate-800 p-2.5">{factsBox(tpl, tpl.kind === 'post' ? `Up to ${factRoom(tpl.factLines)} ${factRoom(tpl.factLines) === 1 ? 'line shows' : 'lines show'}; more are left out.` : '')}</div>
    ) : null;
  const elementPanel = editing && (
    <div className="space-y-3 px-4 py-3" aria-label="Edit element">
      <div className="flex items-center gap-2">
        {/* (Phones: the sheet's own title says "Edit element".) */}
        <p className={`min-w-0 flex-1 truncate text-base font-semibold text-white ${selEls.length > 1 ? '' : 'hidden lg:block'}`}>{selEls.length > 1 ? `${selEls.length} elements` : 'Edit element'}</p>
        <button type="button" className={`${chip(layersPinned)} ml-auto`} onClick={() => setLayersPinned(!layersPinned)} aria-pressed={layersPinned} title="Keep the list of elements here while you edit, to pick overlapping ones" data-layers-pin>
          {layersPinned ? 'Hide layers' : 'Layers'}
        </button>
        <button type="button" className={chip(false)} onClick={() => compEditor.actions.select([])} title="Back to the template's settings">
          Done
        </button>
      </div>
      {layersPinned && (
        <div className="max-h-56 overflow-y-auto rounded-lg border border-slate-800 p-1.5" data-layers-pinned>
          <LayerList editor={compEditor} doc={cdoc} selIds={selIds} follow />
        </div>
      )}
      {issuesList}
      {elementWords}
      <PaletteContext.Provider value={brandPalette}>
        <Inspector editor={compEditor} doc={cdoc} format={shapeNow.current} selIds={selIds} overflow={compReport.current.overflow} clipped={compReport.current.clipped || []} fonts={fontChoices} duration={duration} isVideo={isVideo} map={mapApi} data={dataApi} stats={statsApi} onBrand={kit ? applyBrand : null} motion={isVideo ? motionApi : null} />
      </PaletteContext.Provider>
      <div className="flex flex-wrap gap-1.5">
        <button type="button" className={chip(false)} onClick={() => saveDesign('component')} title="Keep the selected element or group to reuse (Elements > Yours)">
          Save selection as a component
        </button>
        {userEls.length > 0 && (
          <button type="button" className={chip(false)} onClick={() => saveDesign('layout')} title="Keep this arrangement to apply to other pieces (Elements > Yours)">
            Save layout as my design
          </button>
        )}
      </div>
      <p className="text-[11px] leading-snug text-slate-500">Click another element to edit it instead, or an empty spot (or Done) for the template&apos;s settings.</p>
    </div>
  );

  const styleControls = (
    <div className="space-y-2.5">
      {cdoc.elements.length > 0 && !templateShown() && (
        <p className="text-[11px] leading-snug text-slate-500">Changes every element with text at once. To change just one, click it on the picture.</p>
      )}
      <div className="flex flex-wrap gap-1.5">
        {[...FONTS, ...(kit?.font ? [kitFontDef(kit)] : [])].map((f) => (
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
  );

  // ---------- Several at once: this video in other shapes; this graphic in
  // every shape; today's forecast graphics. Each piece is loaded and made in
  // turn, exactly as if you'd picked it; anything that can't be made (no data
  // today) is skipped and named. What you had on screen comes back after.
  const live = useRef({});
  live.current = { video, fontReady, status: data.status, error: data.error || video?.error, makeVideo, makeImage, template, format, gFormat, postDay, thumbMode };
  const [batch, setBatch] = useState(null); // { text } while working
  const [moreShapes, setMoreShapes] = useState([]);
  const waitForPiece = (prev) =>
    new Promise((res) => {
      const t0 = Date.now();
      let began = false;
      const tick = () => {
        const s = live.current;
        if (s.status === 'loading' || s.video !== prev) began = true;
        if (began && s.status === 'error') return res({ error: s.error || "It couldn't be loaded." });
        if (began && s.video && s.video !== prev && s.video.error) return res({ error: s.video.error });
        if (s.video && s.video !== prev && s.video.draw && readyVideo.current === s.video && s.fontReady && s.status === 'ok') return setTimeout(() => res({ ok: true }), 600);
        if (Date.now() - t0 > 150000) return res({ error: 'It took too long to load.' });
        setTimeout(tick, 300);
      };
      setTimeout(tick, 300);
    });
  // Several files: phones share them together (on a fresh tap); computers download each (graphics: one zip).
  // -> what to tell you.
  const handOver = async (files, zipName, kind) => {
    if (!files.length) return `No ${kind.toLowerCase()} could be made.`;
    if (shareToSave()) {
      setReady({ files, zipName, kind });
      return `${files.length} ${kind.toLowerCase()} ready. Tap "Save to phone".`;
    }
    if (zipName && !isPhone()) return saveAll(files, zipName);
    files.forEach((f, i) => setTimeout(() => saveFile(f.blob, f.name), i * 600));
    return isPhone() ? savedMessage(`${files.length} ${kind.toLowerCase()}`) : `${files.length} ${kind.toLowerCase()} saved to your downloads folder.`;
  };
  // Several files in turn. The editor is locked while they're made (nothing can
  // change between them) and the batch can be cancelled; at the end, what was
  // made and what was skipped, and why.
  const runBatch = async (steps, make, zipName, kind) => {
    stop();
    setMessage(null);
    cancelExport.current = false;
    const files = [];
    const skipped = [];
    let cancelled = false;
    const restore = { template, format, gFormat, thumbMode };
    try {
      for (let i = 0; i < steps.length; i++) {
        if (cancelExport.current) {
          cancelled = true;
          break;
        }
        setBatch({ text: `Making ${steps[i].label} (${i + 1} of ${steps.length})...`, done: i, of: steps.length });
        const prev = live.current.video;
        // Already on screen: made as it is (nothing to load).
        const L = live.current;
        const st = steps[i].same(L) && L.video?.draw ? { ok: true } : (steps[i].go(), await waitForPiece(prev));
        if (st.error) {
          skipped.push(`${steps[i].label}: ${st.error}`);
          continue;
        }
        if (make === 'video') setRecording(0);
        try {
          files.push(await (make === 'video' ? live.current.makeVideo() : live.current.makeImage()));
        } catch (err) {
          if (err.message === 'Cancelled.') {
            cancelled = true;
            break;
          }
          skipped.push(`${steps[i].label}: ${err.message}`);
        } finally {
          setRecording(null);
        }
      }
    } finally {
      setBatch(null);
      setTemplateState(restore.template);
      setFormatState(restore.format);
      setGFormatState(restore.gFormat);
      setThumbMode(restore.thumbMode);
      setTime(0);
    }
    if (cancelled) return setMessage(`Cancelled. Nothing was saved (${files.length} of ${steps.length} had been made).`);
    const said = await handOver(files, zipName, kind);
    setMessage(`${said} ${files.length} of ${steps.length} made.${skipped.length ? ` Skipped: ${skipped.map((x) => x.replace(/\.$/, '')).join('; ')}.` : ''}`);
  };
  const otherShapes = Object.keys(FORMATS).filter((f) => f !== format);
  const makeShapes = () =>
    runBatch(
      moreShapes.filter((f) => f !== format).map((f) => ({ label: FORMATS[f].label, same: (L) => L.format === f, go: () => setFormatState(f) })),
      'video',
      null,
      'Videos'
    );
  const makeAllGraphicShapes = async () =>
    (await askAboutRefs()) === 'cancel' ? setMessage('Not saved.') :
    runBatch(
      ['4x5', '1x1', '9x16', '16x9'].map((f) => ({ label: FORMATS[f].label, same: (L) => L.gFormat === f, go: () => setGFormatState(f) })),
      'image',
      `${video?.fileBase || 'graphic'}-every-shape.zip`,
      'Images'
    );
  const FORECAST_SET = [
    ['pSevere', 'Severe risk'],
    ['pRain', 'Rain totals'],
    ['pFlood', 'Flooding rain risk'],
    ['pSnow', 'Snow and ice chances'],
    ['pTemps', 'Highs and lows'],
  ];
  const makeForecastSet = () => {
    setPostDay(1); // today's (where a graphic has days)
    runBatch(
      FORECAST_SET.map(([id, l]) => ({ label: l, same: (L) => L.template === id && L.postDay === 1 && !L.thumbMode, go: () => setTemplateState(id) })),
      'image',
      `forecast-graphics-${new Date().toLocaleDateString('en-CA')}${gFormat !== '4x5' ? `-${gFormat}` : ''}.zip`,
      'Images'
    );
  };
  const batchBlock = !thumbMode && video?.draw && (
    <div className="space-y-1.5 border-t border-slate-800 pt-2">
      {isVideo && (
        <div className="space-y-1.5">
          <span className="text-xs text-slate-400">Also make this video as</span>
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-300">
            {otherShapes.map((f) => (
              <label key={f} className="flex items-center gap-1.5">
                <input type="checkbox" checked={moreShapes.includes(f)} onChange={(e) => setMoreShapes((l) => (e.target.checked ? [...l, f] : l.filter((x) => x !== f)))} />
                {FORMATS[f].label}
              </label>
            ))}
          </div>
          {moreShapes.some((f) => f !== format) && (
            <button type="button" className={chip(false)} onClick={makeShapes} disabled={!!batch || recording != null}>
              Make {moreShapes.filter((f) => f !== format).length === 1 ? 'it' : 'them'}
            </button>
          )}
        </div>
      )}
      {video?.still && (
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className={chip(false)} onClick={makeAllGraphicShapes} disabled={!!batch || fcBlocked} title="Portrait, square, story and landscape, in one zip">
            This graphic in every shape
          </button>
          {!isForecast && (
            <button type="button" className={chip(false)} onClick={makeForecastSet} disabled={!!batch} title="Severe risk, rain, flooding rain, snow and ice, highs and lows for today, in this shape">
              Today&apos;s forecast set
            </button>
          )}
        </div>
      )}
    </div>
  );

  const primary = 'w-full rounded-lg ws-spectrum px-4 py-2.5 font-semibold text-slate-950 disabled:opacity-60';
  const exportBlock = (
    <div className="space-y-2">
      {isForecast && fx.doc && <ForecastChecklist problems={{ errors: [], warnings: [...new Set([...fx.problems.warnings, ...dataNotes.map((p) => p.message), ...refNotes, ...advice.map((p) => p.message)])] }} />}
      {!isForecast && advice.length > 0 && (
        <ul className="space-y-1 rounded-md bg-amber-400/10 px-2 py-1.5 text-xs leading-snug text-amber-200" role="status" aria-label="Check before sharing">
          {advice.map((p) => (
            <li key={p.kind + p.id} data-advice={p.kind}>
              <button type="button" className="text-left hover:underline" onClick={() => compEditor.actions.select([p.id])} title="Select it">
                {p.message}
              </button>
            </li>
          ))}
          <li className="text-[11px] text-amber-200/70">Saving still works; these are for you to decide.</li>
        </ul>
      )}
      {!isForecast && refNotes.length > 0 && (
        <div className="space-y-1" role="status" aria-label="Not in the saved file">
          {refNotes.map((n) => (
            <p key={n} className="text-xs leading-snug text-amber-200">
              {n}
            </p>
          ))}
        </div>
      )}
      {!isForecast && saveIssues.length > 0 && (
        <p className="text-xs leading-snug text-amber-200" role="status" aria-label="Not ready to save">
          {saveIssues[0].message}
          {saveIssues.length > 1 ? ` (${saveIssues.length - 1} more loading)` : ''}
        </p>
      )}
      {video?.draw && video.still && (
        <label className="flex items-center gap-2 text-xs text-slate-300">
          <span className="text-slate-400">Save as</span>
          <select value={typeNow()} onChange={(e) => setImageType(e.target.value)} className="min-w-0 flex-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs" aria-label="Image file type">
            <option value="png">PNG (sharpest)</option>
            <option value="jpeg">JPEG (smaller file)</option>
            <option value="transparent" disabled={!canTransparent()}>
              PNG, transparent background{canTransparent() ? '' : ' (after Edit full design)'}
            </option>
          </select>
        </label>
      )}
      {video?.draw && video.still && (
        <label className="flex items-center gap-2 text-xs text-slate-300">
          <span className="text-slate-400">Size</span>
          <select value={scaleNow()} onChange={(e) => setImageScale(Number(e.target.value))} className="min-w-0 flex-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs" aria-label="Image size">
            <option value={1}>
              Standard, {gSize[0]} × {gSize[1]}
            </option>
            <option value={2} disabled={!canLarge()}>
              Large, {gSize[0] * 2} × {gSize[1] * 2}{canLarge() ? ' (print, big screens)' : ' (too big for this shape)'}
            </option>
          </select>
        </label>
      )}
      {video?.draw && video.still && (
        <button type="button" onClick={saveImage} disabled={!imageryReady || !fontReady || fcBlocked || dataLoading} className={primary}>
          {!fontReady ? 'Loading font...' : !imageryReady ? 'Loading map imagery...' : dataLoading ? 'Loading data...' : fcBlocked ? 'Finish the forecast to save' : 'Save image'}
        </button>
      )}
      {isVideo && !thumbMode && videoOut && (
        <p className={`text-[11px] leading-snug ${videoOut.why ? 'text-amber-200' : 'text-slate-500'}`} role="status" aria-label="Video file type">
          Saves as {videoOut.label}
          {videoOut.why ? `, not MP4: ${videoOut.why}${/AAC/.test(videoOut.why) ? ' (without the sound it would be MP4)' : ''}.` : '.'}
        </p>
      )}
      {isVideo && !thumbMode && videoOut && (
        <label className="flex items-center gap-2 text-xs text-slate-300">
          <span className="text-slate-400">Size</span>
          <select value={videoScaleNow()} onChange={(e) => setVideoScale(Number(e.target.value))} disabled={recording != null} className="min-w-0 flex-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs" aria-label="Video size">
            <option value={1}>
              Standard, {vSize[0]} × {vSize[1]}
            </option>
            <option value={2} disabled={!videoOut.large?.ok}>
              {largeVideoName()}, {vSize[0] * 2} × {vSize[1] * 2}
              {videoOut.large?.ok ? ' (takes longer, bigger file)' : ` (not here: ${videoOut.large?.why || 'not available'})`}
            </option>
          </select>
        </label>
      )}
      {isVideo && !thumbMode && (
        <button type="button" onClick={save} disabled={recording != null || !imageryReady || !fontReady || audioLoading || !!micRec} className={primary}>
          {recording != null ? `Making video... ${Math.round(recording * 100)}%` : !fontReady ? 'Loading font...' : !imageryReady ? 'Loading map imagery...' : audioLoading ? 'Loading audio...' : 'Save video'}
        </button>
      )}
      {recording != null && (
        <div className="h-1.5 overflow-hidden rounded bg-slate-800" role="progressbar" aria-valuenow={Math.round(recording * 100)} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full bg-sky-400" style={{ width: `${recording * 100}%` }} />
        </div>
      )}
      {thumbMode && thumb && isVideo && (
        <button type="button" onClick={saveThumb} disabled={!imageryReady || !fontReady} className={primary}>
          Save thumbnail
        </button>
      )}
      {isVideo && !thumbMode && cues.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
          <span>Captions file:</span>
          <button type="button" className="font-semibold text-sky-300 hover:underline" onClick={() => saveCaptions('srt')}>
            .srt
          </button>
          <button type="button" className="font-semibold text-sky-300 hover:underline" onClick={() => saveCaptions('vtt')}>
            .vtt
          </button>
          <span className="w-full text-[11px] leading-snug text-slate-500">Timed from the script, for uploading with the video. Not a transcription of your voice.</span>
        </div>
      )}
      {batchBlock}
      {(batch || recording != null) && (
        <button type="button" className={chip(false)} onClick={() => ((cancelExport.current = true), replay?.cancel?.())} aria-label="Cancel saving">
          Cancel
        </button>
      )}
      {batch && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50" role="dialog" aria-modal="true" aria-label="Saving">
          <div className="w-72 space-y-2 rounded-xl border border-slate-700 bg-slate-950 p-4 shadow-2xl">
            <p className="text-sm text-sky-200">{batch.text}</p>
            <div className="h-1.5 overflow-hidden rounded bg-slate-800" role="progressbar" aria-valuenow={Math.round(((batch.done || 0) / (batch.of || 1)) * 100)} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full bg-sky-400" style={{ width: `${(((batch.done || 0) + (recording || 0)) / (batch.of || 1)) * 100}%` }} />
            </div>
            <p className="text-[11px] text-slate-500">Studio is locked until these are made, so nothing changes between them.</p>
            <button type="button" className={chip(false)} onClick={() => ((cancelExport.current = true), replay?.cancel?.())}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {ready && (
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={() =>
              ready.files
                ? saveAll(ready.files, ready.zipName || 'studio.zip').then((m) => {
                    setReady(null);
                    setMessage(m);
                  })
                : deliver(ready.blob, ready.name, ready.kind)
            }
            className="w-full rounded-lg ws-spectrum px-4 py-3 text-base font-bold text-slate-950"
          >
            Save to phone
          </button>
          <button
            type="button"
            onClick={() => {
              if (ready.files) ready.files.forEach((f, i) => setTimeout(() => saveFile(f.blob, f.name), i * 600));
              else saveFile(ready.blob, ready.name);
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
      {message && refusal.current?.fixes && message === refusal.current.text && (
        <div className="flex flex-wrap items-center gap-2" data-fix-save>
          <button type="button" className="rounded-md border border-sky-400/60 bg-sky-400/15 px-2.5 py-1.5 text-xs font-semibold text-sky-100 hover:bg-sky-400/25" onClick={fixAndSave} disabled={recording != null}>
            Fix it and save
          </button>
          <span className="text-[11px] leading-snug text-slate-400">{[...new Set(refusal.current.fixes.map((q) => q.fix.what))].join('; ')}. Undo puts it back.</span>
        </div>
      )}
    </div>
  );

  // The storyboard (M7): each scene's picture, drawn from the video itself a little after the scene
  // starts, once edits settle (not while playing or saving). Drawn in one go and the preview put
  // back, so nothing flickers.
  const sceneLabel = (it) => (it.type === 'scene' ? it.scene.label : it.type === 'clip' ? `Footage: ${it.name}` : it.type === 'layout' ? it.name || 'Your scene' : CARD_KINDS[it.kind]);
  const boardItems = isVideo && !thumbMode && comp ? comp.items : null;
  const boardSig = boardItems && imageryReady ? `${boardItems.map((it) => `${it.uid}:${it.start.toFixed(2)}:${it.len.toFixed(2)}`).join('|')}|${vFormat}|${snapVer}` : '';
  const [board, setBoard] = useState({ sig: '', thumbs: [] });
  useEffect(() => {
    if (!boardSig) return undefined;
    const id = setTimeout(() => {
      const c = canvas.current;
      if (!c || playing.current || recording != null || !comp) return;
      const t0 = clock.current ?? 0;
      const w = 176;
      const h = Math.round((w * c.height) / c.width);
      const thumbs = comp.items.map((it) => {
        drawAt(it.start + Math.min(it.len * 0.6, Math.max(0, it.len - 0.05)), true);
        const o = document.createElement('canvas');
        o.width = w;
        o.height = h;
        o.getContext('2d').drawImage(c, 0, 0, w, h);
        return o.toDataURL('image/jpeg', 0.72);
      });
      drawAt(t0);
      setBoard({ sig: boardSig, thumbs });
    }, 700);
    return () => clearTimeout(id);
  }, [boardSig]); // eslint-disable-line react-hooks/exhaustive-deps
  // The editing mode that's on, for the mode bar over the canvas (docs/studio-creative-experience-plan.md, M1).
  const fcTool = isForecast && fx.doc ? fx.editor.state.tool : null;
  const activeMode = inlineEdit
    ? { title: 'Typing on the canvas', detail: 'Enter starts a new line. Ctrl+Enter or clicking away keeps your words; Esc puts them back.', tone: 'violet' }
    : mapMode && mapEl(mapMode)
    ? { title: 'Editing map view', detail: "Drag to move the geography inside this map, not the map's box. Pinch, scroll or the buttons zoom. The map's place in the design stays put.", onDone: () => setMapMode(null), actions: [{ label: 'Zoom in', onClick: () => mapZoom(mapEl(mapMode), 1.25) }, { label: 'Zoom out', onClick: () => mapZoom(mapEl(mapMode), 0.8) }] }
    : camMode
    ? { title: 'Framing the map', detail: 'Drag the preview to move the map; scroll or pinch to zoom.', onDone: () => setCamMode(false) }
    : fcTool && fcTool !== 'select'
    ? {
        title: fcTool === 'pan' ? 'Moving the map' : `Drawing: ${toolOf(fcTool)?.label || fcTool}`,
        detail: fcTool === 'pan' ? 'Drag to move the map; scroll or pinch to zoom. Your shapes stay where they are on the ground.' : `${toolOf(fcTool)?.tip || ''} Press V or Done to go back to selecting shapes.`.trim(),
        tone: 'amber',
        onDone: () => fx.editor.setTool('select'),
      }
    : null;
  return (
    <div
      className="bg-slate-950 text-slate-200"
      onPointerDownCapture={markUser}
      onPointerMoveCapture={(e) => e.buttons && markUser(e)} // a long drag stays one change of yours (one undo step)
      onPointerUpCapture={markUser}
      onKeyDownCapture={markUser}
      onInputCapture={markUser}
      onWheelCapture={markUser}
      onChangeCapture={markUser}
    >
      {/* Top bar: studio, project, undo. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-slate-800 px-3 py-2 sm:px-4 sm:py-2.5">
        <button type="button" onClick={() => setShowHome(true)} className="flex items-center gap-1.5 rounded-md px-1.5 py-1 text-slate-300 hover:bg-slate-800 hover:text-white" title="Studio home: start something new, your projects, inspiration" aria-label="Studio home">
          <Home className="hidden h-4 w-4 sm:block" aria-hidden="true" />
          <span className="text-xs font-semibold sm:hidden">Home</span>
          <h1 className="hidden text-lg font-bold text-white sm:block">Studio</h1>
        </button>
        <div className="grid min-w-0 flex-1 basis-[calc(100%-4.5rem)] grid-cols-3 gap-1 rounded-lg border border-slate-700/80 bg-slate-900 p-1 sm:w-auto sm:flex-none sm:basis-auto" role="tablist" aria-label="Studio">
          {[
            ['video', 'Video'],
            ['graphics', 'Graphics'],
            ['forecast', 'Custom forecasts', 'Forecasts'],
          ].map(([id, l, short]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={studio === id}
              data-tour={`tab-${id}`}
              className={`whitespace-nowrap rounded-md px-2 py-1.5 text-sm font-semibold sm:px-4 ${studio === id ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-slate-200'}`}
              onClick={() => switchStudio(id)}
              aria-label={l}
            >
              {short ? (
                <>
                  <span className="hidden sm:inline">{l}</span>
                  <span className="sm:hidden">{short}</span>
                </>
              ) : (
                l
              )}
            </button>
          ))}
        </div>
        <div className="flex min-w-0 flex-1 basis-16 items-center gap-2 sm:flex-none sm:basis-auto">
          {project ? (
            <input
              value={project.name}
              onChange={(e) => {
                changes.current.made++;
                setProject((pr) => ({ ...pr, name: e.target.value }));
              }}
              maxLength={80}
              className="w-24 min-w-0 rounded-md border border-transparent bg-transparent px-2 py-1 text-sm font-semibold text-white hover:border-slate-700 focus:border-slate-600 focus:bg-slate-900 focus:outline-none sm:w-60"
              aria-label="Project name"
            />
          ) : (
            <span className="truncate px-1 text-sm text-slate-400 sm:px-2">Untitled</span>
          )}
          <span className={`truncate text-xs ${saveState && saveState !== 'saving' && saveState !== 'saved' ? 'text-red-300' : 'text-slate-500'} ${saveState ? '' : 'hidden sm:inline'}`}>
            {saveState === 'saving' ? 'Saving...' : saveState === 'saved' ? 'Saved' : saveState || 'Not saved'}
          </span>
        </div>
        {/* Words, not icons (the owner's choice), on phones too: shorter padding there. */}
        <div className="ml-auto flex items-center gap-1 sm:gap-1.5 [&>button]:px-2 sm:[&>button]:px-2.5">
          <button type="button" className={chip(false)} onClick={undo} disabled={!canUndo} title="Undo (Ctrl+Z)" aria-label="Undo">
            Undo
          </button>
          <button type="button" className={chip(false)} onClick={redo} disabled={!canRedo} title="Redo (Ctrl+Shift+Z)" aria-label="Redo">
            Redo
          </button>
          <button type="button" className={`${btnClass('accent', 'sm')} font-bold`} onClick={() => (setMapModeState(null), setRemixOpen(remixBase()))} title="Alternative designs of this piece, from the same weather information" aria-label="Remix" data-remix-open>
            Remix
          </button>
          <button type="button" className={chip(showLearn)} onClick={() => setShowLearn(true)} title="Lessons, the intro, the editor tour and keyboard shortcuts" aria-label="Learn">
            Learn
          </button>
          <button type="button" className={chip(false)} onClick={() => setShowProjects(true)} data-tour="projects" aria-label="Projects">
            Projects
          </button>
          {!project && (
            <button type="button" className={`${chip(true)} flex items-center gap-1`} onClick={saveAsProject} aria-label="Save project">
              <span className="hidden sm:inline">Save project</span>
              <span className="sm:hidden">Save</span>
            </button>
          )}
          {/* Export: the finished file (saving the editable project is Save project / Projects). */}
          <button
            type="button"
            className={`${btnClass('primary', 'sm')} hidden lg:inline-flex`}
            onClick={() => {
              const box = document.querySelector('[data-export]');
              box?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
              box?.querySelector('button:not([disabled]), select')?.focus();
            }}
            title="Download the finished image or video"
          >
            Export
          </button>
        </div>
      </div>

      <div
        className="grid grid-cols-1 pb-16 lg:h-[calc(100dvh-8rem)] lg:min-h-[640px] lg:grid-cols-[var(--ws-left)_minmax(0,1fr)_var(--ws-right)] lg:pb-0"
        style={{ '--ws-left': panels.leftOpen ? `${panels.left}px` : '2.75rem', '--ws-right': `${panels.right}px` }}
      >
        {/* Library: templates, elements, media. On phones, a drawer. */}
        <aside
          className={`border-slate-800 lg:relative lg:block lg:overflow-y-auto lg:border-r ${sheet === 'library' ? `ws-sheet fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-40 flex ${sheetTall ? 'max-h-[86dvh]' : 'max-h-[45dvh]'} flex-col rounded-t-2xl border-t bg-slate-950 shadow-2xl` : 'hidden'}`}
          aria-label="Templates"
        >
          {sheetHead('Library')}
          <div className="min-h-0 flex-1 overflow-y-auto lg:h-full lg:overflow-visible">
          {panels.leftOpen ? (
            <>
              <Library
                tab={libTab}
                setTab={setLibTab}
                accent={style.accent || T.accentSolid}
                stat={(() => {
                  const theme = pieceTheme(cdoc) || 'broadcast';
                  const bg = THEMES[theme].bg;
                  return { theme, year: statsApi.finalYear(), bg: bg.type === 'solid' ? bg.color : bg.stops[1][1], tick: mapTick, resources: { stat: statState, statGeo, statDetails, fontFamily: fontFamilyOf } };
                })()}
                addBlocked={addBlocked}
                onAddPreset={addPreset}
                onReplacePreset={replacePreset}
                replaceName={(() => {
                  const old = replaceable();
                  return old ? `"${old[0].name || (old[0].type === 'text' ? 'the text' : 'the selected piece')}"` : null;
                })()}
                hasKey={!!ownKey()}
                hasStatMap={!!hostMap()}
                inForecast={isForecast && !!fx.doc}
                designs={designs}
                media={mediaList}
                onLoadMedia={loadMedia}
                onUseMedia={addLibraryFile}
                onRenameMedia={renameFile}
                onDeleteMedia={deleteFile}
                canApply={canApply}
                whyNot={(d) => fitOf(d).why}
                onUseDesign={applyMyDesign}
                onDeleteDesign={removeDesign}
                onAddImage={() => layerFile.current?.click()}
                onAddClip={() => addClip('layer')}
                canClip={isVideo}
                assets={projectAssets}
                onReuseAsset={reuseAsset}
                templatesView={(query, noMatch) => (
                  <nav className="pb-3">
                    {/* No template matches: said, with a way back (QA ST-015). */}
                    {query && !CATEGORIES[studio].some((cat) => cat.ids.some((id) => { const it = id === 'thumb' ? THUMB_ITEM : TEMPLATES.find((x) => x.id === id); return `${it.label} ${it.blurb} ${cat.label}`.toLowerCase().includes(query); })) && <div className="px-3 pt-3">{noMatch('templates')}</div>}
                    {CATEGORIES[studio].map((cat) => {
                      const ids = cat.ids.filter((id) => {
                        const it = id === 'thumb' ? THUMB_ITEM : TEMPLATES.find((x) => x.id === id);
                        return !query || `${it.label} ${it.blurb} ${cat.label}`.toLowerCase().includes(query);
                      });
                      if (!ids.length) return null;
                      return (
                        <div key={cat.id}>
                          <h2 className="px-4 pb-1 pt-4 text-xs font-semibold text-slate-500">{cat.label}</h2>
                          {ids.map((id) => {
                            const it = id === 'thumb' ? THUMB_ITEM : TEMPLATES.find((x) => x.id === id);
                            const on = activeId === id;
                            return (
                              <button
                                key={id}
                                type="button"
                                onClick={() => {
                                  pick(id);
                                  setSheet(null);
                                }}
                                aria-current={on ? 'true' : undefined}
                                className={`block w-full border-l-2 px-4 py-2 text-left ${on ? 'border-sky-400 bg-sky-400/10' : 'border-transparent hover:bg-slate-900'}`}
                              >
                                <span className={`block text-sm font-medium ${on ? 'text-white' : 'text-slate-200'}`}>{it.label}</span>
                                <span className="block text-xs leading-snug text-slate-500">{it.blurb}</span>
                              </button>
                            );
                          })}
                        </div>
                      );
                    })}
                  </nav>
                )}
              />
              <button type="button" className="absolute right-2 top-3 hidden rounded p-1 text-slate-500 hover:text-white lg:block" onClick={() => setPanels({ leftOpen: false })} aria-label="Hide the library" title="Hide the library">
                «
              </button>
              <div className="absolute inset-y-0 -right-1 z-10 hidden w-2 cursor-col-resize lg:block" onPointerDown={dragPanel('left')} role="separator" aria-orientation="vertical" aria-label="Library width" />
            </>
          ) : (
            <button type="button" className="hidden h-full w-full flex-col items-center gap-2 pt-3 text-slate-400 hover:text-white lg:flex" onClick={() => setPanels({ leftOpen: true })} aria-label="Show the library" title="Show the library">
              »<span className="text-xs [writing-mode:vertical-rl]">Library</span>
            </button>
          )}
          </div>
        </aside>

        {/* Preview and timeline. */}
        <section className="flex min-w-0 flex-col items-center gap-3 px-4 py-4 lg:overflow-y-auto" aria-label="Preview">
          {isForecast && fx.doc && (
            <div className="w-full max-w-3xl space-y-2">
              <ForecastGuide fx={fx} saved={fcSaved} />
              <ForecastToolbar fx={fx} onZoom={zoomStep} />
            </div>
          )}
          {/* Arrived from the radar with a warning: ready to post, with the two ways on (M2, rapid workflow). */}
          {quick && template === 'bRadar' && !thumbMode && (
            <div className="flex w-full max-w-3xl flex-wrap items-center gap-2 rounded-lg border border-orange-400/40 bg-orange-500/10 px-3 py-2" role="status" data-quick-bar>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-white">{data.status === 'loading' ? 'Loading the warning you picked on the radar...' : radarPick?.warn ? `Ready to post: ${radarPick.warn.title}` : 'The warning you picked is no longer in effect'}</p>
                <p className="text-xs text-slate-300">{radarPick?.warn ? `${kit ? `Your brand kit "${kit.kitName}" is on it` : 'Add a brand kit any time in the panel'}; shape: ${FORMATS[gFormat].label}.` : 'Pick another warning in Data, or start over from the radar.'}</p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {['4x5', '1x1', '9x16', '16x9'].map((id) => (
                  <button key={id} type="button" className={chip(gFormat === id)} aria-pressed={gFormat === id} onClick={() => setGFormat(id)} title={GRAPHIC_USES[id]}>
                    {FORMATS[id].label}
                  </button>
                ))}
              </div>
              <button type="button" className={btnClass('primary', 'sm')} disabled={!radarPick?.warn || !imageryReady || !fontReady || dataLoading} onClick={saveImage}>
                                Save image
              </button>
              {templateShown() && video?.parts && (
                <button type="button" className={btnClass('secondary', 'sm')} onClick={customizeLayout}>
                  Edit full design
                </button>
              )}
              <button type="button" className="rounded p-1 text-slate-400 hover:text-white" onClick={() => setQuick(false)} title="Hide this bar">
                <span className="text-xs font-semibold">Hide</span>
              </button>
            </div>
          )}
          {!thumbMode && (
            <div className={`flex w-full max-w-3xl justify-center ${sheet ? 'hidden lg:flex' : ''}`}>
              <ViewportBar zoom={viewZoom} setZoom={setViewZoom} shown={viewShown} rulers={rulers} setRulers={setRulers} grid={gridOn} setGrid={setGrid} expanded={!panels.leftOpen} setExpanded={(v) => setPanels({ leftOpen: !v })} />
            </div>
          )}
          <div
            ref={fitBox}
            style={
              viewZoom === 'fit' || thumbMode
                ? {
                    width: '100%',
                    // Phones with a half-height drawer open: the whole design fits above it (docs/studio-creative-experience-plan.md, M8).
                    maxWidth: halfSheet ? (sheetRoom != null ? `${Math.max(140, sheetRoom * aspect)}px` : `max(140px, calc((55dvh - 3.5rem - 11.5rem) * ${aspect}))`) : `max(260px, calc((100dvh - ${isVideo && !thumbMode ? 400 + 32 * audioRows.length : isForecast ? 370 : 250}px) * ${aspect}))`,
                  }
                : { width: '100%' }
            }
          >
            {thumbMode && (
              <div className="relative overflow-hidden rounded-xl border border-slate-700 bg-black shadow-2xl" style={{ aspectRatio: '16 / 9' }}>
                {thumbUrl && video?.draw && <img src={thumbUrl} alt="Thumbnail preview" className="block h-full w-full" />}
                {(data.status === 'loading' || !thumbUrl) && !video?.error && data.status !== 'error' && <div className="absolute inset-0 flex items-center justify-center text-sm text-slate-300">Loading...</div>}
                {(data.status === 'error' || video?.error) && <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-red-300">{data.error || video.error}</div>}
              </div>
            )}
            {thumbMode && thumbUrl && video?.draw && (
              // How it reads where people see it: YouTube's suggested list and phone feed sizes.
              <div className="mt-3 flex flex-wrap items-end gap-4">
                {[
                  [168, 'Suggested videos'],
                  [246, 'Phone search'],
                  [360, 'Home feed'],
                ].map(([w, l]) => (
                  <figure key={w} className="space-y-1">
                    <img src={thumbUrl} alt="" style={{ width: w, height: (w * 9) / 16 }} className="rounded-md border border-slate-700" />
                    <figcaption className="text-[11px] text-slate-500">
                      {l}, {w} px wide
                    </figcaption>
                  </figure>
                ))}
              </div>
            )}
            {/* The editing mode that's on (anything other than picking elements), what dragging does, and the way out.
                It floats over the top of the canvas: never moves the canvas (QA ST-006), and clicks go through it except on Done. */}
            {!thumbMode && activeMode && !inlineEdit && (
              <div className="pointer-events-none sticky top-2 z-20 hidden h-0 lg:block">
                <div className="mx-2">
                  <ModeBar {...activeMode} floating />
                </div>
              </div>
            )}
            <Viewport zoom={thumbMode ? 'fit' : viewZoom} setZoom={setViewZoom} size={isPost ? gSize : vSize} rulers={rulers && !thumbMode} grid={gridOn && !thumbMode} onScale={setViewShown}>
            <div className={`relative overflow-hidden border border-slate-700 bg-black shadow-2xl ${isPost ? 'rounded-xl' : 'rounded-[22px]'} ${thumbMode ? 'hidden' : ''}`}>
              <canvas
                ref={canvas}
                width={isPost ? gSize[0] : vSize[0]}
                height={isPost ? gSize[1] : vSize[1]}
                className={`block h-auto w-full ${mapMode ? 'touch-none ' : ''}${video?.forecast ? `touch-none ${camMode || fx.tool === 'pan' ? 'cursor-move' : fx.tool === 'select' ? 'cursor-default' : 'cursor-crosshair'}` : camMode ? 'cursor-move touch-none' : video?.briefing ? 'cursor-grab touch-none' : ''}`}
                aria-label={video?.forecast ? 'Forecast map. Use the drawing tools above it; the shapes are also listed in the panel.' : undefined}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={(e) => (compEditor.state.gesture ? compEditor.cancel() : onPointerUp(e))}
                onPointerLeave={() => video?.forecast && fx.editor.leave()}
                onContextMenu={onContextMenu}
                onDoubleClick={onDoubleClick}
              />
              {showSafe && !isPost && vFormat === '9x16' && (
                // Roughly what TikTok, Reels and Shorts cover. Preview only, not in the video.
                <div className="pointer-events-none absolute inset-0">
                  <div className="absolute inset-x-0 bottom-0 border-t border-dashed border-amber-300 bg-amber-400/25" style={{ top: `${(SAFE_BOTTOM / H) * 100}%` }} />
                  <div className="absolute right-0 border-l border-dashed border-amber-300 bg-amber-400/15" style={{ left: `${(SAFE_RIGHT / W) * 100}%`, top: '45%', bottom: `${100 - (SAFE_BOTTOM / H) * 100}%` }} />
                </div>
              )}
              {data.status === 'loading' && <div className="absolute inset-0 flex items-center justify-center bg-black/50 text-sm text-slate-300">Loading...</div>}
              {(data.status === 'error' || video?.error) && <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-red-300">{data.error || video.error}</div>}
            </div>
            </Viewport>
            {/* Phones, and typing on the canvas anywhere: the mode bar goes under the canvas, so it never covers
                what you're working on (owner's report, December 5) and never moves the canvas (it's below it). */}
            {!thumbMode && activeMode && (
              <div className={`mt-2 ${inlineEdit ? '' : 'lg:hidden'}`}>
                <ModeBar {...activeMode} />
              </div>
            )}
          </div>

          {video?.still && video.cam && !video.forecast && <div className="w-full max-w-3xl">{framingBar}</div>}
          {isVideo && !thumbMode && <div className="w-full max-w-3xl">{framingBar}</div>}
          {isVideo && (
            <div className="w-full max-w-3xl space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                {thumbMode ? (
                  <span className="text-xs font-semibold text-slate-400">Pick the moment</span>
                ) : (
                  <>
                    <button type="button" className={`${chip(true)} w-16`} onClick={() => (playing.current ? stop() : play())} disabled={recording != null || !!micRec}>
                      {playing.current ? 'Pause' : 'Play'}
                    </button>
                    <span className="text-xs tabular-nums text-slate-400">
                      {stamp(Math.floor(time))} / {stamp(Math.round(duration))}
                    </span>
                    <span className="flex-1" />
                    {format === '9x16' && (
                      <button type="button" className={chip(showSafe)} onClick={() => setShowSafe((v) => !v)} title="Show what TikTok, Reels and Shorts cover">
                        Safe zone
                      </button>
                    )}
                    <button type="button" className={chip(captions)} onClick={() => setCaptions(!captions)} title="Captions from the script, burned into the video">
                      Captions
                    </button>
                  </>
                )}
              </div>
              {/* Storyboard: the scenes in order, each with its picture, name and length; click one to go there. */}
              {!thumbMode && comp && (
                <div className="space-y-1" data-storyboard>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-300">Storyboard</span>
                    <span className="text-[11px] text-slate-500">
                      {comp.items.length} {comp.items.length === 1 ? 'scene' : 'scenes'}, {stamp(Math.round(duration))}
                    </span>
                    <span className="flex-1" />
                    <button type="button" className="text-xs font-semibold text-sky-300 hover:text-sky-200" onClick={() => document.querySelector('[data-section="scenes"]')?.scrollIntoView({ block: 'start', behavior: 'smooth' })}>
                      Add, reorder or trim scenes
                    </button>
                  </div>
                  <ol className="flex gap-2 overflow-x-auto pb-1" aria-label="Scenes">
                    {comp.items.map((it, i) => {
                      const on = time >= it.start && time < it.start + it.len;
                      const pic = board.thumbs[i];
                      return (
                        <li key={it.uid} className="shrink-0">
                          <button type="button" onClick={() => seek(it.start + 0.01)} aria-current={on ? 'true' : undefined} className={`block w-[88px] overflow-hidden rounded-md border text-left ${on ? 'border-sky-400 ring-1 ring-sky-400' : 'border-slate-700 hover:border-slate-500'}`} title={`Scene ${i + 1}: ${sceneLabel(it)}, ${it.len.toFixed(1)} s. Click to go there.`}>
                            <span className="relative block bg-slate-900" style={{ aspectRatio: `${vSize[0]} / ${vSize[1]}` }}>
                              {pic && <img src={pic} alt="" className="absolute inset-0 h-full w-full object-cover" />}
                              <span className="absolute left-1 top-1 rounded bg-black/70 px-1 text-[10px] font-semibold text-white">{i + 1}</span>
                              <span className="absolute bottom-1 right-1 rounded bg-black/70 px-1 text-[10px] tabular-nums text-white">{it.len.toFixed(1)} s</span>
                            </span>
                            <span className="block truncate px-1.5 py-1 text-[10px] font-medium text-slate-200">{sceneLabel(it)}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              )}
              <Timeline script={script} cues={captions && !thumbMode ? cues : null} duration={duration} time={time} onSeek={seek} current={current} onCueTime={(c, from, to) => setCue(c, { from, to })} audio={thumbMode ? null : audioRows} onAudioMove={(k, from) => setTrack(k, { start: from })} scenes={thumbMode ? null : comp?.items.map((it) => ({ ...it, label: sceneLabel(it) }))} />
              <input
                type="range"
                min="0"
                max={duration}
                step="0.05"
                value={time}
                onChange={(e) => seek(Number(e.target.value))}
                className="w-full accent-sky-400"
                aria-label="Video time"
              />
              {current && !thumbMode && <p className="rounded-md bg-slate-900 px-3 py-2 text-sm text-slate-100">{current.text}</p>}
            </div>
          )}
        </section>

        {/* Properties. */}
        <aside
          className={`min-h-0 flex-col border-slate-800 lg:relative lg:flex lg:border-l ${sheet === 'properties' ? `ws-sheet fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-40 flex ${sheetTall ? 'h-[86dvh]' : 'h-[45dvh]'} rounded-t-2xl border-t bg-slate-950 shadow-2xl` : sheet === 'export' ? `ws-sheet fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-40 flex ${sheetTall ? 'max-h-[86dvh]' : 'max-h-[72dvh]'} flex-col rounded-t-2xl border-t bg-slate-950 shadow-2xl` : 'hidden'}`}
          aria-label="Properties"
        >
          {sheetHead(sheet === 'export' ? 'Save and export' : selIds.length ? 'Edit element' : 'Properties')}
          <div className="absolute inset-y-0 -left-1 z-10 hidden w-2 cursor-col-resize lg:block" onPointerDown={dragPanel('right')} role="separator" aria-orientation="vertical" aria-label="Properties width" />
          {/* (Export on a phone: only the saving part.) */}
          {/* A new key each time: the panel opens at its top (the element's settings, or the template's). */}
          <div key={editing ? `edit:${selIds.join(',')}` : 'panel'} ref={panelScroll} className={`min-h-0 flex-1 overflow-y-auto ${sheet === 'export' ? 'hidden lg:block' : ''}`}>
            {editing ? (
              elementPanel
            ) : (
            <>
              {sheet === 'properties' && <SectionJump scrollRef={panelScroll} className="lg:hidden" />}
            <div className="border-b border-slate-800/80 px-4 py-3">
              <p className="text-base font-semibold text-white">{activeInfo.label}</p>
              <p className="text-xs text-slate-500">{formatText}</p>
              {uses === 'stats' && !thumbMode && (
                <p className="mt-2 rounded-md border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] leading-snug text-emerald-100" data-editable-note>
                  Every part of this graphic is already yours to edit: click anything on the canvas to move, resize or restyle it, or add charts, maps and text from the Library. Changing the data below keeps your edits.
                </p>
              )}
              {((isForecast && fx.doc) || video?.parts?.kind === 'post' || video?.parts?.kind === 'briefing') && templateShown() && (
                <div className="mt-2.5">
                  <button
                    type="button"
                    onClick={customizeLayout}
                    className="w-full rounded-lg border border-sky-400/60 bg-sky-400/10 px-3 py-2 text-sm font-semibold text-sky-100 hover:bg-sky-400/20"
                    title={isForecast ? 'Turns the title, map, legend, designation, times, credit and branding into elements you can arrange freely. Your forecast and its rules stay the same.' : 'Turns the title, map, legend, facts, credit and branding into elements you can arrange freely. They keep following the data.'}
                  >
                    Edit full design
                  </button>
                  <p className="mt-1 text-[11px] leading-snug text-slate-500">Move, resize and restyle every part of this graphic, and add your own. Your weather information stays connected. Undo puts the template back.</p>
                  <div className="mt-2">
                    <Hint id="full-design" title="This template is a starting point" onLearn={() => openLesson('fulldesign')}>
                      Quick edit: change the words, shape and brand right here. Edit full design: take the layout apart and make it your own.
                    </Hint>
                  </div>
                </div>
              )}
              {video?.still && !thumbMode && (
                <div className="mt-2 grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Graphic shape">
                  {['4x5', '1x1', '9x16', '16x9'].map((id) => (
                    <button key={id} type="button" role="radio" aria-checked={gFormat === id} className={`${chip(gFormat === id)} text-left`} onClick={() => setGFormat(id)}>
                      <span className="block">{FORMATS[id].label}</span>
                      <span className="block text-[10px] font-normal text-slate-400">{GRAPHIC_USES[id]}</span>
                    </button>
                  ))}
                </div>
              )}
              {isVideo && !thumbMode && (
                <div className="mt-2 grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Video shape">
                  {Object.entries(FORMATS).map(([id, f]) => (
                    <button key={id} type="button" role="radio" aria-checked={format === id} className={`${chip(format === id)} text-left`} onClick={() => setFormat(id)}>
                      <span className="block">{f.label}</span>
                      <span className="block text-[10px] font-normal text-slate-400">{f.use}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            {isForecast ? (
              fx.doc && (
                <>
                  {/* (In the panel, not over the map: the map keeps its room.) */}
                  <div className="px-4 pt-3">
                    <Hint id="forecast-draw" title="Your forecast, drawn by you" onLearn={() => openLesson('forecast')}>
                      Pick a tool above the map and draw. Areas take the category chosen in the toolbar, and the legend builds itself. The image always says it&apos;s an independent forecast.
                    </Hint>
                  </div>
                  <Section id="fcDetails" title="Forecast" aside={fx.doc.times.issued && fx.doc.times.validTo ? 'Times set' : 'Times needed'}>
                    <ForecastDetails
                      fx={fx}
                      brandName={kit?.brandName || ''}
                      onNext={() => {
                        // A new forecast period: same drawing and design, empty times, a new (unsaved) project.
                        setProject(null);
                        setSaveState(null);
                        setFcSaved(false);
                        fx.setDoc(forNewPeriod(fx.doc));
                        setMessage('This is a new forecast based on the last one. Set its times, update the drawing, then save it. The earlier forecast is unchanged.');
                      }}
                    />
                  </Section>
                  <Section id="fcShapes" title="Your shapes" aside={fx.doc.features.length ? `${fx.doc.features.length}` : 'None'}>
                    <ForecastShapes fx={fx} brandName={kit?.brandName || ''} />
                  </Section>
                  <Section id="fcCats" title="Categories" aside={`${fx.doc.categories.length}`}>
                    <ForecastCategories fx={fx} />
                  </Section>
                  <Section id="fcTemplates" title="My forecast templates" open={false}>
                    <ForecastTemplates
                      fx={fx}
                      onUse={(t) => {
                        // A new forecast from your template: its look and categories, nothing drawn, no times.
                        const d = migrateForecast({ ...t, features: [], times: { issued: '', validFrom: '', validTo: '', tz: t.times?.tz }, basedOn: null });
                        setProject(null);
                        setSaveState(null);
                        setFcSaved(false);
                        setTemplate(d.kind);
                        fx.load(d);
                      }}
                    />
                  </Section>
                  <Section id="fcLegend" title="Legend" open={false}>
                    <ForecastLegend fx={fx} />
                  </Section>
                  <Section id="fcRefs" title="Official reference layers" aside={fcRefsOn ? `${fcRefsOn} on` : 'Off'} open={false}>
                    <ForecastReferences fx={fx} layout={fcRefLayout} />
                  </Section>
                </>
              )
            ) : (
              <Section id="content" title={thumbMode ? 'Video and moment' : 'Data'}>
                {contentControls}
              </Section>
            )}
            {!thumbMode && startsFor(template).length > 0 && (
              <Section id="starts" title="Starting points" aside={startOf(compRef.current) ? startsFor(template).find((d) => d.id === startOf(compRef.current))?.name : null}>
                <p className="mb-2 text-xs text-slate-400">Designed layouts with your headline and description to fill in. Your words and brand come along when you switch; Undo goes back.</p>
                <div className="grid grid-cols-2 gap-1.5">
                  {startsFor(template).map((d) => (
                    <button key={d.id} type="button" className={`${btnClass(startOf(compRef.current) === d.id ? 'accent' : 'secondary', 'sm')} justify-start text-left`} onClick={() => pickStart(d)} title={d.blurb} data-start={d.id} disabled={!video?.draw}>
                      {d.name}
                    </button>
                  ))}
                </div>
                <button type="button" className={`${btnClass('quiet', 'sm')} mt-2 w-full`} onClick={() => (setMapModeState(null), setRemixOpen(remixBase()))} disabled={!video?.draw}>
                  See them side by side in Remix
                </button>
              </Section>
            )}
            {thumbMode ? (
              <Section id="thumbtext" title="Thumbnail text">
                {thumbWords}
              </Section>
            ) : isBriefing || postWords ? (
              <Section id="words" title={isBriefing ? 'Title and callouts' : 'Title'}>
                {briefingWords}
                {postWords}
              </Section>
            ) : (
              !isPost && (
                <Section id="script" title="Hook and script" aside={script ? `${script.length} lines` : null}>
                  {hookInput}
                  {scriptEditor}
                </Section>
              )
            )}
            {isVideo && !thumbMode && comp && (
              <Section id="scenes" title="Scenes" aside={`${comp.items.length} ${comp.items.length === 1 ? 'scene' : 'scenes'}`}>
                <Hint id="video-motion" title="Bring elements to life" onLearn={() => openLesson('animate')}>
                  Select any element on the preview: its Motion settings give it an entrance, an exit or keyframes. Maps can move their camera.
                </Hint>
                {sceneControls}
              </Section>
            )}
            {isVideo && !thumbMode && (
              <Section id="audio" title="Audio" aside={[audio?.music && 'Music', audio?.voice && 'Voice'].filter(Boolean).join(' + ') || 'None'}>
                {audioControls}
              </Section>
            )}
            {isVideo && !thumbMode && script && (
              <Section id="captions" title="Captions" aside={captions ? `${cues.filter((c) => c.on).length} shown` : 'Off'}>
                {captionControls}
              </Section>
            )}
            {uses !== 'yoy' && (
              <Section id="map" title="Map" aside={BACKDROPS[backdrop]?.label}>
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(BACKDROPS).filter(([, b]) => !b.hidden).map(([id, b]) => (
                    <button key={id} type="button" className={chip(backdrop === id)} onClick={() => chooseBackdrop(id)}>
                      {b.label}
                    </button>
                  ))}
                </div>
                {isForecast && fx.doc ? (
                  <>
                    <ForecastMap fx={fx} />
                    {/* Maps you added (Elements > Map): their settings here too, so official products can be put on them. */}
                    {cdoc.elements
                      .filter((e) => e.type === 'map' && !(e.map.layers || []).some((l) => l.forecast))
                      .map((e, i, all) => (
                        <div key={e.id} className="mt-2 space-y-1 border-t border-slate-800 pt-2">
                          <p className="text-[11px] text-slate-500">{all.length > 1 ? `Added map ${i + 1} of ${all.length}` : 'The map you added'}: official SPC/WPC/NWS products on it and how see-through they are (also shown when you click the map)</p>
                          <MapSection el={e} set={(patch) => compEditor.actions.update(e.id, patch)} map={mapApi} />
                        </div>
                      ))}
                  </>
                ) : (
                  <>
                    <label className="flex items-center gap-2 text-xs text-slate-300">
                      <input type="checkbox" checked={roads} onChange={(e) => setRoadsOn(e.target.checked)} />
                      Roads and small towns on close-ups
                    </label>
                    <p className="text-[11px] leading-snug text-slate-500">Interstates, US and state routes, and towns from the US Census. They appear as the map zooms in and sit under the weather data.</p>
                    {/* A customized layout's maps: their settings here too (the same as when the map is selected), so they never disappear. */}
                    {cdoc.elements
                      .filter((e) => e.type === 'map')
                      .map((e, i, all) => (
                        <div key={e.id} className="mt-2 space-y-1 border-t border-slate-800 pt-2">
                          <p className="text-[11px] text-slate-500">{all.length > 1 ? `Map ${i + 1} of ${all.length}` : 'This map'}: the weather on it, official SPC/WPC/NWS products and how see-through they are (also shown when you click the map)</p>
                          <MapSection el={e} set={(patch) => compEditor.actions.update(e.id, patch)} map={mapApi} />
                        </div>
                      ))}
                  </>
                )}
              </Section>
            )}
            {video?.draw && !thumbMode && (
              <Section id="layers" title="Your elements" aside={userEls.length ? `${userEls.length}` : 'None'}>
                {layerControls}
              </Section>
            )}
            <Section id="style" title="Text style" open={false}>
              {styleControls}
            </Section>
            <Section id="brand" title="Brand kit" aside={kit ? kit.kitName : 'Weather Spectrum'}>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" className={chip(!kit)} onClick={() => applyKit(null)} title="The Weather Spectrum look">
                  Weather Spectrum
                </button>
                {kits.map((k) => (
                  <button key={k.id} type="button" className={chip(kit?.id === k.id)} onClick={() => applyKit(k)}>
                    {k.kitName || 'Untitled kit'}
                  </button>
                ))}
              </div>
              {kit && (
                <div className="flex items-center gap-3 rounded-lg border border-slate-800 p-2.5">
                  <div className="flex h-10 w-16 shrink-0 items-center justify-center rounded bg-slate-800 p-1">
                    {kit.mark || kit.logo ? <img src={kit.mark || kit.logo} alt="" className="max-h-full max-w-full object-contain" /> : <span className="h-4 w-4 rounded-full" style={{ background: kit.colors.accent }} />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-white">{[kit.brandName, kit.handle].filter(Boolean).join(' · ') || 'No name on content'}</p>
                    <p className="truncate text-[11px] text-slate-500">
                      {fontDef.label}
                      {kit.watermark?.on ? ', watermark on' : ''}
                    </p>
                  </div>
                </div>
              )}
              <div className="flex flex-wrap gap-1.5">
                {kit && (
                  <button type="button" className={chip(false)} onClick={() => setKitEditor({ kit, isNew: false })}>
                    Edit kit
                  </button>
                )}
                {kit && (
                  <button type="button" className={chip(false)} onClick={styleIntoKit} title="Saves this piece's text style, map, header and captions setting into the kit">
                    Save this look to kit
                  </button>
                )}
                <button type="button" className={chip(false)} onClick={() => setKitEditor({ kit: newKit({ kitName: kits.length ? `Brand ${kits.length + 1}` : 'My brand', style: { ...style } }), isNew: true })}>
                  New kit
                </button>
              </div>
              {(kitError || kitLoadError) && <p className="text-xs text-amber-300">{kitError || kitLoadError}</p>}
              <p className="text-[11px] leading-snug text-slate-500">Picking a kit applies its logo, name, colors, font and defaults. Kits are saved in this browser. Branding never changes the data or the source credit.</p>
            </Section>
            </>
            )}
          </div>
          {/* Phones: saving has its own tab, so editing gets the whole sheet. */}
          <div className={`border-t border-slate-800 bg-slate-950 px-4 py-3 ${sheet === 'properties' ? 'hidden lg:block' : ''}`} data-export>
            {exportBlock}
          </div>
        </aside>
      </div>
      {kitEditor && (
        <Suspense fallback={null}>
          <BrandKitEditor
            kit={kitEditor.kit}
            isNew={kitEditor.isNew}
            onSave={(k) => saveKit(k)}
            onDelete={removeKit}
            onDuplicate={(k) => saveKit({ ...k, id: newKit().id, created: Date.now(), kitName: `${k.kitName} (copy)` })}
            onClose={() => setKitEditor(null)}
          />
        </Suspense>
      )}
      {clipInput}
      {menu && <ContextMenu at={menu} items={menuItems()} onClose={() => setMenu(null)} />}
      {leaving && (
        <div className="fixed inset-0 z-[55] flex items-center justify-center bg-black/70 p-4">
          <div role="alertdialog" aria-modal="true" aria-label="Unsaved changes" className="w-full max-w-md space-y-3 rounded-xl border border-slate-700 bg-slate-950 p-5 shadow-2xl">
            <h2 className="text-base font-semibold text-white">Save what you&apos;re working on first?</h2>
            <p className="text-sm leading-snug text-slate-300">
              This piece isn&apos;t saved yet. {leaving.what === 'new' ? 'Starting a new project' : 'Opening that project'} replaces it, and your changes can&apos;t be undone after that.
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" className={chip(false)} onClick={() => setLeaving(null)}>
                Keep editing
              </button>
              <button
                type="button"
                className={chip(false)}
                onClick={() => {
                  const { go } = leaving;
                  setLeaving(null);
                  go();
                }}
              >
                Discard changes
              </button>
              <button
                type="button"
                className={chip(true)}
                onClick={async () => {
                  const { go } = leaving;
                  setLeaving(null);
                  if (await saveAsProject()) go();
                }}
              >
                Save, then continue
              </button>
            </div>
          </div>
        </div>
      )}
      {refChoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div role="alertdialog" aria-modal="true" aria-label="A reference layer couldn't be loaded" className="w-full max-w-md space-y-3 rounded-xl border border-slate-700 bg-slate-950 p-5 shadow-2xl">
            <h2 className="text-base font-semibold text-white">{refChoice.labels.length === 1 ? 'A reference layer' : 'Reference layers'} set to be in the image couldn&apos;t be loaded</h2>
            <ul className="space-y-1 text-sm text-amber-200">
              {refChoice.labels.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
            <p className="text-xs leading-snug text-slate-400">Nothing has been saved yet. The image never shows a layer it doesn&apos;t have, and its credit only names what&apos;s drawn.</p>
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" className={chip(false)} onClick={() => (refChoice.resolve('cancel'), setRefChoice(null))}>
                Cancel
              </button>
              <button type="button" className={chip(false)} onClick={() => (refChoice.resolve('go'), setRefChoice(null))}>
                Leave it out of this image
              </button>
              <button type="button" className={chip(true)} onClick={retryRefs}>
                Try again
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Phones: the canvas stays in view; the library and properties open as drawers from this bar. */}
      {sheet && <div className={`fixed inset-0 z-30 lg:hidden ${sheetTall ? 'bg-black/40' : 'bg-black/15'}`} onClick={() => setSheet(null)} aria-hidden="true" />}
      <nav className={`fixed inset-x-0 bottom-0 z-40 grid-cols-3 gap-1 border-t border-slate-800 bg-slate-950/95 px-2 pb-[env(safe-area-inset-bottom)] pt-1 backdrop-blur lg:hidden ${inlineEdit ? 'hidden' : 'grid'}`} aria-label="Workspace">
        {[
          ['library', 'Library'],
          ['properties', selIds.length ? 'Edit element' : 'Properties'],
          ['export', 'Export'],
        ].map(([id, l]) => (
          <button
            key={id}
            type="button"
            aria-pressed={sheet === id}
            onClick={() => {
              setSheet(sheet === id ? null : id); // (Edit element: the panel shows just that element's settings)
            }}
            className={`my-1 flex h-11 items-center justify-center rounded-xl text-sm font-semibold transition-colors ${sheet === id ? 'bg-sky-400/15 text-sky-200' : 'text-slate-300 active:bg-slate-800'}`}
          >
            {l}
          </button>
        ))}
      </nav>
      {inlineEdit &&
        (() => {
          const el = inlineEdit.el || compEditor.view().find((x) => x.id === inlineEdit.id);
          return el ? (
            <InlineText
              key={inlineEdit.id}
              el={el}
              canvas={canvas.current}
              k={inlineEdit.el ? 1 : shapeK()}
              family={fontFamilyOf}
              value={inlineEdit.text}
              onChange={(text) => setInlineEdit((x) => (x ? { ...x, text } : x))}
              onDone={finishInline}
            />
          ) : null;
        })()}
      {showTour && (
        <Suspense fallback={null}>
          <StudioTour onClose={closeTour} />
        </Suspense>
      )}
      {introApi && (
        <Suspense fallback={null}>
          <StudioIntro api={introApi} onClose={endIntro} />
        </Suspense>
      )}
      {showHome && (
        <Suspense fallback={null}>
          <StudioHome overlay hero={hero} onStart={applyRecipe} onClose={() => setShowHome(false)} />
        </Suspense>
      )}
      {remixOpen && (
        <Suspense fallback={null}>
          <RemixPanel
            base={remixOpen}
            thumb={remixThumb}
            show={remixShow}
            use={useRemix}
            saveCopy={saveRemixCopy}
            openCopy={openRemixCopy}
            saveDesign={saveRemixDesign}
            onClose={closeRemix}
            video={!!video && !video.still}
            selection={templateShown() ? [] : compEditor.state.sel}
            selectionNames={compEditor.state.sel.map((id) => cdoc.elements.find((e) => e.id === id)?.name || 'element').join(', ')}
          />
        </Suspense>
      )}
      {showLearn && (
        <Suspense fallback={null}>
          <LearnCenter
            lesson={learnLesson}
            onClose={() => {
              setShowLearn(false);
              setLearnLesson(null);
            }}
            onTour={() => {
              setShowLearn(false);
              setShowTour(true);
            }}
            onIntro={() => {
              setShowLearn(false);
              startIntro();
            }}
            onStart={(r) => {
              setShowLearn(false);
              applyRecipe(r);
            }}
          />
        </Suspense>
      )}
      {showProjects && <ProjectsPanel
          currentId={project?.id}
          onOpen={(p) => beforeReplacing(() => openProject(p), 'open')}
          onDuplicate={duplicateProject}
          onEdition={(p) => beforeReplacing(() => newEdition(p), 'open')}
          onNew={() => beforeReplacing(newProject, 'new')}
          onClose={() => setShowProjects(false)}
          onRestored={() => {
            reloadDesigns();
            reloadKits();
          }}
        />}
    </div>
  );
}

// Studio: the home screen ("What will you create today?") first, unless a link says where
// to go (?template=, ?warning=, ?forecast=) or you chose to open straight into the editor.
const HOME_SKIP = 'ws.studio.home.skip';
// hero: the home screen's own top for another page built on Studio (pages/Onion.jsx), which then always
// opens on its home screen.
export default function Studio({ hero = null }) {
  const [start] = useState(() => recipeFromUrl());
  const direct = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('forecast');
  const [recipe, setRecipe] = useState(start);
  const [entered, setEntered] = useState(() => !!start || direct || (!hero && remembered(HOME_SKIP, false)));
  if (!entered)
    return (
      <Suspense fallback={<div className="min-h-[60vh] bg-slate-950" />}>
        <StudioHome
          hero={hero}
          onStart={(r) => {
            // A finished design opens whole; its template is not started first (that start would
            // otherwise land after the piece and replace it).
            setRecipe(r?.piece ? { piece: r.piece } : r);
            setEntered(true);
          }}
        />
      </Suspense>
    );
  return <StudioEditor initial={recipe} hero={hero} />;
}
