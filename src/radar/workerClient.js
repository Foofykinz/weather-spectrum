// Requests to a Web Worker that always end: every request gets its answer, an
// error, a timeout or a cancellation, so the radar never waits forever.
//
// - Timeout per request (the worker may still finish; its late answer is ignored).
// - Cancellation with an AbortSignal (the answer, when it comes, is ignored: the
//   workers can't stop a decode half way, and their caches are shared).
// - A worker that throws outside a request, can't read a message, or says nothing
//   at all while a request times out is replaced: everything waiting on it fails
//   with an error, and the next request starts a new worker.
// - Answers must be objects with the request's id; `accept` can check the rest.
//
// create(): a new Worker. Works with anything shaped like one (tests use a fake).

export class WorkerRequestError extends Error {
  constructor(message, code) {
    super(message);
    this.name = 'WorkerRequestError';
    if (code) this.code = code;
  }
}
const abortError = () => (typeof DOMException !== 'undefined' ? new DOMException('Aborted', 'AbortError') : Object.assign(new Error('Aborted'), { name: 'AbortError' }));

export function workerClient(create, { name = 'radar worker', timeout = 30000 } = {}) {
  let worker = null;
  let nextId = 1;
  let lastHeard = 0; // when the worker last sent anything
  let restarts = 0;
  const pending = new Map(); // id -> { resolve, reject, done }

  function replace(err) {
    const jobs = [...pending.values()];
    pending.clear();
    try {
      worker?.terminate();
    } catch {
      // already gone
    }
    worker = null;
    restarts++;
    for (const j of jobs) j.done(err);
  }

  function get() {
    if (worker) return worker;
    const w = create();
    w.onmessage = (e) => {
      if (w !== worker) return; // an old worker's late answer
      lastHeard = Date.now();
      const d = e.data;
      if (!d || typeof d !== 'object' || !pending.has(d.id)) return;
      pending.get(d.id).settle(d);
    };
    w.onerror = (e) => {
      e?.preventDefault?.();
      if (w === worker) replace(new WorkerRequestError(`The ${name} stopped${e?.message ? ` (${e.message})` : ''}.`, 'WORKER_CRASHED'));
    };
    w.onmessageerror = () => {
      if (w === worker) replace(new WorkerRequestError(`The ${name} sent something unreadable.`, 'WORKER_CRASHED'));
    };
    worker = w;
    // A new worker hasn't said anything yet. (Counting its creation as hearing from it meant a
    // first request sent in the same moment could time out without the silent worker being
    // replaced, whenever the clock ticked between the two: seen in CI.)
    lastHeard = 0;
    return w;
  }

  function call(msg, { transfer = [], signal, timeout: ms = timeout, accept } = {}) {
    if (signal?.aborted) return Promise.reject(abortError());
    return new Promise((resolve, reject) => {
      const id = nextId++;
      const sentAt = Date.now();
      let timer = 0;
      const onAbort = () => job.done(abortError());
      const job = {
        done(err, value) {
          if (!pending.has(id) && !job.waiting) return;
          job.waiting = false;
          pending.delete(id);
          clearTimeout(timer);
          signal?.removeEventListener?.('abort', onAbort);
          if (err) reject(err);
          else resolve(value);
        },
        settle(d) {
          if (!d.ok) return job.done(new WorkerRequestError(typeof d.error === 'string' ? d.error : `The ${name} failed.`, d.code));
          if (accept && !accept(d)) return job.done(new WorkerRequestError(`The ${name} returned an incomplete result.`, 'BAD_RESPONSE'));
          job.done(null, d);
        },
        waiting: true,
      };
      pending.set(id, job);
      signal?.addEventListener?.('abort', onAbort, { once: true });
      timer = setTimeout(() => {
        const silent = lastHeard <= sentAt; // nothing at all from the worker since this was sent
        job.done(new WorkerRequestError(`The ${name} took too long (over ${Math.round(ms / 1000)} s).`, 'TIMEOUT'));
        if (silent && worker) replace(new WorkerRequestError(`The ${name} stopped answering and was restarted.`, 'WORKER_RESTARTED'));
      }, ms);
      try {
        get().postMessage({ id, ...msg }, transfer);
      } catch (err) {
        job.done(new WorkerRequestError(`The ${name} couldn't take the request (${err.message}).`, 'POST_FAILED'));
      }
    });
  }

  return {
    call,
    // For tests and diagnostics.
    pending: () => pending.size,
    restarts: () => restarts,
    terminate: () => replace(new WorkerRequestError(`The ${name} was closed.`, 'CLOSED')),
  };
}
