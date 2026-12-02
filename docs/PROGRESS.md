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

## Active Troubleshooting
None right now. Features 2–6 pass `oxlint` (0 errors), `vite build` (65 modules), and mocked backend `TestClient` tests; ready for live browser verification on `/dashboard`.

## Next steps
1. Verify Features 2–6 on `/dashboard` in the browser (pick start & destination in Lahore, click **Find routes**, compare Shortest vs Healthiest & DSA stats, save/load/delete a route), then `git status` -> `git add .` -> commit -> `git push`.
2. Stretch / later: crowd hazard reports, LLM chat agent + MCP tools, Docker/Podman Compose, deployment, rate limiting, test suite + README + architecture diagram.
6. Whenever the user chooses: test real email OTP (plus-addressing like `name+t1@gmail.com` reaches one inbox).