import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { fmtDate, fmtDuration, fmtKm } from "../lib/format";
import { Alert, PageHeader, TiltCard } from "../components/ui";

export default function SavedRoutes() {
  const nav = useNavigate();
  const [routes, setRoutes] = useState(null); // null = still loading
  const [err, setErr] = useState("");
  const [filter, setFilter] = useState("all");

  useEffect(() => {
    api("/routes")
      .then(setRoutes)
      .catch((x) => { setErr(x.message); setRoutes([]); });
  }, []);

  const remove = async (r) => {
    if (!window.confirm(`Delete "${r.name}"?`)) return;
    try {
      await api(`/routes/${r.id}`, "DELETE");
      setRoutes((prev) => prev.filter((x) => x.id !== r.id));
    } catch (x) {
      setErr(x.message);
    }
  };

  const shown = (routes || []).filter((r) => filter === "all" || r.mode === filter);

  return (
    <div className="page">
      <PageHeader title="Saved routes" subtitle="Re-check a trip with today's air and weather in one click.">
        <Link className="btn btn-primary btn-sm" to="/dashboard">+ Plan a new trip</Link>
      </PageHeader>

      <Alert>{err}</Alert>

      {routes === null ? (
        <div className="card-grid">
          {[1, 2, 3].map((i) => <div key={i} className="skeleton" style={{ height: 150 }} />)}
        </div>
      ) : routes.length === 0 ? (
        <div className="card empty">
          <div className="empty-icon" aria-hidden="true">⭐</div>
          <h2>No saved routes yet</h2>
          <p className="muted">Find a route in the planner, then press "Save route" to keep it here.</p>
          <Link className="btn btn-primary" to="/dashboard">Open the planner</Link>
        </div>
      ) : (
        <>
          <div className="segmented segmented-inline" role="group" aria-label="Filter by mode">
            {[["all", "All"], ["drive", "🚗 Drive"], ["walk", "🚶 Walk"]].map(([v, label]) => (
              <button key={v} type="button" className={filter === v ? "seg-on" : ""} aria-pressed={filter === v} onClick={() => setFilter(v)}>
                {label}
              </button>
            ))}
          </div>
          {shown.length === 0 && <p className="muted">No {filter} routes saved.</p>}
          <ul className="card-grid">
            {shown.map((r) => (
              <TiltCard as="li" key={r.id} className="card route-card" max={5}>
                <div className="route-card-head">
                  <h3 title={r.name}>{r.name}</h3>
                  <span className={`chip ${r.strategy === "healthiest" ? "chip-green" : "chip-indigo"}`}>
                    {r.strategy === "healthiest" ? "Healthier" : "Shortest"}
                  </span>
                </div>
                <p className="route-card-main">
                  {fmtKm(r.distance_m)} · about {fmtDuration(r.distance_m, r.mode)}
                </p>
                <p className="muted small">
                  {r.mode === "walk" ? "🚶 Walk" : "🚗 Drive"} · saved {fmtDate(r.created_at)}
                </p>
                <div className="action-row">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm btn-grow"
                    onClick={() => nav("/dashboard", { state: { savedRoute: r } })}
                  >
                    Show on map
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => remove(r)} aria-label={`Delete ${r.name}`}>
                    Delete
                  </button>
                </div>
              </TiltCard>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
