import { useEffect, useRef } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import { subscribeWarnings, WARNINGS_ATTRIBUTION } from '../../radar/providers/warnings';
import { subscribeAlertStyle, alertFill } from '../../radar/alertStyle';

// Draws NWS warning polygons and watch areas. Warnings: outline in the NWS
// color with a dark casing; tornado / flash flood emergencies and
// "particularly dangerous" / destructive-tagged warnings get a heavier line
// and a tinted fill. Watches: county / marine zone outlines with a faint fill,
// drawn underneath. Shapes aren't clickable; a map click lists what's there.
//
// frame: undefined = live (NWS, refreshed each minute); { loading: true } =
// a loop frame still loading (draw nothing rather than the wrong time);
// otherwise the state for the loop frame on screen.
// warnings / watches: which of the two are shown (separate overlays). The whole
// state stays on the map (map._wsWarnings); map._wsShow says what's shown, for
// the tap details and posts.
export default function WarningsLayer({ frame, onStatus, live: liveOn = true, warnings: showWarnings = true, watches: showWatches = true }) {
  const map = useMap();
  const statusCb = useRef(onStatus);
  statusCb.current = onStatus;
  const show = useRef({ warnings: showWarnings, watches: showWatches });
  show.current = { warnings: showWarnings, watches: showWatches };
  map._wsShow = show.current;
  const draw = useRef(null);
  const live = useRef(null);
  const frameRef = useRef(frame);
  frameRef.current = frame;

  if (!map.getPane('warnings')) {
    const pane = map.createPane('warnings');
    pane.style.zIndex = '440'; // above radar (350) and lightning (420), below labels (450)
    pane.style.pointerEvents = 'none';
  }

  useEffect(() => {
    const renderer = L.svg({ pane: 'warnings', padding: 0.5 });
    const group = L.layerGroup().addTo(map);
    map.attributionControl?.addAttribution(WARNINGS_ATTRIBUTION);

    draw.current = (s) => {
      map._wsWarnings = s;
      group.clearLayers();
      const base = { renderer, interactive: false, lineJoin: 'round' };
      // Viewer's fill level (radar tool): f = 1 solid, 0.01 barely visible.
      // Outlines stay strong until the low end; watches fill less than warnings.
      const f = alertFill('warn');
      const line = f == null ? 1 : Math.min(1, 0.04 + f * 10);
      if (s.shapes && show.current.watches) {
        for (const w of s.watches || []) {
          for (const ugc of w.ugcs) {
            const rings = s.shapes.get(ugc);
            if (!rings) continue;
            L.polygon(rings, { ...base, color: w.type.color, weight: 1.5, opacity: 0.9 * line, fillColor: w.type.color, fillOpacity: f == null ? 0.07 : f ** 1.6 }).addTo(group);
          }
        }
      }
      for (const w of show.current.warnings ? s.warnings || [] : []) {
        const heavy = w.danger === 'emergency' ? 1 : w.danger === 'high' ? 0.5 : 0;
        L.geoJSON(w.geometry, { style: { ...base, fill: false, color: '#000', weight: 5 + heavy * 3, opacity: 0.75 * line } }).addTo(group);
        L.geoJSON(w.geometry, {
          style: {
            ...base,
            color: w.type.color,
            weight: 2.5 + heavy * 2.5,
            opacity: line,
            fill: f != null || heavy > 0,
            fillColor: w.type.color,
            fillOpacity: f != null ? (heavy ? f ** 0.6 : f) : heavy ? 0.12 + heavy * 0.13 : 0,
          },
        }).addTo(group);
      }
      statusCb.current?.({ ...s, warnings: show.current.warnings ? s.warnings : [], watches: show.current.watches ? s.watches : [] });
    };

    // The viewer changed alert colors or opacity: redraw what's shown.
    const offStyle = subscribeAlertStyle(() => map._wsWarnings && draw.current?.(map._wsWarnings));

    return () => {
      offStyle();
      draw.current = null;
      group.remove();
      renderer.remove();
      delete map._wsWarnings;
      delete map._wsShow;
      map.attributionControl?.removeAttribution(WARNINGS_ATTRIBUTION);
    };
  }, [map]);

  // Live subscription stays on while the layer is shown, so returning from a
  // loop is instant.
  useEffect(
    () =>
      liveOn
        ? subscribeWarnings((s) => {
            live.current = s;
            if (frameRef.current === undefined) draw.current?.(s);
          })
        : undefined,
    [liveOn]
  );

  // A switch turned on or off: redraw what's there.
  useEffect(() => {
    if (map._wsWarnings) draw.current?.(map._wsWarnings);
  }, [showWarnings, showWatches]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (frame === undefined) {
      if (live.current) draw.current?.(live.current);
    } else if (frame.loading) {
      draw.current?.({ warnings: [], watches: [], shapes: null, loading: true, at: frame.at });
    } else {
      draw.current?.(frame);
    }
  }, [frame]);

  return null;
}
