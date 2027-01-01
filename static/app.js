"use strict";
/* VisioX – Single-Page-App ohne Build-Schritt (Vanilla JS) */
const $view = document.getElementById("view");
const TARGETS = {};
let ME = null;
let cleanup = null;

// ------------------------------------------------------------ Helfer
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt = (v, d = 1) => v == null ? "–" : Number(v).toLocaleString("de-DE", {minimumFractionDigits: d, maximumFractionDigits: d});
const fmtDate = d => { try { return new Date(d + "T00:00:00").toLocaleDateString("de-DE"); } catch { return d; } };
function toast(msg) { const t = document.getElementById("toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), 2600); }

async function api(path, opts = {}) {
  const o = {credentials: "same-origin", headers: {}, ...opts};
  if ("json" in o) { o.body = JSON.stringify(o.json); o.headers["Content-Type"] = "application/json"; delete o.json; }
  const r = await fetch(path, o);
  if (r.status === 401) { showLogin(); throw new Error("401"); }
  if (!r.ok) {
    let d; try { d = (await r.json()).detail; } catch {}
    throw new Error(typeof d === "string" ? d : ("Fehler " + r.status));
  }
  return r.status === 204 ? null : r.json();
}

function showLogin() {
  $view.innerHTML = `<div class="card" style="max-width:420px;margin:3rem auto;text-align:center">
    <img src="/icon.svg" width="64" height="64" alt=""><h1>VisioX</h1>
    <p class="muted">Bitte anmelden, um deine Trainings zu sehen.</p>
    <a class="btn pri" href="/auth/login">Mit SSO anmelden</a></div>`;
}

// ------------------------------------------------------------ Wertung & Scheibe
const ringR = (t, n) => (t.ring1_d - (n - 1) * t.step_d) / 2;
function scoreHit(t, x, y, cal) {
  cal = cal || t.caliber;
  const d = Math.hypot(x, y), s = t.step_d / 2;
  const v = 1 + (t.ring1_d / 2 + cal / 2 - d) / s;
  if (v < 1) return {ring: 0, decimal: 0, inner: false, dist: d};
  return {ring: Math.min(10, Math.floor(v + 1e-9)), decimal: Math.min(10.9, Math.floor(v * 10 + 1e-9) / 10),
          inner: (d - cal / 2) <= t.inner_r, dist: d};
}
function groupStats(hits) {
  if (!hits.length) return null;
  const n = hits.length, mx = hits.reduce((a, h) => a + h.x, 0) / n, my = hits.reduce((a, h) => a + h.y, 0) / n;
  let sp = 0;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) sp = Math.max(sp, Math.hypot(hits[i].x - hits[j].x, hits[i].y - hits[j].y));
  return {mx, my, spread: sp};
}

/* Ringe in mm-Koordinaten (Mitte 0/0). overlay=true -> nur Konturen für Foto-Overlay */
function ringsSVG(t, overlay) {
  const r1 = t.ring1_d / 2, br = t.black_d / 2;
  let s = "";
  if (overlay) {
    const ns = 'vector-effect="non-scaling-stroke"';
    for (let n = 1; n <= 10; n++) { const r = ringR(t, n); if (r > 0) s += `<circle r="${r}" fill="none" stroke="#00e5ff" stroke-opacity=".75" stroke-width="1.2" ${ns}/>`; }
    s += `<circle r="${br}" fill="none" stroke="#ffd166" stroke-width="2" stroke-dasharray="6 4" ${ns}/>`;
    s += `<g stroke="#00e5ff" stroke-width="1.2" ${ns}><line x1="${-t.step_d}" x2="${t.step_d}" y1="0" y2="0" ${ns}/><line y1="${-t.step_d}" y2="${t.step_d}" x1="0" x2="0" ${ns}/></g>`;
    return s;
  }
  const lw = t.step_d * 0.012;
  s += `<circle r="${r1}" fill="#fff" stroke="#000" stroke-width="${lw}"/><circle r="${br}" fill="#111"/>`;
  for (let n = 2; n <= 10; n++) { const r = ringR(t, n); if (r > 0) s += `<circle r="${r}" fill="none" stroke="${r < br - 1e-6 ? "#fff" : "#000"}" stroke-width="${lw}"/>`; }
  if (t.inner_r > 0) s += `<circle r="${t.inner_r}" fill="none" stroke="#fff" stroke-width="${lw}"/>`;
  const fs = t.step_d * 0.28;
  for (const n of t.numbers) {
    const rm = (ringR(t, n) + ringR(t, n + 1)) / 2, c = rm < br ? "#fff" : "#000";
    for (const [x, y] of [[rm, 0], [-rm, 0], [0, rm], [0, -rm]])
      s += `<text x="${x}" y="${y}" font-size="${fs}" fill="${c}" text-anchor="middle" dominant-baseline="central">${n}</text>`;
  }
  return s;
}
function hitsSVG(t, hits, cal, overlay, selected) {
  cal = cal || t.caliber;
  let s = "";
  hits.forEach((h, i) => {
    const sel = i === selected;
    if (overlay) {
      s += `<circle class="hit" cx="${h.x}" cy="${h.y}" r="${cal / 2}" fill="${sel ? "rgba(255,209,102,.35)" : "rgba(230,57,70,.18)"}" stroke="${sel ? "#ffd166" : "#e63946"}" stroke-width="2" vector-effect="non-scaling-stroke"/>`;
      s += `<text x="${h.x + cal * 0.7}" y="${h.y - cal * 0.7}" font-size="${cal * 0.9}" fill="#ffd166" stroke="#000" stroke-width="${cal * 0.08}" paint-order="stroke" font-weight="bold">${i + 1}</text>`;
    } else {
      s += `<circle class="hit" cx="${h.x}" cy="${h.y}" r="${cal / 2}" fill="${sel ? "#ffb703" : "#e63946"}" fill-opacity=".88" stroke="#fff" stroke-width="${cal * 0.06}"/>`;
      s += `<text x="${h.x}" y="${h.y}" font-size="${cal * 0.55}" fill="#fff" text-anchor="middle" dominant-baseline="central" font-weight="bold" pointer-events="none">${i + 1}</text>`;
    }
  });
  const g = groupStats(hits);
  if (g && hits.length > 1) {
    const c = cal * 0.8;
    s += `<g stroke="#2a9d8f" stroke-width="${cal * 0.15}" pointer-events="none"><line x1="${g.mx - c}" y1="${g.my}" x2="${g.mx + c}" y2="${g.my}"/><line x1="${g.mx}" y1="${g.my - c}" x2="${g.mx}" y2="${g.my + c}"/></g>`;
  }
  return s;
}
function digitalTarget(t, hits, cal, opts = {}) {
  const vb = t.ring1_d / 2 * 1.08;
  return `<svg ${opts.id ? `id="${opts.id}"` : ""} viewBox="${-vb} ${-vb} ${2 * vb} ${2 * vb}" font-family="Arial,sans-serif" role="img" aria-label="Digitale Scheibe">
    <rect x="${-vb}" y="${-vb}" width="${2 * vb}" height="${2 * vb}" fill="#f4f1ea"/>${ringsSVG(t)}<g class="hits">${hitsSVG(t, hits, cal, false, opts.selected)}</g></svg>`;
}

// ------------------------------------------------------------ Router
const routes = [
  [/^#?\/?$/, viewDashboard],
  [/^#\/training\/new$/, () => viewTrainingForm(null)],
  [/^#\/training\/(\d+)\/edit$/, m => viewTrainingForm(+m[1])],
  [/^#\/training\/(\d+)$/, m => viewTraining(+m[1])],
  [/^#\/series\/(\d+)$/, m => viewSeries(+m[1])],
  [/^#\/settings$/, viewSettings],
];
async function route() {
  if (cleanup) { try { await cleanup(); } catch {} cleanup = null; }
  const h = location.hash || "#/";
  for (const [re, fn] of routes) {
    const m = h.match(re);
    if (m) {
      try { await fn(m); } catch (e) { if (e.message !== "401") $view.innerHTML = `<div class="card">Fehler: ${esc(e.message)}</div>`; }
      window.scrollTo(0, 0);
      return;
    }
  }
  $view.innerHTML = `<div class="card">Seite nicht gefunden. <a href="#/">Zur Übersicht</a></div>`;
}
window.addEventListener("hashchange", route);

// ------------------------------------------------------------ Übersicht
function chartSVG(points) {
  if (points.length < 2) return `<p class="muted small">Für ein Diagramm werden mindestens 2 Trainings benötigt.</p>`;
  const W = 640, H = 220, P = 34;
  const ys = points.map(p => p.avg_per_shot), mn = Math.min(...ys), mx = Math.max(...ys);
  const lo = Math.floor((mn - 0.2) * 5) / 5, hi = Math.ceil((mx + 0.2) * 5) / 5;
  const X = i => P + i * (W - 2 * P) / (points.length - 1), Y = v => H - P - (v - lo) / (hi - lo || 1) * (H - 2 * P);
  const line = points.map((p, i) => `${X(i).toFixed(1)},${Y(p.avg_per_shot).toFixed(1)}`).join(" ");
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Verlauf Ringe pro Schuss">`;
  for (let k = 0; k <= 4; k++) { const v = lo + (hi - lo) * k / 4; s += `<line x1="${P}" x2="${W - P}" y1="${Y(v)}" y2="${Y(v)}" stroke="currentColor" stroke-opacity=".12"/><text x="4" y="${Y(v) + 4}" font-size="11" fill="currentColor" opacity=".6">${fmt(v, 1)}</text>`; }
  s += `<polyline points="${line}" fill="none" stroke="#e63946" stroke-width="2.5"/>`;
  points.forEach((p, i) => s += `<a href="#/training/${p.id}"><circle cx="${X(i)}" cy="${Y(p.avg_per_shot)}" r="4.5" fill="#e63946"><title>${fmtDate(p.date)}: ${fmt(p.avg_per_shot, 2)} Ringe/Schuss</title></circle></a>`);
  s += `<text x="${P}" y="${H - 8}" font-size="11" fill="currentColor" opacity=".6">${fmtDate(points[0].date)}</text><text x="${W - P}" y="${H - 8}" font-size="11" text-anchor="end" fill="currentColor" opacity=".6">${fmtDate(points[points.length - 1].date)}</text></svg>`;
  return s;
}

async function viewDashboard() {
  const trs = await api("/api/trainings");
  const types = [...new Set(trs.map(t => t.target_type))];
  const sel = localStorage.getItem("st_chart_type") || trs[0]?.target_type || "lg10";
  $view.innerHTML = `
    <div class="row between"><h1>Meine Trainings</h1><a class="btn pri" href="#/training/new">+ Neues Training</a></div>
    <div class="card"><div class="row between"><h2>Verlauf (Ringe pro Schuss)</h2>
      <select id="ctype" style="width:auto" aria-label="Disziplin">${(types.length ? types : [sel]).map(k => `<option value="${k}" ${k === sel ? "selected" : ""}>${esc(TARGETS[k]?.name || k)}</option>`).join("")}</select></div>
      <div id="chart"></div></div>
    <div class="card"><ul class="list">${trs.length ? trs.map(t => `
      <li><a href="#/training/${t.id}"><span><strong>${fmtDate(t.date)}</strong> · ${esc(t.target_name)}<br>
      <span class="muted small">${esc([t.location, t.weapon].filter(Boolean).join(" · ") || "—")} · ${t.series_count} Serie(n)</span></span>
      <span style="text-align:right"><span class="big">${fmt(t.total, t.scoring === "decimal" ? 1 : 0)}</span><br>
      <span class="muted small">${t.shots} Schuss · Ø ${fmt(t.avg_per_shot, 2)}</span></span></a></li>`).join("")
      : `<li class="muted" style="padding:1rem 0">Noch keine Trainings – leg mit „Neues Training“ los.</li>`}</ul></div>`;
  const loadChart = async k => {
    localStorage.setItem("st_chart_type", k);
    const st = await api("/api/stats?target_type=" + encodeURIComponent(k));
    document.getElementById("chart").innerHTML = chartSVG(st.points.slice(-40));
  };
  document.getElementById("ctype").addEventListener("change", e => loadChart(e.target.value));
  loadChart(document.getElementById("ctype").value);
}

// ------------------------------------------------------------ Training anlegen/bearbeiten
async function viewTrainingForm(id) {
  const tr = id ? await api(`/api/trainings/${id}`) : {date: new Date().toISOString().slice(0, 10), target_type: localStorage.getItem("st_last_type") || "lg10", scoring: "ring"};
  $view.innerHTML = `<h1>${id ? "Training bearbeiten" : "Neues Training"}</h1>
  <form class="card" id="tf"><div class="form">
    <div><label for="f_date">Datum</label><input id="f_date" type="date" required value="${esc(tr.date)}"></div>
    <div><label for="f_type">Disziplin / Scheibe</label><select id="f_type">${Object.values(TARGETS).map(t => `<option value="${t.key}" ${t.key === tr.target_type ? "selected" : ""}>${esc(t.name)}</option>`).join("")}</select></div>
    <div><label for="f_scoring">Wertung</label><select id="f_scoring"><option value="ring">Ganze Ringe</option><option value="decimal" ${tr.scoring === "decimal" ? "selected" : ""}>Zehntelwertung</option></select></div>
    <div><label for="f_cal">Kaliber in mm (leer = Standard)</label><input id="f_cal" type="number" step="0.01" min="1" max="20" value="${tr.caliber ?? ""}"></div>
    <div><label for="f_loc">Ort / Stand</label><input id="f_loc" value="${esc(tr.location)}"></div>
    <div><label for="f_weapon">Waffe</label><input id="f_weapon" value="${esc(tr.weapon)}"></div>
  </div><div style="margin-top:.8rem"><label for="f_notes">Notizen</label><textarea id="f_notes" rows="3">${esc(tr.notes)}</textarea></div>
  ${id ? `<p class="muted small">Hinweis: Wird die Scheibe nachträglich geändert, stimmen Maßstäbe bereits ausgewerteter Fotos nicht mehr – dann „Neu erkennen“ nutzen.</p>` : ""}
  <div class="row" style="margin-top:1rem"><button class="pri" type="submit">Speichern</button><a class="btn" href="${id ? `#/training/${id}` : "#/"}">Abbrechen</a></div></form>`;
  const calEl = document.getElementById("f_cal"), typeEl = document.getElementById("f_type");
  const ph = () => calEl.placeholder = "Standard: " + TARGETS[typeEl.value].caliber;
  typeEl.addEventListener("change", ph); ph();
  document.getElementById("tf").addEventListener("submit", async e => {
    e.preventDefault();
    const cal = parseFloat(calEl.value);
    const body = {date: document.getElementById("f_date").value, target_type: typeEl.value,
      scoring: document.getElementById("f_scoring").value, caliber: isFinite(cal) && cal > 0 ? cal : null,
      location: document.getElementById("f_loc").value || null, weapon: document.getElementById("f_weapon").value || null,
      notes: document.getElementById("f_notes").value || null};
    try {
      localStorage.setItem("st_last_type", body.target_type);
      const r = await api(id ? `/api/trainings/${id}` : "/api/trainings", {method: id ? "PATCH" : "POST", json: body});
      location.hash = `#/training/${r.id}`;
    } catch (err) { toast(err.message); }
  });
}

// ------------------------------------------------------------ Trainingsdetail
async function shrinkImage(file) {
  try {
    const bmp = await createImageBitmap(file);
    const f = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * f); c.height = Math.round(bmp.height * f);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise(res => c.toBlob(b => res(b || file), "image/jpeg", 0.9));
  } catch { return file; }
}

async function viewTraining(id) {
  const tr = await api(`/api/trainings/${id}`);
  const t = TARGETS[tr.target_type];
  const d = tr.scoring === "decimal" ? 1 : 0;
  $view.innerHTML = `
  <div class="row between"><h1>${fmtDate(tr.date)} · ${esc(tr.target_name)}</h1>
    <div class="row"><a class="btn" href="#/training/${id}/edit">Bearbeiten</a><button class="danger" id="del" type="button">Löschen</button></div></div>
  <div class="card row" style="gap:2rem">
    <div><div class="muted small">Gesamt</div><div class="big">${fmt(tr.total, d)}</div></div>
    <div><div class="muted small">Schuss</div><div class="big">${tr.shots}</div></div>
    <div><div class="muted small">Ø pro Schuss</div><div class="big">${fmt(tr.avg_per_shot, 2)}</div></div>
    <div><div class="muted small">Innenzehner</div><div class="big">${tr.inner_tens}</div></div>
    <div class="muted small">${esc([tr.location, tr.weapon, tr.scoring === "decimal" ? "Zehntelwertung" : "Ringwertung", tr.caliber ? `Kal. ${tr.caliber} mm` : ""].filter(Boolean).join(" · "))}${tr.notes ? `<br>${esc(tr.notes)}` : ""}</div>
  </div>
  <div class="card"><h2>Serie hinzufügen</h2>
    <div class="row">
      <label class="btn pri" style="margin:0">📷 Foto aufnehmen<input id="cam" type="file" accept="image/*" capture="environment" hidden></label>
      <label class="btn" style="margin:0">🖼️ Bild(er) wählen<input id="pick" type="file" accept="image/*" multiple hidden></label>
      <button id="manual" type="button">✏️ Ohne Foto erfassen</button>
    </div>
    <p class="muted small" id="upstat">Tipp: Scheibe formatfüllend und möglichst gerade fotografieren. Ein farbiges Blatt (z. B. grün oder rot) hinter der Scheibe verbessert die Erkennung deutlich.</p>
  </div>
  <div class="grid">${tr.series.map(s => `
    <a class="card series-card" href="#/series/${s.id}">
      ${digitalTarget(t, s.hits, tr.caliber)}
      <div class="row between" style="margin-top:.5rem"><strong>Serie ${s.position}</strong><span class="big">${fmt(s.total, d)}</span></div>
      <div class="muted small">${s.shots} Schuss${s.overridden ? ' · <span class="badge">manuell korrigiert</span>' : ""}${s.detect_info?.warnings?.length ? ' · <span class="badge warn">prüfen</span>' : ""}</div>
    </a>`).join("")}</div>`;
  const stat = document.getElementById("upstat");
  document.getElementById("del").addEventListener("click", async () => {
    if (!confirm("Training inkl. aller Serien und Bilder löschen?")) return;
    await api(`/api/trainings/${id}`, {method: "DELETE"}); location.hash = "#/";
  });
  document.getElementById("manual").addEventListener("click", async () => {
    const s = await api(`/api/trainings/${id}/series`, {method: "POST", body: new FormData()});
    location.hash = `#/series/${s.id}`;
  });
  const upload = async files => {
    let last = null;
    for (const [i, f] of [...files].entries()) {
      stat.textContent = `Lade hoch und werte aus … (${i + 1}/${files.length})`;
      const fd = new FormData();
      fd.append("image", await shrinkImage(f), "scheibe.jpg");
      try { last = await api(`/api/trainings/${id}/series`, {method: "POST", body: fd}); }
      catch (e) { toast(e.message); }
    }
    if (files.length === 1 && last) location.hash = `#/series/${last.id}`; else viewTraining(id);
  };
  for (const el of ["cam", "pick"]) document.getElementById(el).addEventListener("change", e => e.target.files.length && upload(e.target.files));
}

// ------------------------------------------------------------ Serien-Editor
async function viewSeries(id) {
  const s = await api(`/api/series/${id}`);
  const tr = s.training, t = TARGETS[tr.target_type], cal = tr.caliber || t.caliber;
  const dec = tr.scoring === "decimal";
  const st = {
    hits: s.hits.map(h => ({x: h.x, y: h.y, source: h.source})),
    calib: s.calib ? {...s.calib} : null,
    mode: "view", tab: s.has_image ? "photo" : "digital", zoom: 1, sel: null,
    dirty: false, calibDirty: false, timer: null, drag: null,
  };
  $view.innerHTML = `
  <div class="row between"><h1><a href="#/training/${tr.id}" style="text-decoration:none">←</a> Serie ${s.position} · ${fmtDate(tr.date)}</h1>
    <div class="row"><span class="muted small" id="savestat" aria-live="polite"></span></div></div>
  ${s.detect_info?.warnings?.length ? `<div class="card small" style="border-color:#e9c46a">⚠️ ${s.detect_info.warnings.map(esc).join("<br>⚠️ ")}</div>` : ""}
  <div class="editor">
    <div>
      <div class="tabs">${s.has_image ? `<button type="button" data-tab="photo">Foto</button>` : ""}<button type="button" data-tab="digital">Digitale Scheibe</button></div>
      <div class="row" style="margin-bottom:.6rem" id="tools">
        <button type="button" data-mode="view" title="Ansehen / scrollen">✋ Ansehen</button>
        <button type="button" data-mode="add" title="Treffer setzen oder verschieben">➕ Treffer</button>
        <button type="button" data-mode="del" title="Treffer entfernen">🗑️ Entfernen</button>
        <span class="photo-only row">
          <button type="button" data-mode="center" title="Scheibenmitte setzen">🎯 Mitte</button>
          <button type="button" id="sc_minus" title="Ringe kleiner">−</button><button type="button" id="sc_plus" title="Ringe größer">+</button>
          <button type="button" id="zoom">🔍 1×</button>
        </span>
      </div>
      <div class="stage" id="stage"></div>
      <p class="muted small" id="hint"></p>
    </div>
    <div>
      <div class="card">
        <div class="row between"><div><div class="muted small">Ergebnis</div><div class="big" id="total"></div></div>
          <div style="text-align:right"><div class="muted small">berechnet</div><div id="computed"></div></div></div>
        <div style="margin-top:.8rem"><label for="mt">Handkorrektur Summe (leer = automatisch)</label>
          <div class="row" style="flex-wrap:nowrap"><input id="mt" type="number" step="${dec ? "0.1" : "1"}" min="0" value="${s.manual_total ?? ""}"><button type="button" id="mt_save">OK</button></div></div>
        <div style="margin-top:.6rem"><label for="ms">Schusszahl (leer = Anzahl Treffer)</label>
          <div class="row" style="flex-wrap:nowrap"><input id="ms" type="number" step="1" min="0" value="${s.manual_shots ?? ""}"><button type="button" id="ms_save">OK</button></div></div>
        <div class="small muted" id="group" style="margin-top:.6rem"></div>
      </div>
      <div class="card shots"><h2>Treffer</h2><table id="shots"></table></div>
      <div class="row">
        ${s.has_image ? `<button type="button" id="redetect">🔄 Neu erkennen</button>` : ""}
        <a class="btn" href="${s.svg_url}" download="serie-${s.position}.svg">⬇️ SVG</a>
        <button type="button" class="danger" id="sdel">Serie löschen</button>
      </div>
    </div>
  </div>`;

  const stage = document.getElementById("stage");
  const setStat = m => document.getElementById("savestat").textContent = m;
  const pxOf = h => ({x: st.calib.cx + h.x * st.calib.ppmm, y: st.calib.cy + h.y * st.calib.ppmm});

  function render() {
    document.querySelectorAll("[data-tab]").forEach(b => b.classList.toggle("on", b.dataset.tab === st.tab));
    document.querySelectorAll("[data-mode]").forEach(b => b.classList.toggle("on", b.dataset.mode === st.mode));
    document.querySelector(".photo-only").style.display = st.tab === "photo" ? "" : "none";
    const touch = st.mode === "view" ? "auto" : "none";
    if (st.tab === "photo") {
      const c = st.calib;
      if (!stage.querySelector("img")) {
        stage.innerHTML = `<div class="stage-inner" id="inner"><img src="${s.image_url}" alt="Foto der Scheibe"><svg class="ov" id="ov" viewBox="0 0 ${c.w} ${c.h}" preserveAspectRatio="none"></svg></div>`;
        bindPointer(document.getElementById("ov"));
      }
      document.getElementById("inner").style.width = (st.zoom * 100) + "%";
      const ov = document.getElementById("ov");
      ov.style.touchAction = touch;
      ov.innerHTML = `<g transform="translate(${c.cx} ${c.cy}) scale(${c.ppmm})">${ringsSVG(t, true)}${hitsSVG(t, st.hits, cal, true, st.sel)}</g>`;
    } else {
      if (!stage.querySelector("#dg")) {
        stage.innerHTML = `<div class="stage-inner" style="background:#f4f1ea">${digitalTarget(t, [], cal, {id: "dg"})}</div>`;
        bindPointer(document.getElementById("dg"));
      }
      const dg = document.getElementById("dg");
      dg.style.touchAction = touch;
      dg.querySelector("g.hits").innerHTML = hitsSVG(t, st.hits, cal, false, st.sel);
    }
    document.getElementById("hint").textContent = {
      view: "Ansehen: Zum Bearbeiten oben einen Modus wählen.",
      add: "Tippen = neuer Treffer · vorhandenen Treffer ziehen = verschieben.",
      del: "Auf einen Treffer tippen, um ihn zu entfernen.",
      center: "Auf die Scheibenmitte tippen oder ziehen. Mit −/+ die Ringgröße anpassen, bis die Ringe passen."}[st.mode];
    // Werte
    const rows = st.hits.map((h, i) => ({i, h, sc: scoreHit(t, h.x, h.y, cal)}));
    const computed = Math.round(rows.reduce((a, r) => a + (dec ? r.sc.decimal : r.sc.ring), 0) * 10) / 10;
    const mt = document.getElementById("mt").value;
    document.getElementById("computed").textContent = fmt(computed, dec ? 1 : 0);
    document.getElementById("total").textContent = fmt(mt !== "" ? parseFloat(mt) : computed, dec ? 1 : 0);
    document.getElementById("shots").innerHTML = rows.length ? rows.map(r => `<tr ${r.i === st.sel ? 'style="background:rgba(255,183,3,.2)"' : ""}>
      <td>${r.i + 1}</td><td><strong>${dec ? fmt(r.sc.decimal, 1) : r.sc.ring}</strong>${r.sc.inner ? " <span class=\"badge\">IZ</span>" : ""}</td>
      <td class="muted small">${r.h.source === "auto" ? "auto" : "manuell"}</td>
      <td style="text-align:right"><button type="button" data-rm="${r.i}" aria-label="Treffer ${r.i + 1} entfernen" style="min-height:30px;padding:.1rem .5rem">✕</button></td></tr>`).join("")
      : `<tr><td class="muted">Noch keine Treffer</td></tr>`;
    const g = groupStats(st.hits);
    document.getElementById("group").innerHTML = g ? `Trefferlage (MPI): ${fmt(Math.abs(g.mx), 1)} mm ${g.mx >= 0 ? "rechts" : "links"}, ${fmt(Math.abs(g.my), 1)} mm ${g.my >= 0 ? "tief" : "hoch"}` +
      (st.hits.length > 1 ? `<br>Streukreis (max. Abstand Mitte–Mitte): ${fmt(g.spread, 1)} mm` : "") : "";
  }

  function changed(calib = false) {
    st.dirty = true; if (calib) st.calibDirty = true;
    setStat("Änderungen …");
    clearTimeout(st.timer); st.timer = setTimeout(save, 900);
    render();
  }
  async function save() {
    clearTimeout(st.timer);
    if (!st.dirty) return;
    st.dirty = false; setStat("Speichere …");
    try {
      if (st.calibDirty) { st.calibDirty = false; await api(`/api/series/${id}`, {method: "PATCH", json: {calib: st.calib}}); }
      await api(`/api/series/${id}/hits`, {method: "PUT", json: st.hits.map(h => ({x: +h.x.toFixed(2), y: +h.y.toFixed(2), source: h.source}))});
      setStat("Gespeichert ✓");
    } catch (e) { st.dirty = true; setStat("Speichern fehlgeschlagen – " + e.message); }
  }
  cleanup = save;

  // Kalibrierung ändern, Treffer bleiben an derselben Stelle auf dem Foto
  function recalib(fn) {
    const px = st.hits.map(pxOf);
    fn(st.calib);
    st.hits.forEach((h, i) => { h.x = (px[i].x - st.calib.cx) / st.calib.ppmm; h.y = (px[i].y - st.calib.cy) / st.calib.ppmm; });
    changed(true);
  }

  function bindPointer(svg) {
    const isOv = svg.id === "ov";
    const pt = e => {
      const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY;
      const q = p.matrixTransform(svg.getScreenCTM().inverse());
      return isOv ? {px: q.x, py: q.y, x: (q.x - st.calib.cx) / st.calib.ppmm, y: (q.y - st.calib.cy) / st.calib.ppmm} : {x: q.x, y: q.y};
    };
    const nearest = p => {
      const screenPerMm = svg.getScreenCTM().a * (isOv ? st.calib.ppmm : 1);
      const thr = Math.max(cal * 0.75, 16 / screenPerMm);
      let best = null, bd = Infinity;
      st.hits.forEach((h, i) => { const d = Math.hypot(h.x - p.x, h.y - p.y); if (d < bd) { bd = d; best = i; } });
      return bd <= thr ? best : null;
    };
    svg.addEventListener("pointerdown", e => {
      if (st.mode === "view") return;
      e.preventDefault();
      const p = pt(e);
      if (st.mode === "add") {
        let i = nearest(p);
        if (i == null) { st.hits.push({x: p.x, y: p.y, source: "manual"}); i = st.hits.length - 1; changed(); }
        st.sel = i; st.drag = {kind: "hit", i};
      } else if (st.mode === "del") {
        const i = nearest(p);
        if (i != null) { st.hits.splice(i, 1); st.sel = null; changed(); }
        return;
      } else if (st.mode === "center" && isOv) {
        recalib(c => { c.cx = p.px; c.cy = p.py; });
        st.drag = {kind: "center"};
      }
      try { svg.setPointerCapture(e.pointerId); } catch {}
      render();
    });
    svg.addEventListener("pointermove", e => {
      if (!st.drag) return;
      const p = pt(e);
      if (st.drag.kind === "hit") { const h = st.hits[st.drag.i]; h.x = p.x; h.y = p.y; h.source = "manual"; changed(); }
      else if (st.drag.kind === "center") recalib(c => { c.cx = p.px; c.cy = p.py; });
    });
    const end = () => { st.drag = null; };
    svg.addEventListener("pointerup", end); svg.addEventListener("pointercancel", end);
  }

  document.querySelectorAll("[data-tab]").forEach(b => b.addEventListener("click", () => { st.tab = b.dataset.tab; stage.innerHTML = ""; render(); }));
  document.querySelectorAll("[data-mode]").forEach(b => b.addEventListener("click", () => { st.mode = b.dataset.mode; render(); }));
  document.getElementById("sc_minus").addEventListener("click", () => recalib(c => c.ppmm *= 0.99));
  document.getElementById("sc_plus").addEventListener("click", () => recalib(c => c.ppmm *= 1.01));
  document.getElementById("zoom").addEventListener("click", e => { st.zoom = st.zoom >= 3 ? 1 : st.zoom + 1; e.target.textContent = `🔍 ${st.zoom}×`; render(); });
  document.getElementById("shots").addEventListener("click", e => {
    const b = e.target.closest("[data-rm]"); if (!b) return;
    st.hits.splice(+b.dataset.rm, 1); st.sel = null; changed();
  });
  const patchNum = async (field, el, int) => {
    const v = el.value.trim() === "" ? null : (int ? parseInt(el.value, 10) : parseFloat(el.value));
    if (v !== null && (!isFinite(v) || v < 0)) { toast("Bitte eine gültige Zahl eingeben"); return; }
    try { await api(`/api/series/${id}`, {method: "PATCH", json: {[field]: v}}); toast(v === null ? "Automatischer Wert aktiv" : "Gespeichert"); render(); }
    catch (err) { toast(err.message); }
  };
  document.getElementById("mt_save").addEventListener("click", () => patchNum("manual_total", document.getElementById("mt")));
  document.getElementById("ms_save").addEventListener("click", () => patchNum("manual_shots", document.getElementById("ms"), true));
  document.getElementById("sdel").addEventListener("click", async () => {
    if (!confirm("Serie löschen?")) return;
    st.dirty = false; await api(`/api/series/${id}`, {method: "DELETE"}); location.hash = `#/training/${tr.id}`;
  });
  const rd = document.getElementById("redetect");
  if (rd) rd.addEventListener("click", async () => {
    if (!confirm("Automatische Erkennung erneut ausführen? Manuelle Treffer-Änderungen gehen verloren.")) return;
    st.dirty = false; rd.disabled = true; setStat("Werte aus …");
    await api(`/api/series/${id}/redetect`, {method: "POST"}); viewSeries(id);
  });
  render();
}

// ------------------------------------------------------------ Einstellungen
async function viewSettings() {
  const toks = await api("/api/tokens");
  $view.innerHTML = `<h1>Einstellungen</h1>
  <div class="card"><h2>Konto</h2><p>${esc(ME.name || "")} ${ME.email ? `<span class="muted">(${esc(ME.email)})</span>` : ""}</p>
    ${ME.auth_mode === "oidc" ? `<a class="btn" href="/auth/logout">Abmelden</a>` : `<p class="muted small">Anmeldemodus: ${esc(ME.auth_mode)}</p>`}</div>
  <div class="card"><h2>API-Tokens (für eigene App / Skripte)</h2>
    <p class="muted small">Tokens werden als <code>Authorization: Bearer &lt;token&gt;</code> gesendet. Dokumentation: <a href="/api/docs" target="_blank" rel="noopener">/api/docs</a></p>
    <div class="row" style="flex-wrap:nowrap"><input id="tname" placeholder="Name, z. B. Handy-App" maxlength="80"><button class="pri" type="button" id="tnew">Erstellen</button></div>
    <div id="tout"></div>
    <ul class="list" style="margin-top:.8rem">${toks.map(k => `<li class="row between" style="padding:.5rem 0"><span>${esc(k.name)}<br><span class="muted small">erstellt ${esc(k.created_at)} · zuletzt genutzt ${esc(k.last_used || "nie")}</span></span><button class="danger" type="button" data-tdel="${k.id}">Widerrufen</button></li>`).join("") || `<li class="muted" style="padding:.5rem 0">Keine Tokens</li>`}</ul></div>`;
  document.getElementById("tnew").addEventListener("click", async () => {
    const r = await api("/api/tokens", {method: "POST", json: {name: document.getElementById("tname").value || "App"}});
    document.getElementById("tout").innerHTML = `<p class="small"><strong>Nur jetzt sichtbar – bitte kopieren:</strong></p><code class="tok">${esc(r.token)}</code><button type="button" id="treload" style="margin-top:.5rem">Fertig</button>`;
    document.getElementById("treload").addEventListener("click", viewSettings);
  });
  document.querySelectorAll("[data-tdel]").forEach(b => b.addEventListener("click", async () => {
    if (!confirm("Token widerrufen?")) return;
    await api(`/api/tokens/${b.dataset.tdel}`, {method: "DELETE"}); viewSettings();
  }));
}

// ------------------------------------------------------------ Start
(async () => {
  try {
    (await fetch("/api/targets").then(r => r.json())).forEach(t => TARGETS[t.key] = t);
    ME = await api("/api/me");
  } catch (e) { if (e.message !== "401") $view.innerHTML = `<div class="card">Server nicht erreichbar.</div>`; return; }
  route();
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
})();
