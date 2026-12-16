"""Nearby places for the recommended route, and place search (Geoapify, OpenStreetMap data).

The API key is read from GEOAPIFY_API_KEY (backend/.env) and only ever sent to Geoapify.
Never print request URLs or exception text from httpx here: they contain the key.
Free plan: 3,000 credits/day, 20 places = 1 credit, so results are cached in our LRUCache.
"""

import os

import httpx

try:
    from backend.dsa import LRUCache, SpatialGrid, node_grid
except ImportError:
    from dsa import LRUCache, SpatialGrid, node_grid

PLACES_URL = "https://api.geoapify.com/v2/places"
AUTOCOMPLETE_URL = "https://api.geoapify.com/v1/geocode/autocomplete"

# Our preference key -> (label shown to users, Geoapify category keys, group in the UI).
# Keys are stored in user_preferences, so never rename one ("food" is kept for old rows).
PLACE_CATEGORIES = {
    "restaurant": ("Restaurants", ["catering.restaurant", "catering.food_court"], "Food & drink"),
    "food": ("Fast food", ["catering.fast_food"], "Food & drink"),
    "cafe": ("Cafes & desserts", ["catering.cafe", "catering.ice_cream", "commercial.food_and_drink.bakery"], "Food & drink"),
    "shopping": ("Shopping", ["commercial.shopping_mall", "commercial.marketplace"], "Food & drink"),
    "park": ("Parks & gardens", ["leisure.park"], "Outdoors & sport"),
    "sports": ("Sports & stadiums", ["sport.stadium", "sport.sports_centre", "sport.pitch", "sport.swimming_pool"], "Outdoors & sport"),
    "gym": ("Gyms", ["sport.fitness"], "Outdoors & sport"),
    "family": ("Family fun", ["entertainment.zoo", "entertainment.theme_park", "entertainment.activity_park", "leisure.playground"], "Outdoors & sport"),
    "mosque": ("Mosques", ["religion.place_of_worship.islam"], "Culture"),
    "sights": ("History & sights", ["tourism.sights", "tourism.attraction", "heritage"], "Culture"),
    "museum": ("Museums", ["entertainment.museum"], "Culture"),
    "cinema": ("Cinemas", ["entertainment.cinema"], "Culture"),
    "library": ("Libraries", ["education.library"], "Culture"),
    "fuel": ("Petrol stations", ["service.vehicle.fuel"], "Practical"),
    "pharmacy": ("Pharmacies", ["healthcare.pharmacy"], "Practical"),
    "hospital": ("Hospitals", ["healthcare.hospital"], "Practical"),
}
DEFAULT_PREFERENCES = ["restaurant", "cafe", "park"]

# Box used to keep place search inside Lahore (west, south, east, north); same as prepare_graphs.py
LAHORE_BBOX = (74.20, 31.38, 74.48, 31.64)

PLACES_LIMIT = 300           # 300 places = 15 credits per new area; cached for an hour
PLACES_CACHE_SECONDS = 3600
PLACE_PULL_RADIUS_M = 120    # roads this close to a liked place get cheaper in the recommended route
ALONG_RADIUS_M = 150         # a place this close to a route counts as "passed"

_places_cache = LRUCache(capacity=64)
_geocode_cache = LRUCache(capacity=256)


def api_key() -> str:
    return os.getenv("GEOAPIFY_API_KEY", "").strip()


def clean_categories(keys) -> list[str]:
    """Known keys only, no duplicates, original order kept."""
    out = []
    for k in keys or []:
        k = str(k).strip()
        if k in PLACE_CATEGORIES and k not in out:
            out.append(k)
    return out


def _kind_of(categories: list[str], keys: list[str]) -> str:
    """Map Geoapify's categories (e.g. 'catering.cafe') back to our key (e.g. 'cafe')."""
    for k in keys:
        for prefix in PLACE_CATEGORIES[k][1]:  # (label, categories, group)
            if any(c == prefix or c.startswith(prefix + ".") for c in categories):
                return k
    return keys[0]


async def fetch_places(bbox: tuple, keys: list[str]) -> tuple[list[dict], str | None]:
    """Places of the chosen kinds inside bbox (west, south, east, north).

    Returns (places, note). note explains why the list is empty when something is off.
    Time: one HTTP call per new (box, kinds) pair, then O(1) from the LRU cache.
    """
    keys = sorted(clean_categories(keys))
    if not keys:
        return [], None
    key = api_key()
    if not key:
        return [], "Nearby places are off: GEOAPIFY_API_KEY is not set in backend/.env."

    cache_key = (bbox, tuple(keys))
    hit = _places_cache.get(cache_key)
    if hit is not None:
        return hit, None

    west, south, east, north = bbox
    params = {
        "categories": ",".join(c for k in keys for c in PLACE_CATEGORIES[k][1]),
        "filter": f"rect:{west},{south},{east},{north}",
        "limit": PLACES_LIMIT,
        "apiKey": key,
    }
    try:
        async with httpx.AsyncClient(timeout=12) as client:
            res = await client.get(PLACES_URL, params=params)
        res.raise_for_status()
        features = res.json().get("features", [])
    except httpx.HTTPStatusError as e:
        print(f"[PLACES] Geoapify answered with status {e.response.status_code}")  # no URL: it holds the key
        if e.response.status_code in (401, 403):
            return [], "Nearby places are unavailable: the Geoapify key was rejected. Check GEOAPIFY_API_KEY."
        return [], "Nearby places are unavailable right now."
    except (httpx.HTTPError, ValueError):
        print("[PLACES] Geoapify could not be reached")
        return [], "Nearby places are unavailable right now."

    places = []
    for f in features:
        p = f.get("properties") or {}
        name, lat, lon = p.get("name"), p.get("lat"), p.get("lon")
        if not name or lat is None or lon is None:
            continue  # unnamed places are not useful to show
        places.append({
            "id": str(p.get("place_id", ""))[:200],
            "name": str(name)[:80],
            "kind": _kind_of(p.get("categories") or [], keys),
            "lat": float(lat),
            "lon": float(lon),
            "address": str(p.get("address_line2") or p.get("formatted") or "")[:120],
        })
    _places_cache.put(cache_key, places, ttl_seconds=PLACES_CACHE_SECONDS)
    return places, None


class PlaceLookup:
    """'Is this road segment next to a liked place?' during A*, like HazardLookup.

    Built once per search: for each place, ask the road-node SpatialGrid for nodes
    within PLACE_PULL_RADIUS_M and put them in a set. O(P * (c + k)).
    During A*, an edge counts as 'near' if either end is in that set: O(1).
    """

    def __init__(self, graph, places: list[dict], nodes_grid=None) -> None:
        self.count = len(places)
        self.near_nodes: set = set()
        if places:
            grid = nodes_grid if nodes_grid is not None else node_grid(graph)
            for p in places:
                for _, node_id in grid.query_radius(p["lat"], p["lon"], PLACE_PULL_RADIUS_M):
                    self.near_nodes.add(node_id)

    def __len__(self) -> int:
        return self.count

    def near(self, u, v) -> bool:
        return u in self.near_nodes or v in self.near_nodes


def places_along(coords: list[list[float]], places: list[dict], radius_m: float = ALONG_RADIUS_M,
                 limit: int = 15) -> list[dict]:
    """Places within radius_m of a route polyline ([[lat, lon], ...]), in the order you pass them.

    The route's points go into a SpatialGrid (O(R)); each place asks for route points
    near it (O(c + k)). Total O(R + P * (c + k)) instead of O(R * P).
    """
    if not coords or not places:
        return []
    grid = SpatialGrid()
    for i, (lat, lon) in enumerate(coords):
        grid.insert(lat, lon, i)
    found = []
    for p in places:
        hits = grid.query_radius(p["lat"], p["lon"], radius_m)
        if hits:
            dist, _ = hits[0]  # nearest route point
            order = min(i for _, i in hits)
            found.append((order, round(dist), p))
    found.sort(key=lambda t: t[0])
    return [{**p, "distance_from_route_m": d} for _, d, p in found[:limit]]


async def geocode(text: str) -> list[dict]:
    """Search box suggestions inside Lahore. Raises RuntimeError with a friendly message."""
    key = api_key()
    if not key:
        raise RuntimeError("Place search is off: GEOAPIFY_API_KEY is not set in backend/.env.")
    cache_key = text.strip().lower()
    hit = _geocode_cache.get(cache_key)
    if hit is not None:
        return hit
    west, south, east, north = LAHORE_BBOX
    params = {
        "text": text.strip(),
        "filter": f"rect:{west},{south},{east},{north}",
        "bias": f"proximity:{(west + east) / 2},{(south + north) / 2}",
        "limit": 6,
        "apiKey": key,
    }
    try:
        async with httpx.AsyncClient(timeout=8) as client:
            res = await client.get(AUTOCOMPLETE_URL, params=params)
        res.raise_for_status()
        features = res.json().get("features", [])
    except httpx.HTTPStatusError as e:
        print(f"[GEOCODE] Geoapify answered with status {e.response.status_code}")
        raise RuntimeError("Place search is unavailable right now.")
    except (httpx.HTTPError, ValueError):
        print("[GEOCODE] Geoapify could not be reached")
        raise RuntimeError("Place search is unavailable right now.")

    out = []
    for f in features:
        p = f.get("properties") or {}
        if p.get("lat") is None or p.get("lon") is None:
            continue
        out.append({
            "name": str(p.get("name") or p.get("address_line1") or p.get("formatted") or "Place")[:80],
            "address": str(p.get("address_line2") or p.get("formatted") or "")[:120],
            "lat": float(p["lat"]),
            "lon": float(p["lon"]),
        })
    _geocode_cache.put(cache_key, out, ttl_seconds=PLACES_CACHE_SECONDS)
    return out


__all__ = [
    "ALONG_RADIUS_M", "DEFAULT_PREFERENCES", "LAHORE_BBOX", "PLACE_CATEGORIES", "PlaceLookup",
    "clean_categories", "fetch_places", "geocode", "places_along",
]
