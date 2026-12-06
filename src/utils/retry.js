// Retrying a request politely: a bounded number of tries, waits that grow and are spread at random
// (so many browsers recovering from the same outage don't all ask again in the same second), and
// the server's own Retry-After when it says how long to wait (429 Too Many Requests, 503).
// Waits end at once when the work is cancelled.

export const abortError = () => (typeof DOMException !== 'undefined' ? new DOMException('Aborted', 'AbortError') : Object.assign(new Error('Aborted'), { name: 'AbortError' }));
export const isAbort = (err) => err?.name === 'AbortError';

// The wait before try number `attempt` (1 = the first retry): "full jitter", a random time up to
// base * 2^(attempt-1), never more than max.
export function backoff(attempt, { base = 500, max = 15000, random = Math.random } = {}) {
  const cap = Math.min(max, base * 2 ** Math.max(0, attempt - 1));
  return Math.round(cap * (0.5 + random() / 2));
}

// Retry-After as ms from now: seconds ("120") or an HTTP date. null when absent or unreadable;
// capped (a server asking for an hour is answered by giving up, not by waiting an hour).
export function retryAfterMs(res, { now = Date.now(), cap = 120000 } = {}) {
  const v = res?.headers?.get?.('Retry-After');
  if (v == null || v === '') return null;
  let ms = /^\d+(\.\d+)?$/.test(String(v).trim()) ? Number(v) * 1000 : Date.parse(v) - now;
  if (!Number.isFinite(ms)) return null;
  ms = Math.max(0, ms);
  return ms > cap ? Infinity : ms;
}

// Statuses worth trying again: the server is busy or briefly broken. Others (404 and the like)
// won't change by asking again.
export const retryable = (status) => status === 408 || status === 425 || status === 429 || status >= 500;

// The promise's outcome, or an AbortError as soon as signal aborts (for work that doesn't take a
// signal itself, or may not honor it: the caller stops waiting either way).
export function raceSignal(promise, signal) {
  if (!signal) return promise;
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(abortError());
    const onAbort = () => reject(abortError());
    signal.addEventListener('abort', onAbort, { once: true });
    Promise.resolve(promise).then(
      (v) => {
        signal.removeEventListener('abort', onAbort);
        resolve(v);
      },
      (e) => {
        signal.removeEventListener('abort', onAbort);
        reject(e);
      },
    );
  });
}

// Waits ms, or rejects with an AbortError as soon as signal aborts.
export function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError());
    const t = setTimeout(() => {
      signal?.removeEventListener?.('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(abortError());
    };
    signal?.addEventListener?.('abort', onAbort, { once: true });
  });
}
