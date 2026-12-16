"""Turn a Natural Earth land GeoJSON into evenly spaced dot positions for the 3D globe.

Run once (any Python 3, no extra packages):
    python3 -I scripts/make_land_dots.py <path/to/ne_110m_land.geojson> src/data/landDots.json

Source data: Natural Earth (public domain), https://www.naturalearthdata.com/
Output: a flat JSON list [lat0, lon0, lat1, lon1, ...] rounded to 0.1 degree.

How: walk latitude rows STEP degrees apart. In each row, space longitudes by
STEP / cos(lat) so dots stay about equally far apart on the sphere (no crowding
near the poles). Keep a point if it lies inside any land polygon
(ray casting, O(vertices) per polygon; a bounding-box check skips most polygons).
"""

import json
import math
import sys

STEP = 1.1  # degrees between dots (smaller = more dots)


def point_in_ring(lon, lat, ring):
    """Ray casting: count how many ring edges a ray going east crosses."""
    inside = False
    n = len(ring)
    j = n - 1
    for i in range(n):
        xi, yi = ring[i][0], ring[i][1]
        xj, yj = ring[j][0], ring[j][1]
        if (yi > lat) != (yj > lat):
            x_cross = (xj - xi) * (lat - yi) / (yj - yi) + xi
            if lon < x_cross:
                inside = not inside
        j = i
    return inside


def load_polygons(path):
    with open(path, encoding="utf-8") as f:
        data = json.load(f)
    polys = []
    for feat in data["features"]:
        geom = feat["geometry"]
        parts = geom["coordinates"] if geom["type"] == "MultiPolygon" else [geom["coordinates"]]
        for rings in parts:
            outer = rings[0]
            xs = [p[0] for p in outer]
            ys = [p[1] for p in outer]
            polys.append(((min(xs), min(ys), max(xs), max(ys)), rings))
    return polys


def on_land(lon, lat, polys):
    for (x0, y0, x1, y1), rings in polys:
        if x0 <= lon <= x1 and y0 <= lat <= y1 and point_in_ring(lon, lat, rings[0]):
            # inside the outer ring; holes (lakes) cancel it out
            if not any(point_in_ring(lon, lat, hole) for hole in rings[1:]):
                return True
    return False


def main():
    src, out = sys.argv[1], sys.argv[2]
    polys = load_polygons(src)
    flat = []
    lat = -56.0  # skip Antarctica: it only adds a white band at the bottom
    while lat <= 84.0:
        step_lon = STEP / max(math.cos(math.radians(lat)), 0.15)
        lon = -180.0
        while lon < 180.0:
            if on_land(lon, lat, polys):
                flat += [round(lat, 1), round(lon, 1)]
            lon += step_lon
        lat += STEP
    with open(out, "w", encoding="utf-8") as f:
        json.dump(flat, f, separators=(",", ":"))
    print(f"{len(flat) // 2} dots -> {out}")


if __name__ == "__main__":
    main()
