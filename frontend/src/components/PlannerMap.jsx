// Tilted 3D map for the trip planner (MapLibre GL + OpenFreeMap dark/positron style, no key needed).
// Draws: A/B pins (draggable), the three routes (glowing lines), places along the chosen route, hazard reports.
// Text from outside sources (place names) is always set with textContent, never as HTML.
import { useEffect, useRef, useState } from "react";
import maplibregl from "../lib/maplibre.js";
import { MAP_COLORS, useTheme } from "../lib/theme.js";
import { HAZARD_COLOR, LAHORE_CENTER, ROUTE_KINDS } from "../lib/trip.js";
const EMPTY = { type: "FeatureCollection", features: [] };

function pinElement(letter, bg, fg) {
  const el = document.createElement("div");
  el.className = "grid size-9 cursor-grab place-items-center rounded-full border-2 border-white/90 text-sm font-bold shadow-[0_0_0_6px_rgb(var(--glow)/0.25),0_8px_20px_rgba(0,0,0,0.6)]";
  el.style.background = bg;
  el.style.color = fg;
  el.textContent = letter;
  return el;
}

function popupNode(title, subtitle) {
  const box = document.createElement("div");
  const t = document.createElement("p");
  t.className = "font-semibold text-white";
  t.textContent = title;
  box.appendChild(t);
  if (subtitle) {
    const s = document.createElement("p");
    s.className = "mt-0.5 text-xs text-zinc-400";
    s.textContent = subtitle;
    box.appendChild(s);
  }
  return box;
}

function PlannerMapInner({ theme, start, dest, onPick, onDragPin, result, selected, onSelectRoute, places, hazards, focus, fitPadding }) {
  const hostRef = useRef(null);
  const mapRef = useRef(null);
  const pinsRef = useRef({ start: null, dest: null });
  const cb = useRef({});
  const [ready, setReady] = useState(false);
  const C = MAP_COLORS[theme];
  useEffect(() => {
    cb.current = { onPick, onDragPin, onSelectRoute };
  }, [onPick, onDragPin, onSelectRoute]);

  // create the map once
  useEffect(() => {
    const map = new maplibregl.Map({
      container: hostRef.current,
      style: C.style,
      center: [LAHORE_CENTER.lon, LAHORE_CENTER.lat],
      zoom: 10.3,
      pitch: 0,
      maxPitch: 70,
      attributionControl: false,
    });
    mapRef.current = map;
    map.addControl(
      new maplibregl.AttributionControl({
        compact: true,
        customAttribution: 'Places: <a href="https://www.geoapify.com/" target="_blank" rel="noreferrer">Powered by Geoapify</a>',
      }),
    );
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");

    map.on("load", () => {
      // 3D buildings: extrude the style's building shapes by their height (from OpenStreetMap)
      const firstSymbol = map.getStyle().layers.find((l) => l.type === "symbol")?.id;
      if (map.getLayer("building")) map.setLayoutProperty("building", "visibility", "none");
      map.addLayer(
        {
          id: "buildings-3d",
          type: "fill-extrusion",
          source: "openmaptiles",
          "source-layer": "building",
          minzoom: 13,
          paint: {
            "fill-extrusion-color": ["interpolate", ["linear"], ["coalesce", ["get", "render_height"], 0], 0, C.buildings[0], 30, C.buildings[1], 80, C.buildings[2]],
            "fill-extrusion-height": ["interpolate", ["linear"], ["zoom"], 13, 0, 14.5, ["coalesce", ["get", "render_height"], 6]],
            "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
            "fill-extrusion-opacity": 0.85,
          },
        },
        firstSymbol,
      );

      map.addSource("routes", { type: "geojson", data: EMPTY });
      map.addSource("places", { type: "geojson", data: EMPTY });
      map.addSource("hazards", { type: "geojson", data: EMPTY });
      const color = ["match", ["get", "kind"], ...Object.keys(ROUTE_KINDS).flatMap((k) => [k, C.route[k]]), "#ffffff"];
      map.addLayer({
        id: "route-glow",
        type: "line",
        source: "routes",
        layout: { "line-join": "round", "line-cap": "round", "line-sort-key": ["get", "z"] },
        paint: { "line-color": color, "line-width": ["case", ["get", "selected"], 16, 8], "line-blur": 8, "line-opacity": ["case", ["get", "selected"], 0.45, 0.12] },
      });
      map.addLayer({
        id: "route-line",
        type: "line",
        source: "routes",
        layout: { "line-join": "round", "line-cap": "round", "line-sort-key": ["get", "z"] },
        paint: { "line-color": color, "line-width": ["case", ["get", "selected"], 5, 3], "line-opacity": ["case", ["get", "selected"], 1, 0.45] },
      });
      map.addLayer({ id: "route-hit", type: "line", source: "routes", paint: { "line-color": "#000", "line-width": 18, "line-opacity": 0 } });
      map.addLayer({
        id: "hazard-dots",
        type: "circle",
        source: "hazards",
        paint: { "circle-radius": 7, "circle-color": HAZARD_COLOR, "circle-stroke-width": 2, "circle-stroke-color": C.casing, "circle-opacity": 0.95 },
      });
      map.addLayer({
        id: "place-dots",
        type: "circle",
        source: "places",
        paint: { "circle-radius": 6, "circle-color": C.placeFill, "circle-stroke-width": 3, "circle-stroke-color": C.placeRing },
      });

      for (const layer of ["route-hit", "place-dots", "hazard-dots"]) {
        map.on("mouseenter", layer, () => (map.getCanvas().style.cursor = "pointer"));
        map.on("mouseleave", layer, () => (map.getCanvas().style.cursor = ""));
      }
      map.on("click", (e) => {
        const hit = map.queryRenderedFeatures(e.point, { layers: ["place-dots", "hazard-dots", "route-hit"] })[0];
        if (!hit) return cb.current.onPick?.(e.lngLat.lat, e.lngLat.lng);
        const p = hit.properties;
        if (hit.layer.id === "route-hit") return cb.current.onSelectRoute?.(p.kind);
        new maplibregl.Popup({ closeButton: false, offset: 12, className: "tr-popup" })
          .setLngLat(hit.geometry.coordinates)
          .setDOMContent(popupNode(p.name || p.label, p.subtitle))
          .addTo(map);
      });

      // intro: fly down from above, tilting into 3D (continues the globe's zoom-in)
      map.flyTo({ center: [LAHORE_CENTER.lon, LAHORE_CENTER.lat], zoom: 12.4, pitch: 55, bearing: -17, duration: 2400, essential: false });
      setReady(true);
    });

    const ro = new ResizeObserver(() => map.resize());
    ro.observe(hostRef.current);
    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      pinsRef.current = { start: null, dest: null };
    };
  }, [C]);

  // A / B pins
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    for (const [which, point, letter, bg, fg] of [
      ["start", start, "A", C.accent, theme === "dark" ? "#03140d" : "#ffffff"],
      ["dest", dest, "B", ...C.pinB],
    ]) {
      let pin = pinsRef.current[which];
      if (!point) {
        pin?.remove();
        pinsRef.current[which] = null;
        continue;
      }
      if (!pin) {
        pin = new maplibregl.Marker({ element: pinElement(letter, bg, fg), draggable: true }).setLngLat([point.lon, point.lat]).addTo(map);
        pin.on("dragend", () => {
          const ll = pin.getLngLat();
          cb.current.onDragPin?.(which, ll.lat, ll.lng);
        });
        pinsRef.current[which] = pin;
      } else {
        pin.setLngLat([point.lon, point.lat]);
      }
    }
  }, [start, dest, C, theme]);

  // routes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const features = result
      ? Object.keys(ROUTE_KINDS)
          .filter((k) => result[k]?.coords?.length > 1)
          .map((k) => ({
            type: "Feature",
            properties: { kind: k, selected: k === selected, z: k === selected ? 1 : 0 },
            geometry: { type: "LineString", coordinates: result[k].coords.map(([lat, lon]) => [lon, lat]) },
          }))
      : [];
    map.getSource("routes").setData({ type: "FeatureCollection", features });
  }, [ready, result, selected]);

  // fit the whole trip in view when new routes arrive
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !result) return;
    const b = new maplibregl.LngLatBounds();
    for (const k of Object.keys(ROUTE_KINDS)) for (const [lat, lon] of result[k]?.coords ?? []) b.extend([lon, lat]);
    if (!b.isEmpty()) map.fitBounds(b, { padding: fitPadding, pitch: 50, bearing: -17, duration: 1400, maxZoom: 15.5 });
  }, [ready, result, fitPadding]);

  // places along the chosen route
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    map.getSource("places").setData({
      type: "FeatureCollection",
      features: (places ?? []).map((p) => ({
        type: "Feature",
        properties: { name: p.name, subtitle: p.address },
        geometry: { type: "Point", coordinates: [p.lon, p.lat] },
      })),
    });
  }, [ready, places]);

  // hazard reports
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    map.getSource("hazards").setData({
      type: "FeatureCollection",
      features: (hazards ?? []).map((h) => ({
        type: "Feature",
        properties: { label: h.label, subtitle: h.note || "Reported hazard" },
        geometry: { type: "Point", coordinates: [h.lon, h.lat] },
      })),
    });
  }, [ready, hazards]);

  // fly to a place the user clicked in the list
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !focus) return;
    map.flyTo({ center: [focus.lon, focus.lat], zoom: 16, pitch: 60, duration: 1200 });
  }, [ready, focus]);

  // Inline style on purpose: maplibre-gl.css sets .maplibregl-map { position: relative }, which beats
  // Tailwind's layered "absolute" class and would leave the map 0 px tall.
  return <div ref={hostRef} style={{ position: "absolute", inset: 0 }} aria-label="Trip map. Click to set the start and destination." />;
}

// Redraw from scratch when light/dark changes (MapLibre styles can't be swapped with our layers kept).
export default function PlannerMap(props) {
  const theme = useTheme();
  return <PlannerMapInner key={theme} theme={theme} {...props} />;
}
