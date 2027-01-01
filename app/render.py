"""Digitalisierte Scheibe als SVG (nur Ringe + Treffer)."""
from xml.sax.saxutils import escape

from .targets import ring_radius, group_stats


def target_svg(t: dict, hits: list[tuple[float, float]], caliber: float | None = None,
               scoring: str = "ring", title: str = "", size: int = 600) -> str:
    cal = caliber or t["caliber"]
    r1 = t["ring1_d"] / 2
    m = r1 * 0.08
    vb = r1 + m
    black_r = t["black_d"] / 2
    lw = t["step_d"] * 0.012
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{-vb} {-vb} {2*vb} {2*vb}" '
           f'width="{size}" height="{size}" font-family="Arial, sans-serif">']
    if title:
        out.append(f"<title>{escape(title)}</title>")
    out.append(f'<rect x="{-vb}" y="{-vb}" width="{2*vb}" height="{2*vb}" fill="#f4f1ea"/>')
    out.append(f'<circle r="{r1}" fill="#fff" stroke="#000" stroke-width="{lw}"/>')
    out.append(f'<circle r="{black_r}" fill="#111"/>')
    for n in range(2, 11):
        r = ring_radius(t, n)
        if r <= 0:
            continue
        col = "#fff" if r < black_r - 1e-6 else "#000"
        out.append(f'<circle r="{r}" fill="none" stroke="{col}" stroke-width="{lw}"/>')
    if t["inner_r"] > 0:
        out.append(f'<circle r="{t["inner_r"]}" fill="none" stroke="#fff" stroke-width="{lw}"/>')
    fs = t["step_d"] * 0.28
    for n in t["numbers"]:
        r_mid = (ring_radius(t, n) + ring_radius(t, n + 1)) / 2
        col = "#fff" if r_mid < black_r else "#000"
        for dx, dy in ((r_mid, 0), (-r_mid, 0), (0, r_mid), (0, -r_mid)):
            out.append(f'<text x="{dx:.2f}" y="{dy:.2f}" font-size="{fs:.2f}" fill="{col}" '
                       f'text-anchor="middle" dominant-baseline="central">{n}</text>')
    for i, (x, y) in enumerate(hits, 1):
        out.append(f'<circle cx="{x}" cy="{y}" r="{cal/2}" fill="#e63946" fill-opacity="0.85" '
                   f'stroke="#fff" stroke-width="{cal*0.06}"/>')
        out.append(f'<text x="{x}" y="{y}" font-size="{cal*0.55:.2f}" fill="#fff" text-anchor="middle" '
                   f'dominant-baseline="central" font-weight="bold">{i}</text>')
    g = group_stats(hits)
    if g and len(hits) > 1:
        c = cal * 0.8
        out.append(f'<g stroke="#2a9d8f" stroke-width="{cal*0.15}">'
                   f'<line x1="{g["mpi_x"]-c}" y1="{g["mpi_y"]}" x2="{g["mpi_x"]+c}" y2="{g["mpi_y"]}"/>'
                   f'<line x1="{g["mpi_x"]}" y1="{g["mpi_y"]-c}" x2="{g["mpi_x"]}" y2="{g["mpi_y"]+c}"/></g>')
    out.append("</svg>")
    return "".join(out)
