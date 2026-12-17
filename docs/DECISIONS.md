# Decisions and Rejections

## Chosen
- **Python + FastAPI backend, React + Vite frontend.** FastAPI is easy to start with from C++, and Python has the routing libraries.
- **SQLite for now.** Zero setup. Postgres can come later via a container.
- **JWT + email OTP.** Required by the teacher. OTP and passwords are hashed.
- **Open-Meteo** for weather and air quality: free, no key, but attribution is required.
- **Podman** on Fedora instead of Docker Desktop (Docker CE remains optional).
- **LLM agent + MCP built last.** It depends on everything else and is the most cuttable.
- **Simple dict cache first**, to be replaced by our own LRU cache in the caching step.
- **`/api/conditions` is public for now**, to make testing easy. Add rate limiting later.
- **`osmnx` + `networkx` for road graphs**, capped to a small local radius (`<= 12 km` span, `graph_from_point` / `graph_from_bbox`) and cached in our own `LRUCache` so Overpass stays fast.
- **Own `MinHeap` A* + `LRUCache` in `backend/dsa.py`**, implementing `MinHeap`, `LRUCache` (doubly-linked list + dict), and `astar_route` ourselves alongside `networkx.astar_path` for comparison, plus exposure-weighted routing (`length * (1 + env_risk * road_factor)`).
- **Pakistan-focused preset cities (`PLACES`)** (`Lahore`, `Islamabad`, `Karachi`, `Peshawar`, `Multan`) per user request (`Copenhagen` removed).

- **Road graph downloaded as a tight bounding box (2026-12-07)**, not a square around the midpoint. `route_bbox()` pads both points by ~650 m and snaps edges to a ~550 m grid, so nearby requests share one cache key. Any cached graph whose box already covers a new request is reused (`LRUCache.values()` scan, O(capacity)). A per-box `threading.Lock` stops duplicate parallel downloads. Measured on 2026-12-07: a 5.9 km Lahore route went from 21,985 to 5,579 nodes, but the public Overpass server still took 4-5 minutes either way, so data size is not the main bottleneck.
- **CPU work of `/api/route` runs in a worker thread** (`asyncio.to_thread(compute_routes, ...)`), so A* does not block login or other requests.
- **Healthiest A* uses a scaled heuristic** `haversine * (1 + env_risk * MIN_ROAD_FACTOR)`. It stays admissible because every exposure edge costs at least that much per metre. Verified against Dijkstra on 200 random pairs.
- **Dashboard redesigned as a trip planner (2026-12-07)**: map plus side panel, draggable A/B pins (`L.divIcon`, no image assets), plain-language AQI advice, and estimated times. Raw pollutant numbers and A* stats moved into collapsible `<details>` sections, kept for the DSA demo. No new dependencies.
- **"My location" uses `enableHighAccuracy: true`, `maximumAge: 0`** and shows an accuracy circle. If accuracy is worse than 300 m, the user is told to drag the A pin. Desktop browsers without GPS can only estimate location from Wi-Fi/IP.

- **Pre-downloaded city road graphs (Option A, chosen by the user 2026-12-07).** `backend/prepare_graphs.py` downloads Lahore (bbox `74.20, 31.38, 74.48, 31.64`, drive + walk) once, split into ~25 km² Overpass pieces that osmnx caches in `backend/cache/`, so a failed run resumes. It saves `backend/graphs/lahore_<mode>.pkl` (gitignored). `main.py` loads them in a background thread at startup (FastAPI `lifespan`) and uses them first in `load_road_graph`. Routes elsewhere still fall back to LRU cache, then Overpass download.
- **pickle (stdlib) for saved graphs** instead of GraphML: much faster to load. Safe only because we create the files ourselves. Never load `.pkl` files from elsewhere.
- **Not chosen: a runtime Overpass mirror (Option B).** On 2026-12-07 every server tested failed: overpass-api.de (502), kumi.systems and private.coffee (DB error), maps.mail.ru (504), openstreetmap.ru (no answer). `prepare_graphs.py --overpass-url` exists for one-off use only.

- **Auth hardening (2026-12-07), no new dependencies:** required 32+ char `JWT_SECRET`; OTP stored as HMAC-SHA256 keyed with the secret, compared with `hmac.compare_digest`, max 5 attempts (atomic `UPDATE ... WHERE otp_attempts < 5`), 60 s resend cooldown, 5 emails/hour per address; login lockout (5 fails -> 15 min) plus own `SlidingWindowLimiter` per IP (30 / 5 min) on register/login/verify/resend; dummy bcrypt check for unknown emails (same timing); password length checked in BYTES (bcrypt 5 raises above 72 bytes); `token_version` JWT claim plus `POST /api/logout` (logs out all devices); `iss`/`iat` required; security headers; tighter CORS methods/headers.
- **Unverified sign-ups can be re-registered** (name and password replaced, new code sent). Stops someone from "squatting" another person's email; the inbox owner wins by verifying.
- **Changed: email failure handling.** Previously the OTP was printed whenever sending failed. Now it is printed only in DEV MODE (no `SMTP_USER`/`SMTP_PASS`). With email configured, a failure returns a clear 503 and never prints the code, because printing it would let anyone with log access verify any account.
- **Known trade-offs, accepted for now:** `/register` 409 and the login lockout reveal that an email has an account (better UX, small enumeration risk); token in `localStorage` (an httpOnly cookie would resist XSS better but needs CSRF handling); rate limits are in memory, so they reset on restart and do not work across several server processes.

- **Two-tier rate limit on `/api/route` (2026-12-07):** `_route_limiter` caps every request (20 per IP per 5 min, CPU work). `_download_limiter` caps only cache misses that hit the public Overpass server (5 per IP per 15 min), checked inside `load_road_graph` right before `ox.graph_from_bbox`, so pre-built Lahore and cached areas are free. Same in-memory `SlidingWindowLimiter` as auth; resets on restart.

- **Crowd hazard reports (feature 7, 2026-12-07).** Logged-in users report a hazard (7 fixed kinds) at a point; it expires by itself (2-72 h by kind), so stale reports clean themselves up without moderation. Reports raise the cost of roads within 150 m in the healthiest route by `(1 + penalty)`. Only the largest penalty counts, so many reports at one spot cannot make a road infinitely expensive. The penalty only increases costs, so the scaled A* heuristic stays admissible (verified against Dijkstra). Reporter IDs are never shown publicly.
- **Own `SpatialGrid` (spatial hash) in `dsa.py`** for "reports near this road/point": O(1) insert, O(cells + nearby items) radius query, versus O(N) for a list scan. Used per edge during A* (memoised in `HazardLookup`) and for `GET /api/hazards`. SQL first narrows to a bounding box with `idx_hazards_lat_lon`. Not chosen: an R-tree or a library (SQLite R*Tree, `rtree`); a uniform grid is enough at this scale and is our own DSA.
- **Forgot password reuses the OTP columns** with a purpose tag in the HMAC (`reset:email:code`), so there is no new table and a sign-up code cannot reset a password. A reset bumps `token_version` (logs out all devices) and clears the login lock. Only VERIFIED accounts get reset codes, and the reply is the same whether or not the email exists.
- **Scope rule (user, 2026-12-07):** build only the necessary backend features now. Extra security and UI polish come later and are listed in `PROGRESS.md` > Backlog. New UI for new features is a plain placeholder only.
- **LLM agent + MCP not built yet.** It needs new dependencies (`anthropic`, `mcp`) and an API key, so it waits for the user's go-ahead.

## Rebuild as a trip planner (2026-12-17)
- **New idea:** a trip planner for Lahore with 3 routes: shortest; shortest + safest (avoids user hazard reports, bad weather, poor air quality, risky road types); recommended (passes near places matching the user's preferences, within a capped detour). Preferences are saved in the profile and can be changed per trip.
- **Fresh code on `main`; the old app is archived on the `old-travelrisk` branch.** Same stack (FastAPI + SQLite + React/Vite, JWT + email OTP). Because the project is due 2026-12-18, the already-tested `dsa.py` and the login/OTP backend are copied in rather than retyped (the user did not object).
- **Dashboard after login:** a spinning 3D globe with a Lahore pin labelled "Available now: Lahore, Pakistan" (other places "coming soon"). Clicking Lahore zooms into the trip planner.
- **UI must be 3D, interactive and impressive.** The user supplies a reference (picture, link or code) for each component. Any library a reference needs is asked about first.
- **Card-free map and places stack (user choice):** `maplibre-gl` (replaces Leaflet; tilted 3D map with buildings) + **OpenFreeMap** tiles (free, no key) + **Geoapify Places API** (free tier, email sign-up, OSM data; key `GEOAPIFY_API_KEY` in `backend/.env`, called only from the backend). Roads and routing stay OpenStreetMap + our own A*. Attribution: © OpenStreetMap contributors, OpenFreeMap, Powered by Geoapify, Open-Meteo, CAMS.
- **Tailwind CSS v4 (user choice, 2026-12-17)** via `@tailwindcss/vite`: the user's references come from React Bits / shadcn-style sites, which use Tailwind. Design tokens (`ink-*`, `line`, `accent`) live in `@theme` in `src/index.css`. Not chosen: plain CSS (would mean hand-translating each reference).
- **`three` (plain three.js) for the globe** and **`maplibre-gl` for the trip map**, approved by the user. `leaflet` + `react-leaflet` removed.
- **Own globe instead of the React Bits Pro "Globe" component.** The user's reference is a paid Pro component (needs a license key); copying paid code into a graded project is risky, so we wrote our own look-alike in three.js. Land dots come from Natural Earth (public domain), turned into `src/data/landDots.json` once by `scripts/make_land_dots.py` (no runtime library).
- **Recommended route = cheaper edges near liked places (2026-12-17).** Edge cost `length * (1 - bonus)` when either end is within 120 m of a liked place, times the hazard penalty. Heuristic scaled by `(1 - bonus)` so A* stays optimal (checked vs Dijkstra). Bonus tried 0.55 -> 0.35 -> 0.15 until the detour is at most 35% (or 400 m). Not chosen: forcing stops at places (the user picked "passes near liked places") or a travelling-salesman style tour (too slow, out of scope).
- **"Safest" reuses the old exposure cost** (hazards + live AQI/weather + road type); the user wanted all four counted.
- **Road-node SpatialGrid for nearest-node lookups** (`node_grid`, built once per graph, stored in `graph.graph`). Replaced the `O(V)` scan (0.7 s per lookup on Lahore's 116k nodes). Also: A* heuristic cache, cached edge count (networkx counts MultiDiGraph edges one by one, ~1 s).
- **Geoapify results cached 1 h in our LRUCache** to stay inside the free 3,000 credits/day (limit 300 places = 15 credits per new area). The key never leaves the backend and is never printed (httpx error text contains the URL, so only status codes are logged).
- **MapLibre v6 + Vite:** set the worker URL with `setWorkerUrl(import "...worker.mjs?worker&url")` and `worker.format: 'es'`; give the map container an inline `position: absolute` because `maplibre-gl.css` is unlayered and beats Tailwind v4's layered utilities.
- **Place kinds grouped and extended (2026-12-17).** Keys stay stable because they are stored in `user_preferences` (old `food` is now labelled "Fast food"; restaurants got their own key). Only Geoapify keys confirmed in their docs are used.
- **"Most chosen" = live count over `user_preferences`** (one SQL read + a hash-map counter), not a stored counter that could drift. Only totals are returned, never which user chose what.
- **OTP email as HTML + plain text**, inline styles and tables only (many email apps strip `<style>` and modern CSS); no email template library added. The name is escaped with `html.escape`.
- **Logo is an inline SVG** (no image files or icon library): the same drawing in `LogoMark` and `public/favicon.svg`.
- **Hazard markers are DOM markers, not a symbol layer**, so emoji icons and the CSS pulse work without a glyph/sprite server; fine for the at most 200 reports shown.
- **Profile account actions need the current password** (change password, delete account) and share login's 5-try lock, so a stolen open session can't take over or wipe the account. Changing the password bumps `token_version` (other devices logged out) and returns a new token for this device. Email changes are not offered (would need a new OTP flow; out of scope for the deadline).
- **Delete account is a hard delete** of the user and all their rows in one transaction (no soft delete or recovery period).
- **Project renamed TravelRisk -> TripPlanner (2026-12-17)**, `travel-risk` -> `trip-planner` (folder, repo, docs). The JWT issuer changed to `tripplanner`, so tokens made before the rename stop working once (users log in again). The archive branch keeps its real name `old-travelrisk`.
- **Not chosen: Google Maps Platform** (Maps JavaScript API + Places API (New)). It needs a billing card, which the user did not want to add. Its terms (3.2.3(e), Places B.15.2) also forbid showing Places data on a non-Google map, and Google routes would have replaced our own A*.

## Rejected or avoided (do not re-suggest)
- **Next.js:** adds many new concepts, and SSR is not needed here. React + Vite is simpler.
- **Python 3.14 (system) for the project:** too new. `osmnx` and its dependencies may lag. Use the 3.12 venv.
- **Flatpak VSCodium:** its sandbox could not run the venv/Node (invalid interpreter, `TERM=dumb`, broken terminal profile). Switched to native RPM.
- **Running with the editor play button or `python main.py`:** it used the system Python and failed on `import bcrypt`. Use uvicorn in the venv.
- **Plain-text OTPs or passwords:** rejected. Store hashes.
- **Letting an email failure crash registration:** replaced with a clean 503 message (and, in DEV MODE only, printing the OTP to the terminal).
- **Creating the DB table only at server startup:** broke when `app.db` was deleted. Create it in `db()` instead.
- **Microservices, Kubernetes, queues, sharding:** overkill at this scale.
- **Swagger-only testing:** the user wanted real pages (landing, login, signup, dashboard).
- **Postponed, not rejected:** real-email OTP testing (the user said it can wait).