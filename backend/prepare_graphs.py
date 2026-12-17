"""One-time download of a city's road network, saved to backend/graphs/.

Run it from the backend folder with the venv active:
    python prepare_graphs.py              # Lahore, drive + walk
    python prepare_graphs.py --modes drive

The server (main.py) loads every file in backend/graphs/ at startup, so routes
inside the city never wait for the public Overpass server.

Safe to re-run: the area is split into small pieces and osmnx caches every
finished piece in backend/cache/. If Overpass fails halfway, run the script
again and it continues with the pieces that are still missing.
"""

import argparse
import pickle
import time
from pathlib import Path

import osmnx as ox

BASE_DIR = Path(__file__).resolve().parent
GRAPH_DIR = BASE_DIR / "graphs"

# (west, south, east, north): covers central Lahore, Shahdara to DHA/Bahria Town,
# about 26 km x 29 km.
CITY_AREAS = {
    "lahore": (74.20, 31.38, 74.48, 31.64),
}


def build(city: str, mode: str) -> None:
    bbox = CITY_AREAS[city]
    out = GRAPH_DIR / f"{city}_{mode}.pkl"
    print(f"[{city}/{mode}] downloading roads for box {bbox} ...", flush=True)
    t0 = time.perf_counter()
    graph = ox.graph_from_bbox(bbox, network_type=mode, simplify=True)
    print(
        f"[{city}/{mode}] {graph.number_of_nodes():,} nodes, {graph.number_of_edges():,} edges "
        f"in {time.perf_counter() - t0:.0f} s",
        flush=True,
    )
    GRAPH_DIR.mkdir(exist_ok=True)
    tmp = out.with_suffix(".tmp")
    with open(tmp, "wb") as f:
        pickle.dump({"city": city, "mode": mode, "bbox": bbox, "graph": graph}, f, protocol=pickle.HIGHEST_PROTOCOL)
    tmp.replace(out)  # only replace the old file once the new one is fully written
    print(f"[{city}/{mode}] saved {out.name} ({out.stat().st_size / 1e6:.0f} MB)", flush=True)


def main() -> None:
    p = argparse.ArgumentParser(description="Pre-download city road graphs for TripPlanner.")
    p.add_argument("--city", default="lahore", choices=sorted(CITY_AREAS))
    p.add_argument("--modes", nargs="+", default=["drive", "walk"], choices=["drive", "walk"])
    p.add_argument("--overpass-url", help="Other Overpass server, e.g. https://overpass-api.de/api (the default)")
    args = p.parse_args()

    ox.settings.cache_folder = str(BASE_DIR / "cache")
    ox.settings.use_cache = True
    ox.settings.log_console = True          # show progress and retries in the terminal
    ox.settings.requests_timeout = 300
    ox.settings.max_query_area_size = 25_000_000  # split into ~25 km² pieces (small, cacheable requests)
    if args.overpass_url:
        ox.settings.overpass_url = args.overpass_url.rstrip("/")

    for mode in args.modes:
        build(args.city, mode)
    print("Done. Restart uvicorn so the server loads the new map.")


if __name__ == "__main__":
    main()
