// Personal branding for post images: the person's own logo, page name, link
// and colors in place of Weather Spectrum's. It's the active brand kit
// (brand/kits.js), the same one Studio uses, so every graphic matches. Saved
// in this browser only; nothing is uploaded.
import { useEffect, useState } from 'react';
import { useKits, activeKit, lastKit, setActiveKit, saveKit, turnBrandingOn } from './kits';

export const DEFAULT_BRAND = { enabled: false, name: '', link: '', logo: null, primary: '#0b1220', accent: '#38bdf8' };
const DEFAULT_PRIMARY = DEFAULT_BRAND.primary;
const DEFAULT_ACCENT = DEFAULT_BRAND.accent;

// A kit as the post makers' branding. enabled: it's the active kit (turned off,
// the kit used last still shows in the editor, ready to turn back on).
const brandOf = (kit, enabled) =>
  kit
    ? { enabled, name: kit.brandName || '', link: kit.handle || '', logo: kit.logo || null, primary: kit.colors?.primary || DEFAULT_PRIMARY, accent: kit.colors?.accent || DEFAULT_ACCENT, kitId: kit.id, kitName: kit.kitName }
    : DEFAULT_BRAND;

// [brand, setBrand(patch), { logoImg, saveError, kits, ready }]
export function useBrand() {
  const { kits, kit, ready } = useKits();
  const [saveError, setSaveError] = useState(false);
  const [logoImg, setLogoImg] = useState(null);
  const brand = brandOf(kit || lastKit(), !!kit);
  useEffect(() => {
    if (!brand.enabled || !brand.logo) return setLogoImg(null);
    let alive = true;
    const img = new Image();
    img.onload = () => alive && setLogoImg(img);
    img.onerror = () => alive && setLogoImg(null);
    img.src = brand.logo;
    return () => {
      alive = false;
    };
  }, [brand.enabled, brand.logo]);
  // patch: { enabled, name, link, logo, primary, accent } (as before kits), or { kitId } to switch kits.
  const setBrand = async (patch) => {
    try {
      if (patch.kitId !== undefined) return setActiveKit(patch.kitId);
      if (patch.enabled === false) return setActiveKit(null);
      // Any edit turns branding on (as before). The active kit is found at once, so typing stays in step.
      const k = activeKit() || (await turnBrandingOn());
      const next = { ...k, colors: { ...k.colors } };
      if ('name' in patch) next.brandName = patch.name;
      if ('link' in patch) next.handle = patch.link;
      if ('logo' in patch) next.logo = patch.logo;
      if ('primary' in patch) next.colors.primary = patch.primary;
      if ('accent' in patch) next.colors.accent = patch.accent;
      if (Object.keys(patch).some((key) => key !== 'enabled')) await saveKit(next);
      setSaveError(false);
    } catch {
      setSaveError(true);
    }
  };
  return [brand, setBrand, { logoImg, saveError, kits, ready }];
}

// Shrink an uploaded logo (max 600 px on its longest side) and keep it as a
// PNG data URL, small enough to save in the browser.
export function readLogo(file) {
  return new Promise((resolve, reject) => {
    if (!file || !/^image\//.test(file.type)) return reject(new Error('Pick an image file (PNG or JPG).'));
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 600 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * k));
      c.height = Math.max(1, Math.round(img.naturalHeight * k));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/png'));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("That image couldn't be read."));
    };
    img.src = url;
  });
}

// ---- drawing

const rgb = (hex) => {
  const n = parseInt(String(hex).replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
export function luminance(hex) {
  const [r, g, b] = rgb(hex).map((v) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export const contrast = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const mix = (hex, toward, t) => {
  const a = rgb(hex);
  const b = rgb(toward);
  return `#${a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
};

// The colors and labels a post is drawn with. With branding off this is
// exactly the Weather Spectrum look.
export function postTheme(brand, logoImg) {
  const on = !!brand?.enabled;
  const primary = on ? brand.primary || DEFAULT_PRIMARY : DEFAULT_PRIMARY;
  const accent = on ? brand.accent || DEFAULT_ACCENT : DEFAULT_ACCENT;
  const custom = on && (primary !== DEFAULT_PRIMARY || accent !== DEFAULT_ACCENT);
  const lightHead = luminance(primary) > 0.4;
  const text = lightHead ? '#0b1220' : '#ffffff';
  // Second line: the accent color if it reads well on the header, else the text color.
  const sub = !custom ? '#7dd3fc' : contrast(accent, primary) >= 3 ? accent : lightHead ? '#1e293b' : 'rgba(255,255,255,0.85)';
  const name = on ? [brand.name, brand.link].map((s) => (s || '').trim()).filter(Boolean).join(' · ') : 'theweatherspectrum.com';
  return {
    branded: on,
    primary,
    headTop: !custom ? '#111a2e' : mix(primary, lightHead ? '#000000' : '#ffffff', 0.06),
    headBottom: primary,
    text,
    sub,
    foot: primary,
    footText: !custom ? '#7dd3fc' : contrast(accent, primary) >= 3 ? accent : text,
    footMuted: lightHead ? '#334155' : '#94a3b8',
    number: !custom ? '#38bdf8' : contrast(accent, '#0b1220') >= 3 ? accent : '#ffffff',
    footName: name, // '' when branded with no name or link
    logo: on ? logoImg || null : null,
    accentFill(ctx, x0, x1) {
      return custom ? accent : '#38bdf8';
    },
    accentSolid: custom ? accent : '#38bdf8',
  };
}

// Size for a logo that fits in maxW x maxH, keeping its shape.
export function logoSize(img, maxW, maxH) {
  if (!img) return { w: 0, h: 0 };
  const k = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight);
  return { w: Math.round(img.naturalWidth * k), h: Math.round(img.naturalHeight * k) };
}

// '#rrggbb' -> 'rgba(r,g,b,a)'
export const withAlpha = (hex, a) => `rgba(${rgb(hex).join(',')},${a})`;
