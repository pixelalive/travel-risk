// Shared constants for the trip planner.
import {
  BookOpen, CarFront, Castle, Clapperboard, Coffee, Construction, Dumbbell, FerrisWheel, Flame, Fuel, Hospital,
  Landmark, MapPin, MoonStar, Pill, Sandwich, ShoppingBag, Siren, TreePine, TriangleAlert, Trophy, Utensils, Waves, Wind,
} from "lucide-react";
export const LAHORE_CENTER = { lat: 31.5204, lon: 74.3487 };
// Same box as the backend's LAHORE_BBOX / prepare_graphs.py: (west, south, east, north)
export const LAHORE_BBOX = [74.2, 31.38, 74.48, 31.64];

export const inLahore = (lat, lon) => lon >= LAHORE_BBOX[0] && lon <= LAHORE_BBOX[2] && lat >= LAHORE_BBOX[1] && lat <= LAHORE_BBOX[3];

export const ROUTE_KINDS = {
  // color = CSS variable (changes with light/dark); maps use MAP_COLORS in lib/theme.js
  shortest: { label: "Shortest", color: "var(--route-shortest)", text: "Fewest kilometres to your destination." },
  safest: { label: "Shortest + safest", color: "var(--route-safest)", text: "Avoids reported hazards, smog, bad weather and risky roads." },
  recommended: { label: "Recommended", color: "var(--route-recommended)", text: "Passes places you like, with only a small detour." },
};

export const HAZARD_COLOR = "#ef4444";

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

// Same keys as PLACE_CATEGORIES in backend/places.py (used until /api/place-categories answers).
export const FALLBACK_CATEGORIES = [
  { key: "restaurant", label: "Restaurants", group: "Food & drink" },
  { key: "food", label: "Fast food", group: "Food & drink" },
  { key: "cafe", label: "Cafes & desserts", group: "Food & drink" },
  { key: "shopping", label: "Shopping", group: "Food & drink" },
  { key: "park", label: "Parks & gardens", group: "Outdoors & sport" },
  { key: "sports", label: "Sports & stadiums", group: "Outdoors & sport" },
  { key: "gym", label: "Gyms", group: "Outdoors & sport" },
  { key: "family", label: "Family fun", group: "Outdoors & sport" },
  { key: "mosque", label: "Mosques", group: "Culture" },
  { key: "sights", label: "History & sights", group: "Culture" },
  { key: "museum", label: "Museums", group: "Culture" },
  { key: "cinema", label: "Cinemas", group: "Culture" },
  { key: "library", label: "Libraries", group: "Culture" },
  { key: "fuel", label: "Petrol stations", group: "Practical" },
  { key: "pharmacy", label: "Pharmacies", group: "Practical" },
  { key: "hospital", label: "Hospitals", group: "Practical" },
];

// Lucide icon components (use as <Icon className="size-4" />).
export const CATEGORY_ICONS = {
  restaurant: Utensils,
  food: Sandwich,
  cafe: Coffee,
  shopping: ShoppingBag,
  park: TreePine,
  sports: Trophy,
  gym: Dumbbell,
  family: FerrisWheel,
  mosque: MoonStar,
  sights: Castle,
  museum: Landmark,
  cinema: Clapperboard,
  library: BookOpen,
  fuel: Fuel,
  pharmacy: Pill,
  hospital: Hospital,
};
export const categoryIcon = (key) => CATEGORY_ICONS[key] ?? MapPin;

// Hazard kinds from the backend's HAZARD_TYPES, with a colour and icon for the map.
export const HAZARD_STYLE = {
  accident: { icon: Siren, color: "#ef4444" },
  flooding: { icon: Waves, color: "#14b8a6" },
  smoke: { icon: Flame, color: "#f97316" },
  dust: { icon: Wind, color: "#c8a96a" },
  construction: { icon: Construction, color: "#eab308" },
  traffic_jam: { icon: CarFront, color: "#fb7185" },
  other: { icon: TriangleAlert, color: "#a8a29e" },
};
export const hazardStyle = (kind) => HAZARD_STYLE[kind] ?? HAZARD_STYLE.other;

export function timeAgo(unixSeconds) {
  const s = Math.max(0, Date.now() / 1000 - unixSeconds);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} d ago`;
  return new Date(unixSeconds * 1000).toLocaleDateString();
}

export function timeLeft(unixSeconds) {
  const s = unixSeconds - Date.now() / 1000;
  if (s <= 0) return "expired";
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min left`;
  return `${Math.round(s / 3600)} h left`;
}

export const km = (m) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`);
export const mins = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${Math.round(m % 60)} min` : `${Math.max(1, Math.round(m))} min`);

export function aqiTone(cat) {
  if (!cat) return "text-zinc-300";
  if (cat === "Good") return "text-emerald-300";
  if (cat === "Moderate") return "text-yellow-300";
  if (cat.includes("sensitive")) return "text-orange-300";
  return "text-red-300";
}
