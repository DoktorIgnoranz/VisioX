"""Scheibendefinitionen (Maße in mm, Durchmesser bis Außenkante Ringlinie) und Wertung.

Eigene Scheiben können einfach ergänzt werden:
  ring1_d  = Durchmesser Ring 1 (Wertungsgrenze)
  step_d   = Durchmesser-Zuwachs pro Ring
  black_d  = Durchmesser schwarzer Spiegel
  caliber  = Standard-Kaliber in mm (kann pro Training überschrieben werden)
  inner_r  = Innenzehner: Lochrand (Mitte - Kaliber/2) <= inner_r
  distance = übliche Distanz in m (Vorschlag beim Anlegen)
"""
import math

TARGETS = {
    "lg10": {"name": "Luftgewehr 10 m", "ring1_d": 45.5, "step_d": 5.0, "black_d": 30.5,
             "caliber": 4.5, "inner_r": -0.25, "numbers": range(1, 9), "distance": 10, "category": "LW"},
    "lp10": {"name": "Luftpistole 10 m", "ring1_d": 155.5, "step_d": 16.0, "black_d": 59.5,
             "caliber": 4.5, "inner_r": 2.5, "numbers": range(1, 10), "distance": 10, "category": "KW"},
    "kk50": {"name": "KK-Gewehr 50 m", "ring1_d": 154.4, "step_d": 16.0, "black_d": 112.4,
             "caliber": 5.6, "inner_r": 2.5, "numbers": range(1, 10), "distance": 50, "category": "LW"},
    "p25":  {"name": "Pistole 25 m Präzision / 50 m", "ring1_d": 500.0, "step_d": 50.0, "black_d": 200.0,
             "caliber": 5.6, "inner_r": 12.5, "numbers": range(1, 10), "distance": 25, "category": "KW"},
}


def target_public(key: str) -> dict:
    t = TARGETS[key]
    return {"key": key, "name": t["name"], "ring1_d": t["ring1_d"], "step_d": t["step_d"],
            "black_d": t["black_d"], "caliber": t["caliber"], "inner_r": t["inner_r"],
            "numbers": list(t["numbers"]), "distance": t["distance"], "category": t["category"]}


def ring_radius(t: dict, n: int) -> float:
    return (t["ring1_d"] - (n - 1) * t["step_d"]) / 2


def score_hit(t: dict, x: float, y: float, caliber: float | None = None) -> dict:
    """Ringwert: zählt, sobald der Lochrand die Ringlinie berührt (Prinzip Messzylinder)."""
    cal = caliber or t["caliber"]
    d = math.hypot(x, y)
    s = t["step_d"] / 2
    v = 1 + (t["ring1_d"] / 2 + cal / 2 - d) / s
    if v < 1:
        return {"ring": 0, "decimal": 0.0, "inner": False, "dist": round(d, 2)}
    ring = min(10, int(math.floor(v + 1e-9)))
    dec = min(10.9, math.floor(v * 10 + 1e-9) / 10)
    inner = (d - cal / 2) <= t["inner_r"]
    return {"ring": ring, "decimal": round(dec, 1), "inner": inner, "dist": round(d, 2)}


def group_stats(hits: list[tuple[float, float]]) -> dict | None:
    if not hits:
        return None
    n = len(hits)
    mx = sum(h[0] for h in hits) / n
    my = sum(h[1] for h in hits) / n
    spread = 0.0
    for i in range(n):
        for j in range(i + 1, n):
            spread = max(spread, math.hypot(hits[i][0] - hits[j][0], hits[i][1] - hits[j][1]))
    mean_r = sum(math.hypot(h[0] - mx, h[1] - my) for h in hits) / n
    return {"mpi_x": round(mx, 2), "mpi_y": round(my, 2), "spread": round(spread, 2), "mean_radius": round(mean_r, 2)}


def moa(mm: float | None, distance_m: float | None) -> float | None:
    """Winkelminuten: 1 MOA entspricht 29,089 mm auf 100 m."""
    if not mm or not distance_m:
        return None
    return round(mm / (distance_m * 0.290888), 2)


EVENT_TYPES = {"training": "Training", "club": "Vereinsabend", "competition": "Wettkampf"}
