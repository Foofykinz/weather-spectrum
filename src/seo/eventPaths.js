// The time and place of each event (/events/<slug>): the window the tornado was on the ground
// (UTC) and points along its path, from the NWS event summaries (for a storm without a survey yet,
// the storm positions in the warning's own statements). Used for the warning timeline
// (scripts/build-events.mjs) and Studio's Tornado replay. Pure.
export const EVENT_PATHS = {
  'moore-tornado-2013': { wfo: 'OUN', start: '2013-05-20T19:40Z', end: '2013-05-20T20:40Z', points: [[35.26, -97.6], [35.33, -97.49], [35.33, -97.4]] },
  'joplin-tornado-2011': { wfo: 'SGF', start: '2011-05-22T22:15Z', end: '2011-05-22T23:15Z', points: [[37.07, -94.6], [37.07, -94.5], [37.04, -94.4]] },
  'el-reno-tornado-2013': { wfo: 'OUN', start: '2013-05-31T22:40Z', end: '2013-05-31T23:45Z', points: [[35.48, -98.12], [35.5, -98.03], [35.51, -97.93]] },
  'tuscaloosa-tornado-2011': { wfo: 'BMX', start: '2011-04-27T21:30Z', end: '2011-04-27T23:15Z', points: [[33.03, -87.94], [33.21, -87.55], [33.42, -87.18], [33.63, -86.74]] },
  'mayfield-tornado-2021': { wfo: 'PAH', start: '2021-12-11T02:40Z', end: '2021-12-11T03:50Z', points: [[36.5, -89.1], [36.62, -88.9], [36.74, -88.64], [36.88, -88.33]] },
  'greenfield-tornado-2024': { wfo: 'DMX', start: '2024-05-21T19:50Z', end: '2024-05-21T20:45Z', points: [[41.13, -94.65], [41.31, -94.46], [41.45, -94.3]] },
  'barnsdall-tornado-2024': { wfo: 'TSA', start: '2024-05-07T01:50Z', end: '2024-05-07T03:30Z', points: [[36.56, -96.16], [36.66, -96.05], [36.75, -95.98], [36.8, -95.93]] },
  'bridge-creek-moore-tornado-1999': { wfo: 'OUN', start: '1999-05-03T23:20Z', end: '1999-05-04T00:50Z', points: [[35.15, -97.88], [35.25, -97.73], [35.33, -97.5], [35.42, -97.4]] },
  'greensburg-tornado-2007': { wfo: 'DDC', start: '2007-05-05T01:55Z', end: '2007-05-05T03:05Z', points: [[37.25, -99.35], [37.45, -99.3], [37.6, -99.29]] },
  'rolling-fork-tornado-2023': { wfo: 'JAN', start: '2023-03-25T00:40Z', end: '2023-03-25T02:10Z', points: [[32.84, -91.0], [32.91, -90.88], [33.1, -90.5], [33.26, -90.11]] },
  // NWS Lake Charles survey: on the ground 00:34 to 00:57Z (6:34 to 6:57 PM CST December 22), from
  // 30.3262/-94.0898 (2 WSW Evadale) to 30.4786/-93.8619 (6 ENE Buna).
  'evadale-buna-tornado-2026': { wfo: 'LCH', start: '2026-12-23T00:25Z', end: '2026-12-23T01:05Z', points: [[30.3262, -94.0898], [30.4786, -93.8619]] },
  // NWS Tulsa survey: on the ground 06:25 to 06:32Z, from 36.155/-94.574 to 36.209/-94.508.
  'siloam-springs-tornado-2026': { wfo: 'TSA', start: '2026-12-06T06:20Z', end: '2026-12-06T06:40Z', points: [[36.155, -94.574], [36.209, -94.508]] },
  'enderlin-tornado-2025': { wfo: 'FGF', start: '2025-06-21T03:45Z', end: '2025-06-21T04:21Z', points: [[46.57, -97.6], [46.63, -97.59], [46.69, -97.58]] },
};

// The box around an event's path, padded by `pad` degrees: [w, s, e, n].
export function pathBox(slug, pad = 0) {
  const p = EVENT_PATHS[slug]?.points;
  if (!p?.length) return null;
  const lats = p.map((q) => q[0]);
  const lons = p.map((q) => q[1]);
  return [Math.min(...lons) - pad, Math.min(...lats) - pad, Math.max(...lons) + pad, Math.max(...lats) + pad];
}
