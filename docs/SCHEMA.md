# Schema, Env Vars, API

## Database: SQLite `backend/app.db`
Table `users` (created in `db()` via `CREATE TABLE IF NOT EXISTS`):

| Column | Type | Notes |
|---|---|---|
| id | INTEGER PK AUTOINCREMENT | |
| name | TEXT NOT NULL | |
| email | TEXT UNIQUE NOT NULL | stored lowercase |
| password_hash | TEXT NOT NULL | bcrypt |
| verified | INTEGER DEFAULT 0 | 1 after OTP verified |
| otp_hash | TEXT | sha256 of the 6-digit code; NULL after use |
| otp_expires | REAL | Unix time; code valid 10 minutes |

Table `saved_routes` (created in `db()` via `CREATE TABLE IF NOT EXISTS`, indexed by `idx_saved_routes_user` on `(user_id, created_at DESC)`):

| Column | Type | Notes |
|---|---|---|
| id | INTEGER PK AUTOINCREMENT | |
| user_id | INTEGER NOT NULL | references `users.id` |
| name | TEXT NOT NULL | route display name |
| mode | TEXT NOT NULL | `drive` or `walk` |
| strategy | TEXT NOT NULL | `shortest` or `healthiest` |
| start_lat | REAL NOT NULL | |
| start_lon | REAL NOT NULL | |
| dest_lat | REAL NOT NULL | |
| dest_lon | REAL NOT NULL | |
| distance_m | REAL NOT NULL | |
| exposure_score | REAL NOT NULL | |
| created_at | REAL NOT NULL | Unix timestamp |

Planned later: crowd reports. Add indexes on location/time columns when added.

## Environment variables (`backend/.env`, keys only)
- `JWT_SECRET` (falls back to an insecure dev default if missing)
- `SMTP_USER` (Gmail address)
- `SMTP_PASS` (Gmail 16-character app password)
If `SMTP_USER` or `SMTP_PASS` is empty, or sending fails, the OTP is printed to the uvicorn terminal as `[DEV] OTP for <email>: <code>`.

## Pydantic models (`main.py`)
- `RegisterIn {name: str, email: EmailStr, password: str}` (password 8 to 72 chars)
- `VerifyIn {email: EmailStr, otp: str}`
- `LoginIn {email: EmailStr, password: str}`
- `EmailIn {email: EmailStr}`
- `SavedRouteIn {name: str, mode: str, strategy: str, start_lat: float, start_lon: float, dest_lat: float, dest_lon: float, distance_m: float, exposure_score: float}`

## Auth
JWT (HS256), payload `{sub: "<user id as string>", exp: now + 12h}`. Sent as `Authorization: Bearer <token>`.

## API routes (all under `/api`)

| Method + path | Auth | Request | Success | Errors |
|---|---|---|---|---|
| GET `/hello` | no | none | `{message}` | none |
| POST `/register` | no | RegisterIn | `{message}`, sends OTP | 400 password length, 409 email exists |
| POST `/verify-otp` | no | VerifyIn | `{token}` | 400 wrong/expired code |
| POST `/resend-otp` | no | EmailIn | `{message}` (generic) | none |
| POST `/login` | no | LoginIn | `{token}` | 401 wrong creds, 403 not verified (new OTP issued) |
| GET `/me` | Bearer | none | `{id, name, email}` | 401 |
| GET `/conditions?lat&lon` | no (public for now) | lat -90..90, lon -180..180 | see below | 422 bad coords, 502 upstream down |
| GET `/route?start_lat&start_lon&dest_lat&dest_lon&mode` | no (public for now) | coords + `mode` (`drive`/`walk`), max 12 km span | `{mode, conditions, shortest, healthiest, dsa}` | 400 bad mode/span, 404 no path, 502 upstream down |
| GET `/routes` | Bearer | none | list of saved routes (max 20, newest first) | 401 |
| POST `/routes` | Bearer | SavedRouteIn | saved route object | 400 invalid mode/strategy, 401 |
| DELETE `/routes/{route_id}` | Bearer | path `route_id` | `{ok: true}` | 401, 404 not found |

`/conditions` response:
```
{ lat, lon, time,
  weather: {temperature_c, feels_like_c, humidity_pct, precipitation_mm, wind_kmh, description},
  air: {us_aqi, category, pm2_5, pm10, ozone, no2},
  source: "Open-Meteo, CAMS" }
```
- US AQI categories: <=50 Good, <=100 Moderate, <=150 Unhealthy for sensitive groups, <=200 Unhealthy, <=300 Very unhealthy, else Hazardous.
- In-memory cache: custom `LRUCache(capacity=128)` (`O(1)` get/put, keyed `(round(lat,2), round(lon,2))`, TTL 600 s). Road graphs use `LRUCache(capacity=12)` (TTL 1800 s).
- Upstream (no key): `https://api.open-meteo.com/v1/forecast` and `https://air-quality-api.open-meteo.com/v1/air-quality`, both with `current=` fields and `timezone=auto`.

## CORS
Allowed origins: `http://localhost:5173`, `http://127.0.0.1:5173`.

## Frontend routes
`/` Home, `/signup`, `/verify?email=...`, `/login` (guests only); `/dashboard` (logged in only); unknown paths redirect to `/`.