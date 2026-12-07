// The data gateway, from the browser (gateway-worker/, docs/data-gateway.md). The site goes to
// each source directly unless it is built with VITE_DATA_GATEWAY; with it, a request goes to the
// gateway first and, if that fails in any way (unreachable, an error, an answer in a contract this
// code doesn't know), to the source directly, as before. Nothing is lost when the gateway is down.
//
// viaGateway(adapter, params, direct, { base, get, timeout }) ->
//   { data, via: 'gateway' | 'direct', meta: { source, fetchedAt, dataTime, ageSec, stale, error } | null, gatewayError? }
// direct(): the existing request for the same data (resolves to the same data shape).
import { fetchBuffered } from './fetchTimeout.js';

export const GATEWAY_CONTRACT = { format: 'ws-gateway', version: 1 };
const configured = () => (typeof import.meta !== 'undefined' && import.meta.env?.VITE_DATA_GATEWAY) || '';

export async function viaGateway(adapter, params, direct, { base = configured(), get, timeout = 15000 } = {}) {
  if (!base) return { data: await direct(), via: 'direct', meta: null };
  const q = new URLSearchParams(params).toString();
  let why;
  try {
    const res = await fetchBuffered(`${base.replace(/\/$/, '')}/v1/${adapter}${q ? `?${q}` : ''}`, { timeout }, get);
    if (!res.ok) throw new Error(`gateway answered ${res.status}`);
    const b = await res.json();
    if (b.format !== GATEWAY_CONTRACT.format || b.version !== GATEWAY_CONTRACT.version) throw new Error(`gateway contract ${b.format} ${b.version} not understood`);
    if (b.data == null) throw new Error('gateway answer has no data');
    const { source, fetchedAt, dataTime, ageSec, stale, error } = b;
    return { data: b.data, via: 'gateway', meta: { source, fetchedAt, dataTime, ageSec, stale, ...(error ? { error } : {}) } };
  } catch (err) {
    why = err.message;
  }
  return { data: await direct(), via: 'direct', meta: null, gatewayError: why };
}
