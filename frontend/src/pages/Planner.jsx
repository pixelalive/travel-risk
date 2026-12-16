// Trip planner: map + side panel. Pick A and B, compare shortest vs healthiest.
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import L from "leaflet";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { PLACES, MAX_KM, GEO_ERRORS, fmtMeters, haversineKm } from "../lib/format";
import { TripMap } from "../components/maps";
import ConditionsCard from "../components/ConditionsCard";
import RouteResults from "../components/RouteResults";
import { Alert } from "../components/ui";

// A saved route opened from the Saved routes page arrives in the router "state".
function initialFromSaved(r) {
  if (!r) return null;
  const start = { lat: r.start_lat, lng: r.start_lon, label: "Saved start" };
  const dest = { lat: r.dest_lat, lng: r.dest_lon };
  return {
    start, dest, mode: r.mode, strategy: r.strategy,
    place: { name: r.name, lat: (start.lat + dest.lat) / 2, lon: (start.lng + dest.lng) / 2 },
    focus: { bounds: [[start.lat, start.lng], [dest.lat, dest.lng]] },
  };
}

export default function Planner() {
  const { user } = useAuth();
  const location = useLocation();
  const nav = useNavigate();
  const [saved] = useState(() => initialFromSaved(location.state?.savedRoute));

  const [place, setPlace] = useState(saved?.place ?? PLACES[0]);
  const [start, setStart] = useState(saved?.start ?? null); // { lat, lng, label }
  const [dest, setDest] = useState(saved?.dest ?? null); // { lat, lng }
  const [mode, setMode] = useState(saved?.mode ?? "drive");
  const [accuracy, setAccuracy] = useState(null); // metres, only for "my location"
  const [focus, setFocus] = useState(saved?.focus ?? null);
  const [routeData, setRouteData] = useState(null);
  const [selected, setSelected] = useState("healthiest");
  const [routing, setRouting] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [locating, setLocating] = useState(false);
  const [msg, setMsg] = useState(null); // { type: "error" | "ok" | "warn", text }
  const reqId = useRef(0); // ignores answers from searches that were replaced or cancelled

  // Seconds counter while a search runs
  useEffect(() => {
    if (!routing) return undefined;
    const t0 = Date.now();
    const id = setInterval(() => setElapsed(Math.floor((Date.now() - t0) / 1000)), 1000);
    return () => clearInterval(id);
  }, [routing]);

  const resetResult = () => {
    reqId.current += 1;
    setRouteData(null);
    setRouting(false);
    setMsg(null);
  };

  const findRoutes = async (s = start, d = dest, m = mode, strategy = "healthiest") => {
    if (!s || !d) return;
    const km = haversineKm(s, d);
    if (km > MAX_KM) {
      setMsg({ type: "error", text: `Start and destination are ${km.toFixed(1)} km apart. Please keep them within ${MAX_KM} km.` });
      return;
    }
    const id = ++reqId.current;
    setElapsed(0);
    setRouting(true);
    setMsg(null);
    setRouteData(null);
    try {
      const qs = new URLSearchParams({
        start_lat: String(s.lat), start_lon: String(s.lng),
        dest_lat: String(d.lat), dest_lon: String(d.lng),
        mode: m,
      });
      const res = await api(`/route?${qs.toString()}`);
      if (id !== reqId.current) return;
      setRouteData(res);
      setSelected(strategy);
      const all = [...res.shortest.coords, ...res.healthiest.coords];
      if (all.length) setFocus({ bounds: all });
    } catch (x) {
      if (id === reqId.current) setMsg({ type: "error", text: x.message });
    } finally {
      if (id === reqId.current) setRouting(false);
    }
  };

  // Opened from "Saved routes": search once, then forget the router state
  // so a page refresh does not search again.
  const ranSaved = useRef(false);
  useEffect(() => {
    if (!saved || ranSaved.current) return;
    ranSaved.current = true;
    nav(".", { replace: true, state: null });
    findRoutes(saved.start, saved.dest, saved.mode, saved.strategy);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const chooseCity = (p) => {
    setPlace(p);
    setFocus({ center: [p.lat, p.lon], zoom: 13 });
  };

  const handleMapClick = (pt) => {
    resetResult();
    if (!start) {
      setStart({ ...pt, label: "Point on map" });
      setAccuracy(null);
    } else {
      setDest(pt);
    }
  };

  const moveStart = (ll) => {
    resetResult();
    setStart({ lat: ll.lat, lng: ll.lng, label: "Point on map" });
    setAccuracy(null);
  };
  const moveDest = (ll) => {
    resetResult();
    setDest({ lat: ll.lat, lng: ll.lng });
  };

  const locateMe = () => {
    if (!navigator.geolocation) {
      setMsg({ type: "error", text: "This browser cannot share your location. Click the map to set your start." });
      return;
    }
    setLocating(true);
    setMsg(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const { latitude: lat, longitude: lng, accuracy: acc } = pos.coords;
        resetResult();
        setStart({ lat, lng, label: "Your location" });
        setAccuracy(acc);
        setPlace({ name: "My location", lat, lon: lng });
        if (acc > 300) {
          setFocus({ bounds: L.latLng(lat, lng).toBounds(acc * 2) });
          setMsg({
            type: "warn",
            text: `Your browser could only estimate your location to within about ${fmtMeters(acc)} (computers without GPS guess from Wi-Fi or your internet connection). Drag the A pin to your exact spot.`,
          });
        } else {
          setFocus({ center: [lat, lng], zoom: 16 });
        }
      },
      (e) => {
        setLocating(false);
        setMsg({ type: "error", text: GEO_ERRORS[e.code] || "Could not get your location." });
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  };

  const changeMode = (m) => {
    if (m === mode) return;
    resetResult();
    setMode(m);
  };

  const swapPoints = () => {
    if (!start || !dest) return;
    resetResult();
    setStart({ lat: dest.lat, lng: dest.lng, label: "Point on map" });
    setDest({ lat: start.lat, lng: start.lng });
    setAccuracy(null);
  };

  const clearAll = () => {
    resetResult();
    setStart(null);
    setDest(null);
    setAccuracy(null);
  };

  const saveRoute = async (name) => {
    if (!routeData || !start || !dest) return false;
    const chosen = routeData[selected];
    try {
      await api("/routes", "POST", {
        name: name.trim() || `${selected === "healthiest" ? "Healthier" : "Shortest"} ${mode} route`,
        mode,
        strategy: selected,
        start_lat: start.lat,
        start_lon: start.lng,
        dest_lat: dest.lat,
        dest_lon: dest.lng,
        distance_m: chosen.distance_m,
        exposure_score: chosen.exposure_score,
      });
      setMsg({ type: "ok", text: "Route saved. Find it under Saved routes." });
      return true;
    } catch (x) {
      setMsg({ type: "error", text: x.message });
      return false;
    }
  };

  let hint = "";
  if (!start) hint = "Click the map to set your start (A)";
  else if (!dest) hint = "Now click the map to set your destination (B)";
  else if (!routeData && !routing) hint = "Press Find routes. Drag A or B to adjust.";

  const firstName = user.name.trim().split(/\s+/)[0];

  return (
    <div className="page page-full">
      <div className="page-head">
        <div>
          <h1>Plan a trip</h1>
          <p className="muted">Hi {firstName}. Pick two points to compare the shortest and the healthiest way there.</p>
        </div>
        <div className="page-head-actions">
          <Link className="btn btn-outline btn-sm" to="/saved">⭐ Saved routes</Link>
          <Link className="btn btn-outline btn-sm" to="/hazards">⚠️ Hazards</Link>
        </div>
      </div>

      <div className="planner">
        <TripMap
          initialCenter={[place.lat, place.lon]}
          start={start}
          dest={dest}
          accuracy={accuracy}
          focus={focus}
          hint={hint}
          routeData={routeData}
          selected={selected}
          onSelect={setSelected}
          onMapClick={handleMapClick}
          onMoveStart={moveStart}
          onMoveDest={moveDest}
        />

        <div className="planner-side">
          <section className="card panel">
            <div className="segmented" role="group" aria-label="Travel mode">
              {[["drive", "🚗 Drive"], ["walk", "🚶 Walk"]].map(([v, label]) => (
                <button
                  key={v}
                  type="button"
                  className={mode === v ? "seg-on" : ""}
                  aria-pressed={mode === v}
                  onClick={() => changeMode(v)}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="points">
              <div className="point-row">
                <span className="pin pin-start pin-sm">A</span>
                <div className="point-text">
                  <span className="point-label">Start</span>
                  <span className={start ? "" : "muted"}>{start ? start.label : "Click the map"}</span>
                </div>
                <button type="button" className="btn btn-outline btn-sm" onClick={locateMe} disabled={locating}>
                  {locating ? "Locating..." : "📍 My location"}
                </button>
              </div>

              <div className="point-row">
                <span className="pin pin-dest pin-sm">B</span>
                <div className="point-text">
                  <span className="point-label">Destination</span>
                  <span className={dest ? "" : "muted"}>
                    {dest ? `Point on map${start ? ` · ${haversineKm(start, dest).toFixed(1)} km away` : ""}` : "Click the map"}
                  </span>
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={swapPoints}
                  disabled={!start || !dest}
                  aria-label="Swap start and destination"
                  title="Swap A and B"
                >
                  ⇅
                </button>
              </div>
            </div>

            {msg && <Alert type={msg.type}>{msg.text}</Alert>}

            {routing ? (
              <div className="loading-box">
                <span className="spinner" aria-hidden="true" />
                <div>
                  <strong>Finding routes... {elapsed}s</strong>
                  <p className="muted small">
                    {elapsed < 4
                      ? "Checking roads and air quality."
                      : "Downloading the road map for this area. The first search in a new area can take a while; searches nearby are quick afterwards."}
                  </p>
                </div>
              </div>
            ) : (
              <div className="action-row">
                <button
                  type="button"
                  className="btn btn-primary btn-grow"
                  onClick={() => findRoutes()}
                  disabled={!start || !dest}
                >
                  Find routes
                </button>
                <button type="button" className="btn btn-ghost" onClick={clearAll} disabled={!start && !dest}>
                  Clear
                </button>
              </div>
            )}
          </section>

          {routeData && (
            <RouteResults
              data={routeData}
              mode={mode}
              selected={selected}
              onSelect={setSelected}
              onSave={saveRoute}
            />
          )}

          <ConditionsCard place={place} onCityChange={chooseCity} />
        </div>
      </div>
    </div>
  );
}
