// Map for the Hazard reports page: a glowing heatmap of active hazards, a pulsing marker per
// report (colour + icon by kind), and a draggable "new report" pin set by clicking the map.
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import maplibregl from "../lib/maplibre.js";
import { MAP_COLORS, useTheme } from "../lib/theme.js";
import { LAHORE_CENTER, hazardStyle, inLahore } from "../lib/trip.js";

function removeMarker(m) {
  const root = m.getElement()._iconRoot;
  m.remove();
  setTimeout(() => root?.unmount()); // not during React's own render
}

function markerElement(h, mine) {
  const s = hazardStyle(h.kind);
  const el = document.createElement("button");
  el.type = "button";
  el.className = "hz-marker";
  el.style.setProperty("--hz", s.color);
  el.setAttribute("aria-label", `${h.label}${mine ? " (your report)" : ""}`);
  const ring = document.createElement("span");
  ring.className = "hz-ring";
  const dot = document.createElement("span");
  dot.className = "hz-dot";
  el.append(ring, dot);
  // the Lucide icon is a React component: draw it into the marker with a tiny React root
  const root = createRoot(dot);
  root.render(<s.icon className="tp-svg" strokeWidth={2.2} aria-hidden="true" />);
  el._iconRoot = root;
  if (mine) el.classList.add("hz-mine");
  return el;
}

function HazardMapInner({ theme, hazards, mineIds, selectedId, onSelect, pick, onPick, focus }) {
  const hostRef = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef(new Map()); // hazard id -> Marker (O(1) lookups when selecting)
  const pickRef = useRef(null);
  const cbRef = useRef({ onSelect, onPick });
  const [ready, setReady] = useState(false);
  useEffect(() => {
    cbRef.current = { onSelect, onPick };
  }, [onSelect, onPick]);

  useEffect(() => {
    const map = new maplibregl.Map({
      container: hostRef.current,
      style: MAP_COLORS[theme].style,
      center: [LAHORE_CENTER.lon, LAHORE_CENTER.lat],
      zoom: 11.3,
      pitch: 50,
      bearing: -15,
      attributionControl: false,
    });
    mapRef.current = map;
    const markers = markersRef.current;
    map.addControl(new maplibregl.AttributionControl({ compact: true }));
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
    map.on("load", () => {
      if (map.getLayer("building")) {
        // 3D buildings from the OpenFreeMap style's building layer
        map.addLayer(
          {
            id: "hz-3d",
            type: "fill-extrusion",
            source: "openmaptiles",
            "source-layer": "building",
            minzoom: 13,
            paint: {
              "fill-extrusion-color": MAP_COLORS[theme].buildings[1],
              "fill-extrusion-height": ["coalesce", ["get", "render_height"], 6],
              "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
              "fill-extrusion-opacity": 0.85,
            },
          },
          undefined,
        );
      }
      map.addSource("hz", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({
        id: "hz-heat",
        type: "heatmap",
        source: "hz",
        maxzoom: 16,
        paint: {
          "heatmap-weight": ["get", "w"],
          "heatmap-radius": ["interpolate", ["linear"], ["zoom"], 10, 25, 15, 60],
          "heatmap-intensity": 1.1,
          "heatmap-opacity": ["interpolate", ["linear"], ["zoom"], 11, 0.75, 16, 0.2],
          "heatmap-color": [
            "interpolate", ["linear"], ["heatmap-density"],
            0, "rgba(0,0,0,0)", 0.2, "rgba(234,179,8,0.35)", 0.5, "rgba(249,115,22,0.55)", 1, "rgba(244,63,94,0.85)",
          ],
        },
      });
      setReady(true);
    });
    map.on("click", (e) => {
      if (e.originalEvent.target.closest?.(".hz-marker")) return;
      const { lat, lng: lon } = e.lngLat;
      cbRef.current.onPick?.({ lat, lon, inside: inLahore(lat, lon) });
    });
    return () => {
      markers.forEach(removeMarker);
      markers.clear();
      map.remove();
    };
  }, [theme]);

  // Rebuild markers + heatmap when the hazard list changes. O(n) for n hazards.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready) return;
    const markers = markersRef.current;
    markers.forEach(removeMarker);
    markers.clear();
    for (const h of hazards) {
      const el = markerElement(h, mineIds.has(h.id));
      el.addEventListener("click", (ev) => {
        ev.stopPropagation();
        cbRef.current.onSelect?.(h.id);
      });
      markers.set(h.id, new maplibregl.Marker({ element: el }).setLngLat([h.lon, h.lat]).addTo(map));
    }
    map.getSource("hz").setData({
      type: "FeatureCollection",
      features: hazards.map((h) => ({ type: "Feature", properties: { w: h.kind === "flooding" ? 1 : 0.7 }, geometry: { type: "Point", coordinates: [h.lon, h.lat] } })),
    });
  }, [ready, hazards, mineIds]);

  useEffect(() => {
    markersRef.current.forEach((m, id) => m.getElement().classList.toggle("hz-on", id === selectedId));
  }, [selectedId, hazards]);

  // The "new report" pin: draggable, follows `pick`.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!pick) {
      pickRef.current?.remove();
      pickRef.current = null;
      return;
    }
    if (!pickRef.current) {
      const el = document.createElement("div");
      el.className = "hz-pick";
      el.innerHTML = '<span class="hz-pick-label">New report</span><span class="hz-pick-pin"></span>';
      const m = new maplibregl.Marker({ element: el, draggable: true, anchor: "bottom" });
      m.on("dragend", () => {
        const { lat, lng: lon } = m.getLngLat();
        cbRef.current.onPick?.({ lat, lon, inside: inLahore(lat, lon) });
      });
      pickRef.current = m.setLngLat([pick.lon, pick.lat]).addTo(map);
    } else {
      pickRef.current.setLngLat([pick.lon, pick.lat]);
    }
  }, [pick]);

  useEffect(() => {
    if (focus && mapRef.current) mapRef.current.flyTo({ center: [focus.lon, focus.lat], zoom: 15.5, pitch: 55, duration: 1400 });
  }, [focus]);

  return <div ref={hostRef} style={{ position: "absolute", inset: 0 }} />;
}

// Redraw from scratch when light/dark changes (MapLibre styles can't be swapped with our layers kept).
export default function HazardMap(props) {
  const theme = useTheme();
  return <HazardMapInner key={theme} theme={theme} {...props} />;
}
