import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { PLACES, aqiInfo, fmt } from "../lib/format";
import { Alert, Attribution } from "./ui";

export default function ConditionsCard({ place, onCityChange }) {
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
    <section className="card panel">
      <div className="panel-head">
        <h2>Conditions now</h2>
        <select
          className="input input-sm"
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

      <Alert>{err}</Alert>
      {loading && !data && <div className="skeleton" style={{ height: 76 }} />}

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
      <Attribution />
    </section>
  );
}
