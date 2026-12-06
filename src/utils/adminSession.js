// The admin page's sign-in, checked by the notification worker
// (cloudflare-worker/src/admin.js). Being an admin is decided by the server on
// every request; this file only keeps the session the server handed out.
//
// Kept in this tab only (sessionStorage): the signed session and when it ends,
// never the password. A worker that hasn't been updated to sessions yet answers
// 404 to /admin/session: then the password is held in memory only (gone on
// reload) and the page says it will be checked when a notification is sent.

export const NOTIFY_URL = (import.meta.env.VITE_NOTIFY_URL || 'https://weather-spectrum-notifications.alysonwalters22.workers.dev').replace(/\/$/, '');
const KEY = 'adminSession';
const LEGACY_KEY = 'adminAuth'; // the password itself, as older versions of this page stored it

const timeout = (ms) => (typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(ms) : undefined);

export function storedSession() {
  try {
    sessionStorage.removeItem(LEGACY_KEY);
    const s = JSON.parse(sessionStorage.getItem(KEY) || 'null');
    if (s && typeof s.token === 'string' && s.expires > Date.now()) return s;
  } catch {
    // nothing usable
  }
  sessionStorage.removeItem(KEY);
  return null;
}
export const forgetSession = () => sessionStorage.removeItem(KEY);

// Signing out ends the session on the server too (DELETE /admin/session), so a copy of the token
// can't be used afterwards. Forgotten here whatever the server answers; a worker without sign-out
// (404) or no connection leaves the session to end at its expiry, as before.
export async function signOut(auth) {
  forgetSession();
  if (!auth?.token) return;
  try {
    await fetch(`${NOTIFY_URL}/admin/session`, { method: 'DELETE', headers: { Authorization: `Bearer ${auth.token}` }, signal: timeout(10000) });
  } catch {
    // ends at its expiry
  }
}

// -> { session } | { legacy: true } | { error }
export async function signIn(password) {
  let res;
  try {
    res = await fetch(`${NOTIFY_URL}/admin/session`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }), signal: timeout(15000) });
  } catch {
    return { error: "The server couldn't be reached. Check the connection and try again." };
  }
  if (res.status === 404 || res.status === 405) return { legacy: true };
  const body = await res.json().catch(() => ({}));
  if (res.ok && typeof body.token === 'string') {
    const session = { token: body.token, expires: Number(body.expires) || Date.now() + 3600e3 };
    sessionStorage.setItem(KEY, JSON.stringify(session));
    return { session };
  }
  if (res.status === 401) return { error: 'Wrong password.' };
  if (res.status === 429) return { error: body.error || 'Too many attempts. Wait 10 minutes and try again.' };
  if (res.status === 503) return { error: 'Admin sign-in is not set up on the server yet.' };
  return { error: body.error || `Sign-in failed (${res.status}).` };
}

// Is the stored session still good on the server? -> true | false | null (couldn't ask)
export async function checkSession(session) {
  try {
    const res = await fetch(`${NOTIFY_URL}/admin/session`, { headers: { Authorization: `Bearer ${session.token}` }, signal: timeout(15000) });
    return res.ok;
  } catch {
    return null;
  }
}

// What the panel sends as its credential: the session, or (old worker) the password.
export const authHeader = (auth) => `Bearer ${auth.token || auth.password}`;
