import { createContext, useContext, useEffect, useState } from "react";
import {
  BrowserRouter, Routes, Route, Navigate, Link, NavLink,
  useNavigate, useSearchParams,
} from "react-router-dom";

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
  { name: "Copenhagen", lat: 55.6761, lon: 12.5683 },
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

function Conditions() {
  const [place, setPlace] = useState(PLACES[0]);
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

function Dashboard() {
  const { user } = useAuth();
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const initial = user.name.trim().charAt(0).toUpperCase();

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
        <Conditions />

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

        <div className="card stat">
          <span className="badge badge-soon">Coming soon</span>
          <div className="stat-value">Route planner</div>
          <p>Compare routes by air quality and weather exposure.</p>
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