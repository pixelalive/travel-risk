// Overview map for the Saved routes page: every saved trip as a start dot, an end dot and a
// glowing arc between them (a straight "as the crow flies" link, not the road route).
// Hovering a card highlights its trip; clicking a trip on the map selects its card.
import { useEffect, useRef, useState } from "react";
import maplibregl from "../lib/maplibre.js";
import { MAP_COLORS, useTheme } from "../lib/theme.js";
import { LAHORE_CENTER, ROUTE_KINDS } from "../lib/trip.js";

const kindOf = (s) => (s === "healthiest" ? "safest" : ROUTE_KINDS[s] ? s : "shortest");

// Gentle curve between A and B (quadratic Bezier bent sideways), so trips that share an
// endpoint don't sit on top of each other. O(steps) per trip.
function arc(a, b, steps = 32) {
  const [x1, y1] = a;
  const [x2, y2] = b;
  const mx = (x1 + x2) / 2 - (y2 - y1) * 0.18;
  const my = (y1 + y2) / 2 + (x2 - x1) * 0.18;
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    pts.push([u * u * x1 + 2 * u * t * mx + t * t * x2, u * u * y1 + 2 * u * t * my + t * t * y2]);
  }
  return pts;
}

function SavedMapInner({ theme, routes, highlight, onSelect }) {
  const C = MAP_COLORS[theme];
  const hostRef = useRef(null);
  const mapRef = useRef(null);
  const selectRef = useRef(onSelect);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    selectRef.current = onSelect;
  }, [onSelect]);

  useEffect(() => {
    const map = new maplibregl.Map({
      container: hostRef.current,
      style: C.style,
      center: [LAHORE_CENTER.lon, LAHORE_CENTER.lat],
      zoom: 10.5,
      pitch: 45,
      bearing: -12,
      attributionControl: false,
    });
    mapRef.current = map;
    map.addControl(new maplibregl.AttributionControl({ compact: true }));
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
    map.on("load", () => {
      map.addSource("trips", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addSource("ends", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      const color = ["match", ["get", "kind"], ...Object.keys(ROUTE_KINDS).flatMap((k) => [k, C.route[k]]), "#ffffff"];
      map.addLayer({
        id: "trip-glow",
        type: "line",
        source: "trips",
        layout: { "line-cap": "round", "line-sort-key": ["get", "z"] },
        paint: { "line-color": color, "line-width": ["case", ["get", "on"], 14, 7], "line-blur": 7, "line-opacity": ["case", ["get", "on"], 0.55, 0.15] },
      });
      map.addLayer({
        id: "trip-line",
        type: "line",
        source: "trips",
        layout: { "line-cap": "round", "line-sort-key": ["get", "z"] },
        paint: { "line-color": color, "line-width": ["case", ["get", "on"], 4, 2], "line-opacity": ["case", ["get", "on"], 1, 0.55], "line-dasharray": [2, 1.5] },
      });
      map.addLayer({ id: "trip-hit", type: "line", source: "trips", paint: { "line-color": "#000", "line-width": 16, "line-opacity": 0 } });
      map.addLayer({
        id: "trip-ends",
        type: "circle",
        source: "ends",
        paint: {
          "circle-radius": ["case", ["get", "on"], 7, 4.5],
          "circle-color": ["case", ["==", ["get", "end"], "A"], C.accent, C.pinB[0]],
          "circle-stroke-width": 2,
          "circle-stroke-color": C.endStroke,
        },
      });
      map.on("mouseenter", "trip-hit", () => (map.getCanvas().style.cursor = "pointer"));
      map.on("mouseleave", "trip-hit", () => (map.getCanvas().style.cursor = ""));
      map.on("click", "trip-hit", (e) => selectRef.current?.(e.features[0].properties.id));
      setReady(true);
    });
    const ro = new ResizeObserver(() => map.resize());
    ro.observe(hostRef.current);
    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, [C]);

  // draw trips (and highlight one)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const trips = [];
    const ends = [];
    for (const r of routes) {
      const on = r.id === highlight;
      const a = [r.start_lon, r.start_lat];
      const b = [r.dest_lon, r.dest_lat];
      trips.push({ type: "Feature", properties: { id: r.id, kind: kindOf(r.strategy), on, z: on ? 1 : 0 }, geometry: { type: "LineString", coordinates: arc(a, b) } });
      ends.push({ type: "Feature", properties: { end: "A", on }, geometry: { type: "Point", coordinates: a } });
      ends.push({ type: "Feature", properties: { end: "B", on }, geometry: { type: "Point", coordinates: b } });
    }
    map.getSource("trips").setData({ type: "FeatureCollection", features: trips });
    map.getSource("ends").setData({ type: "FeatureCollection", features: ends });
  }, [ready, routes, highlight]);

  // fit all trips in view when the list changes (not on every hover)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !routes.length) return;
    const b = new maplibregl.LngLatBounds();
    for (const r of routes) b.extend([r.start_lon, r.start_lat]).extend([r.dest_lon, r.dest_lat]);
    map.fitBounds(b, { padding: 50, pitch: 45, bearing: -12, maxZoom: 14, animate: false }); // instant: a resize mid-animation can cancel it
  }, [ready, routes]);

  // Inline style on purpose: maplibre-gl.css would otherwise override Tailwind's "absolute".
  return <div ref={hostRef} style={{ position: "absolute", inset: 0 }} aria-label="Map of your saved trips" />;
}

// Redraw from scratch when light/dark changes (MapLibre styles can't be swapped with our layers kept).
export default function SavedMap(props) {
  const theme = useTheme();
  return <SavedMapInner key={theme} theme={theme} {...props} />;
}
