// Shared constants for the trip planner.
export const LAHORE_CENTER = { lat: 31.5204, lon: 74.3487 };
// Same box as the backend's LAHORE_BBOX / prepare_graphs.py: (west, south, east, north)
export const LAHORE_BBOX = [74.2, 31.38, 74.48, 31.64];

export const inLahore = (lat, lon) => lon >= LAHORE_BBOX[0] && lon <= LAHORE_BBOX[2] && lat >= LAHORE_BBOX[1] && lat <= LAHORE_BBOX[3];

export const ROUTE_KINDS = {
  shortest: { label: "Shortest", color: "#e4e4e7", text: "Fewest kilometres to your destination." },
  safest: { label: "Shortest + safest", color: "#34d399", text: "Avoids reported hazards, smog, bad weather and risky roads." },
  recommended: { label: "Recommended", color: "#a497ff", text: "Passes places you like, with only a small detour." },
};

export const HAZARD_COLOR = "#f59e0b";

// Quick picks. Coordinates are approximate; the backend snaps them to the nearest road.
export const LANDMARKS = [
  { name: "Badshahi Mosque", lat: 31.588, lon: 74.31 },
  { name: "Lahore Fort", lat: 31.5884, lon: 74.3153 },
  { name: "Minar-e-Pakistan", lat: 31.5926, lon: 74.3095 },
  { name: "Liberty Market", lat: 31.5105, lon: 74.3437 },
  { name: "Gaddafi Stadium", lat: 31.5133, lon: 74.3334 },
  { name: "Emporium Mall", lat: 31.4672, lon: 74.266 },
  { name: "Packages Mall", lat: 31.4713, lon: 74.3561 },
  { name: "Jilani Park", lat: 31.5393, lon: 74.333 },
];

export const FALLBACK_CATEGORIES = [
  { key: "food", label: "Food" },
  { key: "cafe", label: "Cafes & desserts" },
  { key: "park", label: "Parks" },
  { key: "mosque", label: "Mosques" },
  { key: "shopping", label: "Shopping" },
  { key: "sights", label: "History & sights" },
  { key: "museum", label: "Museums" },
  { key: "cinema", label: "Cinemas" },
];

export const km = (m) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`);
export const mins = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${Math.round(m % 60)} min` : `${Math.max(1, Math.round(m))} min`);

export function aqiTone(cat) {
  if (!cat) return "text-zinc-300";
  if (cat === "Good") return "text-emerald-300";
  if (cat === "Moderate") return "text-yellow-300";
  if (cat.includes("sensitive")) return "text-orange-300";
  return "text-red-300";
}
