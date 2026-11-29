// Brand kits: a creator's branding, set up once and applied to every video,
// graphic and thumbnail. Several kits (one per channel or client), kept in
// this browser (IndexedDB). Branding is decoration only: it never changes
// the data, the map or the source credit.
import { useEffect, useState } from 'react';
import { run, newId } from './db';
import { postTheme, DEFAULT_BRAND } from '../brand/brand';
import { DEFAULT_STYLE, DEFAULT_BACKDROP, MAP } from './canvas';

const SYSTEM = 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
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
  colors: { primary: DEFAULT_BRAND.primary, accent: DEFAULT_BRAND.accent },
  style: { ...DEFAULT_STYLE },
  font: null, // an uploaded font: { name, data (ArrayBuffer) }
  defaults: { backdrop: DEFAULT_BACKDROP, headerStyle: 'bar', captions: true },
  ...patch,
});

export const listKits = () => run('brandKits', 'readonly', (s) => s.getAll()).then((l) => (l || []).sort((a, b) => a.created - b.created));
export const putKit = (k) => run('brandKits', 'readwrite', (s) => s.put({ ...k, updated: Date.now() }));
export const deleteKit = (id) => run('brandKits', 'readwrite', (s) => s.delete(id));

// The first time: the branding saved for the site's post makers becomes the first kit.
export async function migrateOldBrand() {
  let old = null;
  try {
    old = JSON.parse(localStorage.getItem('ws-post-brand') || 'null');
  } catch {
    return null;
  }
  if (!old || !(old.enabled || old.logo || old.name)) return null;
  const kit = newKit({
    kitName: old.name || 'My brand',
    brandName: old.name || '',
    handle: old.link || '',
    logo: old.logo || null,
    colors: { primary: old.primary || DEFAULT_BRAND.primary, accent: old.accent || DEFAULT_BRAND.accent },
  });
  await putKit(kit);
  return { kit, enabled: !!old.enabled };
}

// The colors and labels the templates draw with (as the post makers' theme).
export const kitTheme = (kit, logoImg) =>
  kit ? postTheme({ enabled: true, name: kit.brandName, link: kit.handle, primary: kit.colors.primary, accent: kit.colors.accent }, logoImg) : postTheme(DEFAULT_BRAND, null);

// An image from a data URL (null while loading or without one).
export function useImage(src) {
  const [img, setImg] = useState(null);
  useEffect(() => {
    setImg(null);
    if (!src) return undefined;
    let alive = true;
    const i = new Image();
    i.onload = () => alive && setImg(i);
    i.src = src;
    return () => {
      alive = false;
    };
  }, [src]);
  return img;
}

// ---------- Fonts: a kit can carry its own heading font (an uploaded file).
const loaded = new Map(); // family -> Promise
const family = (kit) => `WSKit-${kit.id}`;
export const kitFontId = (kit) => `kit:${kit.id}`;
export const kitFontDef = (kit) =>
  kit?.font ? { id: kitFontId(kit), label: kit.font.name, head: `"${family(kit)}"`, body: SYSTEM, headWeight: 400, kit } : null;
export function ensureKitFont(kit) {
  const f = family(kit);
  if (!loaded.has(f)) {
    const face = new FontFace(f, kit.font.data);
    loaded.set(
      f,
      face.load().then((ff) => {
        document.fonts.add(ff);
        return true;
      })
    );
  }
  return loaded.get(f);
}
// Checks an uploaded font file; returns { name, data }.
export async function readFont(file) {
  if (!file) throw new Error('Pick a font file.');
  if (!/\.(ttf|otf|woff2?)$/i.test(file.name)) throw new Error('Pick a TTF, OTF, WOFF or WOFF2 font file.');
  if (file.size > 4e6) throw new Error('That font file is over 4 MB. Try the WOFF2 version.');
  const data = await file.arrayBuffer();
  try {
    await new FontFace('WSKitCheck', data.slice(0)).load();
  } catch {
    throw new Error("That font file couldn't be read.");
  }
  return { name: file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '), data };
}

// ---------- Watermark: small and faint at the map's top right (away from the
// badge, captions and credit). Never large or over the middle of the map,
// where it would wash out the colors the data is shown in.
export function drawWatermark(ctx, img, wm) {
  if (!img || !wm?.on) return;
  const max = MAP.w * 0.17;
  const k = Math.min(max / img.naturalWidth, max / img.naturalHeight);
  const w = img.naturalWidth * k;
  const h = img.naturalHeight * k;
  const x = MAP.x + MAP.w - w - 24;
  const y = MAP.y + 24;
  ctx.save();
  ctx.globalAlpha = Math.max(0.05, Math.min(0.5, wm.opacity ?? 0.3));
  ctx.drawImage(img, x, y, w, h);
  ctx.restore();
}
