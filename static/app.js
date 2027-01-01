"use strict";
/* VisioX – Single-Page-App ohne Build-Schritt (Vanilla JS) */
const $view = document.getElementById("view");
const TARGETS = {};
let ME = null, AUTH = null, cleanup = null;

// ============================================================ Helfer
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
const fmt = (v, d = 1) => v == null || !isFinite(v) ? "–" : Number(v).toLocaleString("de-DE", {minimumFractionDigits: d, maximumFractionDigits: d});
const fmtDate = d => { if (!d) return "–"; const x = new Date(d.slice(0, 10) + "T00:00:00"); return isNaN(x) ? d : x.toLocaleDateString("de-DE"); };
const catName = c => ({KW: "Kurzwaffe", LW: "Langwaffe"}[c] || "–");
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const val = id => { const e = document.getElementById(id); return e ? e.value.trim() : ""; };
const numOrNull = v => { const n = parseFloat(String(v).replace(",", ".")); return isFinite(n) ? n : null; };
const strOrNull = v => (v === "" || v == null) ? null : v;
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), 2800); }
function hashQuery() { const i = location.hash.indexOf("?"); return new URLSearchParams(i >= 0 ? location.hash.slice(i + 1) : ""); }
function qs(obj) { const p = new URLSearchParams(); for (const [k, v] of Object.entries(obj)) if (v !== "" && v != null) p.set(k, v); const s = p.toString(); return s ? "?" + s : ""; }

async function api(path, opts = {}) {
  const o = {credentials: "same-origin", headers: {}, ...opts};
  if ("json" in o) { o.body = JSON.stringify(o.json); o.headers["Content-Type"] = "application/json"; delete o.json; }
  const r = await fetch(path, o);
  if (r.status === 401 && !path.startsWith("/api/auth/")) { ME = null; showLogin(); throw new Error("401"); }
  if (!r.ok) {
    let d; try { d = (await r.json()).detail; } catch {}
    if (r.status === 403 && d === "PASSWORD_CHANGE_REQUIRED") { showForcedPassword(); throw new Error("401"); }
    if (r.status === 403 && d === "MFA_SETUP_REQUIRED") { showForcedMfa(); throw new Error("401"); }
    if (Array.isArray(d)) d = "Eingabe ungültig: " + d.map(x => x.loc?.slice(-1)[0]).join(", ");
    throw new Error(typeof d === "string" ? d : ("Fehler " + r.status));
  }
  return r.status === 204 ? null : r.json();
}
/* Button während einer Aktion sperren und Fehler als Toast zeigen */
function action(btn, fn) {
  btn.addEventListener("click", async e => {
    e.preventDefault(); if (btn.disabled) return; btn.disabled = true;
    try { await fn(e); } catch (err) { if (err.message !== "401") toast(err.message); } finally { btn.disabled = false; }
  });
}

// ============================================================ Farbschema
const THEMES = ["auto", "light", "dark"];
function applyTheme(t) {
  if (t === "light" || t === "dark") document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
  localStorage.setItem("vx_theme", t);
  $("#themeBtn").textContent = {auto: "◐ Auto", light: "☀ Hell", dark: "☾ Dunkel"}[t];
}
$("#themeBtn").addEventListener("click", () => {
  const cur = localStorage.getItem("vx_theme") || "auto";
  applyTheme(THEMES[(THEMES.indexOf(cur) + 1) % 3]);
});
applyTheme(localStorage.getItem("vx_theme") || "auto");

// ============================================================ Navigation
function renderNav() {
  const nav = $("#nav");
  if (!ME) { nav.innerHTML = ""; return; }
  const items = [["#/", "Dashboard"], ["#/results", "Ergebnisse"], ["#/weapons", "Waffen"], ["#/ammo", "Munition"], ["#/settings", "Konto"]];
  if (ME.is_admin && ME.auth_mode === "app") items.push(["#/admin/users", "Benutzer"]);
  const h = location.hash || "#/";
  nav.innerHTML = items.map(([href, label]) => {
    const act = href === "#/" ? (h === "#/" || h === "" || h === "#") : h.startsWith(href) ||
      (href === "#/results" && /^#\/(training|series)/.test(h)) || (href === "#/weapons" && h.startsWith("#/weapon/")) ||
      (href === "#/ammo" && h.startsWith("#/ammo/"));
    return `<a href="${href}" class="${act ? "act" : ""}">${label}</a>`;
  }).join("");
}

// ============================================================ Anmeldung
function authShell(inner) {
  renderNav();
  $view.innerHTML = `<div class="auth"><div class="logo"><img src="/icon.svg" width="64" height="64" alt=""><h1>VisioX</h1></div><div class="card">${inner}</div></div>`;
}
async function showLogin() {
  if (cleanup) { cleanup = null; }
  try { AUTH = await api("/api/auth/status"); } catch { AUTH = {local: false, oidc: false}; }
  if (AUTH.setup_required) return showSetup();
  authShell(`<h2>Anmelden</h2>
    ${AUTH.local ? `<form id="lf"><div style="margin-bottom:.7rem"><label for="lu">Benutzername</label><input id="lu" autocomplete="username" required></div>
      <div style="margin-bottom:.9rem"><label for="lp">Passwort</label><input id="lp" type="password" autocomplete="current-password" required></div>
      <button class="pri" type="submit" style="width:100%;justify-content:center">Anmelden</button></form>` : ""}
    ${AUTH.oidc ? `${AUTH.local ? `<p class="muted small" style="text-align:center;margin:.9rem 0">oder</p>` : ""}<a class="btn" style="width:100%;justify-content:center" href="/auth/login">${esc(AUTH.oidc_button)}</a>` : ""}
    ${!AUTH.local && !AUTH.oidc ? `<p class="muted">Keine Anmeldemethode konfiguriert.</p>` : ""}`);
  const f = $("#lf");
  if (f) f.addEventListener("submit", async e => {
    e.preventDefault();
    try {
      const r = await api("/api/auth/login", {method: "POST", json: {username: val("lu"), password: $("#lp").value}});
      if (r.mfa_required) showMfaLogin(); else boot();
    } catch (err) { toast(err.message); }
  });
  $("#lu")?.focus();
}
function showMfaLogin() {
  authShell(`<h2>Zwei-Faktor-Bestätigung</h2><p class="muted small">Code aus der Authenticator-App oder einen Wiederherstellungscode eingeben.</p>
    <form id="mf"><input id="mc" inputmode="numeric" autocomplete="one-time-code" placeholder="123456" required>
    <button class="pri" type="submit" style="width:100%;justify-content:center;margin-top:.8rem">Bestätigen</button></form>
    <p style="text-align:center"><a href="#/" id="mback" class="small">Zurück zur Anmeldung</a></p>`);
  $("#mc").focus();
  $("#mback").addEventListener("click", e => { e.preventDefault(); showLogin(); });
  $("#mf").addEventListener("submit", async e => {
    e.preventDefault();
    try { await api("/api/auth/mfa", {method: "POST", json: {code: val("mc")}}); boot(); }
    catch (err) { toast(err.message); if (/abgelaufen/.test(err.message)) showLogin(); }
  });
}
function showSetup() {
  authShell(`<h2>Ersteinrichtung</h2><p class="muted small">Lege das erste Administrator-Konto an.</p>
    <form id="sf" class="form" style="grid-template-columns:1fr">
      <div><label for="su">Benutzername</label><input id="su" required minlength="3" autocomplete="username"></div>
      <div><label for="sn">Anzeigename</label><input id="sn"></div>
      <div><label for="se">E-Mail (optional)</label><input id="se" type="email"></div>
      <div><label for="sp">Passwort</label><input id="sp" type="password" required autocomplete="new-password">
        <p class="muted small">Mind. 10 Zeichen, Groß-/Kleinbuchstaben und eine Ziffer.</p></div>
      <button class="pri" type="submit">Konto anlegen</button></form>`);
  $("#sf").addEventListener("submit", async e => {
    e.preventDefault();
    try { await api("/api/auth/setup", {method: "POST", json: {username: val("su"), name: strOrNull(val("sn")), email: strOrNull(val("se")), password: $("#sp").value}}); boot(); }
    catch (err) { toast(err.message); }
  });
}
function showForcedPassword() {
  authShell(`<h2>Neues Passwort festlegen</h2><p class="muted small">Bitte vergib vor der weiteren Nutzung ein eigenes Passwort.</p>
    <form id="pf" class="form" style="grid-template-columns:1fr">
      <div><label for="pc">Aktuelles Passwort</label><input id="pc" type="password" required autocomplete="current-password"></div>
      <div><label for="pn">Neues Passwort</label><input id="pn" type="password" required autocomplete="new-password"></div>
      <div><label for="pn2">Neues Passwort wiederholen</label><input id="pn2" type="password" required autocomplete="new-password"></div>
      <button class="pri" type="submit">Speichern</button></form>`);
  $("#pf").addEventListener("submit", async e => {
    e.preventDefault();
    if ($("#pn").value !== $("#pn2").value) return toast("Die Passwörter stimmen nicht überein");
    try { await api("/api/account/password", {method: "POST", json: {current: $("#pc").value, new: $("#pn").value}}); toast("Passwort geändert"); boot(); }
    catch (err) { toast(err.message); }
  });
}
async function showForcedMfa() {
  authShell(`<h2>Zwei-Faktor-Authentifizierung einrichten</h2><p class="muted small">Auf diesem Server ist MFA verpflichtend.</p><div id="mfabox"></div>`);
  mfaSetupFlow($("#mfabox"), () => boot());
}
/* Einrichtungsablauf: QR-Code -> Code bestätigen -> Wiederherstellungscodes */
async function mfaSetupFlow(box, done) {
  const s = await api("/api/account/mfa/setup", {method: "POST"});
  box.innerHTML = `<ol class="small" style="padding-left:1.1rem"><li>Authenticator-App öffnen (z. B. Microsoft Authenticator, Google Authenticator, 2FAS, Aegis).</li>
    <li>QR-Code scannen oder Schlüssel manuell eingeben.</li><li>Angezeigten 6-stelligen Code eingeben.</li></ol>
    <div class="qr">${s.qr_svg}</div><p class="small">Schlüssel: <code>${esc(s.secret.replace(/(.{4})/g, "$1 ").trim())}</code></p>
    <div class="row" style="flex-wrap:nowrap"><input id="mfacode" inputmode="numeric" placeholder="123456" autocomplete="one-time-code"><button class="pri" type="button" id="mfaok">Aktivieren</button></div>`;
  action($("#mfaok", box), async () => {
    const r = await api("/api/account/mfa/enable", {method: "POST", json: {code: $("#mfacode", box).value}});
    showRecoveryCodes(box, r.recovery_codes, done);
  });
}
function showRecoveryCodes(box, codes, done) {
  box.innerHTML = `<p><strong>Wiederherstellungscodes</strong> – jeder Code funktioniert genau einmal, falls das Handy verloren geht. Bitte sicher aufbewahren, sie werden nur jetzt angezeigt.</p>
    <div class="codes">${codes.map(c => `<span>${esc(c)}</span>`).join("")}</div>
    <div class="row" style="margin-top:.8rem"><button type="button" id="rcopy">Kopieren</button><button type="button" class="pri" id="rdone">Gespeichert – weiter</button></div>`;
  $("#rcopy", box).addEventListener("click", () => navigator.clipboard?.writeText(codes.join("\n")).then(() => toast("Kopiert")));
  $("#rdone", box).addEventListener("click", done);
}
async function logout() {
  if (ME?.source === "oidc") { location.href = "/auth/logout"; return; }
  await api("/api/auth/logout", {method: "POST"});
  ME = null; location.hash = "#/"; showLogin();
}

// ============================================================ Wertung & Scheibe
const ringR = (t, n) => (t.ring1_d - (n - 1) * t.step_d) / 2;
function scoreHit(t, x, y, cal) {
  cal = cal || t.caliber;
  const d = Math.hypot(x, y), s = t.step_d / 2;
  const v = 1 + (t.ring1_d / 2 + cal / 2 - d) / s;
  if (v < 1) return {ring: 0, decimal: 0, inner: false, dist: d};
  return {ring: Math.min(10, Math.floor(v + 1e-9)), decimal: Math.min(10.9, Math.floor(v * 10 + 1e-9) / 10), inner: (d - cal / 2) <= t.inner_r, dist: d};
}
function groupStats(hits) {
  if (!hits.length) return null;
  const n = hits.length, mx = hits.reduce((a, h) => a + h.x, 0) / n, my = hits.reduce((a, h) => a + h.y, 0) / n;
  let sp = 0;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) sp = Math.max(sp, Math.hypot(hits[i].x - hits[j].x, hits[i].y - hits[j].y));
  return {mx, my, spread: sp};
}
function ringsSVG(t, overlay) {
  const r1 = t.ring1_d / 2, br = t.black_d / 2;
  let s = "";
  if (overlay) {
    const ns = 'vector-effect="non-scaling-stroke"';
    for (let n = 1; n <= 10; n++) { const r = ringR(t, n); if (r > 0) s += `<circle r="${r}" fill="none" stroke="#00e5ff" stroke-opacity=".75" stroke-width="1.2" ${ns}/>`; }
    s += `<circle r="${br}" fill="none" stroke="#ffd166" stroke-width="2" stroke-dasharray="6 4" ${ns}/>`;
    s += `<g stroke="#00e5ff" stroke-width="1.2"><line x1="${-t.step_d}" x2="${t.step_d}" y1="0" y2="0" ${ns}/><line y1="${-t.step_d}" y2="${t.step_d}" x1="0" x2="0" ${ns}/></g>`;
    return s;
  }
  const lw = t.step_d * 0.012;
  s += `<circle r="${r1}" fill="#fff" stroke="#000" stroke-width="${lw}"/><circle r="${br}" fill="#111"/>`;
  for (let n = 2; n <= 10; n++) { const r = ringR(t, n); if (r > 0) s += `<circle r="${r}" fill="none" stroke="${r < br - 1e-6 ? "#fff" : "#000"}" stroke-width="${lw}"/>`; }
  if (t.inner_r > 0) s += `<circle r="${t.inner_r}" fill="none" stroke="#fff" stroke-width="${lw}"/>`;
  const fs = t.step_d * 0.28;
  for (const n of t.numbers) {
    const rm = (ringR(t, n) + ringR(t, n + 1)) / 2, c = rm < br ? "#fff" : "#000";
    for (const [x, y] of [[rm, 0], [-rm, 0], [0, rm], [0, -rm]]) s += `<text x="${x}" y="${y}" font-size="${fs}" fill="${c}" text-anchor="middle" dominant-baseline="central">${n}</text>`;
  }
  return s;
}
function hitsSVG(t, hits, cal, overlay, selected) {
  cal = cal || t.caliber;
  let s = "";
  hits.forEach((h, i) => {
    const sel = i === selected;
    if (overlay) {
      s += `<circle cx="${h.x}" cy="${h.y}" r="${cal / 2}" fill="${sel ? "rgba(255,209,102,.35)" : "rgba(230,57,70,.18)"}" stroke="${sel ? "#ffd166" : "#e63946"}" stroke-width="2" vector-effect="non-scaling-stroke"/>`;
      s += `<text x="${h.x + cal * 0.7}" y="${h.y - cal * 0.7}" font-size="${cal * 0.9}" fill="#ffd166" stroke="#000" stroke-width="${cal * 0.08}" paint-order="stroke" font-weight="bold">${i + 1}</text>`;
    } else {
      s += `<circle cx="${h.x}" cy="${h.y}" r="${cal / 2}" fill="${sel ? "#ffb703" : "#e63946"}" fill-opacity=".88" stroke="#fff" stroke-width="${cal * 0.06}"/>`;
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

// ============================================================ Diagramme (SVG, folgen dem Farbschema)
function lineChart(points, opts = {}) {
  const pts = points.filter(p => p.value != null);
  if (pts.length < 2) return `<p class="muted small">Für ein Diagramm werden mindestens 2 Werte benötigt.</p>`;
  const W = 640, H = opts.h || 220, P = 34;
  const ys = pts.map(p => p.value), mn = Math.min(...ys), mx = Math.max(...ys);
  const lo = Math.floor((mn - 0.2) * 5) / 5, hi = Math.ceil((mx + 0.2) * 5) / 5;
  const X = i => P + i * (W - 2 * P) / (pts.length - 1), Y = v => H - P - (v - lo) / ((hi - lo) || 1) * (H - 2 * P);
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.label || "Verlauf")}">`;
  for (let k = 0; k <= 4; k++) { const v = lo + (hi - lo) * k / 4; s += `<line x1="${P}" x2="${W - P}" y1="${Y(v)}" y2="${Y(v)}" stroke="currentColor" stroke-opacity=".12"/><text x="2" y="${Y(v) + 4}" font-size="11" fill="currentColor" opacity=".6">${fmt(v, 1)}</text>`; }
  // gleitender Durchschnitt (5)
  if (pts.length >= 5) {
    const ma = pts.map((_, i) => { const w = pts.slice(Math.max(0, i - 4), i + 1); return w.reduce((a, p) => a + p.value, 0) / w.length; });
    s += `<polyline points="${ma.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(" ")}" fill="none" stroke="#2a9d8f" stroke-width="2" stroke-dasharray="5 4"/>`;
  }
  s += `<polyline points="${pts.map((p, i) => `${X(i).toFixed(1)},${Y(p.value).toFixed(1)}`).join(" ")}" fill="none" stroke="#e63946" stroke-width="2.5"/>`;
  pts.forEach((p, i) => s += `${p.href ? `<a href="${p.href}">` : ""}<circle cx="${X(i)}" cy="${Y(p.value)}" r="4.5" fill="#e63946"><title>${esc(p.label)}: ${fmt(p.value, 2)}</title></circle>${p.href ? "</a>" : ""}`);
  s += `<text x="${P}" y="${H - 8}" font-size="11" fill="currentColor" opacity=".6">${esc(pts[0].label)}</text><text x="${W - P}" y="${H - 8}" font-size="11" text-anchor="end" fill="currentColor" opacity=".6">${esc(pts[pts.length - 1].label)}</text></svg>`;
  if (pts.length >= 5) s += `<p class="muted small" style="margin:.2rem 0 0"><span style="color:#e63946">━</span> Einzelwert &nbsp; <span style="color:#2a9d8f">╌</span> gleitender Ø (5)</p>`;
  return s;
}
function barChart(items, opts = {}) {
  if (!items.length || items.every(i => !i.value)) return `<p class="muted small">Noch keine Daten.</p>`;
  const W = 640, H = opts.h || 200, P = 26, top = 16;
  const mx = Math.max(...items.map(i => i.value || 0)) || 1;
  const bw = (W - 2 * P) / items.length;
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.label || "Balkendiagramm")}">`;
  const every = Math.ceil(items.length / 12);
  items.forEach((it, i) => {
    const h = (it.value || 0) / mx * (H - P - top - 6), x = P + i * bw + bw * 0.15, y = H - P - h;
    s += `<rect x="${x}" y="${y}" width="${bw * 0.7}" height="${h}" rx="3" style="fill:${it.color || "var(--bar)"}"><title>${esc(it.title || it.label)}: ${it.value}</title></rect>`;
    if (it.value) s += `<text x="${x + bw * 0.35}" y="${y - 4}" font-size="11" text-anchor="middle" fill="currentColor">${opts.fmt ? opts.fmt(it.value) : it.value}</text>`;
    if (i % every === 0) s += `<text x="${x + bw * 0.35}" y="${H - 8}" font-size="11" text-anchor="middle" fill="currentColor" opacity=".7">${esc(it.label)}</text>`;
  });
  return s + `</svg>`;
}
function hbars(items, opts = {}) {
  if (!items.length) return `<p class="muted small">Noch keine Daten.</p>`;
  const mx = opts.max || Math.max(...items.map(i => i.value || 0)) || 1;
  return items.map(i => `<div class="hbar"><span title="${esc(i.label)}" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${i.href ? `<a href="${i.href}">${esc(i.label)}</a>` : esc(i.label)}</span>
    <span class="track"><span class="fill" style="display:block;width:${Math.max(2, (i.value || 0) / mx * 100)}%"></span></span><span class="small">${esc(i.text)}</span></div>`).join("");
}

// ============================================================ Filter (Ergebnisse & Dashboard)
let FILTER_OPTS = null;
async function filterOptions(force) { if (!FILTER_OPTS || force) FILTER_OPTS = await api("/api/trainings/filters"); return FILTER_OPTS; }
async function filterBar(el, values, onChange, withPeriod = true) {
  const o = await filterOptions(true);
  const opt = (v, label, cur) => `<option value="${esc(v)}" ${String(cur ?? "") === String(v) ? "selected" : ""}>${esc(label)}</option>`;
  el.innerHTML = `<div class="filters">
    ${withPeriod ? `<div><label for="f_days">Zeitraum</label><select id="f_days">${opt("", "Gesamt", values.days)}${opt(30, "30 Tage", values.days)}${opt(90, "90 Tage", values.days)}${opt(180, "6 Monate", values.days)}${opt(365, "12 Monate", values.days)}</select></div>` : ""}
    <div><label for="f_weapon">Waffe</label><select id="f_weapon">${opt("", "Alle", values.weapon_id)}${o.weapons.map(w => opt(w.id, w.name, values.weapon_id)).join("")}</select></div>
    <div><label for="f_cat">KW / LW</label><select id="f_cat">${opt("", "Alle", values.category)}${opt("KW", "Kurzwaffe", values.category)}${opt("LW", "Langwaffe", values.category)}</select></div>
    <div><label for="f_dist">Distanz</label><select id="f_dist">${opt("", "Alle", values.distance)}${o.distances.map(d => opt(d, fmt(d, 0) + " m", values.distance)).join("")}</select></div>
    <div><label for="f_ammo">Munition</label><select id="f_ammo">${opt("", "Alle", values.ammo_id)}${o.ammo.map(a => opt(a.id, a.name + (a.caliber ? ` (${a.caliber})` : ""), values.ammo_id)).join("")}</select></div>
    <div><label for="f_target">Scheibe</label><select id="f_target">${opt("", "Alle", values.target_type)}${Object.values(TARGETS).map(t => opt(t.key, t.name, values.target_type)).join("")}</select></div>
    <div><button type="button" id="f_reset" class="sm">Filter zurücksetzen</button></div></div>`;
  const read = () => ({days: withPeriod ? val("f_days") : "", weapon_id: val("f_weapon"), category: val("f_cat"), distance: val("f_dist"), ammo_id: val("f_ammo"), target_type: val("f_target")});
  $$("select", el).forEach(s => s.addEventListener("change", () => onChange(read())));
  $("#f_reset", el).addEventListener("click", () => onChange({}));
}

// ============================================================ Router
const routes = [
  [/^#?\/?$/, viewDashboard],
  [/^#\/results/, viewResults],
  [/^#\/training\/new/, () => viewTrainingForm(null)],
  [/^#\/training\/(\d+)\/edit$/, m => viewTrainingForm(+m[1])],
  [/^#\/training\/(\d+)$/, m => viewTraining(+m[1])],
  [/^#\/series\/(\d+)$/, m => viewSeries(+m[1])],
  [/^#\/weapons$/, viewWeapons],
  [/^#\/weapon\/new$/, () => viewWeaponForm(null)],
  [/^#\/weapon\/(\d+)\/edit$/, m => viewWeaponForm(+m[1])],
  [/^#\/weapon\/(\d+)$/, m => viewWeapon(+m[1])],
  [/^#\/ammo$/, viewAmmoList],
  [/^#\/ammo\/new$/, () => viewAmmo(null)],
  [/^#\/ammo\/(\d+)$/, m => viewAmmo(+m[1])],
  [/^#\/settings$/, viewSettings],
  [/^#\/admin\/users$/, viewUsers],
];
async function route() {
  if (!ME) return;
  if (cleanup) { try { await cleanup(); } catch {} cleanup = null; }
  renderNav();
  const h = location.hash || "#/";
  for (const [re, fn] of routes) {
    const m = h.match(re);
    if (m) {
      try { await fn(m); } catch (e) { if (e.message !== "401") $view.innerHTML = `<div class="card">Fehler: ${esc(e.message)} <a href="#/">Zum Dashboard</a></div>`; }
      return;
    }
  }
  $view.innerHTML = `<div class="card">Seite nicht gefunden. <a href="#/">Zum Dashboard</a></div>`;
}
window.addEventListener("hashchange", () => { route(); window.scrollTo(0, 0); });

// ============================================================ Dashboard (anpassbar)
const WIDGETS = {
  kpis: {title: "Kennzahlen", size: "full"},
  trend: {title: "Leistungsverlauf (Ø Ringe pro Schuss)", size: "full"},
  monthly: {title: "Trainings pro Monat", size: "half"},
  shots_month: {title: "Schuss pro Monat", size: "half"},
  avg_month: {title: "Ø Ringe pro Schuss je Monat", size: "half"},
  weekday: {title: "Trainings nach Wochentag", size: "half"},
  rings: {title: "Ringverteilung aller Treffer", size: "half"},
  by_weapon: {title: "Leistung nach Waffe", size: "half"},
  by_distance: {title: "Leistung nach Distanz", size: "half"},
  by_category: {title: "Kurzwaffe / Langwaffe", size: "half"},
  by_target: {title: "Leistung nach Scheibe", size: "half"},
  ammo: {title: "Munitionsbestand", size: "half"},
  recent: {title: "Letzte Trainings", size: "full"},
};
const DEFAULT_LAYOUT = ["kpis", "trend", "monthly", "rings", "by_weapon", "ammo", "recent"].map(id => ({id, size: WIDGETS[id].size}));
const MONTHS = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];
const mLabel = m => MONTHS[+m.slice(5, 7) - 1] + " " + m.slice(2, 4);

function widgetBody(id, d) {
  const k = d.kpis;
  const perf = list => hbars(list.filter(x => x.shots).map(x => ({label: x.name, value: x.avg, text: `Ø ${fmt(x.avg, 2)} · ${x.trainings}×`,
    href: id === "by_weapon" && x.key ? `#/weapon/${x.key}` : null})), {max: 10.9});
  switch (id) {
    case "kpis": return `<div class="kpis">
      <div class="kpi"><div class="muted small">Trainings</div><div class="v">${k.trainings}</div></div>
      <div class="kpi"><div class="muted small">Schuss</div><div class="v">${k.shots.toLocaleString("de-DE")}</div></div>
      <div class="kpi"><div class="muted small">Ø Ringe/Schuss</div><div class="v">${fmt(k.avg_per_shot, 2)}</div></div>
      <div class="kpi"><div class="muted small">Beste Serie (Ø)</div><div class="v">${k.best_series ? `<a href="#/training/${k.best_series.training_id}">${fmt(k.best_series.avg, 2)}</a>` : "–"}</div></div>
      <div class="kpi"><div class="muted small">Innenzehner</div><div class="v">${k.inner_tens}</div></div>
      <div class="kpi"><div class="muted small">Letztes Training</div><div class="v" style="font-size:1.1rem">${k.last_training ? fmtDate(k.last_training) : "–"}</div><div class="muted small">${k.days_since_last != null ? `vor ${k.days_since_last} Tag(en)` : ""}</div></div></div>`;
    case "trend": return lineChart(d.trend.map(p => ({value: p.avg, label: fmtDate(p.date), href: `#/training/${p.id}`})), {label: "Leistungsverlauf"});
    case "monthly": return barChart(d.monthly.map(m => ({label: mLabel(m.month), value: m.trainings})), {label: "Trainings pro Monat"});
    case "shots_month": return barChart(d.monthly.map(m => ({label: mLabel(m.month), value: m.shots})), {label: "Schuss pro Monat"});
    case "avg_month": return lineChart(d.monthly.map(m => ({label: mLabel(m.month), value: m.avg})), {label: "Ø pro Monat", h: 200});
    case "weekday": return barChart(["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].map((l, i) => ({label: l, value: d.weekday[i]})), {label: "Wochentage"});
    case "rings": return barChart(d.rings.map((v, i) => ({label: String(i), value: v, color: i === 10 ? "#e63946" : null})), {label: "Ringverteilung"});
    case "by_weapon": return perf(d.by_weapon);
    case "by_distance": return perf(d.by_distance);
    case "by_category": return perf(d.by_category);
    case "by_target": return perf(d.by_target);
    case "ammo": return d.ammo.length ? `<table class="tbl">${d.ammo.map(a => `<tr><td><a href="#/ammo/${a.id}">${esc(a.name)}</a><br><span class="muted small">${esc(a.caliber || "")}</span></td>
      <td style="text-align:right"><strong>${a.stock.toLocaleString("de-DE")}</strong> ${a.low ? '<span class="badge red">niedrig</span>' : ""}</td></tr>`).join("")}</table>`
      : `<p class="muted small">Noch keine Munition angelegt. <a href="#/ammo/new">Jetzt anlegen</a></p>`;
    case "recent": return d.recent.length ? `<ul class="list">${d.recent.map(trainingItem).join("")}</ul>` : `<p class="muted small">Noch keine Trainings.</p>`;
  }
  return "";
}
function trainingItem(t) {
  return `<li><a class="item" href="#/training/${t.id}"><span><strong>${fmtDate(t.date)}</strong> · ${esc(t.weapon_name || t.target_name)}<br>
    <span class="muted small">${esc([t.target_name, t.distance ? fmt(t.distance, 0) + " m" : "", t.category ? catName(t.category) : "", t.ammo_name, t.location].filter(Boolean).join(" · "))}</span></span>
    <span style="text-align:right"><span class="big">${fmt(t.total, t.scoring === "decimal" ? 1 : 0)}</span><br>
    <span class="muted small">${t.shots} Schuss · Ø ${fmt(t.avg_per_shot, 2)}</span></span></a></li>`;
}

async function viewDashboard() {
  const saved = ME.settings?.dashboard || {};
  let layout = Array.isArray(saved.widgets) && saved.widgets.length ? saved.widgets.filter(w => WIDGETS[w.id]) : DEFAULT_LAYOUT.map(w => ({...w}));
  let filters = saved.filters || {days: 365};
  let editing = false, data = null;
  $view.innerHTML = `<div class="row between"><h1>Dashboard</h1><div class="row"><a class="btn pri" href="#/training/new">+ Neues Training</a><button type="button" id="dedit">Anpassen</button></div></div>
    <div class="card" id="dfilter"></div><div id="dadd"></div><div class="dash" id="dash"></div>`;
  const persist = async () => {
    ME.settings = {...(ME.settings || {}), dashboard: {widgets: layout, filters}};
    try { await api("/api/me/settings", {method: "PUT", json: ME.settings}); } catch (e) { if (e.message !== "401") toast(e.message); }
  };
  const draw = () => {
    const hidden = Object.keys(WIDGETS).filter(id => !layout.some(w => w.id === id));
    $("#dadd").innerHTML = editing ? `<div class="card row"><span class="muted small">Widget hinzufügen:</span>
      <select id="addsel" style="width:auto">${hidden.map(id => `<option value="${id}">${esc(WIDGETS[id].title)}</option>`).join("")}</select>
      <button type="button" id="addbtn" ${hidden.length ? "" : "disabled"}>Hinzufügen</button><button type="button" id="resetbtn" class="sm">Standard wiederherstellen</button></div>` : "";
    $("#dash").innerHTML = layout.map((w, i) => `<section class="card ${w.size === "full" ? "w-full" : ""}" data-i="${i}">
      <div class="row between"><h2>${esc(WIDGETS[w.id].title)}</h2>${editing ? `<div class="wtools">
        <button type="button" class="sm" data-act="up" aria-label="Nach oben" ${i === 0 ? "disabled" : ""}>↑</button>
        <button type="button" class="sm" data-act="down" aria-label="Nach unten" ${i === layout.length - 1 ? "disabled" : ""}>↓</button>
        <button type="button" class="sm" data-act="size" aria-label="Breite ändern">${w.size === "full" ? "½" : "⇔"}</button>
        <button type="button" class="sm danger" data-act="rm" aria-label="Entfernen">✕</button></div>` : ""}</div>
      ${data ? widgetBody(w.id, data) : '<p class="muted small">Lade …</p>'}</section>`).join("") || `<p class="muted">Keine Widgets – über „Anpassen“ hinzufügen.</p>`;
    $("#dedit").textContent = editing ? "Fertig" : "Anpassen";
    if (editing) {
      $("#addbtn")?.addEventListener("click", () => { const id = val("addsel"); if (id) { layout.push({id, size: WIDGETS[id].size}); draw(); } });
      $("#resetbtn")?.addEventListener("click", () => { layout = DEFAULT_LAYOUT.map(w => ({...w})); draw(); });
    }
  };
  $("#dash").addEventListener("click", e => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const i = +b.closest("[data-i]").dataset.i, act = b.dataset.act;
    if (act === "up" && i > 0) [layout[i - 1], layout[i]] = [layout[i], layout[i - 1]];
    if (act === "down" && i < layout.length - 1) [layout[i + 1], layout[i]] = [layout[i], layout[i + 1]];
    if (act === "size") layout[i].size = layout[i].size === "full" ? "half" : "full";
    if (act === "rm") layout.splice(i, 1);
    draw();
  });
  $("#dedit").addEventListener("click", () => { editing = !editing; if (!editing) { persist(); toast("Dashboard gespeichert"); } draw(); });
  const load = async () => { data = await api("/api/dashboard" + qs(filters)); draw(); };
  const onFilter = f => { filters = f; persist(); filterBar($("#dfilter"), filters, onFilter); load(); };
  await filterBar($("#dfilter"), filters, onFilter);
  draw();
  await load();
}

// ============================================================ Ergebnisse (Liste mit Filtern)
async function viewResults() {
  const q = hashQuery();
  const filters = Object.fromEntries(["days", "weapon_id", "category", "distance", "ammo_id", "target_type"].map(k => [k, q.get(k) || ""]));
  const trs = await api("/api/trainings" + qs(filters));
  const shots = trs.reduce((a, t) => a + t.shots, 0), total = trs.reduce((a, t) => a + t.total, 0);
  $view.innerHTML = `<div class="row between"><h1>Ergebnisse</h1><a class="btn pri" href="#/training/new${filters.weapon_id ? "?weapon_id=" + filters.weapon_id : ""}">+ Neues Training</a></div>
    <div class="card" id="rfilter"></div>
    <div class="card"><div class="row small muted" style="margin-bottom:.4rem">${trs.length} Training(s) · ${shots.toLocaleString("de-DE")} Schuss · Ø ${fmt(shots ? total / shots : null, 2)} Ringe/Schuss</div>
    <ul class="list">${trs.length ? trs.map(trainingItem).join("") : `<li class="muted" style="padding:1rem 0">Keine Ergebnisse für diese Filter.</li>`}</ul></div>`;
  await filterBar($("#rfilter"), filters, f => { location.hash = "#/results" + qs(f); });
}

// ============================================================ Training anlegen / bearbeiten
async function viewTrainingForm(id) {
  const q = hashQuery();
  const [weapons, allAmmo] = await Promise.all([api("/api/weapons"), api("/api/ammo")]);
  const tr = id ? await api(`/api/trainings/${id}`) : {date: new Date().toISOString().slice(0, 10), scoring: "ring", weapon_id: +q.get("weapon_id") || null};
  const opt = (v, label, cur) => `<option value="${esc(v)}" ${String(cur ?? "") === String(v) ? "selected" : ""}>${esc(label)}</option>`;
  $view.innerHTML = `<h1>${id ? "Training bearbeiten" : "Neues Training"}</h1>
  <form class="card" id="tf"><div class="form">
    <div><label for="f_date">Datum</label><input id="f_date" type="date" required value="${esc(tr.date)}"></div>
    <div><label for="t_weapon">Waffe (Vorlage)</label><select id="t_weapon">${opt("", "– keine –", tr.weapon_id)}${weapons.filter(w => w.active || w.id === tr.weapon_id).map(w => opt(w.id, `${w.name}${w.caliber ? " (" + w.caliber + ")" : ""}`, tr.weapon_id)).join("")}</select>
      ${weapons.length ? "" : `<p class="small muted">Tipp: Unter <a href="#/weapon/new">Waffen</a> Vorlagen anlegen.</p>`}</div>
    <div><label for="t_ammo">Munition</label><select id="t_ammo"></select><p class="small muted" id="ammo_hint"></p></div>
    <div><label for="t_cat">Kurz- / Langwaffe</label><select id="t_cat">${opt("LW", "Langwaffe (LW)", tr.category)}${opt("KW", "Kurzwaffe (KW)", tr.category)}</select></div>
    <div><label for="t_dist">Distanz in m</label><input id="t_dist" type="number" min="1" step="any" inputmode="decimal" value="${tr.distance ?? ""}"></div>
    <div><label for="t_type">Scheibe</label><select id="t_type">${Object.values(TARGETS).map(t => opt(t.key, t.name, tr.target_type || localStorage.getItem("vx_last_type") || "lg10")).join("")}</select></div>
    <div><label for="t_scoring">Wertung</label><select id="t_scoring">${opt("ring", "Ganze Ringe", tr.scoring)}${opt("decimal", "Zehntelwertung", tr.scoring)}</select></div>
    <div><label for="t_cal">Geschossdurchmesser mm (leer = Standard)</label><input id="t_cal" type="number" step="0.01" min="1" max="30" value="${tr.caliber ?? ""}"></div>
    <div><label for="t_loc">Ort / Stand</label><input id="t_loc" value="${esc(tr.location)}"></div>
    <div class="full"><label for="t_notes">Notizen</label><textarea id="t_notes" rows="3">${esc(tr.notes)}</textarea></div>
  </div>
  ${id && tr.ammo_booked ? `<p class="muted small">Hinweis: Wird die Munition geändert, werden bereits abgebuchte ${tr.ammo_booked} Schuss automatisch zurückgebucht.</p>` : ""}
  <div class="row" style="margin-top:1rem"><button class="pri" type="submit">Speichern</button><a class="btn" href="${id ? `#/training/${id}` : "#/results"}">Abbrechen</a></div></form>`;
  const wSel = $("#t_weapon"), aSel = $("#t_ammo"), typeSel = $("#t_type"), calEl = $("#t_cal");
  const fillAmmo = (cur) => {
    const w = weapons.find(x => x.id === +wSel.value);
    const list = w ? allAmmo.filter(a => w.matching_ids?.includes(a.id)) : allAmmo;
    aSel.innerHTML = opt("", "– keine –", cur) + list.map(a => opt(a.id, `${a.name}${a.caliber ? " (" + a.caliber + ")" : ""} – Bestand ${a.stock}`, cur)).join("");
    $("#ammo_hint").textContent = w ? (list.length ? `Passend zu ${w.caliber || "der Waffe"}: ${list.reduce((s, a) => s + a.stock, 0).toLocaleString("de-DE")} Schuss auf Lager` : `Keine Munition im Kaliber ${w.caliber || "?"} angelegt`) : "";
  };
  // passende Munition je Waffe einmalig laden
  await Promise.all(weapons.map(async w => { w.matching_ids = (await api(`/api/ammo?weapon_id=${w.id}`)).map(a => a.id); }));
  const ph = () => calEl.placeholder = "Standard: " + TARGETS[typeSel.value].caliber;
  typeSel.addEventListener("change", () => { ph(); if (!val("t_dist")) $("#t_dist").value = TARGETS[typeSel.value].distance; });
  wSel.addEventListener("change", () => {
    const w = weapons.find(x => x.id === +wSel.value);
    if (w) {
      $("#t_cat").value = w.category;
      if (w.default_target) typeSel.value = w.default_target;
      if (w.default_distance) $("#t_dist").value = w.default_distance;
      if (w.caliber_mm) calEl.value = w.caliber_mm;
      ph();
    }
    fillAmmo(aSel.value);
    if (w && w.matching_ids.length === 1) aSel.value = w.matching_ids[0];
  });
  fillAmmo(tr.ammo_id);
  if (!id && tr.weapon_id) wSel.dispatchEvent(new Event("change"));
  if (!id && !tr.weapon_id) { $("#t_dist").value = TARGETS[typeSel.value].distance; $("#t_cat").value = TARGETS[typeSel.value].category; }
  ph();
  $("#tf").addEventListener("submit", async e => {
    e.preventDefault();
    const body = {date: val("f_date"), weapon_id: +wSel.value || null, ammo_id: +aSel.value || null, category: val("t_cat"),
      distance: numOrNull(val("t_dist")), target_type: typeSel.value, scoring: val("t_scoring"), caliber: numOrNull(val("t_cal")),
      location: strOrNull(val("t_loc")), notes: strOrNull(val("t_notes"))};
    try {
      localStorage.setItem("vx_last_type", body.target_type);
      const r = await api(id ? `/api/trainings/${id}` : "/api/trainings", {method: id ? "PATCH" : "POST", json: body});
      location.hash = `#/training/${r.id}`;
    } catch (err) { if (err.message !== "401") toast(err.message); }
  });
}

// ============================================================ Trainingsdetail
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
  const info = [
    ["Waffe", tr.weapon_id ? `<a href="#/weapon/${tr.weapon_id}">${esc(tr.weapon_name)}</a>` : esc(tr.weapon_name || "–")],
    ["Munition", tr.ammo_id ? `<a href="#/ammo/${tr.ammo_id}">${esc(tr.ammo_name)}</a>` : "–"],
    ["Art", catName(tr.category)], ["Distanz", tr.distance ? fmt(tr.distance, 0) + " m" : "–"], ["Scheibe", esc(tr.target_name)],
    ["Wertung", tr.scoring === "decimal" ? "Zehntel" : "Ganze Ringe"], ["Ort", esc(tr.location || "–")]];
  $view.innerHTML = `
  <div class="row between"><h1>${fmtDate(tr.date)} · ${esc(tr.weapon_name || tr.target_name)}</h1>
    <div class="row"><a class="btn" href="#/training/${id}/edit">Bearbeiten</a><button class="danger" id="del" type="button">Löschen</button></div></div>
  <div class="card"><div class="kpis">
    <div class="kpi"><div class="muted small">Gesamt</div><div class="v">${fmt(tr.total, d)}</div></div>
    <div class="kpi"><div class="muted small">Schuss</div><div class="v">${tr.shots}</div></div>
    <div class="kpi"><div class="muted small">Ø pro Schuss</div><div class="v">${fmt(tr.avg_per_shot, 2)}</div></div>
    <div class="kpi"><div class="muted small">Innenzehner</div><div class="v">${tr.inner_tens}</div></div></div>
    <table class="tbl" style="margin-top:.8rem">${info.map(([k, v]) => `<tr><th style="width:35%">${k}</th><td>${v}</td></tr>`).join("")}</table>
    ${tr.notes ? `<p class="small">${esc(tr.notes)}</p>` : ""}</div>
  ${tr.ammo_id ? `<div class="card row between"><div><strong>Munitionsverbrauch</strong><br><span class="muted small">${tr.ammo_booked} Schuss abgebucht · Lagerbestand ${tr.ammo_stock ?? "–"}</span></div>
    ${tr.ammo_pending ? `<button class="pri" type="button" id="book">${tr.ammo_pending > 0 ? `${tr.ammo_pending} Schuss abbuchen` : `${-tr.ammo_pending} Schuss zurückbuchen`}</button>` : `<span class="badge ok">aktuell</span>`}</div>` : ""}
  <div class="card"><h2>Serie hinzufügen</h2>
    <div class="row">
      <label class="btn pri" style="margin:0">📷 Foto aufnehmen<input id="cam" type="file" accept="image/*" capture="environment" hidden></label>
      <label class="btn" style="margin:0">🖼️ Bild(er) wählen<input id="pick" type="file" accept="image/*" multiple hidden></label>
      <button id="manual" type="button">✏️ Ohne Foto erfassen</button>
    </div>
    <p class="muted small" id="upstat">Tipp: Scheibe formatfüllend und gerade fotografieren. Ein farbiges Blatt (z. B. grün oder rot) hinter der Scheibe verbessert die Erkennung deutlich.</p>
  </div>
  <div class="grid">${tr.series.map(s => `
    <a class="card series-card" href="#/series/${s.id}">${digitalTarget(t, s.hits, tr.caliber)}
      <div class="row between" style="margin-top:.5rem"><strong>Serie ${s.position}</strong><span class="big">${fmt(s.total, d)}</span></div>
      <div class="muted small">${s.shots} Schuss${s.overridden ? ' · <span class="badge">manuell korrigiert</span>' : ""}${s.detect_info?.warnings?.length ? ' · <span class="badge warn">prüfen</span>' : ""}</div>
    </a>`).join("")}</div>`;
  const stat = $("#upstat");
  action($("#del"), async () => {
    if (!confirm("Training inkl. aller Serien und Bilder löschen? (Bereits abgebuchte Munition bleibt abgebucht.)")) return;
    await api(`/api/trainings/${id}`, {method: "DELETE"}); location.hash = "#/results";
  });
  if ($("#book")) action($("#book"), async () => { await api(`/api/trainings/${id}/book-ammo`, {method: "POST"}); toast("Lagerbestand aktualisiert"); viewTraining(id); });
  action($("#manual"), async () => {
    const s = await api(`/api/trainings/${id}/series`, {method: "POST", body: new FormData()});
    location.hash = `#/series/${s.id}`;
  });
  const upload = async files => {
    let last = null;
    for (const [i, f] of [...files].entries()) {
      stat.textContent = `Lade hoch und werte aus … (${i + 1}/${files.length})`;
      const fd = new FormData();
      fd.append("image", await shrinkImage(f), "scheibe.jpg");
      try { last = await api(`/api/trainings/${id}/series`, {method: "POST", body: fd}); } catch (e) { if (e.message !== "401") toast(e.message); }
    }
    if (files.length === 1 && last) location.hash = `#/series/${last.id}`; else viewTraining(id);
  };
  for (const el of ["cam", "pick"]) $("#" + el).addEventListener("change", e => e.target.files.length && upload(e.target.files));
}

// ============================================================ Serien-Editor
async function viewSeries(id) {
  const s = await api(`/api/series/${id}`);
  const tr = s.training, t = TARGETS[tr.target_type], cal = tr.caliber || t.caliber;
  const dec = tr.scoring === "decimal";
  const st = {hits: s.hits.map(h => ({x: h.x, y: h.y, source: h.source})), calib: s.calib ? {...s.calib} : null,
    mode: "view", tab: s.has_image ? "photo" : "digital", zoom: 1, sel: null, dirty: false, calibDirty: false, timer: null, drag: null};
  $view.innerHTML = `
  <div class="row between"><h1><a href="#/training/${tr.id}" style="text-decoration:none" aria-label="Zurück">←</a> Serie ${s.position} · ${fmtDate(tr.date)}</h1>
    <span class="muted small" id="savestat" aria-live="polite"></span></div>
  ${s.detect_info?.warnings?.length ? `<div class="card small" style="border-color:var(--warn)">⚠️ ${s.detect_info.warnings.map(esc).join("<br>⚠️ ")}</div>` : ""}
  <div class="editor"><div>
      <div class="tabs">${s.has_image ? `<button type="button" data-tab="photo">Foto</button>` : ""}<button type="button" data-tab="digital">Digitale Scheibe</button></div>
      <div class="row" style="margin-bottom:.6rem">
        <button type="button" data-mode="view">✋ Ansehen</button><button type="button" data-mode="add">➕ Treffer</button><button type="button" data-mode="del">🗑️ Entfernen</button>
        <span class="photo-only row"><button type="button" data-mode="center">🎯 Mitte</button>
          <button type="button" id="sc_minus" aria-label="Ringe kleiner">−</button><button type="button" id="sc_plus" aria-label="Ringe größer">+</button>
          <button type="button" id="zoom">🔍 1×</button></span></div>
      <div class="stage" id="stage"></div><p class="muted small" id="hint"></p></div>
    <div>
      <div class="card">
        <div class="row between"><div><div class="muted small">Ergebnis</div><div class="big" id="total"></div></div>
          <div style="text-align:right"><div class="muted small">berechnet</div><div id="computed"></div></div></div>
        <div style="margin-top:.8rem"><label for="mt">Handkorrektur Summe (leer = automatisch)</label>
          <div class="row" style="flex-wrap:nowrap"><input id="mt" type="number" step="${dec ? "0.1" : "1"}" min="0" value="${s.manual_total ?? ""}"><button type="button" id="mt_save">OK</button></div></div>
        <div style="margin-top:.6rem"><label for="ms">Schusszahl (leer = Anzahl Treffer)</label>
          <div class="row" style="flex-wrap:nowrap"><input id="ms" type="number" step="1" min="0" value="${s.manual_shots ?? ""}"><button type="button" id="ms_save">OK</button></div></div>
        <div class="small muted" id="group" style="margin-top:.6rem"></div></div>
      <div class="card shots"><h2>Treffer</h2><table id="shots"></table></div>
      <div class="row">${s.has_image ? `<button type="button" id="redetect">🔄 Neu erkennen</button>` : ""}
        <a class="btn" href="${s.svg_url}" download="serie-${s.position}.svg">⬇️ SVG</a><button type="button" class="danger" id="sdel">Serie löschen</button></div>
    </div></div>`;
  const stage = $("#stage");
  const setStat = m => $("#savestat").textContent = m;
  const pxOf = h => ({x: st.calib.cx + h.x * st.calib.ppmm, y: st.calib.cy + h.y * st.calib.ppmm});
  function render() {
    $$("[data-tab]").forEach(b => b.classList.toggle("on", b.dataset.tab === st.tab));
    $$("[data-mode]").forEach(b => b.classList.toggle("on", b.dataset.mode === st.mode));
    $(".photo-only").style.display = st.tab === "photo" ? "" : "none";
    const touch = st.mode === "view" ? "auto" : "none";
    if (st.tab === "photo") {
      const c = st.calib;
      if (!stage.querySelector("img")) {
        stage.innerHTML = `<div class="stage-inner" id="inner"><img src="${s.image_url}" alt="Foto der Scheibe"><svg class="ov" id="ov" viewBox="0 0 ${c.w} ${c.h}" preserveAspectRatio="none"></svg></div>`;
        bindPointer($("#ov"));
      }
      $("#inner").style.width = (st.zoom * 100) + "%";
      const ov = $("#ov"); ov.style.touchAction = touch;
      ov.innerHTML = `<g transform="translate(${c.cx} ${c.cy}) scale(${c.ppmm})">${ringsSVG(t, true)}${hitsSVG(t, st.hits, cal, true, st.sel)}</g>`;
    } else {
      if (!stage.querySelector("#dg")) { stage.innerHTML = `<div class="stage-inner" style="background:#f4f1ea">${digitalTarget(t, [], cal, {id: "dg"})}</div>`; bindPointer($("#dg")); }
      const dg = $("#dg"); dg.style.touchAction = touch;
      dg.querySelector("g.hits").innerHTML = hitsSVG(t, st.hits, cal, false, st.sel);
    }
    $("#hint").textContent = {view: "Ansehen: Zum Bearbeiten oben einen Modus wählen.", add: "Tippen = neuer Treffer · vorhandenen Treffer ziehen = verschieben.",
      del: "Auf einen Treffer tippen, um ihn zu entfernen.", center: "Auf die Scheibenmitte tippen oder ziehen. Mit −/+ die Ringgröße anpassen."}[st.mode];
    const rows = st.hits.map((h, i) => ({i, h, sc: scoreHit(t, h.x, h.y, cal)}));
    const computed = Math.round(rows.reduce((a, r) => a + (dec ? r.sc.decimal : r.sc.ring), 0) * 10) / 10;
    const mt = $("#mt").value;
    $("#computed").textContent = fmt(computed, dec ? 1 : 0);
    $("#total").textContent = fmt(mt !== "" ? parseFloat(mt) : computed, dec ? 1 : 0);
    $("#shots").innerHTML = rows.length ? rows.map(r => `<tr ${r.i === st.sel ? 'style="background:rgba(255,183,3,.2)"' : ""}><td>${r.i + 1}</td>
      <td><strong>${dec ? fmt(r.sc.decimal, 1) : r.sc.ring}</strong>${r.sc.inner ? ' <span class="badge">IZ</span>' : ""}</td><td class="muted small">${r.h.source === "auto" ? "auto" : "manuell"}</td>
      <td style="text-align:right"><button type="button" class="sm" data-rm="${r.i}" aria-label="Treffer ${r.i + 1} entfernen">✕</button></td></tr>`).join("") : `<tr><td class="muted">Noch keine Treffer</td></tr>`;
    const g = groupStats(st.hits);
    $("#group").innerHTML = g ? `Trefferlage (MPI): ${fmt(Math.abs(g.mx), 1)} mm ${g.mx >= 0 ? "rechts" : "links"}, ${fmt(Math.abs(g.my), 1)} mm ${g.my >= 0 ? "tief" : "hoch"}` +
      (st.hits.length > 1 ? `<br>Streukreis (max. Abstand Mitte–Mitte): ${fmt(g.spread, 1)} mm` : "") : "";
  }
  function changed(calib = false) {
    st.dirty = true; if (calib) st.calibDirty = true;
    setStat("Änderungen …"); clearTimeout(st.timer); st.timer = setTimeout(save, 900); render();
  }
  async function save() {
    clearTimeout(st.timer); if (!st.dirty) return;
    st.dirty = false; setStat("Speichere …");
    try {
      if (st.calibDirty) { st.calibDirty = false; await api(`/api/series/${id}`, {method: "PATCH", json: {calib: st.calib}}); }
      await api(`/api/series/${id}/hits`, {method: "PUT", json: st.hits.map(h => ({x: +h.x.toFixed(2), y: +h.y.toFixed(2), source: h.source}))});
      setStat("Gespeichert ✓");
    } catch (e) { st.dirty = true; setStat("Speichern fehlgeschlagen – " + e.message); }
  }
  cleanup = save;
  function recalib(fn) {
    const px = st.hits.map(pxOf); fn(st.calib);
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
      const thr = Math.max(cal * 0.75, 16 / (svg.getScreenCTM().a * (isOv ? st.calib.ppmm : 1)));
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
        const i = nearest(p); if (i != null) { st.hits.splice(i, 1); st.sel = null; changed(); } return;
      } else if (st.mode === "center" && isOv) { recalib(c => { c.cx = p.px; c.cy = p.py; }); st.drag = {kind: "center"}; }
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
  $$("[data-tab]").forEach(b => b.addEventListener("click", () => { st.tab = b.dataset.tab; stage.innerHTML = ""; render(); }));
  $$("[data-mode]").forEach(b => b.addEventListener("click", () => { st.mode = b.dataset.mode; render(); }));
  $("#sc_minus").addEventListener("click", () => recalib(c => c.ppmm *= 0.99));
  $("#sc_plus").addEventListener("click", () => recalib(c => c.ppmm *= 1.01));
  $("#zoom").addEventListener("click", e => { st.zoom = st.zoom >= 3 ? 1 : st.zoom + 1; e.currentTarget.textContent = `🔍 ${st.zoom}×`; render(); });
  $("#shots").addEventListener("click", e => { const b = e.target.closest("[data-rm]"); if (!b) return; st.hits.splice(+b.dataset.rm, 1); st.sel = null; changed(); });
  const patchNum = async (field, el, int) => {
    const v = el.value.trim() === "" ? null : (int ? parseInt(el.value, 10) : parseFloat(el.value));
    if (v !== null && (!isFinite(v) || v < 0)) return toast("Bitte eine gültige Zahl eingeben");
    await api(`/api/series/${id}`, {method: "PATCH", json: {[field]: v}}); toast(v === null ? "Automatischer Wert aktiv" : "Gespeichert"); render();
  };
  action($("#mt_save"), () => patchNum("manual_total", $("#mt")));
  action($("#ms_save"), () => patchNum("manual_shots", $("#ms"), true));
  action($("#sdel"), async () => { if (!confirm("Serie löschen?")) return; st.dirty = false; await api(`/api/series/${id}`, {method: "DELETE"}); location.hash = `#/training/${tr.id}`; });
  if ($("#redetect")) action($("#redetect"), async () => {
    if (!confirm("Automatische Erkennung erneut ausführen? Manuelle Treffer-Änderungen gehen verloren.")) return;
    st.dirty = false; setStat("Werte aus …"); await api(`/api/series/${id}/redetect`, {method: "POST"}); viewSeries(id);
  });
  render();
}

// ============================================================ Waffen
async function viewWeapons() {
  const ws = await api("/api/weapons");
  $view.innerHTML = `<div class="row between"><h1>Waffen</h1><a class="btn pri" href="#/weapon/new">+ Waffe anlegen</a></div>
    ${ws.length ? `<div class="grid">${ws.map(w => `<a class="card series-card" href="#/weapon/${w.id}" style="${w.active ? "" : "opacity:.6"}">
      <div class="row between"><strong>${esc(w.name)}</strong><span class="badge">${w.category}</span></div>
      <div class="muted small">${esc([w.manufacturer, w.model].filter(Boolean).join(" ") || "–")}</div>
      <table class="tbl small" style="margin-top:.5rem"><tr><th>Kaliber</th><td>${esc(w.caliber || "–")}</td></tr>
        <tr><th>Munition auf Lager</th><td><strong>${w.ammo_stock.toLocaleString("de-DE")}</strong></td></tr>
        <tr><th>Trainings</th><td>${w.trainings}${w.last_used ? ` · zuletzt ${fmtDate(w.last_used)}` : ""}</td></tr></table>
      ${w.active ? "" : '<span class="badge">ausgemustert</span>'}</a>`).join("")}</div>`
      : `<div class="card muted">Noch keine Waffen angelegt. Waffen dienen als Vorlage beim Erfassen von Trainings und zeigen passende Munition an.</div>`}`;
}

async function viewWeapon(id) {
  const [w, d] = await Promise.all([api(`/api/weapons/${id}`), api(`/api/dashboard?weapon_id=${id}`)]);
  $view.innerHTML = `<div class="row between"><h1><a href="#/weapons" style="text-decoration:none" aria-label="Zurück">←</a> ${esc(w.name)}</h1>
      <div class="row"><a class="btn pri" href="#/training/new?weapon_id=${id}">+ Training</a><a class="btn" href="#/weapon/${id}/edit">Bearbeiten</a></div></div>
    <div class="dash">
      <section class="card"><h2>Stammdaten</h2><table class="tbl">
        <tr><th>Art</th><td>${catName(w.category)} (${w.category})</td></tr>
        <tr><th>Hersteller / Modell</th><td>${esc([w.manufacturer, w.model].filter(Boolean).join(" ") || "–")}</td></tr>
        <tr><th>Kaliber</th><td>${esc(w.caliber || "–")}${w.caliber_mm ? ` · ${fmt(w.caliber_mm, 2)} mm` : ""}</td></tr>
        <tr><th>Standard-Scheibe</th><td>${esc(w.target_name || "–")}</td></tr>
        <tr><th>Standard-Distanz</th><td>${w.default_distance ? fmt(w.default_distance, 0) + " m" : "–"}</td></tr>
        <tr><th>Seriennummer</th><td>${esc(w.serial || "–")}</td></tr>
        <tr><th>Status</th><td>${w.active ? "aktiv" : "ausgemustert"}</td></tr></table>${w.notes ? `<p class="small">${esc(w.notes)}</p>` : ""}</section>
      <section class="card"><h2>Passende Munition auf Lager</h2>
        ${w.caliber ? (w.matching_ammo.length ? `<table class="tbl">${w.matching_ammo.map(a => `<tr><td><a href="#/ammo/${a.id}">${esc(a.name)}</a><br><span class="muted small">${esc([a.manufacturer, a.caliber, a.bullet].filter(Boolean).join(" · "))}</span></td>
          <td style="text-align:right"><strong>${a.stock.toLocaleString("de-DE")}</strong> ${a.low ? '<span class="badge red">niedrig</span>' : ""}</td></tr>`).join("")}
          <tr><th>Summe</th><td style="text-align:right"><strong>${w.ammo_stock.toLocaleString("de-DE")}</strong></td></tr></table>`
          : `<p class="muted small">Keine Munition im Kaliber „${esc(w.caliber)}“ angelegt. <a href="#/ammo/new?caliber=${encodeURIComponent(w.caliber)}">Jetzt anlegen</a></p>`)
          : `<p class="muted small">Bitte bei der Waffe ein Kaliber hinterlegen, damit passende Munition angezeigt werden kann.</p>`}</section>
      <section class="card w-full"><div class="row between"><h2>Leistung mit dieser Waffe</h2><a href="#/results?weapon_id=${id}" class="small">Alle Ergebnisse anzeigen →</a></div>
        ${widgetBody("kpis", d)}<div style="margin-top:.8rem">${lineChart(d.trend.map(p => ({value: p.avg, label: fmtDate(p.date), href: `#/training/${p.id}`})))}</div></section>
    </div>`;
}

async function viewWeaponForm(id) {
  const [w, cals] = await Promise.all([id ? api(`/api/weapons/${id}`) : Promise.resolve({category: "LW", active: true}), api("/api/calibers")]);
  const opt = (v, label, cur) => `<option value="${esc(v)}" ${String(cur ?? "") === String(v) ? "selected" : ""}>${esc(label)}</option>`;
  $view.innerHTML = `<h1>${id ? "Waffe bearbeiten" : "Waffe anlegen"}</h1>
  <form class="card" id="wf"><div class="form">
    <div><label for="w_name">Bezeichnung *</label><input id="w_name" required maxlength="100" value="${esc(w.name)}" placeholder="z. B. Walther LG400"></div>
    <div><label for="w_cat">Art</label><select id="w_cat">${opt("LW", "Langwaffe (LW)", w.category)}${opt("KW", "Kurzwaffe (KW)", w.category)}</select></div>
    <div><label for="w_man">Hersteller</label><input id="w_man" value="${esc(w.manufacturer)}"></div>
    <div><label for="w_model">Modell</label><input id="w_model" value="${esc(w.model)}"></div>
    <div><label for="w_cal">Kaliber (Bezeichnung)</label><input id="w_cal" list="callist" value="${esc(w.caliber)}" placeholder="z. B. 4,5 mm / .22 lr / 9 mm Luger">
      <datalist id="callist">${cals.map(c => `<option value="${esc(c)}">`).join("")}</datalist><p class="small muted">Munition mit gleichem Kaliber wird automatisch zugeordnet.</p></div>
    <div><label for="w_calmm">Geschossdurchmesser mm (für Wertung)</label><input id="w_calmm" type="number" step="0.01" min="1" max="30" value="${w.caliber_mm ?? ""}"></div>
    <div><label for="w_target">Standard-Scheibe</label><select id="w_target">${opt("", "– keine –", w.default_target)}${Object.values(TARGETS).map(t => opt(t.key, t.name, w.default_target)).join("")}</select></div>
    <div><label for="w_dist">Standard-Distanz in m</label><input id="w_dist" type="number" step="any" min="1" value="${w.default_distance ?? ""}"></div>
    <div><label for="w_serial">Seriennummer</label><input id="w_serial" value="${esc(w.serial)}"></div>
    <div><label class="check" style="margin-top:1.6rem"><input type="checkbox" id="w_active" ${w.active ? "checked" : ""}> aktiv (in Auswahl anzeigen)</label></div>
    <div class="full"><label for="w_notes">Notizen</label><textarea id="w_notes" rows="3">${esc(w.notes)}</textarea></div></div>
  <div class="row" style="margin-top:1rem"><button class="pri" type="submit">Speichern</button><a class="btn" href="${id ? `#/weapon/${id}` : "#/weapons"}">Abbrechen</a>
    ${id ? `<button type="button" class="danger" id="wdel">Löschen</button>` : ""}</div></form>`;
  $("#w_target").addEventListener("change", e => { const t = TARGETS[e.target.value]; if (t && !val("w_dist")) $("#w_dist").value = t.distance; if (t && !val("w_calmm")) $("#w_calmm").value = t.caliber; });
  $("#wf").addEventListener("submit", async e => {
    e.preventDefault();
    const body = {name: val("w_name"), category: val("w_cat"), manufacturer: strOrNull(val("w_man")), model: strOrNull(val("w_model")),
      caliber: strOrNull(val("w_cal")), caliber_mm: numOrNull(val("w_calmm")), default_target: strOrNull(val("w_target")),
      default_distance: numOrNull(val("w_dist")), serial: strOrNull(val("w_serial")), notes: strOrNull(val("w_notes")), active: $("#w_active").checked};
    try { const r = await api(id ? `/api/weapons/${id}` : "/api/weapons", {method: id ? "PATCH" : "POST", json: body}); location.hash = `#/weapon/${r.id}`; }
    catch (err) { if (err.message !== "401") toast(err.message); }
  });
  if (id) action($("#wdel"), async () => {
    if (!confirm("Waffe löschen? Bestehende Ergebnisse bleiben erhalten (Waffenname wird als Text übernommen). Alternativ die Waffe nur deaktivieren.")) return;
    await api(`/api/weapons/${id}`, {method: "DELETE"}); location.hash = "#/weapons";
  });
}

// ============================================================ Munition
async function viewAmmoList() {
  const list = await api("/api/ammo");
  const groups = {};
  list.forEach(a => (groups[a.caliber || "ohne Kaliber"] ||= []).push(a));
  $view.innerHTML = `<div class="row between"><h1>Munition</h1><a class="btn pri" href="#/ammo/new">+ Munition anlegen</a></div><div id="alist">
    ${list.length ? Object.entries(groups).map(([cal, items]) => `<div class="card"><div class="row between"><h2>${esc(cal)}</h2><span class="muted small">Summe ${items.reduce((s, a) => s + a.stock, 0).toLocaleString("de-DE")}</span></div>
      <div class="tbl-wrap"><table class="tbl"><tr><th>Bezeichnung</th><th>Geschoss</th><th style="text-align:right">Bestand</th><th></th></tr>
      ${items.map(a => `<tr data-id="${a.id}"><td><a href="#/ammo/${a.id}">${esc(a.name)}</a><br><span class="muted small">${esc(a.manufacturer || "")}</span></td><td class="small">${esc(a.bullet || "–")}</td>
        <td style="text-align:right"><strong>${a.stock.toLocaleString("de-DE")}</strong> ${a.low ? '<span class="badge red">niedrig</span>' : ""}</td>
        <td style="text-align:right;white-space:nowrap"><button type="button" class="sm" data-q="-50" aria-label="50 abbuchen">−50</button> <button type="button" class="sm" data-q="50" aria-label="50 zubuchen">+50</button></td></tr>`).join("")}</table></div></div>`).join("")
      : `<div class="card muted">Noch keine Munition angelegt.</div>`}</div>`;
  $("#alist").addEventListener("click", async e => {
    const b = e.target.closest("[data-q]"); if (!b) return;
    b.disabled = true;
    try { await api(`/api/ammo/${b.closest("[data-id]").dataset.id}/adjust`, {method: "POST", json: {delta: +b.dataset.q, reason: "Schnellbuchung"}}); viewAmmoList(); }
    catch (err) { if (err.message !== "401") toast(err.message); b.disabled = false; }
  });
}

async function viewAmmo(id) {
  const q = hashQuery();
  const [a, cals] = await Promise.all([id ? api(`/api/ammo/${id}`) : Promise.resolve({caliber: q.get("caliber") || "", stock: 0}), api("/api/calibers")]);
  $view.innerHTML = `<h1><a href="#/ammo" style="text-decoration:none" aria-label="Zurück">←</a> ${id ? esc(a.name) : "Munition anlegen"}</h1>
  <div class="${id ? "editor" : ""}"><form class="card" id="af"><div class="form">
    <div><label for="a_name">Bezeichnung *</label><input id="a_name" required maxlength="100" value="${esc(a.name)}" placeholder="z. B. RWS R10 Match"></div>
    <div><label for="a_man">Hersteller</label><input id="a_man" value="${esc(a.manufacturer)}"></div>
    <div><label for="a_cal">Kaliber</label><input id="a_cal" list="callist" value="${esc(a.caliber)}"><datalist id="callist">${cals.map(c => `<option value="${esc(c)}">`).join("")}</datalist></div>
    <div><label for="a_bullet">Geschoss / Gewicht</label><input id="a_bullet" value="${esc(a.bullet)}" placeholder="z. B. Diabolo 0,53 g"></div>
    ${id ? "" : `<div><label for="a_stock">Anfangsbestand</label><input id="a_stock" type="number" min="0" step="1" value="0"></div>`}
    <div><label for="a_min">Warnen ab Bestand ≤</label><input id="a_min" type="number" min="0" step="1" value="${a.min_stock ?? ""}"></div>
    <div class="full"><label for="a_notes">Notizen</label><textarea id="a_notes" rows="2">${esc(a.notes)}</textarea></div></div>
    <div class="row" style="margin-top:1rem"><button class="pri" type="submit">Speichern</button>${id ? `<button type="button" class="danger" id="adel">Löschen</button>` : `<a class="btn" href="#/ammo">Abbrechen</a>`}</div></form>
  ${id ? `<div><div class="card"><div class="muted small">Lagerbestand</div><div class="stock">${a.stock.toLocaleString("de-DE")} ${a.low ? '<span class="badge red">niedrig</span>' : ""}</div>
      <div class="row" style="margin-top:.6rem;flex-wrap:nowrap"><input id="adj" type="number" step="1" placeholder="Anzahl" aria-label="Anzahl"><input id="adjr" placeholder="Grund (optional)" aria-label="Grund"></div>
      <div class="row" style="margin-top:.5rem"><button type="button" class="pri" id="adin">+ Zugang</button><button type="button" id="adout">− Abgang</button></div>
      ${a.weapons.length ? `<p class="small muted" style="margin-top:.8rem">Passend für: ${a.weapons.map(w => `<a href="#/weapon/${w.id}">${esc(w.name)}</a>`).join(", ")}</p>` : ""}</div>
    <div class="card"><h2>Buchungen</h2>${a.moves.length ? `<table class="tbl small">${a.moves.map(m => `<tr><td>${fmtDate(m.created_at)}</td><td>${m.training_id ? `<a href="#/training/${m.training_id}">${esc(m.reason)}</a>` : esc(m.reason || "")}</td>
      <td style="text-align:right;color:${m.delta < 0 ? "var(--acc)" : "var(--ok)"}">${m.delta > 0 ? "+" : ""}${m.delta}</td></tr>`).join("")}</table>` : `<p class="muted small">Keine Buchungen.</p>`}</div></div>` : ""}</div>`;
  $("#af").addEventListener("submit", async e => {
    e.preventDefault();
    const body = {name: val("a_name"), manufacturer: strOrNull(val("a_man")), caliber: strOrNull(val("a_cal")), bullet: strOrNull(val("a_bullet")),
      min_stock: val("a_min") === "" ? null : parseInt(val("a_min"), 10), notes: strOrNull(val("a_notes"))};
    if (!id) body.stock = parseInt(val("a_stock") || "0", 10) || 0;
    try { const r = await api(id ? `/api/ammo/${id}` : "/api/ammo", {method: id ? "PATCH" : "POST", json: body}); toast("Gespeichert"); location.hash = `#/ammo/${r.id}`; if (id) viewAmmo(id); }
    catch (err) { if (err.message !== "401") toast(err.message); }
  });
  if (id) {
    const adj = sign => async () => {
      const n = parseInt(val("adj"), 10);
      if (!(n > 0)) return toast("Bitte eine positive Anzahl eingeben");
      await api(`/api/ammo/${id}/adjust`, {method: "POST", json: {delta: sign * n, reason: strOrNull(val("adjr"))}}); viewAmmo(id);
    };
    action($("#adin"), adj(1)); action($("#adout"), adj(-1));
    action($("#adel"), async () => { if (!confirm("Munition löschen? Verknüpfungen in Trainings werden entfernt.")) return; await api(`/api/ammo/${id}`, {method: "DELETE"}); location.hash = "#/ammo"; });
  }
}

// ============================================================ Konto / Einstellungen
async function viewSettings() {
  ME = await api("/api/me");
  const toks = await api("/api/tokens");
  const theme = localStorage.getItem("vx_theme") || "auto";
  $view.innerHTML = `<h1>Konto & Einstellungen</h1><div class="dash">
  <section class="card"><h2>Profil</h2>
    <p class="small muted">${ME.username ? `Benutzername: <strong>${esc(ME.username)}</strong> · ` : ""}Anmeldung: ${{local: "VisioX-Konto", oidc: "SSO", hdr: "Reverse-Proxy", none: "ohne Login"}[ME.source] || esc(ME.source)}${ME.is_admin ? ' · <span class="badge">Admin</span>' : ""}</p>
    <form id="pf" class="form" style="grid-template-columns:1fr"><div><label for="p_name">Anzeigename</label><input id="p_name" value="${esc(ME.name)}"></div>
      <div><label for="p_mail">E-Mail</label><input id="p_mail" type="email" value="${esc(ME.email)}"></div><div><button type="submit">Speichern</button></div></form></section>
  <section class="card"><h2>Darstellung</h2><label for="themeSel">Farbschema</label>
    <select id="themeSel"><option value="auto" ${theme === "auto" ? "selected" : ""}>Automatisch (wie System)</option><option value="light" ${theme === "light" ? "selected" : ""}>Hell</option><option value="dark" ${theme === "dark" ? "selected" : ""}>Dunkel</option></select></section>
  ${ME.has_password ? `<section class="card"><h2>Passwort ändern</h2><form id="pwf" class="form" style="grid-template-columns:1fr">
      <div><label for="pw_c">Aktuelles Passwort</label><input id="pw_c" type="password" autocomplete="current-password" required></div>
      <div><label for="pw_n">Neues Passwort</label><input id="pw_n" type="password" autocomplete="new-password" required></div>
      <div><label for="pw_n2">Wiederholen</label><input id="pw_n2" type="password" autocomplete="new-password" required></div>
      <div><button type="submit">Passwort ändern</button></div></form></section>
    <section class="card"><h2>Zwei-Faktor-Authentifizierung (MFA)</h2><div id="mfabox">
      ${ME.mfa_enabled ? `<p><span class="badge ok">aktiv</span> Bei der Anmeldung wird ein Code aus der Authenticator-App abgefragt.</p>
        <div class="row" style="flex-wrap:nowrap"><input id="mfa_code" inputmode="numeric" placeholder="aktueller Code" aria-label="Aktueller Code"><button type="button" id="mfa_rec">Neue Wiederherstellungscodes</button></div>
        ${ME.require_mfa ? `<p class="small muted">MFA ist auf diesem Server verpflichtend.</p>` : `<div class="row" style="margin-top:.6rem;flex-wrap:nowrap"><input id="mfa_pw" type="password" placeholder="Passwort" aria-label="Passwort zum Deaktivieren"><button type="button" class="danger" id="mfa_off">Deaktivieren</button></div>`}`
      : `<p><span class="badge warn">nicht aktiv</span> Schütze dein Konto zusätzlich mit einer Authenticator-App (TOTP).</p><button type="button" class="pri" id="mfa_on">MFA einrichten</button>`}</div></section>`
    : `<section class="card"><h2>Sicherheit</h2><p class="small muted">Passwort und MFA werden über deinen Identity Provider (SSO) verwaltet.</p></section>`}
  <section class="card w-full"><h2>API-Tokens (für eigene App / Skripte)</h2>
    <p class="muted small">Token als <code>Authorization: Bearer &lt;token&gt;</code> senden. Dokumentation: <a href="/api/docs" target="_blank" rel="noopener">/api/docs</a></p>
    <div class="row" style="flex-wrap:nowrap"><input id="tname" placeholder="Name, z. B. Handy-App" maxlength="80" aria-label="Token-Name"><button class="pri" type="button" id="tnew">Erstellen</button></div>
    <div id="tout"></div>
    <ul class="list" style="margin-top:.8rem">${toks.map(k => `<li class="row between" style="padding:.5rem 0"><span>${esc(k.name)}<br><span class="muted small">erstellt ${fmtDate(k.created_at)} · zuletzt genutzt ${k.last_used ? fmtDate(k.last_used) : "nie"}</span></span><button class="danger sm" type="button" data-tdel="${k.id}">Widerrufen</button></li>`).join("") || `<li class="muted small" style="padding:.5rem 0">Keine Tokens</li>`}</ul></section>
  ${ME.auth_mode !== "none" && ME.source !== "hdr" ? `<section class="card w-full row between"><span>Angemeldet als <strong>${esc(ME.name || ME.username)}</strong></span><button type="button" id="logout">Abmelden</button></section>` : ""}
  </div>`;
  $("#themeSel").addEventListener("change", e => applyTheme(e.target.value));
  $("#pf").addEventListener("submit", async e => { e.preventDefault(); try { await api("/api/account/profile", {method: "PATCH", json: {name: strOrNull(val("p_name")), email: strOrNull(val("p_mail"))}}); toast("Profil gespeichert"); } catch (err) { if (err.message !== "401") toast(err.message); } });
  $("#pwf")?.addEventListener("submit", async e => {
    e.preventDefault();
    if ($("#pw_n").value !== $("#pw_n2").value) return toast("Die Passwörter stimmen nicht überein");
    try { await api("/api/account/password", {method: "POST", json: {current: $("#pw_c").value, new: $("#pw_n").value}}); toast("Passwort geändert – andere Sitzungen wurden abgemeldet"); e.target.reset(); }
    catch (err) { if (err.message !== "401") toast(err.message); }
  });
  if ($("#mfa_on")) action($("#mfa_on"), () => mfaSetupFlow($("#mfabox"), () => { toast("MFA aktiviert"); viewSettings(); }));
  if ($("#mfa_rec")) action($("#mfa_rec"), async () => { const r = await api("/api/account/mfa/recovery", {method: "POST", json: {code: val("mfa_code")}}); showRecoveryCodes($("#mfabox"), r.recovery_codes, viewSettings); });
  if ($("#mfa_off")) action($("#mfa_off"), async () => { if (!confirm("MFA wirklich deaktivieren?")) return; await api("/api/account/mfa/disable", {method: "POST", json: {password: $("#mfa_pw").value}}); toast("MFA deaktiviert"); viewSettings(); });
  action($("#tnew"), async () => {
    const r = await api("/api/tokens", {method: "POST", json: {name: val("tname") || "App"}});
    $("#tout").innerHTML = `<p class="small"><strong>Nur jetzt sichtbar – bitte kopieren:</strong></p><code class="tok">${esc(r.token)}</code><button type="button" id="treload" style="margin-top:.5rem">Fertig</button>`;
    $("#treload").addEventListener("click", viewSettings);
  });
  $$("[data-tdel]").forEach(b => action(b, async () => { if (!confirm("Token widerrufen?")) return; await api(`/api/tokens/${b.dataset.tdel}`, {method: "DELETE"}); viewSettings(); }));
  if ($("#logout")) action($("#logout"), logout);
}

// ============================================================ Benutzerverwaltung (Admin)
async function viewUsers() {
  if (!ME.is_admin) { $view.innerHTML = `<div class="card">Nur für Administratoren.</div>`; return; }
  const users = await api("/api/admin/users");
  const srcName = s => ({local: "Lokal", oidc: "SSO", hdr: "Proxy", none: "ohne Login"}[s] || s);
  $view.innerHTML = `<div class="row between"><h1>Benutzerverwaltung</h1><button type="button" class="pri" id="unew">+ Benutzer anlegen</button></div>
  <div id="uform"></div>
  <div class="card tbl-wrap"><table class="tbl"><tr><th>Benutzer</th><th>Anmeldung</th><th>Status</th><th>Letzte Anmeldung</th><th></th></tr>
  ${users.map(u => `<tr data-id="${u.id}"><td><strong>${esc(u.name || u.username)}</strong>${u.id === ME.id ? ' <span class="badge">du</span>' : ""}<br><span class="muted small">${esc([u.username, u.email].filter(Boolean).join(" · "))}</span></td>
    <td class="small">${srcName(u.source)}</td>
    <td>${u.active ? '<span class="badge ok">aktiv</span>' : '<span class="badge red">deaktiviert</span>'} ${u.is_admin ? '<span class="badge">Admin</span>' : ""} ${u.mfa_enabled ? '<span class="badge ok">MFA</span>' : ""} ${u.must_change_pw ? '<span class="badge warn">PW-Wechsel</span>' : ""}</td>
    <td class="small">${u.last_login ? fmtDate(u.last_login) : "nie"}<br><span class="muted">${u.trainings} Training(s)</span></td>
    <td style="text-align:right"><button type="button" class="sm" data-edit="${u.id}">Bearbeiten</button></td></tr>`).join("")}</table></div>`;
  const form = (u) => {
    const isNew = !u, self = u && u.id === ME.id;
    $("#uform").innerHTML = `<form class="card" id="uf"><h2>${isNew ? "Neuer Benutzer" : "Benutzer bearbeiten: " + esc(u.username || u.name)}</h2><div class="form">
      ${isNew ? `<div><label for="u_user">Benutzername *</label><input id="u_user" required minlength="3" pattern="[A-Za-z0-9._@\\-]+" autocomplete="off"></div>` : ""}
      <div><label for="u_name">Anzeigename</label><input id="u_name" value="${esc(u?.name)}"></div>
      <div><label for="u_mail">E-Mail</label><input id="u_mail" type="email" value="${esc(u?.email)}"></div>
      ${isNew || u.has_password ? `<div><label for="u_pw">${isNew ? "Startpasswort *" : "Neues Passwort (leer = unverändert)"}</label><input id="u_pw" type="password" autocomplete="new-password" ${isNew ? "required" : ""}></div>` : ""}
      <div class="full row">
        <label class="check"><input type="checkbox" id="u_admin" ${u?.is_admin ? "checked" : ""} ${self ? "disabled" : ""}> Administrator</label>
        ${isNew ? "" : `<label class="check"><input type="checkbox" id="u_active" ${u.active ? "checked" : ""} ${self ? "disabled" : ""}> aktiv</label>`}
        ${isNew || u.has_password ? `<label class="check"><input type="checkbox" id="u_mcp" ${isNew || u.must_change_pw ? "checked" : ""}> Passwortwechsel bei nächster Anmeldung</label>` : ""}</div></div>
      <div class="row" style="margin-top:1rem"><button class="pri" type="submit">Speichern</button><button type="button" id="ucancel">Abbrechen</button>
        ${!isNew && u.mfa_enabled ? `<button type="button" id="umfa">MFA zurücksetzen</button>` : ""}
        ${!isNew && !self ? `<button type="button" class="danger" id="udel">Benutzer löschen</button>` : ""}</div></form>`;
    $("#uform").scrollIntoView({behavior: "smooth"});
    $("#ucancel").addEventListener("click", () => $("#uform").innerHTML = "");
    $("#uf").addEventListener("submit", async e => {
      e.preventDefault();
      try {
        if (isNew) await api("/api/admin/users", {method: "POST", json: {username: val("u_user"), name: strOrNull(val("u_name")), email: strOrNull(val("u_mail")),
          password: $("#u_pw").value, is_admin: $("#u_admin").checked, must_change_pw: $("#u_mcp").checked}});
        else {
          const body = {name: strOrNull(val("u_name")), email: strOrNull(val("u_mail"))};
          if (!self) { body.is_admin = $("#u_admin").checked; body.active = $("#u_active").checked; }
          if ($("#u_mcp")) body.must_change_pw = $("#u_mcp").checked;
          if ($("#u_pw") && $("#u_pw").value) body.password = $("#u_pw").value;
          await api(`/api/admin/users/${u.id}`, {method: "PATCH", json: body});
        }
        toast("Gespeichert"); viewUsers();
      } catch (err) { if (err.message !== "401") toast(err.message); }
    });
    if ($("#umfa")) action($("#umfa"), async () => { if (!confirm("MFA dieses Benutzers zurücksetzen? Er muss sie danach neu einrichten.")) return; await api(`/api/admin/users/${u.id}/reset-mfa`, {method: "POST"}); toast("MFA zurückgesetzt"); viewUsers(); });
    if ($("#udel")) action($("#udel"), async () => { if (!confirm(`Benutzer „${u.username || u.name}“ inkl. aller Trainings, Waffen und Munition endgültig löschen?`)) return; await api(`/api/admin/users/${u.id}`, {method: "DELETE"}); toast("Benutzer gelöscht"); viewUsers(); });
  };
  $("#unew").addEventListener("click", () => form(null));
  $$("[data-edit]").forEach(b => b.addEventListener("click", () => form(users.find(u => u.id === +b.dataset.edit))));
}

// ============================================================ Start
async function boot() {
  try {
    if (!Object.keys(TARGETS).length) (await fetch("/api/targets").then(r => r.json())).forEach(t => TARGETS[t.key] = t);
    ME = await api("/api/me");
  } catch (e) { if (e.message !== "401") $view.innerHTML = `<div class="card">Server nicht erreichbar.</div>`; return; }
  if (ME.must_change_pw) return showForcedPassword();
  if (ME.mfa_setup_required) return showForcedMfa();
  route();
}
boot();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
