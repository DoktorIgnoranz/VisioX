"""Anmeldung: integrierte Benutzer (Passwort + TOTP-MFA), SSO per OIDC, Proxy-Header, API-Tokens."""
import base64
import hashlib
import json
import secrets
import sqlite3
import time
import urllib.parse

import httpx
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field

from .config import settings
from .db import get_db
from . import legal
from .mailer import get_setting, html_mail, mail_config, mail_configured, send_mail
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
            "last_login": u.get("last_login"), "created_at": u.get("created_at"),
            "terms_version": u.get("terms_version"), "terms_accepted_at": u.get("terms_accepted_at")}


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
        row = db.execute("SELECT u.*, t.id AS token_id, t.expires_at FROM api_tokens t JOIN users u ON u.id=t.user_id "
                         "WHERE t.token_hash=?", (hash_token(auth[7:].strip()),)).fetchone()
        if not row or not row["active"]:
            raise HTTPException(401, "Ungültiges API-Token")
        if row["expires_at"] and row["expires_at"] < time.strftime("%Y-%m-%d %H:%M:%S", time.gmtime()):
            raise HTTPException(401, "API-Token abgelaufen")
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
        if not path.startswith("/api/legal") and legal.terms_required(db) \
                and user.get("terms_version") != legal.terms_version(db):
            raise HTTPException(403, "TERMS_REQUIRED")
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


def _passkeys_ok() -> bool:
    from .features import passkeys_available
    return passkeys_available()


@router.get("/api/auth/status")
def auth_status(db=Depends(get_db)):
    return {"mode": settings.AUTH_MODE, "local": settings.AUTH_MODE == "app" and settings.LOCAL_LOGIN,
            "oidc": settings.OIDC_ENABLED, "oidc_button": settings.OIDC_BUTTON,
            "setup_required": settings.AUTH_MODE == "app" and settings.LOCAL_LOGIN and _no_admin(db),
            "require_mfa": settings.REQUIRE_MFA,
            "forgot": settings.AUTH_MODE == "app" and settings.LOCAL_LOGIN and mail_configured(db),
            "passkeys": _passkeys_ok(),
            "registration": settings.AUTH_MODE == "app" and settings.LOCAL_LOGIN
            and get_setting(db, "registration_open", "0") == "1"}


@router.post("/api/auth/setup")
def setup(body: SetupIn, request: Request, db=Depends(get_db)):
    """Erstes Admin-Konto anlegen (nur möglich, solange kein aktiver Admin existiert)."""
    if settings.AUTH_MODE != "app" or not settings.LOCAL_LOGIN or not _no_admin(db):
        raise HTTPException(403, "Einrichtung bereits abgeschlossen")
    if p := password_problem(body.password):
        raise HTTPException(400, p)
    if db.execute("SELECT 1 FROM users WHERE username=? COLLATE NOCASE", (body.username,)).fetchone():
        raise HTTPException(400, "Benutzername bereits vergeben")
    # Der Betreiber legt die AGB selbst fest – das erste Admin-Konto gilt als zugestimmt
    uid = db.execute("INSERT INTO users(subject, username, name, email, password_hash, is_admin, terms_version, "
                     "terms_accepted_at) VALUES(?,?,?,?,?,1,?,CURRENT_TIMESTAMP)",
                     ("local:" + body.username.lower(), body.username, body.name or body.username, body.email,
                      hash_password(body.password), legal.terms_version(db))).lastrowid
    user = dict(db.execute("SELECT * FROM users WHERE id=?", (uid,)).fetchone())
    start_session(request, db, user)
    return user_public(user)


@router.post("/api/auth/login")
def login_local(body: LoginIn, request: Request, db=Depends(get_db)):
    if settings.AUTH_MODE != "app" or not settings.LOCAL_LOGIN:
        raise HTTPException(400, "Lokale Anmeldung ist deaktiviert")
    ip = request.client.host if request.client else "?"
    keys = ("u:" + body.username.lower(), "ip:" + ip)
    if throttle.blocked(keys[0]) or throttle.blocked(keys[1], 20):  # 5 pro Konto, 20 pro IP-Adresse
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


# ------------------------------------------------------------------ Passwort vergessen
RESET_MINUTES = 60


class ForgotIn(BaseModel):
    login: str = Field(min_length=1, max_length=200)


class ResetIn(BaseModel):
    token: str = Field(min_length=10, max_length=200)
    password: str = Field(max_length=200)


def create_reset_mail(db, user: dict) -> tuple:
    """Erzeugt ein Einmal-Token und liefert (Mail-Konfiguration, Empfänger, Betreff, Text, HTML)."""
    token = secrets.token_urlsafe(32)
    db.execute("UPDATE reset_tokens SET used=1 WHERE user_id=? AND used=0", (user["id"],))
    db.execute("INSERT INTO reset_tokens(user_id, token_hash, expires_at) VALUES(?,?,?)",
               (user["id"], hash_token(token), time.time() + RESET_MINUTES * 60))
    link = f"{settings.BASE_URL}/#/reset?token={token}"
    name = user["name"] or user["username"]
    text = (f"Hallo {name},\n\nfür dein VisioX-Konto ({user['username']}) wurde das Zurücksetzen des Passworts angefordert.\n\n"
            f"Neues Passwort festlegen: {link}\n\nDer Link ist {RESET_MINUTES} Minuten gültig und kann nur einmal verwendet werden.\n"
            "Falls du das nicht angefordert hast, kannst du diese E-Mail ignorieren.\n\nMade by Behle-Tech")
    html = html_mail("Passwort zurücksetzen",
                     f"<p>Hallo {name},</p><p>für dein VisioX-Konto <strong>{user['username']}</strong> wurde das Zurücksetzen "
                     f"des Passworts angefordert.</p><p style='margin:24px 0'><a href='{link}' style='background:#1d3557;color:#fff;"
                     f"padding:12px 20px;border-radius:8px;text-decoration:none'>Neues Passwort festlegen</a></p>"
                     f"<p style='font-size:13px;color:#667085'>Der Link ist {RESET_MINUTES} Minuten gültig und nur einmal verwendbar. "
                     "Falls du das nicht angefordert hast, ignoriere diese E-Mail einfach.</p>")
    return mail_config(db), user["email"], "VisioX – Passwort zurücksetzen", text, html


def _send_reset(cfg, to, subject, text, html):
    try:
        send_mail(cfg, to, subject, text, html)
    except Exception as e:  # Fehler nur protokollieren – keine Rückmeldung an anonyme Anfragen
        print(f"[VisioX] Reset-Mail an {to} fehlgeschlagen: {e}", flush=True)


@router.post("/api/auth/forgot")
def forgot(body: ForgotIn, request: Request, bg: BackgroundTasks, db=Depends(get_db)):
    """Sendet einen Link zum Zurücksetzen. Antwortet immer gleich, damit keine Konten erraten werden können."""
    if settings.AUTH_MODE != "app" or not settings.LOCAL_LOGIN or not mail_configured(db):
        raise HTTPException(400, "Passwort-Zurücksetzen per E-Mail ist nicht eingerichtet")
    ip = request.client.host if request.client else "?"
    key_ip, key_u = "forgot-ip:" + ip, "forgot-u:" + body.login.strip().lower()
    if throttle.blocked(key_ip) or throttle.blocked(key_u):
        raise HTTPException(429, "Zu viele Anfragen – bitte später erneut versuchen")
    throttle.fail(key_ip)
    throttle.fail(key_u)
    login = body.login.strip()
    row = db.execute("SELECT * FROM users WHERE (username=? COLLATE NOCASE OR lower(email)=lower(?)) "
                     "AND password_hash IS NOT NULL AND active=1 AND email IS NOT NULL AND email<>'' LIMIT 1",
                     (login, login)).fetchone()
    if row:
        bg.add_task(_send_reset, *create_reset_mail(db, dict(row)))
    return {"ok": True, "message": "Falls ein passendes Konto mit E-Mail-Adresse existiert, wurde eine E-Mail versendet."}


def _reset_row(db, token: str):
    r = db.execute("SELECT * FROM reset_tokens WHERE token_hash=?", (hash_token(token),)).fetchone()
    if not r or r["used"] or r["expires_at"] < time.time():
        return None
    return r


@router.get("/api/auth/reset/check")
def reset_check(token: str, db=Depends(get_db)):
    r = _reset_row(db, token)
    if not r:
        raise HTTPException(400, "Der Link ist ungültig oder abgelaufen")
    u = db.execute("SELECT username FROM users WHERE id=?", (r["user_id"],)).fetchone()
    return {"ok": True, "username": u["username"] if u else None}


@router.post("/api/auth/reset")
def reset_password(body: ResetIn, db=Depends(get_db)):
    r = _reset_row(db, body.token)
    if not r:
        raise HTTPException(400, "Der Link ist ungültig oder abgelaufen")
    if p := password_problem(body.password):
        raise HTTPException(400, p)
    db.execute("UPDATE reset_tokens SET used=1 WHERE id=?", (r["id"],))
    db.execute("UPDATE users SET password_hash=?, must_change_pw=0, session_epoch=session_epoch+1 WHERE id=?",
               (hash_password(body.password), r["user_id"]))
    u = db.execute("SELECT username FROM users WHERE id=?", (r["user_id"],)).fetchone()
    if u and u["username"]:
        throttle.reset("u:" + u["username"].lower())  # Sperre nach Fehlversuchen aufheben
    return {"ok": True}
