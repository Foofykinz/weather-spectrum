// Files in use across every open Studio tab. Each tab says which of your
// files (pictures, clips, sound) its open work uses, unsaved or not; the
// cleanup of unsaved files and "Delete" in the media library leave those
// alone, so a second tab never deletes what the first is still using.
//
// Kept in localStorage (shared by the site's tabs): one entry per tab,
// refreshed while the tab is open and removed when it closes. An entry not
// refreshed for FRESH ms belongs to a tab that's gone (closed, crashed).

const PREFIX = 'ws.studio.inuse.';
export const FRESH = 90e3;
const BEAT = 30e3;
const me = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
let current = [];

const store = () => {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null; // storage turned off
  }
};

function write() {
  const s = store();
  if (!s) return;
  try {
    s.setItem(PREFIX + me, JSON.stringify({ at: Date.now(), ids: current }));
  } catch {
    // full: the other tabs fall back to their own rules (an hour's grace)
  }
}

// This tab's files now (call when they change).
export function publishInUse(ids) {
  const next = [...new Set(ids.filter(Boolean))].sort();
  if (next.join('|') === current.join('|')) return;
  current = next;
  write();
}

// Files the other open tabs use. Entries of tabs that are gone are cleared.
export function inUseElsewhere(now = Date.now()) {
  const s = store();
  const out = new Set();
  if (!s) return out;
  for (let i = s.length - 1; i >= 0; i--) {
    const k = s.key(i);
    if (!k?.startsWith(PREFIX) || k === PREFIX + me) continue;
    try {
      const v = JSON.parse(s.getItem(k));
      if (!v || now - v.at > FRESH) s.removeItem(k);
      else for (const id of v.ids || []) out.add(id);
    } catch {
      s.removeItem(k);
    }
  }
  return out;
}

// Keeps this tab's entry fresh while it's open. -> stop()
export function startInUse() {
  write();
  const timer = setInterval(write, BEAT);
  const bye = () => store()?.removeItem(PREFIX + me);
  window.addEventListener('pagehide', bye);
  return () => {
    clearInterval(timer);
    window.removeEventListener('pagehide', bye);
    bye();
  };
}
