"""Authentifizierung: OIDC (SSO), Proxy-Header oder ohne Login + API-Tokens für Apps."""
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

from .config import settings
from .db import get_db

router = APIRouter()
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


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def upsert_user(db: sqlite3.Connection, subject: str, email: str | None, name: str | None) -> dict:
    db.execute("INSERT INTO users(subject, email, name) VALUES(?,?,?) "
               "ON CONFLICT(subject) DO UPDATE SET email=excluded.email, name=excluded.name",
               (subject, email, name))
    row = db.execute("SELECT * FROM users WHERE subject=?", (subject,)).fetchone()
    db.commit()
    return dict(row)


def current_user(request: Request, db: sqlite3.Connection = Depends(get_db)) -> dict:
    auth = request.headers.get("authorization", "")
    if auth.lower().startswith("bearer "):
        th = hash_token(auth[7:].strip())
        row = db.execute("SELECT u.*, t.id AS token_id FROM api_tokens t JOIN users u ON u.id=t.user_id "
                         "WHERE t.token_hash=?", (th,)).fetchone()
        if not row:
            raise HTTPException(401, "Ungültiges API-Token")
        db.execute("UPDATE api_tokens SET last_used=CURRENT_TIMESTAMP WHERE id=?", (row["token_id"],))
        return dict(row)
    if settings.AUTH_MODE == "none":
        return upsert_user(db, "local", None, "Lokaler Benutzer")
    if settings.AUTH_MODE == "header":
        email = request.headers.get(settings.HEADER_USER)
        if email:
            return upsert_user(db, "hdr:" + email.lower(), email, request.headers.get(settings.HEADER_NAME) or email)
        raise HTTPException(401, "Kein Benutzer-Header vom Proxy")
    uid = request.session.get("uid")
    if uid and request.session.get("exp", 0) > time.time():
        row = db.execute("SELECT * FROM users WHERE id=?", (uid,)).fetchone()
        if row:
            return dict(row)
    raise HTTPException(401, "Nicht angemeldet")


@router.get("/auth/login")
def login(request: Request):
    if settings.AUTH_MODE != "oidc":
        return RedirectResponse("/")
    d = _get_discovery()
    state, nonce, verifier = secrets.token_urlsafe(24), secrets.token_urlsafe(24), secrets.token_urlsafe(48)
    request.session["oidc"] = {"state": state, "nonce": nonce, "verifier": verifier}
    params = {
        "response_type": "code",
        "client_id": settings.OIDC_CLIENT_ID,
        "redirect_uri": settings.BASE_URL + "/auth/callback",
        "scope": settings.OIDC_SCOPES,
        "state": state,
        "nonce": nonce,
        "code_challenge": _b64url(hashlib.sha256(verifier.encode()).digest()),
        "code_challenge_method": "S256",
    }
    return RedirectResponse(d["authorization_endpoint"] + "?" + urllib.parse.urlencode(params))


@router.get("/auth/callback")
def callback(request: Request, code: str = "", state: str = "", error: str = "",
             db: sqlite3.Connection = Depends(get_db)):
    if error:
        raise HTTPException(400, f"SSO-Fehler: {error}")
    st = request.session.pop("oidc", None)
    if not st or not code or state != st["state"]:
        raise HTTPException(400, "Ungültiger Login-Status – bitte erneut anmelden")
    d = _get_discovery()
    r = httpx.post(d["token_endpoint"], timeout=15, data={
        "grant_type": "authorization_code",
        "code": code,
        "redirect_uri": settings.BASE_URL + "/auth/callback",
        "client_id": settings.OIDC_CLIENT_ID,
        "client_secret": settings.OIDC_CLIENT_SECRET,
        "code_verifier": st["verifier"],
    })
    if r.status_code != 200:
        raise HTTPException(400, "Token-Abruf beim Identity Provider fehlgeschlagen")
    tok = r.json()
    # Das ID-Token kommt direkt per TLS vom Token-Endpunkt (OIDC Core 3.1.3.7) -> Claims prüfen
    claims = _jwt_payload(tok["id_token"])
    aud = claims.get("aud")
    aud_ok = settings.OIDC_CLIENT_ID in (aud if isinstance(aud, list) else [aud])
    if claims.get("iss") != d.get("issuer") or not aud_ok or claims.get("nonce") != st["nonce"] \
            or claims.get("exp", 0) < time.time():
        raise HTTPException(400, "ID-Token ungültig")
    if d.get("userinfo_endpoint") and tok.get("access_token"):
        try:
            ui = httpx.get(d["userinfo_endpoint"], timeout=10,
                           headers={"Authorization": "Bearer " + tok["access_token"]})
            if ui.status_code == 200:
                claims = {**ui.json(), **claims}
        except httpx.HTTPError:
            pass
    email = (claims.get("email") or claims.get("preferred_username") or "").lower()
    if settings.OIDC_ALLOWED_EMAILS and email not in settings.OIDC_ALLOWED_EMAILS:
        raise HTTPException(403, "Dieser Benutzer ist nicht freigeschaltet")
    if settings.OIDC_ALLOWED_GROUPS:
        groups = claims.get(settings.OIDC_GROUPS_CLAIM) or []
        if not set(groups) & set(settings.OIDC_ALLOWED_GROUPS):
            raise HTTPException(403, "Benutzer ist in keiner freigegebenen Gruppe")
    user = upsert_user(db, "oidc:" + claims["sub"], email or None,
                       claims.get("name") or claims.get("preferred_username") or email)
    request.session["uid"] = user["id"]
    request.session["exp"] = time.time() + settings.SESSION_DAYS * 86400
    return RedirectResponse("/")


@router.get("/auth/logout")
def logout(request: Request):
    request.session.clear()
    if settings.AUTH_MODE == "oidc":
        try:
            end = _get_discovery().get("end_session_endpoint")
            if end:
                return RedirectResponse(end + "?" + urllib.parse.urlencode(
                    {"client_id": settings.OIDC_CLIENT_ID, "post_logout_redirect_uri": settings.BASE_URL + "/"}))
        except httpx.HTTPError:
            pass
    return RedirectResponse("/")
