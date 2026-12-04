// Brand kits, one set for the whole site: Studio and every post maker (radar
// page, warning and climate pages) use the same kits and the same active kit,
// so a graphic looks the same wherever it's made. Kept in this browser
// (IndexedDB, Studio's database); nothing is uploaded. Branding is decoration
// only: it never changes the data, the map or the source credit.
//
// The active kit brands everything; none = the Weather Spectrum look. Changes
// reach every open page of the site in this browser (other tabs too).
import { useEffect, useState } from 'react';
import { run, newId } from '../studio/db';

// Studio's text style and map defaults for a kit (canvas.js re-exports these).
export const DEFAULT_STYLE = { font: 'inter', title: '#ffffff', text: '#ffffff', accent: null, bg: '#0b1220', titleScale: 1, textScale: 1 };
export const DEFAULT_BACKDROP = 'terrain';
// The Weather Spectrum colors (brand.js DEFAULT_BRAND has the same).
export const DEFAULT_KIT_COLORS = { primary: '#0b1220', accent: '#38bdf8' };

export const SOCIALS = [
  ['tiktok', 'TikTok'],
  ['instagram', 'Instagram'],
  ['youtube', 'YouTube'],
  ['facebook', 'Facebook'],
  ['x', 'X'],
];

export const newKit = (patch = {}) => ({
  id: newId(),
  created: Date.now(),
  updated: Date.now(),
  kitName: 'My brand',
  brandName: '', // on the content
  handle: '', // on the content, after the name: @handle or a link
  website: '',
  socials: Object.fromEntries(SOCIALS.map(([k]) => [k, ''])),
  logo: null, // main logo (data URL): thumbnails, graphics
  mark: null, // small square mark: the badge on video maps (falls back to the logo)
  watermark: { on: false, source: 'logo', image: null, opacity: 0.3 },
  colors: { ...DEFAULT_KIT_COLORS },
  style: { ...DEFAULT_STYLE },
  font: null, // an uploaded font: { name, data (ArrayBuffer) }
  defaults: { backdrop: DEFAULT_BACKDROP, headerStyle: 'bar', captions: true },
  ...patch,
});

const byCreated = (l) => (l || []).sort((a, b) => a.created - b.created);
export const listKits = () => run('brandKits', 'readonly', (s) => s.getAll()).then(byCreated);
const putRaw = (k) => run('brandKits', 'readwrite', (s) => s.put(k));
const deleteRaw = (id) => run('brandKits', 'readwrite', (s) => s.delete(id));

// ---------- localStorage keys
const ACTIVE = 'ws.studio.kit'; // the active kit's id (Studio's key, kept so nothing is lost)
const LAST = 'ws.brand.lastKit'; // the kit "Use my branding" turns back on
const UNIFIED = 'ws.brand.unified'; // the post makers' own branding has been moved into the kits
const OLD = 'ws-post-brand'; // the post makers' branding before kits were shared
const read = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback;
  } catch {
    return fallback;
  }
};
const write = (key, v) => {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    // not remembered
  }
};

// ---------- the shared state: every hook on the page reads the same copy
const state = { kits: [], activeId: read(ACTIVE, null), ready: false, error: null };
const listeners = new Set();
const emit = (remote = false) => listeners.forEach((fn) => fn(remote));
// Browser only: Node (the prerender at build time) also has BroadcastChannel,
// and an open channel there keeps the build process from ever exiting.
const channel = typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('ws-brand-kits') : null;
const tellOtherTabs = () => channel?.postMessage('changed');

// The post makers' own branding (before kits were shared), moved into a kit once:
// the same kit if one matches it already (Studio may have made it), else a new one.
// If it was on, that kit becomes the active one, so posts look as they did.
async function moveOldBranding(kits) {
  if (read(UNIFIED, false)) return kits;
  const old = read(OLD, null);
  const colors = { primary: old?.primary || DEFAULT_KIT_COLORS.primary, accent: old?.accent === '#f97316' ? DEFAULT_KIT_COLORS.accent : old?.accent || DEFAULT_KIT_COLORS.accent };
  const custom = colors.primary !== DEFAULT_KIT_COLORS.primary || colors.accent !== DEFAULT_KIT_COLORS.accent;
  if (old && (old.logo || old.name || old.link || custom)) {
    const same = (k) => k.brandName === (old.name || '') && k.handle === (old.link || '') && (k.logo || null) === (old.logo || null) && k.colors?.primary === colors.primary && k.colors?.accent === colors.accent;
    let kit = kits.find(same);
    if (!kit) {
      kit = newKit({ kitName: old.name || 'My brand', brandName: old.name || '', handle: old.link || '', logo: old.logo || null, colors });
      await putRaw(kit);
      kits = [...kits, kit];
    }
    write(LAST, kit.id);
    if (old.enabled) {
      state.activeId = kit.id;
      write(ACTIVE, kit.id);
    }
  }
  write(UNIFIED, true);
  write('ws.studio.kitsMigrated', true); // Studio's own first-time move (older pages) is done too
  return kits;
}

let loading = null;
function load(remote = false) {
  loading = (async () => {
    const before = state.activeId;
    try {
      let kits = await listKits();
      kits = await moveOldBranding(kits);
      state.kits = kits;
      state.activeId = read(ACTIVE, null);
      state.error = null;
    } catch (err) {
      state.error = err.message;
    }
    state.ready = true;
    emit(remote && before !== state.activeId);
  })();
  return loading;
}
const ensureLoaded = () => loading || load();
channel && (channel.onmessage = () => load(true));
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === ACTIVE && read(ACTIVE, null) !== state.activeId) {
      state.activeId = read(ACTIVE, null);
      emit(true);
    }
  });
}

export const activeKit = () => state.kits.find((k) => k.id === state.activeId) || null;
// The kit used last (what "Use my branding" turns back on), or the first one.
export const lastKit = () => state.kits.find((k) => k.id === read(LAST, null)) || state.kits[0] || null;
export function setActiveKit(id) {
  if (id) write(LAST, id);
  state.activeId = id || null;
  write(ACTIVE, state.activeId);
  emit();
}
export async function saveKit(kit) {
  const k = { ...kit, updated: Date.now() };
  const had = state.kits.some((x) => x.id === k.id);
  state.kits = byCreated(had ? state.kits.map((x) => (x.id === k.id ? k : x)) : [...state.kits, k]);
  emit();
  await putRaw(k);
  tellOtherTabs();
  return k;
}
export async function removeKit(id) {
  state.kits = state.kits.filter((k) => k.id !== id);
  if (state.activeId === id) setActiveKit(null);
  if (read(LAST, null) === id) write(LAST, null);
  emit();
  await deleteRaw(id);
  tellOtherTabs();
}
// After kits were changed outside these functions (a restored backup).
export const reloadKits = () => load();

// { kits, kit (the active one or null), ready, error }. onRemote(kit): another tab
// picked a different active kit (Studio applies that kit's look then).
export function useKits(onRemote) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const fn = (remote) => {
      setTick((t) => t + 1);
      if (remote) onRemote?.(activeKit());
    };
    listeners.add(fn);
    ensureLoaded();
    return () => listeners.delete(fn);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return { kits: state.kits, kit: activeKit(), ready: state.ready, error: state.error };
}

// "Use my branding" on: the kit used last, else the first, else a new one.
export async function turnBrandingOn() {
  await ensureLoaded();
  const last = state.kits.find((k) => k.id === read(LAST, null));
  let kit = last || state.kits[0];
  if (!kit) kit = await saveKit(newKit());
  setActiveKit(kit.id);
  return kit;
}
