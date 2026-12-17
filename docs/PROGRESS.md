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

### 2026-12-10: responsive layout (build passes, NOT browser-tested)
- Removed the fixed max-widths (1100/1320 px) that left empty side gaps on wide screens; navbar, landing features, and dashboard now fill the window with a `--gutter` side padding (`clamp(12px, 3vw, 40px)`) in `frontend/src/index.css`.
- Planner side panel scales (`clamp(320px, 28vw, 440px)`); grids use `minmax(min(Npx, 100%), 1fr)` so they never overflow narrow phones; nav, button rows and save row wrap; new `max-width: 480px` phone rules; `overflow-x: hidden` stops sideways scrolling.
- Added `.env.*` (with `!.env.example`) to `.gitignore`; new "Environment Variables & Secrets" rules in `AGENTS.md`.
- Note: `frontend/src/App.css` is leftover Vite template CSS and is not imported anywhere.

### 2026-12-17: REBUILD as a Lahore trip planner (due 2026-12-18)
- Old app (incl. the untested 2026-12-10 UI) archived on branch `old-travelrisk` (pushed). New work on `main`. See `DECISIONS.md` > "Rebuild as a trip planner".
- Frontend restarted from scratch (build + lint pass; screenshot-checked at 1440x900 and 390x844 with a FAKE logged-in user in a throwaway copy, NOT tested against the real backend):
  - Libraries: removed `leaflet`, `react-leaflet`; added `tailwindcss` + `@tailwindcss/vite` (v4), `three`, `maplibre-gl` (not used yet).
  - `src/components/Globe.jsx`: own three.js dotted globe (9,027 land dots from Natural Earth via `scripts/make_land_dots.py` -> `src/data/landDots.json`), violet rim + glow, pulsing Lahore marker with a clickable "Lahore · Available now" pill, "soon" pills (Islamabad, Karachi, Dubai, Istanbul, London, Tokyo), flowing arcs (thin tubes), drag with inertia, auto-spin, fly-in to Lahore then opens `/planner`.
  - `src/components/Layout.jsx`: header + sidebar are TEMPORARY (the user's header/sidebar references were the footer image by mistake); footer follows the footer reference (link columns, data sources, giant faded wordmark).
  - `src/pages/Auth.jsx`: log in, sign up, verify code (60 s resend countdown), forgot password, all on the existing backend endpoints.
  - `src/pages/Dashboard.jsx` (globe in the middle, "Only Lahore, Pakistan is available for now"), `src/pages/Misc.jsx` (public home with globe, "coming next" placeholders, 404).
  - Planner, Saved routes, Hazards, Preferences and Profile are placeholders.
- **Lahore drive map downloaded** (2026-12-17 03:04): `backend/graphs/lahore_drive.pkl`, 116,156 nodes, 302,956 edges, 44 MB (took 70 min; Overpass was slow).
- **Trip planner backend** (offline-tested: 25/25 checks on a fake grid + throwaway DB, and timed on the real Lahore graph):
  - `/api/route` now returns `shortest`, `safest` (old "healthiest": hazards + weather + AQI + road type) and `recommended` (roads within 120 m of liked places are cheaper; detour capped at 35% or 400 m), each with `duration_min` and `places` along it. Trips up to 35 km when inside the Lahore map.
  - New `backend/places.py`: Geoapify Places (cached in our `LRUCache`), `PlaceLookup`, `places_along`, place search. Works without a key (routes still come back, with a note).
  - New `user_preferences` table, `GET/PUT /api/preferences`, `GET /api/place-categories`, `GET /api/geocode` (search inside Lahore). CORS allows PUT.
  - Speed-ups: `node_grid` + `nearest_node_fast` (SpatialGrid of road nodes, built once at startup), A* heuristic cache, edge count cached. Real Lahore timings: short trip 0.2 s; ~17 km cross-city trip ~7 s for all three routes (own A* 1.1 s, networkx 0.6 s, safest 1.8 s, recommended 2.9 s).
  - Checks: own A* == networkx distance on all real trips; recommended A* == Dijkstra optimum on 100 random pairs; `places_along` == brute force; preferences endpoints; real `app.db` untouched.
- **Trip planner UI** (`/planner`, build + lint pass, screenshot-checked with a REAL Lahore route + FAKE places, NOT yet tested against the running backend): MapLibre map with OpenFreeMap dark tiles, 3D buildings, tilt + fly-in, draggable A/B pins, click-to-set, Geoapify search box, landmark quick picks, "My location", per-trip place chips + "Save as default", 3 glowing route lines (click a line or card to select), route cards (time, km, exposure vs shortest, hazards, places), "On the way" place list (click to fly there), hazard markers, save route, air/weather box with Open-Meteo + CAMS credit, DSA details. `/preferences` page.
  - Fixed: MapLibre v6 worker did not load in the Vite build (`setWorkerUrl` + `?worker&url`, `worker.format: 'es'`); map was 0 px tall because `maplibre-gl.css` beats Tailwind v4 layered classes (inline style).

- **Saved routes page** (`/saved`, 2026-12-17; build passes, screenshot-checked with FAKE saved routes, NOT yet tested against the running backend): overview map of all saved trips (`SavedMap.jsx`: A/B dots + curved dashed arcs in the route colour, hover a card to highlight its trip, click an arc to jump to its card), filter tabs with counts (All / Shortest / Safest / Recommended; old `healthiest` counts as Safest), search by name, sort (newest, oldest, shortest, longest), cards with A -> B, distance, estimated time, age, "Show on map" and a two-step Delete, loading skeletons and an empty state.
  - "Show on map" opens `/planner` with A and B filled in and searches automatically with today's hazards/weather/air, then selects the saved route type (checked in the test copy: correct coordinates, saved type selected, router state cleared so a refresh does not search again).
  - MapLibre setup moved to `src/lib/maplibre.js` (worker URL set once for every map).

- **Hazard reports page** (`/hazards`, 2026-12-17; build passes, screenshot-checked with FAKE hazards at 1440 and 390 px, backend flow tested offline): tilted 3D map (`HazardMap.jsx`) with a heatmap glow + a pulsing marker per report (colour/icon per kind, dashed ring = yours), click the map (or "Use my location") to drop a draggable "New report" pin, report form (7 kinds with how long each lasts, optional note up to 200 chars), stats (active now / yours), filter chips with counts (All / Mine / per kind), cards (time ago, time left, distance from centre; click to fly there), "Road is clear, remove" with confirm on your own reports, refresh every minute. Only points inside Lahore can be reported.
- **Preferences: more place kinds + "Most chosen"** (2026-12-17): 16 kinds in 4 groups (Food & drink, Outdoors & sport, Culture, Practical). New: restaurants, sports & stadiums, gyms, family fun, libraries, petrol stations, pharmacies, hospitals (all Geoapify keys verified in their docs). `/api/place-categories` now also returns `group`, `chosen_by` and `share` (% of users with saved preferences); the page shows the top 4 with bars. Icons on the planner chips too. Default for new users: restaurants, cafes, parks.
- **Logo** (2026-12-17): route from a start dot to a destination pin with a faint orbit ring, purple gradient tile. `LogoMark` in `Layout.jsx` (header, footer, auth pages), `public/favicon.svg` (tab icon + loading screen).
- **Professional OTP email** (2026-12-17): branded HTML email (header with logo, greeting by first name, big spaced code box, expiry, "keep it private", "if this wasn't you") plus a plain-text version for simple email apps; Date + Message-ID headers. Built by `build_otp_email()` so it can be previewed/tested without sending. The user's name is HTML-escaped.
- **New look** (2026-12-17; screenshot-checked in both themes with fake data): emerald colour scheme, light/dark toggle (sun/moon button in the header, remembered), all emojis replaced by Lucide icons (the AI is told not to use emojis either), glowing orb + wave dots for the assistant, fan-out cards for "places on the way", emerald sign-up email.
- **Trip assistant** (2026-12-17; backend tested offline with a FAKE DeepSeek, screenshot-checked with a fake reply; NOT yet tried with the real key, to save the user's credit): ✨ button on the planner opens a chat panel with suggested prompts ("Safest way from Liberty Market to Badshahi Mosque", "...past a good cafe", "Fastest route...", "Is the air OK...", "Any hazards near..."; plus "Plan my A → B trip past a park" when A and B are set). The model calls our tools (search place, plan routes with our A*, conditions, hazards); the planned route appears on the map with A/B filled in and can be saved. Shows the tool steps, a "thinking" timer, friendly errors with "Try again", and keeps the chat for the browser session. Startup log line checks the key for free.
  - Refactor: the route search moved from the `/api/route` handler into `build_routes()` (shared with the assistant). All earlier checks still pass.
  - Offline test: **73/73 pass** (24 new assistant checks: tool loop, route from our A*, ids answered, compact results, caps, forged roles refused, Lahore-only, errors, rate limit, no key).
- **Profile page** (`/profile`, 2026-12-17; build passes, screenshot-checked with FAKE data, backend tested offline): identity card (initials avatar with a spinning gradient ring, email verified, member since), stats (saved routes, km saved, active hazard reports, favourite place types; each links to its page), saved routes by type bars, places you like, change name, change password (needs the current one; logs out other devices, this one stays logged in), log out of all devices, delete account (password + type DELETE; removes the user's routes, hazards and preferences too). Wrong current passwords count towards the same 5-try lock as login.
- Offline test after the profile work: **49/49 pass** (new: profile stats, rename, password rules, wrong current password, old token dead after change, login with new password, delete account removes all data, lockout after 5 wrong passwords).
- Offline test (`test_trip.py`, throwaway DB): **35/35 pass** (new: categories + counts, new kinds map back from Geoapify, email parts + escaping, hazard report/list/mine/remove, unknown kind rejected).

## Time complexity summary (DSA)
| Structure / algorithm | Where | Time | Space |
|---|---|---|---|
| `MinHeap` push / pop | `dsa.py` | `O(log N)` | `O(N)` |
| `astar_route` | `dsa.py` | `O((V + E) log V)` | `O(V)` |
| `LRUCache` get / put | `dsa.py` | `O(1)` | `O(capacity)` |
| `SlidingWindowLimiter.hit` | `dsa.py` | `O(1)` amortized | `O(keys * limit)` |
| `SpatialGrid` insert / query_radius | `dsa.py` | `O(1)` / `O(c + k + m log m)` | `O(N)` |
| `nearest_node` | `dsa.py` | `O(V)` | `O(1)` |
| `node_grid` (build) / `nearest_node_fast` | `dsa.py` | `O(V)` once / `O(c + k)` | `O(V)` |
| `PlaceLookup` build / `near` | `places.py` | `O(P * (c + k))` / `O(1)` | `O(nodes near places)` |
| `places_along` | `places.py` | `O(R + P * (c + k))` | `O(R)` |
| Saved routes filter + search + sort | `SavedRoutes.jsx` | `O(n log n)`, n <= 20 | `O(n)` |
| "Most chosen" counts | `place_categories` | `O(U * k)`, U users, k kinds | `O(k)` |
| Hazard filter counts + sort | `Hazards.jsx` | `O(n log n)`, n <= 200 | `O(n)` |
| `compute_routes` (all 3 routes) | `main.py` | up to 5 A* runs: `O((V + E) log V)` each | `O(V)` |
| `HazardLookup.edge` (memoised) | `main.py` | `O(c + k)` first time, `O(1)` after | `O(edges seen)` |

## Active Troubleshooting
- **Not yet tested against the running backend:** the new planner and preferences (Geoapify key confirmed working on 2026-12-17). Restart uvicorn after adding `GEOAPIFY_API_KEY` (it does not reload `.env`).
- **Server start takes ~10 s in the background** to load `lahore_drive.pkl` and build the node grid; the first route search waits for it.
- **Long cross-city trips take ~7 s** (pure-Python A* x 4-5 runs on 116k nodes). The UI shows a seconds counter. Possible later speed-up: skip the networkx comparison or run it only on request.
- **Headless Firefox screenshots show WebGL (globe, map) as blank.** Screenshot tool limit; copying the canvas to an image shows them drawn.
- Walk mode: no pre-built walk map, so the planner is drive-only for now.

## Next steps (in this order)
1. ~~Geoapify key~~ DONE 2026-12-17: the user confirmed the key works (search + places).
2. User: send the real header and sidebar references (the ones sent were the footer image).
3. User: test Saved routes, Hazard reports, Preferences, and the new email (only if SMTP is set up; otherwise the code is printed in the uvicorn terminal as before).
4. User: test the Profile page (rename, change password, and delete only a throwaway account).
4b. User: test the Trip assistant with the real DeepSeek key (a few messages; check the `[AI]` startup line first).
5. Fix what testing finds, update README/demo notes, commit + push.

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
- Real UI for hazards: markers on the map, click the map to report, colours by kind.
- LLM chat agent + MCP tools (stretch, cut first).
- Docker/Podman Compose, deployment.
- Automated test suite (turn the offline checks into `unittest` files), README, architecture diagram, demo script.
- Optional: "best time to leave" using the Open-Meteo hourly AQI forecast.
