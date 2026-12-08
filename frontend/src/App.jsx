import { createContext, useContext, useEffect, useRef, useState } from "react";
import {
  BrowserRouter, Routes, Route, Navigate, Link, NavLink,
  useNavigate, useSearchParams,
} from "react-router-dom";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  MapContainer, TileLayer, Marker, Circle, Polyline,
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
    let message = "Please check your input";
    if (typeof data.detail === "string") message = data.detail;
    // FastAPI validation errors (422) arrive as a list like [{loc: [..., "password"], msg: "..."}]
    else if (Array.isArray(data.detail) && data.detail[0]?.msg) {
      const field = data.detail[0].loc?.at(-1);
      message = `${typeof field === "string" ? `${field[0].toUpperCase()}${field.slice(1)}: ` : ""}${data.detail[0].msg}`;
    }
    const err = new Error(message);
    err.status = res.status;
    throw err;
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
  const signOut = async () => {
    // Tell the server first so this token (and copies on other devices) stops working.
    try { await api("/logout", "POST"); } catch { /* already expired: nothing to revoke */ }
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
              <NavLink to="/dashboard">Plan a trip</NavLink>
              <button
                className="btn btn-ghost"
                onClick={async () => { await signOut(); nav("/"); }}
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
        <Field
          label="Password"
          type="password"
          value={f.password}
          onChange={set("password")}
          placeholder="At least 8 characters"
          minLength={8}
          autoComplete="new-password"
          required
        />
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
  // A code was just sent when we arrive here, and the server allows one per 60 s.
  const [cooldown, setCooldown] = useState(60);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const id = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  const submit = async (e) => {
    e.preventDefault();
    setErr("");
    setInfo("");
    setBusy(true);
    try {
      const d = await api("/verify-otp", "POST", { email, otp: otp.trim() });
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
    setInfo("");
    try {
      await api("/resend-otp", "POST", { email });
      setInfo("A new code has been sent. Check your inbox and spam folder.");
      setOtp("");
      setCooldown(60);
    } catch (x) {
      setErr(x.message);
    }
  };

  return (
    <AuthCard
      title="Verify your email"
      subtitle={`Enter the 6-digit code we sent to ${email || "your email"}. It expires in 10 minutes.`}
      footer={
        <>
          Didn't get it?{" "}
          {cooldown > 0 ? (
            <span>Resend in {cooldown}s</span>
          ) : (
            <button type="button" className="link-btn" onClick={resend}>Resend code</button>
          )}
        </>
      }
    >
      <form onSubmit={submit}>
        {err && <div className="alert alert-error">{err}</div>}
        {info && <div className="alert alert-ok">{info}</div>}
        <label className="field">
          <span>Verification code</span>
          <input
            className="otp-input"
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
            maxLength={6}
            inputMode="numeric"
            autoComplete="one-time-code"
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
      footer={<>New here? <Link to="/signup">Create an account</Link> · <Link to="/forgot">Forgot password?</Link></>}
    >
      <form onSubmit={submit}>
        {err && <div className="alert alert-error">{err}</div>}
        <Field label="Email" type="email" value={f.email} onChange={set("email")} placeholder="you@example.com" required />
        <Field label="Password" type="password" value={f.password} onChange={set("password")} placeholder="Your password" autoComplete="current-password" required />
        <button className="btn btn-primary btn-block" disabled={busy}>
          {busy ? "Logging in..." : "Log in"}
        </button>
      </form>
    </AuthCard>
  );
}

/* Placeholder UI (plain form, no styling work yet): forgot password in two steps. */
function ForgotPassword() {
  const nav = useNavigate();
  const { signIn } = useAuth();
  const [step, setStep] = useState(1);
  const [f, setF] = useState({ email: "", otp: "", new_password: "" });
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const sendCode = async (e) => {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      const d = await api("/forgot-password", "POST", { email: f.email });
      setInfo(d.message);
      setStep(2);
    } catch (x) {
      setErr(x.message);
    } finally {
      setBusy(false);
    }
  };

  const reset = async (e) => {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      const d = await api("/reset-password", "POST", f);
      await signIn(d.token);
      nav("/dashboard");
    } catch (x) {
      setErr(x.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthCard
      title="Reset your password"
      subtitle={step === 1 ? "We'll email you a 6-digit code." : "Enter the code and your new password."}
      footer={<>Remembered it? <Link to="/login">Log in</Link></>}
    >
      {err && <div className="alert alert-error">{err}</div>}
      {info && step === 2 && <div className="alert alert-ok">{info}</div>}
      {step === 1 ? (
        <form onSubmit={sendCode}>
          <Field label="Email" type="email" value={f.email} onChange={set("email")} placeholder="you@example.com" required />
          <button className="btn btn-primary btn-block" disabled={busy}>{busy ? "Sending..." : "Send code"}</button>
        </form>
      ) : (
        <form onSubmit={reset}>
          <Field label="Code" inputMode="numeric" maxLength={6} value={f.otp} onChange={set("otp")} placeholder="123456" required />
          <Field label="New password" type="password" value={f.new_password} onChange={set("new_password")} placeholder="At least 8 characters" autoComplete="new-password" required />
          <button className="btn btn-primary btn-block" disabled={busy}>{busy ? "Saving..." : "Set new password"}</button>
          <button type="button" className="btn btn-ghost btn-block" onClick={() => { setStep(1); setInfo(""); }}>
            Use a different email / resend
          </button>
        </form>
      )}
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

// Must match MAX_SPAN_M in backend/main.py
const MAX_KM = 12;
// Rough average speeds, only used for the "about X min" estimate
const SPEED_KMH = { drive: 25, walk: 4.8 };

const AQI_INFO = {
  Good: { cls: "aqi-good", advice: "Air is clean. A good time to travel." },
  Moderate: { cls: "aqi-moderate", advice: "Air is acceptable. Very sensitive people should take it easy." },
  "Unhealthy for sensitive groups": {
    cls: "aqi-sensitive",
    advice: "Children, older people and anyone with asthma should limit time outside.",
  },
  Unhealthy: { cls: "aqi-unhealthy", advice: "Everyone may feel effects. Keep car windows closed and wear a mask if walking." },
  "Very unhealthy": { cls: "aqi-very", advice: "Avoid walking outside. Wear an N95 mask if you must go out." },
  Hazardous: { cls: "aqi-hazard", advice: "Stay indoors if you can and postpone trips that are not essential." },
};
const aqiInfo = (category) => AQI_INFO[category] || { cls: "aqi-unknown", advice: "" };

const GEO_ERRORS = {
  1: "Location permission is blocked. Click the icon at the left of the address bar, allow location, then try again.",
  2: "Your device could not work out where you are. Click the map to set your start instead.",
  3: "Finding your location took too long. Try again, or click the map to set your start.",
};

const fmt = (v, unit = "") => (v === null || v === undefined ? "n/a" : `${v}${unit}`);
const fmtKm = (m) => `${(m / 1000).toFixed(1)} km`;
const fmtMeters = (m) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`);

function fmtDuration(distM, mode) {
  const min = Math.max(1, Math.round((distM / 1000 / SPEED_KMH[mode]) * 60));
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`;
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

/* ---------- Conditions (compact) ---------- */
function ConditionsCard({ place, onCityChange }) {
  // `result.key` tells us which location the stored answer belongs to,
  // so "loading" is simply: the answer is for a different place than the current one.
  const [result, setResult] = useState({ key: null, data: null, err: "" });
  const isPreset = PLACES.some((p) => p.name === place.name);
  const key = `${place.lat},${place.lon}`;

  useEffect(() => {
    let cancelled = false;
    api(`/conditions?lat=${place.lat}&lon=${place.lon}`)
      .then((d) => { if (!cancelled) setResult({ key, data: d, err: "" }); })
      .catch((x) => { if (!cancelled) setResult({ key, data: null, err: x.message }); });
    return () => { cancelled = true; };
  }, [key, place.lat, place.lon]);

  const loading = result.key !== key;
  const { data, err } = result;
  const info = data ? aqiInfo(data.air.category) : null;

  return (
    <section className="card side-card">
      <div className="side-head">
        <h3>Conditions now</h3>
        <select
          className="select select-sm"
          aria-label="City"
          value={isPreset ? place.name : ""}
          onChange={(e) => {
            const p = PLACES.find((x) => x.name === e.target.value);
            if (p) onCityChange(p);
          }}
        >
          {!isPreset && <option value="">{place.name}</option>}
          {PLACES.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
        </select>
      </div>

      {err && <div className="alert alert-error">{err}</div>}
      {loading && !data && <p className="muted">Loading conditions...</p>}

      {data && (
        <>
          <div className="cond-row">
            <div>
              <div className="big">{fmt(data.weather.temperature_c, "°C")}</div>
              <span className="muted">{data.weather.description}</span>
            </div>
            <div className="cond-aqi">
              <div className="big">{fmt(data.air.us_aqi)} <span className="unit">AQI</span></div>
              <span className={`aqi-badge ${info.cls}`}>{data.air.category}</span>
            </div>
          </div>
          {info.advice && <p className="advice">{info.advice}</p>}
          <details className="more">
            <summary>More details</summary>
            <div className="mini">
              <div><span>Feels like</span>{fmt(data.weather.feels_like_c, "°C")}</div>
              <div><span>Humidity</span>{fmt(data.weather.humidity_pct, "%")}</div>
              <div><span>Wind</span>{fmt(data.weather.wind_kmh, " km/h")}</div>
              <div><span>Rain</span>{fmt(data.weather.precipitation_mm, " mm")}</div>
              <div><span>PM2.5</span>{fmt(data.air.pm2_5, " µg/m³")}</div>
              <div><span>PM10</span>{fmt(data.air.pm10, " µg/m³")}</div>
              <div><span>Ozone</span>{fmt(data.air.ozone, " µg/m³")}</div>
              <div><span>NO₂</span>{fmt(data.air.no2, " µg/m³")}</div>
            </div>
          </details>
        </>
      )}
      <p className="source">
        Weather and air quality: <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a>
        {" · "}
        <a href="https://atmosphere.copernicus.eu/" target="_blank" rel="noreferrer">CAMS (Copernicus)</a>
        {" · updates every 10 min"}
      </p>
    </section>
  );
}

/* ---------- Map ---------- */
const pinIcon = (cls, text) =>
  L.divIcon({ className: "", html: `<div class="pin ${cls}">${text}</div>`, iconSize: [30, 30], iconAnchor: [15, 15] });
const START_ICON = pinIcon("pin-start", "A");
const DEST_ICON = pinIcon("pin-dest", "B");
const ROUTE_COLORS = { healthiest: "#16a34a", shortest: "#2563eb" };

function MapClickHandler({ onPick }) {
  useMapEvents({
    click(e) {
      onPick({ lat: e.latlng.lat, lng: e.latlng.lng });
    },
  });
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

function TripMap({ initialCenter, start, dest, accuracy, focus, hint, routeData, selected, onSelect, onMapClick, onMoveStart, onMoveDest }) {
  const order = selected === "healthiest" ? ["shortest", "healthiest"] : ["healthiest", "shortest"];
  return (
    <div className="planner-map">
      <MapContainer center={initialCenter} zoom={13} className="leaflet-box">
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <MapFocus focus={focus} />
        <MapClickHandler onPick={onMapClick} />

        {start && accuracy && (
          <Circle
            center={[start.lat, start.lng]}
            radius={accuracy}
            interactive={false}
            pathOptions={{ color: "#2563eb", weight: 1, fillOpacity: 0.08 }}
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
      </MapContainer>
      {hint && <div className="map-hint">{hint}</div>}
    </div>
  );
}

/* ---------- Route results ---------- */
function RouteResults({ data, mode, selected, onSelect, onSave }) {
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const h = data.healthiest;
  const s = data.shortest;
  const same = Math.abs(h.distance_m - s.distance_m) < 1 && Math.abs(h.exposure_score - s.exposure_score) < 1;
  const lessPct = s.exposure_score > 0 ? Math.round((1 - h.exposure_score / s.exposure_score) * 100) : 0;
  const extraM = h.distance_m - s.distance_m;
  const c = data.conditions;

  const save = async () => {
    setSaving(true);
    const ok = await onSave(name);
    if (ok) setName("");
    setSaving(false);
  };

  return (
    <section className="card side-card">
      <h3>Your routes</h3>

      {same ? (
        <div className="route-opt route-opt-active">
          <div className="route-opt-head">
            <span className="line-swatch" style={{ background: ROUTE_COLORS.healthiest }} />
            <strong>Best route</strong>
          </div>
          <div className="route-main">{fmtKm(h.distance_m)} · about {fmtDuration(h.distance_m, mode)}</div>
          <div className="muted small">This is both the shortest and the healthiest way.</div>
        </div>
      ) : (
        <div className="route-list">
          <button
            type="button"
            className={`route-opt ${selected === "healthiest" ? "route-opt-active" : ""}`}
            onClick={() => onSelect("healthiest")}
          >
            <div className="route-opt-head">
              <span className="line-swatch" style={{ background: ROUTE_COLORS.healthiest }} />
              <strong>Healthier route</strong>
              <span className="tag">Recommended</span>
            </div>
            <div className="route-main">{fmtKm(h.distance_m)} · about {fmtDuration(h.distance_m, mode)}</div>
            <div className="good small">
              {lessPct > 0 ? `${lessPct}% less pollution exposure` : "Lower pollution exposure"}
              {extraM > 50 ? ` · ${fmtMeters(extraM)} longer` : ""}
            </div>
          </button>
          <button
            type="button"
            className={`route-opt ${selected === "shortest" ? "route-opt-active" : ""}`}
            onClick={() => onSelect("shortest")}
          >
            <div className="route-opt-head">
              <span className="line-swatch" style={{ background: ROUTE_COLORS.shortest }} />
              <strong>Shortest route</strong>
            </div>
            <div className="route-main">{fmtKm(s.distance_m)} · about {fmtDuration(s.distance_m, mode)}</div>
            <div className="muted small">Shortest distance, but busier roads</div>
          </button>
        </div>
      )}
      {(h.hazards_near > 0 || s.hazards_near > 0) && (
        <p className="muted small">
          ⚠️ Reported hazards near the route: healthier {h.hazards_near ?? 0}, shortest {s.hazards_near ?? 0}.
        </p>
      )}

      <div className="save-row">
        <input
          className="select"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Name (optional), e.g. Home to work"
          maxLength={80}
        />
        <button type="button" className="btn btn-outline" onClick={save} disabled={saving}>
          {saving ? "Saving..." : "Save"}
        </button>
      </div>

      <p className="muted small">Times are rough estimates. Click a line on the map to compare.</p>

      <details className="more">
        <summary>Technical details (A* and caching)</summary>
        <ul className="tech">
          <li>Our A* (own binary heap): {data.dsa.own_astar_ms} ms, {data.dsa.nodes_explored} nodes explored</li>
          <li>
            NetworkX A* (library): {data.dsa.nx_astar_ms} ms, results{" "}
            {data.dsa.distances_match ? "match ✓" : "differ ✗"}
          </li>
          <li>Healthiest A*: {data.dsa.healthiest_nodes_explored} nodes explored</li>
          <li>
            Road graph: {data.dsa.graph_nodes} nodes / {data.dsa.graph_edges} edges,{" "}
            {data.dsa.graph_source?.startsWith("prebuilt:")
              ? `from the pre-downloaded ${data.dsa.graph_source.slice(9)} map`
              : data.dsa.graph_cache_hit ? "from our LRU cache" : "downloaded from OpenStreetMap"}
          </li>
          <li>
            Exposure risk factor {c.env_risk} (AQI {fmt(c.us_aqi)}, {fmt(c.temperature_c, "°C")},
            rain {fmt(c.precipitation_mm, " mm")}, wind {fmt(c.wind_kmh, " km/h")})
          </li>
        </ul>
      </details>

      <p className="source">
        Roads: © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>
        {" contributors · Air and weather: Open-Meteo, CAMS"}
      </p>
    </section>
  );
}

/* ---------- Saved routes ---------- */
function SavedRoutes({ routes, err, onLoad, onDelete }) {
  return (
    <section className="card side-card">
      <h3>Saved routes</h3>
      {err && <div className="alert alert-error">{err}</div>}
      {routes.length === 0 ? (
        <p className="muted small">Routes you save will appear here.</p>
      ) : (
        <ul className="saved-list">
          {routes.map((r) => (
            <li className="saved-item" key={r.id}>
              <div className="saved-text">
                <strong>{r.name}</strong>
                <span className="muted small">
                  {r.mode === "walk" ? "Walk" : "Drive"} · {r.strategy === "healthiest" ? "Healthier" : "Shortest"} ·{" "}
                  {fmtKm(r.distance_m)}
                </span>
              </div>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => onLoad(r)}>Show</button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                aria-label={`Delete ${r.name}`}
                onClick={() => onDelete(r)}
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/* Placeholder UI for crowd hazard reports (plain list + form; map markers come later). */
function HazardsCard({ point }) {
  const [types, setTypes] = useState([]);
  const [nearby, setNearby] = useState([]);
  const [mine, setMine] = useState([]);
  const [kind, setKind] = useState("smoke");
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState(null);

  const load = async () => {
    try {
      const qs = new URLSearchParams({ lat: String(point.lat), lon: String(point.lng), radius_km: "5" });
      const [n, m] = await Promise.all([api(`/hazards?${qs.toString()}`), api("/hazards/mine")]);
      setNearby(n);
      setMine(m);
    } catch (x) {
      setMsg({ type: "error", text: x.message });
    }
  };
  useEffect(() => { api("/hazard-types").then(setTypes).catch(() => {}); }, []);
  useEffect(() => { load(); }, [point.lat, point.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  const report = async () => {
    try {
      await api("/hazards", "POST", { kind, note, lat: point.lat, lon: point.lng });
      setNote("");
      setMsg({ type: "ok", text: "Thanks! Healthier routes will now avoid this spot." });
      load();
    } catch (x) {
      setMsg({ type: "error", text: x.message });
    }
  };

  const remove = async (id) => {
    try {
      await api(`/hazards/${id}`, "DELETE");
      load();
    } catch (x) {
      setMsg({ type: "error", text: x.message });
    }
  };

  const mineIds = new Set(mine.map((h) => h.id));
  return (
    <details className="card side-card">
      <summary>Hazard reports ({nearby.length} within 5 km)</summary>
      {msg && <div className={`alert alert-${msg.type}`}>{msg.text}</div>}
      <p className="muted small">Report a problem at the {point.isStart ? "A pin" : "city centre (set pin A to choose a spot)"}.</p>
      <div className="save-row">
        <select className="select" value={kind} onChange={(e) => setKind(e.target.value)}>
          {types.map((t) => <option key={t.kind} value={t.kind}>{t.label} ({t.hours} h)</option>)}
        </select>
      </div>
      <div className="save-row">
        <input className="select" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional)" maxLength={200} />
        <button type="button" className="btn btn-outline" onClick={report}>Report</button>
      </div>
      {nearby.length === 0 ? (
        <p className="muted small">No active reports nearby.</p>
      ) : (
        <ul className="saved-list">
          {nearby.map((h) => (
            <li className="saved-item" key={h.id}>
              <div className="saved-text">
                <strong>{h.label}</strong>
                <span className="muted small">
                  {fmtMeters(h.distance_m)} away{h.note ? ` · ${h.note}` : ""}
                </span>
              </div>
              {mineIds.has(h.id) && (
                <button type="button" className="btn btn-ghost btn-sm" aria-label="Delete my report" onClick={() => remove(h.id)}>✕</button>
              )}
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}

/* ---------- Dashboard ---------- */
function Dashboard() {
  const { user } = useAuth();
  const [place, setPlace] = useState(PLACES[0]);
  const [start, setStart] = useState(null); // { lat, lng, label }
  const [dest, setDest] = useState(null); // { lat, lng }
  const [mode, setMode] = useState("drive");
  const [accuracy, setAccuracy] = useState(null); // metres, only for "my location"
  const [focus, setFocus] = useState(null);
  const [routeData, setRouteData] = useState(null);
  const [selected, setSelected] = useState("healthiest");
  const [routing, setRouting] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [locating, setLocating] = useState(false);
  const [msg, setMsg] = useState(null); // { type: "error" | "ok" | "warn", text }
  const [savedRoutes, setSavedRoutes] = useState([]);
  const [routesErr, setRoutesErr] = useState("");
  const reqId = useRef(0); // ignores answers from searches that were replaced or cancelled

  const loadSavedRoutes = async () => {
    try {
      setSavedRoutes(await api("/routes"));
      setRoutesErr("");
    } catch (x) {
      setRoutesErr(x.message);
    }
  };
  useEffect(() => { loadSavedRoutes(); }, []);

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
      setMsg({ type: "ok", text: "Route saved." });
      loadSavedRoutes();
      return true;
    } catch (x) {
      setMsg({ type: "error", text: x.message });
      return false;
    }
  };

  const showSaved = (r) => {
    const s = { lat: r.start_lat, lng: r.start_lon, label: "Saved start" };
    const d = { lat: r.dest_lat, lng: r.dest_lon };
    resetResult();
    setStart(s);
    setDest(d);
    setMode(r.mode);
    setAccuracy(null);
    setPlace({ name: r.name, lat: (s.lat + d.lat) / 2, lon: (s.lng + d.lng) / 2 });
    setFocus({ bounds: [[s.lat, s.lng], [d.lat, d.lng]] });
    window.scrollTo({ top: 0, behavior: "smooth" });
    findRoutes(s, d, r.mode, r.strategy);
  };

  const deleteSaved = async (r) => {
    if (!window.confirm(`Delete "${r.name}"?`)) return;
    try {
      await api(`/routes/${r.id}`, "DELETE");
      setSavedRoutes((prev) => prev.filter((x) => x.id !== r.id));
    } catch (x) {
      setRoutesErr(x.message);
    }
  };

  let hint = "";
  if (!start) hint = "Click the map to set your start (A)";
  else if (!dest) hint = "Now click the map to set your destination (B)";
  else if (!routeData && !routing) hint = "Press Find routes. Drag A or B to adjust.";

  const firstName = user.name.trim().split(/\s+/)[0];

  return (
    <div className="page page-wide">
      <div className="dash-title">
        <h1>Plan a trip</h1>
        <p className="muted">Hi {firstName}. Pick two points to compare the shortest and the healthiest way there.</p>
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
          <section className="card side-card">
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
            </div>

            {msg && <div className={`alert alert-${msg.type}`}>{msg.text}</div>}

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

          <SavedRoutes routes={savedRoutes} err={routesErr} onLoad={showSaved} onDelete={deleteSaved} />

          <HazardsCard point={start ? { lat: start.lat, lng: start.lng, isStart: true } : { lat: place.lat, lng: place.lon, isStart: false }} />

          <details className="card side-card account">
            <summary>Your account</summary>
            <dl className="details">
              <div><dt>Name</dt><dd>{user.name}</dd></div>
              <div><dt>Email</dt><dd>{user.email}</dd></div>
              <div><dt>Status</dt><dd><span className="badge badge-ok">Verified</span></dd></div>
            </dl>
          </details>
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
            <Route path="/forgot" element={<GuestOnly><ForgotPassword /></GuestOnly>} />
            <Route path="/dashboard" element={<Protected><Dashboard /></Protected>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
        <footer className="footer">© 2026 TravelRisk · Built with FastAPI and React</footer>
      </AuthProvider>
    </BrowserRouter>
  );
}