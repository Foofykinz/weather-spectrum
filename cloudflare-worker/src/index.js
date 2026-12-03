// Weather Spectrum notifications worker.
//   POST /admin/session      sign in: the server checks the admin password, returns a session
//   GET  /admin/session      is a session still good?
//   POST /send-notification  push a notification to every subscriber (admin session required)
//   POST /census-lookup      ZIP code and population near a point (not used by this site's pages)
// Admin rules, secrets and sessions: src/admin.js. Tests: node test/admin.test.mjs.

import { adminOf, audit, checkNotification, corsHeaders, handleSessionCheck, handleSignIn, json } from './admin.js';

const ADMIN_PATHS = new Set(['/admin/session', '/send-notification']);

async function sendNotification(request, env) {
  const who = await adminOf(request, env);
  if (!who.admin) {
    audit('notify_denied');
    return json({ error: 'Unauthorized' }, 401, request, env);
  }
  let body;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  const n = checkNotification(body);
  if (n.error) return json({ error: n.error }, 400, request, env);
  if (!env.ONESIGNAL_REST_API_KEY || !env.ONESIGNAL_APP_ID) return json({ error: 'Notifications are not set up on the server.' }, 503, request, env);
  try {
    const res = await fetch('https://onesignal.com/api/v1/notifications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Basic ${env.ONESIGNAL_REST_API_KEY}` },
      body: JSON.stringify({
        app_id: env.ONESIGNAL_APP_ID,
        headings: { en: n.title },
        contents: { en: n.message },
        url: n.url,
        included_segments: ['Subscribed Users'], // not chosen by the caller
      }),
      signal: AbortSignal.timeout(15000),
    });
    const result = await res.json().catch(() => ({}));
    audit(res.ok ? 'notify_sent' : 'notify_failed', { via: who.via, status: res.status, recipients: result.recipients ?? null, titleLength: n.title.length });
    return json(res.ok ? result : { error: 'The notification service refused the message.', status: res.status }, res.ok ? 200 : 502, request, env);
  } catch (error) {
    audit('notify_failed', { via: who.via, error: error.name });
    return json({ error: 'The notification service could not be reached.' }, 502, request, env);
  }
}

// ZIP code and population near a point. A population is given only when the Census answered;
// otherwise it's null (never an invented number).
async function censusLookup(request, env) {
  const cors = { 'Access-Control-Allow-Origin': 'https://theweatherspectrum.com', 'Content-Type': 'application/json' };
  let lat;
  let lon;
  try {
    ({ lat, lon } = await request.json());
  } catch {
    // checked below
  }
  lat = Number(lat);
  lon = Number(lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return new Response(JSON.stringify({ error: 'lat and lon must be numbers' }), { status: 400, headers: cors });
  }
  let zipCode = 'Unknown';
  let population = null;
  try {
    const params = new URLSearchParams({ format: 'json', lat: String(lat), lon: String(lon), zoom: '18', addressdetails: '1' });
    const nominatim = await fetch(`https://nominatim.openstreetmap.org/reverse?${params}`, { headers: { 'User-Agent': 'WeatherSpectrum/1.0 (theweatherspectrum.com)' }, signal: AbortSignal.timeout(8000) });
    const place = await nominatim.json();
    if (place.address?.postcode) zipCode = place.address.postcode.split('-')[0];
    if (/^\d{5}$/.test(zipCode) && env.CENSUS_API_KEY) {
      const q = new URLSearchParams({ get: 'P1_001N,NAME', for: `zip code tabulation area:${zipCode}`, key: env.CENSUS_API_KEY });
      const pop = await (await fetch(`https://api.census.gov/data/2020/dec/pl?${q}`, { signal: AbortSignal.timeout(8000) })).json();
      // 30% of the ZIP's population as a rough figure for a 5-mile radius (the estimate this endpoint always used).
      if (pop?.[1]?.[0]) population = Math.round(parseInt(pop[1][0], 10) * 0.3);
    }
  } catch (error) {
    console.error('census lookup failed', error.name);
  }
  return new Response(JSON.stringify({ zip: zipCode, population, populationEstimated: population != null }), { headers: cors });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') {
      const admin = ADMIN_PATHS.has(url.pathname);
      return new Response(null, {
        headers: {
          ...(admin ? corsHeaders(request, env) : { 'Access-Control-Allow-Origin': 'https://theweatherspectrum.com' }),
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization',
          'Access-Control-Max-Age': '600',
        },
      });
    }
    if (url.pathname === '/admin/session') {
      if (request.method === 'POST') return handleSignIn(request, env);
      if (request.method === 'GET') return handleSessionCheck(request, env);
      return new Response('Method not allowed', { status: 405 });
    }
    if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });
    if (url.pathname === '/send-notification') return sendNotification(request, env);
    if (url.pathname === '/census-lookup') return censusLookup(request, env);
    return new Response('Not found', { status: 404 });
  },
};
