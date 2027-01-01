// The onion command center's door.
//   POST /enter { code }          -> 200 { token, expires } | 401 wrong code | 429 | 503 not set up
//   GET  /check  (Bearer token)   -> 200 { expires } | 401
//   POST /suggestions (Bearer token) { id, text } -> 201 the suggestion | 400 | 401 | 413 | 429 | 503
//   GET  /suggestions (Bearer token) -> 200 { suggestions: [newest 50] }
//
// Suggestions are kept in D1 (migrations/) and answered by the owner (scripts/onion-suggestions.mjs):
// there is no way to change or delete one from here.
//
// The code is compared as keyed digests, in constant time. Passes ("v1.<payload>.<signature>") are
// signed with a key made from SESSION_SECRET and the code itself, so changing the code ends every
// pass at once. The server decides; the page only remembers the pass.
//
// What this protects: who gets in to the dashboard. The dashboard's own code and data are public
// (as /studio's are): nothing secret is, or may be, put behind this alone.

const DAYS = 90;
const MAX_BODY = 1024;
const MAX_TEXT = 2000; // characters in a suggestion
const MAX_DAY = 50; // suggestions in 24 hours
const enc = new TextEncoder();
const b64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

// Easy to type on a phone: capitals, spaces and dashes don't matter.
export const plain = (code) => String(code ?? '').toLowerCase().replace(/[\s\-\u2010-\u2015_]+/g, '');

const hmac = async (secret, text) => {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(text)));
};
function same(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}
const ready = (env) => !!env.SESSION_SECRET && plain(env.ONION_CODE).length >= 6; // (closed until both are set)
const sign = async (env, body) => hmac(`${env.SESSION_SECRET}|${plain(env.ONION_CODE)}`, `v1.${body}`);

export async function issue(env, now = Date.now()) {
  const expires = now + DAYS * 864e5;
  const body = b64(enc.encode(JSON.stringify({ exp: expires })));
  return { token: `v1.${body}.${b64(await sign(env, body))}`, expires };
}
export async function verify(env, token, now = Date.now()) {
  const [v, body, sig, more] = String(token || '').split('.');
  if (v !== 'v1' || !body || !sig || more !== undefined) return null;
  try {
    if (!same(unb64(sig), await sign(env, body))) return null;
    const { exp } = JSON.parse(new TextDecoder().decode(unb64(body)));
    return Number.isFinite(exp) && exp > now ? { expires: exp } : null;
  } catch {
    return null;
  }
}

const shape = (r) => ({ id: r.id, text: r.text, at: r.created_at, status: r.status, reply: r.reply ?? null });
async function suggestions(request, env, json, log) {
  const ok = await verify(env, (request.headers.get('Authorization') || '').replace(/^Bearer /, ''));
  if (!ok) return json(401, { error: 'Enter the code again.' });
  if (!env.DB) return json(503, { error: "The suggestion box hasn't been set up yet." });
  if (request.method === 'GET') {
    const { results } = await env.DB.prepare('SELECT id, text, created_at, status, reply FROM suggestions ORDER BY created_at DESC LIMIT 50').all();
    return json(200, { suggestions: results.map(shape) });
  }
  if (request.method !== 'POST') return json(405, { error: 'Use GET or POST.' });
  const raw = await request.text();
  if (raw.length > MAX_TEXT * 6 + 200) return json(413, { error: `That's too long. Keep it under ${MAX_TEXT} characters.` });
  let body = null;
  try {
    body = JSON.parse(raw);
  } catch {
    // refused below
  }
  const text = typeof body?.text === 'string' ? body.text.trim() : '';
  if (!text || !/^[\w-]{8,64}$/.test(body?.id || '')) return json(400, { error: 'Type your suggestion first.' });
  if (text.length > MAX_TEXT) return json(413, { error: `That's too long. Keep it under ${MAX_TEXT} characters.` });
  const now = Date.now();
  // The page names each suggestion, so one sent twice (a lost answer, a second tap) is kept once.
  const find = () => env.DB.prepare('SELECT id, text, created_at, status, reply FROM suggestions WHERE id = ?').bind(body.id).first();
  const had = await find();
  if (had) return json(201, shape(had));
  const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM suggestions WHERE created_at > ?').bind(now - 864e5).first();
  if (n >= MAX_DAY) return json(429, { error: "That's a lot for one day. Send the rest tomorrow." });
  await env.DB.prepare('INSERT OR IGNORE INTO suggestions (id, text, created_at) VALUES (?, ?, ?)').bind(body.id, text, now).run();
  log('suggestion');
  return json(201, shape(await find()));
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
    const cors = { Vary: 'Origin', ...(origin && allowed.includes(origin) ? { 'Access-Control-Allow-Origin': origin } : {}) };
    const json = (status, body, more = {}) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...cors, ...more } });
    const log = (event) => console.log(JSON.stringify({ type: 'onion', event })); // (never the code, a pass or an address)
    const { pathname } = new URL(request.url);

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...cors, 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Max-Age': '86400' } });
    if (origin && !allowed.includes(origin)) return json(403, { error: 'Not allowed from this site.' });
    if (!['/enter', '/check', '/suggestions'].includes(pathname)) return json(404, { error: 'Not found.' });
    if (!ready(env)) {
      log('not_set_up');
      return json(503, { error: "The code hasn't been set up yet." });
    }
    if (pathname === '/check') {
      if (request.method !== 'GET') return json(405, { error: 'Use GET.' });
      const ok = await verify(env, (request.headers.get('Authorization') || '').replace(/^Bearer /, ''));
      return ok ? json(200, ok) : json(401, { error: 'Enter the code again.' });
    }
    if (pathname === '/suggestions') {
      try {
        return await suggestions(request, env, json, log);
      } catch {
        log('suggestions_failed');
        return json(503, { error: "The suggestion box isn't answering. Try again in a minute." });
      }
    }
    if (request.method !== 'POST') return json(405, { error: 'Use POST.' });
    if (env.TRIES) {
      const { success } = await env.TRIES.limit({ key: request.headers.get('CF-Connecting-IP') || 'unknown' });
      if (!success) {
        log('too_many');
        return json(429, { error: 'Too many tries. Wait a minute, then try again.' }, { 'Retry-After': '60' });
      }
    }
    const raw = await request.text();
    if (raw.length > MAX_BODY) return json(413, { error: 'Too long.' });
    let code = '';
    try {
      code = JSON.parse(raw)?.code;
    } catch {
      // no code: wrong, below
    }
    const given = typeof code === 'string' ? plain(code) : '';
    const [a, b] = await Promise.all([hmac(env.SESSION_SECRET, given), hmac(env.SESSION_SECRET, plain(env.ONION_CODE))]);
    if (!same(a, b)) {
      log('wrong_code');
      return json(401, { error: "That code isn't right." });
    }
    log('entered');
    return json(200, await issue(env));
  },
};
