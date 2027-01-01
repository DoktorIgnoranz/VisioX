import json
import secrets
import sqlite3
import threading
from contextlib import asynccontextmanager
from datetime import date as _date
from pathlib import Path

from fastapi import Depends, FastAPI, File, Form, HTTPException, Response, UploadFile
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from starlette.middleware.sessions import SessionMiddleware

from . import detect
from .auth import current_user, hash_token, router as auth_router
from .config import settings
from .db import get_db, init_db
from .render import target_svg
from .targets import TARGETS, group_stats, score_hit, target_public

@asynccontextmanager
async def lifespan(_app):
    init_db()
    yield


app = FastAPI(title="VisioX API", version="1.0.0", docs_url="/api/docs",
              openapi_url="/api/openapi.json", redoc_url=None, lifespan=lifespan)
app.add_middleware(SessionMiddleware, secret_key=settings.SESSION_SECRET, session_cookie="st_session",
                   max_age=settings.SESSION_DAYS * 86400, same_site="lax", https_only=settings.COOKIE_SECURE)
app.include_router(auth_router)

IMG_DIR = settings.DATA_DIR / "images"
_detect_lock = threading.Semaphore(1)  # max. eine Bildanalyse gleichzeitig -> geringer RAM/CPU-Bedarf


# ---------------------------------------------------------------- Modelle
class TrainingIn(BaseModel):
    date: str = Field(default_factory=lambda: _date.today().isoformat())
    target_type: str = "lg10"
    scoring: str = Field("ring", pattern="^(ring|decimal)$")
    caliber: float | None = Field(None, gt=0, le=20)
    location: str | None = None
    weapon: str | None = None
    notes: str | None = None


class TrainingPatch(BaseModel):
    date: str | None = None
    target_type: str | None = None
    scoring: str | None = Field(None, pattern="^(ring|decimal)$")
    caliber: float | None = Field(None, gt=0, le=20)
    location: str | None = None
    weapon: str | None = None
    notes: str | None = None


class Calib(BaseModel):
    cx: float
    cy: float
    ppmm: float = Field(gt=0)
    w: int
    h: int


class SeriesPatch(BaseModel):
    manual_total: float | None = None
    manual_shots: int | None = Field(None, ge=0, le=1000)
    notes: str | None = None
    position: int | None = None
    calib: Calib | None = None


class HitIn(BaseModel):
    x: float = Field(ge=-1000, le=1000)
    y: float = Field(ge=-1000, le=1000)
    source: str = "manual"


class TokenIn(BaseModel):
    name: str = Field("App", max_length=80)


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


def _series_out(db, s: dict, tr: dict) -> dict:
    t = TARGETS.get(tr["target_type"], TARGETS["lg10"])
    hits = [dict(h) for h in db.execute("SELECT id, x, y, source FROM hits WHERE series_id=? ORDER BY id",
                                         (s["id"],))]
    key = "decimal" if tr["scoring"] == "decimal" else "ring"
    computed = 0.0
    inner = 0
    for h in hits:
        sc = score_hit(t, h["x"], h["y"], tr["caliber"])
        h.update(sc)
        computed += sc[key]
        inner += 1 if sc["inner"] else 0
    computed = round(computed, 1)
    shots = s["manual_shots"] if s["manual_shots"] is not None else len(hits)
    total = s["manual_total"] if s["manual_total"] is not None else computed
    return {
        "id": s["id"], "training_id": s["training_id"], "position": s["position"],
        "has_image": bool(s["has_image"]),
        "image_url": f"/api/series/{s['id']}/image" if s["has_image"] else None,
        "svg_url": f"/api/series/{s['id']}/target.svg",
        "calib": json.loads(s["calib"]) if s["calib"] else None,
        "detect_info": json.loads(s["detect_info"]) if s["detect_info"] else None,
        "hits": hits, "computed_total": computed, "manual_total": s["manual_total"],
        "manual_shots": s["manual_shots"], "total": total, "shots": shots, "inner_tens": inner,
        "overridden": s["manual_total"] is not None,
        "group": group_stats([(h["x"], h["y"]) for h in hits]),
        "notes": s["notes"], "created_at": s["created_at"],
    }


def _training_out(db, tr: dict, with_series: bool = False) -> dict:
    series = [_series_out(db, dict(s), tr) for s in
              db.execute("SELECT * FROM series WHERE training_id=? ORDER BY position, id", (tr["id"],))]
    total = round(sum(s["total"] for s in series), 1)
    shots = sum(s["shots"] for s in series)
    out = {**{k: tr[k] for k in ("id", "date", "target_type", "scoring", "caliber", "location", "weapon",
                                "notes", "created_at")},
           "target_name": TARGETS.get(tr["target_type"], {}).get("name", tr["target_type"]),
           "series_count": len(series), "total": total, "shots": shots,
           "avg_per_shot": round(total / shots, 2) if shots else None,
           "inner_tens": sum(s["inner_tens"] for s in series)}
    if with_series:
        out["series"] = series
    return out


def _img_path(sid: int, kind: str) -> Path:
    return IMG_DIR / f"{sid}_{kind}.jpg"


def _run_detection(db, sid: int, data: bytes, tr: dict):
    with _detect_lock:
        res = detect.analyze(data, _target(tr["target_type"]), tr["caliber"])
    _img_path(sid, "rect").write_bytes(detect.encode_jpeg(res["image"]))
    db.execute("UPDATE series SET calib=?, detect_info=?, has_image=1 WHERE id=?",
               (json.dumps(res["calib"]), json.dumps(res["info"]), sid))
    db.execute("DELETE FROM hits WHERE series_id=?", (sid,))
    db.executemany("INSERT INTO hits(series_id, x, y, source) VALUES(?,?,?, 'auto')",
                   [(sid, x, y) for x, y in res["hits"]])


# ---------------------------------------------------------------- Routen
@app.get("/healthz", include_in_schema=False)
def healthz():
    return {"ok": True}


@app.get("/api/config")
def public_config():
    return {"auth_mode": settings.AUTH_MODE}


@app.get("/api/me")
def me(user=Depends(current_user)):
    return {"id": user["id"], "email": user["email"], "name": user["name"], "auth_mode": settings.AUTH_MODE}


@app.get("/api/targets")
def targets():
    return [target_public(k) for k in TARGETS]


@app.get("/api/trainings")
def list_trainings(target_type: str | None = None, limit: int = 200, db=Depends(get_db), user=Depends(current_user)):
    q, p = "SELECT * FROM trainings WHERE user_id=?", [user["id"]]
    if target_type:
        q += " AND target_type=?"
        p.append(target_type)
    q += " ORDER BY date DESC, id DESC LIMIT ?"
    p.append(max(1, min(limit, 1000)))
    return [_training_out(db, dict(r)) for r in db.execute(q, p)]


@app.post("/api/trainings", status_code=201)
def create_training(body: TrainingIn, db=Depends(get_db), user=Depends(current_user)):
    _target(body.target_type)
    cur = db.execute("INSERT INTO trainings(user_id, date, target_type, scoring, caliber, location, weapon, notes) "
                     "VALUES(?,?,?,?,?,?,?,?)", (user["id"], body.date, body.target_type, body.scoring,
                                                 body.caliber, body.location, body.weapon, body.notes))
    return _training_out(db, _get_training(db, user, cur.lastrowid), True)


@app.get("/api/trainings/{tid}")
def get_training(tid: int, db=Depends(get_db), user=Depends(current_user)):
    return _training_out(db, _get_training(db, user, tid), True)


@app.patch("/api/trainings/{tid}")
def patch_training(tid: int, body: TrainingPatch, db=Depends(get_db), user=Depends(current_user)):
    _get_training(db, user, tid)
    data = body.model_dump(exclude_unset=True)
    if "target_type" in data:
        _target(data["target_type"])
    for k, v in data.items():
        db.execute(f"UPDATE trainings SET {k}=? WHERE id=?", (v, tid))
    return _training_out(db, _get_training(db, user, tid), True)


@app.delete("/api/trainings/{tid}", status_code=204)
def delete_training(tid: int, db=Depends(get_db), user=Depends(current_user)):
    _get_training(db, user, tid)
    for (sid,) in db.execute("SELECT id FROM series WHERE training_id=?", (tid,)).fetchall():
        for kind in ("orig", "rect"):
            _img_path(sid, kind).unlink(missing_ok=True)
    db.execute("DELETE FROM trainings WHERE id=?", (tid,))
    return Response(status_code=204)


@app.post("/api/trainings/{tid}/series", status_code=201)
def create_series(tid: int, image: UploadFile | None = File(None), manual_total: float | None = Form(None),
                  manual_shots: int | None = Form(None), notes: str | None = Form(None),
                  db=Depends(get_db), user=Depends(current_user)):
    """Neue Serie/Durchgang. Mit Bild -> automatische Auswertung. Ohne Bild -> manuelle Eingabe."""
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
    cur = db.execute("INSERT INTO series(training_id, position, manual_total, manual_shots, notes) VALUES(?,?,?,?,?)",
                     (tid, pos, manual_total, manual_shots, notes))
    sid = cur.lastrowid
    if data is not None:
        _img_path(sid, "orig").write_bytes(detect.encode_jpeg(orig, 88))
        _run_detection(db, sid, data, tr)
    s, _ = _get_series(db, user, sid)
    return _series_out(db, s, tr)


@app.get("/api/series/{sid}")
def get_series(sid: int, db=Depends(get_db), user=Depends(current_user)):
    s, tr = _get_series(db, user, sid)
    out = _series_out(db, s, tr)
    out["training"] = _training_out(db, tr)
    return out


@app.patch("/api/series/{sid}")
def patch_series(sid: int, body: SeriesPatch, db=Depends(get_db), user=Depends(current_user)):
    """manual_total / manual_shots = null setzt die Handkorrektur zurück."""
    s, tr = _get_series(db, user, sid)
    data = body.model_dump(exclude_unset=True)
    if "calib" in data:
        data["calib"] = json.dumps(data["calib"]) if data["calib"] else None
    for k, v in data.items():
        db.execute(f"UPDATE series SET {k}=? WHERE id=?", (v, sid))
    s, tr = _get_series(db, user, sid)
    return _series_out(db, s, tr)


@app.put("/api/series/{sid}/hits")
def put_hits(sid: int, hits: list[HitIn], db=Depends(get_db), user=Depends(current_user)):
    """Ersetzt alle Treffer der Serie. Koordinaten in mm relativ zur Scheibenmitte (x rechts, y unten)."""
    s, tr = _get_series(db, user, sid)
    if len(hits) > 500:
        raise HTTPException(400, "Zu viele Treffer")
    db.execute("DELETE FROM hits WHERE series_id=?", (sid,))
    db.executemany("INSERT INTO hits(series_id, x, y, source) VALUES(?,?,?,?)",
                   [(sid, h.x, h.y, h.source if h.source in ("auto", "manual") else "manual") for h in hits])
    return _series_out(db, s, tr)


@app.post("/api/series/{sid}/redetect")
def redetect(sid: int, db=Depends(get_db), user=Depends(current_user)):
    s, tr = _get_series(db, user, sid)
    p = _img_path(sid, "orig")
    if not p.exists():
        raise HTTPException(400, "Kein Bild vorhanden")
    _run_detection(db, sid, p.read_bytes(), tr)
    s, tr = _get_series(db, user, sid)
    return _series_out(db, s, tr)


@app.delete("/api/series/{sid}", status_code=204)
def delete_series(sid: int, db=Depends(get_db), user=Depends(current_user)):
    _get_series(db, user, sid)
    for kind in ("orig", "rect"):
        _img_path(sid, kind).unlink(missing_ok=True)
    db.execute("DELETE FROM series WHERE id=?", (sid,))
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
    svg = target_svg(_target(tr["target_type"]), hits, tr["caliber"], tr["scoring"],
                     f"Serie {s['position']} – {tr['date']}", max(100, min(size, 4000)))
    return Response(svg, media_type="image/svg+xml")


@app.get("/api/stats")
def stats(target_type: str | None = None, db=Depends(get_db), user=Depends(current_user)):
    trs = list_trainings(target_type, 1000, db, user)
    trs.reverse()
    return {"points": [{"id": t["id"], "date": t["date"], "avg_per_shot": t["avg_per_shot"],
                        "total": t["total"], "shots": t["shots"]} for t in trs if t["shots"]]}


@app.get("/api/tokens")
def list_tokens(db=Depends(get_db), user=Depends(current_user)):
    return [dict(r) for r in db.execute("SELECT id, name, created_at, last_used FROM api_tokens WHERE user_id=?",
                                         (user["id"],))]


@app.post("/api/tokens", status_code=201)
def create_token(body: TokenIn, db=Depends(get_db), user=Depends(current_user)):
    tok = "st_" + secrets.token_urlsafe(32)
    cur = db.execute("INSERT INTO api_tokens(user_id, name, token_hash) VALUES(?,?,?)",
                     (user["id"], body.name, hash_token(tok)))
    return {"id": cur.lastrowid, "name": body.name, "token": tok}


@app.delete("/api/tokens/{tok_id}", status_code=204)
def delete_token(tok_id: int, db=Depends(get_db), user=Depends(current_user)):
    db.execute("DELETE FROM api_tokens WHERE id=? AND user_id=?", (tok_id, user["id"]))
    return Response(status_code=204)


@app.exception_handler(sqlite3.Error)
def _sqlerr(_, exc):
    return JSONResponse({"detail": "Datenbankfehler"}, status_code=500)


app.mount("/", StaticFiles(directory=Path(__file__).parent.parent / "static", html=True), name="static")
