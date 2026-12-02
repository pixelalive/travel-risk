# Progress

## Completed
- Dev environment on Fedora: Git, Python 3.12 venv, Node 22, SSH key, GitHub repo, native VSCodium
- Day 1 hello world on both sides, pushed to GitHub
- Backend auth: register, OTP (hashed, 10-min expiry, Gmail SMTP with terminal fallback), verify, resend, login, `/me`, JWT
- Self-healing DB: `db()` creates the table on every connection (fixed "no such table: users" crash after `app.db` was deleted while the server ran)
- Email-send failures no longer crash registration (printed to terminal instead)
- Frontend: landing page, navbar (changes with login state), signup, verify, login, protected dashboard, route guards
- Backend `GET /api/conditions` (async httpx + `asyncio.gather`, 10-min dict cache) works, confirmed by the user
- Auth tested with fake emails only. Real-email test postponed.

## Active Troubleshooting (CRITICAL)
**Symptom:** After updating `frontend/src/App.jsx` and `frontend/src/index.css` with the new `Conditions` card, the browser did not show it on `/dashboard` ("updated frontend isn't showing up"). The user also hit `ModuleNotFoundError: No module named 'bcrypt'` when starting the backend.

**Files:** `frontend/src/App.jsx` (`Conditions` at line 343, `Dashboard` at line 433, `<Conditions />` at line 450), `frontend/src/index.css`, `backend/main.py` (`/api/conditions`, `BASE_DIR`).

**Verified in codebase:**
- `frontend/src/App.jsx` line 1 is `import { createContext, useContext, useEffect, useState } from "react";` (no missing React imports).
- `grep -n` shows `function Conditions`, `function Dashboard`, and `<Conditions />` exactly once each.
- `grep -c "aqi-badge" frontend/src/index.css` returns `1` (all `.wide`, `.cond-*`, `.aqi-*`, `.source` styles exist).
- `frontend/src/main.jsx` imports `./index.css` and `App` from `./App.jsx`.
- `npm run lint` (`oxlint`) passes with 0 errors (3 warnings); `npm run build` (`vite build`) passes (23 modules).
- `curl -s http://localhost:5173/src/App.jsx | grep -c "Current conditions"` previously returned 1.
- `backend/main.py` `/api/hello`, auth registration/login checks, and `/api/conditions` (mocked Open-Meteo in `TestClient`) pass when run with `travel-risk/venv` Python 3.12.
- **Root cause & fix applied:**
  1. When the backend is not running (e.g. `uvicorn` failed on `import bcrypt` under system Python 3.14 instead of `venv`), `AuthProvider` (`App.jsx`) fails `GET /api/me`, removes `localStorage.token`, sets `user` to `null`, and `<Protected>` redirects `/dashboard` to `/login` so `<Conditions />` is never reached.
  2. In `backend/main.py`, `load_dotenv()` and `sqlite3.connect("app.db")` used CWD-relative paths, so starting `uvicorn backend.main:app` from `travel-risk/` instead of `travel-risk/backend/` silently opened an empty `travel-risk/app.db` (0 users) and skipped `backend/.env`, causing `401` on `/api/me` and `/api/login`. Fixed by anchoring both to `BASE_DIR = Path(__file__).resolve().parent`.

**Still to check on your machine (live host & browser):**
- Ensure backend is running from `travel-risk/venv` (`source venv/bin/activate` first, or `./venv/bin/uvicorn`).
- Check `ss -ltnp | grep -E ':517[0-9]'` on the host to ensure no second stray Vite server is running.
- Open `http://localhost:5173/dashboard` in a private browser window after logging in (note: `localhost:5173` and `127.0.0.1:5173` have separate `localStorage` tokens), and check F12 Console + Network (`conditions?lat=...`).

**Note:** the `!` in the Starship prompt only means uncommitted Git changes. It is not an error.

## Next steps
1. Verify `/dashboard` renders the `Current conditions` card in the browser, then `git status` -> `git add .` -> commit -> `git push` (Day 2 auth/dashboard/login work `7a08674b` is already pushed on `origin/main`; Feature 1 `/api/conditions` + `Conditions` card + `AGENTS.md` + `docs/` are uncommitted, with `frontend/src/App.jsx` currently partially staged).
2. Feature 2: Leaflet map on the dashboard, click start and destination.
3. Feature 3: OSMnx + NetworkX road graph (small area) and a basic route.
4. Feature 4: own A* with a binary heap; record time complexity.
5. Later: exposure-weighted routes, own LRU cache, saved routes, Docker, deploy.
6. Whenever the user chooses: test real email OTP (plus-addressing like `name+t1@gmail.com` reaches one inbox).