# PRD: TripPlanner

## Goal
**Redefined 2026-12-17 (rebuild, see `DECISIONS.md`):** a trip planner for Lahore with three routes: shortest, shortest + safest (avoids hazard reports, bad weather, poor air, risky roads), and recommended (passes near places the user likes). The dashboard after login shows a spinning 3D globe; only Lahore, Pakistan is available for now. The sections below describe the OLD app and will be rewritten.

Old goal: help people choose healthier routes by combining live weather and air quality with route planning. Built as a DSA semester project (due 2026-12-18, confirmed by the user on 2026-12-17). Topic and language were open, but it must be a scalable full application.

## Target user
People planning trips who care about air-quality and weather exposure (matches the landing page copy in `frontend/src/App.jsx`: "choose healthier, safer ways to get around" with air quality and weather in mind).

## Teacher-mandated features
Authentication, signup, email OTP, login, dashboard page. (Deadline was 2pm on 2026-11-12.)

## Status

| Feature | Status |
|---|---|
| Signup, email OTP verify, resend OTP, login, JWT auth, protected dashboard | Done. Tested with FAKE emails only. Real-email test postponed by the user. |
| Landing page, navbar, polished auth pages | Done |
| Weather + air quality endpoint `GET /api/conditions` | Done. Backend works. |
| "Current conditions" card on dashboard | Done (verified in browser) |
| Map UI (Leaflet): click start and destination | Code written (`RouteMap` on `/dashboard`, Pakistan cities), pending browser verification |
| Road graph + basic routing (OSMnx + NetworkX, one small area) | Code written (`GET /api/route`, max 12 km span), pending live browser verification |
| Own A* with a binary heap, compared to the library | Code written (`backend/dsa.py`: `MinHeap`, `astar_route` vs `nx.astar_path`), unit-tested |
| Exposure-weighted routes (cost = distance x risk from air/weather) | Code written (`healthiest` vs `shortest` in `GET /api/route`), unit-tested |
| Caching (own LRU), saved routes per user, DB indexes | Code written (`LRUCache` + `saved_routes` + `idx_saved_routes_user`), unit-tested |
| Crowd hazard reports | Backend code written + offline-tested (`/api/hazards*`, own `SpatialGrid`, avoided by the healthiest route). Placeholder UI card. |
| Forgot password (email code) | Backend code written + offline-tested (`/api/forgot-password`, `/api/reset-password`). Placeholder `/forgot` page. |
| LLM chat agent + MCP tools | Not started (stretch, built last) |
| Docker Compose, deployment, rate limiting | Not started |
| Tests, README, architecture diagram, demo script | Not started |

## Agreed build order
1 weather/air -> 2 map -> 3 routing -> 4 own A* -> 5 exposure-weighted routes -> 6 caching + saved data -> 7 crowd reports (stretch) -> 8 LLM agent + MCP (stretch) -> 9 Docker/deploy/rate limiting -> 10 polish. If time runs short, cut 8 then 7.

## Out of scope (decided to skip for now)
- Microservices, Kubernetes, message queues, sharding
- Next.js / server-side rendering
- Postgres for now (SQLite first; container later)
- Real-email OTP testing (postponed)
- Native mobile app

## Constraints
- Deadline: 16 December 2026
- Use a SMALL area for the road graph (big cities load slowly)
- Open-Meteo is free with no key. Attribution to Open-Meteo and CAMS is required.