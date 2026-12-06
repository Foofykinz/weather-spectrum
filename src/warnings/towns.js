// The town list used for warning facts and town labels: every incorporated place
// of 10,000+ people (public/data/cities.json) and towns of 300 to 9,999
// (public/data/towns.json), from the US Census Bureau (scripts/build-cities.mjs).
// Rows: [name, state, lon, lat, population], largest first.
//
// Cache: one copy in memory for the page's life (about 1 MB parsed, two files,
// no expiry: the files only change with a site release). A failed or timed-out
// load isn't kept, so the next caller tries again; what the caller gets is
// null, never an empty list that would read as "no towns".

import { fetchBuffered } from '../utils/fetchTimeout.js';

const FILES = ['/data/cities.json', '/data/towns.json'];
const TIMEOUT = 20000;
let loading = null;

export function loadTowns() {
  loading ||= Promise.all(
    FILES.map((u) =>
      fetchBuffered(u, { timeout: TIMEOUT }).then((r) => {
        if (!r.ok) throw new Error(`${u} returned ${r.status}`);
        return r.json();
      })
    )
  )
    .then(([cities, towns]) => [...cities, ...towns])
    .catch(() => {
      loading = null;
      return null;
    });
  return loading;
}
