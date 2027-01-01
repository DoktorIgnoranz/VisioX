"""Eigenes Konto (Profil, Passwort, MFA, Einstellungen, API-Tokens) und Benutzerverwaltung für Admins."""
import json
import secrets
import time

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field

from .auth import admin_user, current_user, hash_token, start_session, user_public
from .config import settings
from .db import get_db
from .security import (hash_code, hash_password, new_recovery_codes, new_totp_secret, otpauth_uri,
                       password_problem, qr_svg, verify_password, verify_totp)

router = APIRouter()
IMG_DIR = settings.DATA_DIR / "images"


def _reload(db, uid) -> dict:
    return dict(db.execute("SELECT * FROM users WHERE id=?", (uid,)).fetchone())


# ------------------------------------------------------------------ eigenes Konto
@router.get("/api/me")
def me(db=Depends(get_db), user=Depends(current_user)):
    out = user_public(user)
    out["settings"] = json.loads(user["settings"] or "{}")
    out["auth_mode"] = settings.AUTH_MODE
    out["oidc"] = settings.OIDC_ENABLED
    out["require_mfa"] = settings.REQUIRE_MFA
    from . import legal
    out["lang"] = user.get("lang") or "auto"
    out["terms_required"] = bool(legal.terms_required(db) and user.get("terms_version") != legal.terms_version(db))
    out["mfa_setup_required"] = bool(settings.REQUIRE_MFA and user["password_hash"] and not user["totp_enabled"])
    return out


@router.put("/api/me/settings")
def put_settings(body: dict, db=Depends(get_db), user=Depends(current_user)):
    raw = json.dumps(body)
    if len(raw) > 50_000:
        raise HTTPException(400, "Einstellungen zu groß")
    db.execute("UPDATE users SET settings=? WHERE id=?", (raw, user["id"]))
    return body


class ProfileIn(BaseModel):
    name: str | None = Field(None, max_length=100)
    email: str | None = Field(None, max_length=200)


@router.patch("/api/account/profile")
def profile(body: ProfileIn, db=Depends(get_db), user=Depends(current_user)):
    for k, v in body.model_dump(exclude_unset=True).items():
        db.execute(f"UPDATE users SET {k}=? WHERE id=?", (v, user["id"]))
    return user_public(_reload(db, user["id"]))


class PasswordIn(BaseModel):
    current: str = Field(max_length=200)
    new: str = Field(max_length=200)


@router.post("/api/account/password")
def change_password(body: PasswordIn, request: Request, db=Depends(get_db), user=Depends(current_user)):
    if not user["password_hash"]:
        raise HTTPException(400, "Dieses Konto meldet sich per SSO an")
    if not verify_password(body.current, user["password_hash"]):
        raise HTTPException(400, "Aktuelles Passwort ist falsch")
    if p := password_problem(body.new):
        raise HTTPException(400, p)
    db.execute("UPDATE users SET password_hash=?, must_change_pw=0, session_epoch=session_epoch+1 WHERE id=?",
               (hash_password(body.new), user["id"]))
    start_session(request, db, _reload(db, user["id"]))  # andere Sitzungen werden abgemeldet
    return {"ok": True}


@router.post("/api/account/mfa/setup")
def mfa_setup(request: Request, user=Depends(current_user)):
    if not user["password_hash"]:
        raise HTTPException(400, "MFA für SSO-Konten wird beim Identity Provider eingerichtet")
    secret = new_totp_secret()
    request.session["totp_setup"] = secret
    uri = otpauth_uri(secret, user["username"] or user["email"] or str(user["id"]), settings.APP_NAME)
    return {"secret": secret, "uri": uri, "qr_svg": qr_svg(uri)}


@router.post("/api/account/mfa/enable")
def mfa_enable(body: dict, request: Request, db=Depends(get_db), user=Depends(current_user)):
    secret = request.session.get("totp_setup")
    if not secret:
        raise HTTPException(400, "Bitte Einrichtung neu starten")
    step = verify_totp(secret, str(body.get("code", "")))
    if step is None:
        raise HTTPException(400, "Code ungültig – Uhrzeit am Handy prüfen und erneut versuchen")
    codes = new_recovery_codes()
    db.execute("UPDATE users SET totp_secret=?, totp_enabled=1, totp_last_step=?, recovery_codes=? WHERE id=?",
               (secret, step, json.dumps([hash_code(c) for c in codes]), user["id"]))
    request.session.pop("totp_setup", None)
    return {"recovery_codes": codes}


@router.post("/api/account/mfa/disable")
def mfa_disable(body: dict, db=Depends(get_db), user=Depends(current_user)):
    if settings.REQUIRE_MFA:
        raise HTTPException(400, "MFA ist auf diesem Server verpflichtend")
    if not verify_password(str(body.get("password", "")), user["password_hash"]):
        raise HTTPException(400, "Passwort falsch")
    db.execute("UPDATE users SET totp_enabled=0, totp_secret=NULL, recovery_codes=NULL WHERE id=?", (user["id"],))
    return {"ok": True}


@router.post("/api/account/mfa/recovery")
def mfa_recovery(body: dict, db=Depends(get_db), user=Depends(current_user)):
    if not user["totp_enabled"]:
        raise HTTPException(400, "MFA ist nicht aktiv")
    step = verify_totp(user["totp_secret"], str(body.get("code", "")), user["totp_last_step"])
    if step is None:
        raise HTTPException(400, "Code ungültig")
    codes = new_recovery_codes()
    db.execute("UPDATE users SET recovery_codes=?, totp_last_step=? WHERE id=?",
               (json.dumps([hash_code(c) for c in codes]), step, user["id"]))
    return {"recovery_codes": codes}


# ------------------------------------------------------------------ API-Tokens
class TokenIn(BaseModel):
    name: str = Field("App", max_length=80)
    expires_days: int | None = Field(None, ge=1, le=3650)  # None = unbegrenzt


@router.get("/api/tokens")
def list_tokens(db=Depends(get_db), user=Depends(current_user)):
    return [dict(r) for r in db.execute("SELECT id, name, created_at, last_used, expires_at FROM api_tokens WHERE user_id=?",
                                         (user["id"],))]


@router.post("/api/tokens", status_code=201)
def create_token(body: TokenIn, db=Depends(get_db), user=Depends(current_user)):
    tok = "vx_" + secrets.token_urlsafe(32)
    exp = None
    if body.expires_days:
        exp = time.strftime("%Y-%m-%d %H:%M:%S", time.gmtime(time.time() + body.expires_days * 86400))
    cur = db.execute("INSERT INTO api_tokens(user_id, name, token_hash, expires_at) VALUES(?,?,?,?)",
                     (user["id"], body.name, hash_token(tok), exp))
    return {"id": cur.lastrowid, "name": body.name, "token": tok, "expires_at": exp}


@router.delete("/api/tokens/{tok_id}", status_code=204)
def delete_token(tok_id: int, db=Depends(get_db), user=Depends(current_user)):
    db.execute("DELETE FROM api_tokens WHERE id=? AND user_id=?", (tok_id, user["id"]))
    return Response(status_code=204)


# ------------------------------------------------------------------ Benutzerverwaltung (Admin)
class UserCreate(BaseModel):
    username: str = Field(min_length=3, max_length=50, pattern=r"^[A-Za-z0-9._@-]+$")
    password: str = Field(max_length=200)
    name: str | None = Field(None, max_length=100)
    email: str | None = Field(None, max_length=200)
    is_admin: bool = False
    must_change_pw: bool = True


class UserPatch(BaseModel):
    name: str | None = Field(None, max_length=100)
    email: str | None = Field(None, max_length=200)
    is_admin: bool | None = None
    active: bool | None = None
    password: str | None = Field(None, max_length=200)
    must_change_pw: bool | None = None


def _active_admins(db) -> int:
    return db.execute("SELECT COUNT(*) FROM users WHERE is_admin=1 AND active=1").fetchone()[0]


@router.get("/api/admin/users")
def admin_list(db=Depends(get_db), admin=Depends(admin_user)):
    rows = db.execute("SELECT u.*, (SELECT COUNT(*) FROM trainings t WHERE t.user_id=u.id) AS trainings "
                      "FROM users u ORDER BY u.id").fetchall()
    return [{**user_public(dict(r)), "trainings": r["trainings"]} for r in rows]


@router.post("/api/admin/users", status_code=201)
def admin_create(body: UserCreate, db=Depends(get_db), admin=Depends(admin_user)):
    if p := password_problem(body.password):
        raise HTTPException(400, p)
    if db.execute("SELECT 1 FROM users WHERE username=? COLLATE NOCASE OR subject=?",
                  (body.username, "local:" + body.username.lower())).fetchone():
        raise HTTPException(400, "Benutzername bereits vergeben")
    uid = db.execute("INSERT INTO users(subject, username, name, email, password_hash, is_admin, must_change_pw) "
                     "VALUES(?,?,?,?,?,?,?)", ("local:" + body.username.lower(), body.username,
                                               body.name or body.username, body.email, hash_password(body.password),
                                               int(body.is_admin), int(body.must_change_pw))).lastrowid
    return user_public(_reload(db, uid))


@router.patch("/api/admin/users/{uid}")
def admin_patch(uid: int, body: UserPatch, db=Depends(get_db), admin=Depends(admin_user)):
    target = db.execute("SELECT * FROM users WHERE id=?", (uid,)).fetchone()
    if not target:
        raise HTTPException(404, "Benutzer nicht gefunden")
    data = body.model_dump(exclude_unset=True)
    if uid == admin["id"] and (data.get("is_admin") is False or data.get("active") is False):
        raise HTTPException(400, "Eigene Admin-Rechte bzw. eigenes Konto können nicht entzogen werden")
    if target["is_admin"] and (data.get("is_admin") is False or data.get("active") is False) and _active_admins(db) <= 1:
        raise HTTPException(400, "Es muss mindestens ein aktiver Administrator bleiben")
    if "password" in data:
        pw = data.pop("password")
        if pw:
            if p := password_problem(pw):
                raise HTTPException(400, p)
            db.execute("UPDATE users SET password_hash=?, session_epoch=session_epoch+1, must_change_pw=? WHERE id=?",
                       (hash_password(pw), int(data.pop("must_change_pw", True)), uid))
    for k in ("name", "email", "is_admin", "active", "must_change_pw"):
        if k in data and data[k] is not None:
            v = int(data[k]) if isinstance(data[k], bool) else data[k]
            db.execute(f"UPDATE users SET {k}=? WHERE id=?", (v, uid))
    if data.get("active") is False:
        db.execute("UPDATE users SET session_epoch=session_epoch+1 WHERE id=?", (uid,))
    return user_public(_reload(db, uid))


@router.post("/api/admin/users/{uid}/reset-mfa")
def admin_reset_mfa(uid: int, db=Depends(get_db), admin=Depends(admin_user)):
    db.execute("UPDATE users SET totp_enabled=0, totp_secret=NULL, recovery_codes=NULL, "
               "session_epoch=session_epoch+1 WHERE id=?", (uid,))
    return user_public(_reload(db, uid))


@router.delete("/api/admin/users/{uid}", status_code=204)
def admin_delete(uid: int, db=Depends(get_db), admin=Depends(admin_user)):
    if uid == admin["id"]:
        raise HTTPException(400, "Das eigene Konto kann nicht gelöscht werden")
    for (sid,) in db.execute("SELECT s.id FROM series s JOIN trainings t ON t.id=s.training_id WHERE t.user_id=?",
                             (uid,)).fetchall():
        for kind in ("orig", "rect"):
            (IMG_DIR / f"{sid}_{kind}.jpg").unlink(missing_ok=True)
    from .extras import delete_user_files
    delete_user_files(db, uid)
    db.execute("DELETE FROM users WHERE id=?", (uid,))
    return Response(status_code=204)
