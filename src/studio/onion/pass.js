// Getting in to The onion command center: the code goes to the onion Worker (onion-worker/), which
// decides; this browser keeps only the pass it hands back (90 days), never the code.
//
// When the Worker can't be reached: a pass this browser already has still opens the page (it's
// checked again next time), so a bad connection never locks Alex out mid-storm; a new code can't
// be checked, and the page says so.
import { fetchBuffered } from '../../utils/fetchTimeout.js';

const URL_ = (import.meta.env.VITE_ONION_URL || 'https://weather-spectrum-onion.alysonwalters22.workers.dev').replace(/\/$/, '');
const KEY = 'ws.onion.pass';

export function storedPass() {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (p && typeof p.token === 'string' && p.expires > Date.now()) return p;
  } catch {
    // nothing usable
  }
  return null;
}
export const forgetPass = () => {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // storage blocked: nothing was kept
  }
};
// -> { pass } | { error }
export async function enter(code) {
  let res;
  try {
    res = await fetchBuffered(`${URL_}/enter`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }), timeout: 12000 });
  } catch {
    return { error: "The code couldn't be checked. Look at your connection and try again." };
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok || typeof body.token !== 'string') return { error: body.error || `The code couldn't be checked (${res.status}). Try again in a minute.` };
  const pass = { token: body.token, expires: body.expires };
  try {
    localStorage.setItem(KEY, JSON.stringify(pass));
  } catch {
    // kept for this visit only
  }
  return { pass };
}
// Is a kept pass still good? -> true | false | null (couldn't ask)
export async function checkPass(pass) {
  try {
    const res = await fetchBuffered(`${URL_}/check`, { headers: { Authorization: `Bearer ${pass.token}` }, timeout: 8000 });
    return res.ok ? true : res.status === 401 ? false : null;
  } catch {
    return null;
  }
}

// ---------- the suggestion box (the same Worker)
// -> { ok: true, ... } | { error, locked: the pass is no longer good }
async function box(options) {
  const pass = storedPass();
  if (!pass) return { error: 'Enter the code again.', locked: true };
  let res;
  try {
    res = await fetchBuffered(`${URL_}/suggestions`, { ...options, headers: { ...options.headers, Authorization: `Bearer ${pass.token}` }, timeout: 12000 });
  } catch {
    return { error: "The suggestion box couldn't be reached. Look at your connection and try again." };
  }
  const body = await res.json().catch(() => null);
  if (!res.ok || !body) return { error: body?.error || `The suggestion box isn't answering (${res.status}). Try again in a minute.`, locked: res.status === 401 };
  return { ok: true, body };
}
// id: made once for each suggestion, so sending it again never makes a second one.
export const sendSuggestion = (id, text) => box({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, text }) });
export const loadSuggestions = () => box({ method: 'GET' });
