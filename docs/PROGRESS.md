# Progress

## Completed
- Dev environment on Fedora: Git, Python 3.12 venv, Node 22, SSH key, GitHub repo, native VSCodium
- Day 1 hello world on both sides, pushed to GitHub
- Backend auth: register, OTP (hashed, 10-min expiry, Gmail SMTP with terminal fallback), verify, resend, login, `/me`, JWT
- Self-healing DB: `db()` creates the table on every connection (fixed "no such table: users" crash after `app.db` was deleted while the server ran)
- Email-send failures no longer crash registration (printed to terminal instead)
- Frontend: landing page, navbar (changes with login state), signup, verify, login, protected dashboard, route guards
- Backend `GET /api/conditions` (async httpx + `asyncio.gather`, 10-min dict cache) works, confirmed by the user
- Feature 1 complete and confirmed in browser: `Current conditions` card on `/dashboard`, `BASE_DIR`-anchored `.env`/`app.db` in `backend/main.py`, and updated docs (pushed as `85f4e713`)
- Feature 2 code written: `RouteMap` Leaflet card on `/dashboard` (`Pick start`, `Pick destination`, `Clear`, Pakistan cities: Lahore, Islamabad, Karachi, Peshawar, Multan)
- Features 3–6 code written and unit-tested:
  - `osmnx 2.2.0` + `networkx 3.7` installed in `venv` and frozen into `backend/requirements.txt`
  - Custom DSA in `backend/dsa.py`: `MinHeap` (`O(log N)` push/pop), `LRUCache` (`O(1)` doubly-linked list + dict get/put with TTL), `nearest_node` (`O(V)`), and `astar_route` (`O((V + E) log V)` time, `O(V)` space)
  - `GET /api/route`: fetches local OSM road graph (capped at 12 km span, cached in `LRUCache(12)`), compares `astar_route` vs `networkx.astar_path` (`distances_match`, timing, nodes explored), and computes both `shortest` and exposure-weighted `healthiest` routes using live Open-Meteo/CAMS AQI + weather + OSM road type (`ROAD_EXPOSURE`)
  - `saved_routes` table + `idx_saved_routes_user` index + `/api/routes` (`GET`, `POST`, `DELETE`) and Saved Routes UI on `/dashboard`
- Auth tested with fake emails only. Real-email test postponed.

### 2026-12-07 session: ALL code written + offline-tested, NOTHING browser-tested yet (committed as "WIP: untested")
- Dashboard redesign: trip-planner layout (map + side panel), Drive/Walk toggle, draggable A/B pins, "My location" (high accuracy, accuracy circle, auto-pan, warning if worse than 300 m), route cards ("Healthier, X% less exposure" vs "Shortest", km + estimated minutes), plain-language AQI advice, collapsible details (pollutants, A* stats), saved routes with "Show" (re-runs the route), collapsible account, live seconds counter while routing. Lint + build pass.
- Routing speed-ups: tight bbox download (`route_bbox`), reuse of any cached graph covering the request (`LRUCache.values()`), per-box download lock, A* work in a worker thread (`compute_routes`), scaled admissible heuristic for healthiest A* (200/200 optimal vs Dijkstra), osmnx cache in `backend/cache/` (gitignored), Overpass timeout 90 s.
- Pre-downloaded city map (Option A): `backend/prepare_graphs.py` plus startup loading of `backend/graphs/*.pkl` (`dsa.graph_source` = `prebuilt:lahore` / `cache` / `download`). Offline-tested with a fake map. **The real Lahore file does NOT exist yet** (see Active Troubleshooting).
- Auth hardening: OTP 5-try limit, 60 s resend cooldown, 5 emails/hour, login lockout (5 fails -> 15 min), per-IP `SlidingWindowLimiter` (in `dsa.py`), HMAC OTP storage, required 32+ char `JWT_SECRET`, token versioning + `POST /api/logout`, 72-byte bcrypt crash fixed, unverified-email takeover fix, security headers, `SavedRouteIn` limits, auto-migration of `users` columns. Frontend: readable 422 errors, logout calls the server, verify page with 60 s resend countdown. 22/22 offline security checks plus the Gmail-failure test pass.
- `/api/route` rate limits: 20 requests per IP per 5 min; 5 new-area downloads per IP per 15 min (pre-built/cached maps do not count). Offline-tested.
- Found why real emails could not log in: `backend/.env` has only `JWT_SECRET`, no `SMTP_USER`/`SMTP_PASS`, so every code was printed to the uvicorn terminal. **The user has NOT done the Gmail setup yet.**

### 2026-12-07 session 2: remaining main backend features (offline-tested, NOT browser-tested)
The user asked to set testing aside and finish the necessary backend features first, with placeholder UI only and security extras documented for later (see Backlog).
- **Crowd hazard reports (feature 7):** `hazard_reports` table + 3 indexes; `GET /api/hazard-types`, `GET /api/hazards` (public, nearby, nearest first), `GET /api/hazards/mine`, `POST /api/hazards` (login, 10/hour), `DELETE /api/hazards/{id}` (own only). Reports expire by themselves (2-72 h by kind).
- **Hazards in routing:** the healthiest route avoids roads within 150 m of a report (`HazardLookup` in `main.py`); each route now returns `hazards_near`, and `dsa.hazards_considered` shows how many reports were used.
- **New DSA: `SpatialGrid`** (spatial hash, `dsa.py`): insert `O(1)`, radius query `O(c + k)` (c = cells touched, about 9; k = items in them) instead of `O(N)`.
- **Forgot password:** `POST /api/forgot-password` + `POST /api/reset-password` (emailed 6-digit code, same limits as sign-up codes; reset logs out all devices and returns a new token). Shared code checker `consume_otp()` now also used by `/verify-otp`.
- Saved-routes endpoints switched to `with get_db()` (the connection always closes).
- Placeholder UI: `/forgot` page (link on the login page), "Hazard reports" card on `/dashboard` (report at pin A, list within 5 km, delete own), hazard count line under the route cards. Lint + build pass.
- Offline checks (throwaway DB copy, not the real `app.db`): 24/24 pass, including `SpatialGrid` vs brute force (200 queries), the full reset flow, all hazard endpoints, and healthiest A* with hazards = Dijkstra optimum.

### 2026-12-10: new UI (build + lint pass, screenshot-checked with FAKE data, NOT tested against the real backend)
- Added `.env.*` (with `!.env.example`) to `.gitignore`; new "Environment Variables & Secrets" rules in `AGENTS.md`.
- **Old UI scrapped and rebuilt** (see `DECISIONS.md`). The 1,236-line `App.jsx` was split into:
  - `src/lib/`: `api.js` (backend calls), `auth.jsx` (login state + route guards), `theme.jsx` (light/dark), `format.js` (constants + formatters)
  - `src/components/`: `Navbar`, `Footer`, `ui.jsx` (`TiltCard`, `AuthLayout`, `Field`, `Alert`, `Attribution`, lazy `Scene`), `Scene3D` (three.js globe), `maps.jsx` (`TripMap`, `HazardMap`, auto-resize), `ConditionsCard`, `RouteResults`
  - `src/pages/`: `Home`, `Auth` (log in, sign up, verify, forgot), `Planner`, `SavedRoutes`, `Hazards`, `Profile`, `Static` (privacy + 404)
  - one stylesheet `src/styles.css` (old `index.css` and unused `App.css` deleted)
- Backend calls and planner logic are unchanged. Only the backend endpoints that already exist are used.
- New: hazard markers on a real map (from the Backlog), saved routes as cards with a Drive/Walk filter ("Show on map" opens the planner and re-runs the search), profile with counts + theme switch + "log out all devices", swap A/B button, a page title per page, a skip-to-content link, a phone menu (below 1080 px), and layouts for phones, tablets, landscape phones and big screens.
- **Checked on 2026-12-10:** headless Firefox screenshots at 1440x900 and 390x844 of Home (light + dark), Log in, Plan a trip, Saved routes, Hazards (dark) and Profile, using FAKE API data in a throwaway test copy. The globe is drawn (verified by reading the canvas pixels).

## Time complexity summary (DSA)
| Structure / algorithm | Where | Time | Space |
|---|---|---|---|
| `MinHeap` push / pop | `dsa.py` | `O(log N)` | `O(N)` |
| `astar_route` | `dsa.py` | `O((V + E) log V)` | `O(V)` |
| `LRUCache` get / put | `dsa.py` | `O(1)` | `O(capacity)` |
| `SlidingWindowLimiter.hit` | `dsa.py` | `O(1)` amortized | `O(keys * limit)` |
| `SpatialGrid` insert / query_radius | `dsa.py` | `O(1)` / `O(c + k + m log m)` | `O(N)` |
| `nearest_node` | `dsa.py` | `O(V)` | `O(1)` |
| `HazardLookup.edge` (memoised) | `main.py` | `O(c + k)` first time, `O(1)` after | `O(edges seen)` |

## Active Troubleshooting
- **Lahore map not downloaded yet.** Public Overpass servers were failing all session on 2026-12-07: overpass-api.de 502 Bad Gateway for ~50 min; kumi.systems, private.coffee, maps.mail.ru and openstreetmap.ru also failed. `prepare_graphs.py` was stopped by request; `backend/graphs/` does not exist. Some pieces are cached in `backend/cache/` (~20 MB), so a re-run resumes. Until the file exists, Lahore routes still download live and may be very slow or fail with "Could not download the road map right now".
- **"My location" inaccurate on desktop** is expected (no GPS, Wi-Fi/IP guess). The UI shows an accuracy circle and asks the user to drag pin A. Not yet browser-checked.
- **New UI not yet tested with the real backend.** Check every page against the running backend (see Next steps 3). Known small things: `npm run build` warns that the three.js chunk is over 500 KB (it is lazy-loaded, so this is expected); oxlint shows 3 harmless warnings in `src/lib/auth.jsx` and `src/lib/theme.jsx`.
- **After restarting uvicorn with the new code, everyone is logged out once** (new token format) and old unused OTPs stop working (new HMAC format); use "Resend code". Expected, not a bug.

## Next steps (in this order)
1. Re-run the Lahore download (from `backend/`, venv active): `python prepare_graphs.py` (or `--modes drive` first, it is smaller). Optional check first: if https://overpass-api.de/api/status loads in a browser, the server is back. Then restart uvicorn and look for `[GRAPHS] loaded lahore_drive.pkl ...`.
2. Gmail setup: turn on 2-Step Verification, create an app password at https://myaccount.google.com/apppasswords, add `SMTP_USER=` and `SMTP_PASS=` to `backend/.env`, restart uvicorn, and check for `[EMAIL] Sending verification codes from ...` (not `DEV MODE`).
3. Browser test checklist (`http://localhost:5173`):
   - Auth: sign up with a real address (`name+t1@gmail.com`), code arrives (check Spam); wrong code shows "N attempts left"; "Resend in 60s" countdown; log in, log out, log back in; 5 wrong passwords show the 15-min lock message.
   - Dashboard: click A then B in Lahore, Find routes, Healthier vs Shortest cards and lines, drag pins, Drive/Walk, "My location" pans the map, save / Show / delete a saved route, "More details" and "Technical details" open, city dropdown moves the map.
   - Swagger (`http://127.0.0.1:8000/docs`): `/api/route` gives 429 after 20 quick calls.
   - New UI (2026-12-10): theme toggle (navbar + Profile), phone menu, globe on Home / auth pages / 404, Saved routes "Show on map", Hazards map (click to move the pin, markers, radius dropdown, delete own), Profile counts and "Log out all devices", Privacy page, an unknown URL shows the 404 page. Try a phone with F12 > Ctrl+Shift+M.
   - New (session 2): Forgot password (`/forgot`: code arrives, wrong code shows attempts left, new password logs in, old tab is logged out). Hazards: report at pin A, it appears in the list, delete it, a flood report on the healthier line makes the next search pick a different line.
4. Fix whatever the tests find, then make a normal (non-WIP) commit and push.
5. Decide on the LLM agent + MCP (needs `anthropic` + `mcp` packages and an API key; ask the user first).

## Backlog (documented, NOT built; add later)
**Security (postponed by the user on 2026-12-07):**
- Rate-limit `GET /api/conditions` and `GET /api/hazards` per IP (reuse `SlidingWindowLimiter`); they are public and call Open-Meteo / the DB.
- Move the token from `localStorage` to an httpOnly cookie + CSRF protection (resists XSS stealing the token).
- Persistent rate limits (SQLite table) so limits survive a restart and work with several server processes.
- Hazard abuse controls: "confirm / not there anymore" votes, hide reports with many "not there" votes, cap active reports per user, admin/moderator delete.
- "Change password" while logged in (old + new password) and "log out other devices" button (backend already has `token_version`).
- Send an email when the password is changed or reset ("If this wasn't you...").
- Check new passwords against a list of common passwords.
- Account deletion (delete user + saved routes + hazard reports).
- HTTPS + secure headers (HSTS, CSP) at deployment.

**Features / infrastructure:**
- Hazards UI: markers + click-to-report are DONE (2026-12-10). Still open: different marker colours by kind, and showing hazard markers on the trip planner map too.
- LLM chat agent + MCP tools (stretch, cut first).
- Docker/Podman Compose, deployment.
- Automated test suite (turn the offline checks into `unittest` files), README, architecture diagram, demo script.
- Optional: "best time to leave" using the Open-Meteo hourly AQI forecast.
