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

## Active Troubleshooting
- **Lahore map not downloaded yet.** Public Overpass servers were failing all session on 2026-12-07: overpass-api.de 502 Bad Gateway for ~50 min; kumi.systems, private.coffee, maps.mail.ru and openstreetmap.ru also failed. `prepare_graphs.py` was stopped by request; `backend/graphs/` does not exist. Some pieces are cached in `backend/cache/` (~20 MB), so a re-run resumes. Until the file exists, Lahore routes still download live and may be very slow or fail with "Could not download the road map right now".
- **"My location" inaccurate on desktop** is expected (no GPS, Wi-Fi/IP guess). The UI shows an accuracy circle and asks the user to drag pin A. Not yet browser-checked.
- **After restarting uvicorn with the new code, everyone is logged out once** (new token format) and old unused OTPs stop working (new HMAC format); use "Resend code". Expected, not a bug.

## Next steps (in this order)
1. Re-run the Lahore download (from `backend/`, venv active): `python prepare_graphs.py` (or `--modes drive` first, it is smaller). Optional check first: if https://overpass-api.de/api/status loads in a browser, the server is back. Then restart uvicorn and look for `[GRAPHS] loaded lahore_drive.pkl ...`.
2. Gmail setup: turn on 2-Step Verification, create an app password at https://myaccount.google.com/apppasswords, add `SMTP_USER=` and `SMTP_PASS=` to `backend/.env`, restart uvicorn, and check for `[EMAIL] Sending verification codes from ...` (not `DEV MODE`).
3. Browser test checklist (`http://localhost:5173`):
   - Auth: sign up with a real address (`name+t1@gmail.com`), code arrives (check Spam); wrong code shows "N attempts left"; "Resend in 60s" countdown; log in, log out, log back in; 5 wrong passwords show the 15-min lock message.
   - Dashboard: click A then B in Lahore, Find routes, Healthier vs Shortest cards and lines, drag pins, Drive/Walk, "My location" pans the map, save / Show / delete a saved route, "More details" and "Technical details" open, city dropdown moves the map.
   - Swagger (`http://127.0.0.1:8000/docs`): `/api/route` gives 429 after 20 quick calls.
4. Fix whatever the tests find, then make a normal (non-WIP) commit and push.
5. Still open: `get_db()` for the saved-routes endpoints; maybe rate-limit `/api/conditions`. Later: forgot-password flow, httpOnly cookie instead of localStorage.
6. Stretch / later: crowd hazard reports, LLM chat agent + MCP tools, Docker/Podman Compose, deployment, test suite + README + architecture diagram.
