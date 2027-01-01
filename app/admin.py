"""Admin-Funktionen: E-Mail-Einstellungen, Hilfe bei gesperrten Konten, Backup & Restore."""

import json
import os
import shutil
import sqlite3
import tempfile
import time
import zipfile
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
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
APP_VERSION = "4.0.0"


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
VAULT_DIR = settings.DATA_DIR / "vault"
KEY_FILE = settings.DATA_DIR / "vault.key"


def build_backup(zpath: Path):
    """ZIP mit Datenbank (konsistenter Snapshot), Scheibenbildern und verschlüsselten Dokumenten.
    Der Tresor-Schlüssel wird nur mitgesichert, wenn er automatisch erzeugt wurde (nicht bei VAULT_KEY)."""
    tmpdir = Path(tempfile.mkdtemp(prefix="vx-snap-"))
    try:
        snap = tmpdir / "visiox.db"
        src = connect()
        dst = sqlite3.connect(snap)
        try:
            src.backup(dst)
        finally:
            dst.close()
            src.close()
        with zipfile.ZipFile(zpath, "w", zipfile.ZIP_DEFLATED) as z:
            z.writestr("manifest.json", json.dumps({"app": "VisioX", "version": APP_VERSION,
                                                    "created": time.strftime("%Y-%m-%d %H:%M:%S")}))
            z.write(snap, "visiox.db")
            for f in IMG_DIR.glob("*.jpg"):
                z.write(f, "images/" + f.name, compress_type=zipfile.ZIP_STORED)
            if VAULT_DIR.exists():
                for f in VAULT_DIR.glob("*.bin"):
                    z.write(f, "vault/" + f.name, compress_type=zipfile.ZIP_STORED)
            if KEY_FILE.exists() and not os.getenv("VAULT_KEY"):
                z.write(KEY_FILE, "vault.key")
    finally:
        shutil.rmtree(tmpdir, ignore_errors=True)


@router.get("/api/admin/backup")
def backup(db=Depends(get_db), admin=Depends(admin_user)):
    tmpdir = Path(tempfile.mkdtemp(prefix="vx-backup-"))
    name = time.strftime("visiox-backup-%Y%m%d-%H%M%S.zip")
    zpath = tmpdir / name
    build_backup(zpath)
    from .mailer import get_setting
    pw = get_setting(db, "backup_password", "")
    if pw:  # mit gesetztem Backup-Passwort wird auch der Download verschlüsselt
        from .features import encrypt_file
        enc = tmpdir / (name + ".enc")
        encrypt_file(zpath, enc, pw)
        zpath.unlink()
        zpath, name = enc, name + ".enc"
    return FileResponse(zpath, media_type="application/zip", filename=name,
                        background=BackgroundTask(shutil.rmtree, tmpdir, ignore_errors=True))


@router.post("/api/admin/restore")
def restore(file: UploadFile = File(...), password: str | None = Form(None), admin=Depends(admin_user)):
    """Stellt Datenbank und Bilder aus einem VisioX-Backup wieder her (ersetzt alle aktuellen Daten!)."""
    tmpdir = Path(tempfile.mkdtemp(prefix="vx-restore-"))
    try:
        zpath = tmpdir / "upload.zip"
        with open(zpath, "wb") as out:
            shutil.copyfileobj(file.file, out, 1024 * 1024)
        from .features import decrypt_file, is_encrypted
        if is_encrypted(zpath):
            if not password:
                raise HTTPException(400, "Das Backup ist verschlüsselt – bitte das Backup-Passwort angeben")
            plain = tmpdir / "plain.zip"
            try:
                decrypt_file(zpath, plain, password)
            except ValueError as e:
                raise HTTPException(400, str(e))
            zpath.unlink()
            zpath = plain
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
            if any(n.startswith("vault/") for n in names) or "vault.key" in names:
                VAULT_DIR.mkdir(parents=True, exist_ok=True)
                for f in VAULT_DIR.glob("*.bin"):
                    f.unlink(missing_ok=True)
                for n in names:
                    base = Path(n).name
                    if n.startswith("vault/") and n.endswith(".bin") and base[:-4].isdigit():
                        (VAULT_DIR / base).write_bytes(z.read(n))
                if "vault.key" in names and not os.getenv("VAULT_KEY"):
                    KEY_FILE.write_bytes(z.read("vault.key"))
                    os.chmod(KEY_FILE, 0o600)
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
