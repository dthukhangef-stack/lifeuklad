"""Простая защита доступа паролем — чтобы при открытии сервера за пределы
домашней сети (например через Tailscale) посторонние не могли зайти ни в
Читалку, ни в Биохакинг, а вы сами могли заходить с любого своего устройства
(телефон, другой телефон, ноутбук), просто один раз введя пароль.

Пока пароль не задан — приложение работает полностью открытым, как раньше
(ничего не меняется для тех, кто пользуется только на своём ПК локально).
После того как пароль задан, все запросы к /api/* (кроме /api/auth/*)
требуют заголовок `Authorization: Bearer <токен>`.

Это НЕ промышленная система авторизации (без rate-limit-инфраструктуры,
без многопользовательских ролей) — она рассчитана на один дом и несколько
ваших личных устройств. Для серьёзной защиты в интернете дополнительно
рекомендуется VPN-туннель (Tailscale/WireGuard), см. README.
"""

import hashlib
import hmac
import os
import secrets
import time
from datetime import datetime, timedelta
from typing import Any, Dict, Optional

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from .database import get_conn

router = APIRouter(prefix="/api/auth", tags=["auth"])

SESSION_DAYS = 30
SETTINGS_KEY = "security_password"

# Very small in-memory brute-force throttle (per-process; resets on restart).
_failed_attempts: Dict[str, list] = {}
MAX_ATTEMPTS = 6
WINDOW_SECONDS = 120
LOCKOUT_SECONDS = 60


def _now_iso() -> str:
    return datetime.utcnow().isoformat()


def _hash_password(password: str, salt: str) -> str:
    return hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 200_000).hex()


def _get_setting(conn, key: str) -> Optional[str]:
    row = conn.execute("SELECT value FROM settings WHERE key = ?", (key,)).fetchone()
    return row["value"] if row else None


def _set_setting(conn, key: str, value: str) -> None:
    with conn:
        conn.execute(
            "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            (key, value),
        )


def is_password_configured() -> bool:
    conn = get_conn()
    val = _get_setting(conn, SETTINGS_KEY)
    conn.close()
    return bool(val)


def _check_password(conn, password: str) -> bool:
    raw = _get_setting(conn, SETTINGS_KEY)
    if not raw:
        return False
    try:
        salt, stored_hash = raw.split("$", 1)
    except ValueError:
        return False
    computed = _hash_password(password, salt)
    return hmac.compare_digest(computed, stored_hash)


def _create_session(conn, label: str = "") -> str:
    token = secrets.token_urlsafe(32)
    token_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
    expires_at = (datetime.utcnow() + timedelta(days=SESSION_DAYS)).isoformat()
    with conn:
        conn.execute(
            "INSERT INTO app_sessions (token_hash, created_at, expires_at, label) VALUES (?,?,?,?)",
            (token_hash, _now_iso(), expires_at, label),
        )
    return token


def validate_token(token: str) -> bool:
    if not token:
        return False
    token_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
    conn = get_conn()
    row = conn.execute("SELECT * FROM app_sessions WHERE token_hash = ?", (token_hash,)).fetchone()
    conn.close()
    if not row:
        return False
    return row["expires_at"] >= _now_iso()


def _throttle_key(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def _is_locked_out(key: str) -> bool:
    attempts = _failed_attempts.get(key, [])
    now = time.time()
    attempts = [t for t in attempts if now - t < WINDOW_SECONDS]
    _failed_attempts[key] = attempts
    return len(attempts) >= MAX_ATTEMPTS


def _register_failure(key: str) -> None:
    _failed_attempts.setdefault(key, []).append(time.time())


def _clear_failures(key: str) -> None:
    _failed_attempts.pop(key, None)


class SetupPayload(BaseModel):
    password: str


class LoginPayload(BaseModel):
    password: str
    device_label: str = ""


class ChangePasswordPayload(BaseModel):
    current_password: str
    new_password: str


class DisablePayload(BaseModel):
    current_password: str


@router.get("/status")
def auth_status():
    return {"configured": is_password_configured()}


@router.post("/setup")
def auth_setup(payload: SetupPayload):
    """Задать пароль впервые. Разрешено только пока пароль ещё не настроен —
    дальше для смены используется /change-password с текущим паролем."""
    if is_password_configured():
        raise HTTPException(409, "Пароль уже настроен. Используйте смену пароля.")
    if len(payload.password) < 4:
        raise HTTPException(400, "Пароль слишком короткий (минимум 4 символа).")
    conn = get_conn()
    salt = secrets.token_hex(16)
    _set_setting(conn, SETTINGS_KEY, f"{salt}${_hash_password(payload.password, salt)}")
    token = _create_session(conn, label="setup")
    conn.close()
    return {"ok": True, "token": token, "expires_in_days": SESSION_DAYS}


@router.post("/login")
def auth_login(payload: LoginPayload, request: Request):
    key = _throttle_key(request)
    if _is_locked_out(key):
        raise HTTPException(429, f"Слишком много попыток. Подождите {LOCKOUT_SECONDS} секунд.")
    conn = get_conn()
    if not is_password_configured():
        conn.close()
        raise HTTPException(400, "Пароль ещё не настроен.")
    if not _check_password(conn, payload.password):
        conn.close()
        _register_failure(key)
        raise HTTPException(401, "Неверный пароль.")
    _clear_failures(key)
    token = _create_session(conn, label=payload.device_label or "устройство")
    conn.close()
    return {"ok": True, "token": token, "expires_in_days": SESSION_DAYS}


@router.post("/change-password")
def change_password(payload: ChangePasswordPayload):
    conn = get_conn()
    if not _check_password(conn, payload.current_password):
        conn.close()
        raise HTTPException(401, "Текущий пароль неверен.")
    if len(payload.new_password) < 4:
        conn.close()
        raise HTTPException(400, "Новый пароль слишком короткий (минимум 4 символа).")
    salt = secrets.token_hex(16)
    _set_setting(conn, SETTINGS_KEY, f"{salt}${_hash_password(payload.new_password, salt)}")
    # Revoke all previous sessions so old tokens (e.g. on a lost/stolen device) stop working
    with conn:
        conn.execute("DELETE FROM app_sessions")
    token = _create_session(conn, label="после смены пароля")
    conn.close()
    return {"ok": True, "token": token}


@router.post("/disable")
def disable_protection(payload: DisablePayload):
    conn = get_conn()
    if not _check_password(conn, payload.current_password):
        conn.close()
        raise HTTPException(401, "Текущий пароль неверен.")
    with conn:
        conn.execute("DELETE FROM settings WHERE key = ?", (SETTINGS_KEY,))
        conn.execute("DELETE FROM app_sessions")
    conn.close()
    return {"ok": True}


@router.post("/logout")
def logout(request: Request):
    auth_header = request.headers.get("Authorization", "")
    token = auth_header.removeprefix("Bearer ").strip()
    if token:
        token_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
        conn = get_conn()
        with conn:
            conn.execute("DELETE FROM app_sessions WHERE token_hash = ?", (token_hash,))
        conn.close()
    return {"ok": True}


@router.get("/sessions")
def list_sessions():
    """Список активных устройств/сессий (без самих токенов) — чтобы видеть,
    сколько устройств сейчас впущено, и иметь возможность выйти со всех разом
    через /change-password."""
    conn = get_conn()
    rows = conn.execute("SELECT created_at, expires_at, label FROM app_sessions ORDER BY created_at DESC").fetchall()
    conn.close()
    return {"sessions": [dict(r) for r in rows]}


def auth_exempt(path: str) -> bool:
    return path.startswith("/api/auth/") or not path.startswith("/api/")


async def auth_middleware(request: Request, call_next):
    path = request.url.path
    if auth_exempt(path):
        return await call_next(request)
    if not is_password_configured():
        return await call_next(request)
    auth_header = request.headers.get("Authorization", "")
    token = auth_header.removeprefix("Bearer ").strip()
    if not validate_token(token):
        resp = JSONResponse({"detail": "Требуется вход в приложение."}, status_code=401)
        origin = request.headers.get("origin")
        if origin:
            resp.headers["Access-Control-Allow-Origin"] = origin
            resp.headers["Access-Control-Allow-Credentials"] = "true"
        return resp
    return await call_next(request)
