import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useTheme } from "../lib/theme";
import { PageHeader, TiltCard } from "../components/ui";

export default function Profile() {
  const { user, signOut } = useAuth();
  const { theme, toggle } = useTheme();
  const nav = useNavigate();
  const [counts, setCounts] = useState({ routes: "…", hazards: "…" });

  useEffect(() => {
    Promise.all([api("/routes").catch(() => null), api("/hazards/mine").catch(() => null)]).then(([r, h]) =>
      setCounts({ routes: r ? r.length : "n/a", hazards: h ? h.length : "n/a" }),
    );
  }, []);

  const logoutEverywhere = async () => {
    if (!window.confirm("Log out on every device (including this one)?")) return;
    await signOut();
    nav("/login");
  };

  return (
    <div className="page page-narrow">
      <PageHeader title="Your profile" />

      <TiltCard className="card profile-card" max={4}>
        <div className="avatar avatar-lg" aria-hidden="true">{user.name.trim()[0]?.toUpperCase()}</div>
        <div className="profile-id">
          <h2>{user.name}</h2>
          <p className="muted">{user.email}</p>
          <span className="chip chip-green">✓ Email verified</span>
        </div>
      </TiltCard>

      <div className="stat-grid">
        <Link to="/saved" className="card stat">
          <span className="stat-value">{counts.routes}</span>
          <span className="muted">Saved routes</span>
        </Link>
        <Link to="/hazards" className="card stat">
          <span className="stat-value">{counts.hazards}</span>
          <span className="muted">Active hazard reports</span>
        </Link>
      </div>

      <section className="card panel">
        <h2>Preferences</h2>
        <div className="setting">
          <div>
            <strong>Dark theme</strong>
            <p className="muted small">Saved in this browser.</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={theme === "dark"}
            aria-label="Dark theme"
            className={`switch ${theme === "dark" ? "switch-on" : ""}`}
            onClick={toggle}
          >
            <span />
          </button>
        </div>
      </section>

      <section className="card panel">
        <h2>Security</h2>
        <div className="setting">
          <div>
            <strong>Password</strong>
            <p className="muted small">To change it, log out and use "Forgot password?" on the log in page.</p>
          </div>
        </div>
        <div className="setting">
          <div>
            <strong>Log out everywhere</strong>
            <p className="muted small">Ends your session on every phone and computer using this account.</p>
          </div>
          <button type="button" className="btn btn-danger btn-sm" onClick={logoutEverywhere}>Log out all devices</button>
        </div>
      </section>
    </div>
  );
}
