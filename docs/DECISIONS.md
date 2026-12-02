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

## Rejected or avoided (do not re-suggest)
- **Next.js:** adds many new concepts, and SSR is not needed here. React + Vite is simpler.
- **Python 3.14 (system) for the project:** too new. `osmnx` and its dependencies may lag. Use the 3.12 venv.
- **Flatpak VSCodium:** its sandbox could not run the venv/Node (invalid interpreter, `TERM=dumb`, broken terminal profile). Switched to native RPM.
- **Running with the editor play button or `python main.py`:** it used the system Python and failed on `import bcrypt`. Use uvicorn in the venv.
- **Plain-text OTPs or passwords:** rejected. Store hashes.
- **Letting an email failure crash registration:** replaced with printing the error and OTP to the terminal.
- **Creating the DB table only at server startup:** broke when `app.db` was deleted. Create it in `db()` instead.
- **Microservices, Kubernetes, queues, sharding:** overkill at this scale.
- **Swagger-only testing:** the user wanted real pages (landing, login, signup, dashboard).
- **Postponed, not rejected:** real-email OTP testing (the user said it can wait).