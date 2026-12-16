// Shared constants and small formatting helpers.

export const PLACES = [
  { name: "Lahore", lat: 31.5204, lon: 74.3587 },
  { name: "Islamabad", lat: 33.6844, lon: 73.0479 },
  { name: "Karachi", lat: 24.8607, lon: 67.0011 },
  { name: "Peshawar", lat: 34.0151, lon: 71.5249 },
  { name: "Multan", lat: 30.1575, lon: 71.5249 },
];

// Must match MAX_SPAN_M in backend/main.py
export const MAX_KM = 12;
// Rough average speeds, only used for the "about X min" estimate
export const SPEED_KMH = { drive: 25, walk: 4.8 };
export const ROUTE_COLORS = { healthiest: "#10b981", shortest: "#6366f1" };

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
export const aqiInfo = (category) => AQI_INFO[category] || { cls: "aqi-unknown", advice: "" };

export const GEO_ERRORS = {
  1: "Location permission is blocked. Click the icon at the left of the address bar, allow location, then try again.",
  2: "Your device could not work out where you are. Click the map to set your start instead.",
  3: "Finding your location took too long. Try again, or click the map to set your start.",
};

export const HAZARD_ICONS = {
  smoke: "🔥", dust: "🌫️", flooding: "🌊", construction: "🚧",
  traffic_jam: "🚗", accident: "⚠️", other: "❗",
};

export const fmt = (v, unit = "") => (v === null || v === undefined ? "n/a" : `${v}${unit}`);
export const fmtKm = (m) => `${(m / 1000).toFixed(1)} km`;
export const fmtMeters = (m) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`);

export function fmtDuration(distM, mode) {
  const min = Math.max(1, Math.round((distM / 1000 / SPEED_KMH[mode]) * 60));
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`;
}

// Backend timestamps are Unix seconds (Python time.time()).
export const fmtDate = (sec) =>
  new Date(sec * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

export function fmtTimeLeft(expiresSec) {
  const min = Math.round((expiresSec * 1000 - Date.now()) / 60000);
  if (min <= 0) return "expiring";
  return min < 60 ? `${min} min left` : `${Math.round(min / 60)} h left`;
}

// Great-circle distance between {lat, lng} points, O(1).
export function haversineKm(a, b) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
}
