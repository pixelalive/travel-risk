import { Link } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { Scene, TiltCard } from "../components/ui";

const FEATURES = [
  { icon: "🌫️", title: "Live air and weather", text: "Real-time AQI, PM2.5, temperature, rain and wind for your city, refreshed every 10 minutes." },
  { icon: "🧭", title: "Healthier routes", text: "Compare the shortest route with one that avoids polluted, busy roads, and see how much exposure you save." },
  { icon: "⚠️", title: "Crowd hazard reports", text: "Report smoke, dust, floods or accidents. Healthier routes steer around them until they expire." },
  { icon: "⭐", title: "Saved trips", text: "Save routes you take often and re-check them with today's conditions in one click." },
  { icon: "⚡", title: "Fast, own algorithms", text: "A* search on our own binary heap, an LRU cache and a spatial grid keep searches quick." },
  { icon: "🔒", title: "Secure accounts", text: "Email-verified sign up, hashed passwords and codes, and log-out on every device." },
];

export default function Home() {
  const { user } = useAuth();
  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <span className="pill">Lahore · Islamabad · Karachi · Peshawar · Multan</span>
          <h1>
            Plan routes that are <span className="grad-text">kinder to your lungs</span>
          </h1>
          <p className="lead">
            TravelRisk combines live air quality, weather and community hazard reports to find the
            healthier way from A to B, not just the shortest one.
          </p>
          <div className="hero-actions">
            {user ? (
              <>
                <Link className="btn btn-primary btn-lg" to="/dashboard">Plan a trip</Link>
                <Link className="btn btn-outline btn-lg" to="/saved">Saved routes</Link>
              </>
            ) : (
              <>
                <Link className="btn btn-primary btn-lg" to="/signup">Get started free</Link>
                <Link className="btn btn-outline btn-lg" to="/login">Log in</Link>
              </>
            )}
          </div>
          <dl className="hero-stats">
            <div><dt>Cities</dt><dd>5</dd></div>
            <div><dt>Updates</dt><dd>10 min</dd></div>
            <div><dt>Route options</dt><dd>2</dd></div>
          </dl>
        </div>
        <div className="hero-visual">
          <Scene variant="hero" />
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <h2>Everything you need for a cleaner commute</h2>
          <p className="muted">Built for Pakistani cities, where smog and heat change by the hour.</p>
        </div>
        <div className="feature-grid">
          {FEATURES.map((f) => (
            <TiltCard key={f.title} className="card feature">
              <div className="icon" aria-hidden="true">{f.icon}</div>
              <h3>{f.title}</h3>
              <p className="muted">{f.text}</p>
            </TiltCard>
          ))}
        </div>
      </section>

      <section className="section">
        <TiltCard className="cta" max={3}>
          <div>
            <h2>Ready for your next trip?</h2>
            <p>Pick two points on the map and compare routes in seconds.</p>
          </div>
          <Link className="btn btn-light btn-lg" to={user ? "/dashboard" : "/signup"}>
            {user ? "Open the planner" : "Create an account"}
          </Link>
        </TiltCard>
      </section>
    </>
  );
}
