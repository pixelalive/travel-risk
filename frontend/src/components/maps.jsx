// Leaflet map pieces shared by the trip planner and the hazards page.
import { useEffect } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { MapContainer, TileLayer, Marker, Circle, Polyline, Popup, useMap, useMapEvents } from "react-leaflet";
import { ROUTE_COLORS, HAZARD_ICONS, fmtTimeLeft } from "../lib/format";

const pinIcon = (cls, text) =>
  L.divIcon({ className: "", html: `<div class="pin ${cls}">${text}</div>`, iconSize: [30, 30], iconAnchor: [15, 15] });
const START_ICON = pinIcon("pin-start", "A");
const DEST_ICON = pinIcon("pin-dest", "B");
const SPOT_ICON = pinIcon("pin-spot", "•");
const hazardIcon = (kind) =>
  L.divIcon({ className: "", html: `<div class="hz-pin"><span>${HAZARD_ICONS[kind] || "❗"}</span></div>`, iconSize: [30, 30], iconAnchor: [15, 15] });

function ClickHandler({ onPick }) {
  useMapEvents({ click: (e) => onPick({ lat: e.latlng.lat, lng: e.latlng.lng }) });
  return null;
}

// Moves the map whenever `focus` gets a NEW object, even if it holds the same spot.
function MapFocus({ focus }) {
  const map = useMap();
  useEffect(() => {
    if (!focus) return;
    if (focus.bounds) map.flyToBounds(focus.bounds, { padding: [40, 40], maxZoom: 17, duration: 0.8 });
    else map.flyTo(focus.center, focus.zoom ?? map.getZoom(), { duration: 0.8 });
  }, [focus, map]);
  return null;
}

// Leaflet does not notice when its box changes size (phone rotation, window resize,
// panel layout change), so tell it explicitly.
function AutoResize() {
  const map = useMap();
  useEffect(() => {
    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(map.getContainer());
    return () => ro.disconnect();
  }, [map]);
  return null;
}

function BaseMap({ center, zoom = 13, children }) {
  return (
    <MapContainer center={center} zoom={zoom} className="leaflet-box">
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <AutoResize />
      {children}
    </MapContainer>
  );
}

export function TripMap({ initialCenter, start, dest, accuracy, focus, hint, routeData, selected, onSelect, onMapClick, onMoveStart, onMoveDest }) {
  const order = selected === "healthiest" ? ["shortest", "healthiest"] : ["healthiest", "shortest"];
  return (
    <div className="map-frame planner-map">
      <BaseMap center={initialCenter}>
        <MapFocus focus={focus} />
        <ClickHandler onPick={onMapClick} />

        {start && accuracy && (
          <Circle
            center={[start.lat, start.lng]}
            radius={accuracy}
            interactive={false}
            pathOptions={{ color: "#6366f1", weight: 1, fillOpacity: 0.08 }}
          />
        )}

        {start && dest && !routeData && (
          <Polyline
            positions={[[start.lat, start.lng], [dest.lat, dest.lng]]}
            interactive={false}
            pathOptions={{ color: "#64748b", weight: 2, dashArray: "6 6" }}
          />
        )}

        {/* Draw the selected route last so it sits on top. Clicking a line selects it. */}
        {routeData && order.map((key) => (
          <Polyline
            key={key}
            positions={routeData[key].coords}
            bubblingMouseEvents={false}
            eventHandlers={{ click: () => onSelect(key) }}
            pathOptions={{
              color: ROUTE_COLORS[key],
              weight: selected === key ? 7 : 4,
              opacity: selected === key ? 0.95 : 0.45,
            }}
          />
        ))}

        {start && (
          <Marker
            position={[start.lat, start.lng]}
            icon={START_ICON}
            draggable
            title="Start (drag to move)"
            eventHandlers={{ dragend: (e) => onMoveStart(e.target.getLatLng()) }}
          />
        )}
        {dest && (
          <Marker
            position={[dest.lat, dest.lng]}
            icon={DEST_ICON}
            draggable
            title="Destination (drag to move)"
            eventHandlers={{ dragend: (e) => onMoveDest(e.target.getLatLng()) }}
          />
        )}
      </BaseMap>
      {hint && <div className="map-hint">{hint}</div>}
    </div>
  );
}

export function HazardMap({ initialCenter, focus, spot, radiusKm, hazards, onPick }) {
  return (
    <div className="map-frame hazard-map">
      <BaseMap center={initialCenter} zoom={12}>
        <MapFocus focus={focus} />
        <ClickHandler onPick={onPick} />
        <Circle
          center={[spot.lat, spot.lng]}
          radius={radiusKm * 1000}
          interactive={false}
          pathOptions={{ color: "#6366f1", weight: 1, fillOpacity: 0.05, dashArray: "4 6" }}
        />
        <Marker
          position={[spot.lat, spot.lng]}
          icon={SPOT_ICON}
          draggable
          title="Report spot (drag to move)"
          eventHandlers={{ dragend: (e) => onPick(e.target.getLatLng()) }}
        />
        {hazards.map((h) => (
          <Marker key={h.id} position={[h.lat, h.lon]} icon={hazardIcon(h.kind)} title={h.label}>
            <Popup>
              <strong>{h.label}</strong>
              {h.note ? <><br />{h.note}</> : null}
              <br /><small>{fmtTimeLeft(h.expires_at)}</small>
            </Popup>
          </Marker>
        ))}
      </BaseMap>
      <div className="map-hint">Click the map or drag the pin to choose a spot</div>
    </div>
  );
}
