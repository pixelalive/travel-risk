import { createContext, useContext, useEffect, useState } from "react";
import {
  BrowserRouter, Routes, Route, Navigate, Link, NavLink,
  useNavigate, useSearchParams,
} from "react-router-dom";
import "leaflet/dist/leaflet.css";
import {
  MapContainer, TileLayer, CircleMarker, Polyline, Tooltip,
  useMap, useMapEvents,
} from "react-leaflet";

const API = "http://127.0.0.1:8000/api";

async function api(path, method = "GET", body) {
  const token = localStorage.getItem("token");
  const res = await fetch(API + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data.detail === "string" ? data.detail : "Please check your input");
  }
  return data;
}

/* ---------- Auth state shared by all pages ---------- */
const AuthContext = createContext(null);
const useAuth = () => useContext(AuthContext);

function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(!!localStorage.getItem("token"));

  const loadUser = async () => {
    try {
      setUser(await api("/me"));
    } catch {
      localStorage.removeItem("token");
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (localStorage.getItem("token")) loadUser();
  }, []);

  const signIn = async (token) => {
    localStorage.setItem("token", token);
    await loadUser();
  };
  const signOut = () => {
    localStorage.removeItem("token");
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

function Protected({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="center-msg">Loading...</div>;
  return user ? children : <Navigate to="/login" replace />;
}

function GuestOnly({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="center-msg">Loading...</div>;
  return user ? <Navigate to="/dashboard" replace /> : children;
}

/* ---------- Layout ---------- */
function Navbar() {
  const { user, signOut } = useAuth();
  const nav = useNavigate();
  return (
    <header className="nav">
      <div className="nav-inner">
        <Link to="/" className="brand">
          <span className="brand-dot" /> TravelRisk
        </Link>
        <nav className="nav-links">
          <NavLink to="/" end>Home</NavLink>
          {user ? (
            <>
              <NavLink to="/dashboard">Dashboard</NavLink>
              <button
                className="btn btn-ghost"
                onClick={() => { signOut(); nav("/"); }}
              >
                Log out
              </button>
            </>
          ) : (
            <>
              <NavLink to="/login">Log in</NavLink>
              <Link to="/signup" className="btn btn-primary">Sign up</Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}

function AuthCard({ title, subtitle, footer, children }) {
  return (
    <div className="auth-wrap">
      <div className="card auth-card">
        <h2>{title}</h2>
        <p className="muted">{subtitle}</p>
        {children}
        <div className="auth-footer">{footer}</div>
      </div>
    </div>
  );
}

function Field({ label, ...props }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input {...props} />
    </label>
  );
}

/* ---------- Pages ---------- */
function Home() {
  const { user } = useAuth();
  const features = [
    { icon: "☁", title: "Live conditions", text: "Bring weather and air quality together so you can see what a trip will really feel like." },
    { icon: "➜", title: "Smarter routes", text: "Compare routes by exposure and conditions, not just by distance and time." },
    { icon: "🔒", title: "Secure accounts", text: "Email-verified sign up, hashed passwords, and a protected dashboard." },
  ];
  return (
    <>
      <section className="hero">
        <span className="pill">Smarter, safer journeys</span>
        <h1>Plan routes with air quality and weather in mind</h1>
        <p>
          TravelRisk helps you choose healthier, safer ways to get around by
          combining conditions and route planning in one place.
        </p>
        <div className="hero-actions">
          {user ? (
            <Link className="btn btn-primary btn-lg" to="/dashboard">Go to dashboard</Link>
          ) : (
            <>
              <Link className="btn btn-primary btn-lg" to="/signup">Get started</Link>
              <Link className="btn btn-outline btn-lg" to="/login">Log in</Link>
            </>
          )}
        </div>
      </section>
      <section className="features">
        {features.map((f) => (
          <div className="card feature" key={f.title}>
            <div className="icon">{f.icon}</div>
            <h3>{f.title}</h3>
            <p>{f.text}</p>
          </div>
        ))}
      </section>
    </>
  );
}

function Signup() {
  const nav = useNavigate();
  const [f, setF] = useState({ name: "", email: "", password: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      await api("/register", "POST", f);
      nav(`/verify?email=${encodeURIComponent(f.email)}`);
    } catch (x) {
      setErr(x.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthCard
      title="Create your account"
      subtitle="Sign up to get started."
      footer={<>Already have an account? <Link to="/login">Log in</Link></>}
    >
      <form onSubmit={submit}>
        {err && <div className="alert alert-error">{err}</div>}
        <Field label="Full name" value={f.name} onChange={set("name")} placeholder="Your name" required />
        <Field label="Email" type="email" value={f.email} onChange={set("email")} placeholder="you@example.com" required />
        <Field label="Password" type="password" value={f.password} onChange={set("password")} placeholder="At least 8 characters" required />
        <button className="btn btn-primary btn-block" disabled={busy}>
          {busy ? "Creating account..." : "Sign up"}
        </button>
      </form>
    </AuthCard>
  );
}

function Verify() {
  const nav = useNavigate();
  const { signIn } = useAuth();
  const [params] = useSearchParams();
  const email = params.get("email") || "";
  const [otp, setOtp] = useState("");
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setErr("");
    setInfo("");
    setBusy(true);
    try {
      const d = await api("/verify-otp", "POST", { email, otp });
      await signIn(d.token);
      nav("/dashboard");
    } catch (x) {
      setErr(x.message);
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    setErr("");
    try {
      await api("/resend-otp", "POST", { email });
      setInfo("A new code has been sent.");
    } catch (x) {
      setErr(x.message);
    }
  };

  return (
    <AuthCard
      title="Verify your email"
      subtitle={`Enter the 6-digit code we sent to ${email || "your email"}.`}
      footer={<>Didn't get it? <button type="button" className="link-btn" onClick={resend}>Resend code</button></>}
    >
      <form onSubmit={submit}>
        {err && <div className="alert alert-error">{err}</div>}
        {info && <div className="alert alert-ok">{info}</div>}
        <label className="field">
          <span>Verification code</span>
          <input
            className="otp-input"
            value={otp}
            onChange={(e) => setOtp(e.target.value)}
            maxLength={6}
            inputMode="numeric"
            placeholder="000000"
            required
          />
        </label>
        <button className="btn btn-primary btn-block" disabled={busy}>
          {busy ? "Verifying..." : "Verify and continue"}
        </button>
      </form>
    </AuthCard>
  );
}

function Login() {
  const nav = useNavigate();
  const { signIn } = useAuth();
  const [f, setF] = useState({ email: "", password: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      const d = await api("/login", "POST", f);
      await signIn(d.token);
      nav("/dashboard");
    } catch (x) {
      if (x.message.startsWith("Email not verified")) {
        nav(`/verify?email=${encodeURIComponent(f.email)}`);
      } else {
        setErr(x.message);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthCard
      title="Welcome back"
      subtitle="Log in to your account."
      footer={<>New here? <Link to="/signup">Create an account</Link></>}
    >
      <form onSubmit={submit}>
        {err && <div className="alert alert-error">{err}</div>}
        <Field label="Email" type="email" value={f.email} onChange={set("email")} placeholder="you@example.com" required />
        <Field label="Password" type="password" value={f.password} onChange={set("password")} placeholder="Your password" required />
        <button className="btn btn-primary btn-block" disabled={busy}>
          {busy ? "Logging in..." : "Log in"}
        </button>
      </form>
    </AuthCard>
  );
}

const PLACES = [
  { name: "Lahore", lat: 31.5204, lon: 74.3587 },
  { name: "Islamabad", lat: 33.6844, lon: 73.0479 },
  { name: "Karachi", lat: 24.8607, lon: 67.0011 },
  { name: "Peshawar", lat: 34.0151, lon: 71.5249 },
  { name: "Multan", lat: 30.1575, lon: 71.5249 },
];

function aqiClass(category) {
  if (category === "Good") return "aqi-good";
  if (category === "Moderate") return "aqi-moderate";
  if (category === "Unhealthy for sensitive groups") return "aqi-sensitive";
  if (category === "Unhealthy") return "aqi-unhealthy";
  if (category === "Very unhealthy") return "aqi-very";
  if (category === "Hazardous") return "aqi-hazard";
  return "aqi-unknown";
}

const fmt = (v, unit = "") => (v === null || v === undefined ? "n/a" : `${v}${unit}`);

function Conditions({ place, setPlace }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);

  const load = async (p) => {
    setLoading(true);
    setErr("");
    try {
      setData(await api(`/conditions?lat=${p.lat}&lon=${p.lon}`));
    } catch (x) {
      setErr(x.message);
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(place); }, [place]);

  const useMyLocation = () => {
    if (!navigator.geolocation) {
      setErr("Location is not supported in this browser");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => setPlace({ name: "My location", lat: pos.coords.latitude, lon: pos.coords.longitude }),
      () => setErr("Could not get your location")
    );
  };

  const onSelect = (e) => {
    const p = PLACES.find((x) => x.name === e.target.value);
    if (p) setPlace(p);
  };

  return (
    <div className="card wide">
      <div className="cond-head">
        <h3>Current conditions: {place.name}</h3>
        <div className="cond-controls">
          <select
            className="select"
            value={PLACES.some((x) => x.name === place.name) ? place.name : ""}
            onChange={onSelect}
          >
            {!PLACES.some((x) => x.name === place.name) && <option value="">My location</option>}
            {PLACES.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
          </select>
          <button className="btn btn-outline" onClick={useMyLocation}>Use my location</button>
          <button className="btn btn-ghost" onClick={() => load(place)}>Refresh</button>
        </div>
      </div>

      {err && <div className="alert alert-error">{err}</div>}
      {loading && <p className="muted">Loading conditions...</p>}

      {data && !loading && (
        <div className="cond-grid">
          <div className="cond-box">
            <div className="cond-title">Weather</div>
            <div className="big">{fmt(data.weather.temperature_c, "°C")}</div>
            <p className="muted">{data.weather.description}</p>
            <div className="mini">
              <div><span>Feels like</span>{fmt(data.weather.feels_like_c, "°C")}</div>
              <div><span>Humidity</span>{fmt(data.weather.humidity_pct, "%")}</div>
              <div><span>Wind</span>{fmt(data.weather.wind_kmh, " km/h")}</div>
              <div><span>Rain</span>{fmt(data.weather.precipitation_mm, " mm")}</div>
            </div>
          </div>

          <div className="cond-box">
            <div className="cond-title">Air quality (US AQI)</div>
            <div className="big">{fmt(data.air.us_aqi)}</div>
            <span className={`aqi-badge ${aqiClass(data.air.category)}`}>{data.air.category}</span>
            <div className="mini">
              <div><span>PM2.5</span>{fmt(data.air.pm2_5, " µg/m³")}</div>
              <div><span>PM10</span>{fmt(data.air.pm10, " µg/m³")}</div>
              <div><span>Ozone</span>{fmt(data.air.ozone, " µg/m³")}</div>
              <div><span>NO₂</span>{fmt(data.air.no2, " µg/m³")}</div>
            </div>
          </div>
        </div>
      )}
      <p className="source">Data: {data ? data.source : "Open-Meteo, CAMS"} · updated every 10 minutes</p>
    </div>
  );
}

function haversineKm(a, b) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
}

function MapClickHandler({ onPick }) {
  useMapEvents({
    click(e) {
      onPick({ lat: e.latlng.lat, lng: e.latlng.lng });
    },
  });
  return null;
}

function MapCenter({ lat, lon }) {
  const map = useMap();
  useEffect(() => {
    map.setView([lat, lon]);
  }, [lat, lon, map]);
  return null;
}

const fmtCoord = (pt) => (pt ? `${pt.lat.toFixed(5)}, ${pt.lng.toFixed(5)}` : "Click on map");

function RouteMap({ place, start, setStart, dest, setDest, mode, setMode, onRouteSaved }) {
  const [picking, setPicking] = useState("start");
  const [routeData, setRouteData] = useState(null);
  const [selectedStrategy, setSelectedStrategy] = useState("healthiest");
  const [routeErr, setRouteErr] = useState("");
  const [routing, setRouting] = useState(false);
  const [saveName, setSaveName] = useState("");
  const [saveMsg, setSaveMsg] = useState("");
  const [saving, setSaving] = useState(false);

  const handlePick = (point) => {
    setRouteData(null);
    setRouteErr("");
    setSaveMsg("");
    if (picking === "start") {
      setStart(point);
      setPicking("dest");
    } else {
      setDest(point);
      if (!start) setPicking("start");
    }
  };

  const clear = () => {
    setStart(null);
    setDest(null);
    setRouteData(null);
    setRouteErr("");
    setSaveMsg("");
    setPicking("start");
  };

  const findRoutes = async () => {
    if (!start || !dest) return;
    setRouting(true);
    setRouteErr("");
    setSaveMsg("");
    try {
      const qs = new URLSearchParams({
        start_lat: String(start.lat),
        start_lon: String(start.lng),
        dest_lat: String(dest.lat),
        dest_lon: String(dest.lng),
        mode,
      });
      const res = await api(`/route?${qs.toString()}`);
      setRouteData(res);
    } catch (x) {
      setRouteErr(x.message);
      setRouteData(null);
    } finally {
      setRouting(false);
    }
  };

  const saveRoute = async () => {
    if (!routeData || !start || !dest) return;
    const chosen = routeData[selectedStrategy];
    setSaving(true);
    setSaveMsg("");
    setRouteErr("");
    try {
      const fallbackName = `${place.name} (${selectedStrategy}, ${mode})`;
      await api("/routes", "POST", {
        name: saveName.trim() || fallbackName,
        mode,
        strategy: selectedStrategy,
        start_lat: start.lat,
        start_lon: start.lng,
        dest_lat: dest.lat,
        dest_lon: dest.lng,
        distance_m: chosen.distance_m,
        exposure_score: chosen.exposure_score,
      });
      setSaveName("");
      setSaveMsg("Route saved to your account.");
      onRouteSaved();
    } catch (x) {
      setRouteErr(x.message);
    } finally {
      setSaving(false);
    }
  };

  const straightKm = start && dest ? haversineKm(start, dest) : null;

  return (
    <div className="card wide">
      <div className="cond-head">
        <div>
          <h3>Route map</h3>
          <p className="muted map-sub">Click the map to set your start and destination (max ~12 km span).</p>
        </div>
        <div className="cond-controls">
          <select
            className="select"
            value={mode}
            onChange={(e) => { setMode(e.target.value); setRouteData(null); }}
          >
            <option value="drive">Drive</option>
            <option value="walk">Walk</option>
          </select>
          <button
            type="button"
            className={`btn ${picking === "start" ? "btn-primary" : "btn-outline"}`}
            onClick={() => setPicking("start")}
          >
            Pick start
          </button>
          <button
            type="button"
            className={`btn ${picking === "dest" ? "btn-primary" : "btn-outline"}`}
            onClick={() => setPicking("dest")}
          >
            Pick destination
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={findRoutes}
            disabled={!start || !dest || routing}
          >
            {routing ? "Finding routes..." : "Find routes"}
          </button>
          <button type="button" className="btn btn-ghost" onClick={clear} disabled={!start && !dest}>
            Clear
          </button>
        </div>
      </div>

      {routeErr && <div className="alert alert-error">{routeErr}</div>}
      {saveMsg && <div className="alert alert-ok">{saveMsg}</div>}

      <div className="map-points">
        <div className="map-point">
          <span className="dot dot-start" />
          <div>
            <span className="map-label">Start</span>
            <strong>{fmtCoord(start)}</strong>
          </div>
        </div>
        <div className="map-point">
          <span className="dot dot-dest" />
          <div>
            <span className="map-label">Destination</span>
            <strong>{fmtCoord(dest)}</strong>
          </div>
        </div>
        <div className="map-point">
          <div>
            <span className="map-label">Straight-line preview</span>
            <strong>{straightKm !== null ? `${straightKm.toFixed(2)} km` : "Select both points"}</strong>
          </div>
        </div>
      </div>

      <div className="map-wrap">
        <MapContainer center={[place.lat, place.lon]} zoom={13} className="leaflet-box">
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <MapCenter lat={place.lat} lon={place.lon} />
          <MapClickHandler onPick={handlePick} />
          {start && (
            <CircleMarker
              center={[start.lat, start.lng]}
              radius={9}
              pathOptions={{ color: "#14532d", fillColor: "#16a34a", fillOpacity: 0.9, weight: 2 }}
            >
              <Tooltip permanent direction="top" offset={[0, -8]}>Start</Tooltip>
            </CircleMarker>
          )}
          {dest && (
            <CircleMarker
              center={[dest.lat, dest.lng]}
              radius={9}
              pathOptions={{ color: "#7f1d1d", fillColor: "#dc2626", fillOpacity: 0.9, weight: 2 }}
            >
              <Tooltip permanent direction="top" offset={[0, -8]}>Destination</Tooltip>
            </CircleMarker>
          )}
          {start && dest && !routeData && (
            <Polyline
              positions={[[start.lat, start.lng], [dest.lat, dest.lng]]}
              pathOptions={{ color: "#2563eb", weight: 3, dashArray: "6 6" }}
            />
          )}
          {routeData && (
            <>
              <Polyline
                positions={routeData.shortest.coords}
                pathOptions={{
                  color: "#2563eb",
                  weight: selectedStrategy === "shortest" ? 5 : 3,
                  opacity: selectedStrategy === "shortest" ? 0.95 : 0.6,
                  dashArray: "8 6",
                }}
              />
              <Polyline
                positions={routeData.healthiest.coords}
                pathOptions={{
                  color: "#16a34a",
                  weight: selectedStrategy === "healthiest" ? 5 : 3,
                  opacity: selectedStrategy === "healthiest" ? 0.95 : 0.7,
                }}
              />
            </>
          )}
        </MapContainer>
      </div>

      {routeData && (
        <div className="route-results">
          <div className="route-cards">
            <button
              type="button"
              className={`route-opt ${selectedStrategy === "healthiest" ? "route-opt-active" : ""}`}
              onClick={() => setSelectedStrategy("healthiest")}
            >
              <div className="route-opt-head">
                <span className="dot dot-start" />
                <strong>Healthiest route (lowest exposure)</strong>
              </div>
              <div className="route-metrics">
                <span>{(routeData.healthiest.distance_m / 1000).toFixed(2)} km</span>
                <span>Exposure score: {Math.round(routeData.healthiest.exposure_score)}</span>
              </div>
            </button>

            <button
              type="button"
              className={`route-opt ${selectedStrategy === "shortest" ? "route-opt-active" : ""}`}
              onClick={() => setSelectedStrategy("shortest")}
            >
              <div className="route-opt-head">
                <span className="dot dot-blue" />
                <strong>Shortest route (MinHeap A*)</strong>
              </div>
              <div className="route-metrics">
                <span>{(routeData.shortest.distance_m / 1000).toFixed(2)} km</span>
                <span>Exposure score: {Math.round(routeData.shortest.exposure_score)}</span>
              </div>
            </button>
          </div>

          <div className="route-save-bar">
            <input
              className="select route-name-input"
              value={saveName}
              onChange={(e) => setSaveName(e.target.value)}
              placeholder={`Name this ${selectedStrategy} route (optional)`}
            />
            <button type="button" className="btn btn-outline" onClick={saveRoute} disabled={saving}>
              {saving ? "Saving..." : "Save selected route"}
            </button>
          </div>

          <div className="dsa-bar">
            <span>
              <strong>Own MinHeap A*:</strong> {routeData.dsa.own_astar_ms} ms ({routeData.dsa.nodes_explored} nodes explored)
            </span>
            <span>
              <strong>NetworkX A*:</strong> {routeData.dsa.nx_astar_ms} ms ({routeData.dsa.distances_match ? "exact match" : "diff"})
            </span>
            <span>
              <strong>Graph:</strong> {routeData.dsa.graph_nodes} nodes / {routeData.dsa.graph_edges} edges ({routeData.dsa.graph_cache_hit ? "LRU cache hit" : "OSM download"})
            </span>
          </div>
          <p className="source">
            Exposure uses live US AQI ({fmt(routeData.conditions.us_aqi)} · {routeData.conditions.category}) and weather · Data: {routeData.conditions.source}, OpenStreetMap
          </p>
        </div>
      )}
    </div>
  );
}

function Dashboard() {
  const { user } = useAuth();
  const [place, setPlace] = useState(PLACES[0]);
  const [start, setStart] = useState(null);
  const [dest, setDest] = useState(null);
  const [mode, setMode] = useState("drive");
  const [savedRoutes, setSavedRoutes] = useState([]);
  const [routesErr, setRoutesErr] = useState("");
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const initial = user.name.trim().charAt(0).toUpperCase();

  const loadSavedRoutes = async () => {
    try {
      setSavedRoutes(await api("/routes"));
      setRoutesErr("");
    } catch (x) {
      setRoutesErr(x.message);
    }
  };

  useEffect(() => { loadSavedRoutes(); }, []);

  const loadIntoMap = (r) => {
    setStart({ lat: r.start_lat, lng: r.start_lon });
    setDest({ lat: r.dest_lat, lng: r.dest_lon });
    setMode(r.mode);
    setPlace({ name: r.name, lat: (r.start_lat + r.dest_lat) / 2, lon: (r.start_lon + r.dest_lon) / 2 });
  };

  const deleteSaved = async (id) => {
    try {
      await api(`/routes/${id}`, "DELETE");
      setSavedRoutes((prev) => prev.filter((r) => r.id !== id));
    } catch (x) {
      setRoutesErr(x.message);
    }
  };

  return (
    <div className="page">
      <div className="dash-head">
        <div className="avatar">{initial}</div>
        <div>
          <h1>{greeting}, {user.name}</h1>
          <p className="muted">Here is an overview of your account.</p>
        </div>
      </div>

      <div className="grid">
        <Conditions place={place} setPlace={setPlace} />

        <RouteMap
          place={place}
          start={start}
          setStart={setStart}
          dest={dest}
          setDest={setDest}
          mode={mode}
          setMode={setMode}
          onRouteSaved={loadSavedRoutes}
        />

        <div className="card wide">
          <h3>Saved routes</h3>
          {routesErr && <div className="alert alert-error">{routesErr}</div>}
          {savedRoutes.length === 0 ? (
            <p className="muted">No saved routes yet. Pick start and destination on the map, click Find routes, and save one.</p>
          ) : (
            <div className="saved-list">
              {savedRoutes.map((r) => (
                <div className="saved-item" key={r.id}>
                  <div>
                    <strong>{r.name}</strong>
                    <div className="muted saved-meta">
                      {r.mode} · {r.strategy} · {(r.distance_m / 1000).toFixed(2)} km · exposure {Math.round(r.exposure_score)}
                    </div>
                  </div>
                  <div className="cond-controls">
                    <button type="button" className="btn btn-outline" onClick={() => loadIntoMap(r)}>Load on map</button>
                    <button type="button" className="btn btn-ghost" onClick={() => deleteSaved(r.id)}>Delete</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card">
          <h3>Account details</h3>
          <dl className="details">
            <div><dt>Name</dt><dd>{user.name}</dd></div>
            <div><dt>Email</dt><dd>{user.email}</dd></div>
            <div><dt>Status</dt><dd><span className="badge badge-ok">Verified</span></dd></div>
            <div><dt>Account ID</dt><dd>#{user.id}</dd></div>
          </dl>
        </div>

        <div className="card">
          <h3>Security</h3>
          <ul className="checklist">
            <li>Email verified with a one-time code</li>
            <li>Password stored as a secure hash</li>
            <li>Signed session token (12 hours)</li>
          </ul>
        </div>
      </div>
    </div>
  );
}

/* ---------- App ---------- */
export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Navbar />
        <main>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/signup" element={<GuestOnly><Signup /></GuestOnly>} />
            <Route path="/verify" element={<GuestOnly><Verify /></GuestOnly>} />
            <Route path="/login" element={<GuestOnly><Login /></GuestOnly>} />
            <Route path="/dashboard" element={<Protected><Dashboard /></Protected>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
        <footer className="footer">© 2026 TravelRisk · Built with FastAPI and React</footer>
      </AuthProvider>
    </BrowserRouter>
  );
}