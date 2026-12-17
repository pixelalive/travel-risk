# AGENTS.md: TripPlanner

## Read first, update after
- Before ANY change, read `docs/PROGRESS.md` and `docs/SCHEMA.md`. Skim `docs/DECISIONS.md` so you don't re-suggest rejected options.
- After finishing a task or fixing a bug, update `docs/PROGRESS.md` (move items to Completed, rewrite Active Troubleshooting).
- Whenever you make or reject an architectural/library choice, add it to `docs/DECISIONS.md`.
- Anything marked `[VERIFY IN CODEBASE]` was NOT confirmed. Check the real files first.

## Project
TripPlanner: a web app to plan routes using live weather and air quality. It is a university DSA semester project due end of December 2026. Language and topic were open, but it must be a scalable, full application. See `docs/PRD.md`.

## Stack (details in `docs/TECH_STACK.md`)
Python 3.12 + FastAPI + SQLite (backend), React + Vite (frontend), JWT auth with email OTP.

## Environment
- Fedora Linux, zsh with Starship prompt, VSCodium (native RPM install).
- `ls` is aliased to a tool that errors on paths (`--icons` error). Use `command ls`.
- Project venv: `trip-planner/venv` (Python 3.12). The system Python is 3.14. NEVER use it for this project.
- Backend (venv active, from `trip-planner/backend`): `uvicorn main:app --reload`
- Frontend (from `trip-planner/frontend`): `npm run dev` -> http://localhost:5173
- Never run `python main.py` directly. Uvicorn does not auto-reload on `.env` changes, so restart it.

## Strict rules
1. Never print, commit, or hardcode secrets. `.env`, `app.db`, `venv/`, `node_modules/` stay out of Git.
2. SQL must be parameterized (`?` placeholders). Passwords use bcrypt. OTP codes are stored hashed.
3. Keep scope tight. Do not add frameworks or dependencies without asking and logging in `DECISIONS.md`.
4. Do not suggest anything listed as rejected in `docs/DECISIONS.md`.
5. Show Open-Meteo and CAMS attribution wherever their data is displayed.
6. DSA focus: later implement A* with our own binary heap and our own LRU cache. Document time complexity in comments and in `PROGRESS.md`.
7. Work in small steps. After each working step, suggest `git add .`, a commit, and `git push`. Check `git status` first.
8. Verify before assuming. Read the actual file or run the command instead of guessing.

## Environment Variables & Secrets
- NEVER read, inspect, print, or modify `.env` or `.env.*` files (except `.env.example`).
- NEVER run shell commands that dump environment variables (`env`, `printenv`, `echo $VAR`, or Python one-liners inspecting `os.environ`).
- When adding, renaming, or removing environment variables, update `.env.example` with safe placeholder values and document the variable names in `docs/SCHEMA.md`, then tell me to update my local `.env` manually.
- Verify that `.env` and `.env.*` (excluding `.env.example`) remain listed in `.gitignore` before staging or committing any changes.

## How to talk to the user (standing preferences)
- Beginner-friendly. Explain jargon simply.
- For EVERY terminal command, explain what each word and flag does.
- Give exact, copy-pasteable steps, one stage at a time, and name the file and location for each edit.
- The user tests through the browser and Swagger (`http://127.0.0.1:8000/docs`).

## Auto-included state
@[Progress](docs/PROGRESS.md)
@[Schema](docs/SCHEMA.md)