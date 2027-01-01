"""Admin-Funktionen: E-Mail-Einstellungen, Hilfe bei gesperrten Konten, Backup & Restore."""

import json
import shutil
import sqlite3
import tempfile
import time
import zipfile
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from starlette.background import BackgroundTask

from .auth import admin_user, create_reset_mail
from .config import settings
from .db import DB_PATH, connect, get_db, init_db
from .mailer import MAIL_KEYS, html_mail, mail_config, send_mail, set_setting
from .security import throttle

router = APIRouter()
IMG_DIR = settings.DATA_DIR / "images"
APP_VERSION = "3.0.0"


# ------------------------------------------------------------------ E-Mail
class MailIn(BaseModel):
    smtp_host: str | None = Field(None, max_length=200)
    smtp_port: int | None = Field(None, ge=1, le=65535)
    smtp_security: str | None = Field(None, pattern="^(none|starttls|ssl)$")
    smtp_user: str | None = Field(None, max_length=200)
    smtp_password: str | None = Field(None, max_length=500)  # None = unverändert, "" = löschen
    smtp_from: str | None = Field(None, max_length=200)
    smtp_from_name: str | None = Field(None, max_length=100)


class TestMailIn(BaseModel):
    to: str = Field(min_length=3, max_length=200, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


@router.get("/api/admin/mail")
def get_mail(db=Depends(get_db), admin=Depends(admin_user)):
    cfg = mail_config(db)
    out = {k: cfg[k] for k in MAIL_KEYS if k != "smtp_password"}
    out["has_password"] = bool(cfg["smtp_password"])
    return out


@router.put("/api/admin/mail")
def put_mail(body: MailIn, db=Depends(get_db), admin=Depends(admin_user)):
    data = body.model_dump(exclude_unset=True)
    for k in MAIL_KEYS:
        if k not in data:
            continue
        v = data[k]
        if k == "smtp_password" and v is None:
            continue  # Passwort nicht überschreiben
        set_setting(db, k, None if v in ("", None) else str(v))
    return get_mail(db, admin)


@router.post("/api/admin/mail/test")
def test_mail(body: TestMailIn, db=Depends(get_db), admin=Depends(admin_user)):
    try:
        send_mail(mail_config(db), body.to, "VisioX – Test-E-Mail",
                  "Diese Test-E-Mail bestätigt, dass der E-Mail-Versand von VisioX funktioniert.\n\nMade by Behle-Tech",
                  html_mail("Test-E-Mail", "<p>Diese Test-E-Mail bestätigt, dass der E-Mail-Versand von VisioX funktioniert. ✅</p>"))
    except Exception as e:
        raise HTTPException(400, f"Versand fehlgeschlagen: {e}")
    return {"ok": True}


# ------------------------------------------------------------------ Kontohilfe
@router.post("/api/admin/users/{uid}/send-reset")
def admin_send_reset(uid: int, db=Depends(get_db), admin=Depends(admin_user)):
    u = db.execute("SELECT * FROM users WHERE id=?", (uid,)).fetchone()
    if not u:
        raise HTTPException(404, "Benutzer nicht gefunden")
    if not u["password_hash"]:
        raise HTTPException(400, "SSO-Konten verwalten ihr Passwort beim Identity Provider")
    if not u["email"]:
        raise HTTPException(400, "Für diesen Benutzer ist keine E-Mail-Adresse hinterlegt")
    cfg, to, subject, text, html = create_reset_mail(db, dict(u))
    try:
        send_mail(cfg, to, subject, text, html)
    except Exception as e:
        raise HTTPException(400, f"Versand fehlgeschlagen: {e}")
    return {"ok": True}


@router.post("/api/admin/users/{uid}/unlock")
def admin_unlock(uid: int, db=Depends(get_db), admin=Depends(admin_user)):
    """Hebt die Sperre nach zu vielen Fehlversuchen (Passwort/MFA) auf."""
    u = db.execute("SELECT id, username FROM users WHERE id=?", (uid,)).fetchone()
    if not u:
        raise HTTPException(404, "Benutzer nicht gefunden")
    if u["username"]:
        throttle.reset("u:" + u["username"].lower())
        throttle.reset("forgot-u:" + u["username"].lower())
    throttle.reset(f"mfa:{uid}")
    throttle.reset_prefix("ip:")  # IP-Sperren aufheben (der Benutzer sitzt meist hinter derselben Adresse)
    return {"ok": True}


# ------------------------------------------------------------------ Backup & Restore
@router.get("/api/admin/backup")
def backup(admin=Depends(admin_user)):
    """ZIP mit Datenbank (konsistenter Snapshot) und allen Scheibenbildern."""
    tmpdir = Path(tempfile.mkdtemp(prefix="vx-backup-"))
    snap = tmpdir / "visiox.db"
    src = connect()
    dst = sqlite3.connect(snap)
    try:
        src.backup(dst)
    finally:
        dst.close()
        src.close()
    name = time.strftime("visiox-backup-%Y%m%d-%H%M%S.zip")
    zpath = tmpdir / name
    with zipfile.ZipFile(zpath, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("manifest.json", json.dumps({"app": "VisioX", "version": APP_VERSION,
                                                "created": time.strftime("%Y-%m-%d %H:%M:%S")}))
        z.write(snap, "visiox.db")
        for f in IMG_DIR.glob("*.jpg"):
            z.write(f, "images/" + f.name, compress_type=zipfile.ZIP_STORED)
    return FileResponse(zpath, media_type="application/zip", filename=name,
                        background=BackgroundTask(shutil.rmtree, tmpdir, ignore_errors=True))


@router.post("/api/admin/restore")
def restore(file: UploadFile = File(...), admin=Depends(admin_user)):
    """Stellt Datenbank und Bilder aus einem VisioX-Backup wieder her (ersetzt alle aktuellen Daten!)."""
    tmpdir = Path(tempfile.mkdtemp(prefix="vx-restore-"))
    try:
        zpath = tmpdir / "upload.zip"
        with open(zpath, "wb") as out:
            shutil.copyfileobj(file.file, out, 1024 * 1024)
        try:
            z = zipfile.ZipFile(zpath)
        except zipfile.BadZipFile:
            raise HTTPException(400, "Keine gültige ZIP-Datei")
        with z:
            names = set(z.namelist())
            if "visiox.db" not in names or "manifest.json" not in names:
                raise HTTPException(400, "Das ZIP ist kein VisioX-Backup")
            meta = json.loads(z.read("manifest.json"))
            if meta.get("app") != "VisioX":
                raise HTTPException(400, "Das ZIP ist kein VisioX-Backup")
            z.extract("visiox.db", tmpdir)
            test = sqlite3.connect(tmpdir / "visiox.db")
            try:
                if test.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                    raise HTTPException(400, "Die Datenbank im Backup ist beschädigt")
                if not test.execute("SELECT COUNT(*) FROM users").fetchone()[0]:
                    raise HTTPException(400, "Das Backup enthält keine Benutzer")
                live = sqlite3.connect(DB_PATH, timeout=30)
                try:
                    test.backup(live)  # ersetzt den Inhalt der laufenden Datenbank konsistent
                finally:
                    live.close()
            except sqlite3.DatabaseError:
                raise HTTPException(400, "Die Datenbank im Backup ist ungültig")
            finally:
                test.close()
            for f in IMG_DIR.glob("*.jpg"):
                f.unlink(missing_ok=True)
            count = 0
            for n in names:
                if n.startswith("images/") and n.endswith(".jpg"):
                    base = Path(n).name  # kein Pfad-Traversal möglich
                    if base and "/" not in base and ".." not in base:
                        (IMG_DIR / base).write_bytes(z.read(n))
                        count += 1
        init_db()  # ältere Backups automatisch auf den aktuellen Stand migrieren
        return {"ok": True, "images": count, "backup_created": meta.get("created"), "backup_version": meta.get("version")}
    finally:
        shutil.rmtree(tmpdir, ignore_errors=True)


@router.get("/api/admin/system")
def system_info(db=Depends(get_db), admin=Depends(admin_user)):
    imgs = list(IMG_DIR.glob("*.jpg"))
    return {"version": APP_VERSION, "base_url": settings.BASE_URL, "auth_mode": settings.AUTH_MODE,
            "oidc": settings.OIDC_ENABLED, "require_mfa": settings.REQUIRE_MFA,
            "db_size": DB_PATH.stat().st_size if DB_PATH.exists() else 0,
            "images": len(imgs), "images_size": sum(f.stat().st_size for f in imgs),
            "users": db.execute("SELECT COUNT(*) FROM users").fetchone()[0],
            "trainings": db.execute("SELECT COUNT(*) FROM trainings").fetchone()[0]}
