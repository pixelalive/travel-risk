// Crowd hazard reports: map with markers, report form, nearby list and "my reports".
import { useCallback, useEffect, useState } from "react";
import { api } from "../lib/api";
import { PLACES, HAZARD_ICONS, fmtMeters, fmtTimeLeft } from "../lib/format";
import { HazardMap } from "../components/maps";
import { Alert, PageHeader } from "../components/ui";

const RADII = [2, 5, 10, 20]; // km; the backend allows up to 20

export default function Hazards() {
  const [city, setCity] = useState(PLACES[0]);
  const [spot, setSpot] = useState({ lat: PLACES[0].lat, lng: PLACES[0].lon });
  const [focus, setFocus] = useState(null);
  const [radius, setRadius] = useState(5);
  const [types, setTypes] = useState([]);
  const [nearby, setNearby] = useState([]);
  const [mine, setMine] = useState([]);
  const [kind, setKind] = useState("smoke");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    api("/hazard-types").then(setTypes).catch(() => {});
  }, []);

  const loadMine = useCallback(() => api("/hazards/mine").then(setMine).catch(() => {}), []);
  useEffect(() => { loadMine(); }, [loadMine]);

  const loadNearby = useCallback(() => {
    const qs = new URLSearchParams({ lat: String(spot.lat), lon: String(spot.lng), radius_km: String(radius) });
    return api(`/hazards?${qs.toString()}`)
      .then(setNearby)
      .catch((x) => setMsg({ type: "error", text: x.message }));
  }, [spot.lat, spot.lng, radius]);
  useEffect(() => { loadNearby(); }, [loadNearby]);

  const pickCity = (name) => {
    const p = PLACES.find((x) => x.name === name);
    if (!p) return;
    setCity(p);
    setSpot({ lat: p.lat, lng: p.lon });
    setFocus({ center: [p.lat, p.lon], zoom: 12 });
  };

  const report = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await api("/hazards", "POST", { kind, note, lat: spot.lat, lon: spot.lng });
      setNote("");
      setMsg({ type: "ok", text: "Thanks! Healthier routes will now avoid this spot until the report expires." });
      loadNearby();
      loadMine();
    } catch (x) {
      setMsg({ type: "error", text: x.message });
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id) => {
    try {
      await api(`/hazards/${id}`, "DELETE");
      loadNearby();
      loadMine();
    } catch (x) {
      setMsg({ type: "error", text: x.message });
    }
  };

  const showOnMap = (h) => {
    setSpot({ lat: h.lat, lng: h.lon });
    setFocus({ center: [h.lat, h.lon], zoom: 16 });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const mineIds = new Set(mine.map((h) => h.id));
  const selectedType = types.find((t) => t.kind === kind);

  return (
    <div className="page page-full">
      <PageHeader title="Hazard reports" subtitle="Smoke, dust, floods or accidents reported by people on the road. Reports expire by themselves." />

      <div className="planner">
        <HazardMap
          initialCenter={[city.lat, city.lon]}
          focus={focus}
          spot={spot}
          radiusKm={radius}
          hazards={nearby}
          onPick={(p) => setSpot({ lat: p.lat, lng: p.lng })}
        />

        <div className="planner-side">
          <section className="card panel">
            <div className="panel-head">
              <h2>Report a hazard</h2>
              <select className="input input-sm" aria-label="City" value={city.name} onChange={(e) => pickCity(e.target.value)}>
                {PLACES.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
              </select>
            </div>
            <p className="muted small">
              At the pin on the map ({spot.lat.toFixed(4)}, {spot.lng.toFixed(4)}). Click the map to move it.
            </p>
            <Alert type={msg?.type}>{msg?.text}</Alert>
            <form className="stack" onSubmit={report}>
              <div className="kind-grid" role="radiogroup" aria-label="Hazard type">
                {types.map((t) => (
                  <button
                    key={t.kind}
                    type="button"
                    role="radio"
                    aria-checked={kind === t.kind}
                    className={`kind ${kind === t.kind ? "kind-on" : ""}`}
                    onClick={() => setKind(t.kind)}
                  >
                    <span aria-hidden="true">{HAZARD_ICONS[t.kind] || "❗"}</span>
                    {t.label}
                  </button>
                ))}
              </div>
              {selectedType && <p className="muted small">This report will expire after {selectedType.hours} h.</p>}
              <input
                className="input"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Note (optional), e.g. thick smoke near the bridge"
                aria-label="Note"
                maxLength={200}
              />
              <button className="btn btn-primary btn-block" disabled={busy || !types.length}>
                {busy ? "Reporting..." : "Report at the pin"}
              </button>
            </form>
          </section>

          <section className="card panel">
            <div className="panel-head">
              <h2>Nearby ({nearby.length})</h2>
              <select className="input input-sm" aria-label="Search radius" value={radius} onChange={(e) => setRadius(Number(e.target.value))}>
                {RADII.map((r) => <option key={r} value={r}>Within {r} km</option>)}
              </select>
            </div>
            {nearby.length === 0 ? (
              <p className="muted small">No active reports around the pin. 🎉</p>
            ) : (
              <ul className="list">
                {nearby.map((h) => (
                  <li className="list-item" key={h.id}>
                    <span className="list-icon" aria-hidden="true">{HAZARD_ICONS[h.kind] || "❗"}</span>
                    <button type="button" className="list-text link-like" onClick={() => showOnMap(h)}>
                      <strong>{h.label}</strong>
                      <span className="muted small">
                        {fmtMeters(h.distance_m)} away · {fmtTimeLeft(h.expires_at)}{h.note ? ` · ${h.note}` : ""}
                      </span>
                    </button>
                    {mineIds.has(h.id) && (
                      <button type="button" className="btn btn-ghost btn-sm" aria-label="Delete my report" onClick={() => remove(h.id)}>✕</button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card panel">
            <h2>My active reports ({mine.length})</h2>
            {mine.length === 0 ? (
              <p className="muted small">You have no active reports.</p>
            ) : (
              <ul className="list">
                {mine.map((h) => (
                  <li className="list-item" key={h.id}>
                    <span className="list-icon" aria-hidden="true">{HAZARD_ICONS[h.kind] || "❗"}</span>
                    <button type="button" className="list-text link-like" onClick={() => showOnMap(h)}>
                      <strong>{h.label}</strong>
                      <span className="muted small">{fmtTimeLeft(h.expires_at)}{h.note ? ` · ${h.note}` : ""}</span>
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" aria-label="Delete my report" onClick={() => remove(h.id)}>✕</button>
                  </li>
                ))}
              </ul>
            )}
            <p className="source">
              Map © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
