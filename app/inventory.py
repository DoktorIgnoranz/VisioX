"""Waffen (eigene und Leihwaffen) und Munition (inkl. Lagerbestand)."""
import re
from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field
from .auth import current_user
from .db import get_db
from .targets import TARGETS
router = APIRouter()
def norm_cal(c: str | None) -> str:
    """Kaliber vergleichbar machen: '4,5 mm' == '4.5mm', '.22 l.r.' == '.22lr'."""
    c = (c or "").lower().replace(",", ".")
    c = re.sub(r"^(kal(iber)?|cal(iber)?)\.?\s*", "", c)
    return re.sub(r"[\s_]|(?<=[a-z])\.", "", c)
class WeaponIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    manufacturer: str | None = Field(None, max_length=100)
    model: str | None = Field(None, max_length=100)
    category: str = Field("LW", pattern="^(KW|LW)$")
    caliber: str | None = Field(None, max_length=50)
    caliber_mm: float | None = Field(None, gt=0, le=30)
    default_target: str | None = None
    default_distance: float | None = Field(None, gt=0, le=5000)
    serial: str | None = Field(None, max_length=100)
    purchase_date: str | None = Field(None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    optics: str | None = Field(None, max_length=200)
    accessories: str | None = Field(None, max_length=1000)
    initial_shots: int = Field(0, ge=0, le=10_000_000)
    clean_interval: int | None = Field(None, ge=1, le=1_000_000)
    notes: str | None = Field(None, max_length=2000)
    active: bool = True
    loan: bool = False                                    # 5.0: Leihwaffe (z. B. vom Verein)
    lender: str | None = Field(None, max_length=150)      # 5.0: Verleiher
class WeaponPatch(WeaponIn):
    name: str | None = Field(None, min_length=1, max_length=100)
    category: str | None = Field(None, pattern="^(KW|LW)$")
    active: bool | None = None
    initial_shots: int | None = Field(None, ge=0, le=10_000_000)
    loan: bool | None = None
class AmmoIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    manufacturer: str | None = Field(None, max_length=100)
    caliber: str | None = Field(None, max_length=50)
    bullet: str | None = Field(None, max_length=100)
    lot: str | None = Field(None, max_length=100)
    stock: int = Field(0, ge=0, le=10_000_000)
    min_stock: int | None = Field(None, ge=0, le=10_000_000)
    notes: str | None = Field(None, max_length=2000)
    price_per_round: float | None = Field(None, ge=0, le=1000)
    reload: bool = False
    powder: str | None = Field(None, max_length=100)
    charge: str | None = Field(None, max_length=50)
    primer: str | None = Field(None, max_length=100)
    oal: str | None = Field(None, max_length=50)
    case_info: str | None = Field(None, max_length=200)
class AmmoPatch(AmmoIn):
    name: str | None = Field(None, min_length=1, max_length=100)
    stock: int | None = Field(None, ge=0, le=10_000_000)
    reload: bool | None = None
class CareIn(BaseModel):
    date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    kind: str = Field("cleaning", pattern="^(cleaning|maintenance)$")
    note: str | None = Field(None, max_length=1000)
class AdjustIn(BaseModel):
    delta: int = Field(ge=-1_000_000, le=1_000_000)
    reason: str | None = Field(None, max_length=200)
    price: float | None = Field(None, ge=0, le=1_000_000)  # Gesamtpreis des Zugangs, z. B. 45 € für 500 Schuss
def _get_weapon(db, user, wid) -> dict:
    r = db.execute("SELECT * FROM weapons WHERE id=? AND user_id=?", (wid, user["id"])).fetchone()
    if not r:
        raise HTTPException(404, "Waffe nicht gefunden")
    return dict(r)
def _get_ammo(db, user, aid) -> dict:
    r = db.execute("SELECT * FROM ammo WHERE id=? AND user_id=?", (aid, user["id"])).fetchone()
    if not r:
        raise HTTPException(404, "Munition nicht gefunden")
    return dict(r)
def _ammo_out(a: dict) -> dict:
    return {**a, "reload": bool(a.get("reload")), "low": a["min_stock"] is not None and a["stock"] <= a["min_stock"]}
def matching_ammo(db, user, caliber: str | None) -> list[dict]:
    key = norm_cal(caliber)
    if not key:
        return []
    return [_ammo_out(dict(a)) for a in db.execute("SELECT * FROM ammo WHERE user_id=? ORDER BY name", (user["id"],))
            if norm_cal(a["caliber"]) == key]
SHOTS_SQL = ("SELECT COALESCE(SUM(COALESCE(s.manual_shots, (SELECT COUNT(*) FROM hits h WHERE h.series_id=s.id))),0) "
             "FROM series s JOIN trainings t ON t.id=s.training_id WHERE t.weapon_id=?")
def weapon_shots(db, w: dict) -> int:
    """Gesamtschusszähler = Anfangsstand + alle erfassten Schüsse mit dieser Waffe."""
    return int(w.get("initial_shots") or 0) + int(db.execute(SHOTS_SQL, (w["id"],)).fetchone()[0])
def care_status(db, w: dict) -> dict:
    total = weapon_shots(db, w)
    last = db.execute("SELECT * FROM weapon_care WHERE weapon_id=? AND kind='cleaning' ORDER BY date DESC, id DESC LIMIT 1",
                      (w["id"],)).fetchone()
    since = total - (last["shots_total"] if last else int(w.get("initial_shots") or 0))
    since = max(0, since)
    iv = w.get("clean_interval")
    state = "ok"
    if iv and not w.get("loan"):  # Leihwaffen pflegt der Verleiher
        state = "due" if since >= iv else ("soon" if since >= iv * 0.8 else "ok")
    return {"total_shots": total, "since_cleaning": since, "last_cleaning": last["date"] if last else None,
            "clean_interval": iv, "clean_state": state}
def _weapon_out(db, user, w: dict, detail: bool = False) -> dict:
    st = db.execute("SELECT COUNT(*) AS n, MAX(date) AS last FROM trainings WHERE weapon_id=?", (w["id"],)).fetchone()
    ammo = matching_ammo(db, user, w["caliber"])
    out = {**w, "active": bool(w["active"]), "loan": bool(w.get("loan")), "trainings": st["n"], "last_used": st["last"],
           "ammo_stock": sum(a["stock"] for a in ammo), "ammo_low": any(a["low"] for a in ammo),
           "target_name": TARGETS.get(w["default_target"] or "", {}).get("name"), **care_status(db, w)}
    if detail:
        out["matching_ammo"] = ammo
        out["care"] = [dict(r) for r in db.execute("SELECT * FROM weapon_care WHERE weapon_id=? ORDER BY date DESC, id DESC "
                                                   "LIMIT 50", (w["id"],))]
    return out
# ------------------------------------------------------------------ Waffen
@router.get("/api/weapons")
def list_weapons(include_inactive: bool = True, loan: bool | None = None, db=Depends(get_db), user=Depends(current_user)):
    """loan=true nur Leihwaffen, loan=false nur eigene Waffen, ohne Angabe alle."""
    q, p = "SELECT * FROM weapons WHERE user_id=?", [user["id"]]
    if not include_inactive:
        q += " AND active=1"
    if loan is not None:
        q += " AND COALESCE(loan,0)=?"
        p.append(int(loan))
    return [_weapon_out(db, user, dict(w)) for w in db.execute(q + " ORDER BY active DESC, COALESCE(loan,0), name", p)]
@router.post("/api/weapons", status_code=201)
def create_weapon(body: WeaponIn, db=Depends(get_db), user=Depends(current_user)):
    if body.default_target and body.default_target not in TARGETS:
        raise HTTPException(400, "Unbekannte Scheibe")
    d = body.model_dump()
    d["active"] = int(d["active"])
    d["loan"] = int(d["loan"])
    if not d["loan"]:
        d["lender"] = None
    cols = ", ".join(d)
    wid = db.execute(f"INSERT INTO weapons(user_id, {cols}) VALUES(?{', ?' * len(d)})",
                     (user["id"], *d.values())).lastrowid
    return _weapon_out(db, user, _get_weapon(db, user, wid), True)
@router.get("/api/weapons/{wid}")
def get_weapon(wid: int, db=Depends(get_db), user=Depends(current_user)):
    return _weapon_out(db, user, _get_weapon(db, user, wid), True)
@router.patch("/api/weapons/{wid}")
def patch_weapon(wid: int, body: WeaponPatch, db=Depends(get_db), user=Depends(current_user)):
    _get_weapon(db, user, wid)
    data = body.model_dump(exclude_unset=True)
    if data.get("loan") is False:
        data["lender"] = None
    for k, v in data.items():
        if k == "default_target" and v and v not in TARGETS:
            raise HTTPException(400, "Unbekannte Scheibe")
        if k in ("name", "category", "active", "initial_shots", "loan") and v is None:
            continue
        db.execute(f"UPDATE weapons SET {k}=? WHERE id=?", (int(v) if isinstance(v, bool) else v, wid))
    return _weapon_out(db, user, _get_weapon(db, user, wid), True)
@router.delete("/api/weapons/{wid}", status_code=204)
def delete_weapon(wid: int, db=Depends(get_db), user=Depends(current_user)):
    w = _get_weapon(db, user, wid)
    # Ergebnisse bleiben erhalten, der Waffenname wird als Text übernommen
    db.execute("UPDATE trainings SET weapon=COALESCE(weapon, ?), weapon_id=NULL WHERE weapon_id=?", (w["name"], wid))
    from .extras import delete_weapon_docs
    delete_weapon_docs(db, wid)
    db.execute("DELETE FROM weapons WHERE id=?", (wid,))
    return Response(status_code=204)
@router.post("/api/weapons/{wid}/care", status_code=201)
def add_care(wid: int, body: CareIn, db=Depends(get_db), user=Depends(current_user)):
    """Reinigung/Wartung eintragen. Der aktuelle Schusszähler wird gespeichert und setzt „seit Reinigung“ zurück."""
    w = _get_weapon(db, user, wid)
    db.execute("INSERT INTO weapon_care(weapon_id, date, kind, shots_total, note) VALUES(?,?,?,?,?)",
               (wid, body.date, body.kind, weapon_shots(db, w), body.note))
    return _weapon_out(db, user, w, True)
@router.delete("/api/weapons/{wid}/care/{cid}")
def delete_care(wid: int, cid: int, db=Depends(get_db), user=Depends(current_user)):
    w = _get_weapon(db, user, wid)
    db.execute("DELETE FROM weapon_care WHERE id=? AND weapon_id=?", (cid, wid))
    return _weapon_out(db, user, w, True)
# ------------------------------------------------------------------ Munition
@router.get("/api/calibers")
def calibers(db=Depends(get_db), user=Depends(current_user)):
    rows = db.execute("SELECT caliber FROM weapons WHERE user_id=? UNION SELECT caliber FROM ammo WHERE user_id=?",
                      (user["id"], user["id"])).fetchall()
    return sorted({r[0] for r in rows if r[0]})
@router.get("/api/ammo")
def list_ammo(weapon_id: int | None = None, caliber: str | None = None,
              db=Depends(get_db), user=Depends(current_user)):
    if weapon_id:
        return matching_ammo(db, user, _get_weapon(db, user, weapon_id)["caliber"])
    if caliber:
        return matching_ammo(db, user, caliber)
    return [_ammo_out(dict(a)) for a in db.execute("SELECT * FROM ammo WHERE user_id=? ORDER BY caliber, name",
                                                   (user["id"],))]
@router.post("/api/ammo", status_code=201)
def create_ammo(body: AmmoIn, db=Depends(get_db), user=Depends(current_user)):
    d = body.model_dump()
    d["reload"] = int(d["reload"])
    aid = db.execute(f"INSERT INTO ammo(user_id, {', '.join(d)}) VALUES(?{', ?' * len(d)})",
                     (user["id"], *d.values())).lastrowid
    if body.stock:
        db.execute("INSERT INTO ammo_moves(ammo_id, delta, reason) VALUES(?,?,?)", (aid, body.stock, "Anfangsbestand"))
    return get_ammo(aid, db, user)
@router.get("/api/ammo/{aid}")
def get_ammo(aid: int, db=Depends(get_db), user=Depends(current_user)):
    a = _ammo_out(_get_ammo(db, user, aid))
    a["moves"] = [dict(m) for m in db.execute("SELECT * FROM ammo_moves WHERE ammo_id=? ORDER BY id DESC LIMIT 25",
                                               (aid,))]
    key = norm_cal(a["caliber"])
    a["weapons"] = [{"id": w["id"], "name": w["name"], "loan": bool(w["loan"])} for w in
                    db.execute("SELECT id, name, caliber, loan FROM weapons WHERE user_id=?", (user["id"],))
                    if key and norm_cal(w["caliber"]) == key]
    return a
@router.patch("/api/ammo/{aid}")
def patch_ammo(aid: int, body: AmmoPatch, db=Depends(get_db), user=Depends(current_user)):
    old = _get_ammo(db, user, aid)
    data = body.model_dump(exclude_unset=True)
    if data.get("stock") is not None and data["stock"] != old["stock"]:
        db.execute("INSERT INTO ammo_moves(ammo_id, delta, reason) VALUES(?,?,?)",
                   (aid, data["stock"] - old["stock"], "Bestandskorrektur"))
    for k, v in data.items():
        if k in ("name", "stock", "reload") and v is None:
            continue
        db.execute(f"UPDATE ammo SET {k}=? WHERE id=?", (int(v) if isinstance(v, bool) else v, aid))
    return get_ammo(aid, db, user)
@router.post("/api/ammo/{aid}/adjust")
def adjust_ammo(aid: int, body: AdjustIn, db=Depends(get_db), user=Depends(current_user)):
    a = _get_ammo(db, user, aid)
    new = max(0, a["stock"] + body.delta)
    db.execute("UPDATE ammo SET stock=? WHERE id=?", (new, aid))
    cost = body.price if body.price is not None and body.delta > 0 else None
    db.execute("INSERT INTO ammo_moves(ammo_id, delta, reason, cost) VALUES(?,?,?,?)",
               (aid, new - a["stock"], body.reason or ("Zugang" if body.delta > 0 else "Abgang"), cost))
    if cost is not None and body.delta > 0:
        db.execute("UPDATE ammo SET price_per_round=? WHERE id=?", (round(cost / body.delta, 4), aid))
    return get_ammo(aid, db, user)
@router.delete("/api/ammo/{aid}", status_code=204)
def delete_ammo(aid: int, db=Depends(get_db), user=Depends(current_user)):
    _get_ammo(db, user, aid)
    db.execute("UPDATE trainings SET ammo_id=NULL WHERE ammo_id=?", (aid,))
    db.execute("DELETE FROM ammo WHERE id=?", (aid,))
    return Response(status_code=204)
