// The data gateway, from the browser (gateway-worker/, docs/data-gateway.md). A production build
// asks the deployed gateway first (VITE_DATA_GATEWAY sets another address; VITE_DATA_GATEWAY=off,
// and every development or test build, go to each source directly). If the gateway fails in any
// way (unreachable, an error, an answer in a contract this code doesn't know), the request goes to
// the source directly, as before, and that gateway path is skipped for a couple of minutes so a
// gateway that's down doesn't slow every request. Nothing is lost when the gateway is down.
//
// viaGateway(adapter, params, direct, { base, get, timeout, cooldownMs }) ->
//   { data, via: 'gateway' | 'direct', meta: { source, fetchedAt, dataTime, ageSec, stale, error } | null, gatewayError? }
// direct(): the existing request for the same data (resolves to the same data shape).
import { fetchBuffered } from './fetchTimeout.js';
import { ops } from '../ops/diagnostics.js';

export const GATEWAY_CONTRACT = { format: 'ws-gateway', version: 1 };
export const DEFAULT_GATEWAY = 'https://weather-spectrum-data-gateway.alysonwalters22.workers.dev';
const env = () => (typeof import.meta !== 'undefined' && import.meta.env) || {};
export function configuredGateway(e = env()) {
  const set = e.VITE_DATA_GATEWAY;
  if (set === 'off') return '';
  if (set) return set;
  return e.PROD ? DEFAULT_GATEWAY : '';
}

// base + adapter -> time until which the gateway isn't asked (it failed just now).
const resting = new Map();
export const resetGatewayCooldown = () => resting.clear();

export async function viaGateway(adapter, params, direct, { base = configuredGateway(), get, timeout = 8000, cooldownMs = 120000, now = Date.now } = {}) {
  if (!base) return { data: await direct(), via: 'direct', meta: null };
  const key = `${base} ${adapter}`;
  if ((resting.get(key) || 0) > now()) return { data: await direct(), via: 'direct', meta: null, gatewayError: 'skipped: the gateway failed moments ago' };
  const q = new URLSearchParams(params).toString();
  let why;
  try {
    const res = await fetchBuffered(`${base.replace(/\/$/, '')}/v1/${adapter}${q ? `?${q}` : ''}`, { timeout }, get);
    if (!res.ok) throw new Error(`gateway answered ${res.status}`);
    const b = await res.json();
    if (b.format !== GATEWAY_CONTRACT.format || b.version !== GATEWAY_CONTRACT.version) throw new Error(`gateway contract ${b.format} ${b.version} not understood`);
    if (b.data == null) throw new Error('gateway answer has no data');
    resting.delete(key);
    const { source, fetchedAt, dataTime, ageSec, stale, error } = b;
    if (source?.host && dataTime) ops.recordDataTime(source.host, dataTime); // (the operations center: how new each source's data is)
    const got = { data: b.data, via: 'gateway', meta: { source, fetchedAt, dataTime, ageSec, stale, ...(error ? { error } : {}) } };
    if (!stale) return got;
    // The gateway's source failed and this is its last good answer: the source directly may do
    // better; only if that fails too is the older answer used (meta.stale says so).
    try {
      return { data: await direct(), via: 'direct', meta: null, gatewayError: `gateway answer stale (${error || 'source failed'})` };
    } catch {
      return got;
    }
  } catch (err) {
    why = err.message;
    if (cooldownMs > 0) resting.set(key, now() + cooldownMs);
  }
  return { data: await direct(), via: 'direct', meta: null, gatewayError: why };
}
