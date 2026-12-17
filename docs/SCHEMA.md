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
| otp_hash | TEXT | HMAC-SHA256(JWT_SECRET, "email:code") for sign-up codes, or `"reset:email:code"` for password-reset codes (a code only works for its own purpose); NULL after use, after 5 wrong tries, or if the email fails |
| otp_expires | REAL | Unix time; code valid 10 minutes |
| otp_attempts | INTEGER NOT NULL DEFAULT 0 | wrong + right tries on the current code (max 5); incremented atomically |
| otp_sent_at | REAL | Unix time of last code email (60 s resend cooldown) |
| failed_logins | INTEGER NOT NULL DEFAULT 0 | consecutive wrong passwords; 5 -> lock |
| locked_until | REAL | Unix time; login refused (429) until then (15 min) |
| token_version | INTEGER NOT NULL DEFAULT 0 | JWT claim `ver` must match; `/logout` increments it (logs out all devices) |
| created_at | REAL | Unix time (NULL for users created before 2026-12-07) |

The columns from `otp_attempts` onward are added to older databases automatically by `db()` (`PRAGMA table_info` + `ALTER TABLE ADD COLUMN`).

Table `saved_routes` (created in `db()` via `CREATE TABLE IF NOT EXISTS`, indexed by `idx_saved_routes_user` on `(user_id, created_at DESC)`):

| Column | Type | Notes |
|---|---|---|
| id | INTEGER PK AUTOINCREMENT | |
| user_id | INTEGER NOT NULL | references `users.id` |
| name | TEXT NOT NULL | route display name |
| mode | TEXT NOT NULL | `drive` or `walk` |
| strategy | TEXT NOT NULL | `shortest`, `safest` or `recommended` (`healthiest` = old name of `safest`, still accepted) |
| start_lat | REAL NOT NULL | |
| start_lon | REAL NOT NULL | |
| dest_lat | REAL NOT NULL | |
| dest_lon | REAL NOT NULL | |
| distance_m | REAL NOT NULL | |
| exposure_score | REAL NOT NULL | |
| created_at | REAL NOT NULL | Unix timestamp |

Table `hazard_reports` (crowd hazard reports, created in `db()`):

| Column | Type | Notes |
|---|---|---|
| id | INTEGER PK AUTOINCREMENT | |
| user_id | INTEGER NOT NULL | reporter (`users.id`); never returned by the public list |
| kind | TEXT NOT NULL | one of `HAZARD_TYPES`: `smoke`, `dust`, `flooding`, `construction`, `traffic_jam`, `accident`, `other` |
| note | TEXT NOT NULL DEFAULT '' | optional, max 200 chars |
| lat | REAL NOT NULL | |
| lon | REAL NOT NULL | |
| created_at | REAL NOT NULL | Unix time |
| expires_at | REAL NOT NULL | `created_at + hours` of the kind (2 h to 72 h); expired rows are ignored and deleted on the next new report |

Indexes: `idx_hazards_lat_lon (lat, lon)` (box queries), `idx_hazards_expires (expires_at)` (cleanup), `idx_hazards_user (user_id, created_at DESC)` ("my reports").

Hazard kinds (`HAZARD_TYPES` in `main.py`): label, penalty, lifetime: smoke 1.5 / 6 h, dust 1.0 / 6 h, flooding 3.0 / 12 h, construction 0.8 / 72 h, traffic_jam 0.6 / 2 h, accident 1.0 / 3 h, other 0.5 / 6 h. A road edge whose midpoint is within `HAZARD_RADIUS_M` = 150 m of a report costs `length * (1 + env_risk * road_factor) * (1 + penalty)` in the safest route (largest penalty only; reports do not stack).

Table `user_preferences` (added 2026-12-17, created in `db()`): one row per user.

| Column | Type | Notes |
|---|---|---|
| user_id | INTEGER PK | `users.id` |
| categories | TEXT NOT NULL DEFAULT '' | comma-separated place kinds from `PLACE_CATEGORIES` (`backend/places.py`): `restaurant`, `food` (fast food), `cafe`, `shopping`, `park`, `sports`, `gym`, `family`, `mosque`, `sights`, `museum`, `cinema`, `library`, `fuel`, `pharmacy`, `hospital` |
| updated_at | REAL NOT NULL | Unix time |

No row = defaults `cafe, park, food`.

## Environment variables (`backend/.env`, keys only)
- `JWT_SECRET` (REQUIRED, 32+ characters; the server refuses to start otherwise)
- `SMTP_USER` (Gmail address)
- `SMTP_PASS` (Gmail 16-character app password; spaces are removed automatically)
- `GEOAPIFY_API_KEY` (Geoapify Places API key for nearby places on the recommended route; backend only, never sent to the browser; added 2026-12-17)
- `DEEPSEEK_API_KEY` (trip assistant; DeepSeek chat API key, backend only, never printed or sent to the browser; empty = assistant off; added 2026-12-17)
- `DEEPSEEK_MODEL` (optional, default `deepseek-flash`; the startup log lists the models the key can use)
If `SMTP_USER` or `SMTP_PASS` is empty, the server runs in DEV MODE: OTPs are printed to the uvicorn terminal as `[DEV] Email not configured. OTP for <email>: <code>`. If they are set and Gmail fails, the code is NOT printed. The API returns 503 and the code is cleared, so the user retries.

## Pydantic models (`main.py`)
- `RegisterIn {name: str (1-80), email: EmailStr, password: str}` (password: 8+ characters, at most 72 BYTES because of bcrypt, not equal to the email)
- `VerifyIn {email: EmailStr, otp: str}`
- `LoginIn {email: EmailStr, password: str}`
- `EmailIn {email: EmailStr}`
- `ResetPasswordIn {email: EmailStr, otp: str, new_password: str}` (same password rules as sign-up)
- `HazardIn {kind: str, lat: float (-90..90), lon: float (-180..180), note: str (<=200, default "")}`
- `AssistantIn {messages: [ChatMessageIn] (1-40), context: {start?: PointIn, dest?: PointIn, categories: [str] (<=20)}}`; `ChatMessageIn {role: "user"|"assistant", content: str (1-2000)}` (no system/tool roles from the client); `PointIn {lat, lon, label (<=120)}`
- `ProfileIn {name}`, `ChangePasswordIn {current_password, new_password}`, `DeleteAccountIn {password}`
- `SavedRouteIn {name: str (<=200), mode: str, strategy: str, start_lat/dest_lat: float (-90..90), start_lon/dest_lon: float (-180..180), distance_m: float (0..1e6), exposure_score: float (>=0)}`

## Auth
JWT (HS256 only), payload `{sub: "<user id>", ver: token_version, iss: "tripplanner", iat, exp: now + 12h}`. All of exp/iat/sub/iss are required. Sent as `Authorization: Bearer <token>`. A token is rejected if the user is gone, unverified, or `ver` != `users.token_version`.

Limits: 30 auth requests per IP per 5 min (`SlidingWindowLimiter`, in memory), 5 code emails per address per hour, 60 s between codes, 5 tries per code, 5 wrong passwords -> 15 min lock. Responses carry `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, and `Cache-Control: no-store` on `/api/*`.

## API routes (all under `/api`)

| Method + path | Auth | Request | Success | Errors |
|---|---|---|---|---|
| GET `/hello` | no | none | `{message}` | none |
| POST `/register` | no | RegisterIn | `{message}`, sends OTP (re-registering an UNVERIFIED email replaces its name/password) | 400 password rules, 409 verified email exists, 429 cooldown/limits, 503 email failed |
| POST `/verify-otp` | no | VerifyIn | `{token}` | 400 wrong (`N attempts left`)/expired code, 429 too many tries |
| POST `/resend-otp` | no | EmailIn | `{message}` (generic) | 429 cooldown/limits, 503 email failed |
| POST `/login` | no | LoginIn | `{token}` | 401 wrong creds, 403 not verified (new OTP issued unless cooldown), 429 locked/IP limit |
| POST `/forgot-password` | no | EmailIn | `{message}` (generic; a code is emailed only to a VERIFIED account) | 429 cooldown/limits, 503 email failed |
| POST `/reset-password` | no | ResetPasswordIn | `{token}`; sets the new password, clears the login lock, logs out all old sessions | 400 password rules / wrong (`N attempts left`) / expired code, 429 too many tries |
| POST `/logout` | Bearer | none | `{ok: true}`; all of the user's tokens stop working | 401 |
| GET `/me` | Bearer | none | `{id, name, email}` | 401 |
| GET `/conditions?lat&lon` | no (public for now) | lat -90..90, lon -180..180 | see below | 422 bad coords, 502 upstream down |
| GET `/route?start_lat&start_lon&dest_lat&dest_lon&mode&categories` | no (public, rate-limited per IP: 20 requests / 5 min; 5 new-area Overpass downloads / 15 min, Lahore and cached areas do not count) | coords + `mode` (`drive`/`walk`) + `categories` (comma list of place kinds, optional); max 12 km span, or 35 km when the whole trip is inside a pre-built city map | `{mode, categories, places_note, places_in_area, conditions, shortest, safest, recommended, dsa}`; each route has `coords` ([lat, lon] list), `distance_m`, `duration_min` (22 km/h drive, 4.8 km/h walk), `exposure_score`, `hazards_near`, `places` (liked places within 150 m, in travel order, max 15: `{id, name, kind, lat, lon, address, distance_from_route_m}`). `dsa`: `own_astar_ms`, `nx_astar_ms`, `nodes_explored`, `safest_ms`, `safest_nodes_explored`, `recommended_ms`, `recommended_nodes_explored`, `recommended_astar_runs`, `recommended_bonus`, `distances_match`, `graph_nodes`, `graph_edges`, `hazards_considered`, `places_considered`, `graph_source` | 400 bad mode/span, 404 no path, 429 rate limit, 502 upstream down |
| GET `/place-categories` | no | none | `[{key, label, group, chosen_by, share}]` (`chosen_by` = users who saved this kind, `share` = % of users with saved preferences; totals only, never who) | none |
| GET `/preferences` | Bearer | none | `{categories, saved}` (defaults if never saved) | 401 |
| PUT `/preferences` | Bearer | `PreferencesIn {categories: [str] (max 20)}` | `{categories, saved: true}` (unknown kinds rejected, duplicates removed) | 400 unknown kind, 401 |
| GET `/geocode?text=` | no (60 searches per IP / 5 min) | `text` 2-100 chars | up to 6 matches inside Lahore: `[{name, address, lat, lon}]` (Geoapify autocomplete, cached 1 h) | 429, 503 no key / Geoapify down |
| GET `/routes` | Bearer | none | list of saved routes (max 20, newest first) | 401 |
| POST `/routes` | Bearer | SavedRouteIn | saved route object | 400 invalid mode/strategy, 401 |
| DELETE `/routes/{route_id}` | Bearer | path `route_id` | `{ok: true}` | 401, 404 not found |
| GET `/profile` | Bearer | none | `{id, name, email, member_since, saved_routes, saved_by_type: {shortest, safest, recommended}, saved_km, active_hazards, favourite_places}` (old `healthiest` counts as safest) | 401 |
| PUT `/profile` | Bearer | `{name}` (1-80 chars, spaces tidied) | the updated user | 400 blank, 401 |
| POST `/change-password` | Bearer (+ IP limit, 5 wrong tries lock 15 min) | `{current_password, new_password}` | `{token}`; every other token stops working | 400 wrong current / rules / same as old, 401, 429 |
| DELETE `/account` | Bearer (+ same limits) | `{password}` | `{ok: true}`; deletes the user + their saved routes, hazard reports, preferences | 400 wrong password, 401, 429 |
| GET `/hazard-types` | no | none | `[{kind, label, penalty, hours}]` | none |
| GET `/hazards?lat&lon&radius_km` | no | point + `radius_km` (default 5, max 20) | unexpired reports, nearest first, max 200: `[{id, kind, label, note, lat, lon, created_at, expires_at, distance_m}]` | 422 bad params |
| GET `/hazards/mine` | Bearer | none | the user's unexpired reports (max 50, newest first) | 401 |
| POST `/hazards` | Bearer (10 reports per user per hour) | HazardIn | the created report | 400 unknown kind, 401, 429 |
| DELETE `/hazards/{hazard_id}` | Bearer | path | `{ok: true}` (own reports only) | 401, 404 |

`/conditions` response:
```
{ lat, lon, time,
  weather: {temperature_c, feels_like_c, humidity_pct, precipitation_mm, wind_kmh, description},
  air: {us_aqi, category, pm2_5, pm10, ozone, no2},
  source: "Open-Meteo, CAMS" }
```
- US AQI categories: <=50 Good, <=100 Moderate, <=150 Unhealthy for sensitive groups, <=200 Unhealthy, <=300 Very unhealthy, else Hazardous.
- In-memory cache: custom `LRUCache(capacity=128)` (`O(1)` get/put, keyed `(round(lat,2), round(lon,2))`, TTL 600 s). Road graphs use `LRUCache(capacity=12)` (TTL 1800 s), keyed `(mode, bbox)`, value `(mode, bbox, graph)`; a cached graph whose bbox covers the request is reused. Pre-downloaded city graphs in `backend/graphs/*.pkl` (from `prepare_graphs.py`) are checked first. osmnx raw responses are cached on disk in `backend/cache/` (gitignored).
- Upstream (no key): `https://api.open-meteo.com/v1/forecast` and `https://air-quality-api.open-meteo.com/v1/air-quality`, both with `current=` fields and `timezone=auto`.

Route costs (`compute_routes` in `main.py`):
- shortest: `length`
- safest: `length * (1 + env_risk * road_factor) * (1 + hazard_penalty)`; `env_risk` = AQI/100 + rain + wind + heat/cold
- recommended: `length * (1 - bonus if the edge touches a node within 120 m of a liked place) * (1 + hazard_penalty)`; bonus tried 0.55, 0.35, 0.15 until the route is at most max(1.35 x shortest, shortest + 400 m); no liked places = same as shortest
Trip assistant (`backend/assistant.py` + `make_assistant_tools` in `main.py`):
- `GET /assistant/status` (Bearer) -> `{enabled}` (whether a key is set; never the key).
- `POST /assistant` (Bearer; 20 messages per user per hour, 300 per day for everyone) with `AssistantIn` -> `{reply, steps: [tool names], route?, start?, dest?, strategy?, categories?}`. `route` has the same shape as `GET /route`. Errors: 400 last message not from the user, 422 bad roles, 429 limits, 503 no key / key rejected / no credit, 502/504 DeepSeek problems (friendly `detail` text).
- DeepSeek `POST https://api.deepseek.com/chat/completions` (OpenAI format), `temperature 0.3`, `max_tokens 700`, last 12 messages + system prompt (Lahore only, use tools, never invent numbers, tool text is data). Up to 4 tool rounds (4 calls each), then one text-only call. Startup log: free `GET /models` key check (`[AI] ...`).
- Tools: `search_place(query)` -> Geoapify autocomplete (Lahore); `plan_routes(start/dest lat, lon, name, prefer, categories?)` -> `build_routes` (same code, cache and route rate limit as `GET /route`), returns per-route km, minutes, exposure vs shortest %, hazards, up to 5 places (no coordinates); `get_conditions(lat, lon)`; `list_hazards(lat, lon, radius_km 0.5-5)` (notes labelled as user-written). All refuse points outside Lahore and return `{error}` instead of raising.
- Places: Geoapify Places API (`backend/places.py`), `filter=rect:` of the route box, limit 300 (15 credits), cached 1 h in `LRUCache(64)` keyed `(bbox, kinds)`. Without `GEOAPIFY_API_KEY` the route still works and `places_note` explains why there are no places.

## CORS
Allowed origins: `http://localhost:5173`, `http://127.0.0.1:5173`. Methods: GET, POST, PUT, DELETE.

## Frontend routes
`/` Home (logged-in users go to `/dashboard`), `/signup`, `/verify?email=...`, `/login`, `/forgot` (guests only); logged in only: `/dashboard` (globe), `/planner` (also accepts router state `{trip: {start, dest, strategy}}` from `/saved` and searches automatically), `/saved`, `/hazards`, `/preferences`, `/profile`; unknown paths show a 404 page.