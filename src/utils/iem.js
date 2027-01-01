// The Iowa Environmental Mesonet's address for data requests (one place: every IEM request uses it).
// The IEM moved its data paths (/api/1, /json/, /cache/, /geojson/, /c/) from
// mesonet.agron.iastate.edu to this host (github.com/akrherz/iem, config/mesonet-redirects.inc).
// The old host answers them with a redirect that often lacks Access-Control-Allow-Origin, which
// browsers refuse (seen 2027-01-01), so the new host is asked directly.
export const IEM = 'https://iem.weather.im';
export const OLD_IEM = 'https://mesonet.agron.iastate.edu';

// The same request whichever IEM host it names: archive data saved before the move is filed under the old one.
export const sameIemUrl = (url) => (String(url).startsWith(OLD_IEM + '/') ? IEM + String(url).slice(OLD_IEM.length) : String(url));
