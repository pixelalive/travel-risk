# Tech Stack

## Environment
- Fedora 44 (KDE Plasma Desktop Edition), zsh + Starship
- Editor: VSCodium, native RPM install (Flatpak version abandoned)
- Python 3.12.16 in venv; system Python 3.14.10 (do not use)
- Node v22.23.1, npm (via dnf); Podman installed (for later containers)
- Git + SSH key; GitHub repo `pixelalive/trip-planner`

## Backend (`backend/`)
| Item | Detail |
|---|---|
| Framework | FastAPI 0.162.5 |
| Server | uvicorn[standard] |
| HTTP client | httpx (async, used for Open-Meteo) |
| Config | python-dotenv (`.env`) |
| Password hashing | bcrypt (used directly) |
| Tokens | PyJWT, HS256, 12h expiry |
| Validation | pydantic with `EmailStr` (`pydantic[email]`) |
| Email | stdlib `smtplib` over Gmail SMTP_SSL port 465 with an app password |
| Database | SQLite via stdlib `sqlite3` (file `app.db`), raw parameterized SQL |
| Routing & DSA | `osmnx` 2.2.0, `networkx` 3.7, plus custom `MinHeap`, `LRUCache`, `astar_route`, `nearest_node` in `backend/dsa.py` |
| Planned, not installed | sqlalchemy/psycopg2 only if Postgres is adopted; anthropic + mcp (agent) |

`backend/requirements.txt` was created with `pip freeze` and matches the current venv (includes `bcrypt==5.0.0`, `PyJWT==2.15.1`, `email-validator==2.3.0`, and `httpx==0.28.1`).

## Frontend (`frontend/`)
- React 19.3.1 + Vite 8.3.8 (`package.json` specifies `^19.3.1` and `^8.3.6`; `create-vite`). Linter chosen: Oxlint 1.93.0.
- react-router-dom 7.18.5, leaflet 1.9.4 + react-leaflet 5.0.0 (used in `RouteMap` on `/dashboard`)
- Plain CSS in `src/index.css` (CSS variables). No Tailwind or UI framework.
- Token stored in `localStorage` key `token`. API base `http://127.0.0.1:8000/api`.

## Folder structure
```
trip-planner/
  AGENTS.md
  docs/                  (PRD, TECH_STACK, SCHEMA, PROGRESS, DECISIONS)
  backend/
    main.py              (ALL endpoints, db, auth + password reset, conditions, route, saved_routes, hazards)
    dsa.py               (MinHeap, LRUCache, SlidingWindowLimiter, SpatialGrid, astar_route, nearest_node, haversine_m)
    prepare_graphs.py    (one-time city road-map download -> graphs/)
    graphs/              (pre-downloaded city graphs *.pkl, gitignored)
    cache/               (osmnx Overpass response cache, gitignored)
    .env                 (secrets, gitignored)
    app.db               (SQLite, gitignored)
    requirements.txt
  frontend/
    src/App.jsx          (ALL pages and components)
    src/index.css
    src/main.jsx         (imports StrictMode, createRoot, ./index.css, and App from ./App.jsx)
    package.json
  venv/                  (gitignored)
  .gitignore             (root ignores venv/, node_modules/, .env, __pycache__/, app.db; frontend/.gitignore ignores node_modules, dist, dist-ssr, *.local)
```

## Conventions
- Backend: DB-only endpoints are sync; endpoints calling external APIs are `async`. Errors via `HTTPException` (400, 401, 403, 409, 422, 502).
- Each `db()` call opens a connection and runs `CREATE TABLE IF NOT EXISTS`. Close connections after use.
- Frontend: function components + hooks. A single `api()` helper adds the Bearer token. `AuthProvider` context with `Protected` and `GuestOnly` route guards.
- Show the user-facing error from `detail` in API errors.

## Anti-patterns (avoid)
- Running the app with the system Python or `python main.py` or an editor play button
- String-formatted SQL; plain-text passwords or OTPs
- Committing `.env` or `app.db`; deleting `app.db` casually (the server recreates it)
- Adding Next.js, Postgres, microservices, or other heavy infra now
- Using `~` in editor path fields (use full `/home/muqadas/...` paths)
- Displaying weather/air data without attribution