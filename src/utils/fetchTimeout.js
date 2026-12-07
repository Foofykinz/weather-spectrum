// Network requests that end. A request to a weather service that stops answering
// must fail with a clear error, never leave the page waiting (and never look like
// "no severe weather"). Works in pages and workers; no AbortSignal.any (older
// Safari lacks it).
//
// fetchTimed(url, { timeout, signal, ...init }, get = fetch) -> Response
//   The deadline covers the whole exchange: read the body with readTimed(...) or
//   the helpers below so a stalled body also ends.

export class FetchTimeoutError extends Error {
  constructor(url, ms) {
    let host = '';
    try {
      host = new URL(url, typeof location !== 'undefined' ? location.href : 'http://localhost').hostname;
    } catch {
      host = 'the server';
    }
    super(`${host} didn't answer within ${Math.round(ms / 1000)} s.`);
    this.name = 'TimeoutError';
    this.code = 'TIMEOUT';
  }
}

// A signal that aborts on the caller's signal or after ms; cancel() stops the timer.
export function deadline(ms, signal) {
  const ctl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    ctl.abort();
  }, ms);
  const onAbort = () => ctl.abort();
  if (signal) {
    if (signal.aborted) ctl.abort();
    else signal.addEventListener('abort', onAbort, { once: true });
  }
  return {
    signal: ctl.signal,
    timedOut: () => timedOut,
    cancel() {
      clearTimeout(timer);
      signal?.removeEventListener?.('abort', onAbort);
    },
  };
}

// Who hears how each request went ({ url, ok, status, ms, error }): the operations center
// (src/ops/diagnostics.js) in the page; nobody in workers. Never allowed to break a request.
let observer = null;
export const observeRequests = (fn) => {
  observer = fn;
};
const tell = (r) => {
  try {
    observer?.(r);
  } catch {
    /* an observer's fault is not the request's */
  }
};
const clock = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

// Runs read(response) within the deadline: the request and reading its body.
export async function readTimed(url, read, { timeout = 20000, signal, ...init } = {}, get = fetch) {
  const d = deadline(timeout, signal);
  const t0 = observer ? clock() : 0;
  let status = null;
  try {
    const res = await get(url, { ...init, signal: d.signal });
    status = res.status;
    const out = await read(res);
    if (observer) tell({ url: String(url), ok: res.ok, status, ms: clock() - t0 });
    return out;
  } catch (err) {
    const timedOut = d.timedOut();
    // Cancelled by the caller: not the source's fault, not recorded.
    if (observer && (timedOut || !signal?.aborted)) tell({ url: String(url), ok: false, status, ms: clock() - t0, error: timedOut ? 'no answer in time' : err?.message || 'failed' });
    if (timedOut) throw new FetchTimeoutError(url, timeout);
    throw err;
  } finally {
    d.cancel();
  }
}

export const fetchTimed = (url, opts, get) => readTimed(url, (res) => res, opts, get);
// A Response whose body is already read (so it can be read again freely): a stalled body times out too.
export const fetchBuffered = (url, opts, get) =>
  readTimed(url, async (res) => new Response(await res.arrayBuffer(), { status: res.status, statusText: res.statusText, headers: res.headers }), opts, get);
