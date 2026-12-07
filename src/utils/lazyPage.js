import { lazy } from 'react';

// Parts of the site that load on demand (the radar page, embedded maps) live
// in separate files whose names change with every deploy. A page opened
// before a deploy still asks for the old names, which no longer exist, so the
// download fails. When that happens, reload the page once to get the current
// version; if it fails again within a minute (a real connection problem), let
// the error through to PageErrorBoundary, which offers a reload button.
const KEY = 'ws.reloadedForUpdate';

export function loadFresh(load) {
  return load().catch((err) => {
    try {
      const last = Number(sessionStorage.getItem(KEY)) || 0;
      if (Date.now() - last > 60000) {
        sessionStorage.setItem(KEY, String(Date.now()));
        window.location.reload();
        return new Promise(() => {}); // keep the loading screen up until the reload
      }
    } catch {
      // storage blocked: don't risk a reload loop
    }
    throw err;
  });
}

// On the server (the build's prerender, scripts/prerender.mjs) a lazy part is never loaded: the
// static HTML has its loading fallback either way (renderToString doesn't wait for it), and these
// parts are browser-only. Loading them in Node evaluated Leaflet, which needs a window; when two
// pages shared that failing import, Node reported it as an unhandled rejection and the build
// failed after every page was written (from d258772). A promise that never settles keeps the
// fallback and holds nothing open.
const SERVER = typeof window === 'undefined';
export const lazyPage = (load) => lazy(() => (SERVER ? new Promise(() => {}) : loadFresh(load)));
