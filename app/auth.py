import asyncio
import hashlib
import hmac
import os
import secrets
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt
import psycopg
from dotenv import load_dotenv
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response
from app.mailer import send_email, send_otp_email
from pydantic import BaseModel, EmailStr, Field

from app.model import NEON_DATABASE_URL
from psycopg_pool import ConnectionPool

load_dotenv()
JWT_SECRET = os.environ["JWT_SECRET"]
COOKIE_NAME = "medora_token"
TOKEN_DAYS = 7
COOKIE_SECURE = os.getenv("COOKIE_SECURE", "false").lower() == "true"

APP_URL = os.getenv("APP_URL", "http://localhost:5173").rstrip("/")
RESET_MINUTES = 30
OTP_MINUTES = 10
OTP_MAX_ATTEMPTS = 5
OTP_RESEND_SECONDS = 60
OTP_MAX_RESENDS_PER_HOUR = 5

router = APIRouter(prefix="/api/auth", tags=["auth"])


_pool = ConnectionPool(conninfo=NEON_DATABASE_URL, min_size=1, max_size=5, open=False,
                       check=ConnectionPool.check_connection)  # drop connections Neon has closed while idle
_pool.open()

def _db():
    return _pool.connection()


def init_users_table() -> None:
    with _db() as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS users (
                id            SERIAL PRIMARY KEY,
                name          TEXT NOT NULL,
                email         TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
            )
        """)
        conn.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_sent_at TIMESTAMPTZ")
        conn.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT false")
        conn.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS otp_hash TEXT")
        conn.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS otp_expires_at TIMESTAMPTZ")
        conn.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS otp_sent_at TIMESTAMPTZ")
        conn.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS otp_attempts INTEGER NOT NULL DEFAULT 0")
        conn.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS otp_resends INTEGER NOT NULL DEFAULT 0")
        conn.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS otp_window_start TIMESTAMPTZ")


# ---------- request bodies ----------
class SignupBody(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    email: EmailStr
    password: str = Field(min_length=8, max_length=64)


class LoginBody(BaseModel):
    email: EmailStr
    password: str = Field(max_length=64)


class OtpBody(BaseModel):
    email: EmailStr
    otp: str = Field(min_length=6, max_length=6)


class ResendBody(BaseModel):
    email: EmailStr


class ForgotBody(BaseModel):
    email: EmailStr


class ResetBody(BaseModel):
    token: str = Field(max_length=1000)
    password: str = Field(min_length=8, max_length=64)


# ---------- helpers ----------
def hash_password(password: str) -> str:
    # bcrypt only reads the first 72 bytes, so we cut explicitly
    return bcrypt.hashpw(password.encode()[:72], bcrypt.gensalt()).decode()


def check_password(password: str, hashed: str) -> bool:
    return bcrypt.checkpw(password.encode()[:72], hashed.encode())


def _new_otp() -> str:
    return f"{secrets.randbelow(1_000_000):06d}"


def _otp_hash(email: str, code: str) -> str:
    return hmac.new(f"{JWT_SECRET}:{email}".encode(), code.encode(), hashlib.sha256).hexdigest()


def make_token(user_id: int) -> str:
    expires = datetime.now(timezone.utc) + timedelta(days=TOKEN_DAYS)
    return jwt.encode({"sub": str(user_id), "exp": expires}, JWT_SECRET, algorithm="HS256")


def set_login_cookie(response: Response, user_id: int) -> None:
    response.set_cookie(
        COOKIE_NAME, make_token(user_id),
        httponly=True,    
        secure=COOKIE_SECURE, 
        samesite="lax", 
        max_age=TOKEN_DAYS * 24 * 3600,
        path="/",
    )


# ---------- the dependency that protects routes ----------
def current_user(request: Request) -> dict:
    token = request.cookies.get(COOKIE_NAME)
    if not token:
        raise HTTPException(401, "Not signed in.")
    try:
        user_id = int(jwt.decode(token, JWT_SECRET, algorithms=["HS256"])["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        raise HTTPException(401, "Session expired. Please sign in again.")
    with _db() as conn:
        row = conn.execute("SELECT id, name, email FROM users WHERE id = %s", (user_id,)).fetchone()
    if not row:
        raise HTTPException(401, "Account not found.")
    return {"id": row[0], "name": row[1], "email": row[2]}


# ---------- routes ----------
@router.post("/signup", status_code=202)
async def signup(body: SignupBody):
    email = body.email.lower()
    code = _new_otp()
    sent = datetime.now(timezone.utc)
    with _db() as conn:
        row = conn.execute(
            """INSERT INTO users (name, email, password_hash, email_verified, otp_hash,
                                  otp_expires_at, otp_sent_at, otp_attempts, otp_resends, otp_window_start)
               VALUES (%s, %s, %s, false, %s, %s, %s, 0, 1, %s)
               ON CONFLICT (email) DO UPDATE SET
                   name = EXCLUDED.name,
                   password_hash = EXCLUDED.password_hash,
                   otp_hash = EXCLUDED.otp_hash,
                   otp_expires_at = EXCLUDED.otp_expires_at,
                   otp_sent_at = EXCLUDED.otp_sent_at,
                   otp_attempts = 0,
                   otp_resends = 1,
                   otp_window_start = EXCLUDED.otp_window_start
               WHERE users.email_verified = false
               RETURNING id""",
            (body.name.strip(), email, hash_password(body.password),
             _otp_hash(email, code), sent + timedelta(minutes=OTP_MINUTES), sent, sent),
        ).fetchone()
    if not row:
        raise HTTPException(409, "An account with this email already exists.")
    try:
        await asyncio.to_thread(send_otp_email, email, code, OTP_MINUTES)
    except RuntimeError:
        raise HTTPException(503, "Could not send the verification email. Please try again.")
    return {"email": email, "expires_in": OTP_MINUTES * 60}


@router.post("/verify-otp")
def verify_otp(body: OtpBody, response: Response):
    invalid = HTTPException(400, "Invalid or expired verification code.")
    email = body.email.lower()
    code = body.otp.strip()
    if not code.isdigit():
        raise invalid
    with _db() as conn:
        row = conn.execute(
            "SELECT id, name, email, otp_hash, otp_expires_at, otp_attempts, email_verified "
            "FROM users WHERE email = %s", (email,),
        ).fetchone()
    if (not row or row[6] or not row[3] or not row[4]
            or row[4] < datetime.now(timezone.utc) or row[5] >= OTP_MAX_ATTEMPTS):
        raise invalid
    if not hmac.compare_digest(row[3], _otp_hash(email, code)):
        with _db() as conn:
            conn.execute("UPDATE users SET otp_attempts = otp_attempts + 1 WHERE id = %s", (row[0],))
        raise invalid
    with _db() as conn:
        conn.execute(
            """UPDATE users SET email_verified = true, otp_hash = NULL, otp_expires_at = NULL,
                   otp_sent_at = NULL, otp_attempts = 0, otp_resends = 0, otp_window_start = NULL
               WHERE id = %s""", (row[0],),
        )
    set_login_cookie(response, row[0])
    return {"id": row[0], "name": row[1], "email": row[2]}


@router.post("/resend-otp", status_code=202)
async def resend_otp(body: ResendBody):
    email = body.email.lower()
    with _db() as conn:
        row = conn.execute(
            "SELECT id, otp_sent_at, otp_resends, otp_window_start, email_verified "
            "FROM users WHERE email = %s", (email,),
        ).fetchone()
    if row and not row[4]:
        now = datetime.now(timezone.utc)
        window_start = row[3] or now
        if window_start < now - timedelta(hours=1):
            resends, window_start = 0, now
        else:
            resends = row[2]
        if row[1] and row[1] > now - timedelta(seconds=OTP_RESEND_SECONDS):
            raise HTTPException(429, "Please wait before requesting another code.")
        if resends >= OTP_MAX_RESENDS_PER_HOUR:
            raise HTTPException(429, "Too many codes requested. Try again later.")
        code = _new_otp()
        with _db() as conn:
            conn.execute(
                """UPDATE users SET otp_hash = %s, otp_expires_at = %s, otp_sent_at = %s,
                       otp_attempts = 0, otp_resends = %s, otp_window_start = %s
                   WHERE id = %s""",
                (_otp_hash(email, code), now + timedelta(minutes=OTP_MINUTES), now,
                 resends + 1, window_start, row[0]),
            )
        try:
            await asyncio.to_thread(send_otp_email, email, code, OTP_MINUTES)
        except RuntimeError:
            raise HTTPException(503, "Could not send the verification email. Please try again.")
    # Same reply whether or not the email has an unverified account
    return {"ok": True, "expires_in": OTP_MINUTES * 60}


@router.post("/login")
def login(body: LoginBody, response: Response):
    with _db() as conn:
        row = conn.execute(
            "SELECT id, name, email, password_hash, email_verified FROM users WHERE email = %s",
            (body.email.lower(),),
        ).fetchone()
    # Same message for "no such email" and "wrong password" so attackers learn nothing
    if not row or not check_password(body.password, row[3]):
        raise HTTPException(401, "Incorrect email or password.")
    if not row[4]:
        raise HTTPException(403, "Please verify your email with the code sent to your inbox first.")
    set_login_cookie(response, row[0])
    return {"id": row[0], "name": row[1], "email": row[2]}


@router.post("/logout")
def logout(response: Response):
    response.delete_cookie(COOKIE_NAME, path="/")
    return {"ok": True}


@router.get("/me")
def me(user: dict = Depends(current_user)):
    return user


@router.post("/forgot-password")
def forgot_password(body: ForgotBody, background: BackgroundTasks):
    email = body.email.lower()
    with _db() as conn:
        # at most one reset email per account per minute
        row = conn.execute(
            "UPDATE users SET reset_sent_at = now() WHERE email = %s AND email_verified = true "
            "AND (reset_sent_at IS NULL OR reset_sent_at < now() - interval '1 minute') "
            "RETURNING id, password_hash",
            (email,),
        ).fetchone()
    if row:
        expires = datetime.now(timezone.utc) + timedelta(minutes=RESET_MINUTES)
        # signing with the current hash makes the link stop working once the password changes
        token = jwt.encode({"sub": str(row[0]), "exp": expires}, JWT_SECRET + row[1], algorithm="HS256")
        background.add_task(
            send_email, email, "Reset your Medora password",
            f"Open this link to set a new password (valid for {RESET_MINUTES} minutes):\n\n"
            f"{APP_URL}/reset-password#token={token}\n\n"
            "If you didn't ask for this, ignore this email.",
        )
    # same reply either way, so nobody can check which emails have accounts
    return {"ok": True}


@router.post("/reset-password")
def reset_password(body: ResetBody):
    invalid = HTTPException(400, "This reset link is invalid or has expired.")
    try:
        user_id = int(jwt.decode(body.token, options={"verify_signature": False})["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        raise invalid
    with _db() as conn:
        row = conn.execute("SELECT password_hash FROM users WHERE id = %s", (user_id,)).fetchone()
        if not row:
            raise invalid
        try:
            jwt.decode(body.token, JWT_SECRET + row[0], algorithms=["HS256"],
                       options={"require": ["exp", "sub"]})
        except jwt.PyJWTError:
            raise invalid
        changed = conn.execute(
            "UPDATE users SET password_hash = %s WHERE id = %s AND password_hash = %s",
            (hash_password(body.password), user_id, row[0]),
        ).rowcount
    if not changed:
        raise invalid
    return {"ok": True}