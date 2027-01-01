"""Automatische Trefferkennung auf Fotos von Papierscheiben.

Ablauf:
 1. Schwarzen Spiegel finden (größte runde dunkle Fläche) -> Mittelpunkt + Maßstab
 2. Perspektive entzerren (Ellipse -> Kreis)
 3. Treffer suchen:
    a) Farbmodus: farbiger Hintergrund hinter der Scheibe scheint durch die Löcher
       (zuverlässigste Methode, funktioniert im weißen UND schwarzen Bereich)
    b) Abweichung vom Idealbild: Löcher sind dunkel im weißen bzw. hell im schwarzen Bereich
 4. Kleine Strukturen (Ringlinien, Ziffern) werden per Morphologie entfernt,
    zusammenhängende Lochgruppen werden anhand der Fläche auf mehrere Treffer aufgeteilt.

Die Erkennung ist bewusst einfach und ressourcensparend gehalten – das Ergebnis
kann im Editor jederzeit korrigiert werden.
"""
import io
import math

import cv2
import numpy as np
from PIL import Image, ImageOps

MAX_SIDE = 1600


def load_image(data: bytes, max_side: int = 2400) -> np.ndarray:
    im = Image.open(io.BytesIO(data))
    im.draft("RGB", (max_side, max_side))  # JPEG direkt verkleinert dekodieren -> spart viel RAM
    im = ImageOps.exif_transpose(im).convert("RGB")
    im.thumbnail((max_side, max_side))
    return cv2.cvtColor(np.asarray(im), cv2.COLOR_RGB2BGR)


def encode_jpeg(img: np.ndarray, quality: int = 85) -> bytes:
    ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, quality])
    return buf.tobytes()


def _find_black_disc(gray: np.ndarray, sat: np.ndarray):
    h, w = gray.shape
    blur = cv2.GaussianBlur(gray, (5, 5), 0)
    otsu, th = cv2.threshold(blur, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)
    th[sat > 80] = 0  # farbige Flächen (Hintergrund durch Löcher) sind kein Spiegel
    k = max(3, int(min(h, w) * 0.01)) | 1
    th = cv2.morphologyEx(th, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k)))
    # dünne dunkle Strukturen (Ringlinien, Ziffern) entfernen, damit sie nicht mit dem Spiegel verschmelzen
    k2 = max(5, int(min(h, w) * 0.015)) | 1
    th = cv2.morphologyEx(th, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k2, k2)))
    contours, _ = cv2.findContours(th, cv2.RETR_LIST, cv2.CHAIN_APPROX_NONE)
    best, best_score, best_contour = None, 0.0, None
    min_area = h * w * 0.002
    for c in contours:
        x, y, cw, ch = cv2.boundingRect(c)
        if x <= 1 or y <= 1 or x + cw >= w - 1 or y + ch >= h - 1:
            continue  # berührt den Bildrand -> Hintergrund, kein Spiegel
        hull = cv2.convexHull(c)
        area = cv2.contourArea(hull)
        if area < min_area or len(hull) < 5:
            continue
        per = cv2.arcLength(hull, True)
        circ = 4 * math.pi * area / (per * per) if per else 0
        if circ < 0.85:
            continue
        m = np.zeros_like(gray)
        cv2.drawContours(m, [hull], -1, 255, -1)
        # Anteil dunkler Pixel innerhalb der Kontur: Spiegel ~1, Ringlinie/Papierrand deutlich weniger
        fill = cv2.countNonZero(cv2.bitwise_and(th, m)) / max(1, cv2.countNonZero(m))
        if fill < 0.85:
            continue
        score = area * circ * fill
        if score > best_score:
            best, best_score, best_contour = hull, score, c
    if best is None:
        return None
    return _robust_ellipse(best_contour)


def _robust_ellipse(contour):
    """Ellipse iterativ fitten und Ausreißer (Löcher am Spiegelrand) verwerfen."""
    pts = contour.reshape(-1, 2).astype(np.float32)
    ell = cv2.fitEllipse(pts)
    for _ in range(4):
        (cx, cy), (ew, eh), ang = ell
        a = math.radians(ang)
        dx, dy = pts[:, 0] - cx, pts[:, 1] - cy
        u = dx * math.cos(a) + dy * math.sin(a)
        v = -dx * math.sin(a) + dy * math.cos(a)
        r = np.sqrt((u / (ew / 2)) ** 2 + (v / (eh / 2)) ** 2)
        res = np.abs(r - 1)
        tol = max(0.01, float(np.median(res)) * 3)
        keep = pts[res < tol]
        if len(keep) < 20 or len(keep) == len(pts):
            break
        pts = keep
        ell = cv2.fitEllipse(pts)
    return ell


def _rectify(img: np.ndarray, ellipse):
    (cx, cy), (ew, eh), ang = ellipse
    R = max(ew, eh) / 2
    a = math.radians(ang)
    rot = np.array([[math.cos(a), -math.sin(a)], [math.sin(a), math.cos(a)]])
    scale = np.diag([R / (ew / 2), R / (eh / 2)])
    M2 = rot @ scale @ rot.T
    h, w = img.shape[:2]
    corners = np.array([[0, 0], [w, 0], [0, h], [w, h]], dtype=float) - [cx, cy]
    tc = corners @ M2.T
    minx, miny = tc.min(axis=0)
    maxx, maxy = tc.max(axis=0)
    nw, nh = int(maxx - minx), int(maxy - miny)
    f = min(1.0, MAX_SIDE / max(nw, nh))
    M2f = M2 * f
    t = -M2f @ np.array([cx, cy]) - np.array([minx, miny]) * f
    M = np.hstack([M2f, t.reshape(2, 1)])
    out = cv2.warpAffine(img, M, (int(nw * f), int(nh * f)), flags=cv2.INTER_LINEAR,
                         borderMode=cv2.BORDER_CONSTANT, borderValue=(128, 128, 128))
    ncx, ncy = M @ np.array([cx, cy, 1.0])
    return out, float(ncx), float(ncy), float(R * f)


def _split_blob(mask_comp: np.ndarray, n: int):
    ys, xs = np.nonzero(mask_comp)
    pts = np.column_stack([xs, ys]).astype(np.float32)
    if n <= 1 or len(pts) < n:
        return [(float(xs.mean()), float(ys.mean()))]
    crit = (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 30, 0.5)
    _, _, centers = cv2.kmeans(pts, n, None, crit, 3, cv2.KMEANS_PP_CENTERS)
    return [(float(c[0]), float(c[1])) for c in centers]


def analyze(data: bytes, target: dict, caliber: float | None = None) -> dict:
    cal = caliber or target["caliber"]
    warnings = []
    img = load_image(data)
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    ell = _find_black_disc(gray, cv2.cvtColor(img, cv2.COLOR_BGR2HSV)[..., 1])
    if ell is None:
        f = min(1.0, MAX_SIDE / max(img.shape[:2]))
        rect = cv2.resize(img, None, fx=f, fy=f, interpolation=cv2.INTER_AREA) if f < 1 else img
        h, w = rect.shape[:2]
        ppmm = min(h, w) * 0.45 / (target["ring1_d"] / 2)
        warnings.append("Spiegel nicht erkannt – bitte Mitte und Maßstab manuell setzen und Treffer eintragen.")
        return {"image": rect, "calib": {"cx": w / 2, "cy": h / 2, "ppmm": ppmm, "w": w, "h": h},
                "hits": [], "info": {"ok": False, "warnings": warnings, "method": None}}

    rect, cx, cy, R = _rectify(img, ell)
    h, w = rect.shape[:2]
    ppmm = R / (target["black_d"] / 2)
    cal_px = cal * ppmm
    if cal_px < 5:
        warnings.append("Auflösung gering – Scheibe für bessere Erkennung formatfüllender fotografieren.")

    g = cv2.cvtColor(rect, cv2.COLOR_BGR2GRAY).astype(np.float32)
    yy, xx = np.ogrid[0:h, 0:w]
    dist = np.hypot((xx - cx).astype(np.float32), (yy - cy).astype(np.float32))
    r1 = target["ring1_d"] / 2 * ppmm
    area_mask = dist <= r1 + cal_px
    inside = dist <= R

    # Helligkeiten normalisieren
    white_zone = (dist > R * 1.08) & (dist < max(R * 1.12, r1 * 0.98))
    black_zone = dist < R * 0.9
    white = float(np.median(g[white_zone])) if white_zone.sum() > 50 else 230.0
    black = float(np.median(g[black_zone])) if black_zone.sum() > 50 else 30.0
    if white - black < 40:
        warnings.append("Geringer Kontrast zwischen Spiegel und Scheibe.")
    norm = np.clip((g - black) / max(1.0, white - black), 0, 1.2).astype(np.float32)
    expected = np.where(inside, 0.0, 1.0).astype(np.float32)
    expected = cv2.GaussianBlur(expected, (0, 0), max(1.0, cal_px * 0.08))
    diff = np.abs(norm - expected)
    mask_diff = (diff > 0.45) & area_mask

    # Farbmodus (farbiges Papier hinter der Scheibe)
    hsv = cv2.cvtColor(rect, cv2.COLOR_BGR2HSV)
    sat_base = float(np.median(hsv[..., 1][area_mask]))
    mask_col = (hsv[..., 1] > max(70, sat_base + 50)) & (hsv[..., 2] > 50) & area_mask
    method = "diff"
    if mask_col.sum() > (math.pi * (cal_px / 2) ** 2) * 0.5:
        method = "color+diff"
    mask = (mask_diff | mask_col).astype(np.uint8) * 255

    k = max(3, int(cal_px * 0.5)) | 1
    kern = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, kern)
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, kern)

    hole_area = math.pi * (cal_px / 2) ** 2
    n, labels, stats, cents = cv2.connectedComponentsWithStats(mask, 8)
    hits = []
    for i in range(1, n):
        a = stats[i, cv2.CC_STAT_AREA]
        if a < hole_area * 0.35:
            continue
        cnt = int(round(a / (hole_area * 1.0)))
        cnt = max(1, min(cnt, 10))
        if a > hole_area * 12:
            warnings.append("Große zusammenhängende Fläche gefunden – bitte Treffer prüfen.")
            continue
        for px, py in _split_blob(labels == i, cnt):
            hits.append(((px - cx) / ppmm, (py - cy) / ppmm))
    if len(hits) > 60:
        warnings.append("Sehr viele Treffer erkannt – Erkennung vermutlich gestört, bitte prüfen.")
        hits = hits[:60]
    return {"image": rect,
            "calib": {"cx": cx, "cy": cy, "ppmm": ppmm, "w": w, "h": h},
            "hits": [(round(x, 2), round(y, 2)) for x, y in hits],
            "info": {"ok": True, "warnings": warnings, "method": method}}
