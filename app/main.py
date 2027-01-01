import json
import sqlite3
import threading
from collections import defaultdict
from contextlib import asynccontextmanager
from datetime import date as _date, timedelta
from pathlib import Path
from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, Response, UploadFile
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from starlette.middleware.sessions import SessionMiddleware
from . import detect
from .auth import current_user, router as auth_router
from .config import settings
from .db import get_db, init_db
from .inventory import matching_ammo, router as inv_router
from .render import target_svg
from .targets import EVENT_TYPES, TARGETS, group_stats, moa, score_hit, target_public
from .admin import router as admin_router
from . import logbook
from .users import router as users_router
from . import extras
from . import features
VERSION = "5.0.0"
@asynccontextmanager
async def lifespan(_app):
    init_db()
    stop = threading.Event()
    threading.Thread(target=extras.scheduler_loop, args=(stop,), daemon=True, name="backup-scheduler").start()
    yield
    stop.set()
app = FastAPI(title="VisioX API", version=VERSION, docs_url="/api/docs",
              openapi_url="/api/openapi.json", redoc_url=None, lifespan=lifespan)
app.middleware("http")(features.audit_mw)
app.add_middleware(SessionMiddleware, secret_key=settings.SESSION_SECRET, session_cookie="vx_session",
                   max_age=settings.SESSION_DAYS * 86400, same_site="lax", https_only=settings.COOKIE_SECURE)
app.include_router(auth_router)
app.include_router(users_router)
app.include_router(inv_router)
app.include_router(admin_router)
app.include_router(extras.router)
app.include_router(features.router)
IMG_DIR = settings.DATA_DIR / "images"
_detect_lock = threading.Semaphore(1)  # max. eine Bildanalyse gleichzeitig -> geringer RAM/CPU-Bedarf
# ---------------------------------------------------------------- Modelle
class TrainingIn(BaseModel):
    date: str = Field(default_factory=lambda: _date.today().isoformat(), pattern=r"^\d{4}-\d{2}-\d{2}$")
    target_type: str | None = None
    scoring: str = Field("ring", pattern="^(ring|decimal)$")
    caliber: float | None = Field(None, gt=0, le=30)
    distance: float | None = Field(None, gt=0, le=5000)
    category: str | None = Field(None, pattern="^(KW|LW)$")
    weapon_id: int | None = None
    ammo_id: int | None = None
    ammo_auto: bool = True
    range_id: int | None = None
    discipline_id: int | None = None
    outdoor: bool | None = None
    wind: float | None = Field(None, ge=0, le=200)
    temp: float | None = Field(None, ge=-50, le=60)
    event_type: str = Field("training", pattern="^(training|club|competition)$")
    event_name: str | None = Field(None, max_length=200)
    location: str | None = Field(None, max_length=200)
    notes: str | None = Field(None, max_length=5000)
class TrainingPatch(BaseModel):
    date: str | None = Field(None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    target_type: str | None = None
    scoring: str | None = Field(None, pattern="^(ring|decimal)$")
    caliber: float | None = Field(None, gt=0, le=30)
    distance: float | None = Field(None, gt=0, le=5000)
    category: str | None = Field(None, pattern="^(KW|LW)$")
    weapon_id: int | None = None
    ammo_id: int | None = None
    ammo_auto: bool | None = None
    range_id: int | None = None
    discipline_id: int | None = None
    outdoor: bool | None = None
    wind: float | None = Field(None, ge=0, le=200)
    temp: float | None = Field(None, ge=-50, le=60)
    event_type: str | None = Field(None, pattern="^(training|club|competition)$")
    event_name: str | None = Field(None, max_length=200)
    location: str | None = Field(None, max_length=200)
    notes: str | None = Field(None, max_length=5000)
class Calib(BaseModel):
    """Lage der virtuellen Scheibe im entzerrten Foto (Pixel). Ab 5.0 zusätzlich Verzerrung und Drehung."""
    cx: float
    cy: float
    ppmm: float = Field(gt=0)
    w: int
    h: int
    aspect: float = Field(1.0, ge=0.3, le=3.0)      # Höhe/Breite-Verhältnis (schräg fotografierte Scheibe)
    angle: float = Field(0.0, ge=-180, le=180)      # Drehung in Grad
class SeriesPatch(BaseModel):
    manual_total: float | None = None
    manual_shots: int | None = Field(None, ge=0, le=1000)
    notes: str | None = Field(None, max_length=5000)
    scoring: str | None = Field(None, pattern="^(ring|decimal)$")  # null = wie Training
    position: int | None = None
    calib: Calib | None = None
class HitIn(BaseModel):
    x: float = Field(ge=-1000, le=1000)
    y: float = Field(ge=-1000, le=1000)
    source: str = "manual"
class Filters:
    """Gemeinsame Filter für Ergebnisliste, Statistik und Dashboard."""
    def __init__(self, target_type: str | None = None, weapon_id: int | None = None, ammo_id: int | None = None,
                 category: str | None = Query(None, pattern="^(KW|LW)$"), distance: float | None = None,
                 date_from: str | None = None, date_to: str | None = None, days: int | None = Query(None, ge=1),
                 event_type: str | None = Query(None, pattern="^(training|club|competition)$"),
                 discipline_id: int | None = None):
        self.discipline_id = discipline_id
        self.target_type, self.weapon_id, self.ammo_id = target_type, weapon_id, ammo_id
        self.event_type = event_type
        self.category, self.distance, self.date_to = category, distance, date_to
        self.date_from = date_from
        if days and not date_from:
            self.date_from = (_date.today() - timedelta(days=days - 1)).isoformat()
    def sql(self, user) -> tuple[str, list]:
        q, p = ["user_id=?"], [user["id"]]
        for col, val in (("target_type", self.target_type), ("weapon_id", self.weapon_id),
                         ("ammo_id", self.ammo_id), ("category", self.category), ("distance", self.distance),
                         ("event_type", self.event_type), ("discipline_id", self.discipline_id)):
            if val is not None and val != "":
                q.append(f"{col}=?")
                p.append(val)
        if self.date_from:
            q.append("date>=?")
            p.append(self.date_from)
        if self.date_to:
            q.append("date<=?")
            p.append(self.date_to)
        return " AND ".join(q), p
# ---------------------------------------------------------------- Helfer
def _target(key: str) -> dict:
    if key not in TARGETS:
        raise HTTPException(400, f"Unbekannter Scheibentyp: {key}")
    return TARGETS[key]
def _get_training(db, user, tid) -> dict:
    row = db.execute("SELECT * FROM trainings WHERE id=? AND user_id=?", (tid, user["id"])).fetchone()
    if not row:
        raise HTTPException(404, "Training nicht gefunden")
    return dict(row)
def _get_series(db, user, sid) -> tuple[dict, dict]:
    row = db.execute("SELECT s.* FROM series s JOIN trainings t ON t.id=s.training_id "
                     "WHERE s.id=? AND t.user_id=?", (sid, user["id"])).fetchone()
    if not row:
        raise HTTPException(404, "Serie nicht gefunden")
    s = dict(row)
    return s, _get_training(db, user, s["training_id"])
def _owned(db, user, table, oid):
    if oid is None:
        return None
    r = db.execute(f"SELECT * FROM {table} WHERE id=? AND user_id=?", (oid, user["id"])).fetchone()
    if not r:
        raise HTTPException(400, ("Waffe" if table == "weapons" else "Munition") + " nicht gefunden")
    return dict(r)
def _json(v):
    return json.loads(v) if v else None
def _series_out(db, s: dict, tr: dict) -> dict:
    t = TARGETS.get(tr["target_type"], TARGETS["lg10"])
    hits = [dict(h) for h in db.execute("SELECT id, x, y, source FROM hits WHERE series_id=? ORDER BY id", (s["id"],))]
    scoring = s.get("scoring") or tr["scoring"]
    key = "decimal" if scoring == "decimal" else "ring"
    computed, inner = 0.0, 0
    for h in hits:
        sc = score_hit(t, h["x"], h["y"], tr["caliber"])
        h.update(sc)
        computed += sc[key]
        inner += 1 if sc["inner"] else 0
    computed = round(computed, 1)
    shots = s["manual_shots"] if s["manual_shots"] is not None else len(hits)
    total = s["manual_total"] if s["manual_total"] is not None else computed
    return {
        "id": s["id"], "training_id": s["training_id"], "position": s["position"], "has_image": bool(s["has_image"]),
        "image_url": f"/api/series/{s['id']}/image" if s["has_image"] else None,
        "svg_url": f"/api/series/{s['id']}/target.svg",
        "calib": _json(s["calib"]),
        "auto_calib": _json(s.get("auto_calib")),  # 5.0: für „Automatische Erkennung wiederherstellen“
        "detect_info": _json(s["detect_info"]),
        "hits": hits, "computed_total": computed, "manual_total": s["manual_total"], "manual_shots": s["manual_shots"],
        "total": total, "shots": shots, "inner_tens": inner, "overridden": s["manual_total"] is not None,
        "group": _group(hits, tr), "notes": s["notes"], "created_at": s["created_at"],
        "scoring": scoring, "scoring_override": s.get("scoring"),
    }
def _group(hits, tr):
    g = group_stats([(h["x"], h["y"]) for h in hits])
    if g:
        g["spread_moa"] = moa(g["spread"], tr.get("distance"))
        g["mean_radius_moa"] = moa(g["mean_radius"], tr.get("distance"))
    return g
def _training_out(db, tr: dict, with_series: bool = False) -> dict:
    series = [_series_out(db, dict(s), tr) for s in
              db.execute("SELECT * FROM series WHERE training_id=? ORDER BY position, id", (tr["id"],))]
    total = round(sum(s["total"] for s in series), 1)
    shots = sum(s["shots"] for s in series)
    w = db.execute("SELECT name, caliber, loan, lender FROM weapons WHERE id=?", (tr["weapon_id"],)).fetchone() \
        if tr["weapon_id"] else None
    a = db.execute("SELECT name, caliber, stock, min_stock, lot FROM ammo WHERE id=?", (tr["ammo_id"],)).fetchone() \
        if tr["ammo_id"] else None
    out = {**{k: tr[k] for k in ("id", "date", "target_type", "scoring", "caliber", "distance", "category",
                                "weapon_id", "ammo_id", "ammo_booked", "ammo_auto", "event_type", "event_name",
                                "location", "notes", "created_at", "range_id", "discipline_id", "outdoor",
                                "wind", "temp")},
           "weather": json.loads(tr["weather"]) if tr.get("weather") else None,
           "discipline_name": features.discipline_name(db, tr.get("discipline_id")),
           "event_label": EVENT_TYPES.get(tr["event_type"] or "training", "Training"),
           "ammo_low": bool(a and a["min_stock"] is not None and a["stock"] <= a["min_stock"]),
           "ammo_lot": a["lot"] if a else None,
           "target_name": TARGETS.get(tr["target_type"], {}).get("name", tr["target_type"]),
           "weapon_name": w["name"] if w else tr["weapon"],
           "weapon_caliber": w["caliber"] if w else None,
           "weapon_loan": bool(w["loan"]) if w else False,
           "weapon_lender": w["lender"] if w else None,
           "ammo_name": f"{a['name']}" + (f" ({a['caliber']})" if a["caliber"] else "") if a else None,
           "ammo_stock": a["stock"] if a else None,
           "series_count": len(series), "total": total, "shots": shots,
           "avg_per_shot": round(total / shots, 2) if shots else None,
           "ammo_pending": (shots - tr["ammo_booked"]) if tr["ammo_id"] and tr["ammo_auto"] else 0,
           "inner_tens": sum(s["inner_tens"] for s in series)}
    if with_series:
        out["series"] = series
    else:
        out["_series"] = series  # intern für Statistiken
    return out
def _public(t: dict) -> dict:
    return {k: v for k, v in t.items() if not k.startswith("_")}
def _img_path(sid: int, kind: str) -> Path:
    return IMG_DIR / f"{sid}_{kind}.jpg"
def _run_detection(db, sid: int, data: bytes, tr: dict):
    with _detect_lock:
        res = detect.analyze(data, _target(tr["target_type"]), tr["caliber"])
    features.apply_learned_calib(db, tr, res)
    _img_path(sid, "rect").write_bytes(detect.encode_jpeg(res["image"]))
    db.execute("UPDATE series SET calib=?, auto_calib=?, detect_info=?, has_image=1 WHERE id=?",
               (json.dumps(res["calib"]), json.dumps(res["calib"]), json.dumps(res["info"]), sid))
    db.execute("DELETE FROM hits WHERE series_id=?", (sid,))
    db.executemany("INSERT INTO hits(series_id, x, y, source) VALUES(?,?,?, 'auto')",
                   [(sid, x, y) for x, y in res["hits"]])
def _query_trainings(db, user, f: Filters, limit: int = 1000) -> list[dict]:
    where, p = f.sql(user)
    rows = db.execute(f"SELECT * FROM trainings WHERE {where} ORDER BY date DESC, id DESC LIMIT ?",
                      (*p, max(1, min(limit, 5000)))).fetchall()
    return [_training_out(db, dict(r)) for r in rows]
def training_shots(db, tid: int) -> int:
    return int(db.execute("SELECT COALESCE(SUM(COALESCE(s.manual_shots, (SELECT COUNT(*) FROM hits h "
                          "WHERE h.series_id=s.id))),0) FROM series s WHERE s.training_id=?", (tid,)).fetchone()[0])
def sync_ammo(db, tid: int, reason: str | None = None):
    """Automatischer Munitionsabzug: abgebuchte Menge immer an die Schusszahl angleichen."""
    tr = db.execute("SELECT * FROM trainings WHERE id=?", (tid,)).fetchone()
    if not tr or not tr["ammo_id"]:
        return
    target = training_shots(db, tid) if tr["ammo_auto"] else 0
    delta = target - tr["ammo_booked"]
    if not delta:
        return
    db.execute("UPDATE ammo SET stock=MAX(0, stock-?) WHERE id=?", (delta, tr["ammo_id"]))
    db.execute("INSERT INTO ammo_moves(ammo_id, delta, reason, training_id) VALUES(?,?,?,?)",
               (tr["ammo_id"], -delta, reason or (f"Training {tr['date']}" if delta > 0 else f"Korrektur Training {tr['date']}"), tid))
    db.execute("UPDATE trainings SET ammo_booked=? WHERE id=?", (target, tid))
def _refund(db, tr: dict, reason: str):
    if tr["ammo_id"] and tr["ammo_booked"]:
        db.execute("UPDATE ammo SET stock=stock+? WHERE id=?", (tr["ammo_booked"], tr["ammo_id"]))
        db.execute("INSERT INTO ammo_moves(ammo_id, delta, reason, training_id) VALUES(?,?,?,?)",
                   (tr["ammo_id"], tr["ammo_booked"], reason, tr["id"]))
        db.execute("UPDATE trainings SET ammo_booked=0 WHERE id=?", (tr["id"],))
# ---------------------------------------------------------------- Allgemein
@app.get("/api/targets")
def targets():
    return [target_public(k) for k in TARGETS]
# ---------------------------------------------------------------- Trainings / Ergebnisse
@app.get("/api/trainings")
def list_trainings(f: Filters = Depends(), limit: int = 500, db=Depends(get_db), user=Depends(current_user)):
    """Ergebnisse, filterbar nach Scheibe, Waffe, Munition, KW/LW, Distanz und Zeitraum."""
    return [_public(t) for t in _query_trainings(db, user, f, limit)]
@app.get("/api/trainings/filters")
def filter_options(db=Depends(get_db), user=Depends(current_user)):
    """Verfügbare Filterwerte (nur Werte, die in eigenen Ergebnissen vorkommen)."""
    uid = user["id"]
    return {
        "distances": [r[0] for r in db.execute("SELECT DISTINCT distance FROM trainings WHERE user_id=? AND distance "
                                               "IS NOT NULL ORDER BY distance", (uid,))],
        "target_types": [r[0] for r in db.execute("SELECT DISTINCT target_type FROM trainings WHERE user_id=?", (uid,))],
        "weapons": [{**dict(r), "loan": bool(r["loan"])} for r in
                    db.execute("SELECT id, name, loan FROM weapons WHERE user_id=? ORDER BY loan, name", (uid,))],
        "event_types": EVENT_TYPES,
        "ammo": [dict(r) for r in db.execute("SELECT id, name, caliber FROM ammo WHERE user_id=? ORDER BY name", (uid,))],
    }
def _apply_weapon_defaults(db, user, data: dict):
    w = _owned(db, user, "weapons", data.get("weapon_id"))
    if w:
        data.setdefault("category", None)
        data["category"] = data["category"] or w["category"]
        data["caliber"] = data.get("caliber") or w["caliber_mm"]
        data["target_type"] = data.get("target_type") or w["default_target"]
        data["distance"] = data.get("distance") or w["default_distance"]
    _owned(db, user, "ammo", data.get("ammo_id"))
    extras.apply_range(db, user, data)
    features.apply_discipline(db, user, data)
    t = data.get("target_type") or "lg10"
    _target(t)
    data["target_type"] = t
    data["distance"] = data.get("distance") or TARGETS[t]["distance"]
    data["category"] = data.get("category") or TARGETS[t]["category"]
@app.post("/api/trainings", status_code=201)
def create_training(body: TrainingIn, db=Depends(get_db), user=Depends(current_user)):
    """Neues Training. Mit `weapon_id` werden Kategorie, Kaliber, Scheibe und Distanz aus der Waffe übernommen,
    sofern nicht angegeben."""
    d = body.model_dump()
    d["ammo_auto"] = int(d["ammo_auto"])
    d["outdoor"] = int(bool(d.get("outdoor")))
    _apply_weapon_defaults(db, user, d)
    cols = list(d)
    tid = db.execute(f"INSERT INTO trainings(user_id, {', '.join(cols)}) VALUES(?{', ?' * len(cols)})",
                     (user["id"], *d.values())).lastrowid
    features.schedule_weather(tid)
    return _training_out(db, _get_training(db, user, tid), True)
@app.get("/api/trainings/{tid}")
def get_training(tid: int, db=Depends(get_db), user=Depends(current_user)):
    return _training_out(db, _get_training(db, user, tid), True)
@app.patch("/api/trainings/{tid}")
def patch_training(tid: int, body: TrainingPatch, db=Depends(get_db), user=Depends(current_user)):
    tr = _get_training(db, user, tid)
    data = body.model_dump(exclude_unset=True)
    if data.get("target_type"):
        _target(data["target_type"])
    if "weapon_id" in data:
        _owned(db, user, "weapons", data["weapon_id"])
    if "ammo_id" in data and data["ammo_id"] != tr["ammo_id"]:
        _owned(db, user, "ammo", data["ammo_id"])
        _refund(db, tr, "Rückbuchung (Munition im Training geändert)")
    if data.get("range_id"):
        extras.apply_range(db, user, data)
    if data.get("discipline_id"):
        features.get_discipline(db, user, data["discipline_id"])
    for k, v in data.items():
        if k in ("date", "target_type", "scoring", "event_type", "ammo_auto") and v is None:
            continue
        db.execute(f"UPDATE trainings SET {k}=? WHERE id=?", (int(v) if isinstance(v, bool) else v, tid))
    sync_ammo(db, tid, "Fremdmunition – Rückbuchung" if data.get("ammo_auto") is False else None)
    if {"outdoor", "range_id", "date"} & set(data):
        features.schedule_weather(tid)
    return _training_out(db, _get_training(db, user, tid), True)
@app.post("/api/trainings/{tid}/book-ammo")
def book_ammo(tid: int, db=Depends(get_db), user=Depends(current_user)):
    """Aktiviert den automatischen Abzug für dieses Training und gleicht den Bestand sofort ab."""
    t = _get_training(db, user, tid)
    if not t["ammo_id"]:
        raise HTTPException(400, "Für dieses Training ist keine Munition hinterlegt")
    db.execute("UPDATE trainings SET ammo_auto=1 WHERE id=?", (tid,))
    sync_ammo(db, tid)
    return _training_out(db, _get_training(db, user, tid), True)
@app.delete("/api/trainings/{tid}", status_code=204)
def delete_training(tid: int, refund: bool = True, db=Depends(get_db), user=Depends(current_user)):
    """refund=true bucht automatisch abgezogene Munition zurück (z. B. bei Fehleingabe)."""
    tr = _get_training(db, user, tid)
    if refund:
        _refund(db, tr, f"Training {tr['date']} gelöscht")
    for (sid,) in db.execute("SELECT id FROM series WHERE training_id=?", (tid,)).fetchall():
        for kind in ("orig", "rect"):
            _img_path(sid, kind).unlink(missing_ok=True)
    db.execute("DELETE FROM trainings WHERE id=?", (tid,))
    return Response(status_code=204)
# ---------------------------------------------------------------- Serien
@app.post("/api/trainings/{tid}/series", status_code=201)
def create_series(tid: int, image: UploadFile | None = File(None), manual_total: float | None = Form(None),
                  manual_shots: int | None = Form(None), notes: str | None = Form(None),
                  scoring: str | None = Form(None, pattern="^(ring|decimal)$"),
                  db=Depends(get_db), user=Depends(current_user)):
    """Neue Serie. Mit Bild -> automatische Auswertung, ohne Bild -> manuelle Erfassung."""
    tr = _get_training(db, user, tid)
    pos = db.execute("SELECT COALESCE(MAX(position),0)+1 FROM series WHERE training_id=?", (tid,)).fetchone()[0]
    data = None
    if image is not None and image.filename:
        data = image.file.read(settings.MAX_UPLOAD_MB * 1024 * 1024 + 1)
        if len(data) > settings.MAX_UPLOAD_MB * 1024 * 1024:
            raise HTTPException(413, f"Bild größer als {settings.MAX_UPLOAD_MB} MB")
        try:
            orig = detect.load_image(data)
        except Exception:
            raise HTTPException(400, "Bild konnte nicht gelesen werden")
    sid = db.execute("INSERT INTO series(training_id, position, manual_total, manual_shots, notes, scoring) "
                     "VALUES(?,?,?,?,?,?)", (tid, pos, manual_total, manual_shots, notes, scoring)).lastrowid
    if data is not None:
        _img_path(sid, "orig").write_bytes(detect.encode_jpeg(orig, 88))
        _run_detection(db, sid, data, tr)
    sync_ammo(db, tid)
    s, _ = _get_series(db, user, sid)
    return _series_out(db, s, tr)
@app.get("/api/series/{sid}")
def get_series(sid: int, db=Depends(get_db), user=Depends(current_user)):
    s, tr = _get_series(db, user, sid)
    out = _series_out(db, s, tr)
    out["training"] = _public(_training_out(db, tr))
    return out
@app.patch("/api/series/{sid}")
def patch_series(sid: int, body: SeriesPatch, db=Depends(get_db), user=Depends(current_user)):
    """manual_total / manual_shots = null setzt die Handkorrektur zurück."""
    s0, tr0 = _get_series(db, user, sid)
    data = body.model_dump(exclude_unset=True)
    if data.get("calib"):
        features.learn_calib(db, user, tr0, s0, data["calib"])
    if "calib" in data:
        data["calib"] = json.dumps(data["calib"]) if data["calib"] else None
    for k, v in data.items():
        db.execute(f"UPDATE series SET {k}=? WHERE id=?", (v, sid))
    s, tr = _get_series(db, user, sid)
    sync_ammo(db, tr["id"])
    return _series_out(db, s, tr)
@app.put("/api/series/{sid}/hits")
def put_hits(sid: int, hits: list[HitIn], db=Depends(get_db), user=Depends(current_user)):
    """Ersetzt alle Treffer. Koordinaten in mm relativ zur Scheibenmitte (x rechts, y unten)."""
    s, tr = _get_series(db, user, sid)
    if len(hits) > 500:
        raise HTTPException(400, "Zu viele Treffer")
    db.execute("DELETE FROM hits WHERE series_id=?", (sid,))
    db.executemany("INSERT INTO hits(series_id, x, y, source) VALUES(?,?,?,?)",
                   [(sid, h.x, h.y, h.source if h.source in ("auto", "manual") else "manual") for h in hits])
    sync_ammo(db, tr["id"])
    return _series_out(db, s, tr)
@app.post("/api/series/{sid}/redetect")
def redetect(sid: int, db=Depends(get_db), user=Depends(current_user)):
    s, tr = _get_series(db, user, sid)
    p = _img_path(sid, "orig")
    if not p.exists():
        raise HTTPException(400, "Kein Bild vorhanden")
    _run_detection(db, sid, p.read_bytes(), tr)
    s, tr = _get_series(db, user, sid)
    sync_ammo(db, tr["id"])
    return _series_out(db, s, tr)
@app.delete("/api/series/{sid}", status_code=204)
def delete_series(sid: int, db=Depends(get_db), user=Depends(current_user)):
    _, tr = _get_series(db, user, sid)
    for kind in ("orig", "rect"):
        _img_path(sid, kind).unlink(missing_ok=True)
    db.execute("DELETE FROM series WHERE id=?", (sid,))
    sync_ammo(db, tr["id"])
    return Response(status_code=204)
@app.get("/api/series/{sid}/image")
def series_image(sid: int, original: bool = False, db=Depends(get_db), user=Depends(current_user)):
    _get_series(db, user, sid)
    p = _img_path(sid, "orig" if original else "rect")
    if not p.exists():
        raise HTTPException(404, "Kein Bild")
    return FileResponse(p, media_type="image/jpeg", headers={"Cache-Control": "private, max-age=86400"})
@app.get("/api/series/{sid}/target.svg")
def series_svg(sid: int, size: int = 600, db=Depends(get_db), user=Depends(current_user)):
    s, tr = _get_series(db, user, sid)
    hits = [(r["x"], r["y"]) for r in db.execute("SELECT x, y FROM hits WHERE series_id=? ORDER BY id", (sid,))]
    svg = target_svg(_target(tr["target_type"]), hits, tr["caliber"], f"Serie {s['position']} – {tr['date']}",
                     max(100, min(size, 4000)))
    return Response(svg, media_type="image/svg+xml")
# ---------------------------------------------------------------- Statistik / Dashboard
def _avg(total, shots):
    return round(total / shots, 2) if shots else None
@app.get("/api/stats")
def stats(f: Filters = Depends(), db=Depends(get_db), user=Depends(current_user)):
    trs = list(reversed(_query_trainings(db, user, f)))
    return {"points": [{"id": t["id"], "date": t["date"], "avg_per_shot": t["avg_per_shot"], "total": t["total"],
                        "shots": t["shots"]} for t in trs if t["shots"]]}
@app.get("/api/dashboard")
def dashboard(f: Filters = Depends(), db=Depends(get_db), user=Depends(current_user)):
    """Alle Kennzahlen für das Dashboard in einem Aufruf (gefiltert wie die Ergebnisliste)."""
    trs = list(reversed(_query_trainings(db, user, f)))
    shots = sum(t["shots"] for t in trs)
    total = sum(t["total"] for t in trs)
    best = None
    rings = [0] * 11
    for t in trs:
        for s in t["_series"]:
            if s["shots"] and (best is None or s["total"] / s["shots"] > best["avg"]):
                best = {"avg": round(s["total"] / s["shots"], 2), "total": s["total"], "shots": s["shots"],
                        "training_id": t["id"], "series_id": s["id"], "date": t["date"]}
            for h in s["hits"]:
                rings[h["ring"]] += 1
    def group(keyfn, namefn):
        g = defaultdict(lambda: {"trainings": 0, "shots": 0, "total": 0.0})
        for t in trs:
            k = keyfn(t)
            g[k]["trainings"] += 1
            g[k]["shots"] += t["shots"]
            g[k]["total"] += t["total"]
        return [{"key": k, "name": namefn(k), "trainings": v["trainings"], "shots": v["shots"],
                 "avg": _avg(v["total"], v["shots"])} for k, v in g.items()]
    wnames = {t["weapon_id"]: t["weapon_name"] for t in trs}
    by_weapon = sorted(group(lambda t: t["weapon_id"], lambda k: wnames.get(k) or "ohne Waffe"),
                       key=lambda x: -x["trainings"])
    by_distance = sorted(group(lambda t: t["distance"], lambda k: f"{k:g} m" if k else "ohne Angabe"),
                         key=lambda x: x["key"] or 0)
    by_category = group(lambda t: t["category"] or "–", lambda k: {"KW": "Kurzwaffe", "LW": "Langwaffe"}.get(k, k))
    by_target = group(lambda t: t["target_type"], lambda k: TARGETS.get(k, {}).get("name", k))
    by_event = group(lambda t: t["event_type"] or "training", lambda k: EVENT_TYPES.get(k, k))
    from .inventory import care_status
    maintenance = []
    # Leihwaffen werden vom Verleiher gepflegt -> nicht in der Wartungsübersicht
    for w in db.execute("SELECT * FROM weapons WHERE user_id=? AND active=1 AND COALESCE(loan,0)=0 ORDER BY name",
                        (user["id"],)):
        cs = care_status(db, dict(w))
        maintenance.append({"id": w["id"], "name": w["name"], **cs})
    # Monate (lückenlos) für Häufigkeit
    months = []
    if trs:
        start = _date.fromisoformat(f.date_from) if f.date_from else _date.fromisoformat(trs[0]["date"])
        end = _date.today()
        y, m = start.year, start.month
        while (y, m) <= (end.year, end.month):
            months.append(f"{y:04d}-{m:02d}")
            y, m = (y + 1, 1) if m == 12 else (y, m + 1)
        months = months[-24:]
    mstat = {k: {"month": k, "trainings": 0, "shots": 0, "total": 0.0} for k in months}
    weekday = [0] * 7
    for t in trs:
        k = t["date"][:7]
        if k in mstat:
            mstat[k]["trainings"] += 1
            mstat[k]["shots"] += t["shots"]
            mstat[k]["total"] += t["total"]
        try:
            weekday[_date.fromisoformat(t["date"]).weekday()] += 1
        except ValueError:
            pass
    monthly = [{**v, "avg": _avg(v["total"], v["shots"]), "total": round(v["total"], 1)} for v in mstat.values()]
    ammo = [dict(a) | {"low": a["min_stock"] is not None and a["stock"] <= a["min_stock"]}
            for a in db.execute("SELECT id, name, caliber, stock, min_stock FROM ammo WHERE user_id=? ORDER BY name",
                                (user["id"],))]
    last = trs[-1]["date"] if trs else None
    return {
        "kpis": {"trainings": len(trs), "series": sum(t["series_count"] for t in trs), "shots": shots,
                 "total": round(total, 1), "avg_per_shot": _avg(total, shots), "best_series": best,
                 "inner_tens": sum(t["inner_tens"] for t in trs), "last_training": last,
                 "days_since_last": (_date.today() - _date.fromisoformat(last)).days if last else None,
                 "active_days": len({t["date"] for t in trs})},
        "trend": [{"id": t["id"], "date": t["date"], "avg": t["avg_per_shot"], "target_type": t["target_type"]}
                  for t in trs if t["shots"]],
        "monthly": monthly, "weekday": weekday, "rings": rings,
        "by_weapon": by_weapon, "by_distance": by_distance, "by_category": by_category, "by_target": by_target,
        "by_event": by_event, "maintenance": maintenance,
        "ammo": ammo, "recent": [_public(t) for t in trs[-5:][::-1]],
        **extras.dashboard_extras(db, user),
        **features.dashboard_more(db, user),
    }
@app.get("/api/analysis")
def analysis(f: Filters = Depends(), db=Depends(get_db), user=Depends(current_user)):
    """Alle Treffer (mm) der gefilterten Trainings einer Scheibenart – für Ghost-Target/Heatmap."""
    trs = _query_trainings(db, user, f)
    if not f.target_type:
        counts = defaultdict(int)
        for t in trs:
            counts[t["target_type"]] += sum(len(s["hits"]) for s in t["_series"])
        if counts:
            f.target_type = max(counts, key=counts.get)
            trs = [t for t in trs if t["target_type"] == f.target_type]
    hits, per_training = [], []
    for t in reversed(trs):
        th = [(h["x"], h["y"]) for s in t["_series"] for h in s["hits"]]
        hits += [{"x": x, "y": y, "training_id": t["id"], "date": t["date"]} for x, y in th]
        g = group_stats(th)
        if g:
            per_training.append({"id": t["id"], "date": t["date"], "n": len(th), **g})
    g = group_stats([(h["x"], h["y"]) for h in hits])
    dist = None
    if trs:
        ds = [t["distance"] for t in trs if t["distance"]]
        dist = max(set(ds), key=ds.count) if ds else None
    return {"target_type": f.target_type, "trainings": len(trs), "hits": hits, "group": g,
            "mean_radius_moa": moa(g["mean_radius"], dist) if g else None, "distance": dist,
            "per_training": per_training}
@app.get("/api/export/logbook.csv")
def export_csv(f: Filters = Depends(), db=Depends(get_db), user=Depends(current_user)):
    rows = logbook.rows(_query_trainings(db, user, f, 5000))
    return Response(logbook.to_csv(rows), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": f'attachment; filename="schiessbuch-{_date.today()}.csv"'})
@app.get("/api/export/logbook.pdf")
def export_pdf(f: Filters = Depends(), signature: str = Query("footer", pattern="^(none|footer|row)$"),
               title: str | None = Query(None, max_length=120), db=Depends(get_db), user=Depends(current_user)):
    """Schießbuch als PDF, z. B. für den Bedürfnisnachweis. signature: none | footer | row"""
    rows = logbook.rows(_query_trainings(db, user, f, 5000))
    pdf = logbook.to_pdf(rows, user, f.date_from, f.date_to, signature, title)
    return Response(pdf, media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="schiessbuch-{_date.today()}.pdf"'})
@app.exception_handler(sqlite3.Error)
def _sqlerr(_, exc):
    return JSONResponse({"detail": "Datenbankfehler"}, status_code=500)
app.mount("/", StaticFiles(directory=Path(__file__).parent.parent / "static", html=True), name="static")
