// Brand kits in Studio: their theme, fonts and watermark. The kits and the
// active kit are shared with every post maker on the site (brand/kits.js).
import { useEffect, useState } from 'react';
import { postTheme, DEFAULT_BRAND } from '../brand/brand';
import { MAP } from './canvas';

// The kits themselves are shared with the site's post makers (brand/kits.js).
export { SOCIALS, newKit, listKits, saveKit as putKit, removeKit as deleteKit } from '../brand/kits';

const SYSTEM = 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';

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
