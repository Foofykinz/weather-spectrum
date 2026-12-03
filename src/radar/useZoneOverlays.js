// Extra live layers for the radar tool, shared with the broadcast:
// - wind and winter alerts (NWS forecast-zone alerts), shaded under the radar
//   and listed in the tap popup;
// - current readings at airport weather stations (temperature or wind).
// Both are live only.

import { useEffect, useState } from 'react';
import { subscribeZoneAlerts, zoneLayer } from '../broadcast/zoneAlerts';
import { obsInBounds, tempLayer, windLayer } from '../broadcast/temps';
import { subscribeAlertStyle, alertFill } from './alertStyle';
import L from 'leaflet';
import { subscribeDiscussions, MD_COLOR, MD_ATTRIBUTION } from './mesoscale';

// Calls fn(map) once the map exists (it can mount a moment after the page).
function whenMap(mapRef, fn) {
  let t = 0;
  let tries = 0;
  let stop = false;
  const go = () => {
    if (stop) return;
    if (mapRef.current) fn(mapRef.current);
    else if (tries++ < 80) t = setTimeout(go, 250);
  };
  go();
  return () => {
    stop = true;
    clearTimeout(t);
  };
}

function pane(map, name, z, clickable) {
  if (!map.getPane(name)) Object.assign(map.createPane(name).style, { zIndex: z, pointerEvents: clickable ? '' : 'none' });
}

// Returns { count, error }.
export function useZoneAlertsLayer(mapRef, on) {
  const [state, setState] = useState(null);
  useEffect(() => (on ? subscribeZoneAlerts(setState) : setState(null)), [on]);
  const alerts = on ? state?.alerts || [] : [];
  const key = alerts.map((a) => `${a.id}:${a.shapes.length}`).join(',');
  const [styleV, setStyleV] = useState(0); // redraw when the viewer changes colors
  useEffect(() => subscribeAlertStyle(() => setStyleV((v) => v + 1)), []);
  useEffect(() => {
    let layer = null;
    let map = null;
    const stop = whenMap(mapRef, (m) => {
      map = m;
      map._wsZoneAlerts = alerts; // read by the tap popup
      if (!alerts.length) return;
      pane(map, 'zonealerts', 340, false); // under the radar
      layer = zoneLayer(alerts, 'zonealerts', alertFill('zone')).addTo(map);
      map.attributionControl?.addAttribution('Wind and winter alerts: NWS; zone outlines via IEM');
    });
    return () => {
      stop();
      if (layer) layer.remove();
      if (map) map._wsZoneAlerts = [];
    };
  }, [key, styleV]); // eslint-disable-line react-hooks/exhaustive-deps
  return { count: alerts.length, error: on ? state?.error || null : null };
}

// mode: null | 'temps' | 'wind'. Redrawn after every pan / zoom.
// Returns { tooFar } (readings only show from zoom MIN_ZOOM in).
const MIN_ZOOM = 6;
export function useStationObsLayer(mapRef, mode) {
  const [tooFar, setTooFar] = useState(false);
  useEffect(() => {
    if (!mode) {
      setTooFar(false);
      return undefined;
    }
    let layer = null;
    let map = null;
    let seq = 0;
    let t = 0;
    const draw = async () => {
      const n = ++seq;
      const z = map.getZoom();
      if (z < MIN_ZOOM) {
        setTooFar(true);
        if (layer) layer.remove();
        layer = null;
        return;
      }
      setTooFar(false);
      const b = map.getBounds();
      const obs = await obsInBounds([[b.getSouth(), b.getWest()], [b.getNorth(), b.getEast()]], mode);
      if (n !== seq) return; // a newer pan/zoom took over
      if (layer) layer.remove();
      pane(map, 'stationobs', 460, false); // above place names
      layer = (mode === 'wind' ? windLayer : tempLayer)(map, obs, z, 44, { size: 0.62, pane: 'stationobs' }).addTo(map);
      map.attributionControl?.addAttribution(mode === 'wind' ? 'Wind: ASOS via IEM' : 'Temperatures: ASOS via IEM');
    };
    const later = () => {
      clearTimeout(t);
      t = setTimeout(draw, 300);
    };
    const stop = whenMap(mapRef, (m) => {
      map = m;
      map.on('moveend', later);
      draw();
    });
    // Readings update hourly-ish; refresh every 10 minutes (downloads are cached that long).
    const every = setInterval(() => map && draw(), 10 * 60e3);
    return () => {
      stop();
      seq++;
      clearTimeout(t);
      clearInterval(every);
      if (map) map.off('moveend', later);
      if (layer) layer.remove();
    };
  }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps
  return { tooFar };
}

// SPC mesoscale discussions in effect (radar/mesoscale.js): dashed outlines with their numbers,
// over the radar and under warnings; tapping one lists it in the map's tap popup. Live only.
// Returns { count, error }.
export function useMesoscaleLayer(mapRef, on) {
  const [state, setState] = useState(null);
  useEffect(() => (on ? subscribeDiscussions(setState) : setState(null)), [on]);
  const list = on ? state?.list || [] : [];
  const key = list.map((d) => `${d.id}:${d.until}:${d.rings.length}`).join(',');
  useEffect(() => {
    let group = null;
    let map = null;
    const stop = whenMap(mapRef, (m) => {
      map = m;
      map._wsMDs = list; // read by the tap popup
      if (!list.length) return;
      pane(map, 'mds', 436, false);
      const renderer = L.svg({ pane: 'mds', padding: 0.5 });
      group = L.layerGroup().addTo(map);
      for (const d of list) {
        const latlngs = d.rings.map((r) => r.map(([lon, lat]) => [lat, lon]));
        L.polygon(latlngs, { renderer, pane: 'mds', interactive: false, color: MD_COLOR, weight: 2.5, dashArray: '8 6', fillColor: MD_COLOR, fillOpacity: 0.06 }).addTo(group);
        // The number, at the area's northernmost point.
        const top = d.rings.flat().reduce((a, b) => (b[1] > a[1] ? b : a));
        const n = d.name.replace(/^MD\s*/i, '');
        L.marker([top[1], top[0]], { pane: 'mds', interactive: false, keyboard: false, icon: L.divIcon({ className: 'ws-md-label', html: `<span style="display:inline-block;transform:translate(-50%,-115%);white-space:nowrap;background:rgba(8,15,30,0.85);color:${MD_COLOR};border:1px solid ${MD_COLOR};border-radius:4px;padding:1px 5px;font:600 11px system-ui,sans-serif">MD ${n.replace(/[^0-9]/g, '')}</span>`, iconSize: [0, 0] }) }).addTo(group);
      }
      map.attributionControl?.addAttribution(MD_ATTRIBUTION);
    });
    return () => {
      stop();
      if (group) group.remove();
      if (map) {
        map._wsMDs = [];
        map.attributionControl?.removeAttribution(MD_ATTRIBUTION);
      }
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return { count: list.length, error: on ? state?.error || null : null };
}
