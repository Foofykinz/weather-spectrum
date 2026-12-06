// Admin sign-in for the notification worker: the server checks the password and
// hands back a short-lived signed session; every admin action checks the session.
// Nothing about being an admin is decided in the browser.
//
// Secrets (wrangler secret put ...):
//   ADMIN_PASSWORD          the admin password (compared in constant time, as digests)
//   ADMIN_SESSION_SECRET    signs sessions (HMAC-SHA256). Rotating it signs everyone out.
// Optional:
//   ADMIN_ORIGINS           comma-separated origins allowed to call admin endpoints
//                           (default: the live site)
//   ALLOW_LEGACY_ADMIN_PASSWORD  'false' stops accepting the bare password on
//                           /send-notification (do this once the new admin page is live)
//   ADMIN_KV (or SENT_ALERTS)    KV namespace for counting failed sign-ins
//
//   ADMIN_SESSIONS_NOT_BEFORE    seconds since 1970: sessions issued before it are refused
//                           (ends every session without rotating the secret)
//
// Sessions: "v1.<payload>.<signature>" (base64url), payload { sub: 'admin', iat, exp, jti }.
// They expire (4 hours); signing out (DELETE /admin/session) revokes one (its jti kept in KV until
// it would have expired); ADMIN_SESSIONS_NOT_BEFORE or rotating ADMIN_SESSION_SECRET ends all.
//
// The legacy bare password (until ALLOW_LEGACY_ADMIN_PASSWORD is 'false') goes through the same
// failed-attempt limit and audit as sign-in: it is not a way around them (production hardening,
// December 2026).

const enc = new TextEncoder();
export const SESSION_HOURS = 4;
export const MAX_FAILURES = 5; // per address, per window
export const WINDOW_SECONDS = 600;
const DEFAULT_ORIGINS = ['https://theweatherspectrum.com', 'https://www.theweatherspectrum.com'];

const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = (s) => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};
const sha256 = async (s) => new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)));
// Equal in time whatever the contents (inputs are fixed-length digests).
function sameBytes(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}
const hmacKey = (secret) => crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);

export async function passwordMatches(given, env) {
  if (!env.ADMIN_PASSWORD || typeof given !== 'string' || !given) return false; // fail closed
  const [a, b] = await Promise.all([sha256(given), sha256(env.ADMIN_PASSWORD)]);
  return sameBytes(a, b);
}

export async function issueSession(env, now = Date.now()) {
  if (!env.ADMIN_SESSION_SECRET) throw new Error('ADMIN_SESSION_SECRET is not set');
  const payload = { sub: 'admin', iat: Math.floor(now / 1000), exp: Math.floor(now / 1000) + SESSION_HOURS * 3600, jti: b64url(crypto.getRandomValues(new Uint8Array(12))) };
  const body = b64url(enc.encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(env.ADMIN_SESSION_SECRET), enc.encode(`v1.${body}`));
  return { token: `v1.${body}.${b64url(sig)}`, expires: payload.exp * 1000 };
}

// The session's payload if the token is genuine and current; null otherwise.
export async function verifySession(token, env, now = Date.now()) {
  if (!env.ADMIN_SESSION_SECRET || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') return null;
  let sig;
  let payload;
  try {
    sig = unb64url(parts[2]);
    payload = JSON.parse(new TextDecoder().decode(unb64url(parts[1])));
  } catch {
    return null;
  }
  const ok = await crypto.subtle.verify('HMAC', await hmacKey(env.ADMIN_SESSION_SECRET), sig, enc.encode(`v1.${parts[1]}`));
  if (!ok || payload?.sub !== 'admin' || !(payload.exp * 1000 > now)) return null;
  const notBefore = Number(env.ADMIN_SESSIONS_NOT_BEFORE || 0);
  if (notBefore && !(payload.iat >= notBefore)) return null;
  const kv = kvOf(env);
  if (kv && payload.jti && (await kv.get(`revoked:${payload.jti}`))) return null;
  return payload;
}

// Signing out: the session's id is kept as revoked until the session would have expired.
export async function revokeSession(payload, env, now = Date.now()) {
  const kv = kvOf(env);
  if (!kv || !payload?.jti) return false;
  await kv.put(`revoked:${payload.jti}`, '1', { expirationTtl: Math.max(60, Math.ceil(payload.exp - now / 1000) + 60) });
  return true;
}

const bearer = (request) => (request.headers.get('Authorization') || '').match(/^Bearer (.+)$/)?.[1] || null;

// Who is asking: { admin: true, via: 'session' | 'password' } or { admin: false, limited? }.
export async function adminOf(request, env) {
  const token = bearer(request);
  if (!token) return { admin: false };
  if (token.startsWith('v1.')) return (await verifySession(token, env)) ? { admin: true, via: 'session' } : { admin: false };
  // The bare password, as the admin page sent it before sessions (until ALLOW_LEGACY_ADMIN_PASSWORD
  // is 'false'): limited, counted and logged exactly like a sign-in.
  if (env.ALLOW_LEGACY_ADMIN_PASSWORD === 'false') return { admin: false };
  const who = await clientKey(request);
  if (await tooManyFailures(env, who)) {
    audit('legacy_rate_limited', { who });
    return { admin: false, limited: true };
  }
  if (await passwordMatches(token, env)) {
    audit('legacy_password_used', { who });
    return { admin: true, via: 'password' };
  }
  await countFailure(env, who);
  audit('legacy_password_failed', { who });
  return { admin: false };
}

// ---- failed sign-ins: counted per address in KV, by window (KV is eventually consistent: a
// burst can get a few extra tries, which is fine against password guessing)
export async function clientKey(request) {
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  return b64url((await sha256(`admin-rl:${ip}`)).slice(0, 12)); // never the address itself
}
const kvOf = (env) => env.ADMIN_KV || env.SENT_ALERTS || null;
const windowKey = (who, now) => `rl:admin:${who}:${Math.floor(now / 1000 / WINDOW_SECONDS)}`;
export async function tooManyFailures(env, who, now = Date.now()) {
  const kv = kvOf(env);
  if (!kv) return false;
  return Number((await kv.get(windowKey(who, now))) || 0) >= MAX_FAILURES;
}
export async function countFailure(env, who, now = Date.now()) {
  const kv = kvOf(env);
  if (!kv) return;
  const k = windowKey(who, now);
  await kv.put(k, String(Number((await kv.get(k)) || 0) + 1), { expirationTtl: WINDOW_SECONDS * 2 });
}

// ---- audit: one JSON line per admin event in the Worker's logs (no passwords, no tokens, no addresses)
export function audit(event, fields = {}) {
  console.log(JSON.stringify({ type: 'admin_audit', event, at: new Date().toISOString(), ...fields }));
}

// ---- CORS for admin endpoints: only the site's own origins
export function allowedOrigin(request, env) {
  const list = (env.ADMIN_ORIGINS ? env.ADMIN_ORIGINS.split(',') : DEFAULT_ORIGINS).map((s) => s.trim()).filter(Boolean);
  const origin = request.headers.get('Origin');
  return origin && list.includes(origin) ? origin : null;
}
export function corsHeaders(request, env) {
  const origin = allowedOrigin(request, env);
  return origin ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : { Vary: 'Origin' };
}
export const json = (body, status, request, env, extra = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...corsHeaders(request, env), ...extra } });

// ---- a notification as the admin page sends it, checked before anything goes out
export function checkNotification(body) {
  if (!body || typeof body !== 'object') return { error: 'A JSON body is required.' };
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const message = typeof body.message === 'string' ? body.message.trim() : '';
  if (!title || !message) return { error: 'Title and message are required' };
  if (title.length > 100) return { error: 'The title is longer than 100 characters.' };
  if (message.length > 500) return { error: 'The message is longer than 500 characters.' };
  if (/\[[^\]]*\]/.test(title + message)) return { error: 'Fill in the [bracketed] parts first.' };
  let url = 'https://theweatherspectrum.com';
  if (body.url) {
    try {
      const u = new URL(String(body.url));
      if (u.protocol !== 'https:') return { error: 'The link must start with https://' };
      url = u.toString();
    } catch {
      return { error: "The link isn't a valid address." };
    }
  }
  return { title, message, url };
}

// POST /admin/session { password } -> { token, expires } | 401 | 429 | 503
export async function handleSignIn(request, env) {
  if (!env.ADMIN_PASSWORD || !env.ADMIN_SESSION_SECRET) {
    audit('signin_unavailable');
    return json({ error: 'Admin sign-in is not set up on the server.' }, 503, request, env);
  }
  const who = await clientKey(request);
  if (await tooManyFailures(env, who)) {
    audit('signin_rate_limited', { who });
    return json({ error: 'Too many attempts. Wait 10 minutes and try again.' }, 429, request, env, { 'Retry-After': String(WINDOW_SECONDS) });
  }
  let password = null;
  try {
    password = (await request.json())?.password;
  } catch {
    // no body: wrong password below
  }
  if (!(await passwordMatches(password, env))) {
    await countFailure(env, who);
    audit('signin_failed', { who });
    return json({ error: 'Wrong password.' }, 401, request, env);
  }
  const s = await issueSession(env);
  audit('signin', { who });
  return json(s, 200, request, env);
}

// GET /admin/session (Bearer session) -> { expires } | 401: is this session still good?
export async function handleSessionCheck(request, env) {
  const token = bearer(request);
  const p = token?.startsWith('v1.') ? await verifySession(token, env) : null;
  return p ? json({ expires: p.exp * 1000 }, 200, request, env) : json({ error: 'Signed out.' }, 401, request, env);
}

// DELETE /admin/session (Bearer session) -> 204: sign out (the session stops working at once).
export async function handleSignOut(request, env) {
  const token = bearer(request);
  const p = token?.startsWith('v1.') ? await verifySession(token, env) : null;
  if (p) {
    const done = await revokeSession(p, env);
    audit('signout', { revoked: done });
  }
  return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store', ...corsHeaders(request, env) } });
}

// ---- the same notification twice (a double click, a retry after a slow answer): refused for
// DUPLICATE_SECONDS unless the admin says to send it again (resend: true). Held as "sending" while
// it goes out, so a second click during the send is refused too. (KV is eventually consistent
// between Cloudflare locations; one admin at one place is the case this covers.)
export const DUPLICATE_SECONDS = 15 * 60;
export async function notificationKey(n) {
  return `notify:${b64url((await sha256(`${n.title}
${n.message}
${n.url}`)).slice(0, 16))}`;
}
export async function lastSent(env, key) {
  const kv = kvOf(env);
  return kv ? kv.get(key) : null;
}
export async function markSent(env, key, value) {
  const kv = kvOf(env);
  if (kv) await kv.put(key, value, { expirationTtl: DUPLICATE_SECONDS });
}
export async function clearSent(env, key) {
  const kv = kvOf(env);
  if (kv?.delete) await kv.delete(key);
}

// ---- a small fixed-window counter per address (public endpoints), in KV
export async function overLimit(env, request, name, max, seconds) {
  const kv = kvOf(env);
  if (!kv) return false;
  const who = await clientKey(request);
  const k = `rl:${name}:${who}:${Math.floor(Date.now() / 1000 / seconds)}`;
  const n = Number((await kv.get(k)) || 0);
  if (n >= max) return true;
  await kv.put(k, String(n + 1), { expirationTtl: Math.max(60, seconds * 2) });
  return false;
}

// Request bodies larger than this are refused before they're read (every endpoint takes a few hundred bytes).
export const MAX_BODY = 16 * 1024;
export const tooLarge = (request) => Number(request.headers.get('Content-Length') || 0) > MAX_BODY;
