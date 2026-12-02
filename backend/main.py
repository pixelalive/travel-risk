import asyncio
import hashlib
import os
import secrets
import smtplib
import sqlite3
import time
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from pathlib import Path

import bcrypt
import httpx
import jwt
import networkx as nx
import osmnx as ox
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, EmailStr

try:
    from backend.dsa import LRUCache, astar_route, haversine_m, nearest_node
except ImportError:
    from dsa import LRUCache, astar_route, haversine_m, nearest_node

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")
SECRET = os.getenv("JWT_SECRET", "dev-secret-change-me")
SMTP_USER = os.getenv("SMTP_USER")
SMTP_PASS = os.getenv("SMTP_PASS")

app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)


def db():
    conn = sqlite3.connect(BASE_DIR / "app.db")
    conn.row_factory = sqlite3.Row
    conn.execute(
        """CREATE TABLE IF NOT EXISTS users(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            verified INTEGER DEFAULT 0,
            otp_hash TEXT,
            otp_expires REAL
        )"""
    )
    conn.execute(
        """CREATE TABLE IF NOT EXISTS saved_routes(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            name TEXT NOT NULL,
            mode TEXT NOT NULL,
            strategy TEXT NOT NULL,
            start_lat REAL NOT NULL,
            start_lon REAL NOT NULL,
            dest_lat REAL NOT NULL,
            dest_lon REAL NOT NULL,
            distance_m REAL NOT NULL,
            exposure_score REAL NOT NULL,
            created_at REAL NOT NULL
        )"""
    )
    conn.execute(
        "CREATE INDEX IF NOT EXISTS idx_saved_routes_user ON saved_routes(user_id, created_at DESC)"
    )
    return conn


class RegisterIn(BaseModel):
    name: str
    email: EmailStr
    password: str


class VerifyIn(BaseModel):
    email: EmailStr
    otp: str


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class EmailIn(BaseModel):
    email: EmailStr


class SavedRouteIn(BaseModel):
    name: str
    mode: str
    strategy: str
    start_lat: float
    start_lon: float
    dest_lat: float
    dest_lon: float
    distance_m: float
    exposure_score: float


def send_otp_email(to, code):
    if not (SMTP_USER and SMTP_PASS):
        print(f"[DEV] OTP for {to}: {code}")
        return
    try:
        msg = EmailMessage()
        msg["Subject"] = "Your verification code"
        msg["From"] = SMTP_USER
        msg["To"] = to
        msg.set_content(f"Your verification code is {code}. It expires in 10 minutes.")
        with smtplib.SMTP_SSL("smtp.gmail.com", 465) as s:
            s.login(SMTP_USER, SMTP_PASS)
            s.send_message(msg)
    except Exception as e:
        print(f"[EMAIL FAILED] {e}")
        print(f"[DEV] OTP for {to}: {code}")


def issue_otp(conn, email):
    code = f"{secrets.randbelow(1_000_000):06d}"
    conn.execute(
        "UPDATE users SET otp_hash=?, otp_expires=? WHERE email=?",
        (hashlib.sha256(code.encode()).hexdigest(), time.time() + 600, email),
    )
    conn.commit()
    send_otp_email(email, code)


def make_token(uid):
    payload = {"sub": str(uid), "exp": datetime.now(timezone.utc) + timedelta(hours=12)}
    return jwt.encode(payload, SECRET, algorithm="HS256")


bearer = HTTPBearer()


def current_user(cred: HTTPAuthorizationCredentials = Depends(bearer)):
    try:
        uid = int(jwt.decode(cred.credentials, SECRET, algorithms=["HS256"])["sub"])
    except Exception:
        raise HTTPException(401, "Invalid or expired token")
    conn = db()
    u = conn.execute("SELECT id, name, email FROM users WHERE id=?", (uid,)).fetchone()
    conn.close()
    if not u:
        raise HTTPException(401, "User not found")
    return dict(u)


@app.get("/api/hello")
def hello():
    return {"message": "Backend is alive"}


@app.post("/api/register")
def register(d: RegisterIn):
    if not 8 <= len(d.password) <= 72:
        raise HTTPException(400, "Password must be 8 to 72 characters")
    email = d.email.lower()
    pw = bcrypt.hashpw(d.password.encode(), bcrypt.gensalt()).decode()
    conn = db()
    try:
        conn.execute(
            "INSERT INTO users(name, email, password_hash) VALUES (?,?,?)",
            (d.name.strip(), email, pw),
        )
        conn.commit()
    except sqlite3.IntegrityError:
        conn.close()
        raise HTTPException(409, "Email already registered")
    issue_otp(conn, email)
    conn.close()
    return {"message": "Verification code sent"}


@app.post("/api/verify-otp")
def verify_otp(d: VerifyIn):
    conn = db()
    u = conn.execute("SELECT * FROM users WHERE email=?", (d.email.lower(),)).fetchone()
    if not u or not u["otp_hash"] or time.time() > u["otp_expires"]:
        conn.close()
        raise HTTPException(400, "Code expired or invalid. Request a new one.")
    if hashlib.sha256(d.otp.strip().encode()).hexdigest() != u["otp_hash"]:
        conn.close()
        raise HTTPException(400, "Wrong code")
    conn.execute("UPDATE users SET verified=1, otp_hash=NULL WHERE id=?", (u["id"],))
    conn.commit()
    conn.close()
    return {"token": make_token(u["id"])}


@app.post("/api/resend-otp")
def resend_otp(d: EmailIn):
    email = d.email.lower()
    conn = db()
    u = conn.execute("SELECT verified FROM users WHERE email=?", (email,)).fetchone()
    if u and not u["verified"]:
        issue_otp(conn, email)
    conn.close()
    return {"message": "If the account exists, a new code was sent"}


@app.post("/api/login")
def login(d: LoginIn):
    email = d.email.lower()
    conn = db()
    u = conn.execute("SELECT * FROM users WHERE email=?", (email,)).fetchone()
    ok = (
        u is not None
        and len(d.password) <= 72
        and bcrypt.checkpw(d.password.encode(), u["password_hash"].encode())
    )
    if not ok:
        conn.close()
        raise HTTPException(401, "Wrong email or password")
    if not u["verified"]:
        issue_otp(conn, email)
        conn.close()
        raise HTTPException(403, "Email not verified. We sent a new code.")
    conn.close()
    return {"token": make_token(u["id"])}


@app.get("/api/me")
def me(user=Depends(current_user)):
    return user

    # ---------- Weather and air quality ----------
WMO = {
    0: "Clear sky", 1: "Mainly clear", 2: "Partly cloudy", 3: "Overcast",
    45: "Fog", 48: "Freezing fog",
    51: "Light drizzle", 53: "Drizzle", 55: "Heavy drizzle",
    61: "Light rain", 63: "Rain", 65: "Heavy rain",
    71: "Light snow", 73: "Snow", 75: "Heavy snow",
    80: "Rain showers", 81: "Rain showers", 82: "Violent rain showers",
    95: "Thunderstorm", 96: "Thunderstorm with hail", 99: "Thunderstorm with hail",
}

WEATHER_URL = "https://api.open-meteo.com/v1/forecast"
AIR_URL = "https://air-quality-api.open-meteo.com/v1/air-quality"
CACHE_SECONDS = 600
# Custom O(1) LRU caches (defined in dsa.py)
_conditions_cache = LRUCache(capacity=128)
_graph_cache = LRUCache(capacity=12)

MAX_SPAN_M = 12_000.0
ROAD_EXPOSURE = {
    "motorway": 1.6,
    "motorway_link": 1.5,
    "trunk": 1.5,
    "trunk_link": 1.4,
    "primary": 1.35,
    "primary_link": 1.3,
    "secondary": 1.2,
    "secondary_link": 1.15,
    "tertiary": 1.05,
    "unclassified": 0.95,
    "residential": 0.85,
    "living_street": 0.75,
    "pedestrian": 0.7,
    "footway": 0.7,
    "path": 0.7,
    "cycleway": 0.75,
}


def aqi_category(aqi):
    if aqi is None:
        return "Unknown"
    if aqi <= 50:
        return "Good"
    if aqi <= 100:
        return "Moderate"
    if aqi <= 150:
        return "Unhealthy for sensitive groups"
    if aqi <= 200:
        return "Unhealthy"
    if aqi <= 300:
        return "Very unhealthy"
    return "Hazardous"


async def fetch_conditions(lat: float, lon: float) -> dict:
    key = (round(lat, 2), round(lon, 2))
    hit = _conditions_cache.get(key)
    if hit is not None:
        return hit

    weather_params = {
        "latitude": lat,
        "longitude": lon,
        "current": "temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,wind_speed_10m,weather_code",
        "timezone": "auto",
    }
    air_params = {
        "latitude": lat,
        "longitude": lon,
        "current": "us_aqi,pm2_5,pm10,ozone,nitrogen_dioxide",
        "timezone": "auto",
    }
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            w_res, a_res = await asyncio.gather(
                client.get(WEATHER_URL, params=weather_params),
                client.get(AIR_URL, params=air_params),
            )
        w_res.raise_for_status()
        a_res.raise_for_status()
    except httpx.HTTPError:
        raise HTTPException(502, "Weather service is unavailable right now")

    w = w_res.json().get("current", {})
    a = a_res.json().get("current", {})
    result = {
        "lat": lat,
        "lon": lon,
        "time": w.get("time"),
        "weather": {
            "temperature_c": w.get("temperature_2m"),
            "feels_like_c": w.get("apparent_temperature"),
            "humidity_pct": w.get("relative_humidity_2m"),
            "precipitation_mm": w.get("precipitation"),
            "wind_kmh": w.get("wind_speed_10m"),
            "description": WMO.get(w.get("weather_code"), "Unknown conditions"),
        },
        "air": {
            "us_aqi": a.get("us_aqi"),
            "category": aqi_category(a.get("us_aqi")),
            "pm2_5": a.get("pm2_5"),
            "pm10": a.get("pm10"),
            "ozone": a.get("ozone"),
            "no2": a.get("nitrogen_dioxide"),
        },
        "source": "Open-Meteo, CAMS",
    }
    _conditions_cache.put(key, result, ttl_seconds=CACHE_SECONDS)
    return result


@app.get("/api/conditions")
async def conditions(
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
):
    return await fetch_conditions(lat, lon)


# ---------- Road routing, A*, and exposure weighting ----------
def compute_env_risk(cond: dict) -> float:
    """Convert live AQI and weather into a non-negative exposure penalty factor."""
    aqi = cond["air"].get("us_aqi")
    temp = cond["weather"].get("temperature_c")
    rain = cond["weather"].get("precipitation_mm") or 0.0
    wind = cond["weather"].get("wind_kmh") or 0.0

    aqi_risk = max(0.0, (aqi if aqi is not None else 50) / 100.0)
    rain_risk = min(0.5, float(rain) * 0.1)
    wind_risk = 0.15 if wind >= 35 else 0.0
    temp_risk = 0.2 if (temp is not None and (temp >= 38 or temp <= 4)) else 0.0
    return round(aqi_risk + rain_risk + wind_risk + temp_risk, 3)


def edge_road_factor(attrs: dict) -> float:
    hw = attrs.get("highway", "unclassified")
    if isinstance(hw, list):
        hw = hw[0] if hw else "unclassified"
    return ROAD_EXPOSURE.get(str(hw), 1.0)


def path_geometry_and_totals(graph, path: list, env_risk: float) -> tuple[list[list[float]], float, float]:
    """Extract polyline coordinates, total meters, and exposure score along a path."""
    if not path:
        return [], 0.0, 0.0
    coords: list[list[float]] = []
    total_m = 0.0
    total_exposure = 0.0
    for i in range(len(path) - 1):
        u, v = path[i], path[i + 1]
        best_attrs = min(graph[u][v].values(), key=lambda d: float(d.get("length", 1.0)))
        length_m = float(best_attrs.get("length", 1.0))
        total_m += length_m
        total_exposure += length_m * (1.0 + env_risk * edge_road_factor(best_attrs))

        geom = best_attrs.get("geometry")
        if geom is not None:
            pts = [[float(y), float(x)] for x, y in geom.coords]
        else:
            pts = [
                [float(graph.nodes[u]["y"]), float(graph.nodes[u]["x"])],
                [float(graph.nodes[v]["y"]), float(graph.nodes[v]["x"])],
            ]
        if coords and pts:
            coords.extend(pts[1:])
        else:
            coords.extend(pts)

    if not coords and len(path) == 1:
        nd = graph.nodes[path[0]]
        coords = [[float(nd["y"]), float(nd["x"])]]
    return coords, round(total_m, 1), round(total_exposure, 1)


def load_road_graph(mid_lat: float, mid_lon: float, radius_m: int, mode: str):
    key = (round(mid_lat, 2), round(mid_lon, 2), radius_m, mode)
    cached = _graph_cache.get(key)
    if cached is not None:
        return cached, True
    graph = ox.graph_from_point((mid_lat, mid_lon), dist=radius_m, network_type=mode, simplify=True)
    _graph_cache.put(key, graph, ttl_seconds=1800)
    return graph, False


@app.get("/api/route")
async def plan_route(
    start_lat: float = Query(..., ge=-90, le=90),
    start_lon: float = Query(..., ge=-180, le=180),
    dest_lat: float = Query(..., ge=-90, le=90),
    dest_lon: float = Query(..., ge=-180, le=180),
    mode: str = Query("drive"),
):
    if mode not in ("drive", "walk"):
        raise HTTPException(400, "Mode must be 'drive' or 'walk'")

    span_m = haversine_m(start_lat, start_lon, dest_lat, dest_lon)
    if span_m > MAX_SPAN_M:
        raise HTTPException(400, f"Points are {span_m / 1000:.1f} km apart; keep routes under 12 km for fast local routing")

    mid_lat = (start_lat + dest_lat) / 2.0
    mid_lon = (start_lon + dest_lon) / 2.0
    # Bucket radius to 500m steps so nearby clicks reuse the LRU-cached graph
    raw_radius = max(1200, int(span_m * 0.65) + 800)
    radius_m = ((raw_radius + 499) // 500) * 500

    cond_task = fetch_conditions(mid_lat, mid_lon)
    graph_task = asyncio.to_thread(load_road_graph, mid_lat, mid_lon, radius_m, mode)
    try:
        cond, (graph, cache_hit) = await asyncio.gather(cond_task, graph_task)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(502, f"Could not load road network: {e}")

    start_node = nearest_node(graph, start_lat, start_lon)
    dest_node = nearest_node(graph, dest_lat, dest_lon)
    env_risk = compute_env_risk(cond)

    def length_w(_u, _v, attrs):
        return float(attrs.get("length", 1.0))

    def exposure_w(_u, _v, attrs):
        length_m = float(attrs.get("length", 1.0))
        return length_m * (1.0 + env_risk * edge_road_factor(attrs))

    try:
        t0 = time.perf_counter()
        own_path, own_cost, explored = astar_route(graph, start_node, dest_node, length_w)
        own_ms = round((time.perf_counter() - t0) * 1000, 2)

        dest_y, dest_x = graph.nodes[dest_node]["y"], graph.nodes[dest_node]["x"]
        t1 = time.perf_counter()
        nx_path = nx.astar_path(
            graph,
            start_node,
            dest_node,
            heuristic=lambda u, _v: haversine_m(graph.nodes[u]["y"], graph.nodes[u]["x"], dest_y, dest_x),
            weight="length",
        )
        nx_ms = round((time.perf_counter() - t1) * 1000, 2)

        health_path, _, _ = astar_route(graph, start_node, dest_node, exposure_w)
    except (ValueError, nx.NetworkXNoPath):
        raise HTTPException(404, "No road path found between these points; try picking closer to roads")

    shortest_coords, shortest_m, shortest_exp = path_geometry_and_totals(graph, own_path, env_risk)
    health_coords, health_m, health_exp = path_geometry_and_totals(graph, health_path, env_risk)
    _, nx_m, _ = path_geometry_and_totals(graph, nx_path, env_risk)

    return {
        "mode": mode,
        "conditions": {
            "us_aqi": cond["air"].get("us_aqi"),
            "category": cond["air"].get("category"),
            "temperature_c": cond["weather"].get("temperature_c"),
            "precipitation_mm": cond["weather"].get("precipitation_mm"),
            "wind_kmh": cond["weather"].get("wind_kmh"),
            "env_risk": env_risk,
            "source": cond["source"],
        },
        "shortest": {
            "coords": shortest_coords,
            "distance_m": shortest_m,
            "exposure_score": shortest_exp,
        },
        "healthiest": {
            "coords": health_coords,
            "distance_m": health_m,
            "exposure_score": health_exp,
        },
        "dsa": {
            "own_astar_ms": own_ms,
            "nx_astar_ms": nx_ms,
            "nodes_explored": explored,
            "distances_match": abs(shortest_m - nx_m) < 1.0,
            "graph_nodes": graph.number_of_nodes(),
            "graph_edges": graph.number_of_edges(),
            "graph_cache_hit": cache_hit,
        },
    }


@app.get("/api/routes")
def list_saved_routes(user=Depends(current_user)):
    conn = db()
    rows = conn.execute(
        """SELECT id, name, mode, strategy, start_lat, start_lon, dest_lat, dest_lon,
                  distance_m, exposure_score, created_at
           FROM saved_routes WHERE user_id=? ORDER BY created_at DESC LIMIT 20""",
        (user["id"],),
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows]


@app.post("/api/routes")
def save_route(d: SavedRouteIn, user=Depends(current_user)):
    if d.mode not in ("drive", "walk"):
        raise HTTPException(400, "Invalid mode")
    if d.strategy not in ("shortest", "healthiest"):
        raise HTTPException(400, "Invalid strategy")
    name = d.name.strip()[:80] or f"Saved {d.strategy} route"
    now = time.time()
    conn = db()
    cur = conn.execute(
        """INSERT INTO saved_routes(
               user_id, name, mode, strategy, start_lat, start_lon,
               dest_lat, dest_lon, distance_m, exposure_score, created_at
           ) VALUES (?,?,?,?,?,?,?,?,?,?,?)""",
        (
            user["id"], name, d.mode, d.strategy, d.start_lat, d.start_lon,
            d.dest_lat, d.dest_lon, d.distance_m, d.exposure_score, now,
        ),
    )
    conn.commit()
    route_id = cur.lastrowid
    conn.close()
    return {
        "id": route_id,
        "name": name,
        "mode": d.mode,
        "strategy": d.strategy,
        "start_lat": d.start_lat,
        "start_lon": d.start_lon,
        "dest_lat": d.dest_lat,
        "dest_lon": d.dest_lon,
        "distance_m": d.distance_m,
        "exposure_score": d.exposure_score,
        "created_at": now,
    }


@app.delete("/api/routes/{route_id}")
def delete_saved_route(route_id: int, user=Depends(current_user)):
    conn = db()
    cur = conn.execute(
        "DELETE FROM saved_routes WHERE id=? AND user_id=?",
        (route_id, user["id"]),
    )
    conn.commit()
    deleted = cur.rowcount
    conn.close()
    if not deleted:
        raise HTTPException(404, "Saved route not found")
    return {"ok": True}