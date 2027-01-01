"""VisioX 3.1: Rechtliches & Registrierung, Schießstände, Dokumenten-Tresor, Bedürfnis-/Kostenauswertung,
geplante Backups und Prometheus-Metriken."""
import mimetypes
import os
import re
import threading
import time
from datetime import date as _date, timedelta
from pathlib import Path

import httpx
from cryptography.fernet import Fernet, InvalidToken
from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, Response, UploadFile
from fastapi.responses import FileResponse, PlainTextResponse
from pydantic import BaseModel, Field

from . import legal
from .auth import admin_user, current_user, start_session, user_public
from .config import settings
from .db import DB_PATH, connect, get_db
from .mailer import get_setting, set_setting
from .security import hash_password, password_problem, throttle

router = APIRouter()

VAULT_DIR = settings.DATA_DIR / "vault"
BACKUP_DIR = settings.DATA_DIR / "backups"
KEY_FILE = settings.DATA_DIR / "vault.key"
MAX_DOC_MB = 10


# ================================================================== Rechtliches & Registrierung
@router.get("/api/legal")
def get_legal(db=Depends(get_db)):
    d = legal.documents(db)
    d["registration_open"] = _registration_open(db)
    d["terms_required"] = legal.terms_required(db)
    return d


@router.post("/api/legal/accept")
def accept_terms(db=Depends(get_db), user=Depends(current_user)):
    db.execute("UPDATE users SET terms_version=?, terms_accepted_at=CURRENT_TIMESTAMP WHERE id=?",
               (legal.terms_version(db), user["id"]))
    return {"ok": True, "version": legal.terms_version(db)}


def _registration_open(db) -> bool:
    return (settings.AUTH_MODE == "app" and settings.LOCAL_LOGIN
            and get_setting(db, "registration_open", "0") == "1")


class RegisterIn(BaseModel):
    username: str = Field(min_length=3, max_length=50, pattern=r"^[A-Za-z0-9._@-]+$")
    password: str = Field(max_length=200)
    name: str | None = Field(None, max_length=100)
    email: str = Field(min_length=5, max_length=200, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    accept_terms: bool = False


@router.post("/api/auth/register", status_code=201)
def register(body: RegisterIn, request: Request, db=Depends(get_db)):
    if not _registration_open(db):
        raise HTTPException(403, "Die Registrierung ist deaktiviert")
    ip = "reg-ip:" + (request.client.host if request.client else "?")
    if throttle.blocked(ip, 5):
        raise HTTPException(429, "Zu viele Registrierungen – bitte später erneut versuchen")
    if legal.terms_required(db) and not body.accept_terms:
        raise HTTPException(400, "Bitte den AGB zustimmen")
    if p := password_problem(body.password):
        raise HTTPException(400, p)
    if db.execute("SELECT 1 FROM users WHERE username=? COLLATE NOCASE OR subject=?",
                  (body.username, "local:" + body.username.lower())).fetchone():
        raise HTTPException(400, "Benutzername bereits vergeben")
    if db.execute("SELECT 1 FROM users WHERE email=? COLLATE NOCASE", (body.email,)).fetchone():
        raise HTTPException(400, "Diese E-Mail-Adresse wird bereits verwendet")
    approval = get_setting(db, "registration_approval", "0") == "1"
    throttle.fail(ip)
    uid = db.execute(
        "INSERT INTO users(subject, username, name, email, password_hash, active, terms_version, terms_accepted_at) "
        "VALUES(?,?,?,?,?,?,?,CURRENT_TIMESTAMP)",
        ("local:" + body.username.lower(), body.username, body.name or body.username, body.email,
         hash_password(body.password), 0 if approval else 1, legal.terms_version(db))).lastrowid
    if approval:
        return {"pending": True}
    user = dict(db.execute("SELECT * FROM users WHERE id=?", (uid,)).fetchone())
    start_session(request, db, user)
    return {"pending": False, "user": user_public(user)}


class LegalIn(BaseModel):
    legal_provider: str | None = Field(None, max_length=200)
    legal_owner: str | None = Field(None, max_length=200)
    legal_address: str | None = Field(None, max_length=500)
    legal_email: str | None = Field(None, max_length=200)
    legal_phone: str | None = Field(None, max_length=100)
    legal_supervisory: str | None = Field(None, max_length=300)
    legal_terms: str | None = Field(None, max_length=60000)
    legal_privacy: str | None = Field(None, max_length=60000)
    legal_imprint_extra: str | None = Field(None, max_length=5000)
    legal_terms_required: bool | None = None
    registration_open: bool | None = None
    registration_approval: bool | None = None
    publish: bool = False


@router.get("/api/admin/legal")
def admin_get_legal(db=Depends(get_db), admin=Depends(admin_user)):
    v = legal.legal_values(db)
    ver = legal.terms_version(db)
    n = db.execute("SELECT COUNT(*) FROM users WHERE active=1").fetchone()[0]
    acc = db.execute("SELECT COUNT(*) FROM users WHERE active=1 AND terms_version=?", (ver,)).fetchone()[0]
    return {**v, "legal_terms_required": legal.terms_required(db),
            "registration_open": get_setting(db, "registration_open", "0") == "1",
            "registration_approval": get_setting(db, "registration_approval", "0") == "1",
            "version": ver, "date": legal.terms_date(db), "accepted": acc, "users": n,
            "template_terms": legal.TERMS_TEMPLATE, "template_privacy": legal.PRIVACY_TEMPLATE,
            "local_login": settings.AUTH_MODE == "app" and settings.LOCAL_LOGIN}


@router.put("/api/admin/legal")
def admin_put_legal(body: LegalIn, db=Depends(get_db), admin=Depends(admin_user)):
    for k, v in body.model_dump(exclude_unset=True).items():
        if k == "publish" or v is None:
            continue
        set_setting(db, k, ("1" if v else "0") if isinstance(v, bool) else v.strip())
    if body.publish:
        legal.publish_new_version(db)
        db.execute("UPDATE users SET terms_version=?, terms_accepted_at=CURRENT_TIMESTAMP WHERE id=?",
                   (legal.terms_version(db), admin["id"]))
    return admin_get_legal(db, admin)


# ================================================================== Schießstände
class RangeIn(BaseModel):
    name: str = Field(min_length=1, max_length=150)
    address: str | None = Field(None, max_length=300)
    range_code: str | None = Field(None, max_length=100)
    max_distance: float | None = Field(None, gt=0, le=5000)
    notes: str | None = Field(None, max_length=2000)


def range_label(r: dict) -> str:
    return ", ".join(x for x in (r["name"], r.get("address")) if x) + (f" (Stand-ID {r['range_code']})" if r.get("range_code") else "")


def _get_range(db, user, rid) -> dict:
    r = db.execute("SELECT * FROM ranges WHERE id=? AND user_id=?", (rid, user["id"])).fetchone()
    if not r:
        raise HTTPException(404, "Schießstand nicht gefunden")
    return dict(r)


@router.get("/api/ranges")
def list_ranges(db=Depends(get_db), user=Depends(current_user)):
    return [dict(r) | {"trainings": db.execute("SELECT COUNT(*) FROM trainings WHERE range_id=?", (r["id"],)).fetchone()[0],
                       "label": range_label(dict(r))}
            for r in db.execute("SELECT * FROM ranges WHERE user_id=? ORDER BY name", (user["id"],))]


@router.post("/api/ranges", status_code=201)
def create_range(body: RangeIn, db=Depends(get_db), user=Depends(current_user)):
    d = body.model_dump()
    rid = db.execute(f"INSERT INTO ranges(user_id, {', '.join(d)}) VALUES(?{', ?' * len(d)})", (user["id"], *d.values())).lastrowid
    return _get_range(db, user, rid)


@router.patch("/api/ranges/{rid}")
def patch_range(rid: int, body: RangeIn, db=Depends(get_db), user=Depends(current_user)):
    _get_range(db, user, rid)
    for k, v in body.model_dump().items():
        db.execute(f"UPDATE ranges SET {k}=? WHERE id=?", (v, rid))
    r = _get_range(db, user, rid)
    db.execute("UPDATE trainings SET location=? WHERE range_id=?", (range_label(r), rid))  # Schießbuch aktuell halten
    return r


@router.delete("/api/ranges/{rid}", status_code=204)
def delete_range(rid: int, db=Depends(get_db), user=Depends(current_user)):
    _get_range(db, user, rid)
    db.execute("UPDATE trainings SET range_id=NULL WHERE range_id=?", (rid,))  # Ortstext bleibt erhalten
    db.execute("DELETE FROM ranges WHERE id=?", (rid,))
    return Response(status_code=204)


def apply_range(db, user, data: dict):
    """Beim Speichern eines Trainings: Stand prüfen und Ort/Distanz übernehmen."""
    rid = data.get("range_id")
    if not rid:
        return
    r = _get_range(db, user, rid)
    data["location"] = range_label(r)


# ================================================================== Dokumenten-Tresor
def _fernet() -> Fernet:
    key = os.getenv("VAULT_KEY", "").strip()
    if not key:
        if not KEY_FILE.exists():
            KEY_FILE.write_bytes(Fernet.generate_key())
            os.chmod(KEY_FILE, 0o600)
        key = KEY_FILE.read_text().strip()
    return Fernet(key.encode() if isinstance(key, str) else key)


def _doc_path(did: int) -> Path:
    return VAULT_DIR / f"{did}.bin"


def _get_doc(db, user, did) -> dict:
    r = db.execute("SELECT d.* FROM weapon_docs d JOIN weapons w ON w.id=d.weapon_id WHERE d.id=? AND w.user_id=?",
                   (did, user["id"])).fetchone()
    if not r:
        raise HTTPException(404, "Dokument nicht gefunden")
    return dict(r)


def _own_weapon(db, user, wid):
    if not db.execute("SELECT 1 FROM weapons WHERE id=? AND user_id=?", (wid, user["id"])).fetchone():
        raise HTTPException(404, "Waffe nicht gefunden")


@router.get("/api/weapons/{wid}/docs")
def list_docs(wid: int, db=Depends(get_db), user=Depends(current_user)):
    _own_weapon(db, user, wid)
    return [dict(r) for r in db.execute("SELECT id, name, mime, size, kind, created_at FROM weapon_docs "
                                        "WHERE weapon_id=? ORDER BY created_at DESC", (wid,))]


@router.post("/api/weapons/{wid}/docs", status_code=201)
def upload_doc(wid: int, file: UploadFile = File(...), kind: str = Form("other", pattern="^(invoice|wbk|target|manual|other)$"),
               name: str | None = Form(None, max_length=150), db=Depends(get_db), user=Depends(current_user)):
    _own_weapon(db, user, wid)
    data = file.file.read(MAX_DOC_MB * 1024 * 1024 + 1)
    if len(data) > MAX_DOC_MB * 1024 * 1024:
        raise HTTPException(413, f"Datei größer als {MAX_DOC_MB} MB")
    if not data:
        raise HTTPException(400, "Leere Datei")
    fname = re.sub(r"[\r\n\"\\/]", "_", (name or file.filename or "dokument").strip())[:150]
    mime = file.content_type or mimetypes.guess_type(fname)[0] or "application/octet-stream"
    VAULT_DIR.mkdir(parents=True, exist_ok=True)
    did = db.execute("INSERT INTO weapon_docs(weapon_id, name, mime, size, kind) VALUES(?,?,?,?,?)",
                     (wid, fname, mime, len(data), kind)).lastrowid
    _doc_path(did).write_bytes(_fernet().encrypt(data))
    return {"id": did, "name": fname, "mime": mime, "size": len(data), "kind": kind}


@router.get("/api/weapon-docs/{did}")
def download_doc(did: int, inline: bool = False, db=Depends(get_db), user=Depends(current_user)):
    d = _get_doc(db, user, did)
    try:
        data = _fernet().decrypt(_doc_path(did).read_bytes())
    except (FileNotFoundError, InvalidToken):
        raise HTTPException(410, "Dokument kann nicht entschlüsselt werden (Datei oder Schlüssel fehlt)")
    safe_inline = inline and d["mime"] in ("application/pdf", "image/jpeg", "image/png", "image/webp")
    from urllib.parse import quote
    disp = ("inline" if safe_inline else "attachment") + f"; filename*=UTF-8''{quote(d['name'])}"
    return Response(data, media_type=d["mime"] if safe_inline else "application/octet-stream",
                    headers={"Content-Disposition": disp, "X-Content-Type-Options": "nosniff",
                             "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
                             "Cache-Control": "private, no-store"})


@router.delete("/api/weapon-docs/{did}", status_code=204)
def delete_doc(did: int, db=Depends(get_db), user=Depends(current_user)):
    _get_doc(db, user, did)
    db.execute("DELETE FROM weapon_docs WHERE id=?", (did,))
    _doc_path(did).unlink(missing_ok=True)
    return Response(status_code=204)


def delete_weapon_docs(db, wid: int):
    for r in db.execute("SELECT id FROM weapon_docs WHERE weapon_id=?", (wid,)).fetchall():
        _doc_path(r["id"]).unlink(missing_ok=True)
    db.execute("DELETE FROM weapon_docs WHERE weapon_id=?", (wid,))


def delete_user_files(db, uid: int):
    for r in db.execute("SELECT d.id FROM weapon_docs d JOIN weapons w ON w.id=d.weapon_id WHERE w.user_id=?", (uid,)).fetchall():
        _doc_path(r["id"]).unlink(missing_ok=True)


# ================================================================== Bedürfnis & Kosten
SHOTS_PER_TRAINING = ("SELECT t.id, t.date, t.category, t.ammo_id, t.ammo_auto, "
                      "COALESCE((SELECT SUM(COALESCE(s.manual_shots, (SELECT COUNT(*) FROM hits h WHERE h.series_id=s.id))) "
                      "FROM series s WHERE s.training_id=t.id),0) AS shots FROM trainings t WHERE t.user_id=? AND t.date>=?")


def _months_back(n: int) -> list[str]:
    t = _date.today()
    y, m = t.year, t.month
    out = []
    for _ in range(n):
        out.append(f"{y:04d}-{m:02d}")
        y, m = (y - 1, 12) if m == 1 else (y, m - 1)
    return out[::-1]


def dashboard_extras(db, user) -> dict:
    today = _date.today()
    since = (today - timedelta(days=365)).isoformat()
    rows = [dict(r) for r in db.execute(SHOTS_PER_TRAINING, (user["id"], since))]
    months = _months_back(12)

    def need(cat):
        rs = [r for r in rows if cat is None or r["category"] == cat]
        days = sorted({r["date"] for r in rs})
        per_month = {m: 0 for m in months}
        for d in days:
            if d[:7] in per_month:
                per_month[d[:7]] += 1
        covered = sum(1 for v in per_month.values() if v)
        progress = max(len(days) / 18, covered / 12)
        state = "ok" if (len(days) >= 18 or covered == 12) else ("warn" if progress >= 0.5 else "bad")
        return {"days": len(days), "months_covered": covered, "per_month": [{"month": m, "days": per_month[m]} for m in months],
                "state": state, "progress": round(min(progress, 1), 3), "missing_days": max(0, 18 - len(days)),
                "missing_months": [m for m in months if not per_month[m]]}

    ammo = {a["id"]: dict(a) for a in db.execute("SELECT id, name, price_per_round FROM ammo WHERE user_id=?", (user["id"],))}
    cost_month = {m: 0.0 for m in months}
    by_ammo = {}
    no_price = 0
    for r in rows:
        a = ammo.get(r["ammo_id"])
        if not a or not r["ammo_auto"] or not r["shots"]:
            continue
        if a["price_per_round"] is None:
            no_price += r["shots"]
            continue
        c = r["shots"] * a["price_per_round"]
        if r["date"][:7] in cost_month:
            cost_month[r["date"][:7]] += c
        by_ammo[a["name"]] = by_ammo.get(a["name"], 0) + c
    year = f"{today.year:04d}"
    ytd = sum(r["shots"] * ammo[r["ammo_id"]]["price_per_round"] for r in rows
              if r["date"].startswith(year) and r["ammo_auto"] and r["ammo_id"] in ammo
              and ammo[r["ammo_id"]]["price_per_round"] is not None)
    purchases = db.execute("SELECT COALESCE(SUM(m.cost),0) FROM ammo_moves m JOIN ammo a ON a.id=m.ammo_id "
                           "WHERE a.user_id=? AND m.created_at>=?", (user["id"], since)).fetchone()[0]
    return {
        "need": {"since": since, "all": need(None), "KW": need("KW"), "LW": need("LW")},
        "costs": {"months": [{"month": m, "cost": round(v, 2)} for m, v in cost_month.items()],
                  "last12": round(sum(cost_month.values()), 2), "this_month": round(cost_month[months[-1]], 2),
                  "ytd": round(ytd, 2), "purchases_12m": round(purchases or 0, 2),
                  "by_ammo": sorted(({"name": k, "cost": round(v, 2)} for k, v in by_ammo.items()), key=lambda x: -x["cost"]),
                  "shots_without_price": no_price},
    }


# ================================================================== Geplante Backups
SCHED_KEYS = ("backup_schedule", "backup_hour", "backup_keep", "webdav_url", "webdav_user", "webdav_password")
_NAME_RE = re.compile(r"^visiox-(auto|manual)-\d{8}-\d{6}\.zip(\.enc)?$")
_sched_lock = threading.Lock()


class ScheduleIn(BaseModel):
    backup_schedule: str | None = Field(None, pattern="^(off|daily|weekly)$")
    backup_hour: int | None = Field(None, ge=0, le=23)
    backup_keep: int | None = Field(None, ge=1, le=100)
    webdav_url: str | None = Field(None, max_length=500)
    webdav_user: str | None = Field(None, max_length=200)
    webdav_password: str | None = Field(None, max_length=500)  # None = unverändert, "" = löschen
    backup_password: str | None = Field(None, max_length=200)  # None = unverändert, "" = Verschlüsselung aus


def _sched(db) -> dict:
    return {"backup_schedule": get_setting(db, "backup_schedule", "off"), "backup_hour": int(get_setting(db, "backup_hour", "3")),
            "backup_keep": int(get_setting(db, "backup_keep", "4")), "webdav_url": get_setting(db, "webdav_url", ""),
            "webdav_user": get_setting(db, "webdav_user", ""), "has_webdav_password": bool(get_setting(db, "webdav_password", "")),
            "encrypted": bool(get_setting(db, "backup_password", "")),
            "last_run": get_setting(db, "backup_last_run", ""), "last_status": get_setting(db, "backup_last_status", "")}


def _list_backups() -> list[dict]:
    if not BACKUP_DIR.exists():
        return []
    return [{"name": f.name, "size": f.stat().st_size, "created": time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(f.stat().st_mtime))}
            for f in sorted(BACKUP_DIR.glob("visiox-*.zip*"), key=lambda f: f.stat().st_mtime, reverse=True)
            if _NAME_RE.match(f.name)]


def run_backup(kind: str = "auto") -> dict:
    from .admin import build_backup
    with _sched_lock:
        con = connect()
        try:
            BACKUP_DIR.mkdir(parents=True, exist_ok=True)
            name = time.strftime(f"visiox-{kind}-%Y%m%d-%H%M%S.zip")
            tmp = BACKUP_DIR / (name + ".part")
            build_backup(tmp)
            pw = get_setting(con, "backup_password", "")
            if pw:
                from .features import encrypt_file
                name += ".enc"
                encrypt_file(tmp, BACKUP_DIR / name, pw)
                tmp.unlink(missing_ok=True)
            else:
                tmp.rename(BACKUP_DIR / name)
            status = f"OK: {name}"
            url = get_setting(con, "webdav_url", "")
            if url:
                try:
                    user, pw = get_setting(con, "webdav_user", ""), get_setting(con, "webdav_password", "")
                    with open(BACKUP_DIR / name, "rb") as fh:
                        r = httpx.put(url.rstrip("/") + "/" + name, content=fh, auth=(user, pw) if user else None, timeout=600)
                    r.raise_for_status()
                    status += " · WebDAV-Upload OK"
                except Exception as e:  # lokales Backup bleibt bestehen
                    status += f" · WebDAV-Fehler: {e}"
            keep = int(get_setting(con, "backup_keep", "4"))
            autos = [b for b in _list_backups() if b["name"].startswith(f"visiox-{kind}-")]
            for b in autos[keep:]:
                (BACKUP_DIR / b["name"]).unlink(missing_ok=True)
        except Exception as e:
            status = f"FEHLER: {e}"
            name = None
        set_setting(con, "backup_last_run", time.strftime("%Y-%m-%d %H:%M:%S"))
        set_setting(con, "backup_last_status", status)
        con.close()
        return {"name": name, "status": status}


def _due(con) -> bool:
    mode = get_setting(con, "backup_schedule", "off")
    if mode == "off":
        return False
    last = get_setting(con, "backup_last_auto", "")
    now = time.time()
    hour = int(get_setting(con, "backup_hour", "3"))
    if time.localtime(now).tm_hour < hour:
        return False
    if not last:
        return True
    age = now - float(last)
    return age >= (86400 if mode == "daily" else 7 * 86400) - 3600


def scheduler_loop(stop: threading.Event):
    while not stop.wait(300):  # alle 5 Minuten prüfen – praktisch keine Last
        try:
            con = connect()
            try:
                due = _due(con)
                if due:
                    set_setting(con, "backup_last_auto", str(time.time()))
            finally:
                con.close()
            if due:
                run_backup("auto")
            from .features import daily_jobs
            daily_jobs()
        except Exception:
            pass


@router.get("/api/admin/backup-schedule")
def get_schedule(db=Depends(get_db), admin=Depends(admin_user)):
    return _sched(db) | {"backups": _list_backups()}


@router.put("/api/admin/backup-schedule")
def put_schedule(body: ScheduleIn, db=Depends(get_db), admin=Depends(admin_user)):
    for k, v in body.model_dump(exclude_unset=True).items():
        if k in ("webdav_password", "backup_password") and v is None:
            continue
        if k == "backup_password" and v and len(v) < 10:
            raise HTTPException(400, "Backup-Passwort: mindestens 10 Zeichen")
        if v is not None:
            set_setting(db, k, str(v).strip())
    if body.webdav_url and not re.match(r"^https?://", body.webdav_url):
        raise HTTPException(400, "WebDAV-URL muss mit http:// oder https:// beginnen")
    return get_schedule(db, admin)


@router.post("/api/admin/backups/run")
def run_now(admin=Depends(admin_user)):
    r = run_backup("manual")
    if not r["name"]:
        raise HTTPException(500, r["status"])
    return r


@router.get("/api/admin/backups/{name}")
def download_backup(name: str, admin=Depends(admin_user)):
    if not _NAME_RE.match(name) or not (BACKUP_DIR / name).exists():
        raise HTTPException(404, "Backup nicht gefunden")
    return FileResponse(BACKUP_DIR / name, media_type="application/octet-stream" if name.endswith(".enc") else "application/zip",
                        filename=name)


@router.delete("/api/admin/backups/{name}", status_code=204)
def delete_backup(name: str, admin=Depends(admin_user)):
    if not _NAME_RE.match(name):
        raise HTTPException(404, "Backup nicht gefunden")
    (BACKUP_DIR / name).unlink(missing_ok=True)
    return Response(status_code=204)


# ================================================================== Healthcheck & Metriken
@router.get("/healthz", include_in_schema=False)
def healthz():
    try:
        con = connect()
        con.execute("SELECT 1").fetchone()
        con.close()
    except Exception:
        raise HTTPException(503, "Datenbank nicht erreichbar")
    return {"ok": True}


@router.get("/metrics", include_in_schema=False)
def metrics(request: Request, db=Depends(get_db)):
    token = os.getenv("METRICS_TOKEN", "").strip()
    if not token:
        raise HTTPException(404, "Metriken sind deaktiviert (METRICS_TOKEN setzen)")
    if request.headers.get("authorization", "") != f"Bearer {token}":
        raise HTTPException(401, "Ungültiges Token")
    q = lambda sql: db.execute(sql).fetchone()[0] or 0
    img_dir = settings.DATA_DIR / "images"
    imgs = list(img_dir.glob("*.jpg")) if img_dir.exists() else []
    last = get_setting(db, "backup_last_auto", "") or "0"
    lines = [
        ("visiox_up", "Instanz läuft", 1),
        ("visiox_users", "Anzahl Benutzer", q("SELECT COUNT(*) FROM users")),
        ("visiox_users_active", "Aktive Benutzer", q("SELECT COUNT(*) FROM users WHERE active=1")),
        ("visiox_trainings", "Anzahl Trainings", q("SELECT COUNT(*) FROM trainings")),
        ("visiox_series", "Anzahl Serien", q("SELECT COUNT(*) FROM series")),
        ("visiox_hits", "Anzahl Treffer", q("SELECT COUNT(*) FROM hits")),
        ("visiox_weapons", "Anzahl Waffen", q("SELECT COUNT(*) FROM weapons")),
        ("visiox_documents", "Dokumente im Tresor", q("SELECT COUNT(*) FROM weapon_docs")),
        ("visiox_db_bytes", "Größe der Datenbank", DB_PATH.stat().st_size if DB_PATH.exists() else 0),
        ("visiox_images_bytes", "Größe der Scheibenbilder", sum(f.stat().st_size for f in imgs)),
        ("visiox_backup_last_auto_timestamp_seconds", "Zeitpunkt des letzten automatischen Backups", float(last)),
        ("visiox_backup_last_ok", "Letztes Backup erfolgreich (1/0)", 1 if get_setting(db, "backup_last_status", "").startswith("OK") else 0),
    ]
    out = "".join(f"# HELP {n} {h}\n# TYPE {n} gauge\n{n} {v}\n" for n, h, v in lines)
    return PlainTextResponse(out, media_type="text/plain; version=0.0.4")
