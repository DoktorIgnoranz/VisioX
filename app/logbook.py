"""Schießbuch-Export als CSV und PDF (z. B. als Nachweis der regelmäßigen Schießaktivität)."""
import csv
import io
from collections import Counter, OrderedDict
from datetime import date

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import KeepTogether, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

CAT = {"KW": "Kurzwaffe", "LW": "Langwaffe"}
MONTHS = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"]


def _de(v, d=0):
    if v is None:
        return ""
    return f"{v:,.{d}f}".replace(",", "X").replace(".", ",").replace("X", ".")


def _ddate(s: str | None) -> str:
    try:
        return date.fromisoformat(s[:10]).strftime("%d.%m.%Y")
    except (TypeError, ValueError):
        return s or ""


def rows(trainings: list[dict]) -> list[dict]:
    out = []
    for t in sorted(trainings, key=lambda t: (t["date"], t["id"])):
        caliber = t.get("weapon_caliber") or (f"{_de(t['caliber'], 2)} mm" if t.get("caliber") else "")
        place = " · ".join(x for x in (t.get("event_name"), t.get("location")) if x)
        out.append({
            "date": t["date"], "type": t.get("event_label") or "Training", "place": place,
            "weapon": t.get("weapon_name") or "", "caliber": caliber, "category": t.get("category") or "",
            "discipline": t.get("discipline_name") or t.get("target_name") or "", "distance": t.get("distance"),
            "ammo": (t.get("ammo_name") or "") + (f" · Los {t['ammo_lot']}" if t.get("ammo_lot") else ""),
            "shots": t["shots"], "total": t["total"], "avg": t.get("avg_per_shot"),
            "decimal": t.get("scoring") == "decimal" or (t["total"] or 0) % 1 != 0,
        })
    return out


def to_csv(rs: list[dict]) -> str:
    buf = io.StringIO()
    w = csv.writer(buf, delimiter=";", lineterminator="\r\n")
    w.writerow(["Datum", "Art", "Veranstaltung / Stand", "Waffe", "Kaliber", "KW/LW", "Disziplin", "Distanz (m)",
                "Munition", "Schuss", "Ringe", "Ø Ringe/Schuss"])
    for r in rs:
        w.writerow([_ddate(r["date"]), r["type"], r["place"], r["weapon"], r["caliber"], r["category"], r["discipline"],
                    _de(r["distance"]) if r["distance"] else "", r["ammo"], r["shots"],
                    _de(r["total"], 1 if r["decimal"] else 0), _de(r["avg"], 2) if r["avg"] else ""])
    return "\ufeff" + buf.getvalue()  # BOM, damit Excel Umlaute korrekt anzeigt


def to_pdf(rs: list[dict], user: dict, date_from: str | None, date_to: str | None, signature: str = "footer",
           title: str | None = None) -> bytes:
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=landscape(A4), leftMargin=12 * mm, rightMargin=12 * mm,
                            topMargin=12 * mm, bottomMargin=14 * mm, title="Schießbuch", author="VisioX")
    ss = getSampleStyleSheet()
    small = ParagraphStyle("small", parent=ss["Normal"], fontSize=7.5, leading=9)
    normal = ParagraphStyle("n", parent=ss["Normal"], fontSize=9, leading=11)
    h1 = ParagraphStyle("h1", parent=ss["Title"], fontSize=18, alignment=0, spaceAfter=2 * mm)
    h2 = ParagraphStyle("h2", parent=ss["Heading2"], fontSize=11, spaceBefore=5 * mm, spaceAfter=2 * mm)
    start = date_from or (rs[0]["date"] if rs else "")
    end = date_to or date.today().isoformat()
    story = [Paragraph(title or "Schießbuch", h1),
             Paragraph(f"<b>Schütze:</b> {user.get('name') or user.get('username') or ''}"
                       f"{' &nbsp;·&nbsp; ' + user['email'] if user.get('email') else ''}"
                       f" &nbsp;&nbsp; <b>Zeitraum:</b> {_ddate(start)} – {_ddate(end)}"
                       f" &nbsp;&nbsp; <b>Erstellt:</b> {date.today().strftime('%d.%m.%Y')}", normal),
             Spacer(1, 4 * mm)]

    head = ["Nr.", "Datum", "Art", "Veranstaltung / Stand", "Waffe", "Kaliber", "KW/LW", "Disziplin", "Dist.",
            "Schuss", "Ringe"]
    widths = [9, 19, 20, 46, 38, 22, 13, 36, 12, 14, 16]
    if signature == "row":
        head.append("Bestätigung")
        widths.append(28)
    else:
        widths[3] += 14
        widths[4] += 14
    data = [head]
    for i, r in enumerate(rs, 1):
        row = [str(i), _ddate(r["date"]), r["type"], Paragraph(r["place"] or "", small), Paragraph(r["weapon"], small),
               Paragraph(r["caliber"], small), r["category"], Paragraph(r["discipline"], small),
               f"{_de(r['distance'])} m" if r["distance"] else "", str(r["shots"]),
               _de(r["total"], 1 if r["decimal"] else 0)]
        if signature == "row":
            row.append("")
        data.append(row)
    if not rs:
        data.append(["", "Keine Einträge im gewählten Zeitraum"] + [""] * (len(head) - 2))
    tot_shots = sum(r["shots"] for r in rs)
    tbl = Table(data, colWidths=[w * mm for w in widths], repeatRows=1)
    style = [
        ("FONT", (0, 0), (-1, 0), "Helvetica-Bold", 8), ("FONT", (0, 1), (-1, -1), "Helvetica", 8),
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1d3557")), ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#b8c0cc")), ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f1f4f8")]),
        ("ALIGN", (8, 1), (10, -1), "RIGHT"),
    ]
    if signature == "row":
        style.append(("TOPPADDING", (0, 1), (-1, -1), 6))
        style.append(("BOTTOMPADDING", (0, 1), (-1, -1), 6))
    tbl.setStyle(TableStyle(style))
    story.append(tbl)

    # Zusammenfassung
    days = OrderedDict()
    for r in rs:
        days.setdefault(r["date"], set()).add(r["category"])
    cat_days = Counter(c for cats in days.values() for c in cats if c)
    types = Counter(r["type"] for r in rs)
    summary = [["Schießtermine (Tage)", str(len(days))], ["Einträge gesamt", str(len(rs))],
               ["Schuss gesamt", _de(tot_shots)]]
    summary += [[f"Termine {CAT.get(k, k)}", str(v)] for k, v in sorted(cat_days.items())]
    summary += [[f"davon {k}", str(v)] for k, v in types.items()]
    months = Counter(d[:7] for d in days)
    mrows = [["Monat", "Termine"]] + [[f"{MONTHS[int(m[5:7]) - 1]} {m[:4]}", str(n)] for m, n in sorted(months.items())]
    st = TableStyle([("FONT", (0, 0), (-1, -1), "Helvetica", 8.5), ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#b8c0cc")),
                     ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#f1f4f8"))])
    t1 = Table(summary, colWidths=[55 * mm, 25 * mm])
    t1.setStyle(st)
    t2 = Table(mrows, colWidths=[30 * mm, 20 * mm])
    t2.setStyle(TableStyle([("FONT", (0, 0), (-1, -1), "Helvetica", 8.5), ("FONT", (0, 0), (-1, 0), "Helvetica-Bold", 8.5),
                            ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#b8c0cc")),
                            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#f1f4f8"))]))
    wrap = Table([[t1, t2]], colWidths=[90 * mm, 60 * mm], hAlign="LEFT")
    wrap.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 0)]))
    story.append(KeepTogether([Paragraph("Zusammenfassung", h2), wrap]))

    if signature == "footer":
        sig = Table([["", "", "", "", ""], ["Ort, Datum", "", "Unterschrift (Schießleiter / Vereinsvorstand)", "", "Vereinsstempel"]],
                    colWidths=[65 * mm, 10 * mm, 95 * mm, 10 * mm, 60 * mm], rowHeights=[24 * mm, 6 * mm], hAlign="LEFT")
        sig.setStyle(TableStyle([("LINEABOVE", (0, 1), (0, 1), 0.6, colors.black), ("LINEABOVE", (2, 1), (2, 1), 0.6, colors.black),
                                 ("BOX", (4, 0), (4, 0), 0.6, colors.grey), ("FONT", (0, 1), (-1, 1), "Helvetica", 8),
                                 ("TEXTCOLOR", (0, 1), (-1, 1), colors.grey), ("LEFTPADDING", (0, 0), (-1, -1), 2)]))
        story.append(KeepTogether([Paragraph("Bestätigung", h2),
                                   Paragraph("Hiermit wird bestätigt, dass die oben aufgeführten Schießtermine stattgefunden haben.",
                                             normal), Spacer(1, 3 * mm), sig]))

    def footer(canvas, d):
        canvas.saveState()
        canvas.setFont("Helvetica", 7)
        canvas.setFillColor(colors.grey)
        canvas.drawString(12 * mm, 7 * mm, "Erstellt mit VisioX – Made by Behle-Tech")
        canvas.drawRightString(landscape(A4)[0] - 12 * mm, 7 * mm, f"Seite {d.page}")
        canvas.restoreState()

    doc.build(story, onFirstPage=footer, onLaterPages=footer)
    return buf.getvalue()
