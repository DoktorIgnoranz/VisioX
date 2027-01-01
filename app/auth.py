"""Anmeldung: integrierte Benutzer (Passwort + TOTP-MFA), SSO per OIDC, Proxy-Header, API-Tokens."""
import base64
import hashlib
import json
import secrets
import sqlite3
import time
import urllib.parse

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field

from .config import settings
from .db import get_db
from .security import hash_code, throttle, verify_password, verify_totp, hash_password, password_problem

router = APIRouter()

# Pfade, die auch bei „Passwort ändern“ / „MFA einrichten“-Pflicht erreichbar bleiben
_RESTRICTED_OK = ("/api/me", "/api/account/", "/api/auth/", "/api/config", "/api/targets")


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def user_public(u: dict) -> dict:
    src = u["subject"].split(":", 1)[0] if ":" in u["subject"] else u["subject"]
    return {"id": u["id"], "username": u.get("username"), "name": u.get("name"), "email": u.get("email"),
            "is_admin": bool(u.get("is_admin")), "active": bool(u.get("active", 1)),
            "mfa_enabled": bool(u.get("totp_enabled")), "must_change_pw": bool(u.get("must_change_pw")),
            "has_password": bool(u.get("password_hash")), "source": src,
            "last_login": u.get("last_login"), "created_at": u.get("created_at")}


def _no_admin(db) -> bool:
    return db.execute("SELECT COUNT(*) FROM users WHERE is_admin=1 AND active=1").fetchone()[0] == 0


def upsert_user(db: sqlite3.Connection, subject: str, email: str | None, name: str | None,
                is_admin: bool | None = None) -> dict:
    row = db.execute("SELECT * FROM users WHERE subject=?", (subject,)).fetchone()
    if row:
        db.execute("UPDATE users SET email=COALESCE(?, email), name=COALESCE(?, name) WHERE id=?",
                   (email, name, row["id"]))
        uid = row["id"]
    else:
        uid = db.execute("INSERT INTO users(subject, email, name) VALUES(?,?,?)", (subject, email, name)).lastrowid
    if is_admin is not None:
        db.execute("UPDATE users SET is_admin=? WHERE id=?", (1 if is_admin else 0, uid))
    if _no_admin(db):
        db.execute("UPDATE users SET is_admin=1 WHERE id=?", (uid,))  # erster Benutzer wird Admin
    db.commit()
    return dict(db.execute("SELECT * FROM users WHERE id=?", (uid,)).fetchone())


def start_session(request: Request, db, user: dict):
    request.session.clear()
    request.session.update(uid=user["id"], epoch=user["session_epoch"],
                           exp=time.time() + settings.SESSION_DAYS * 86400)
    db.execute("UPDATE users SET last_login=CURRENT_TIMESTAMP WHERE id=?", (user["id"],))


def current_user(request: Request, db: sqlite3.Connection = Depends(get_db)) -> dict:
    auth = request.headers.get("authorization", "")
    if auth.lower().startswith("bearer "):
        row = db.execute("SELECT u.*, t.id AS token_id FROM api_tokens t JOIN users u ON u.id=t.user_id "
                         "WHERE t.token_hash=?", (hash_token(auth[7:].strip()),)).fetchone()
        if not row or not row["active"]:
            raise HTTPException(401, "Ungültiges API-Token")
        db.execute("UPDATE api_tokens SET last_used=CURRENT_TIMESTAMP WHERE id=?", (row["token_id"],))
        return dict(row)
    if settings.AUTH_MODE == "none":
        return upsert_user(db, "local", None, "Lokaler Benutzer", is_admin=True)
    if settings.AUTH_MODE == "header":
        email = request.headers.get(settings.HEADER_USER)
        if not email:
            raise HTTPException(401, "Kein Benutzer-Header vom Proxy")
        user = upsert_user(db, "hdr:" + email.lower(), email, request.headers.get(settings.HEADER_NAME) or email)
    else:
        uid = request.session.get("uid")
        row = db.execute("SELECT * FROM users WHERE id=?", (uid,)).fetchone() if uid else None
        if not row or request.session.get("exp", 0) < time.time() \
                or request.session.get("epoch") != row["session_epoch"]:
            raise HTTPException(401, "Nicht angemeldet")
        user = dict(row)
    if not user["active"]:
        raise HTTPException(403, "Benutzer ist deaktiviert")
    path = request.url.path
    if not path.startswith(_RESTRICTED_OK):
        if user["must_change_pw"]:
            raise HTTPException(403, "PASSWORD_CHANGE_REQUIRED")
        if settings.REQUIRE_MFA and user["password_hash"] and not user["totp_enabled"]:
            raise HTTPException(403, "MFA_SETUP_REQUIRED")
    return user


def admin_user(user=Depends(current_user)) -> dict:
    if not user["is_admin"]:
        raise HTTPException(403, "Nur für Administratoren")
    return user


# ------------------------------------------------------------------ lokale Anmeldung
class LoginIn(BaseModel):
    username: str = Field(max_length=100)
    password: str = Field(max_length=200)


class MfaIn(BaseModel):
    code: str = Field(max_length=40)


class SetupIn(BaseModel):
    username: str = Field(min_length=3, max_length=50, pattern=r"^[A-Za-z0-9._@-]+$")
    password: str = Field(max_length=200)
    name: str | None = Field(None, max_length=100)
    email: str | None = Field(None, max_length=200)


@router.get("/api/auth/status")
def auth_status(db=Depends(get_db)):
    return {"mode": settings.AUTH_MODE, "local": settings.AUTH_MODE == "app" and settings.LOCAL_LOGIN,
            "oidc": settings.OIDC_ENABLED, "oidc_button": settings.OIDC_BUTTON,
            "setup_required": settings.AUTH_MODE == "app" and settings.LOCAL_LOGIN and _no_admin(db),
            "require_mfa": settings.REQUIRE_MFA}


@router.post("/api/auth/setup")
def setup(body: SetupIn, request: Request, db=Depends(get_db)):
    """Erstes Admin-Konto anlegen (nur möglich, solange kein aktiver Admin existiert)."""
    if settings.AUTH_MODE != "app" or not settings.LOCAL_LOGIN or not _no_admin(db):
        raise HTTPException(403, "Einrichtung bereits abgeschlossen")
    if p := password_problem(body.password):
        raise HTTPException(400, p)
    if db.execute("SELECT 1 FROM users WHERE username=? COLLATE NOCASE", (body.username,)).fetchone():
        raise HTTPException(400, "Benutzername bereits vergeben")
    uid = db.execute("INSERT INTO users(subject, username, name, email, password_hash, is_admin) "
                     "VALUES(?,?,?,?,?,1)", ("local:" + body.username.lower(), body.username,
                                             body.name or body.username, body.email, hash_password(body.password))
                     ).lastrowid
    user = dict(db.execute("SELECT * FROM users WHERE id=?", (uid,)).fetchone())
    start_session(request, db, user)
    return user_public(user)


@router.post("/api/auth/login")
def login_local(body: LoginIn, request: Request, db=Depends(get_db)):
    if settings.AUTH_MODE != "app" or not settings.LOCAL_LOGIN:
        raise HTTPException(400, "Lokale Anmeldung ist deaktiviert")
    ip = request.client.host if request.client else "?"
    keys = ("u:" + body.username.lower(), "ip:" + ip)
    if any(throttle.blocked(k) for k in keys):
        raise HTTPException(429, "Zu viele Fehlversuche – bitte in einigen Minuten erneut versuchen")
    row = db.execute("SELECT * FROM users WHERE username=? COLLATE NOCASE", (body.username.strip(),)).fetchone()
    if not verify_password(body.password, row["password_hash"] if row else None) or not row["active"]:
        for k in keys:
            throttle.fail(k)
        raise HTTPException(401, "Benutzername oder Passwort falsch")
    user = dict(row)
    if user["totp_enabled"]:
        request.session.clear()
        request.session["pending"] = {"uid": user["id"], "exp": time.time() + 300}
        return {"mfa_required": True}
    for k in keys:
        throttle.reset(k)
    start_session(request, db, user)
    return {"mfa_required": False, "user": user_public(user)}


@router.post("/api/auth/mfa")
def login_mfa(body: MfaIn, request: Request, db=Depends(get_db)):
    p = request.session.get("pending")
    if not p or p["exp"] < time.time():
        raise HTTPException(401, "Anmeldung abgelaufen – bitte erneut anmelden")
    key = f"mfa:{p['uid']}"
    if throttle.blocked(key):
        raise HTTPException(429, "Zu viele Fehlversuche – bitte in einigen Minuten erneut versuchen")
    user = dict(db.execute("SELECT * FROM users WHERE id=?", (p["uid"],)).fetchone())
    step = verify_totp(user["totp_secret"], body.code, user["totp_last_step"])
    if step is not None:
        db.execute("UPDATE users SET totp_last_step=? WHERE id=?", (step, user["id"]))
    else:
        codes = json.loads(user["recovery_codes"] or "[]")
        h = hash_code(body.code)
        if h not in codes:
            throttle.fail(key)
            raise HTTPException(401, "Code ungültig")
        codes.remove(h)
        db.execute("UPDATE users SET recovery_codes=? WHERE id=?", (json.dumps(codes), user["id"]))
    throttle.reset(key)
    start_session(request, db, user)
    return {"user": user_public(user)}


@router.post("/api/auth/logout")
def logout_api(request: Request):
    request.session.clear()
    return {"ok": True}


# ------------------------------------------------------------------ SSO (OIDC)
_discovery: dict | None = None
_discovery_ts = 0.0


def _get_discovery() -> dict:
    global _discovery, _discovery_ts
    if _discovery is None or time.time() - _discovery_ts > 3600:
        r = httpx.get(settings.OIDC_DISCOVERY_URL, timeout=10)
        r.raise_for_status()
        _discovery, _discovery_ts = r.json(), time.time()
    return _discovery


def _b64url(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()


def _jwt_payload(token: str) -> dict:
    part = token.split(".")[1]
    part += "=" * (-len(part) % 4)
    return json.loads(base64.urlsafe_b64decode(part))


@router.get("/auth/login")
def oidc_login(request: Request):
    if not settings.OIDC_ENABLED:
        return RedirectResponse("/")
    d = _get_discovery()
    state, nonce, verifier = secrets.token_urlsafe(24), secrets.token_urlsafe(24), secrets.token_urlsafe(48)
    request.session["oidc"] = {"state": state, "nonce": nonce, "verifier": verifier}
    params = {"response_type": "code", "client_id": settings.OIDC_CLIENT_ID,
              "redirect_uri": settings.BASE_URL + "/auth/callback", "scope": settings.OIDC_SCOPES,
              "state": state, "nonce": nonce, "code_challenge_method": "S256",
              "code_challenge": _b64url(hashlib.sha256(verifier.encode()).digest())}
    return RedirectResponse(d["authorization_endpoint"] + "?" + urllib.parse.urlencode(params))


@router.get("/auth/callback")
def oidc_callback(request: Request, code: str = "", state: str = "", error: str = "",
                  db: sqlite3.Connection = Depends(get_db)):
    if error:
        raise HTTPException(400, f"SSO-Fehler: {error}")
    st = request.session.pop("oidc", None)
    if not st or not code or state != st["state"]:
        raise HTTPException(400, "Ungültiger Login-Status – bitte erneut anmelden")
    d = _get_discovery()
    r = httpx.post(d["token_endpoint"], timeout=15, data={
        "grant_type": "authorization_code", "code": code, "redirect_uri": settings.BASE_URL + "/auth/callback",
        "client_id": settings.OIDC_CLIENT_ID, "client_secret": settings.OIDC_CLIENT_SECRET,
        "code_verifier": st["verifier"]})
    if r.status_code != 200:
        raise HTTPException(400, "Token-Abruf beim Identity Provider fehlgeschlagen")
    tok = r.json()
    # ID-Token kommt direkt per TLS vom Token-Endpunkt (OIDC Core 3.1.3.7) -> Claims prüfen
    claims = _jwt_payload(tok["id_token"])
    aud = claims.get("aud")
    if claims.get("iss") != d.get("issuer") or settings.OIDC_CLIENT_ID not in (aud if isinstance(aud, list) else [aud]) \
            or claims.get("nonce") != st["nonce"] or claims.get("exp", 0) < time.time():
        raise HTTPException(400, "ID-Token ungültig")
    if d.get("userinfo_endpoint") and tok.get("access_token"):
        try:
            ui = httpx.get(d["userinfo_endpoint"], timeout=10, headers={"Authorization": "Bearer " + tok["access_token"]})
            if ui.status_code == 200:
                claims = {**ui.json(), **claims}
        except httpx.HTTPError:
            pass
    email = (claims.get("email") or claims.get("preferred_username") or "").lower()
    groups = claims.get(settings.OIDC_GROUPS_CLAIM) or []
    if settings.OIDC_ALLOWED_EMAILS and email not in settings.OIDC_ALLOWED_EMAILS:
        raise HTTPException(403, "Dieser Benutzer ist nicht freigeschaltet")
    if settings.OIDC_ALLOWED_GROUPS and not set(groups) & set(settings.OIDC_ALLOWED_GROUPS):
        raise HTTPException(403, "Benutzer ist in keiner freigegebenen Gruppe")
    subject = "oidc:" + claims["sub"]
    exists = db.execute("SELECT 1 FROM users WHERE subject=?", (subject,)).fetchone()
    if not exists and not settings.OIDC_AUTO_CREATE:
        raise HTTPException(403, "Kein Konto vorhanden – bitte Administrator kontaktieren")
    is_admin = bool(set(groups) & set(settings.OIDC_ADMIN_GROUPS)) if settings.OIDC_ADMIN_GROUPS else None
    user = upsert_user(db, subject, email or None,
                       claims.get("name") or claims.get("preferred_username") or email, is_admin)
    if not user["active"]:
        raise HTTPException(403, "Benutzer ist deaktiviert")
    start_session(request, db, user)
    return RedirectResponse("/")


@router.get("/auth/logout")
def logout(request: Request):
    request.session.clear()
    if settings.OIDC_ENABLED:
        try:
            end = _get_discovery().get("end_session_endpoint")
            if end:
                return RedirectResponse(end + "?" + urllib.parse.urlencode(
                    {"client_id": settings.OIDC_CLIENT_ID, "post_logout_redirect_uri": settings.BASE_URL + "/"}))
        except httpx.HTTPError:
            pass
    return RedirectResponse("/")
