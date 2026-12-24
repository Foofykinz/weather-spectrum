// The scans of a radar loop, loaded a few at a time (radar/archive.js). Pure: no browser APIs
// beyond DOMException, so the unit tests run it in Node (scripts/test-archive-frames.mjs).

// Load frames a few at a time (3 by default), in order, reporting progress. A scan that can't be read is tried
// once more (a brief failure isn't a missing scan), then left out: the loop plays the scans that
// did load, and the ones left out are listed on the result as `missing` ([{ key, note }]). Nothing
// is filled in for them. Only when no scan loads at all does the loop fail.
// (NOAA does publish damaged files now and then: KEOX had two on 2026-12-24, 00:14Z and 00:20Z,
// that no bzip2 can read, and one of them used to stop the whole loop.)
export async function runFrames(keys, signal, onProgress, load, concurrency = 3) {
  const got = new Array(keys.length);
  const missing = [];
  let firstError = null;
  let next = 0;
  let done = 0;
  const aborted = () => new DOMException('Aborted', 'AbortError');
  const worker = async () => {
    while (next < keys.length) {
      const i = next++;
      if (signal.aborted) throw aborted();
      try {
        got[i] = await load(keys[i]).catch((err) => {
          if (signal.aborted || err?.name === 'AbortError') throw err;
          return load(keys[i]);
        });
      } catch (err) {
        if (signal.aborted || err?.name === 'AbortError') throw signal.aborted ? aborted() : err;
        firstError ||= err;
        missing.push({ key: keys[i], note: err?.message || String(err) });
      }
      onProgress(++done, keys.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, keys.length) }, worker));
  if (signal.aborted) throw aborted();
  const frames = got.filter(Boolean);
  if (!frames.length && firstError) throw firstError;
  frames.missing = missing;
  return frames;
}
