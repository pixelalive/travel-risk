import { useState } from "react";
import { Link } from "react-router-dom";
import { ROUTE_COLORS, fmt, fmtKm, fmtMeters, fmtDuration } from "../lib/format";
import { Attribution } from "./ui";

export default function RouteResults({ data, mode, selected, onSelect, onSave }) {
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const h = data.healthiest;
  const s = data.shortest;
  const same = Math.abs(h.distance_m - s.distance_m) < 1 && Math.abs(h.exposure_score - s.exposure_score) < 1;
  const lessPct = s.exposure_score > 0 ? Math.round((1 - h.exposure_score / s.exposure_score) * 100) : 0;
  const extraM = h.distance_m - s.distance_m;
  const c = data.conditions;

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    const ok = await onSave(name);
    if (ok) setName("");
    setSaving(false);
  };

  return (
    <section className="card panel">
      <h2>Your routes</h2>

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
            aria-pressed={selected === "healthiest"}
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
            aria-pressed={selected === "shortest"}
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
          ⚠️ Reported hazards near the route: healthier {h.hazards_near ?? 0}, shortest {s.hazards_near ?? 0}.{" "}
          <Link to="/hazards">View hazards</Link>
        </p>
      )}

      <form className="inline-form" onSubmit={save}>
        <input
          className="input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Name (optional), e.g. Home to work"
          aria-label="Route name"
          maxLength={80}
        />
        <button className="btn btn-outline" disabled={saving}>
          {saving ? "Saving..." : "Save route"}
        </button>
      </form>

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
          <li>Hazard reports considered: {data.dsa.hazards_considered ?? 0}</li>
          <li>
            Exposure risk factor {c.env_risk} (AQI {fmt(c.us_aqi)}, {fmt(c.temperature_c, "°C")},
            rain {fmt(c.precipitation_mm, " mm")}, wind {fmt(c.wind_kmh, " km/h")})
          </li>
        </ul>
      </details>

      <Attribution osm />
    </section>
  );
}
