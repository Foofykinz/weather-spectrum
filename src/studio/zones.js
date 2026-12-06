// The time zone for the times shown: the one most of the warned states use (pure; no DOM).
// A state split between zones goes with the zone most of it keeps.
export const STATE_ZONES = {
  'America/New_York': 'ME NH VT MA RI CT NY NJ PA DE MD DC VA WV OH MI IN KY GA FL SC NC',
  'America/Chicago': 'AL MS LA AR TN MO IA MN WI IL OK KS NE SD ND TX',
  'America/Denver': 'MT WY CO NM UT ID',
  'America/Phoenix': 'AZ',
  'America/Los_Angeles': 'WA OR CA NV',
  'America/Anchorage': 'AK',
  'Pacific/Honolulu': 'HI',
  'America/Puerto_Rico': 'PR VI',
};
const ZONE_OF = Object.fromEntries(Object.entries(STATE_ZONES).flatMap(([z, s]) => s.split(' ').map((st) => [st, z])));

// codes: state codes, repeated as often as they count.
export function zoneForStates(codes) {
  const n = new Map();
  for (const st of codes) if (ZONE_OF[st]) n.set(ZONE_OF[st], (n.get(ZONE_OF[st]) || 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || 'America/Chicago';
}
