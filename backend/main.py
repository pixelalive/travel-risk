import asyncio
import hashlib
import hmac
import html
import math
import os
import pickle
import secrets
import smtplib
import sqlite3
import threading
import time
from contextlib import asynccontextmanager, contextmanager
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from email.utils import formatdate, make_msgid
from pathlib import Path
from typing import Literal

import bcrypt
import httpx
import jwt
import networkx as nx
import osmnx as ox
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, EmailStr, Field

try:
    from backend.dsa import (LRUCache, SlidingWindowLimiter, SpatialGrid, astar_route, haversine_m,
                             nearest_node_fast, node_grid)
except ImportError:
    from dsa import (LRUCache, SlidingWindowLimiter, SpatialGrid, astar_route, haversine_m,
                     nearest_node_fast, node_grid)

try:
    from backend import assistant as assistantmod
    from backend import places as placesmod
except ImportError:
    import assistant as assistantmod
    import places as placesmod

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")

# A weak or missing secret would let anyone forge login tokens, so refuse to start.
SECRET = os.getenv("JWT_SECRET", "")
if len(SECRET) < 32:
    raise RuntimeError(
        "JWT_SECRET in backend/.env is missing or shorter than 32 characters. "
        "Generate one with:  python -c \"import secrets; print(secrets.token_urlsafe(48))\""
    )
SMTP_USER = os.getenv("SMTP_USER", "").strip()
SMTP_PASS = os.getenv("SMTP_PASS", "").replace(" ", "")  # Gmail shows app passwords with spaces
EMAIL_ENABLED = bool(SMTP_USER and SMTP_PASS)

# ---------- Auth security settings ----------
TOKEN_HOURS = 12
JWT_ISSUER = "tripplanner"
OTP_TTL_SECONDS = 600             # a code works for 10 minutes
OTP_MAX_ATTEMPTS = 5              # wrong guesses before the code is destroyed
OTP_RESEND_COOLDOWN = 60          # seconds between two code emails
LOGIN_MAX_FAILS = 5               # wrong passwords before a temporary lock
LOGIN_LOCK_SECONDS = 15 * 60
PASSWORD_MIN_CHARS = 8
PASSWORD_MAX_BYTES = 72           # bcrypt only accepts 72 bytes (bcrypt 5 raises above that)

_ip_limiter = SlidingWindowLimiter(limit=30, window_seconds=300)      # auth calls per IP per 5 min
_email_limiter = SlidingWindowLimiter(limit=5, window_seconds=3600)   # code emails per address per hour
# /api/route: every request is CPU work, and a cache miss also downloads from the
# shared public Overpass server, which can block our IP if we send too much.
_route_limiter = SlidingWindowLimiter(limit=20, window_seconds=300)     # route requests per IP per 5 min
_download_limiter = SlidingWindowLimiter(limit=5, window_seconds=900)   # NEW-area downloads per IP per 15 min
_geocode_limiter = SlidingWindowLimiter(limit=60, window_seconds=300)   # place searches per IP per 5 min

# Used so a login for a non-existent email takes as long as a real one
# (otherwise response time would reveal which emails have accounts).
_DUMMY_HASH = bcrypt.hashpw(secrets.token_bytes(16), bcrypt.gensalt())


@asynccontextmanager
async def lifespan(_app):
    if EMAIL_ENABLED:
        user, _, domain = SMTP_USER.partition("@")
        masked = f"{user[:2]}***@{domain}"  # don't show the full address in logs/screenshots
        print(f"[EMAIL] Gmail is set up: sign-up and password-reset codes will be emailed from {masked} (nothing is sent now)")
    else:
        print("[EMAIL] SMTP_USER/SMTP_PASS not set: DEV MODE, codes are printed here instead of emailed")
    start_prebuilt_loading()  # load pre-downloaded city maps in the background
    ai_check = asyncio.create_task(_log_ai_check())  # free "list models" request; doesn't delay startup
    yield
    ai_check.cancel()


async def _log_ai_check():
    print(await assistantmod.check_key())


app = FastAPI(lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")  # browser must not guess file types
    response.headers.setdefault("X-Frame-Options", "DENY")            # no embedding in other sites (clickjacking)
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    if request.url.path.startswith("/api/"):
        response.headers.setdefault("Cache-Control", "no-store")      # never cache tokens/user data
    return response


USER_COLUMNS = {
    # name: SQL type, added to old databases by db() if missing
    "otp_attempts": "INTEGER NOT NULL DEFAULT 0",
    "otp_sent_at": "REAL",
    "failed_logins": "INTEGER NOT NULL DEFAULT 0",
    "locked_until": "REAL",
    "token_version": "INTEGER NOT NULL DEFAULT 0",
    "created_at": "REAL",
}


def db():
    conn = sqlite3.connect(BASE_DIR / "app.db", timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute(
        """CREATE TABLE IF NOT EXISTS users(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            verified INTEGER DEFAULT 0,
            otp_hash TEXT,
            otp_expires REAL
        )"""
    )
    # Small migration: add the security columns to databases made before them.
    existing = {row["name"] for row in conn.execute("PRAGMA table_info(users)")}
    for col, sql_type in USER_COLUMNS.items():
        if col not in existing:
            conn.execute(f"ALTER TABLE users ADD COLUMN {col} {sql_type}")  # names come from our dict, not users
    conn.execute(
        """CREATE TABLE IF NOT EXISTS saved_routes(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            name TEXT NOT NULL,
            mode TEXT NOT NULL,
            strategy TEXT NOT NULL,
            start_lat REAL NOT NULL,
            start_lon REAL NOT NULL,
            dest_lat REAL NOT NULL,
            dest_lon REAL NOT NULL,
            distance_m REAL NOT NULL,
            exposure_score REAL NOT NULL,
            created_at REAL NOT NULL
        )"""
    )
    conn.execute(
        "CREATE INDEX IF NOT EXISTS idx_saved_routes_user ON saved_routes(user_id, created_at DESC)"
    )
    conn.execute(
        """CREATE TABLE IF NOT EXISTS hazard_reports(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            kind TEXT NOT NULL,
            note TEXT NOT NULL DEFAULT '',
            lat REAL NOT NULL,
            lon REAL NOT NULL,
            created_at REAL NOT NULL,
            expires_at REAL NOT NULL
        )"""
    )
    # lat/lon index: fast "reports inside this box" queries; expires index: fast cleanup;
    # user index: fast "my reports".
    conn.execute("CREATE INDEX IF NOT EXISTS idx_hazards_lat_lon ON hazard_reports(lat, lon)")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_hazards_expires ON hazard_reports(expires_at)")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_hazards_user ON hazard_reports(user_id, created_at DESC)")
    # One row per user: favourite place kinds for the recommended route (comma-separated keys).
    conn.execute(
        """CREATE TABLE IF NOT EXISTS user_preferences(
            user_id INTEGER PRIMARY KEY,
            categories TEXT NOT NULL DEFAULT '',
            updated_at REAL NOT NULL
        )"""
    )
    conn.commit()
    return conn


@contextmanager
def get_db():
    """`with get_db() as conn:` always closes the connection, even after an error."""
    conn = db()
    try:
        yield conn
    finally:
        conn.close()


class RegisterIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    email: EmailStr
    password: str = Field(max_length=200)


class VerifyIn(BaseModel):
    email: EmailStr
    otp: str = Field(max_length=12)


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(max_length=200)


class EmailIn(BaseModel):
    email: EmailStr


class ResetPasswordIn(BaseModel):
    email: EmailStr
    otp: str = Field(max_length=12)
    new_password: str = Field(max_length=200)


class ProfileIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)


class ChangePasswordIn(BaseModel):
    current_password: str = Field(max_length=200)
    new_password: str = Field(max_length=200)


class DeleteAccountIn(BaseModel):
    password: str = Field(max_length=200)


class ChatMessageIn(BaseModel):
    role: Literal["user", "assistant"]  # the client can't send "system" or forged "tool" messages
    content: str = Field(min_length=1, max_length=2000)


class PointIn(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)
    label: str = Field(default="", max_length=120)


class AssistantContextIn(BaseModel):
    start: PointIn | None = None
    dest: PointIn | None = None
    categories: list[str] = Field(default_factory=list, max_length=20)


class AssistantIn(BaseModel):
    messages: list[ChatMessageIn] = Field(min_length=1, max_length=40)
    context: AssistantContextIn = Field(default_factory=AssistantContextIn)


class HazardIn(BaseModel):
    kind: str = Field(max_length=30)
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)
    note: str = Field(default="", max_length=200)


class PreferencesIn(BaseModel):
    categories: list[str] = Field(default_factory=list, max_length=20)


class SavedRouteIn(BaseModel):
    name: str = Field(max_length=200)
    mode: str
    strategy: str
    start_lat: float = Field(ge=-90, le=90)
    start_lon: float = Field(ge=-180, le=180)
    dest_lat: float = Field(ge=-90, le=90)
    dest_lon: float = Field(ge=-180, le=180)
    distance_m: float = Field(ge=0, le=1_000_000)
    exposure_score: float = Field(ge=0, le=100_000_000)


# ---------- Auth helpers ----------
def client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def limit_ip(request: Request) -> None:
    wait = _ip_limiter.hit(client_ip(request))
    if wait:
        raise HTTPException(429, f"Too many requests. Please wait {math.ceil(wait / 60)} minute(s) and try again.")


OTP_PURPOSES = {
    # purpose: (email subject, what the email says the code is for)
    "verify": ("Your TripPlanner verification code", "verification code"),
    "reset": ("Your TripPlanner password reset code", "password reset code"),
}
# Wording per purpose: (heading, intro line, "if this wasn't you" line)
OTP_COPY = {
    "verify": (
        "Confirm your email address",
        "Welcome to TripPlanner! Use this code to finish creating your account.",
        "If you didn't sign up for TripPlanner, you can safely ignore this email. No account will be created.",
    ),
    "reset": (
        "Reset your password",
        "We received a request to reset the password for your TripPlanner account. Use this code to choose a new one.",
        "If you didn't ask to reset your password, you can ignore this email. Your password will not change.",
    ),
}


def otp_digest(email: str, code: str, purpose: str = "verify") -> str:
    """HMAC-SHA256 keyed with the server secret. A plain SHA-256 of a 6-digit
    code could be reversed by trying all 1,000,000 codes if app.db leaked.
    The purpose is mixed in, so a sign-up code can never work as a reset code.
    ("verify" keeps the old format, so codes sent before this change still work.)"""
    msg = f"{email}:{code}" if purpose == "verify" else f"{purpose}:{email}:{code}"
    return hmac.new(SECRET.encode(), msg.encode(), hashlib.sha256).hexdigest()


def check_password_rules(password: str, email: str) -> None:
    if len(password) < PASSWORD_MIN_CHARS:
        raise HTTPException(400, f"Password must be at least {PASSWORD_MIN_CHARS} characters")
    if len(password.encode()) > PASSWORD_MAX_BYTES:
        raise HTTPException(400, "Password is too long (max 72 bytes; about 72 English letters)")
    if not password.strip() or password.lower() == email:
        raise HTTPException(400, "Please choose a stronger password")


def build_otp_email(to: str, code: str, purpose: str = "verify", name: str = "") -> EmailMessage:
    """The code email: a plain-text part plus a branded HTML part (inline styles and tables,
    because many email apps ignore <style> blocks and modern CSS). The user's name is escaped."""
    subject, what = OTP_PURPOSES[purpose]
    heading, intro, not_you = OTP_COPY[purpose]
    minutes = OTP_TTL_SECONDS // 60
    first = (name or "").strip().split(" ")[0][:40]
    hello = f"Hi {first}," if first else "Hi,"

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = f"TripPlanner <{SMTP_USER}>"
    msg["To"] = to
    msg["Date"] = formatdate(localtime=True)
    msg["Message-ID"] = make_msgid(domain="tripplanner.local")
    msg.set_content(
        f"{hello}\n\n{intro}\n\n"
        f"Your {what}: {code}\n\n"
        f"This code expires in {minutes} minutes and can only be used once.\n"
        "Never share it with anyone. TripPlanner will never ask you for it.\n\n"
        f"{not_you}\n\n"
        "TripPlanner - safer, smarter trips around Lahore\n"
    )
    spaced = " ".join(code)  # easier to read: 4 8 2 9 1 3
    html_doc = f"""\
<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark"><title>{html.escape(subject)}</title></head>
<body style="margin:0;padding:0;background:#f4f3fb;font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1c1b29;">
<div style="display:none;max-height:0;overflow:hidden;">Your code is {code}. It expires in {minutes} minutes.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f3fb;padding:32px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e6e3f5;">
  <tr><td style="background:#0c0c11;padding:22px 28px;">
    <table role="presentation" cellpadding="0" cellspacing="0"><tr>
      <td style="width:30px;height:30px;border-radius:9px;background:#7c6cff;text-align:center;vertical-align:middle;color:#ffffff;font-weight:700;font-size:15px;">T</td>
      <td style="padding-left:10px;color:#ffffff;font-size:17px;font-weight:600;letter-spacing:-0.2px;">Trip<span style="color:#a497ff;">Planner</span></td>
    </tr></table>
  </td></tr>
  <tr><td style="padding:32px 28px 8px;">
    <h1 style="margin:0 0 14px;font-size:22px;line-height:1.3;color:#111018;">{html.escape(heading)}</h1>
    <p style="margin:0 0 6px;font-size:15px;line-height:1.6;">{html.escape(hello)}</p>
    <p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#3d3b52;">{html.escape(intro)}</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center"
      style="background:#f3f1ff;border:1px solid #dcd6ff;border-radius:12px;padding:22px 12px;">
      <div style="font-size:12px;letter-spacing:1.5px;text-transform:uppercase;color:#6d5cff;font-weight:600;margin-bottom:8px;">Your {html.escape(what)}</div>
      <div style="font-family:SFMono-Regular,Consolas,Menlo,monospace;font-size:34px;font-weight:700;letter-spacing:6px;color:#111018;">{spaced}</div>
      <div style="font-size:13px;color:#6b6880;margin-top:10px;">Expires in {minutes} minutes &middot; single use</div>
    </td></tr></table>
    <p style="margin:24px 0 0;font-size:13px;line-height:1.6;color:#6b6880;">
      <strong style="color:#3d3b52;">Keep this code private.</strong> TripPlanner staff will never ask you for it.</p>
    <p style="margin:12px 0 28px;font-size:13px;line-height:1.6;color:#6b6880;">{html.escape(not_you)}</p>
  </td></tr>
  <tr><td style="border-top:1px solid #eeecf6;padding:18px 28px;font-size:12px;line-height:1.6;color:#8d8aa3;">
    TripPlanner &middot; Safer, smarter trips around Lahore, Pakistan<br>
    You received this email because this address was entered on TripPlanner.
  </td></tr>
</table>
</td></tr></table>
</body></html>"""
    msg.add_alternative(html_doc, subtype="html")
    return msg


def send_otp_email(to: str, code: str, purpose: str = "verify", name: str = "") -> None:
    if not EMAIL_ENABLED:
        print(f"[DEV] Email not configured. {purpose.upper()} OTP for {to}: {code}")
        return
    msg = build_otp_email(to, code, purpose, name)
    with smtplib.SMTP_SSL("smtp.gmail.com", 465, timeout=20) as s:
        s.login(SMTP_USER, SMTP_PASS)
        s.send_message(msg)


def issue_otp(conn, user, purpose: str = "verify") -> None:
    """Create, store (hashed) and email a new code for this user row.

    Raises 429 if a code was sent less than OTP_RESEND_COOLDOWN seconds ago or
    this address already got OTP emails too often, and 503 if Gmail fails.
    """
    now = time.time()
    sent_at = user["otp_sent_at"]
    if sent_at and now - sent_at < OTP_RESEND_COOLDOWN:
        wait = math.ceil(OTP_RESEND_COOLDOWN - (now - sent_at))
        raise HTTPException(429, f"Please wait {wait} seconds before requesting another code.")
    if _email_limiter.hit(user["email"]):
        raise HTTPException(429, "Too many codes were requested for this email. Please try again in an hour.")

    code = f"{secrets.randbelow(1_000_000):06d}"
    conn.execute(
        "UPDATE users SET otp_hash=?, otp_expires=?, otp_attempts=0, otp_sent_at=? WHERE id=?",
        (otp_digest(user["email"], code, purpose), now + OTP_TTL_SECONDS, now, user["id"]),
    )
    conn.commit()
    try:
        send_otp_email(user["email"], code, purpose, user["name"])
    except (smtplib.SMTPException, OSError) as e:
        # Never print the code here: in real-email mode it must only reach the inbox.
        print(f"[EMAIL FAILED] to {user['email']}: {e!r}")
        conn.execute("UPDATE users SET otp_hash=NULL, otp_sent_at=NULL WHERE id=?", (user["id"],))
        conn.commit()
        raise HTTPException(503, "We couldn't send the verification email right now. Please try again in a minute.")


def consume_otp(conn, user, code: str, purpose: str) -> None:
    """Check a 6-digit code for this user and use it up. Raises on failure.

    Shared by /verify-otp and /reset-password. The caller has already checked
    that the user is in the right state (unverified for "verify", verified for
    "reset"). On success the code is cleared, so it works only once.
    """
    if not (len(code) == 6 and code.isdigit()):
        raise HTTPException(400, "Please enter the 6-digit code from the email")
    if not user["otp_hash"] or time.time() > user["otp_expires"]:
        raise HTTPException(400, "This code has expired or is invalid. Please request a new one.")
    # Count the attempt FIRST in one atomic UPDATE, so parallel guesses can't
    # sneak past the limit.
    cur = conn.execute(
        "UPDATE users SET otp_attempts = otp_attempts + 1 WHERE id=? AND otp_attempts < ?",
        (user["id"], OTP_MAX_ATTEMPTS),
    )
    conn.commit()
    if cur.rowcount == 0:
        raise HTTPException(429, "Too many wrong codes. Please request a new code.")

    if not hmac.compare_digest(otp_digest(user["email"], code, purpose), user["otp_hash"]):  # constant-time
        left = OTP_MAX_ATTEMPTS - (user["otp_attempts"] + 1)
        if left <= 0:
            conn.execute("UPDATE users SET otp_hash=NULL WHERE id=?", (user["id"],))
            conn.commit()
            raise HTTPException(429, "Too many wrong codes. Please request a new code.")
        raise HTTPException(400, f"Wrong code. {left} attempt{'s' if left != 1 else ''} left.")

    conn.execute("UPDATE users SET otp_hash=NULL, otp_attempts=0 WHERE id=?", (user["id"],))
    conn.commit()


def make_token(user) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user["id"]),
        "ver": user["token_version"],  # bumped on logout, which kills older tokens
        "iss": JWT_ISSUER,
        "iat": now,
        "exp": now + timedelta(hours=TOKEN_HOURS),
    }
    return jwt.encode(payload, SECRET, algorithm="HS256")


bearer = HTTPBearer()


def current_user(cred: HTTPAuthorizationCredentials = Depends(bearer)):
    try:
        payload = jwt.decode(
            cred.credentials,
            SECRET,
            algorithms=["HS256"],  # fixed list: never trust the algorithm named in the token
            issuer=JWT_ISSUER,
            options={"require": ["exp", "iat", "sub", "iss"]},
        )
        uid = int(payload["sub"])
    except (jwt.InvalidTokenError, ValueError):
        raise HTTPException(401, "Your session has expired. Please log in again.")
    with get_db() as conn:
        u = conn.execute(
            "SELECT id, name, email, verified, token_version FROM users WHERE id=?", (uid,)
        ).fetchone()
    if not u or not u["verified"] or payload.get("ver") != u["token_version"]:
        raise HTTPException(401, "Your session has expired. Please log in again.")
    return {"id": u["id"], "name": u["name"], "email": u["email"]}


@app.get("/api/hello")
def hello():
    return {"message": "Backend is alive"}


@app.post("/api/register")
def register(d: RegisterIn, request: Request):
    limit_ip(request)
    email = d.email.lower()
    name = d.name.strip()
    if not name:
        raise HTTPException(400, "Please enter your name")
    check_password_rules(d.password, email)
    pw = bcrypt.hashpw(d.password.encode(), bcrypt.gensalt()).decode()

    with get_db() as conn:
        u = conn.execute("SELECT * FROM users WHERE email=?", (email,)).fetchone()
        if u and u["verified"]:
            raise HTTPException(409, "An account with this email already exists. Please log in.")
        if u:
            # Unverified sign-up (maybe someone else typed this email): whoever proves
            # they own the inbox with the code gets the account, with THIS password.
            conn.execute("UPDATE users SET name=?, password_hash=? WHERE id=?", (name, pw, u["id"]))
        else:
            try:
                conn.execute(
                    "INSERT INTO users(name, email, password_hash, created_at) VALUES (?,?,?,?)",
                    (name, email, pw, time.time()),
                )
            except sqlite3.IntegrityError:
                raise HTTPException(409, "An account with this email already exists. Please log in.")
        conn.commit()
        u = conn.execute("SELECT * FROM users WHERE email=?", (email,)).fetchone()
        issue_otp(conn, u)
    return {"message": "Verification code sent"}


@app.post("/api/verify-otp")
def verify_otp(d: VerifyIn, request: Request):
    limit_ip(request)
    email = d.email.lower()
    with get_db() as conn:
        u = conn.execute("SELECT * FROM users WHERE email=?", (email,)).fetchone()
        if not u or u["verified"]:
            raise HTTPException(400, "This code has expired or is invalid. Please request a new one.")
        consume_otp(conn, u, d.otp.strip(), "verify")
        conn.execute(
            "UPDATE users SET verified=1, failed_logins=0, locked_until=NULL WHERE id=?",
            (u["id"],),
        )
        conn.commit()
        u = conn.execute("SELECT * FROM users WHERE id=?", (u["id"],)).fetchone()
    return {"token": make_token(u)}


@app.post("/api/resend-otp")
def resend_otp(d: EmailIn, request: Request):
    limit_ip(request)
    email = d.email.lower()
    with get_db() as conn:
        u = conn.execute("SELECT * FROM users WHERE email=?", (email,)).fetchone()
        if u and not u["verified"]:
            issue_otp(conn, u)
    return {"message": "If the account exists, a new code was sent"}


@app.post("/api/login")
def login(d: LoginIn, request: Request):
    limit_ip(request)
    email = d.email.lower()
    pw = d.password.encode()
    now = time.time()

    with get_db() as conn:
        u = conn.execute("SELECT * FROM users WHERE email=?", (email,)).fetchone()
        if u and u["locked_until"] and now < u["locked_until"]:
            mins = math.ceil((u["locked_until"] - now) / 60)
            raise HTTPException(429, f"Too many failed attempts. Please try again in {mins} minute(s).")

        # Always run bcrypt (against a dummy hash if there is no user) so timing is the same.
        stored = u["password_hash"].encode() if u else _DUMMY_HASH
        ok = bcrypt.checkpw(pw[:PASSWORD_MAX_BYTES], stored)
        ok = ok and u is not None and len(pw) <= PASSWORD_MAX_BYTES

        if not ok:
            if u:
                fails = u["failed_logins"] + 1
                if fails >= LOGIN_MAX_FAILS:
                    conn.execute(
                        "UPDATE users SET failed_logins=0, locked_until=? WHERE id=?",
                        (now + LOGIN_LOCK_SECONDS, u["id"]),
                    )
                else:
                    conn.execute("UPDATE users SET failed_logins=? WHERE id=?", (fails, u["id"]))
                conn.commit()
            raise HTTPException(401, "Wrong email or password")

        conn.execute("UPDATE users SET failed_logins=0, locked_until=NULL WHERE id=?", (u["id"],))
        conn.commit()
        if not u["verified"]:
            try:
                issue_otp(conn, u)
            except HTTPException as e:
                if e.status_code != 429:  # a recent code still works, so a cooldown is fine here
                    raise
            raise HTTPException(403, "Email not verified. Enter the code we emailed you.")
    return {"token": make_token(u)}


@app.post("/api/forgot-password")
def forgot_password(d: EmailIn, request: Request):
    """Email a 6-digit reset code to a VERIFIED account. Same reply whether or
    not the account exists, so this cannot be used to discover emails."""
    limit_ip(request)
    email = d.email.lower()
    with get_db() as conn:
        u = conn.execute("SELECT * FROM users WHERE email=?", (email,)).fetchone()
        if u and u["verified"]:
            issue_otp(conn, u, "reset")
    return {"message": "If an account exists for this email, a reset code was sent"}


@app.post("/api/reset-password")
def reset_password(d: ResetPasswordIn, request: Request):
    """Check the reset code, set the new password, log out every old session,
    and return a fresh token (the user is logged in straight away)."""
    limit_ip(request)
    email = d.email.lower()
    check_password_rules(d.new_password, email)
    with get_db() as conn:
        u = conn.execute("SELECT * FROM users WHERE email=?", (email,)).fetchone()
        if not u or not u["verified"]:
            raise HTTPException(400, "This code has expired or is invalid. Please request a new one.")
        consume_otp(conn, u, d.otp.strip(), "reset")
        pw = bcrypt.hashpw(d.new_password.encode(), bcrypt.gensalt()).decode()
        conn.execute(
            """UPDATE users SET password_hash=?, failed_logins=0, locked_until=NULL,
                                token_version = token_version + 1 WHERE id=?""",
            (pw, u["id"]),
        )
        conn.commit()
        u = conn.execute("SELECT * FROM users WHERE id=?", (u["id"],)).fetchone()
    return {"token": make_token(u)}


@app.post("/api/logout")
def logout(user=Depends(current_user)):
    """Invalidate every token of this user (all devices) by bumping token_version."""
    with get_db() as conn:
        conn.execute("UPDATE users SET token_version = token_version + 1 WHERE id=?", (user["id"],))
        conn.commit()
    return {"ok": True}


@app.get("/api/me")
def me(user=Depends(current_user)):
    return user


# ---------- Profile ----------
def check_current_password(conn, user_id: int, password: str, request: Request):
    """Re-check the password before risky account changes. Uses the same lockout as login:
    LOGIN_MAX_FAILS wrong tries lock the account for LOGIN_LOCK_SECONDS."""
    limit_ip(request)
    u = conn.execute("SELECT * FROM users WHERE id=?", (user_id,)).fetchone()
    now = time.time()
    if u["locked_until"] and now < u["locked_until"]:
        mins = math.ceil((u["locked_until"] - now) / 60)
        raise HTTPException(429, f"Too many wrong passwords. Try again in {mins} minute(s).")
    try:
        ok = bcrypt.checkpw(password.encode()[:PASSWORD_MAX_BYTES], u["password_hash"].encode())
    except ValueError:  # unreadable stored hash: treat as a wrong password, never crash
        ok = False
    if not ok:
        fails = u["failed_logins"] + 1
        if fails >= LOGIN_MAX_FAILS:
            conn.execute("UPDATE users SET failed_logins=0, locked_until=? WHERE id=?", (now + LOGIN_LOCK_SECONDS, u["id"]))
        else:
            conn.execute("UPDATE users SET failed_logins=? WHERE id=?", (fails, u["id"]))
        conn.commit()
        raise HTTPException(400, "Your current password is not correct")
    conn.execute("UPDATE users SET failed_logins=0, locked_until=NULL WHERE id=?", (u["id"],))
    return u


@app.get("/api/profile")
def get_profile(user=Depends(current_user)):
    """Account details + simple stats, all from a few indexed COUNT/SUM queries."""
    with get_db() as conn:
        u = conn.execute("SELECT created_at FROM users WHERE id=?", (user["id"],)).fetchone()
        rows = conn.execute(
            """SELECT strategy, COUNT(*) AS n, COALESCE(SUM(distance_m), 0) AS m
               FROM saved_routes WHERE user_id=? GROUP BY strategy""",
            (user["id"],),
        ).fetchall()
        active = conn.execute(
            "SELECT COUNT(*) FROM hazard_reports WHERE user_id=? AND expires_at > ?", (user["id"], time.time())
        ).fetchone()[0]
        pref = conn.execute("SELECT categories FROM user_preferences WHERE user_id=?", (user["id"],)).fetchone()
    by_type = {"shortest": 0, "safest": 0, "recommended": 0}
    for r in rows:
        key = "safest" if r["strategy"] == "healthiest" else r["strategy"]
        if key in by_type:
            by_type[key] += r["n"]
    return {
        **user,
        "member_since": u["created_at"],
        "saved_routes": sum(r["n"] for r in rows),
        "saved_by_type": by_type,
        "saved_km": round(sum(r["m"] for r in rows) / 1000, 1),
        "active_hazards": active,
        "favourite_places": placesmod.clean_categories(pref["categories"].split(",")) if pref else placesmod.DEFAULT_PREFERENCES,
    }


@app.put("/api/profile")
def update_profile(d: ProfileIn, user=Depends(current_user)):
    name = " ".join(d.name.split())  # trim and collapse spaces
    if not name:
        raise HTTPException(400, "Please enter your name")
    with get_db() as conn:
        conn.execute("UPDATE users SET name=? WHERE id=?", (name, user["id"]))
        conn.commit()
    return {**user, "name": name}


@app.post("/api/change-password")
def change_password(d: ChangePasswordIn, request: Request, user=Depends(current_user)):
    """Needs the current password. Logs out every other device (token_version + 1)
    and returns a fresh token for this one."""
    check_password_rules(d.new_password, user["email"])
    if d.new_password == d.current_password:
        raise HTTPException(400, "The new password must be different from the current one")
    with get_db() as conn:
        check_current_password(conn, user["id"], d.current_password, request)
        pw = bcrypt.hashpw(d.new_password.encode(), bcrypt.gensalt()).decode()
        conn.execute("UPDATE users SET password_hash=?, token_version = token_version + 1 WHERE id=?", (pw, user["id"]))
        conn.commit()
        u = conn.execute("SELECT * FROM users WHERE id=?", (user["id"],)).fetchone()
    return {"token": make_token(u)}


@app.delete("/api/account")
def delete_account(d: DeleteAccountIn, request: Request, user=Depends(current_user)):
    """Permanently delete the user and everything they own (one transaction)."""
    with get_db() as conn:
        check_current_password(conn, user["id"], d.password, request)
        for table in ("saved_routes", "hazard_reports", "user_preferences"):  # fixed names, not user input
            conn.execute(f"DELETE FROM {table} WHERE user_id=?", (user["id"],))
        conn.execute("DELETE FROM users WHERE id=?", (user["id"],))
        conn.commit()
    return {"ok": True}


# ---------- Weather and air quality ----------
WMO = {
    0: "Clear sky", 1: "Mainly clear", 2: "Partly cloudy", 3: "Overcast",
    45: "Fog", 48: "Freezing fog",
    51: "Light drizzle", 53: "Drizzle", 55: "Heavy drizzle",
    61: "Light rain", 63: "Rain", 65: "Heavy rain",
    71: "Light snow", 73: "Snow", 75: "Heavy snow",
    80: "Rain showers", 81: "Rain showers", 82: "Violent rain showers",
    95: "Thunderstorm", 96: "Thunderstorm with hail", 99: "Thunderstorm with hail",
}

WEATHER_URL = "https://api.open-meteo.com/v1/forecast"
AIR_URL = "https://air-quality-api.open-meteo.com/v1/air-quality"
CACHE_SECONDS = 600
# Custom O(1) LRU caches (defined in dsa.py)
_conditions_cache = LRUCache(capacity=128)
_graph_cache = LRUCache(capacity=12)

MAX_SPAN_M = 12_000.0           # trips outside a pre-built city map (live download)
MAX_SPAN_PREBUILT_M = 35_000.0  # trips fully inside a pre-built city map (e.g. all of Lahore)
DRIVE_KMH = 22.0                # rough average city driving speed in Lahore, for time estimates
WALK_KMH = 4.8
RECOMMEND_BONUSES = (0.55, 0.35, 0.15)  # how much cheaper roads next to liked places get (tried in order)
MAX_DETOUR_RATIO = 1.35         # the recommended route may be at most 35% longer than the shortest...
MIN_DETOUR_SLACK_M = 400.0      # ...or 400 m longer, whichever is more (short trips need some room)
GRAPH_BUFFER_DEG = 0.006   # ~650 m of extra roads around the two points (room for detours)
GRAPH_GRID_DEG = 0.005     # snap box edges to a ~550 m grid so nearby requests share a graph
GRAPH_CACHE_SECONDS = 1800
_graph_locks: dict = {}    # one lock per box, so the same box is never downloaded twice at once
_graph_locks_guard = threading.Lock()

# Whole-city graphs made once by prepare_graphs.py (e.g. graphs/lahore_drive.pkl).
# Loaded in a background thread at startup so uvicorn starts instantly.
GRAPH_DIR = BASE_DIR / "graphs"
_prebuilt: list[dict] = []          # each: {"city", "mode", "bbox", "graph"}
_prebuilt_ready = threading.Event()
_prebuilt_started = False
_prebuilt_guard = threading.Lock()


def start_prebuilt_loading() -> None:
    """Start the background loader once (safe to call many times)."""
    global _prebuilt_started
    with _prebuilt_guard:
        if _prebuilt_started:
            return
        _prebuilt_started = True
    threading.Thread(target=load_prebuilt_graphs, daemon=True).start()

# osmnx keeps raw Overpass answers on disk, so a server restart can reuse them.
# Anchor the folder to backend/ (it is gitignored) and fail faster than the 180 s default.
ox.settings.cache_folder = str(BASE_DIR / "cache")
ox.settings.requests_timeout = 90

ROAD_EXPOSURE = {
    "motorway": 1.6,
    "motorway_link": 1.5,
    "trunk": 1.5,
    "trunk_link": 1.4,
    "primary": 1.35,
    "primary_link": 1.3,
    "secondary": 1.2,
    "secondary_link": 1.15,
    "tertiary": 1.05,
    "unclassified": 0.95,
    "residential": 0.85,
    "living_street": 0.75,
    "pedestrian": 0.7,
    "footway": 0.7,
    "path": 0.7,
    "cycleway": 0.75,
}
# Smallest road factor any edge can get (unknown road types use 1.0).
MIN_ROAD_FACTOR = min(min(ROAD_EXPOSURE.values()), 1.0)


# ---------- Crowd hazard reports ----------
# kind: (label, extra exposure penalty, hours until the report expires)
# A road near a report costs length * (...) * (1 + penalty) in the healthiest route.
HAZARD_TYPES = {
    "smoke": ("Smoke / burning", 1.5, 6),
    "dust": ("Heavy dust", 1.0, 6),
    "flooding": ("Flooded road", 3.0, 12),
    "construction": ("Construction", 0.8, 72),
    "traffic_jam": ("Traffic jam (fumes)", 0.6, 2),
    "accident": ("Accident", 1.0, 3),
    "other": ("Other hazard", 0.5, 6),
}
HAZARD_RADIUS_M = 150          # a report affects roads within ~150 m
HAZARD_MAX_PER_ROUTE = 2000    # safety cap on reports loaded for one route search
_hazard_limiter = SlidingWindowLimiter(limit=10, window_seconds=3600)  # new reports per user per hour


def load_active_hazards(bbox: tuple) -> list[dict]:
    """Unexpired reports inside (west, south, east, north), padded by the hazard radius.

    Uses idx_hazards_lat_lon. Time: O(log N + k) for k reports in the box."""
    pad = 0.002  # ~200 m, so a report just outside the box still counts
    west, south, east, north = bbox
    with get_db() as conn:
        rows = conn.execute(
            """SELECT id, kind, lat, lon FROM hazard_reports
               WHERE lat BETWEEN ? AND ? AND lon BETWEEN ? AND ? AND expires_at > ?
               LIMIT ?""",
            (south - pad, north + pad, west - pad, east + pad, time.time(), HAZARD_MAX_PER_ROUTE),
        ).fetchall()
    return [dict(r) for r in rows]


class HazardLookup:
    """Answers "how much extra exposure does this road segment have?" during A*.

    Reports are put in our SpatialGrid once (O(H)). Each edge is checked by its
    midpoint (O(1) cells + few reports) and the answer is memoised, because A*
    and the path totals look at the same edges several times.
    Several reports at one spot do NOT stack: the edge takes the largest penalty,
    so spamming reports cannot make a road infinitely expensive.
    """

    def __init__(self, graph, hazards: list[dict]) -> None:
        self.graph = graph
        self.grid = SpatialGrid()
        for h in hazards:
            self.grid.insert(h["lat"], h["lon"], h)
        self._memo: dict = {}

    def edge(self, u, v) -> tuple[float, tuple]:
        """Return (penalty, ids of nearby reports) for edge u->v."""
        key = (u, v)
        hit = self._memo.get(key)
        if hit is not None:
            return hit
        result = (0.0, ())
        if len(self.grid):
            a, b = self.graph.nodes[u], self.graph.nodes[v]
            near = self.grid.query_radius((a["y"] + b["y"]) / 2, (a["x"] + b["x"]) / 2, HAZARD_RADIUS_M)
            if near:
                result = (
                    max(HAZARD_TYPES.get(h["kind"], HAZARD_TYPES["other"])[1] for _, h in near),
                    tuple(h["id"] for _, h in near),
                )
        self._memo[key] = result
        return result


def aqi_category(aqi):
    if aqi is None:
        return "Unknown"
    if aqi <= 50:
        return "Good"
    if aqi <= 100:
        return "Moderate"
    if aqi <= 150:
        return "Unhealthy for sensitive groups"
    if aqi <= 200:
        return "Unhealthy"
    if aqi <= 300:
        return "Very unhealthy"
    return "Hazardous"


async def fetch_conditions(lat: float, lon: float) -> dict:
    key = (round(lat, 2), round(lon, 2))
    hit = _conditions_cache.get(key)
    if hit is not None:
        return hit

    weather_params = {
        "latitude": lat,
        "longitude": lon,
        "current": "temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,wind_speed_10m,weather_code",
        "timezone": "auto",
    }
    air_params = {
        "latitude": lat,
        "longitude": lon,
        "current": "us_aqi,pm2_5,pm10,ozone,nitrogen_dioxide",
        "timezone": "auto",
    }
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            w_res, a_res = await asyncio.gather(
                client.get(WEATHER_URL, params=weather_params),
                client.get(AIR_URL, params=air_params),
            )
        w_res.raise_for_status()
        a_res.raise_for_status()
    except httpx.HTTPError:
        raise HTTPException(502, "Weather service is unavailable right now")

    w = w_res.json().get("current", {})
    a = a_res.json().get("current", {})
    result = {
        "lat": lat,
        "lon": lon,
        "time": w.get("time"),
        "weather": {
            "temperature_c": w.get("temperature_2m"),
            "feels_like_c": w.get("apparent_temperature"),
            "humidity_pct": w.get("relative_humidity_2m"),
            "precipitation_mm": w.get("precipitation"),
            "wind_kmh": w.get("wind_speed_10m"),
            "description": WMO.get(w.get("weather_code"), "Unknown conditions"),
        },
        "air": {
            "us_aqi": a.get("us_aqi"),
            "category": aqi_category(a.get("us_aqi")),
            "pm2_5": a.get("pm2_5"),
            "pm10": a.get("pm10"),
            "ozone": a.get("ozone"),
            "no2": a.get("nitrogen_dioxide"),
        },
        "source": "Open-Meteo, CAMS",
    }
    _conditions_cache.put(key, result, ttl_seconds=CACHE_SECONDS)
    return result


@app.get("/api/conditions")
async def conditions(
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
):
    return await fetch_conditions(lat, lon)


# ---------- Road routing, A*, and exposure weighting ----------
def compute_env_risk(cond: dict) -> float:
    """Convert live AQI and weather into a non-negative exposure penalty factor."""
    aqi = cond["air"].get("us_aqi")
    temp = cond["weather"].get("temperature_c")
    rain = cond["weather"].get("precipitation_mm") or 0.0
    wind = cond["weather"].get("wind_kmh") or 0.0

    aqi_risk = max(0.0, (aqi if aqi is not None else 50) / 100.0)
    rain_risk = min(0.5, float(rain) * 0.1)
    wind_risk = 0.15 if wind >= 35 else 0.0
    temp_risk = 0.2 if (temp is not None and (temp >= 38 or temp <= 4)) else 0.0
    return round(aqi_risk + rain_risk + wind_risk + temp_risk, 3)


def edge_road_factor(attrs: dict) -> float:
    hw = attrs.get("highway", "unclassified")
    if isinstance(hw, list):
        hw = hw[0] if hw else "unclassified"
    return ROAD_EXPOSURE.get(str(hw), 1.0)


def path_geometry_and_totals(graph, path: list, exposure_w, hazards: "HazardLookup") -> tuple:
    """Polyline coordinates, total meters, exposure score, and number of
    different hazard reports near the path. Time: O(path length)."""
    if not path:
        return [], 0.0, 0.0, 0
    coords: list[list[float]] = []
    total_m = 0.0
    total_exposure = 0.0
    hazard_ids: set = set()
    for i in range(len(path) - 1):
        u, v = path[i], path[i + 1]
        best_attrs = min(graph[u][v].values(), key=lambda d: float(d.get("length", 1.0)))
        length_m = float(best_attrs.get("length", 1.0))
        total_m += length_m
        total_exposure += exposure_w(u, v, best_attrs)
        hazard_ids.update(hazards.edge(u, v)[1])

        geom = best_attrs.get("geometry")
        if geom is not None:
            pts = [[float(y), float(x)] for x, y in geom.coords]
        else:
            pts = [
                [float(graph.nodes[u]["y"]), float(graph.nodes[u]["x"])],
                [float(graph.nodes[v]["y"]), float(graph.nodes[v]["x"])],
            ]
        if coords and pts:
            coords.extend(pts[1:])
        else:
            coords.extend(pts)

    if not coords and len(path) == 1:
        nd = graph.nodes[path[0]]
        coords = [[float(nd["y"]), float(nd["x"])]]
    return coords, round(total_m, 1), round(total_exposure, 1), len(hazard_ids)


def route_bbox(start_lat: float, start_lon: float, dest_lat: float, dest_lon: float) -> tuple:
    """Box (west, south, east, north) around both points plus a small margin.

    Edges are snapped outward to a ~550 m grid, so clicks that are close
    together produce the SAME box and can reuse the cached graph.
    A box only as big as the trip is much smaller than the old square around
    the midpoint, so Overpass returns far less data. Time: O(1).
    """
    g, pad = GRAPH_GRID_DEG, GRAPH_BUFFER_DEG
    west = math.floor((min(start_lon, dest_lon) - pad) / g) * g
    south = math.floor((min(start_lat, dest_lat) - pad) / g) * g
    east = math.ceil((max(start_lon, dest_lon) + pad) / g) * g
    north = math.ceil((max(start_lat, dest_lat) + pad) / g) * g
    return tuple(round(v, 4) for v in (west, south, east, north))


def bbox_contains(outer: tuple, inner: tuple) -> bool:
    return outer[0] <= inner[0] and outer[1] <= inner[1] and outer[2] >= inner[2] and outer[3] >= inner[3]


def load_prebuilt_graphs() -> None:
    """Load every graphs/*.pkl made by prepare_graphs.py. Runs once, in a thread.

    pickle is only safe for files we created ourselves; never put downloaded
    .pkl files in backend/graphs/.
    """
    try:
        for path in sorted(GRAPH_DIR.glob("*.pkl")):
            t0 = time.perf_counter()
            try:
                with open(path, "rb") as f:
                    item = pickle.load(f)
                node_grid(item["graph"])  # build the nearest-node index now, not on the first search
                edge_count(item["graph"])
                _prebuilt.append(item)
                print(
                    f"[GRAPHS] loaded {path.name}: {item['graph'].number_of_nodes():,} nodes "
                    f"in {time.perf_counter() - t0:.1f} s"
                )
            except Exception as e:
                print(f"[GRAPHS] could not load {path.name}: {e!r}")
    finally:
        _prebuilt_ready.set()


def load_road_graph(bbox: tuple, mode: str, ip: str = "unknown"):
    """Return (graph, source). Runs in a worker thread.

    1. A pre-downloaded city graph that covers the box: no network at all.
    2. ANY cached graph of the same mode whose box covers this one:
       O(capacity) scan of our LRUCache, no download.
    3. Otherwise download once from Overpass. A per-box lock makes a second
       identical request wait for the first download instead of starting its own.
    """
    start_prebuilt_loading()
    _prebuilt_ready.wait(timeout=120)  # only waits during the first seconds after startup
    for item in _prebuilt:
        if item["mode"] == mode and bbox_contains(item["bbox"], bbox):
            return item["graph"], f"prebuilt:{item['city']}"

    for cached_mode, cached_bbox, graph in _graph_cache.values():
        if cached_mode == mode and bbox_contains(cached_bbox, bbox):
            _graph_cache.get((mode, cached_bbox))  # mark as recently used
            return graph, "cache"

    key = (mode, bbox)
    with _graph_locks_guard:
        lock = _graph_locks.setdefault(key, threading.Lock())
    with lock:
        hit = _graph_cache.get(key)
        if hit is not None:
            return hit[2], "cache"
        # Only real downloads count here; pre-built and cached maps are free.
        wait = _download_limiter.hit(ip)
        if wait:
            raise HTTPException(
                429,
                "You've searched many new areas in a short time. Please wait "
                f"{math.ceil(wait / 60)} minute(s), or plan a route inside Lahore or an area you searched before.",
            )
        graph = ox.graph_from_bbox(bbox, network_type=mode, simplify=True)
        _graph_cache.put(key, (mode, bbox, graph), ttl_seconds=GRAPH_CACHE_SECONDS)
    return graph, "download"


def edge_count(graph) -> int:
    """networkx counts MultiDiGraph edges one by one (O(E), ~1 s for Lahore), so count once per graph."""
    n = graph.graph.get("_edge_count")
    if n is None:
        n = graph.graph["_edge_count"] = graph.number_of_edges()
    return n


def prebuilt_covers(bbox: tuple, mode: str) -> bool:
    """True if a pre-downloaded city map contains the whole box (waits for startup loading)."""
    start_prebuilt_loading()
    _prebuilt_ready.wait(timeout=120)
    return any(item["mode"] == mode and bbox_contains(item["bbox"], bbox) for item in _prebuilt)


def route_summary(graph, path, exposure_w, hazards, places, speed_kmh) -> dict:
    coords, dist_m, exposure, hz = path_geometry_and_totals(graph, path, exposure_w, hazards)
    return {
        "coords": coords,
        "distance_m": dist_m,
        "duration_min": round(dist_m / 1000.0 / speed_kmh * 60.0, 1),
        "exposure_score": exposure,
        "hazards_near": hz,
        "places": placesmod.places_along(coords, places),
    }


def compute_routes(graph, start_lat, start_lon, dest_lat, dest_lon, env_risk: float,
                   hazard_list: list[dict] | None = None, place_list: list[dict] | None = None,
                   mode: str = "drive") -> dict:
    """CPU-heavy part of /api/route: nearest nodes + the A* runs for the three routes.

    shortest:    cost = length                                   (plain A*)
    safest:      cost = length * (1 + env_risk * road_factor) * (1 + hazard_penalty)
                 env_risk = live AQI + rain + wind + heat/cold; road_factor = road type; hazards = reports
    recommended: cost = length * (1 - bonus if next to a liked place) * (1 + hazard_penalty)
                 tried with bonus 0.55, 0.35, 0.15 until the route is at most 35% (or 400 m) longer
                 than the shortest, so the detour stays reasonable.

    Each A* run is O((V + E) log V). Runs in a worker thread so other requests are not blocked.
    """
    place_list = place_list or []
    speed = DRIVE_KMH if mode == "drive" else WALK_KMH
    start_node = nearest_node_fast(graph, start_lat, start_lon)
    dest_node = nearest_node_fast(graph, dest_lat, dest_lon)
    hazards = HazardLookup(graph, hazard_list or [])
    liked = placesmod.PlaceLookup(graph, place_list, node_grid(graph))

    def length_w(_u, _v, attrs):
        return float(attrs.get("length", 1.0))

    def exposure_w(u, v, attrs):
        # Hazard penalty only ever INCREASES the cost (factor >= 1), so the
        # scaled heuristic below stays admissible and the route stays optimal.
        length_m = float(attrs.get("length", 1.0))
        return length_m * (1.0 + env_risk * edge_road_factor(attrs)) * (1.0 + hazards.edge(u, v)[0])

    # 1) shortest, with our own A*, checked against the networkx library version
    t0 = time.perf_counter()
    own_path, _, explored = astar_route(graph, start_node, dest_node, length_w)
    own_ms = round((time.perf_counter() - t0) * 1000, 2)

    dest_y, dest_x = graph.nodes[dest_node]["y"], graph.nodes[dest_node]["x"]
    t1 = time.perf_counter()
    nx_path = nx.astar_path(
        graph,
        start_node,
        dest_node,
        heuristic=lambda u, _v: haversine_m(graph.nodes[u]["y"], graph.nodes[u]["x"], dest_y, dest_x),
        weight="length",
    )
    nx_ms = round((time.perf_counter() - t1) * 1000, 2)

    # 2) safest. Every exposure edge costs at least length * (1 + env_risk * MIN_ROAD_FACTOR),
    # so scaling the straight-line heuristic by that factor is still admissible.
    safe_scale = 1.0 + env_risk * MIN_ROAD_FACTOR
    t2 = time.perf_counter()
    safe_path, _, safe_explored = astar_route(graph, start_node, dest_node, exposure_w, heuristic_scale=safe_scale)
    safe_ms = round((time.perf_counter() - t2) * 1000, 2)

    shortest = route_summary(graph, own_path, exposure_w, hazards, place_list, speed)
    safest = route_summary(graph, safe_path, exposure_w, hazards, place_list, speed)

    # 3) recommended. Cheapest edge factor is (1 - bonus), so the heuristic is scaled by that
    # to stay admissible.
    max_len = max(shortest["distance_m"] * MAX_DETOUR_RATIO, shortest["distance_m"] + MIN_DETOUR_SLACK_M)
    rec_path, rec_explored, rec_bonus, rec_runs = own_path, 0, 0.0, 0
    t3 = time.perf_counter()
    if len(liked):
        for bonus in RECOMMEND_BONUSES:
            def rec_w(u, v, attrs, bonus=bonus):
                length_m = float(attrs.get("length", 1.0))
                pull = (1.0 - bonus) if liked.near(u, v) else 1.0
                return length_m * pull * (1.0 + hazards.edge(u, v)[0])

            path, _, n_explored = astar_route(graph, start_node, dest_node, rec_w, heuristic_scale=1.0 - bonus)
            rec_runs += 1
            rec_explored += n_explored
            plen = sum(min(float(d.get("length", 1.0)) for d in graph[u][v].values()) for u, v in zip(path, path[1:]))
            if plen <= max_len:
                rec_path, rec_bonus = path, bonus
                break
    rec_ms = round((time.perf_counter() - t3) * 1000, 2)
    recommended = route_summary(graph, rec_path, exposure_w, hazards, place_list, speed)

    nx_m = sum(  # library path length, only for the "distances_match" check
        min(float(d.get("length", 1.0)) for d in graph[u][v].values()) for u, v in zip(nx_path, nx_path[1:])
    )
    return {
        "shortest": shortest,
        "safest": safest,
        "recommended": recommended,
        "dsa": {
            "own_astar_ms": own_ms,
            "nx_astar_ms": nx_ms,
            "nodes_explored": explored,
            "safest_ms": safe_ms,
            "safest_nodes_explored": safe_explored,
            "recommended_ms": rec_ms,
            "recommended_nodes_explored": rec_explored,
            "recommended_astar_runs": rec_runs,
            "recommended_bonus": rec_bonus,
            "distances_match": abs(shortest["distance_m"] - nx_m) < 1.0,
            "graph_nodes": graph.number_of_nodes(),
            "graph_edges": edge_count(graph),
            "hazards_considered": len(hazards.grid),
            "places_considered": len(liked),
        },
    }


async def build_routes(start_lat: float, start_lon: float, dest_lat: float, dest_lon: float,
                       mode: str, kinds: list[str], ip: str) -> dict:
    """Shared by GET /api/route and the trip assistant: rate limit, map, live data, our A*.
    Raises HTTPException with a friendly message on any problem."""
    wait = _route_limiter.hit(ip)
    if wait:
        when = f"{math.ceil(wait)} seconds" if wait <= 90 else f"{math.ceil(wait / 60)} minutes"
        raise HTTPException(429, f"Too many route searches. Please wait {when} and try again.")
    if mode not in ("drive", "walk"):
        raise HTTPException(400, "Mode must be 'drive' or 'walk'")

    span_m = haversine_m(start_lat, start_lon, dest_lat, dest_lon)
    bbox = route_bbox(start_lat, start_lon, dest_lat, dest_lon)
    if span_m > MAX_SPAN_M:
        inside_city = await asyncio.to_thread(prebuilt_covers, bbox, mode)
        limit_m = MAX_SPAN_PREBUILT_M if inside_city else MAX_SPAN_M
        if span_m > limit_m:
            raise HTTPException(
                400,
                f"Start and destination are {span_m / 1000:.1f} km apart. "
                f"Please pick points within {limit_m / 1000:.0f} km of each other.",
            )

    mid_lat = (start_lat + dest_lat) / 2.0
    mid_lon = (start_lon + dest_lon) / 2.0
    try:
        cond, (graph, graph_source), (place_list, places_note) = await asyncio.gather(
            fetch_conditions(mid_lat, mid_lon),
            asyncio.to_thread(load_road_graph, bbox, mode, ip),
            placesmod.fetch_places(bbox, kinds),
        )
    except HTTPException:
        raise
    except Exception as e:
        print(f"[ROUTE] road map download failed for {bbox}: {type(e).__name__}")
        raise HTTPException(502, "Could not download the road map right now. Please try again in a minute.")

    env_risk = compute_env_risk(cond)
    hazard_list = await asyncio.to_thread(load_active_hazards, bbox)
    try:
        result = await asyncio.to_thread(
            compute_routes, graph, start_lat, start_lon, dest_lat, dest_lon, env_risk, hazard_list, place_list, mode
        )
    except (ValueError, nx.NetworkXNoPath):
        raise HTTPException(404, "No road path found between these points. Try picking points on or near a road.")

    result["dsa"]["graph_source"] = graph_source  # "prebuilt:<city>", "cache" or "download"
    result["dsa"]["graph_cache_hit"] = graph_source != "download"
    return {
        "mode": mode,
        "categories": kinds,
        "places_note": places_note if kinds else None,
        "places_in_area": len(place_list),
        "conditions": {
            "us_aqi": cond["air"].get("us_aqi"),
            "category": cond["air"].get("category"),
            "temperature_c": cond["weather"].get("temperature_c"),
            "description": cond["weather"].get("description"),
            "precipitation_mm": cond["weather"].get("precipitation_mm"),
            "wind_kmh": cond["weather"].get("wind_kmh"),
            "env_risk": env_risk,
            "source": cond["source"],
        },
        **result,
    }


@app.get("/api/route")
async def plan_route(
    request: Request,
    start_lat: float = Query(..., ge=-90, le=90),
    start_lon: float = Query(..., ge=-180, le=180),
    dest_lat: float = Query(..., ge=-90, le=90),
    dest_lon: float = Query(..., ge=-180, le=180),
    mode: str = Query("drive"),
    categories: str = Query("", max_length=300, description="Comma-separated place kinds, e.g. cafe,park"),
):
    kinds = placesmod.clean_categories(categories.split(","))
    return await build_routes(start_lat, start_lon, dest_lat, dest_lon, mode, kinds, client_ip(request))


# ---------- Preferences and place search ----------
@app.get("/api/place-categories")
def place_categories():
    """All place kinds, with how many users chose each one ("most chosen").

    Only totals are returned, never who chose what. Time: O(U * k) for U saved
    preference rows with k kinds each (a hash-map counter)."""
    with get_db() as conn:
        rows = conn.execute("SELECT categories FROM user_preferences").fetchall()
    counts: dict[str, int] = {}
    for r in rows:
        for k in placesmod.clean_categories(r["categories"].split(",")):
            counts[k] = counts.get(k, 0) + 1
    users = len(rows)
    return [
        {
            "key": k,
            "label": label,
            "group": group,
            "chosen_by": counts.get(k, 0),
            "share": round(100 * counts.get(k, 0) / users) if users else 0,
        }
        for k, (label, _cats, group) in placesmod.PLACE_CATEGORIES.items()
    ]


@app.get("/api/preferences")
def get_preferences(user=Depends(current_user)):
    with get_db() as conn:
        row = conn.execute("SELECT categories FROM user_preferences WHERE user_id=?", (user["id"],)).fetchone()
    if row is None:
        return {"categories": placesmod.DEFAULT_PREFERENCES, "saved": False}
    return {"categories": placesmod.clean_categories(row["categories"].split(",")), "saved": True}


@app.put("/api/preferences")
def put_preferences(d: PreferencesIn, user=Depends(current_user)):
    unknown = [c for c in d.categories if c not in placesmod.PLACE_CATEGORIES]
    if unknown:
        raise HTTPException(400, f"Unknown place kind: {str(unknown[0])[:30]}")
    cats = placesmod.clean_categories(d.categories)
    with get_db() as conn:
        conn.execute(
            """INSERT INTO user_preferences(user_id, categories, updated_at) VALUES (?,?,?)
               ON CONFLICT(user_id) DO UPDATE SET categories=excluded.categories, updated_at=excluded.updated_at""",
            (user["id"], ",".join(cats), time.time()),
        )
        conn.commit()
    return {"categories": cats, "saved": True}


@app.get("/api/geocode")
async def geocode(request: Request, text: str = Query(..., min_length=2, max_length=100)):
    wait = _geocode_limiter.hit(client_ip(request))
    if wait:
        raise HTTPException(429, "Too many searches. Please wait a moment.")
    try:
        return await placesmod.geocode(text)
    except RuntimeError as e:
        raise HTTPException(503, str(e))


@app.get("/api/routes")
def list_saved_routes(user=Depends(current_user)):
    with get_db() as conn:
        rows = conn.execute(
            """SELECT id, name, mode, strategy, start_lat, start_lon, dest_lat, dest_lon,
                      distance_m, exposure_score, created_at
               FROM saved_routes WHERE user_id=? ORDER BY created_at DESC LIMIT 20""",
            (user["id"],),
        ).fetchall()
    return [dict(r) for r in rows]


@app.post("/api/routes")
def save_route(d: SavedRouteIn, user=Depends(current_user)):
    if d.mode not in ("drive", "walk"):
        raise HTTPException(400, "Invalid mode")
    if d.strategy not in ("shortest", "safest", "recommended", "healthiest"):
        raise HTTPException(400, "Invalid strategy")
    name = d.name.strip()[:80] or f"Saved {d.strategy} route"
    now = time.time()
    with get_db() as conn:
        cur = conn.execute(
            """INSERT INTO saved_routes(
                   user_id, name, mode, strategy, start_lat, start_lon,
                   dest_lat, dest_lon, distance_m, exposure_score, created_at
               ) VALUES (?,?,?,?,?,?,?,?,?,?,?)""",
            (
                user["id"], name, d.mode, d.strategy, d.start_lat, d.start_lon,
                d.dest_lat, d.dest_lon, d.distance_m, d.exposure_score, now,
            ),
        )
        conn.commit()
        route_id = cur.lastrowid
    return {
        "id": route_id,
        "name": name,
        "mode": d.mode,
        "strategy": d.strategy,
        "start_lat": d.start_lat,
        "start_lon": d.start_lon,
        "dest_lat": d.dest_lat,
        "dest_lon": d.dest_lon,
        "distance_m": d.distance_m,
        "exposure_score": d.exposure_score,
        "created_at": now,
    }


@app.delete("/api/routes/{route_id}")
def delete_saved_route(route_id: int, user=Depends(current_user)):
    with get_db() as conn:
        cur = conn.execute(
            "DELETE FROM saved_routes WHERE id=? AND user_id=?",
            (route_id, user["id"]),
        )
        conn.commit()
        deleted = cur.rowcount
    if not deleted:
        raise HTTPException(404, "Saved route not found")
    return {"ok": True}


# ---------- Crowd hazard report endpoints ----------
HAZARD_COLUMNS = "id, kind, note, lat, lon, created_at, expires_at"


def hazard_out(row) -> dict:
    d = dict(row)
    d["label"] = HAZARD_TYPES.get(d["kind"], HAZARD_TYPES["other"])[0]
    return d


@app.get("/api/hazard-types")
def hazard_types():
    """The kinds of hazard a user can report (for the report form's dropdown)."""
    return [
        {"kind": k, "label": label, "penalty": penalty, "hours": hours}
        for k, (label, penalty, hours) in HAZARD_TYPES.items()
    ]


@app.get("/api/hazards")
def list_hazards(
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
    radius_km: float = Query(5.0, gt=0, le=20),
):
    """Unexpired reports within radius_km of a point, nearest first (max 200).

    Public, like /conditions. Step 1: the lat/lon index narrows to a square
    box in SQL. Step 2: our SpatialGrid keeps only points inside the circle
    and sorts them by distance. Reporter identity is never returned."""
    dlat = radius_km / 111.32
    dlon = radius_km / (111.32 * max(0.01, math.cos(math.radians(lat))))
    with get_db() as conn:
        rows = conn.execute(
            f"""SELECT {HAZARD_COLUMNS} FROM hazard_reports
                WHERE lat BETWEEN ? AND ? AND lon BETWEEN ? AND ? AND expires_at > ?
                LIMIT ?""",
            (lat - dlat, lat + dlat, lon - dlon, lon + dlon, time.time(), HAZARD_MAX_PER_ROUTE),
        ).fetchall()
    grid = SpatialGrid(cell_deg=0.01)
    for r in rows:
        grid.insert(r["lat"], r["lon"], r)
    out = []
    for dist, r in grid.query_radius(lat, lon, radius_km * 1000)[:200]:
        item = hazard_out(r)
        item["distance_m"] = round(dist)
        out.append(item)
    return out


@app.get("/api/hazards/mine")
def my_hazards(user=Depends(current_user)):
    """The logged-in user's own unexpired reports, newest first (so they can delete them)."""
    with get_db() as conn:
        rows = conn.execute(
            f"""SELECT {HAZARD_COLUMNS} FROM hazard_reports
                WHERE user_id=? AND expires_at > ? ORDER BY created_at DESC LIMIT 50""",
            (user["id"], time.time()),
        ).fetchall()
    return [hazard_out(r) for r in rows]


@app.post("/api/hazards")
def report_hazard(d: HazardIn, user=Depends(current_user)):
    """Report a hazard at a point. It expires automatically after the kind's hours."""
    if d.kind not in HAZARD_TYPES:
        raise HTTPException(400, f"Unknown hazard type. Use one of: {', '.join(HAZARD_TYPES)}")
    if _hazard_limiter.hit(user["id"]):
        raise HTTPException(429, "You've reported a lot of hazards in the last hour. Please try again later.")
    now = time.time()
    expires = now + HAZARD_TYPES[d.kind][2] * 3600
    with get_db() as conn:
        conn.execute("DELETE FROM hazard_reports WHERE expires_at <= ?", (now,))  # tidy up old rows
        cur = conn.execute(
            """INSERT INTO hazard_reports(user_id, kind, note, lat, lon, created_at, expires_at)
               VALUES (?,?,?,?,?,?,?)""",
            (user["id"], d.kind, d.note.strip(), d.lat, d.lon, now, expires),
        )
        conn.commit()
        row = conn.execute(
            f"SELECT {HAZARD_COLUMNS} FROM hazard_reports WHERE id=?", (cur.lastrowid,)
        ).fetchone()
    return hazard_out(row)


@app.delete("/api/hazards/{hazard_id}")
def delete_hazard(hazard_id: int, user=Depends(current_user)):
    """Remove one of YOUR reports (e.g. the road is clear again)."""
    with get_db() as conn:
        cur = conn.execute("DELETE FROM hazard_reports WHERE id=? AND user_id=?", (hazard_id, user["id"]))
        conn.commit()
        deleted = cur.rowcount
    if not deleted:
        raise HTTPException(404, "Hazard report not found")
    return {"ok": True}


# ---------- Trip assistant (DeepSeek + our tools) ----------
ASSISTANT_HISTORY = 12  # recent messages sent to the model (keeps cost and context small)
_assistant_user_limiter = SlidingWindowLimiter(limit=20, window_seconds=3600)     # messages per user per hour
_assistant_global_limiter = SlidingWindowLimiter(limit=300, window_seconds=86400)  # all users per day (protects credit)


def in_lahore(lat: float, lon: float) -> bool:
    west, south, east, north = placesmod.LAHORE_BBOX
    return west <= lon <= east and south <= lat <= north


def _num(args: dict, key: str) -> float:
    val = float(args[key])  # KeyError / TypeError / ValueError are handled by the caller
    if not math.isfinite(val):
        raise ValueError(key)
    return val


def route_brief(r: dict, base_exposure: float) -> dict:
    """A short, number-only summary of one route for the model (no coordinates: saves tokens)."""
    labels = {k: v[0] for k, v in placesmod.PLACE_CATEGORIES.items()}
    return {
        "distance_km": round(r["distance_m"] / 1000, 1),
        "minutes": round(r["duration_min"]),
        "exposure_vs_shortest_pct": round((r["exposure_score"] / base_exposure - 1) * 100) if base_exposure else 0,
        "hazards_near": r["hazards_near"],
        "places_on_the_way": [f"{p['name']} ({labels.get(p.get('kind'), p.get('kind'))})" for p in r["places"][:5]],
    }


def make_assistant_tools(ip: str, saved_kinds: list[str]) -> dict:
    """The assistant's tools: thin wrappers around the same code the app's pages use.
    Every tool checks its inputs, keeps to Lahore, and returns {"error": ...} instead of raising."""

    async def search_place(args, state):
        q = str(args.get("query", "")).strip()[:100]
        if len(q) < 2:
            return {"error": "The search text is too short."}
        if _geocode_limiter.hit(ip):
            return {"error": "Too many place searches right now. Try again in a minute."}
        try:
            found = await placesmod.geocode(q)
        except RuntimeError as e:
            return {"error": str(e)}
        matches = [{"name": f["name"], "address": f["address"], "lat": round(f["lat"], 6), "lon": round(f["lon"], 6)} for f in found[:5]]
        return {"matches": matches} if matches else {"matches": [], "note": "No match inside Lahore."}

    async def plan_routes(args, state):
        try:
            s_lat, s_lon, d_lat, d_lon = (_num(args, k) for k in ("start_lat", "start_lon", "dest_lat", "dest_lon"))
        except (KeyError, TypeError, ValueError):
            return {"error": "start_lat, start_lon, dest_lat and dest_lon must all be numbers."}
        if not (in_lahore(s_lat, s_lon) and in_lahore(d_lat, d_lon)):
            return {"error": "Both points must be inside Lahore."}
        prefer = args.get("prefer") if args.get("prefer") in ("shortest", "safest", "recommended") else "shortest"
        cats = args.get("categories")
        kinds = placesmod.clean_categories(cats) if isinstance(cats, list) and cats else saved_kinds
        try:
            r = await build_routes(s_lat, s_lon, d_lat, d_lon, "drive", kinds, ip)
        except HTTPException as e:
            return {"error": e.detail}
        state.update(
            route=r,
            start={"lat": s_lat, "lon": s_lon, "label": str(args.get("start_name") or "Start")[:80]},
            dest={"lat": d_lat, "lon": d_lon, "label": str(args.get("dest_name") or "Destination")[:80]},
            strategy=prefer,
            categories=kinds,
        )
        base = r["shortest"]["exposure_score"]
        c = r["conditions"]
        return {
            "shown_on_map": prefer,
            "routes": {k: route_brief(r[k], base) for k in ("shortest", "safest", "recommended")},
            "place_types_used": kinds,
            "places_note": r.get("places_note"),
            "conditions": {"us_aqi": c["us_aqi"], "air": c["category"], "temperature_c": c["temperature_c"], "weather": c["description"]},
        }

    async def get_conditions(args, state):
        try:
            lat, lon = _num(args, "lat"), _num(args, "lon")
        except (KeyError, TypeError, ValueError):
            return {"error": "lat and lon must be numbers."}
        if not in_lahore(lat, lon):
            return {"error": "Only places inside Lahore are supported."}
        try:
            c = await fetch_conditions(lat, lon)
        except HTTPException as e:
            return {"error": e.detail}
        return {"air": c["air"], "weather": c["weather"], "source": c["source"]}

    async def hazards_near(args, state):
        try:
            lat, lon = _num(args, "lat"), _num(args, "lon")
            radius = min(5.0, max(0.5, float(args.get("radius_km", 2))))
        except (KeyError, TypeError, ValueError):
            return {"error": "lat and lon must be numbers."}
        if not in_lahore(lat, lon):
            return {"error": "Only places inside Lahore are supported."}
        rows = await asyncio.to_thread(list_hazards, lat=lat, lon=lon, radius_km=radius)
        now = time.time()
        return {
            "count": len(rows),
            "hazards": [
                {
                    "type": h["label"],
                    "note_written_by_a_user": h["note"][:150],
                    "distance_m": h["distance_m"],
                    "reported_min_ago": round((now - h["created_at"]) / 60),
                    "expires_in_min": round((h["expires_at"] - now) / 60),
                }
                for h in rows[:10]
            ],
        }

    return {"search_place": search_place, "plan_routes": plan_routes, "get_conditions": get_conditions, "list_hazards": hazards_near}


@app.get("/api/assistant/status")
def assistant_status(user=Depends(current_user)):
    """Is the assistant switched on? (Only says whether a key is set; never returns it.)"""
    return {"enabled": assistantmod.enabled()}


@app.post("/api/assistant")
async def assistant_chat(d: AssistantIn, request: Request, user=Depends(current_user)):
    """One chat turn. The client sends the visible conversation (user/assistant text only) and
    the planner state; the answer may include a planned route for the map."""
    if not assistantmod.enabled():
        raise HTTPException(503, "The trip assistant is off: DEEPSEEK_API_KEY is not set in backend/.env.")
    history = [m.model_dump() for m in d.messages][-ASSISTANT_HISTORY:]
    if history[-1]["role"] != "user":
        raise HTTPException(400, "The last message must be from you.")
    wait = _assistant_user_limiter.hit(user["id"])
    if wait:
        raise HTTPException(429, f"You've sent a lot of messages. Please wait {math.ceil(wait / 60)} minute(s).")
    if _assistant_global_limiter.hit("all"):
        raise HTTPException(429, "The assistant has reached today's limit. Please plan with the form instead.")

    ctx = d.context.model_dump()
    saved_kinds = placesmod.clean_categories(ctx["categories"])
    labels = {k: v[0] for k, v in placesmod.PLACE_CATEGORIES.items()}
    first_name = (user["name"] or "").split(" ")[0][:40]
    try:
        return await assistantmod.run(history, ctx, make_assistant_tools(client_ip(request), saved_kinds), labels, first_name)
    except assistantmod.AssistantError as e:
        raise HTTPException(e.status, e.message)
