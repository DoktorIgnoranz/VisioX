"""VisioX 4.0: Disziplinen, Bestwerte & Ziele, Gruppen/Mannschaften, Kalender (iCal), Erinnerungen per E-Mail,
Wetterdaten, Visierungs-Tagebuch, lernende Trefferkennung, Audit-Log, Datenexport & Kontolöschung, Passkeys,
verschlüsselte Backups und Spracheinstellung."""
import base64
import io
import json
import os
import re
import secrets
import statistics
import threading
import time
import zipfile
from datetime import date as _date, datetime, timedelta
from pathlib import Path
from urllib.parse import urlparse

import httpx
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.scrypt import Scrypt
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import PlainTextResponse, StreamingResponse
from pydantic import BaseModel, Field

from .auth import admin_user, current_user, start_session, user_public
from .config import settings
from .db import connect, get_db
from .mailer import get_setting, html_mail, mail_config, mail_configured, send_mail, set_setting
from .security import throttle, verify_password
from .targets import TARGETS

router = APIRouter()
IMG_DIR = settings.DATA_DIR / "images"


def _one(db, sql, *p):
    r = db.execute(sql, p).fetchone()
    return dict(r) if r else None


def _rows(db, sql, *p):
    return [dict(r) for r in db.execute(sql, p)]


# ================================================================== Disziplinen
PRESETS = [
    ("Luftgewehr 40 Schuss", "lg10", "LW", 10, 40, 4, 50, "decimal"),
    ("Luftgewehr 60 Schuss", "lg10", "LW", 10, 60, 6, 75, "decimal"),
    ("Luftpistole 40 Schuss", "lp10", "KW", 10, 40, 4, 50, "ring"),
    ("Luftpistole 60 Schuss", "lp10", "KW", 10, 60, 6, 75, "ring"),
    ("KK liegend 60 Schuss", "kk50", "LW", 50, 60, 6, 50, "decimal"),
    ("KK 3×20", "kk50", "LW", 50, 60, 6, 90, "ring"),
    ("Sportpistole Präzision 30 Schuss", "p25", "KW", 25, 30, 6, None, "ring"),
    ("Pistole 50 m 60 Schuss", "p25", "KW", 50, 60, 6, 90, "ring"),
]


def seed_presets(db):
    if not db.execute("SELECT 1 FROM disciplines WHERE user_id IS NULL LIMIT 1").fetchone():
        db.executemany("INSERT INTO disciplines(user_id, name, target_type, category, distance, shots, series_count, "
                       "time_limit, scoring) VALUES(NULL,?,?,?,?,?,?,?,?)", PRESETS)


class DisciplineIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    target_type: str | None = None
    category: str | None = Field(None, pattern="^(KW|LW)$")
    distance: float | None = Field(None, gt=0, le=5000)
    shots: int | None = Field(None, ge=1, le=1000)
    series_count: int | None = Field(None, ge=1, le=100)
    time_limit: int | None = Field(None, ge=1, le=1000)
    scoring: str | None = Field(None, pattern="^(ring|decimal)$")
    notes: str | None = Field(None, max_length=1000)


def get_discipline(db, user, did) -> dict:
    d = _one(db, "SELECT * FROM disciplines WHERE id=? AND (user_id IS NULL OR user_id=?)", did, user["id"])
    if not d:
        raise HTTPException(404, "Disziplin nicht gefunden")
    return d


def discipline_name(db, did):
    if not did:
        return None
    r = db.execute("SELECT name FROM disciplines WHERE id=?", (did,)).fetchone()
    return r[0] if r else None


def apply_discipline(db, user, data: dict):
    if not data.get("discipline_id"):
        return
    d = get_discipline(db, user, data["discipline_id"])
    data["target_type"] = data.get("target_type") or d["target_type"]
    data["category"] = data.get("category") or d["category"]
    data["distance"] = data.get("distance") or d["distance"]
    if d["scoring"] and data.get("scoring") in (None, "ring"):
        data["scoring"] = d["scoring"]


@router.get("/api/disciplines")
def list_disciplines(db=Depends(get_db), user=Depends(current_user)):
    seed_presets(db)
    return [r | {"preset": r["user_id"] is None, "target_name": TARGETS.get(r["target_type"] or "", {}).get("name")}
            for r in _rows(db, "SELECT * FROM disciplines WHERE user_id IS NULL OR user_id=? ORDER BY user_id IS NULL, name",
                           user["id"])]


@router.post("/api/disciplines", status_code=201)
def create_discipline(body: DisciplineIn, db=Depends(get_db), user=Depends(current_user)):
    if body.target_type and body.target_type not in TARGETS:
        raise HTTPException(400, "Unbekannte Scheibe")
    d = body.model_dump()
    did = db.execute(f"INSERT INTO disciplines(user_id, {', '.join(d)}) VALUES(?{', ?' * len(d)})",
                     (user["id"], *d.values())).lastrowid
    return get_discipline(db, user, did)


@router.patch("/api/disciplines/{did}")
def patch_discipline(did: int, body: DisciplineIn, db=Depends(get_db), user=Depends(current_user)):
    d = get_discipline(db, user, did)
    if d["user_id"] is None:
        raise HTTPException(400, "Vorlagen können nicht geändert werden – bitte eine eigene Disziplin anlegen")
    for k, v in body.model_dump().items():
        db.execute(f"UPDATE disciplines SET {k}=? WHERE id=?", (v, did))
    return get_discipline(db, user, did)


@router.delete("/api/disciplines/{did}", status_code=204)
def delete_discipline(did: int, db=Depends(get_db), user=Depends(current_user)):
    d = get_discipline(db, user, did)
    if d["user_id"] is None:
        raise HTTPException(400, "Vorlagen können nicht gelöscht werden")
    db.execute("UPDATE trainings SET discipline_id=NULL WHERE discipline_id=? AND user_id=?", (did, user["id"]))
    db.execute("DELETE FROM disciplines WHERE id=?", (did,))
    return Response(status_code=204)


# ================================================================== Bestwerte & Ziele
TR_SQL = ("SELECT t.*, COALESCE((SELECT SUM(COALESCE(s.manual_shots, (SELECT COUNT(*) FROM hits h WHERE h.series_id=s.id))) "
          "FROM series s WHERE s.training_id=t.id),0) AS shots FROM trainings t WHERE t.user_id=?")


def _totals(uid: int, db) -> list[dict]:
    """Trainings mit Schusszahl und Ringsumme (Ringsumme über die Auswertung in main)."""
    from .main import _training_out
    return [_training_out(db, dict(r)) for r in db.execute("SELECT * FROM trainings WHERE user_id=? ORDER BY date", (uid,))]


def compute_bests(db, uid: int, trs: list[dict] | None = None) -> dict:
    trs = trs if trs is not None else _totals(uid, db)
    discs = {d["id"]: d for d in _rows(db, "SELECT * FROM disciplines WHERE user_id IS NULL OR user_id=?", uid)}
    by_disc, by_weapon, best_series = {}, {}, None
    for t in trs:
        d = discs.get(t.get("discipline_id"))
        if d and t["shots"] and (not d["shots"] or t["shots"] == d["shots"]):
            cur = by_disc.get(d["id"])
            if not cur or t["total"] > cur["total"]:
                by_disc[d["id"]] = {"discipline_id": d["id"], "name": d["name"], "total": t["total"], "shots": t["shots"],
                                    "training_id": t["id"], "date": t["date"]}
        if t.get("weapon_id") and t["shots"] >= 10 and t.get("avg_per_shot") is not None:
            cur = by_weapon.get(t["weapon_id"])
            if not cur or t["avg_per_shot"] > cur["avg"]:
                by_weapon[t["weapon_id"]] = {"weapon_id": t["weapon_id"], "name": t.get("weapon_name"), "avg": t["avg_per_shot"],
                                             "training_id": t["id"], "date": t["date"]}
        for s in t.get("_series", []):
            if s["shots"] >= 5:
                avg = s["total"] / s["shots"]
                if not best_series or avg > best_series["avg"]:
                    best_series = {"avg": round(avg, 2), "total": s["total"], "shots": s["shots"], "training_id": t["id"],
                                   "series_id": s["id"], "date": t["date"]}
    return {"disciplines": sorted(by_disc.values(), key=lambda x: x["name"]),
            "weapons": sorted(by_weapon.values(), key=lambda x: x["name"] or ""), "best_series": best_series}


@router.get("/api/bests")
def bests(db=Depends(get_db), user=Depends(current_user)):
    return compute_bests(db, user["id"])


@router.get("/api/trainings/{tid}/records")
def training_records(tid: int, db=Depends(get_db), user=Depends(current_user)):
    """Welche Bestwerte hat dieses Training aufgestellt?"""
    b = compute_bests(db, user["id"])
    out = [f"Bestwert {x['name']}: {x['total']:g} Ringe" for x in b["disciplines"] if x["training_id"] == tid]
    out += [f"Bester Schnitt mit {x['name']}: {x['avg']:.2f}" for x in b["weapons"] if x["training_id"] == tid]
    if b["best_series"] and b["best_series"]["training_id"] == tid:
        out.append(f"Beste Serie aller Zeiten: Ø {b['best_series']['avg']:.2f}")
    return out


class GoalIn(BaseModel):
    title: str = Field(min_length=1, max_length=150)
    metric: str = Field(pattern="^(avg_per_shot|best_total|trainings|shots)$")
    target: float = Field(gt=0, le=1_000_000)
    discipline_id: int | None = None
    weapon_id: int | None = None
    start_date: str | None = Field(None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    due_date: str | None = Field(None, pattern=r"^\d{4}-\d{2}-\d{2}$")


METRICS = {"avg_per_shot": "Ø Ringe pro Schuss", "best_total": "Bestes Ergebnis (Ringe)", "trainings": "Anzahl Trainings",
           "shots": "Anzahl Schuss"}


def goal_progress(g: dict, trs: list[dict]) -> dict:
    start = g["start_date"] or (g["created_at"] or "")[:10]
    sel = [t for t in trs if t["date"] >= start and (not g["due_date"] or t["date"] <= g["due_date"])
           and (not g["discipline_id"] or t.get("discipline_id") == g["discipline_id"])
           and (not g["weapon_id"] or t.get("weapon_id") == g["weapon_id"])]
    if g["metric"] == "avg_per_shot":
        shots = sum(t["shots"] for t in sel)
        cur = round(sum(t["total"] for t in sel) / shots, 2) if shots else 0
    elif g["metric"] == "best_total":
        cur = max((t["total"] for t in sel), default=0)
    elif g["metric"] == "trainings":
        cur = len(sel)
    else:
        cur = sum(t["shots"] for t in sel)
    done = cur >= g["target"]
    overdue = bool(g["due_date"] and not done and g["due_date"] < _date.today().isoformat())
    return {**g, "metric_label": METRICS[g["metric"]], "current": cur, "progress": round(min(1, cur / g["target"]), 3),
            "done": done, "overdue": overdue, "trainings_counted": len(sel)}


@router.get("/api/goals")
def list_goals(db=Depends(get_db), user=Depends(current_user)):
    trs = _totals(user["id"], db)
    return [goal_progress(g, trs) for g in _rows(db, "SELECT * FROM goals WHERE user_id=? ORDER BY due_date IS NULL, due_date", user["id"])]


@router.post("/api/goals", status_code=201)
def create_goal(body: GoalIn, db=Depends(get_db), user=Depends(current_user)):
    d = body.model_dump()
    d["start_date"] = d["start_date"] or _date.today().isoformat()
    db.execute(f"INSERT INTO goals(user_id, {', '.join(d)}) VALUES(?{', ?' * len(d)})", (user["id"], *d.values()))
    return list_goals(db, user)


@router.delete("/api/goals/{gid}", status_code=204)
def delete_goal(gid: int, db=Depends(get_db), user=Depends(current_user)):
    db.execute("DELETE FROM goals WHERE id=? AND user_id=?", (gid, user["id"]))
    return Response(status_code=204)


def dashboard_more(db, user) -> dict:
    trs = _totals(user["id"], db)
    goals = [goal_progress(g, trs) for g in _rows(db, "SELECT * FROM goals WHERE user_id=?", user["id"])]
    today = _date.today().isoformat()
    events = _rows(db, "SELECT * FROM events WHERE user_id=? AND date>=? ORDER BY date, time LIMIT 5", user["id"], today)
    return {"goals": goals, "bests": compute_bests(db, user["id"], trs), "events": events}


# ================================================================== Gruppen / Mannschaften
class GroupIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)


class InviteIn(BaseModel):
    login: str = Field(min_length=1, max_length=200)
    role: str = Field("member", pattern="^(member|trainer)$")


def _membership(db, gid, uid):
    return _one(db, "SELECT * FROM group_members WHERE group_id=? AND user_id=?", gid, uid)


def _require_trainer(db, gid, uid):
    m = _membership(db, gid, uid)
    if not m or m["role"] != "trainer" or m["status"] != "active":
        raise HTTPException(403, "Nur Trainer/Mannschaftsführer dieser Gruppe")


@router.get("/api/groups")
def list_groups(db=Depends(get_db), user=Depends(current_user)):
    out = []
    for g in _rows(db, "SELECT g.*, m.role AS my_role, m.status AS my_status FROM groups g JOIN group_members m "
                       "ON m.group_id=g.id WHERE m.user_id=? ORDER BY g.name", user["id"]):
        g["members"] = _rows(db, "SELECT u.id, COALESCE(u.name, u.username) AS name, m.role, m.status FROM group_members m "
                                 "JOIN users u ON u.id=m.user_id WHERE m.group_id=? ORDER BY m.role DESC, name", g["id"])
        out.append(g)
    return out


@router.post("/api/groups", status_code=201)
def create_group(body: GroupIn, db=Depends(get_db), user=Depends(current_user)):
    gid = db.execute("INSERT INTO groups(name, created_by) VALUES(?,?)", (body.name, user["id"])).lastrowid
    db.execute("INSERT INTO group_members(group_id, user_id, role, status) VALUES(?,?, 'trainer', 'active')", (gid, user["id"]))
    return {"id": gid}


@router.post("/api/groups/{gid}/invite")
def invite(gid: int, body: InviteIn, db=Depends(get_db), user=Depends(current_user)):
    _require_trainer(db, gid, user["id"])
    u = _one(db, "SELECT id, email FROM users WHERE (username=? COLLATE NOCASE OR email=? COLLATE NOCASE) AND active=1",
             body.login.strip(), body.login.strip())
    if not u:
        raise HTTPException(404, "Kein aktiver Benutzer mit diesem Namen / dieser E-Mail")
    if _membership(db, gid, u["id"]):
        raise HTTPException(400, "Bereits Mitglied oder eingeladen")
    db.execute("INSERT INTO group_members(group_id, user_id, role, status) VALUES(?,?,?, 'invited')", (gid, u["id"], body.role))
    return {"ok": True}


@router.post("/api/groups/{gid}/accept")
def accept_invite(gid: int, db=Depends(get_db), user=Depends(current_user)):
    if not _membership(db, gid, user["id"]):
        raise HTTPException(404, "Keine Einladung")
    db.execute("UPDATE group_members SET status='active' WHERE group_id=? AND user_id=?", (gid, user["id"]))
    return {"ok": True}


@router.delete("/api/groups/{gid}/members/{uid}", status_code=204)
def remove_member(gid: int, uid: int, db=Depends(get_db), user=Depends(current_user)):
    if uid != user["id"]:
        _require_trainer(db, gid, user["id"])
    db.execute("DELETE FROM group_members WHERE group_id=? AND user_id=?", (gid, uid))
    if not db.execute("SELECT 1 FROM group_members WHERE group_id=? AND role='trainer' AND status='active'", (gid,)).fetchone():
        db.execute("DELETE FROM groups WHERE id=?", (gid,))  # ohne Trainer wird die Gruppe aufgelöst
    return Response(status_code=204)


@router.get("/api/groups/{gid}/overview")
def group_overview(gid: int, days: int = 90, discipline_id: int | None = None, db=Depends(get_db), user=Depends(current_user)):
    """Für Trainer: Übersicht aller aktiven Mitglieder. Mitglieder sehen nur die Rangliste ohne Details."""
    m = _membership(db, gid, user["id"])
    if not m or m["status"] != "active":
        raise HTTPException(403, "Kein Mitglied dieser Gruppe")
    since = (_date.today() - timedelta(days=max(1, min(days, 3650)))).isoformat()
    out = []
    for mem in _rows(db, "SELECT u.id, COALESCE(u.name, u.username) AS name, m.role FROM group_members m JOIN users u "
                         "ON u.id=m.user_id WHERE m.group_id=? AND m.status='active'", gid):
        trs = [t for t in _totals(mem["id"], db) if t["date"] >= since and (not discipline_id or t.get("discipline_id") == discipline_id)]
        shots = sum(t["shots"] for t in trs)
        best = max((t["total"] for t in trs), default=None)
        out.append({**mem, "trainings": len(trs), "shots": shots, "avg": round(sum(t["total"] for t in trs) / shots, 2) if shots else None,
                    "best_total": best, "last": max((t["date"] for t in trs), default=None)})
    out.sort(key=lambda x: -(x["avg"] or 0))
    return {"members": out, "is_trainer": m["role"] == "trainer", "since": since}


@router.get("/api/groups/{gid}/members/{uid}/trainings")
def member_trainings(gid: int, uid: int, db=Depends(get_db), user=Depends(current_user)):
    _require_trainer(db, gid, user["id"])
    mm = _membership(db, gid, uid)
    if not mm or mm["status"] != "active":
        raise HTTPException(404, "Mitglied nicht gefunden")
    from .main import _public
    return [_public(t) for t in _totals(uid, db)[::-1][:100]]


# ================================================================== Kalender & iCal
class EventIn(BaseModel):
    date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    time: str | None = Field(None, pattern=r"^\d{2}:\d{2}$")
    title: str = Field(min_length=1, max_length=150)
    kind: str = Field("training", pattern="^(training|club|competition|other)$")
    range_id: int | None = None
    notes: str | None = Field(None, max_length=2000)


@router.get("/api/events")
def list_events(past: bool = False, db=Depends(get_db), user=Depends(current_user)):
    today = _date.today().isoformat()
    q = "SELECT e.*, r.name AS range_name FROM events e LEFT JOIN ranges r ON r.id=e.range_id WHERE e.user_id=? AND e.date" + \
        ("<? ORDER BY e.date DESC LIMIT 50" if past else ">=? ORDER BY e.date, e.time")
    return _rows(db, q, user["id"], today)


@router.post("/api/events", status_code=201)
def create_event(body: EventIn, db=Depends(get_db), user=Depends(current_user)):
    d = body.model_dump()
    eid = db.execute(f"INSERT INTO events(user_id, {', '.join(d)}) VALUES(?{', ?' * len(d)})", (user["id"], *d.values())).lastrowid
    return {"id": eid}


@router.patch("/api/events/{eid}")
def patch_event(eid: int, body: EventIn, db=Depends(get_db), user=Depends(current_user)):
    if not _one(db, "SELECT 1 FROM events WHERE id=? AND user_id=?", eid, user["id"]):
        raise HTTPException(404, "Termin nicht gefunden")
    for k, v in body.model_dump().items():
        db.execute(f"UPDATE events SET {k}=? WHERE id=?", (v, eid))
    return {"id": eid}


@router.delete("/api/events/{eid}", status_code=204)
def delete_event(eid: int, db=Depends(get_db), user=Depends(current_user)):
    db.execute("DELETE FROM events WHERE id=? AND user_id=?", (eid, user["id"]))
    return Response(status_code=204)


@router.post("/api/calendar/token")
def new_cal_token(db=Depends(get_db), user=Depends(current_user)):
    tok = secrets.token_urlsafe(24)
    db.execute("UPDATE users SET cal_token=? WHERE id=?", (tok, user["id"]))
    return {"url": f"{settings.BASE_URL}/api/calendar/{tok}.ics"}


def _ics_escape(s: str) -> str:
    return (s or "").replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\n", "\\n")


@router.get("/api/calendar/{token}.ics", include_in_schema=False)
def ical(token: str, db=Depends(get_db)):
    u = _one(db, "SELECT id FROM users WHERE cal_token=? AND active=1", token) if len(token) > 20 else None
    if not u:
        raise HTTPException(404, "Unbekannter Kalender")
    host = urlparse(settings.BASE_URL).hostname or "visiox"
    lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Behle-Tech//VisioX//DE", "CALSCALE:GREGORIAN", "X-WR-CALNAME:VisioX"]
    now = datetime.utcnow().strftime("%Y%m%dT%H%M%SZ")
    for e in _rows(db, "SELECT e.*, r.name AS range_name, r.address FROM events e LEFT JOIN ranges r ON r.id=e.range_id "
                       "WHERE e.user_id=? AND e.date>=?", u["id"], (_date.today() - timedelta(days=90)).isoformat()):
        d = e["date"].replace("-", "")
        lines += ["BEGIN:VEVENT", f"UID:visiox-{e['id']}@{host}", f"DTSTAMP:{now}"]
        if e["time"]:
            start = f"{d}T{e['time'].replace(':', '')}00"
            end_dt = datetime.strptime(start, "%Y%m%dT%H%M%S") + timedelta(hours=2)
            lines += [f"DTSTART;TZID=Europe/Berlin:{start}", f"DTEND;TZID=Europe/Berlin:{end_dt.strftime('%Y%m%dT%H%M%S')}"]
        else:
            nxt = (_date.fromisoformat(e["date"]) + timedelta(days=1)).strftime("%Y%m%d")
            lines += [f"DTSTART;VALUE=DATE:{d}", f"DTEND;VALUE=DATE:{nxt}"]
        lines.append(f"SUMMARY:{_ics_escape(e['title'])}")
        loc = ", ".join(x for x in (e.get("range_name"), e.get("address")) if x)
        if loc:
            lines.append(f"LOCATION:{_ics_escape(loc)}")
        if e["notes"]:
            lines.append(f"DESCRIPTION:{_ics_escape(e['notes'])}")
        lines.append("END:VEVENT")
    lines.append("END:VCALENDAR")
    return Response("\r\n".join(lines) + "\r\n", media_type="text/calendar; charset=utf-8")


# ================================================================== Visierungs-Tagebuch
class SightIn(BaseModel):
    date: str | None = Field(None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    distance: float | None = Field(None, gt=0, le=5000)
    elevation: str | None = Field(None, max_length=50)
    windage: str | None = Field(None, max_length=50)
    optic: str | None = Field(None, max_length=150)
    ammo_id: int | None = None
    note: str | None = Field(None, max_length=1000)


def _own_weapon(db, user, wid):
    if not db.execute("SELECT 1 FROM weapons WHERE id=? AND user_id=?", (wid, user["id"])).fetchone():
        raise HTTPException(404, "Waffe nicht gefunden")


@router.get("/api/weapons/{wid}/sights")
def list_sights(wid: int, db=Depends(get_db), user=Depends(current_user)):
    _own_weapon(db, user, wid)
    return _rows(db, "SELECT s.*, a.name AS ammo_name FROM sight_settings s LEFT JOIN ammo a ON a.id=s.ammo_id "
                     "WHERE s.weapon_id=? ORDER BY s.distance, s.date DESC", wid)


@router.post("/api/weapons/{wid}/sights", status_code=201)
def add_sight(wid: int, body: SightIn, db=Depends(get_db), user=Depends(current_user)):
    _own_weapon(db, user, wid)
    d = body.model_dump()
    d["date"] = d["date"] or _date.today().isoformat()
    db.execute(f"INSERT INTO sight_settings(weapon_id, {', '.join(d)}) VALUES(?{', ?' * len(d)})", (wid, *d.values()))
    return list_sights(wid, db, user)


@router.delete("/api/weapons/{wid}/sights/{sid}", status_code=204)
def delete_sight(wid: int, sid: int, db=Depends(get_db), user=Depends(current_user)):
    _own_weapon(db, user, wid)
    db.execute("DELETE FROM sight_settings WHERE id=? AND weapon_id=?", (sid, wid))
    return Response(status_code=204)


# ================================================================== Wetter (Open-Meteo, ohne API-Key)
WEATHER_ON = os.getenv("WEATHER", "true").lower() not in ("0", "false", "no", "off")


def fetch_weather(lat: float, lon: float, day: str) -> dict | None:
    daily = "temperature_2m_mean,wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant,precipitation_sum"
    old = (_date.today() - _date.fromisoformat(day)).days > 5
    base = "https://archive-api.open-meteo.com/v1/archive" if old else "https://api.open-meteo.com/v1/forecast"
    r = httpx.get(base, params={"latitude": lat, "longitude": lon, "start_date": day, "end_date": day, "daily": daily,
                                "timezone": "Europe/Berlin", "wind_speed_unit": "kmh"}, timeout=15)
    r.raise_for_status()
    d = r.json().get("daily") or {}
    def g(k):
        v = d.get(k) or [None]
        return v[0]
    return {"temp": g("temperature_2m_mean"), "wind": g("wind_speed_10m_max"), "gusts": g("wind_gusts_10m_max"),
            "wind_dir": g("wind_direction_10m_dominant"), "rain": g("precipitation_sum"), "source": "Open-Meteo"}


def _weather_job(tid: int):
    con = connect()
    try:
        t = _one(con, "SELECT t.id, t.date, t.outdoor, t.wind, t.temp, r.lat, r.lon FROM trainings t LEFT JOIN ranges r "
                      "ON r.id=t.range_id WHERE t.id=?", tid)
        if not t or not t["outdoor"] or t["lat"] is None or t["date"] > _date.today().isoformat():
            return
        w = fetch_weather(t["lat"], t["lon"], t["date"])
        if w:
            con.execute("UPDATE trainings SET weather=?, wind=COALESCE(wind, ?), temp=COALESCE(temp, ?) WHERE id=?",
                        (json.dumps(w), w["wind"], w["temp"], tid))
    except Exception:
        pass  # Wetter ist optional – kein Fehler für den Nutzer
    finally:
        con.close()


def schedule_weather(tid: int):
    if WEATHER_ON:
        threading.Thread(target=_weather_job, args=(tid,), daemon=True).start()


@router.get("/api/geocode")
def geocode(q: str, user=Depends(current_user)):
    if not WEATHER_ON:
        raise HTTPException(400, "Wetterfunktion ist deaktiviert (WEATHER=false)")
    try:
        r = httpx.get("https://geocoding-api.open-meteo.com/v1/search",
                      params={"name": q[:100], "count": 5, "language": "de", "format": "json"}, timeout=10)
        r.raise_for_status()
    except Exception as e:
        raise HTTPException(502, f"Ortssuche fehlgeschlagen: {e}")
    return [{"name": x.get("name"), "admin": x.get("admin1"), "country": x.get("country"), "lat": x["latitude"],
             "lon": x["longitude"]} for x in r.json().get("results") or []]


class CoordIn(BaseModel):
    lat: float | None = Field(None, ge=-90, le=90)
    lon: float | None = Field(None, ge=-180, le=180)


@router.put("/api/ranges/{rid}/coords")
def set_coords(rid: int, body: CoordIn, db=Depends(get_db), user=Depends(current_user)):
    if not _one(db, "SELECT 1 FROM ranges WHERE id=? AND user_id=?", rid, user["id"]):
        raise HTTPException(404, "Schießstand nicht gefunden")
    db.execute("UPDATE ranges SET lat=?, lon=? WHERE id=?", (body.lat, body.lon, rid))
    return {"ok": True}


@router.get("/api/weather-stats")
def weather_stats(db=Depends(get_db), user=Depends(current_user)):
    trs = [t for t in _totals(user["id"], db) if t["shots"] and (t.get("wind") is not None or t.get("temp") is not None)]
    def bucket(items, key, edges, labels):
        out = []
        for (lo, hi), lab in zip(edges, labels):
            sel = [t for t in items if t.get(key) is not None and lo <= t[key] < hi]
            shots = sum(t["shots"] for t in sel)
            out.append({"label": lab, "trainings": len(sel), "avg": round(sum(t["total"] for t in sel) / shots, 2) if shots else None})
        return out
    return {"count": len(trs),
            "wind": bucket(trs, "wind", [(0, 10), (10, 20), (20, 35), (35, 999)], ["< 10 km/h", "10–20 km/h", "20–35 km/h", "> 35 km/h"]),
            "temp": bucket(trs, "temp", [(-99, 5), (5, 15), (15, 25), (25, 99)], ["< 5 °C", "5–15 °C", "15–25 °C", "> 25 °C"])}


# ================================================================== Lernende Trefferkennung
def learn_calib(db, user, tr: dict, s: dict, new: dict):
    """Speichert, wie stark der Nutzer die automatische Kalibrierung korrigiert hat."""
    try:
        auto = json.loads(s.get("auto_calib") or "null")
        if not auto or not new:
            return
        ratio = new["ppmm"] / auto["ppmm"]
        dx = (new["cx"] - auto["cx"]) / auto["ppmm"]
        dy = (new["cy"] - auto["cy"]) / auto["ppmm"]
        if abs(ratio - 1) < 0.002 and abs(dx) < 0.05 and abs(dy) < 0.05:
            return
        if not (0.8 < ratio < 1.25 and abs(dx) < 20 and abs(dy) < 20):
            return  # grobe Fehlerkennung, nicht als Muster lernen
        db.execute("INSERT INTO calib_learn(user_id, target_type, ratio, dx, dy) VALUES(?,?,?,?,?)",
                   (user["id"], tr["target_type"], ratio, dx, dy))
        db.execute("DELETE FROM calib_learn WHERE user_id=? AND target_type=? AND id NOT IN (SELECT id FROM calib_learn "
                   "WHERE user_id=? AND target_type=? ORDER BY id DESC LIMIT 20)",
                   (user["id"], tr["target_type"], user["id"], tr["target_type"]))
    except (KeyError, TypeError, ZeroDivisionError, ValueError):
        pass


def apply_learned_calib(db, tr: dict, res: dict):
    rows = _rows(db, "SELECT ratio, dx, dy FROM calib_learn WHERE user_id=? AND target_type=? ORDER BY id DESC LIMIT 20",
                 tr["user_id"], tr["target_type"])
    if len(rows) < 3 or not res.get("calib") or res.get("info", {}).get("fallback"):
        return
    ratio = max(0.9, min(1.1, statistics.median(r["ratio"] for r in rows)))
    dx = max(-3, min(3, statistics.median(r["dx"] for r in rows)))
    dy = max(-3, min(3, statistics.median(r["dy"] for r in rows)))
    c = res["calib"]
    p0, cx0, cy0 = c["ppmm"], c["cx"], c["cy"]
    p1, cx1, cy1 = p0 * ratio, cx0 + dx * p0, cy0 + dy * p0
    res["hits"] = [(((x * p0 + cx0) - cx1) / p1, ((y * p0 + cy0) - cy1) / p1) for x, y in res["hits"]]
    res["calib"] = {**c, "ppmm": p1, "cx": cx1, "cy": cy1}
    res.setdefault("info", {})["learned"] = {"samples": len(rows), "ratio": round(ratio, 4), "dx": round(dx, 2), "dy": round(dy, 2)}


@router.get("/api/detection/learning")
def learning_info(db=Depends(get_db), user=Depends(current_user)):
    return _rows(db, "SELECT target_type, COUNT(*) AS samples, AVG(ratio) AS ratio, AVG(dx) AS dx, AVG(dy) AS dy FROM calib_learn "
                     "WHERE user_id=? GROUP BY target_type", user["id"])


@router.delete("/api/detection/learning", status_code=204)
def reset_learning(db=Depends(get_db), user=Depends(current_user)):
    db.execute("DELETE FROM calib_learn WHERE user_id=?", (user["id"],))
    return Response(status_code=204)


# ================================================================== Erinnerungen per E-Mail
NOTIFY_DEFAULT = {"enabled": False, "cleaning": True, "ammo": True, "need": True, "events": True}


def user_notify(u: dict) -> dict:
    try:
        return NOTIFY_DEFAULT | json.loads(u.get("notify") or "{}")
    except ValueError:
        return dict(NOTIFY_DEFAULT)


class NotifyIn(BaseModel):
    enabled: bool = False
    cleaning: bool = True
    ammo: bool = True
    need: bool = True
    events: bool = True
    lang: str | None = Field(None, pattern="^(auto|de|en)$")


@router.get("/api/account/preferences")
def get_prefs(db=Depends(get_db), user=Depends(current_user)):
    return {"notify": user_notify(user), "lang": user.get("lang") or "auto", "has_email": bool(user.get("email")),
            "mail": mail_configured(db), "cal_url": f"{settings.BASE_URL}/api/calendar/{user['cal_token']}.ics" if user.get("cal_token") else None,
            "weather": WEATHER_ON, "passkeys_available": passkeys_available()}


@router.put("/api/account/preferences")
def put_prefs(body: NotifyIn, db=Depends(get_db), user=Depends(current_user)):
    d = body.model_dump()
    lang = d.pop("lang")
    db.execute("UPDATE users SET notify=? WHERE id=?", (json.dumps(d), user["id"]))
    if lang:
        db.execute("UPDATE users SET lang=? WHERE id=?", (lang, user["id"]))
    return {"ok": True}


def collect_reminders(db, u: dict) -> list[tuple[str, str]]:
    """Liefert (Schlüssel, Text) für alle aktuell fälligen Hinweise eines Benutzers."""
    from .inventory import care_status
    from .extras import dashboard_extras
    n = user_notify(u)
    items = []
    if n["cleaning"]:
        for w in _rows(db, "SELECT * FROM weapons WHERE user_id=? AND active=1", u["id"]):
            cs = care_status(db, w)
            if cs["clean_state"] == "due":
                items.append((f"clean:{w['id']}:{cs['last_cleaning'] or '-'}",
                              f"Reinigung fällig: {w['name']} ({cs['since_cleaning']} Schuss seit der letzten Reinigung)"))
    if n["ammo"]:
        for a in _rows(db, "SELECT * FROM ammo WHERE user_id=? AND min_stock IS NOT NULL AND stock<=min_stock", u["id"]):
            items.append((f"ammo:{a['id']}", f"Munition unter Mindestbestand: {a['name']} – noch {a['stock']} Schuss"))
    if n["need"]:
        need = dashboard_extras(db, u)["need"]["all"]
        if need["state"] != "ok" and need["days"] > 0:
            items.append((f"need:{_date.today():%Y-%m}",
                          f"Bedürfnis-Status: {need['days']}/18 Termine, {need['months_covered']}/12 Monate in den letzten 12 Monaten"))
    if n["events"]:
        soon = (_date.today() + timedelta(days=3)).isoformat()
        for e in _rows(db, "SELECT * FROM events WHERE user_id=? AND date>=? AND date<=?", u["id"], _date.today().isoformat(), soon):
            items.append((f"event:{e['id']}:{e['date']}",
                          f"Termin am {_date.fromisoformat(e['date']):%d.%m.%Y}{' um ' + e['time'] if e['time'] else ''}: {e['title']}"))
    return items


def send_reminders(db, u: dict, force: bool = False) -> int:
    items = collect_reminders(db, u)
    keys = {k for k, _ in items}
    # erledigte Hinweise vergessen, damit sie bei erneutem Eintreten wieder gemeldet werden
    for (k,) in db.execute("SELECT key FROM notif_sent WHERE user_id=?", (u["id"],)).fetchall():
        if k not in keys:
            db.execute("DELETE FROM notif_sent WHERE user_id=? AND key=?", (u["id"], k))
    new = items if force else [(k, t) for k, t in items
                               if not db.execute("SELECT 1 FROM notif_sent WHERE user_id=? AND key=?", (u["id"], k)).fetchone()]
    if not new or not u.get("email"):
        return 0
    text = "Hallo " + (u.get("name") or u.get("username") or "") + ",\n\nVisioX hat folgende Hinweise für dich:\n\n" + \
           "\n".join("• " + t for _, t in new) + f"\n\n{settings.BASE_URL}\n\nMade by Behle-Tech"
    html = html_mail("Deine VisioX-Hinweise", "<ul>" + "".join(f"<li>{t}</li>" for _, t in new) + "</ul>"
                     f'<p><a href="{settings.BASE_URL}">VisioX öffnen</a></p>'
                     '<p style="color:#667085;font-size:12px">Erinnerungen kannst du unter Konto → Erinnerungen abschalten.</p>')
    send_mail(mail_config(db), u["email"], "VisioX – Erinnerungen", text, html)
    for k, _ in new:
        db.execute("INSERT OR REPLACE INTO notif_sent(user_id, key) VALUES(?,?)", (u["id"], k))
    return len(new)


@router.post("/api/account/reminders/test")
def test_reminders(db=Depends(get_db), user=Depends(current_user)):
    if not user.get("email"):
        raise HTTPException(400, "Im Profil ist keine E-Mail-Adresse hinterlegt")
    if not mail_configured(db):
        raise HTTPException(400, "Der E-Mail-Versand ist noch nicht eingerichtet (Admin)")
    items = collect_reminders(db, user)
    if not items:
        return {"sent": 0, "message": "Aktuell gibt es keine fälligen Hinweise."}
    try:
        n = send_reminders(db, user, force=True)
    except Exception as e:
        raise HTTPException(400, f"Versand fehlgeschlagen: {e}")
    return {"sent": n, "message": f"{n} Hinweis(e) per E-Mail gesendet."}


def daily_jobs():
    """Einmal täglich (ab 8 Uhr): Erinnerungen versenden, Audit-Log aufräumen."""
    con = connect()
    try:
        today = _date.today().isoformat()
        if time.localtime().tm_hour < 8 or get_setting(con, "daily_jobs_last", "") == today:
            return
        set_setting(con, "daily_jobs_last", today)
        con.execute("DELETE FROM audit_log WHERE ts < ?", ((datetime.utcnow() - timedelta(days=365)).strftime("%Y-%m-%d"),))
        if not mail_configured(con):
            return
        for u in _rows(con, "SELECT * FROM users WHERE active=1 AND email IS NOT NULL"):
            if user_notify(u)["enabled"]:
                try:
                    send_reminders(con, u)
                except Exception:
                    pass
    finally:
        con.close()


# ================================================================== Audit-Log
AUDIT_RULES = [
    ("POST", r"^/api/auth/login$", "Anmeldung"), ("POST", r"^/api/auth/mfa$", "Anmeldung (MFA)"),
    ("POST", r"^/api/auth/passkey$", "Anmeldung (Passkey)"), ("POST", r"^/api/auth/setup$", "Ersteinrichtung"),
    ("POST", r"^/api/auth/register$", "Registrierung"), ("POST", r"^/api/auth/reset$", "Passwort per Link zurückgesetzt"),
    ("POST", r"^/api/admin/users$", "Benutzer angelegt"), ("PATCH", r"^/api/admin/users/\d+$", "Benutzer geändert"),
    ("DELETE", r"^/api/admin/users/\d+$", "Benutzer gelöscht"), ("POST", r"^/api/admin/users/\d+/reset-mfa$", "MFA zurückgesetzt"),
    ("POST", r"^/api/admin/users/\d+/unlock$", "Sperre aufgehoben"), ("POST", r"^/api/admin/users/\d+/send-reset$", "Reset-Mail gesendet"),
    ("PUT", r"^/api/admin/mail$", "E-Mail-Einstellungen geändert"), ("PUT", r"^/api/admin/legal$", "Rechtliches geändert"),
    ("GET", r"^/api/admin/backup$", "Backup heruntergeladen"), ("POST", r"^/api/admin/restore$", "Backup wiederhergestellt"),
    ("PUT", r"^/api/admin/backup-schedule$", "Backup-Zeitplan geändert"), ("POST", r"^/api/admin/backups/run$", "Backup erstellt"),
    ("GET", r"^/api/admin/backups/", "Backup heruntergeladen"), ("DELETE", r"^/api/admin/backups/", "Backup gelöscht"),
    ("POST", r"^/api/account/password$", "Passwort geändert"), ("POST", r"^/api/account/mfa/enable$", "MFA aktiviert"),
    ("POST", r"^/api/account/mfa/disable$", "MFA deaktiviert"), ("POST", r"^/api/tokens$", "API-Token erstellt"),
    ("DELETE", r"^/api/tokens/\d+$", "API-Token widerrufen"), ("POST", r"^/api/account/passkeys$", "Passkey hinzugefügt"),
    ("DELETE", r"^/api/account/passkeys/\d+$", "Passkey entfernt"), ("GET", r"^/api/account/export$", "Datenexport"),
    ("POST", r"^/api/account/delete$", "Konto selbst gelöscht"), ("POST", r"^/api/legal/accept$", "AGB akzeptiert"),
]


async def audit_mw(request: Request, call_next):
    method, path = request.method, request.url.path
    rule = next((a for m, p, a in AUDIT_RULES if m == method and re.match(p, path)), None)
    uid_before = request.scope.get("session", {}).get("uid") if "session" in request.scope else None
    response = await call_next(request)
    if rule and not (method == "GET" and response.status_code >= 400):
        try:
            uid = request.scope.get("session", {}).get("uid") or uid_before
            con = connect()
            try:
                name = None
                if uid:
                    r = con.execute("SELECT COALESCE(username, email, name) FROM users WHERE id=?", (uid,)).fetchone()
                    name = r[0] if r else None
                status = response.status_code
                action = rule + (" fehlgeschlagen" if status >= 400 else "")
                con.execute("INSERT INTO audit_log(actor_id, actor, action, target, status, ip) VALUES(?,?,?,?,?,?)",
                            (uid, name, action, path, status, request.client.host if request.client else None))
            finally:
                con.close()
        except Exception:
            pass
    return response


@router.get("/api/admin/audit")
def audit_list(q: str | None = None, limit: int = 300, db=Depends(get_db), admin=Depends(admin_user)):
    sql, p = "SELECT * FROM audit_log", []
    if q:
        sql += " WHERE action LIKE ? OR actor LIKE ? OR target LIKE ? OR ip LIKE ?"
        p = [f"%{q}%"] * 4
    return _rows(db, sql + " ORDER BY id DESC LIMIT ?", *p, max(1, min(limit, 2000)))


# ================================================================== Datenexport & Kontolöschung
USER_TABLES = {
    "trainings": "SELECT * FROM trainings WHERE user_id=?",
    "series": "SELECT s.* FROM series s JOIN trainings t ON t.id=s.training_id WHERE t.user_id=?",
    "hits": "SELECT h.* FROM hits h JOIN series s ON s.id=h.series_id JOIN trainings t ON t.id=s.training_id WHERE t.user_id=?",
    "weapons": "SELECT * FROM weapons WHERE user_id=?",
    "weapon_care": "SELECT c.* FROM weapon_care c JOIN weapons w ON w.id=c.weapon_id WHERE w.user_id=?",
    "sight_settings": "SELECT s.* FROM sight_settings s JOIN weapons w ON w.id=s.weapon_id WHERE w.user_id=?",
    "weapon_docs": "SELECT d.* FROM weapon_docs d JOIN weapons w ON w.id=d.weapon_id WHERE w.user_id=?",
    "ammo": "SELECT * FROM ammo WHERE user_id=?",
    "ammo_moves": "SELECT m.* FROM ammo_moves m JOIN ammo a ON a.id=m.ammo_id WHERE a.user_id=?",
    "ranges": "SELECT * FROM ranges WHERE user_id=?",
    "disciplines": "SELECT * FROM disciplines WHERE user_id=?",
    "goals": "SELECT * FROM goals WHERE user_id=?",
    "events": "SELECT * FROM events WHERE user_id=?",
    "groups": "SELECT g.name, m.role, m.status FROM group_members m JOIN groups g ON g.id=m.group_id WHERE m.user_id=?",
    "api_tokens": "SELECT id, name, created_at, last_used, expires_at FROM api_tokens WHERE user_id=?",
    "passkeys": "SELECT id, name, created_at, last_used FROM passkeys WHERE user_id=?",
}


@router.get("/api/account/export")
def export_account(db=Depends(get_db), user=Depends(current_user)):
    """Alle eigenen Daten als ZIP (Art. 20 DSGVO): JSON, Schießbuch-CSV, Scheibenbilder und entschlüsselte Dokumente."""
    from .extras import VAULT_DIR, _fernet
    from . import logbook
    profile = {k: user.get(k) for k in ("id", "username", "name", "email", "is_admin", "created_at", "last_login",
                                         "terms_version", "terms_accepted_at", "lang", "notify", "settings")}
    data = {"exported_at": datetime.now().isoformat(timespec="seconds"), "app": "VisioX", "profile": profile}
    for k, sql in USER_TABLES.items():
        rows = _rows(db, sql, user["id"])
        for r in rows:
            for kk, v in list(r.items()):
                if isinstance(v, bytes):
                    r[kk] = base64.b64encode(v).decode()
        data[k] = rows
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("visiox-daten.json", json.dumps(data, ensure_ascii=False, indent=1, default=str))
        z.writestr("schiessbuch.csv", logbook.to_csv(logbook.rows([t for t in _totals(user["id"], db)])))
        for s in data["series"]:
            for kind in ("orig", "rect"):
                f = IMG_DIR / f"{s['id']}_{kind}.jpg"
                if f.exists():
                    z.write(f, f"bilder/{s['id']}_{kind}.jpg", compress_type=zipfile.ZIP_STORED)
        fern = None
        for d in data["weapon_docs"]:
            try:
                fern = fern or _fernet()
                raw = fern.decrypt((VAULT_DIR / f"{d['id']}.bin").read_bytes())
                z.writestr(f"dokumente/{d['id']}_{re.sub(r'[^A-Za-z0-9._-]', '_', d['name'])}", raw)
            except Exception:
                pass
        z.writestr("LIESMICH.txt", "Export aller deiner VisioX-Daten.\nvisiox-daten.json enthält alle Einträge, "
                                   "schiessbuch.csv das Schießbuch, bilder/ die Scheibenfotos, dokumente/ die Waffen-Dokumente.\n")
    name = f"visiox-export-{_date.today()}.zip"
    return Response(buf.getvalue(), media_type="application/zip",
                    headers={"Content-Disposition": f'attachment; filename="{name}"', "Cache-Control": "no-store"})


class DeleteIn(BaseModel):
    password: str | None = Field(None, max_length=200)
    confirm: str = Field(max_length=200)


@router.post("/api/account/delete")
def delete_account(body: DeleteIn, request: Request, db=Depends(get_db), user=Depends(current_user)):
    if settings.AUTH_MODE == "none":
        raise HTTPException(400, "Im Modus ohne Anmeldung nicht möglich")
    expected = user.get("username") or user.get("email") or ""
    if body.confirm.strip().lower() != expected.lower():
        raise HTTPException(400, f"Bitte zur Bestätigung „{expected}“ eingeben")
    if user.get("password_hash") and not verify_password(body.password or "", user["password_hash"]):
        raise HTTPException(400, "Passwort falsch")
    if user["is_admin"] and db.execute("SELECT COUNT(*) FROM users WHERE is_admin=1 AND active=1 AND id<>?",
                                       (user["id"],)).fetchone()[0] == 0:
        raise HTTPException(400, "Du bist der einzige Administrator. Bitte zuerst einen weiteren Admin ernennen.")
    from .extras import delete_user_files
    for (sid,) in db.execute("SELECT s.id FROM series s JOIN trainings t ON t.id=s.training_id WHERE t.user_id=?", (user["id"],)).fetchall():
        for kind in ("orig", "rect"):
            (IMG_DIR / f"{sid}_{kind}.jpg").unlink(missing_ok=True)
    delete_user_files(db, user["id"])
    db.execute("DELETE FROM users WHERE id=?", (user["id"],))
    request.session.clear()
    return {"ok": True}


# ================================================================== Passkeys (WebAuthn)
def passkeys_available() -> bool:
    if settings.AUTH_MODE != "app":
        return False
    try:
        import webauthn  # noqa: F401
        return True
    except Exception:
        return False


def _rp():
    u = urlparse(settings.BASE_URL)
    return u.hostname or "localhost", f"{u.scheme}://{u.netloc}"


def _b64u(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()


def _unb64u(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def _need_webauthn():
    if not passkeys_available():
        raise HTTPException(400, "Passkeys sind auf diesem Server nicht verfügbar")
    import webauthn
    return webauthn


@router.get("/api/account/passkeys")
def list_passkeys(db=Depends(get_db), user=Depends(current_user)):
    return _rows(db, "SELECT id, name, created_at, last_used FROM passkeys WHERE user_id=? ORDER BY id", user["id"])


@router.post("/api/account/passkeys/options")
def passkey_reg_options(request: Request, db=Depends(get_db), user=Depends(current_user)):
    wa = _need_webauthn()
    from webauthn.helpers.structs import (AuthenticatorSelectionCriteria, PublicKeyCredentialDescriptor,
                                          ResidentKeyRequirement, UserVerificationRequirement)
    rp_id, _ = _rp()
    opts = wa.generate_registration_options(
        rp_id=rp_id, rp_name="VisioX", user_id=str(user["id"]).encode(), user_name=user.get("username") or user.get("email") or str(user["id"]),
        user_display_name=user.get("name") or user.get("username") or "VisioX",
        exclude_credentials=[PublicKeyCredentialDescriptor(id=_unb64u(r["cred_id"]))
                             for r in _rows(db, "SELECT cred_id FROM passkeys WHERE user_id=?", user["id"])],
        authenticator_selection=AuthenticatorSelectionCriteria(resident_key=ResidentKeyRequirement.REQUIRED,
                                                               user_verification=UserVerificationRequirement.PREFERRED))
    request.session["pk_reg"] = {"challenge": _b64u(opts.challenge), "exp": time.time() + 300}
    return json.loads(wa.options_to_json(opts))


class PasskeyIn(BaseModel):
    credential: dict
    name: str | None = Field(None, max_length=100)


@router.post("/api/account/passkeys", status_code=201)
def passkey_register(body: PasskeyIn, request: Request, db=Depends(get_db), user=Depends(current_user)):
    wa = _need_webauthn()
    st = request.session.pop("pk_reg", None)
    if not st or st["exp"] < time.time():
        raise HTTPException(400, "Registrierung abgelaufen – bitte erneut versuchen")
    rp_id, origin = _rp()
    try:
        v = wa.verify_registration_response(credential=body.credential, expected_challenge=_unb64u(st["challenge"]),
                                            expected_rp_id=rp_id, expected_origin=origin)
    except Exception as e:
        raise HTTPException(400, f"Passkey konnte nicht geprüft werden: {e}")
    db.execute("INSERT INTO passkeys(user_id, cred_id, public_key, sign_count, name) VALUES(?,?,?,?,?)",
               (user["id"], _b64u(v.credential_id), v.credential_public_key, v.sign_count, body.name or "Passkey"))
    return {"ok": True}


@router.delete("/api/account/passkeys/{pid}", status_code=204)
def passkey_delete(pid: int, db=Depends(get_db), user=Depends(current_user)):
    db.execute("DELETE FROM passkeys WHERE id=? AND user_id=?", (pid, user["id"]))
    return Response(status_code=204)


@router.post("/api/auth/passkey/options")
def passkey_login_options(request: Request):
    wa = _need_webauthn()
    from webauthn.helpers.structs import UserVerificationRequirement
    rp_id, _ = _rp()
    opts = wa.generate_authentication_options(rp_id=rp_id, user_verification=UserVerificationRequirement.PREFERRED)
    request.session["pk_auth"] = {"challenge": _b64u(opts.challenge), "exp": time.time() + 300}
    return json.loads(wa.options_to_json(opts))


class PasskeyLoginIn(BaseModel):
    credential: dict


@router.post("/api/auth/passkey")
def passkey_login(body: PasskeyLoginIn, request: Request, db=Depends(get_db)):
    wa = _need_webauthn()
    ip = "pk-ip:" + (request.client.host if request.client else "?")
    if throttle.blocked(ip, 20):
        raise HTTPException(429, "Zu viele Fehlversuche – bitte später erneut versuchen")
    st = request.session.pop("pk_auth", None)
    if not st or st["exp"] < time.time():
        raise HTTPException(400, "Anmeldung abgelaufen – bitte erneut versuchen")
    pk = _one(db, "SELECT * FROM passkeys WHERE cred_id=?", str(body.credential.get("id", ""))[:500])
    if not pk:
        throttle.fail(ip)
        raise HTTPException(401, "Unbekannter Passkey")
    rp_id, origin = _rp()
    try:
        v = wa.verify_authentication_response(credential=body.credential, expected_challenge=_unb64u(st["challenge"]),
                                              expected_rp_id=rp_id, expected_origin=origin,
                                              credential_public_key=pk["public_key"], credential_current_sign_count=pk["sign_count"])
    except Exception:
        throttle.fail(ip)
        raise HTTPException(401, "Passkey-Prüfung fehlgeschlagen")
    user = _one(db, "SELECT * FROM users WHERE id=?", pk["user_id"])
    if not user or not user["active"]:
        raise HTTPException(401, "Benutzer ist deaktiviert")
    db.execute("UPDATE passkeys SET sign_count=?, last_used=CURRENT_TIMESTAMP WHERE id=?", (v.new_sign_count, pk["id"]))
    throttle.reset(ip)
    start_session(request, db, user)
    return {"mfa_required": False, "user": user_public(user)}


# ================================================================== Verschlüsselte Backups (AES-256-GCM, gestreamt)
MAGIC = b"VXENC1\n"
CHUNK = 1024 * 1024


def _kdf(password: str, salt: bytes) -> bytes:
    return Scrypt(salt=salt, length=32, n=2 ** 15, r=8, p=1).derive(password.encode())


def encrypt_file(src: Path, dst: Path, password: str):
    salt, prefix = os.urandom(16), os.urandom(8)
    aes = AESGCM(_kdf(password, salt))
    with open(src, "rb") as fi, open(dst, "wb") as fo:
        fo.write(MAGIC + salt + prefix)
        i = 0
        chunk = fi.read(CHUNK)
        while True:
            nxt = fi.read(CHUNK)
            last = not nxt
            ct = aes.encrypt(prefix + i.to_bytes(4, "big"), chunk, b"last" if last else b"more")
            fo.write(len(ct).to_bytes(4, "big") + ct)
            if last:
                break
            chunk, i = nxt, i + 1


def decrypt_file(src: Path, dst: Path, password: str):
    with open(src, "rb") as fi, open(dst, "wb") as fo:
        if fi.read(len(MAGIC)) != MAGIC:
            raise ValueError("Keine verschlüsselte VisioX-Sicherung")
        salt, prefix = fi.read(16), fi.read(8)
        aes = AESGCM(_kdf(password, salt))
        i, done = 0, False
        while not done:
            ln = fi.read(4)
            if len(ln) < 4:
                raise ValueError("Datei unvollständig")
            ct = fi.read(int.from_bytes(ln, "big"))
            nonce = prefix + i.to_bytes(4, "big")
            try:
                pt = aes.decrypt(nonce, ct, b"more")
            except Exception:
                try:
                    pt = aes.decrypt(nonce, ct, b"last")
                    done = True
                except Exception:
                    raise ValueError("Falsches Passwort oder beschädigte Datei")
            fo.write(pt)
            i += 1


def is_encrypted(path: Path) -> bool:
    with open(path, "rb") as f:
        return f.read(len(MAGIC)) == MAGIC


# ================================================================== Scheduler-Erweiterung
def scheduler_loop(stop: threading.Event):
    while not stop.wait(600):
        try:
            daily_jobs()
        except Exception:
            pass
