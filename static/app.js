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
  let r;
  try { r = await fetch(path, o); }
  catch { const err = new Error("Keine Verbindung zum Server"); err.offline = true; throw err; }
  if (r.status === 401 && !path.startsWith("/api/auth/")) { ME = null; showLogin(); throw new Error("401"); }
  if (!r.ok) {
    let d; try { d = (await r.json()).detail; } catch {}
    if (r.status === 403 && d === "PASSWORD_CHANGE_REQUIRED") { showForcedPassword(); throw new Error("401"); }
    if (r.status === 403 && d === "MFA_SETUP_REQUIRED") { showForcedMfa(); throw new Error("401"); }
    if (r.status === 403 && d === "TERMS_REQUIRED") { showTermsGate(); throw new Error("401"); }
    if (Array.isArray(d)) d = "Eingabe ungültig: " + d.map(x => x.loc?.slice(-1)[0]).join(", ");
    throw new Error(typeof d === "string" ? d : ("Fehler " + r.status));
  }
  return r.status === 204 ? null : r.json();
}
/* Button während einer Aktion sperren und Fehler als Toast zeigen */
const isOfflineErr = e => e && (e.offline || !navigator.onLine);
const EVENT_TYPES = {training: "Training", club: "Vereinsabend", competition: "Wettkampf"};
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
  const items = [["#/", "Dashboard"], ["#/results", "Ergebnisse"], ["#/analysis", "Analyse"], ["#/goals", "Ziele"], ["#/calendar", "Kalender"], ["#/weapons", "Waffen"], ["#/ammo", "Munition"], ["#/ranges", "Stände"], ["#/groups", "Gruppen"], ["#/settings", "Konto"]];
  if (ME.is_admin) items.push(["#/admin/users", "Admin"]);
  const h = location.hash || "#/";
  nav.innerHTML = items.map(([href, label]) => {
    const act = href === "#/" ? (h === "#/" || h === "" || h === "#") : h.startsWith(href) ||
      (href === "#/results" && /^#\/(training|series)/.test(h)) || (href === "#/weapons" && h.startsWith("#/weapon/")) ||
      (href === "#/ammo" && h.startsWith("#/ammo/")) || (href === "#/admin/users" && h.startsWith("#/admin")) ||
      (href === "#/results" && h.startsWith("#/offline")) || (href === "#/analysis" && h.startsWith("#/compare")) || (href === "#/ranges" && h.startsWith("#/disciplines"));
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
    ${!AUTH.local && !AUTH.oidc ? `<p class="muted">Keine Anmeldemethode konfiguriert.</p>` : ""}
    ${AUTH.local ? `<p style="text-align:center;margin:.9rem 0 0"><a href="#/" id="forgot" class="small">Passwort vergessen?</a></p>` : ""}
    ${AUTH.registration ? `<p style="text-align:center;margin:.5rem 0 0" class="small">Noch kein Konto? <a href="#/" id="regLink">Jetzt registrieren</a></p>` : ""}`);
  $("#regLink")?.addEventListener("click", e => { e.preventDefault(); showRegister(); });
  $("#forgot")?.addEventListener("click", e => { e.preventDefault(); showForgot(); });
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
function showForgot() {
  if (!AUTH.forgot) {
    authShell(`<h2>Passwort vergessen</h2><p>Der E-Mail-Versand ist auf diesem Server nicht eingerichtet. Bitte wende dich an deinen Administrator – er kann dein Passwort zurücksetzen.</p>
      <a href="#/" class="btn" id="fback">Zurück zur Anmeldung</a>`);
  } else {
    authShell(`<h2>Passwort vergessen</h2><p class="muted small">Gib deinen Benutzernamen oder deine E-Mail-Adresse ein. Du erhältst einen Link zum Zurücksetzen (60 Minuten gültig).</p>
      <form id="ff"><input id="fl" autocomplete="username" required placeholder="Benutzername oder E-Mail" aria-label="Benutzername oder E-Mail">
      <button class="pri" type="submit" style="width:100%;justify-content:center;margin-top:.8rem">Link anfordern</button></form>
      <p style="text-align:center"><a href="#/" id="fback" class="small">Zurück zur Anmeldung</a></p>`);
    $("#ff").addEventListener("submit", async e => {
      e.preventDefault();
      try { const r = await api("/api/auth/forgot", {method: "POST", json: {login: val("fl")}}); $(".auth .card").innerHTML = `<h2>E-Mail unterwegs</h2><p>${esc(r.message)}</p><p class="muted small">Bitte auch den Spam-Ordner prüfen.</p><a href="#/" class="btn" id="fback">Zurück zur Anmeldung</a>`; $("#fback").addEventListener("click", ev => { ev.preventDefault(); showLogin(); }); }
      catch (err) { toast(err.message); }
    });
  }
  $("#fback").addEventListener("click", e => { e.preventDefault(); showLogin(); });
}
async function showReset(token) {
  authShell(`<h2>Neues Passwort festlegen</h2><div id="rbox"><p class="muted">Prüfe Link …</p></div>`);
  let info;
  try { info = await api("/api/auth/reset/check?token=" + encodeURIComponent(token)); }
  catch (err) { $("#rbox").innerHTML = `<p>${esc(err.message)}</p><a class="btn" href="#/" id="rl">Zur Anmeldung</a>`; $("#rl").addEventListener("click", e => { e.preventDefault(); history.replaceState(null, "", "/#/"); showLogin(); }); return; }
  $("#rbox").innerHTML = `<p class="small">Benutzer: <strong>${esc(info.username || "")}</strong></p><form id="rf" class="form" style="grid-template-columns:1fr">
    <div><label for="rp">Neues Passwort</label><input id="rp" type="password" required autocomplete="new-password"><p class="muted small">Mind. 10 Zeichen, Groß-/Kleinbuchstaben und eine Ziffer.</p></div>
    <div><label for="rp2">Wiederholen</label><input id="rp2" type="password" required autocomplete="new-password"></div><button class="pri" type="submit">Passwort speichern</button></form>`;
  $("#rf").addEventListener("submit", async e => {
    e.preventDefault();
    if ($("#rp").value !== $("#rp2").value) return toast("Die Passwörter stimmen nicht überein");
    try { await api("/api/auth/reset", {method: "POST", json: {token, password: $("#rp").value}}); toast("Passwort geändert – bitte anmelden"); history.replaceState(null, "", "/#/"); showLogin(); }
    catch (err) { toast(err.message); }
  });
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
// ------------------------------------------------------------ Rechtliches & Registrierung
let LEGAL = null;
async function loadLegal(force) { if (!LEGAL || force) LEGAL = await fetch("/api/legal").then(r => r.json()); return LEGAL; }
/* Einfaches, sicheres Markdown: ## Überschrift, - Liste, **fett** */
function mdLite(text) {
  const inl = t => esc(t).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  let html = "", inList = false;
  for (const line of String(text || "").split(/\r?\n/)) {
    const l = line.trim();
    if (l.startsWith("- ")) { if (!inList) { html += "<ul>"; inList = true; } html += `<li>${inl(l.slice(2))}</li>`; continue; }
    if (inList) { html += "</ul>"; inList = false; }
    if (l.startsWith("### ")) html += `<h3>${inl(l.slice(4))}</h3>`;
    else if (l.startsWith("## ")) html += `<h2>${inl(l.slice(3))}</h2>`;
    else if (l) html += `<p>${inl(l)}</p>`;
  }
  return html + (inList ? "</ul>" : "");
}
const LEGAL_PAGES = {agb: ["terms", "Allgemeine Geschäftsbedingungen"], datenschutz: ["privacy", "Datenschutzhinweise"], impressum: ["imprint", "Impressum"]};
async function showLegalPage(kind) {
  const [key, title] = LEGAL_PAGES[kind] || LEGAL_PAGES.agb;
  const L = await loadLegal(true);
  renderNav();
  $view.innerHTML = `<div class="legal"><p><a href="#/" id="lback">← Zurück</a></p><div class="card"><h1>${title}</h1>
    ${key === "terms" ? `<p class="muted small">Fassung ${esc(L.version)} · Stand ${esc(L.date)}</p>` : ""}${mdLite(L[key])}</div></div>`;
  $("#lback").addEventListener("click", e => { e.preventDefault(); history.length > 1 ? history.back() : (location.hash = "#/"); });
}
async function showTermsGate() {
  const L = await loadLegal(true);
  ME = ME || {}; const keep = ME; ME = null; renderNav(); ME = keep;
  $view.innerHTML = `<div class="legal"><div class="card"><h1>AGB zustimmen</h1>
    <p>Bitte lies die Allgemeinen Geschäftsbedingungen (Fassung ${esc(L.version)}, Stand ${esc(L.date)}) und stimme ihnen zu, um VisioX weiter zu nutzen.</p>
    <div class="legal-box">${mdLite(L.terms)}</div>
    <p class="small">Informationen zur Datenverarbeitung findest du in den <a href="#/legal/datenschutz">Datenschutzhinweisen</a>.</p>
    <label class="check"><input type="checkbox" id="tg_ok"> <span>Ich habe die AGB gelesen und stimme ihnen zu.</span></label>
    <div class="row" style="margin-top:1rem"><button type="button" class="pri" id="tg_go">Zustimmen und fortfahren</button><button type="button" id="tg_out">Abmelden</button></div></div></div>`;
  action($("#tg_go"), async () => {
    if (!$("#tg_ok").checked) return toast("Bitte das Häkchen setzen");
    await api("/api/legal/accept", {method: "POST"}); toast("Danke – Zustimmung gespeichert"); boot();
  });
  action($("#tg_out"), logout);
}
async function showRegister() {
  const L = await loadLegal(true);
  authShell(`<h2>Registrieren</h2>
    <form id="rf" class="form" style="grid-template-columns:1fr">
      <div><label for="ru">Benutzername</label><input id="ru" required minlength="3" maxlength="50" pattern="[A-Za-z0-9._@\-]+" autocomplete="username"></div>
      <div><label for="rn">Anzeigename</label><input id="rn" maxlength="100" autocomplete="name"></div>
      <div><label for="re">E-Mail</label><input id="re" type="email" required autocomplete="email"><p class="muted small">Wird für „Passwort vergessen“ benötigt.</p></div>
      <div><label for="rp">Passwort</label><input id="rp" type="password" required autocomplete="new-password"><p class="muted small">Mind. 10 Zeichen, Groß-/Kleinbuchstaben und eine Ziffer.</p></div>
      ${L.terms_required ? `<label class="check small"><input type="checkbox" id="r_terms" required> <span>Ich habe die <a href="#/legal/agb" target="_blank" rel="noopener">AGB</a> gelesen und stimme ihnen zu.</span></label>` : ""}
      <p class="muted small">Hinweise zur Verarbeitung deiner Daten: <a href="#/legal/datenschutz" target="_blank" rel="noopener">Datenschutzhinweise</a>.</p>
      <button class="pri" type="submit">Konto anlegen</button>
      <p class="small" style="text-align:center"><a href="#/" id="rback">Zurück zur Anmeldung</a></p></form>`);
  $("#rback").addEventListener("click", e => { e.preventDefault(); showLogin(); });
  $("#rf").addEventListener("submit", async e => {
    e.preventDefault();
    if (L.terms_required && !$("#r_terms").checked) return toast("Bitte den AGB zustimmen");
    try {
      const r = await api("/api/auth/register", {method: "POST", json: {username: val("ru"), name: strOrNull(val("rn")), email: val("re"), password: $("#rp").value, accept_terms: !!$("#r_terms")?.checked}});
      if (r.pending) { $(".auth .card").innerHTML = `<h2>Fast geschafft</h2><p>Dein Konto wurde angelegt und wird von einem Administrator freigeschaltet. Danach kannst du dich anmelden.</p><a href="#/" class="btn" id="pb">Zur Anmeldung</a>`; $("#pb").addEventListener("click", ev => { ev.preventDefault(); showLogin(); }); }
      else { toast("Willkommen bei VisioX!"); boot(); }
    } catch (err) { toast(err.message); }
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
  try { await caches.delete(API_CACHE); } catch {}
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
  const mr = hits.reduce((a, h) => a + Math.hypot(h.x - mx, h.y - my), 0) / n;
  return {mx, my, spread: sp, mr};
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
let DISCS = null;
async function disciplines(force) { if (!DISCS || force) DISCS = await api("/api/disciplines"); return DISCS; }
async function filterBar(el, values, onChange, withPeriod = true) {
  const o = await filterOptions(true);
  const dl = await disciplines();
  const opt = (v, label, cur) => `<option value="${esc(v)}" ${String(cur ?? "") === String(v) ? "selected" : ""}>${esc(label)}</option>`;
  el.innerHTML = `<div class="filters">
    ${withPeriod ? `<div><label for="f_days">Zeitraum</label><select id="f_days">${opt("", "Gesamt", values.days)}${opt(30, "30 Tage", values.days)}${opt(90, "90 Tage", values.days)}${opt(180, "6 Monate", values.days)}${opt(365, "12 Monate", values.days)}</select></div>` : ""}
    <div><label for="f_weapon">Waffe</label><select id="f_weapon">${opt("", "Alle", values.weapon_id)}${o.weapons.map(w => opt(w.id, w.name, values.weapon_id)).join("")}</select></div>
    <div><label for="f_event">Art</label><select id="f_event">${opt("", "Alle", values.event_type)}${Object.entries(EVENT_TYPES).map(([k, v]) => opt(k, v, values.event_type)).join("")}</select></div>
    <div><label for="f_cat">KW / LW</label><select id="f_cat">${opt("", "Alle", values.category)}${opt("KW", "Kurzwaffe", values.category)}${opt("LW", "Langwaffe", values.category)}</select></div>
    <div><label for="f_dist">Distanz</label><select id="f_dist">${opt("", "Alle", values.distance)}${o.distances.map(d => opt(d, fmt(d, 0) + " m", values.distance)).join("")}</select></div>
    <div><label for="f_ammo">Munition</label><select id="f_ammo">${opt("", "Alle", values.ammo_id)}${o.ammo.map(a => opt(a.id, a.name + (a.caliber ? ` (${a.caliber})` : ""), values.ammo_id)).join("")}</select></div>
    <div><label for="f_disc">Disziplin</label><select id="f_disc">${opt("", "Alle", values.discipline_id)}${dl.map(d => opt(d.id, d.name, values.discipline_id)).join("")}</select></div>
    <div><label for="f_target">Scheibe</label><select id="f_target">${opt("", "Alle", values.target_type)}${Object.values(TARGETS).map(t => opt(t.key, t.name, values.target_type)).join("")}</select></div>
    <div><button type="button" id="f_reset" class="sm">Filter zurücksetzen</button></div></div>`;
  const read = () => ({days: withPeriod ? val("f_days") : "", weapon_id: val("f_weapon"), category: val("f_cat"), distance: val("f_dist"), ammo_id: val("f_ammo"), target_type: val("f_target"), event_type: val("f_event"), discipline_id: val("f_disc")});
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
  [/^#\/admin\/system$/, viewSystem],
  [/^#\/admin\/legal$/, viewLegalAdmin],
  [/^#\/ranges$/, viewRanges],
  [/^#\/analysis/, viewAnalysis],
  [/^#\/offline\/(L\d+)$/, m => viewOfflineTraining(m[1])],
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
window.addEventListener("hashchange", () => {
  if (location.hash.startsWith("#/reset")) { showReset(hashQuery().get("token") || ""); return; }
  const lg = location.hash.match(/^#\/legal\/(\w+)/); if (lg) { showLegalPage(lg[1]); return; }
  if (!ME) { boot(); return; }
  route(); window.scrollTo(0, 0);
});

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
  maintenance: {title: "Wartung & Schusszähler", size: "half"},
  by_event: {title: "Training / Verein / Wettkampf", size: "half"},
  need: {title: "Bedürfnis-Status (12/18-Regel)", size: "half"},
  costs: {title: "Munitionskosten", size: "half"},
  recent: {title: "Letzte Trainings", size: "full"},
};
const DEFAULT_LAYOUT = ["kpis", "need", "trend", "monthly", "rings", "by_weapon", "ammo", "costs", "maintenance", "by_event", "recent"].map(id => ({id, size: WIDGETS[id].size}));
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
    case "by_event": return perf(d.by_event);
    case "maintenance": return d.maintenance.length ? `<table class="tbl">${d.maintenance.map(m => `<tr><td><a href="#/weapon/${m.id}">${esc(m.name)}</a><br><span class="muted small">gesamt ${m.total_shots.toLocaleString("de-DE")} Schuss</span></td>
      <td style="text-align:right">${m.since_cleaning.toLocaleString("de-DE")}${m.clean_interval ? ` / ${m.clean_interval.toLocaleString("de-DE")}` : ""} <span class="muted small">seit Reinigung</span> ${careBadge(m)}</td></tr>`).join("")}</table>`
      : `<p class="muted small">Keine aktiven Waffen.</p>`;
    case "ammo": return d.ammo.length ? `<table class="tbl">${d.ammo.map(a => `<tr><td><a href="#/ammo/${a.id}">${esc(a.name)}</a><br><span class="muted small">${esc(a.caliber || "")}</span></td>
      <td style="text-align:right"><strong>${a.stock.toLocaleString("de-DE")}</strong> ${a.low ? '<span class="badge red">niedrig</span>' : ""}</td></tr>`).join("")}</table>`
      : `<p class="muted small">Noch keine Munition angelegt. <a href="#/ammo/new">Jetzt anlegen</a></p>`;
    case "need": {
      if (!d.need) return "";
      const row = (label, n) => `<div style="margin-bottom:.7rem"><div class="row between"><strong><span class="light ${n.state}"></span>${label}</strong>
        <span class="small">${n.days}/18 Termine · ${n.months_covered}/12 Monate</span></div>
        <div class="mgrid" aria-label="Monate mit Training">${n.per_month.map(m => `<span class="${m.days ? "on" : ""}" title="${mLabel(m.month)}: ${m.days} Termin(e)">${MONTHS[+m.month.slice(5, 7) - 1][0]}</span>`).join("")}</div>
        <div class="small muted">${n.state === "ok" ? `<span style="color:var(--ok)">erfüllt</span>` : `noch ${n.missing_days} Termin(e) bis 18 oder ${n.missing_months.length} Monat(e) ohne Training`}</div></div>`;
      return row("Gesamt", d.need.all) + (d.need.KW.days ? row("Kurzwaffe", d.need.KW) : "") + (d.need.LW.days ? row("Langwaffe", d.need.LW) : "") +
        `<p class="small muted">Letzte 12 Monate ab ${fmtDate(d.need.since)}. Gezählt werden Tage mit Training (unabhängig vom Filter). Nur zur Orientierung – maßgeblich sind die Vorgaben von Verband und Behörde.</p>`;
    }
    case "costs": {
      if (!d.costs) return "";
      const c = d.costs, eur = v => fmt(v, 2) + " €";
      return `<div class="kpis"><div class="kpi"><div class="muted small">Dieser Monat</div><div class="v">${eur(c.this_month)}</div></div>
        <div class="kpi"><div class="muted small">Seit 1. Januar</div><div class="v">${eur(c.ytd)}</div></div>
        <div class="kpi"><div class="muted small">Letzte 12 Monate</div><div class="v">${eur(c.last12)}</div></div></div>
        ${barChart(c.months.map(m => ({label: mLabel(m.month), value: m.cost})), {label: "Kosten pro Monat"})}
        <p class="small muted">Verbrauch × Preis pro Schuss (nur eigene Munition). Einkäufe letzte 12 Monate: ${eur(c.purchases_12m)}.${c.shots_without_price ? ` ${c.shots_without_price} Schuss ohne Preisangabe – Preis bei der <a href="#/ammo">Munition</a> hinterlegen.` : ""}</p>`;
    }
    case "recent": return d.recent.length ? `<ul class="list">${d.recent.map(trainingItem).join("")}</ul>` : `<p class="muted small">Noch keine Trainings.</p>`;
  }
  return "";
}
function careBadge(w) {
  return {due: '<span class="badge red">Reinigung fällig</span>', soon: '<span class="badge warn">bald reinigen</span>'}[w.clean_state] || "";
}
function trainingItem(t) {
  return `<li><a class="item" href="#/training/${t.id}"><span><strong>${fmtDate(t.date)}</strong> · ${esc(t.weapon_name || t.target_name)}<br>
    <span class="muted small">${t.event_type && t.event_type !== "training" ? `<span class="badge ${t.event_type === "competition" ? "red" : ""}">${esc(t.event_label)}</span> ` : ""}${esc([t.event_name, t.target_name, t.distance ? fmt(t.distance, 0) + " m" : "", t.category ? catName(t.category) : "", t.ammo_name, t.location].filter(Boolean).join(" · "))}</span></span>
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
  const filters = Object.fromEntries(["days", "weapon_id", "category", "distance", "ammo_id", "target_type", "event_type", "discipline_id"].map(k => [k, q.get(k) || ""]));
  const trs = await api("/api/trainings" + qs(filters));
  const shots = trs.reduce((a, t) => a + t.shots, 0), total = trs.reduce((a, t) => a + t.total, 0);
  $view.innerHTML = `<div class="row between"><h1>Ergebnisse</h1><a class="btn pri" href="#/training/new${filters.weapon_id ? "?weapon_id=" + filters.weapon_id : ""}">+ Neues Training</a></div>
    <div class="card" id="rfilter"></div>
    <details class="card" id="exp"><summary><strong>Schießbuch exportieren (PDF / CSV)</strong></summary>
      <p class="muted small">Exportiert die Einträge mit den oben gesetzten Filtern (Waffe, KW/LW, Art …) im gewählten Zeitraum – z. B. als Nachweis der regelmäßigen Schießaktivität.</p>
      <div class="form"><div><label for="e_from">Von</label><input id="e_from" type="date" value="${new Date(Date.now() - 364 * 864e5).toISOString().slice(0, 10)}"></div>
        <div><label for="e_to">Bis</label><input id="e_to" type="date" value="${new Date().toISOString().slice(0, 10)}"></div>
        <div><label for="e_sig">Unterschrift / Stempel</label><select id="e_sig"><option value="footer">Bestätigungsfeld am Ende</option><option value="row">Spalte je Eintrag</option><option value="none">ohne</option></select></div>
        <div><label for="e_title">Titel (optional)</label><input id="e_title" placeholder="Schießbuch"></div></div>
      <div class="row" style="margin-top:.8rem"><button type="button" class="pri" id="e_pdf">PDF herunterladen</button><button type="button" id="e_csv">CSV herunterladen</button></div></details>
    <div class="card"><div class="row small muted" style="margin-bottom:.4rem">${trs.length} Training(s) · ${shots.toLocaleString("de-DE")} Schuss · Ø ${fmt(shots ? total / shots : null, 2)} Ringe/Schuss</div>
    <ul class="list">${trs.length ? trs.map(trainingItem).join("") : `<li class="muted" style="padding:1rem 0">Keine Ergebnisse für diese Filter.</li>`}</ul></div>`;
  await filterBar($("#rfilter"), filters, f => { location.hash = "#/results" + qs(f); });
  const exp = kind => {
    const f = {...filters, days: "", date_from: val("e_from"), date_to: val("e_to")};
    if (kind === "pdf") Object.assign(f, {signature: val("e_sig"), title: val("e_title")});
    location.href = `/api/export/logbook.${kind}` + qs(f);
  };
  $("#e_pdf").addEventListener("click", () => exp("pdf"));
  $("#e_csv").addEventListener("click", () => exp("csv"));
}

// ============================================================ Training anlegen / bearbeiten
async function viewTrainingForm(id) {
  const q = hashQuery();
  const [weapons, allAmmo, ranges, discs] = await Promise.all([api("/api/weapons"), api("/api/ammo"), api("/api/ranges"), disciplines(true)]);
  const tr = id ? await api(`/api/trainings/${id}`) : {date: new Date().toISOString().slice(0, 10), scoring: "ring", weapon_id: +q.get("weapon_id") || null};
  const opt = (v, label, cur) => `<option value="${esc(v)}" ${String(cur ?? "") === String(v) ? "selected" : ""}>${esc(label)}</option>`;
  $view.innerHTML = `<h1>${id ? "Training bearbeiten" : "Neues Training"}</h1>
  <form class="card" id="tf"><div class="form">
    <div><label for="f_date">Datum</label><input id="f_date" type="date" required value="${esc(tr.date)}"></div>
    <div><label for="t_disc">Disziplin</label><select id="t_disc">${opt("", "– keine –", tr.discipline_id)}${discs.map(x => opt(x.id, x.name + (x.shots ? ` (${x.shots} Schuss)` : ""), tr.discipline_id)).join("")}</select><p class="small muted" id="disc_hint"></p></div>
    <div><label for="t_event">Art</label><select id="t_event">${Object.entries(EVENT_TYPES).map(([k, v]) => opt(k, v, tr.event_type || "training")).join("")}</select></div>
    <div><label for="t_evname">Veranstaltung / Schießstand</label><input id="t_evname" maxlength="200" value="${esc(tr.event_name)}" placeholder="z. B. Kreismeisterschaft, SV Musterstadt"></div>
    <div><label for="t_weapon">Waffe (Vorlage)</label><select id="t_weapon">${opt("", "– keine –", tr.weapon_id)}${weapons.filter(w => w.active || w.id === tr.weapon_id).map(w => opt(w.id, `${w.name}${w.caliber ? " (" + w.caliber + ")" : ""}`, tr.weapon_id)).join("")}</select>
      ${weapons.length ? "" : `<p class="small muted">Tipp: Unter <a href="#/weapon/new">Waffen</a> Vorlagen anlegen.</p>`}</div>
    <div><label for="t_ammo">Munition</label><select id="t_ammo"></select><p class="small muted" id="ammo_hint"></p>
      <label class="check small"><input type="checkbox" id="t_auto" ${tr.ammo_auto === 0 ? "" : "checked"}> Aus eigenem Lager abbuchen</label></div>
    <div><label for="t_cat">Kurz- / Langwaffe</label><select id="t_cat">${opt("LW", "Langwaffe (LW)", tr.category)}${opt("KW", "Kurzwaffe (KW)", tr.category)}</select></div>
    <div><label for="t_dist">Distanz in m</label><input id="t_dist" type="number" min="1" step="any" inputmode="decimal" value="${tr.distance ?? ""}"></div>
    <div><label for="t_type">Scheibe</label><select id="t_type">${Object.values(TARGETS).map(t => opt(t.key, t.name, tr.target_type || localStorage.getItem("vx_last_type") || "lg10")).join("")}</select></div>
    <div><label for="t_scoring">Wertung</label><select id="t_scoring">${opt("ring", "Ganze Ringe", tr.scoring)}${opt("decimal", "Zehntelwertung", tr.scoring)}</select></div>
    <div><label for="t_cal">Geschossdurchmesser mm (leer = Standard)</label><input id="t_cal" type="number" step="0.01" min="1" max="30" value="${tr.caliber ?? ""}"></div>
    <div><label for="t_range">Schießstand</label><select id="t_range">${opt("", "– frei eingeben –", tr.range_id)}${ranges.map(r => opt(r.id, r.name, tr.range_id)).join("")}</select>
      ${ranges.length ? "" : `<p class="small muted"><a href="#/ranges">Stände anlegen</a>, um sie hier auszuwählen.</p>`}</div>
    <div><label for="t_loc">Ort / Stand</label><input id="t_loc" value="${esc(tr.location)}"></div>
    <div><label class="check" style="margin-top:1.4rem"><input type="checkbox" id="t_out" ${tr.outdoor ? "checked" : ""}> Im Freien (Wetter erfassen)</label></div>
    <div class="row" style="flex-wrap:nowrap"><div style="flex:1"><label for="t_wind">Wind km/h</label><input id="t_wind" type="number" min="0" max="200" step="any" value="${tr.wind ?? ""}" placeholder="auto"></div>
      <div style="flex:1"><label for="t_temp">Temperatur °C</label><input id="t_temp" type="number" min="-50" max="60" step="any" value="${tr.temp ?? ""}" placeholder="auto"></div></div>
    <div class="full"><label for="t_notes">Notizen</label><textarea id="t_notes" rows="3">${esc(tr.notes)}</textarea></div>
  </div>
  <p class="muted small">Munitionsabzug: Die Schusszahl wird automatisch vom Lager abgebucht und bei Änderungen angeglichen. Haken entfernen, wenn Fremd- oder Vereinsmunition geschossen wurde.</p>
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
  const dSel = $("#t_disc");
  const applyDisc = (init) => { const x = discs.find(d => d.id === +dSel.value); $("#disc_hint").textContent = x ? [x.shots && `${x.shots} Schuss`, x.series_count && `${x.series_count} Serien`, x.time_limit && `${x.time_limit} min`].filter(Boolean).join(" · ") : "";
    if (x && !init) { if (x.target_type) { typeSel.value = x.target_type; ph(); } if (x.category) $("#t_cat").value = x.category; if (x.distance) $("#t_dist").value = x.distance; if (x.scoring) $("#t_scoring").value = x.scoring; } };
  dSel.addEventListener("change", () => applyDisc(false)); applyDisc(true);
  const rSel = $("#t_range");
  const applyRange = () => { const r = ranges.find(x => x.id === +rSel.value); $("#t_loc").disabled = !!r; if (r) { $("#t_loc").value = r.label; if (r.max_distance && numOrNull(val("t_dist")) > r.max_distance) toast(`Hinweis: ${r.name} hat max. ${fmt(r.max_distance, 0)} m`); } };
  rSel.addEventListener("change", applyRange); applyRange();
  if (!id && tr.weapon_id) wSel.dispatchEvent(new Event("change"));
  if (!id && !tr.weapon_id) { $("#t_dist").value = TARGETS[typeSel.value].distance; $("#t_cat").value = TARGETS[typeSel.value].category; }
  ph();
  $("#tf").addEventListener("submit", async e => {
    e.preventDefault();
    const body = {date: val("f_date"), event_type: val("t_event"), event_name: strOrNull(val("t_evname")), ammo_auto: $("#t_auto").checked,
      weapon_id: +wSel.value || null, ammo_id: +aSel.value || null, category: val("t_cat"),
      distance: numOrNull(val("t_dist")), target_type: typeSel.value, scoring: val("t_scoring"), caliber: numOrNull(val("t_cal")),
      location: strOrNull(val("t_loc")), range_id: +val("t_range") || null, notes: strOrNull(val("t_notes")),
      discipline_id: +val("t_disc") || null, outdoor: $("#t_out").checked, wind: numOrNull(val("t_wind")), temp: numOrNull(val("t_temp"))};
    try {
      localStorage.setItem("vx_last_type", body.target_type);
      const r = await api(id ? `/api/trainings/${id}` : "/api/trainings", {method: id ? "PATCH" : "POST", json: body});
      location.hash = `#/training/${r.id}`;
    } catch (err) {
      if (!id && isOfflineErr(err)) {  // offline: lokal speichern und später synchronisieren
        const localId = "L" + Date.now();
        await outbox.add({type: "training", localId, body, uid: ME.id});
        toast("Offline gespeichert – wird synchronisiert, sobald wieder Netz da ist");
        location.hash = `#/offline/${localId}`;
      } else if (err.message !== "401") toast(err.message);
    }
  });
}

// ============================================================ Trainingsdetail
/* Foto mit mehreren Scheiben (z. B. Streifen) in Einzelbilder zerlegen */
async function splitImage(file, layout) {
  if (!layout || layout === "1") return [file];
  const [cols, rows] = layout.split("x").map(n => parseInt(n, 10) || 1);
  const img = await createImageBitmap(file, {imageOrientation: "from-image"}).catch(() => null);
  if (!img) return [file];
  const w = img.width / cols, h = img.height / rows, out = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const cv = document.createElement("canvas"); cv.width = Math.round(w); cv.height = Math.round(h);
    cv.getContext("2d").drawImage(img, c * w, r * h, w, h, 0, 0, cv.width, cv.height);
    const blob = await new Promise(res => cv.toBlob(res, "image/jpeg", 0.92));
    out.push(new File([blob], `scheibe-${r * cols + c + 1}.jpg`, {type: "image/jpeg"}));
  }
  return out;
}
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
    ["Art", `${esc(tr.event_label)}${tr.event_name ? " · " + esc(tr.event_name) : ""}`],
    ["Waffe", tr.weapon_id ? `<a href="#/weapon/${tr.weapon_id}">${esc(tr.weapon_name)}</a>` : esc(tr.weapon_name || "–")],
    ["Munition", tr.ammo_id ? `<a href="#/ammo/${tr.ammo_id}">${esc(tr.ammo_name)}</a>${tr.ammo_lot ? ` <span class="muted small">Los ${esc(tr.ammo_lot)}</span>` : ""}` : "–"],
    ["KW / LW", catName(tr.category)], ["Distanz", tr.distance ? fmt(tr.distance, 0) + " m" : "–"], ["Scheibe", esc(tr.target_name)],
    ["Wertung", tr.scoring === "decimal" ? "Zehntel" : "Ganze Ringe"], ["Ort", esc(tr.location || "–")]];
  if (tr.discipline_name) info.unshift(["Disziplin", esc(tr.discipline_name)]);
  if (tr.wind != null || tr.temp != null || tr.weather) { const w = tr.weather || {}; info.push(["Wetter", esc([tr.temp != null && fmt(tr.temp, 0) + " °C", tr.wind != null && "Wind " + fmt(tr.wind, 0) + " km/h", w.gusts != null && "Böen " + fmt(w.gusts, 0), w.rain ? fmt(w.rain, 1) + " mm Regen" : ""].filter(Boolean).join(" · ")) + (w.source ? ` <span class="muted small">(${esc(w.source)})</span>` : "")]); }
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
  ${tr.ammo_id ? `<div class="card row between"><div><strong>Munitionsverbrauch</strong><br><span class="muted small">${tr.ammo_auto ? `${tr.ammo_booked} Schuss automatisch abgebucht` : "Fremd-/Vereinsmunition – kein Abzug vom Lager"} · Lagerbestand ${tr.ammo_stock ?? "–"}</span>
      ${tr.ammo_low ? ` <span class="badge red">Mindestbestand erreicht</span>` : ""}</div>
    <label class="check small"><input type="checkbox" id="autoAmmo" ${tr.ammo_auto ? "checked" : ""}> aus eigenem Lager</label></div>` : ""}
  <div id="records"></div>
  <div class="card"><h2>Serie hinzufügen</h2>
    <div class="row" style="margin-bottom:.6rem"><label for="split" class="small" style="margin:0">Scheiben pro Foto</label>
      <select id="split" style="width:auto">${[["1", "1 (Einzelscheibe)"], ["2x1", "2 nebeneinander"], ["3x1", "3 nebeneinander"], ["5x1", "5 nebeneinander (Streifen)"], ["1x2", "2 untereinander"], ["2x2", "2 × 2"], ["5x2", "5 × 2 (Zehnerstreifen)"]].map(([v, l]) => `<option value="${v}" ${localStorage.getItem("vx_split") === v ? "selected" : ""}>${l}</option>`).join("")}</select></div>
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
      <div class="muted small">${s.shots} Schuss${s.scoring === "decimal" ? " · Zehntel" : ""}${s.group && s.hits.length > 1 ? ` · Streukreis ${fmt(s.group.spread, 1)} mm${s.group.spread_moa ? ` (${fmt(s.group.spread_moa, 1)} MOA)` : ""}` : ""}${s.overridden ? ' · <span class="badge">manuell korrigiert</span>' : ""}${s.detect_info?.warnings?.length ? ' · <span class="badge warn">prüfen</span>' : ""}</div>
      ${s.notes ? `<div class="small" style="margin-top:.3rem">📝 ${esc(s.notes)}</div>` : ""}
    </a>`).join("")}</div>`;
  const stat = $("#upstat");
  action($("#del"), async () => {
    if (!confirm("Training inkl. aller Serien und Bilder löschen? Automatisch abgebuchte Munition wird zurückgebucht.")) return;
    await api(`/api/trainings/${id}`, {method: "DELETE"}); location.hash = "#/results";
  });
  $("#autoAmmo")?.addEventListener("change", async e => {
    try { await api(`/api/trainings/${id}`, {method: "PATCH", json: {ammo_auto: e.target.checked}}); toast("Lagerbestand aktualisiert"); viewTraining(id); }
    catch (err) { if (err.message !== "401") toast(err.message); }
  });
  action($("#manual"), async () => {
    try {
      const s = await api(`/api/trainings/${id}/series`, {method: "POST", body: new FormData()});
      location.hash = `#/series/${s.id}`;
    } catch (err) {
      if (!isOfflineErr(err)) throw err;
      const m = await manualPrompt(); if (!m) return;
      await outbox.add({type: "series", trainingId: id, ...m, uid: ME.id}); toast("Offline gespeichert"); updateOutboxBanner();
    }
  });
  api(`/api/trainings/${id}/records`).then(r => { if (r.length) $("#records").innerHTML = `<div class="card" style="border-color:var(--ok)"><strong>Neuer Bestwert!</strong><ul style="margin:.3rem 0 0 1.1rem">${r.map(x => `<li>${esc(x)}</li>`).join("")}</ul></div>`; }).catch(() => {});
  $("#split").addEventListener("change", e => localStorage.setItem("vx_split", e.target.value));
  const upload = async rawFiles => {
    let last = null;
    const files = [];
    for (const f of rawFiles) files.push(...await splitImage(f, val("split") || "1"));
    for (const [i, f] of files.entries()) {
      stat.textContent = `Lade hoch und werte aus … (${i + 1}/${files.length})`;
      const fd = new FormData();
      fd.append("image", await shrinkImage(f), "scheibe.jpg");
      try { last = await api(`/api/trainings/${id}/series`, {method: "POST", body: fd}); }
      catch (e) {
        if (isOfflineErr(e)) { await outbox.add({type: "series", trainingId: id, blob: fd.get("image"), uid: ME.id}); stat.textContent = "Offline – Foto lokal gespeichert, Auswertung folgt bei Verbindung."; updateOutboxBanner(); return; }
        if (e.message !== "401") toast(e.message);
      }
    }
    if (files.length === 1 && last) location.hash = `#/series/${last.id}`; else viewTraining(id);
  };
  for (const el of ["cam", "pick"]) $("#" + el).addEventListener("change", e => e.target.files.length && upload(e.target.files));
}

// ============================================================ Serien-Editor
async function viewSeries(id) {
  const s = await api(`/api/series/${id}`);
  const tr = s.training, t = TARGETS[tr.target_type], cal = tr.caliber || t.caliber;
  let dec = s.scoring === "decimal";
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
        <div style="margin-top:.6rem"><label for="sc_mode">Wertung dieses Durchgangs</label>
          <select id="sc_mode"><option value="">wie Training (${tr.scoring === "decimal" ? "Zehntel" : "ganze Ringe"})</option><option value="ring" ${s.scoring_override === "ring" ? "selected" : ""}>Ganze Ringe</option><option value="decimal" ${s.scoring_override === "decimal" ? "selected" : ""}>Zehntelwertung (z. B. 10,9)</option></select></div>
        <div class="small muted" id="group" style="margin-top:.6rem"></div></div>
      <div class="card"><label for="snotes">Notizen & Bedingungen</label><textarea id="snotes" rows="3" maxlength="5000" placeholder="z. B. Visierung 2 Klicks hoch, Wind von links, Gegenlicht">${esc(s.notes)}</textarea>
        <button type="button" id="snotes_save" style="margin-top:.5rem">Notiz speichern</button></div>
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
    const moa = mm => tr.distance ? ` (${fmt(mm / (tr.distance * 0.290888), 2)} MOA)` : "";
    $("#group").innerHTML = g ? `Trefferlage (MPI): ${fmt(Math.abs(g.mx), 1)} mm ${g.mx >= 0 ? "rechts" : "links"}, ${fmt(Math.abs(g.my), 1)} mm ${g.my >= 0 ? "tief" : "hoch"}` +
      (st.hits.length > 1 ? `<br>Streukreis (Mitte–Mitte der äußersten Treffer): <strong>${fmt(g.spread, 1)} mm</strong>${moa(g.spread)}<br>Mittlerer Radius: ${fmt(g.mr, 1)} mm${moa(g.mr)}` : "") +
      (tr.distance ? `<br><span class="small">Distanz ${fmt(tr.distance, 0)} m</span>` : "") : "";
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
  $("#sc_mode").addEventListener("change", async e => {
    try { const r = await api(`/api/series/${id}`, {method: "PATCH", json: {scoring: e.target.value || null}}); dec = r.scoring === "decimal"; $("#mt").step = dec ? "0.1" : "1"; render(); toast("Wertung geändert"); }
    catch (err) { if (err.message !== "401") toast(err.message); }
  });
  action($("#snotes_save"), async () => { await api(`/api/series/${id}`, {method: "PATCH", json: {notes: strOrNull($("#snotes").value.trim())}}); toast("Notiz gespeichert"); });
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
        <tr><th>Trainings</th><td>${w.trainings}${w.last_used ? ` · zuletzt ${fmtDate(w.last_used)}` : ""}</td></tr>
        <tr><th>Schusszähler</th><td>${w.total_shots.toLocaleString("de-DE")} · seit Reinigung ${w.since_cleaning.toLocaleString("de-DE")} ${careBadge(w)}</td></tr></table>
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
        <tr><th>Kaufdatum</th><td>${w.purchase_date ? fmtDate(w.purchase_date) : "–"}</td></tr>
        <tr><th>Optik / Visierung</th><td>${esc(w.optics || "–")}</td></tr>
        <tr><th>Zubehör</th><td>${esc(w.accessories || "–")}</td></tr>
        <tr><th>Status</th><td>${w.active ? "aktiv" : "ausgemustert"}</td></tr></table>${w.notes ? `<p class="small">${esc(w.notes)}</p>` : ""}</section>
      <section class="card"><h2>Passende Munition auf Lager</h2>
        ${w.caliber ? (w.matching_ammo.length ? `<table class="tbl">${w.matching_ammo.map(a => `<tr><td><a href="#/ammo/${a.id}">${esc(a.name)}</a><br><span class="muted small">${esc([a.manufacturer, a.caliber, a.bullet].filter(Boolean).join(" · "))}</span></td>
          <td style="text-align:right"><strong>${a.stock.toLocaleString("de-DE")}</strong> ${a.low ? '<span class="badge red">niedrig</span>' : ""}</td></tr>`).join("")}
          <tr><th>Summe</th><td style="text-align:right"><strong>${w.ammo_stock.toLocaleString("de-DE")}</strong></td></tr></table>`
          : `<p class="muted small">Keine Munition im Kaliber „${esc(w.caliber)}“ angelegt. <a href="#/ammo/new?caliber=${encodeURIComponent(w.caliber)}">Jetzt anlegen</a></p>`)
          : `<p class="muted small">Bitte bei der Waffe ein Kaliber hinterlegen, damit passende Munition angezeigt werden kann.</p>`}</section>
      <section class="card"><h2>Schusszähler & Reinigung</h2>
        <div class="kpis"><div class="kpi"><div class="muted small">Gesamtschusszahl</div><div class="v">${w.total_shots.toLocaleString("de-DE")}</div></div>
          <div class="kpi"><div class="muted small">Seit letzter Reinigung</div><div class="v">${w.since_cleaning.toLocaleString("de-DE")}</div><div class="muted small">${w.last_cleaning ? "am " + fmtDate(w.last_cleaning) : "noch keine Reinigung erfasst"}</div></div></div>
        ${w.clean_interval ? `<div style="margin-top:.7rem"><div class="hbar" style="grid-template-columns:auto 1fr auto"><span class="small">Intervall</span><span class="track"><span class="fill" style="display:block;width:${Math.min(100, w.since_cleaning / w.clean_interval * 100)}%;background:${w.clean_state === "due" ? "var(--acc)" : w.clean_state === "soon" ? "var(--warn)" : "var(--ok)"}"></span></span><span class="small">${w.since_cleaning} / ${w.clean_interval}</span></div>
          ${w.clean_state === "due" ? `<p class="small" style="color:var(--acc)">⚠️ Reinigung fällig – Schwellenwert von ${w.clean_interval} Schuss erreicht.</p>` : w.clean_state === "soon" ? `<p class="small" style="color:var(--warn)">Reinigung bald fällig.</p>` : ""}</div>`
          : `<p class="small muted">Tipp: In den Waffendaten ein Reinigungsintervall (z. B. 500 Schuss) hinterlegen, um einen Hinweis zu erhalten.</p>`}
        <form id="careF" class="row" style="margin-top:.7rem"><input type="date" id="c_date" value="${new Date().toISOString().slice(0, 10)}" style="width:auto" aria-label="Datum">
          <select id="c_kind" style="width:auto" aria-label="Art"><option value="cleaning">Reinigung</option><option value="maintenance">Wartung</option></select>
          <input id="c_note" placeholder="Notiz (optional)" style="flex:1;min-width:140px" aria-label="Notiz"><button type="submit" class="pri">Eintragen</button></form>
        ${w.care.length ? `<table class="tbl small" style="margin-top:.6rem">${w.care.map(c => `<tr><td>${fmtDate(c.date)}</td><td>${c.kind === "cleaning" ? "Reinigung" : "Wartung"}${c.note ? " – " + esc(c.note) : ""}</td><td class="muted">bei ${c.shots_total.toLocaleString("de-DE")}</td><td style="text-align:right"><button type="button" class="sm" data-care="${c.id}" aria-label="Eintrag löschen">✕</button></td></tr>`).join("")}</table>` : ""}
      </section>
      <section class="card"><h2>Dokumente</h2><p class="small muted">Verschlüsselt gespeichert, z. B. Kaufrechnung, WBK-Scan, Herstellerschussbild (max. 10 MB je Datei).</p>
        <div id="docs"><p class="muted small">Lade …</p></div>
        <form id="docF" class="row" style="margin-top:.6rem"><input type="file" id="d_file" required aria-label="Datei" style="flex:1;min-width:160px">
          <select id="d_kind" style="width:auto" aria-label="Art">${Object.entries(DOC_KINDS).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select>
          <button type="submit" class="pri">Hochladen</button></form></section>
      <section class="card"><h2>Visierungs-Tagebuch</h2><p class="small muted">Einstellungen je Distanz, z. B. „12 Klicks hoch“.</p><div id="sights"></div>
        <form id="sightF" class="form" style="margin-top:.5rem">
          <div><label for="si_dist">Distanz m</label><input id="si_dist" type="number" min="1" step="any" required></div>
          <div><label for="si_el">Höhe</label><input id="si_el" maxlength="50" placeholder="+12 Klicks"></div>
          <div><label for="si_wi">Seite</label><input id="si_wi" maxlength="50" placeholder="2 links"></div>
          <div><label for="si_op">Optik / Visier</label><input id="si_op" maxlength="150" value="${esc(w.optics || "")}"></div>
          <div class="full"><label for="si_note">Notiz</label><input id="si_note" maxlength="1000"></div>
          <div class="full"><button type="submit" class="pri">Speichern</button></div></form></section>
      <section class="card"><h2>Trefferbild</h2><p class="small muted">Alle Treffer dieser Waffe übereinandergelegt.</p><a class="btn" href="#/analysis?weapon_id=${id}">Analyse / Heatmap öffnen</a></section>
      <section class="card w-full"><div class="row between"><h2>Leistung mit dieser Waffe</h2><a href="#/results?weapon_id=${id}" class="small">Alle Ergebnisse anzeigen →</a></div>
        ${widgetBody("kpis", d)}<div style="margin-top:.8rem">${lineChart(d.trend.map(p => ({value: p.avg, label: fmtDate(p.date), href: `#/training/${p.id}`})))}</div></section>
    </div>`;
  $("#careF").addEventListener("submit", async e => {
    e.preventDefault();
    try { await api(`/api/weapons/${id}/care`, {method: "POST", json: {date: val("c_date"), kind: val("c_kind"), note: strOrNull(val("c_note"))}}); toast("Eingetragen – Zähler zurückgesetzt"); viewWeapon(id); }
    catch (err) { if (err.message !== "401") toast(err.message); }
  });
  $$("[data-care]").forEach(b => action(b, async () => { if (!confirm("Eintrag löschen?")) return; await api(`/api/weapons/${id}/care/${b.dataset.care}`, {method: "DELETE"}); viewWeapon(id); }));
  const loadDocs = async () => {
    const docs = await api(`/api/weapons/${id}/docs`);
    $("#docs").innerHTML = docs.length ? `<table class="tbl small">${docs.map(x => `<tr><td><a href="/api/weapon-docs/${x.id}?inline=true" target="_blank" rel="noopener">${esc(x.name)}</a><br><span class="muted">${DOC_KINDS[x.kind] || ""} · ${fmtBytes(x.size)} · ${fmtDate(x.created_at)}</span></td>
      <td style="text-align:right;white-space:nowrap"><a class="btn sm" href="/api/weapon-docs/${x.id}" download aria-label="Herunterladen">⬇</a> <button type="button" class="sm" data-doc="${x.id}" aria-label="Löschen">✕</button></td></tr>`).join("")}</table>` : `<p class="muted small">Noch keine Dokumente.</p>`;
    $$("[data-doc]").forEach(b => action(b, async () => { if (!confirm("Dokument endgültig löschen?")) return; await api(`/api/weapon-docs/${b.dataset.doc}`, {method: "DELETE"}); loadDocs(); }));
  };
  loadDocs();
  const loadSights = async () => {
    const ss = await api(`/api/weapons/${id}/sights`);
    $("#sights").innerHTML = ss.length ? `<table class="tbl small"><tr><th>Distanz</th><th>Höhe</th><th>Seite</th><th>Optik</th><th></th></tr>${ss.map(x => `<tr><td>${fmt(x.distance, 0)} m</td><td>${esc(x.elevation || "–")}</td><td>${esc(x.windage || "–")}</td><td>${esc(x.optic || "")}${x.note ? `<br><span class="muted">${esc(x.note)} · ${fmtDate(x.date)}</span>` : ""}</td><td><button type="button" class="sm" data-sight="${x.id}" aria-label="Löschen">✕</button></td></tr>`).join("")}</table>` : `<p class="muted small">Noch keine Einträge.</p>`;
    $$("[data-sight]").forEach(b => action(b, async () => { await api(`/api/weapons/${id}/sights/${b.dataset.sight}`, {method: "DELETE"}); loadSights(); }));
  };
  loadSights();
  $("#sightF").addEventListener("submit", async e => {
    e.preventDefault();
    try { await api(`/api/weapons/${id}/sights`, {method: "POST", json: {distance: numOrNull(val("si_dist")), elevation: strOrNull(val("si_el")), windage: strOrNull(val("si_wi")), optic: strOrNull(val("si_op")), note: strOrNull(val("si_note"))}}); e.target.reset(); loadSights(); }
    catch (err) { if (err.message !== "401") toast(err.message); }
  });
  $("#docF").addEventListener("submit", async e => {
    e.preventDefault();
    const f = $("#d_file").files[0]; if (!f) return;
    if (f.size > 10 * 1024 * 1024) return toast("Datei größer als 10 MB");
    const fd = new FormData(); fd.append("file", f); fd.append("kind", val("d_kind"));
    try { await api(`/api/weapons/${id}/docs`, {method: "POST", body: fd}); toast("Dokument verschlüsselt gespeichert"); $("#d_file").value = ""; loadDocs(); }
    catch (err) { if (err.message !== "401") toast(err.message); }
  });
}
const DOC_KINDS = {invoice: "Rechnung", wbk: "WBK / Behörde", target: "Schussbild", manual: "Anleitung", other: "Sonstiges"};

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
    <div><label for="w_buy">Kaufdatum</label><input id="w_buy" type="date" value="${esc(w.purchase_date)}"></div>
    <div><label for="w_optics">Optik / Visierung</label><input id="w_optics" value="${esc(w.optics)}" placeholder="z. B. Diopter, ZF 3-12x50"></div>
    <div><label for="w_init">Schusszahl vor Erfassung</label><input id="w_init" type="number" min="0" step="1" value="${w.initial_shots ?? 0}"><p class="small muted">Wird zum Gesamtschusszähler addiert.</p></div>
    <div><label for="w_clean">Reinigungshinweis alle … Schuss</label><input id="w_clean" type="number" min="1" step="1" value="${w.clean_interval ?? ""}" placeholder="z. B. 500"></div>
    <div class="full"><label for="w_acc">Zubehör</label><input id="w_acc" value="${esc(w.accessories)}" placeholder="z. B. Riemen, Handstopp, Koffer"></div>
    <div><label class="check" style="margin-top:1.6rem"><input type="checkbox" id="w_active" ${w.active ? "checked" : ""}> aktiv (in Auswahl anzeigen)</label></div>
    <div class="full"><label for="w_notes">Notizen</label><textarea id="w_notes" rows="3">${esc(w.notes)}</textarea></div></div>
  <div class="row" style="margin-top:1rem"><button class="pri" type="submit">Speichern</button><a class="btn" href="${id ? `#/weapon/${id}` : "#/weapons"}">Abbrechen</a>
    ${id ? `<button type="button" class="danger" id="wdel">Löschen</button>` : ""}</div></form>`;
  $("#w_target").addEventListener("change", e => { const t = TARGETS[e.target.value]; if (t && !val("w_dist")) $("#w_dist").value = t.distance; if (t && !val("w_calmm")) $("#w_calmm").value = t.caliber; });
  $("#wf").addEventListener("submit", async e => {
    e.preventDefault();
    const body = {name: val("w_name"), category: val("w_cat"), manufacturer: strOrNull(val("w_man")), model: strOrNull(val("w_model")),
      caliber: strOrNull(val("w_cal")), caliber_mm: numOrNull(val("w_calmm")), default_target: strOrNull(val("w_target")),
      default_distance: numOrNull(val("w_dist")), serial: strOrNull(val("w_serial")), notes: strOrNull(val("w_notes")), active: $("#w_active").checked,
      purchase_date: strOrNull(val("w_buy")), optics: strOrNull(val("w_optics")), accessories: strOrNull(val("w_acc")),
      initial_shots: parseInt(val("w_init") || "0", 10) || 0, clean_interval: val("w_clean") ? parseInt(val("w_clean"), 10) : null};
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
      ${items.map(a => `<tr data-id="${a.id}"><td><a href="#/ammo/${a.id}">${esc(a.name)}</a><br><span class="muted small">${esc(a.manufacturer || "")}</span></td><td class="small">${esc(a.bullet || "–")}${a.lot ? `<br><span class="muted">Los ${esc(a.lot)}</span>` : ""}</td>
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
    <div><label for="a_lot">Losnummer</label><input id="a_lot" value="${esc(a.lot)}" placeholder="z. B. 2231-07"></div>
    ${id ? "" : `<div><label for="a_stock">Anfangsbestand</label><input id="a_stock" type="number" min="0" step="1" value="0"></div>`}
    <div><label for="a_min">Mindestbestand (Warnung ab ≤)</label><input id="a_min" type="number" min="0" step="1" value="${a.min_stock ?? ""}"></div>
    <div><label for="a_ppr">Preis pro Schuss in €</label><input id="a_ppr" type="number" min="0" step="0.001" inputmode="decimal" value="${a.price_per_round ?? ""}" placeholder="wird beim Zugang mit Preis berechnet"></div>
    <div class="full"><label class="check"><input type="checkbox" id="a_reload" ${a.reload ? "checked" : ""}> Wiederladung (Laborierung erfassen)</label></div>
    <div class="full form" id="a_load" style="padding:0;${a.reload ? "" : "display:none"}">
      <div><label for="a_powder">Pulver</label><input id="a_powder" maxlength="100" value="${esc(a.powder)}" placeholder="z. B. Vihtavuori N140"></div>
      <div><label for="a_charge">Ladung</label><input id="a_charge" maxlength="50" value="${esc(a.charge)}" placeholder="z. B. 24,5 gr"></div>
      <div><label for="a_primer">Zündhütchen</label><input id="a_primer" maxlength="100" value="${esc(a.primer)}"></div>
      <div><label for="a_oal">OAL / COAL</label><input id="a_oal" maxlength="50" value="${esc(a.oal)}" placeholder="z. B. 71,1 mm"></div>
      <div class="full"><label for="a_case">Hülse / Vorbereitung</label><input id="a_case" maxlength="200" value="${esc(a.case_info)}" placeholder="z. B. Lapua, 3× geladen, getrimmt"></div></div>
    <div class="full"><label for="a_notes">Notizen</label><textarea id="a_notes" rows="2">${esc(a.notes)}</textarea></div></div>
    <div class="row" style="margin-top:1rem"><button class="pri" type="submit">Speichern</button>${id ? `<button type="button" class="danger" id="adel">Löschen</button>` : `<a class="btn" href="#/ammo">Abbrechen</a>`}</div></form>
  ${id ? `<div><div class="card"><div class="muted small">Lagerbestand</div><div class="stock">${a.stock.toLocaleString("de-DE")} ${a.low ? '<span class="badge red">niedrig</span>' : ""}</div>
      ${a.low ? `<p class="small" style="color:var(--acc)">⚠️ Mindestbestand von ${a.min_stock} erreicht – Nachkauf einplanen.</p>` : ""}
      <div class="row" style="margin-top:.6rem;flex-wrap:nowrap"><input id="adj" type="number" step="1" placeholder="Anzahl" aria-label="Anzahl"><input id="adjr" placeholder="Grund (optional)" aria-label="Grund"></div>
      <input id="adjp" type="number" min="0" step="0.01" inputmode="decimal" placeholder="Gesamtpreis € bei Zugang (optional)" aria-label="Gesamtpreis" style="margin-top:.5rem">
      ${a.price_per_round != null ? `<p class="small muted">Aktuell ${fmt(a.price_per_round, 3)} € pro Schuss</p>` : ""}
      <div class="row" style="margin-top:.5rem"><button type="button" class="pri" id="adin">+ Zugang</button><button type="button" id="adout">− Abgang</button></div>
      ${a.weapons.length ? `<p class="small muted" style="margin-top:.8rem">Passend für: ${a.weapons.map(w => `<a href="#/weapon/${w.id}">${esc(w.name)}</a>`).join(", ")}</p>` : ""}</div>
    <div class="card"><h2>Buchungen</h2>${a.moves.length ? `<table class="tbl small">${a.moves.map(m => `<tr><td>${fmtDate(m.created_at)}</td><td>${m.training_id ? `<a href="#/training/${m.training_id}">${esc(m.reason)}</a>` : esc(m.reason || "")}</td>
      <td style="text-align:right;color:${m.delta < 0 ? "var(--acc)" : "var(--ok)"}">${m.delta > 0 ? "+" : ""}${m.delta}</td></tr>`).join("")}</table>` : `<p class="muted small">Keine Buchungen.</p>`}</div></div>` : ""}</div>`;
  $("#a_reload").addEventListener("change", () => { $("#a_load").style.display = $("#a_reload").checked ? "" : "none"; });
  $("#af").addEventListener("submit", async e => {
    e.preventDefault();
    const body = {name: val("a_name"), manufacturer: strOrNull(val("a_man")), caliber: strOrNull(val("a_cal")), bullet: strOrNull(val("a_bullet")), lot: strOrNull(val("a_lot")),
      min_stock: val("a_min") === "" ? null : parseInt(val("a_min"), 10), notes: strOrNull(val("a_notes")),
      price_per_round: numOrNull(val("a_ppr")), reload: $("#a_reload").checked, powder: strOrNull(val("a_powder")), charge: strOrNull(val("a_charge")),
      primer: strOrNull(val("a_primer")), oal: strOrNull(val("a_oal")), case_info: strOrNull(val("a_case"))};
    if (!id) body.stock = parseInt(val("a_stock") || "0", 10) || 0;
    try { const r = await api(id ? `/api/ammo/${id}` : "/api/ammo", {method: id ? "PATCH" : "POST", json: body}); toast("Gespeichert"); location.hash = `#/ammo/${r.id}`; if (id) viewAmmo(id); }
    catch (err) { if (err.message !== "401") toast(err.message); }
  });
  if (id) {
    const adj = sign => async () => {
      const n = parseInt(val("adj"), 10);
      if (!(n > 0)) return toast("Bitte eine positive Anzahl eingeben");
      await api(`/api/ammo/${id}/adjust`, {method: "POST", json: {delta: sign * n, reason: strOrNull(val("adjr")), price: sign > 0 ? numOrNull(val("adjp")) : null}}); viewAmmo(id);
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
    <div class="row"><input id="tname" placeholder="Name, z. B. Handy-App" maxlength="80" aria-label="Token-Name" style="flex:1;min-width:160px">
      <select id="texp" style="width:auto" aria-label="Gültigkeit"><option value="">unbegrenzt gültig</option><option value="30">30 Tage</option><option value="90">90 Tage</option><option value="365" selected>1 Jahr</option></select>
      <button class="pri" type="button" id="tnew">Erstellen</button></div>
    <p class="muted small">API-Tokens funktionieren auch bei aktivierter MFA bzw. SSO – ideal für die eigene App. Jederzeit widerrufbar.</p>
    <div id="tout"></div>
    <ul class="list" style="margin-top:.8rem">${toks.map(k => `<li class="row between" style="padding:.5rem 0"><span>${esc(k.name)}<br><span class="muted small">erstellt ${fmtDate(k.created_at)} · zuletzt genutzt ${k.last_used ? fmtDate(k.last_used) : "nie"} · ${k.expires_at ? "gültig bis " + fmtDate(k.expires_at) : "unbegrenzt"}</span></span><button class="danger sm" type="button" data-tdel="${k.id}">Widerrufen</button></li>`).join("") || `<li class="muted small" style="padding:.5rem 0">Keine Tokens</li>`}</ul></section>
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
    const r = await api("/api/tokens", {method: "POST", json: {name: val("tname") || "App", expires_days: val("texp") ? +val("texp") : null}});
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
  $view.innerHTML = `${adminTabs("users")}<div class="row between"><h1>Benutzerverwaltung</h1><button type="button" class="pri" id="unew">+ Benutzer anlegen</button></div>
  <p class="muted small">Hilfe bei gesperrten Konten: „Bearbeiten“ → neues Passwort setzen, Reset-Mail senden, Sperre aufheben oder MFA zurücksetzen.</p>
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
        ${!isNew ? `<button type="button" id="uunlock">Sperre aufheben</button>` : ""}
        ${!isNew && u.has_password && u.email ? `<button type="button" id="ureset">Reset-Mail senden</button>` : ""}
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
    if ($("#uunlock")) action($("#uunlock"), async () => { await api(`/api/admin/users/${u.id}/unlock`, {method: "POST"}); toast("Login-Sperre aufgehoben"); });
    if ($("#ureset")) action($("#ureset"), async () => { await api(`/api/admin/users/${u.id}/send-reset`, {method: "POST"}); toast("E-Mail zum Zurücksetzen gesendet an " + u.email); });
    if ($("#umfa")) action($("#umfa"), async () => { if (!confirm("MFA dieses Benutzers zurücksetzen? Er muss sie danach neu einrichten.")) return; await api(`/api/admin/users/${u.id}/reset-mfa`, {method: "POST"}); toast("MFA zurückgesetzt"); viewUsers(); });
    if ($("#udel")) action($("#udel"), async () => { if (!confirm(`Benutzer „${u.username || u.name}“ inkl. aller Trainings, Waffen und Munition endgültig löschen?`)) return; await api(`/api/admin/users/${u.id}`, {method: "DELETE"}); toast("Benutzer gelöscht"); viewUsers(); });
  };
  $("#unew").addEventListener("click", () => form(null));
  $$("[data-edit]").forEach(b => b.addEventListener("click", () => form(users.find(u => u.id === +b.dataset.edit))));
}

// ============================================================ Offline-Modus (Warteschlange in IndexedDB)
const API_CACHE = "visiox-api-v1";
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open("visiox", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("outbox", {keyPath: "id", autoIncrement: true});
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function obTx(mode, fn) {
  const db = await idb();
  return new Promise((res, rej) => {
    const tx = db.transaction("outbox", mode), req = fn(tx.objectStore("outbox"));
    tx.oncomplete = () => res(req ? req.result : undefined); tx.onerror = () => rej(tx.error);
  });
}
const outbox = {
  add: item => obTx("readwrite", st => st.add({...item, created: Date.now()})),
  all: async () => ((await obTx("readonly", st => st.getAll())) || []).filter(i => !ME || i.uid === ME.id).sort((a, b) => a.id - b.id),
  del: id => obTx("readwrite", st => st.delete(id)),
};
const idMap = () => JSON.parse(localStorage.getItem("vx_idmap") || "{}");
async function updateOutboxBanner() {
  const el = $("#obanner"); if (!el || !ME) return;
  let n = 0; try { n = (await outbox.all()).length; } catch {}
  el.hidden = !n && navigator.onLine;
  el.innerHTML = !navigator.onLine ? `📴 Offline – Eingaben werden lokal gespeichert${n ? ` (${n} wartend)` : ""}.`
    : `⏳ ${n} Eintrag/Einträge warten auf Synchronisierung. <button type="button" class="sm" id="obsync">Jetzt synchronisieren</button>`;
  $("#obsync")?.addEventListener("click", syncOutbox);
}
let syncing = false;
async function syncOutbox() {
  if (syncing || !ME || !navigator.onLine) return updateOutboxBanner();
  syncing = true; let done = 0;
  try {
    const map = idMap();
    for (const it of await outbox.all()) {
      try {
        if (it.type === "training") {
          const r = await api("/api/trainings", {method: "POST", json: it.body});
          map[it.localId] = r.id; localStorage.setItem("vx_idmap", JSON.stringify(map));
        } else {
          const tid = String(it.trainingId).startsWith("L") ? map[it.trainingId] : it.trainingId;
          if (!tid) continue;
          const fd = new FormData();
          if (it.blob) fd.append("image", it.blob, "scheibe.jpg");
          if (it.manual_total != null) fd.append("manual_total", it.manual_total);
          if (it.manual_shots != null) fd.append("manual_shots", it.manual_shots);
          if (it.notes) fd.append("notes", it.notes);
          await api(`/api/trainings/${tid}/series`, {method: "POST", body: fd});
        }
        await outbox.del(it.id); done++;
      } catch (e) {
        if (isOfflineErr(e) || e.message === "401") break;
        toast("Synchronisierung: " + e.message);
        if (/nicht gefunden|ungültig/i.test(e.message)) await outbox.del(it.id);
      }
    }
  } finally { syncing = false; }
  if (done) {
    toast(`${done} Offline-Eintrag/Einträge synchronisiert`);
    const m = location.hash.match(/^#\/offline\/(L\d+)/);
    if (m && idMap()[m[1]]) location.hash = `#/training/${idMap()[m[1]]}`; else route();
  }
  updateOutboxBanner();
}
window.addEventListener("online", () => { updateOutboxBanner(); syncOutbox(); });
window.addEventListener("offline", updateOutboxBanner);
setInterval(() => { if (navigator.onLine) syncOutbox(); }, 60000);

function manualPrompt() {
  const t = prompt("Ringe dieses Durchgangs (z. B. 96 oder 98,4):"); if (t === null) return null;
  const sh = prompt("Anzahl Schuss:", "10"); if (sh === null) return null;
  const total = numOrNull(t), shots = parseInt(sh, 10);
  if (total == null || !(shots >= 0)) { toast("Ungültige Eingabe"); return null; }
  return {manual_total: total, manual_shots: shots};
}

async function viewOfflineTraining(localId) {
  if (idMap()[localId]) { location.hash = `#/training/${idMap()[localId]}`; return; }
  const items = await outbox.all();
  const t = items.find(i => i.type === "training" && i.localId === localId);
  if (!t) { $view.innerHTML = `<div class="card">Offline-Eintrag nicht gefunden (evtl. bereits synchronisiert). <a href="#/results">Zu den Ergebnissen</a></div>`; return; }
  const ser = items.filter(i => i.type === "series" && i.trainingId === localId);
  const b = t.body;
  $view.innerHTML = `<h1>${fmtDate(b.date)} · ${esc(EVENT_TYPES[b.event_type] || "Training")} <span class="badge warn">offline</span></h1>
    <div class="card"><p>Dieses Training ist lokal auf dem Gerät gespeichert und wird automatisch hochgeladen und ausgewertet, sobald wieder eine Verbindung besteht.</p>
      <p class="small muted">${esc([b.event_name, TARGETS[b.target_type]?.name, b.distance ? fmt(b.distance, 0) + " m" : "", b.location].filter(Boolean).join(" · "))}</p></div>
    <div class="card"><h2>Durchgänge (${ser.length})</h2>
      <ul class="list">${ser.map((x, i) => `<li style="padding:.5rem 0">Durchgang ${i + 1}: ${x.blob ? "📷 Foto (Auswertung folgt)" : `${fmt(x.manual_total, 1)} Ringe · ${x.manual_shots} Schuss`}</li>`).join("") || `<li class="muted small" style="padding:.5rem 0">Noch keine Durchgänge</li>`}</ul>
      <div class="row" style="margin-top:.6rem">
        <label class="btn pri" style="margin:0">📷 Foto aufnehmen<input id="ocam" type="file" accept="image/*" capture="environment" hidden></label>
        <label class="btn" style="margin:0">🖼️ Bild(er) wählen<input id="opick" type="file" accept="image/*" multiple hidden></label>
        <button type="button" id="oman">✏️ Ergebnis eintragen</button><button type="button" id="osync">Jetzt synchronisieren</button></div></div>`;
  const addFiles = async files => { for (const f of files) await outbox.add({type: "series", trainingId: localId, blob: await shrinkImage(f), uid: ME.id}); toast("Lokal gespeichert"); updateOutboxBanner(); viewOfflineTraining(localId); };
  for (const el of ["ocam", "opick"]) $("#" + el).addEventListener("change", e => e.target.files.length && addFiles([...e.target.files]));
  $("#oman").addEventListener("click", async () => { const m = manualPrompt(); if (!m) return; await outbox.add({type: "series", trainingId: localId, ...m, uid: ME.id}); viewOfflineTraining(localId); updateOutboxBanner(); });
  $("#osync").addEventListener("click", syncOutbox);
}

// ============================================================ Analyse: Ghost-Target / Heatmap
function dirText(mx, my, t) {
  const tol = t.step_d * 0.08, parts = [];
  if (Math.abs(my) > tol) parts.push(`${fmt(Math.abs(my), 1)} mm ${my > 0 ? "tief" : "hoch"}`);
  if (Math.abs(mx) > tol) parts.push(`${fmt(Math.abs(mx), 1)} mm ${mx > 0 ? "rechts" : "links"}`);
  return parts.length ? parts.join(", ") : "zentriert";
}
async function viewAnalysis() {
  const q = hashQuery();
  const filters = Object.fromEntries(["days", "weapon_id", "category", "distance", "ammo_id", "target_type", "event_type", "discipline_id"].map(k => [k, q.get(k) || ""]));
  const d = await api("/api/analysis" + qs(filters));
  const opts = JSON.parse(localStorage.getItem("vx_an_opts") || '{"heat":true,"dots":true,"mpis":false}');
  $view.innerHTML = `<div class="row between"><h1>Analyse – Ghost-Target & Heatmap</h1><a class="btn" href="#/compare">Vergleichen</a></div>
    <div class="card" id="afilter"></div>
    <div class="editor"><div class="card" id="ghost"></div>
      <div><div class="card" id="astats"></div>
        <div class="card"><h2>Anzeige</h2>
          <label class="check"><input type="checkbox" id="o_heat" ${opts.heat ? "checked" : ""}> Heatmap</label>
          <label class="check"><input type="checkbox" id="o_dots" ${opts.dots ? "checked" : ""}> Einzeltreffer</label>
          <label class="check"><input type="checkbox" id="o_mpis" ${opts.mpis ? "checked" : ""}> Trefferlage je Training</label></div></div></div>
    <div class="card"><h2>Trefferlage & Streuung je Training</h2><div id="aper"></div></div>`;
  await filterBar($("#afilter"), filters, f => { location.hash = "#/analysis" + qs(f); });
  const t = TARGETS[d.target_type];
  if (!t || !d.hits.length) {
    $("#ghost").innerHTML = `<p class="muted">Keine digitalisierten Treffer für diese Auswahl. Filter anpassen oder Scheibe wählen.</p>`;
    $("#astats").innerHTML = ""; $("#aper").innerHTML = ""; return;
  }
  const cal = t.caliber;
  const draw = () => {
    const vb = t.ring1_d / 2 * 1.08, g = d.group;
    const heat = opts.heat ? d.hits.map(h => `<circle cx="${h.x}" cy="${h.y}" r="${cal * 1.8}" fill="url(#hg)"/>`).join("") : "";
    const dots = opts.dots ? d.hits.map(h => `<circle cx="${h.x}" cy="${h.y}" r="${cal * 0.16}" fill="#ffd166" stroke="#000" stroke-width="${cal * 0.04}"><title>${fmtDate(h.date)}</title></circle>`).join("") : "";
    const mpis = opts.mpis ? d.per_training.map(p => `<a href="#/training/${p.id}"><circle cx="${p.mpi_x}" cy="${p.mpi_y}" r="${cal * 0.3}" fill="#4dabf7" stroke="#fff" stroke-width="${cal * 0.05}"><title>${fmtDate(p.date)}: ${p.n} Treffer</title></circle></a>`).join("") : "";
    const c = cal;
    $("#ghost").innerHTML = `<svg viewBox="${-vb} ${-vb} ${2 * vb} ${2 * vb}" font-family="Arial,sans-serif" role="img" aria-label="Ghost-Target" style="width:100%;height:auto;border-radius:8px">
      <defs><radialGradient id="hg"><stop offset="0" stop-color="#ff1f3d" stop-opacity="${Math.max(0.08, Math.min(0.5, 6 / d.hits.length))}"/><stop offset="1" stop-color="#ff1f3d" stop-opacity="0"/></radialGradient></defs>
      <rect x="${-vb}" y="${-vb}" width="${2 * vb}" height="${2 * vb}" fill="#f4f1ea"/>${ringsSVG(t)}${heat}${dots}${mpis}
      <circle cx="${g.mpi_x}" cy="${g.mpi_y}" r="${g.mean_radius}" fill="none" stroke="#2a9d8f" stroke-width="${c * 0.1}" stroke-dasharray="${c * 0.4} ${c * 0.3}"/>
      <g stroke="#2a9d8f" stroke-width="${c * 0.2}"><line x1="${g.mpi_x - c}" y1="${g.mpi_y}" x2="${g.mpi_x + c}" y2="${g.mpi_y}"/><line x1="${g.mpi_x}" y1="${g.mpi_y - c}" x2="${g.mpi_x}" y2="${g.mpi_y + c}"/></g></svg>`;
  };
  const g = d.group;
  $("#astats").innerHTML = `<h2>${esc(t.name)}</h2><table class="tbl">
    <tr><th>Trainings</th><td>${d.trainings}</td></tr><tr><th>Treffer</th><td>${d.hits.length}</td></tr>
    <tr><th>Mittlere Trefferlage</th><td><strong>${dirText(g.mpi_x, g.mpi_y, t)}</strong></td></tr>
    <tr><th>Mittlerer Radius</th><td>${fmt(g.mean_radius, 1)} mm${d.mean_radius_moa ? ` (${fmt(d.mean_radius_moa, 2)} MOA)` : ""}</td></tr>
    <tr><th>Max. Streuung</th><td>${fmt(g.spread, 1)} mm</td></tr></table>
    <p class="small muted">Türkises Kreuz = mittlere Trefferlage aller Schüsse, gestrichelter Kreis = mittlerer Radius.${Math.hypot(g.mpi_x, g.mpi_y) > t.step_d * 0.3 ? " Die Lage weicht deutlich von der Mitte ab – Visierung oder Abzugsverhalten prüfen." : ""}</p>`;
  $("#aper").innerHTML = d.per_training.length ? `<div class="tbl-wrap"><table class="tbl"><tr><th>Datum</th><th>Treffer</th><th>Trefferlage</th><th>Streukreis</th><th>Mittl. Radius</th></tr>
    ${d.per_training.slice().reverse().map(p => `<tr><td><a href="#/training/${p.id}">${fmtDate(p.date)}</a></td><td>${p.n}</td><td>${dirText(p.mpi_x, p.mpi_y, t)}</td><td>${fmt(p.spread, 1)} mm</td><td>${fmt(p.mean_radius, 1)} mm</td></tr>`).join("")}</table></div>`
    + `<div style="margin-top:.8rem">${lineChart(d.per_training.map(p => ({value: p.mean_radius, label: fmtDate(p.date), href: `#/training/${p.id}`})), {label: "Mittlerer Radius", h: 180})}<p class="muted small">Verlauf mittlerer Radius (mm) – kleiner ist besser.</p></div>` : "";
  for (const k of ["heat", "dots", "mpis"]) $("#o_" + k).addEventListener("change", e => { opts[k] = e.target.checked; localStorage.setItem("vx_an_opts", JSON.stringify(opts)); draw(); });
  draw();
}

// ============================================================ Admin: System (E-Mail, Backup)
function adminTabs(active) {
  return `<div class="tabs"><a class="btn ${active === "users" ? "pri" : ""}" href="#/admin/users">Benutzer</a><a class="btn ${active === "system" ? "pri" : ""}" href="#/admin/system">E-Mail & Backup</a><a class="btn ${active === "legal" ? "pri" : ""}" href="#/admin/legal">Rechtliches & Registrierung</a><a class="btn ${active === "audit" ? "pri" : ""}" href="#/admin/audit">Protokoll</a></div>`;
}
const fmtBytes = b => b > 1e9 ? fmt(b / 1e9, 2) + " GB" : b > 1e6 ? fmt(b / 1e6, 1) + " MB" : fmt(b / 1e3, 0) + " KB";
async function viewSystem() {
  if (!ME.is_admin) { $view.innerHTML = `<div class="card">Nur für Administratoren.</div>`; return; }
  const [m, sys] = await Promise.all([api("/api/admin/mail"), api("/api/admin/system")]);
  const opt = (v, l, cur) => `<option value="${v}" ${cur === v ? "selected" : ""}>${l}</option>`;
  $view.innerHTML = `${adminTabs("system")}<h1>E-Mail & Backup</h1><div class="dash">
  <section class="card"><h2>E-Mail-Versand (SMTP)</h2><p class="muted small">Wird für „Passwort vergessen“ und Reset-Mails durch Admins verwendet.</p>
    <form id="mf" class="form">
      <div><label for="m_host">SMTP-Server</label><input id="m_host" value="${esc(m.smtp_host)}" placeholder="smtp.office365.com"></div>
      <div><label for="m_port">Port</label><input id="m_port" type="number" min="1" max="65535" value="${m.smtp_port || 587}"></div>
      <div><label for="m_sec">Verschlüsselung</label><select id="m_sec">${opt("starttls", "STARTTLS (meist Port 587)", m.smtp_security)}${opt("ssl", "SSL/TLS (meist Port 465)", m.smtp_security)}${opt("none", "keine (nur intern!)", m.smtp_security)}</select></div>
      <div><label for="m_user">Benutzername</label><input id="m_user" value="${esc(m.smtp_user)}" autocomplete="off"></div>
      <div><label for="m_pw">Passwort</label><input id="m_pw" type="password" autocomplete="new-password" placeholder="${m.has_password ? "•••••• (gespeichert – leer lassen = unverändert)" : ""}"></div>
      <div><label for="m_from">Absender-Adresse</label><input id="m_from" type="email" value="${esc(m.smtp_from)}" placeholder="visiox@example.de"></div>
      <div><label for="m_name">Absender-Name</label><input id="m_name" value="${esc(m.smtp_from_name)}" placeholder="VisioX"></div>
      <div class="full row"><button type="submit" class="pri">Speichern</button>${m.has_password ? `<label class="check small"><input type="checkbox" id="m_clear"> gespeichertes Passwort löschen</label>` : ""}</div></form>
    <div class="row" style="margin-top:1rem;border-top:1px solid var(--bd);padding-top:1rem"><input id="m_to" type="email" placeholder="Empfänger für Test-Mail" value="${esc(ME.email)}" style="flex:1;min-width:180px" aria-label="Empfänger">
      <button type="button" id="m_test">Test-Mail senden</button></div></section>
  <section class="card"><h2>Backup & Wiederherstellung</h2>
    <table class="tbl small"><tr><th>Version</th><td>${esc(sys.version)}</td></tr><tr><th>Datenbank</th><td>${fmtBytes(sys.db_size)}</td></tr>
      <tr><th>Scheibenbilder</th><td>${sys.images} (${fmtBytes(sys.images_size)})</td></tr><tr><th>Benutzer / Trainings</th><td>${sys.users} / ${sys.trainings}</td></tr></table>
    <p class="small muted">Das Backup enthält die komplette Datenbank (alle Benutzer, Ergebnisse, Waffen, Munition, Einstellungen) und alle hochgeladenen Bilder als ZIP.</p>
    <a class="btn pri" href="/api/admin/backup" download>⬇️ Backup herunterladen</a>
    <div style="margin-top:1.2rem;border-top:1px solid var(--bd);padding-top:1rem"><h2>Wiederherstellen</h2>
      <p class="small" style="color:var(--acc)">Achtung: Ersetzt <strong>alle</strong> aktuellen Daten und Bilder durch den Stand des Backups. Vorher ein aktuelles Backup herunterladen!</p>
      <input type="file" id="r_file" accept=".zip,.enc,application/zip" aria-label="Backup-Datei"><input type="password" id="r_pw" placeholder="Backup-Passwort (nur bei .enc)" autocomplete="off" style="margin-top:.5rem" aria-label="Backup-Passwort"><button type="button" class="danger" id="r_go" style="margin-top:.6rem">Backup wiederherstellen</button>
      <p class="small muted" id="r_stat"></p></div></section>
  <section class="card w-full"><h2>Automatische Backups</h2><div id="sched"><p class="muted small">Lade …</p></div></section></div>`;
  loadSchedule();
  $("#mf").addEventListener("submit", async e => {
    e.preventDefault();
    const body = {smtp_host: strOrNull(val("m_host")), smtp_port: parseInt(val("m_port"), 10) || 587, smtp_security: val("m_sec"),
      smtp_user: strOrNull(val("m_user")), smtp_from: strOrNull(val("m_from")), smtp_from_name: strOrNull(val("m_name"))};
    if ($("#m_pw").value) body.smtp_password = $("#m_pw").value;
    if ($("#m_clear")?.checked) body.smtp_password = "";
    try { await api("/api/admin/mail", {method: "PUT", json: body}); toast("E-Mail-Einstellungen gespeichert"); viewSystem(); }
    catch (err) { if (err.message !== "401") toast(err.message); }
  });
  action($("#m_test"), async () => { await api("/api/admin/mail/test", {method: "POST", json: {to: val("m_to")}}); toast("Test-Mail gesendet an " + val("m_to")); });
  action($("#r_go"), async () => {
    const f = $("#r_file").files[0];
    if (!f) return toast("Bitte eine Backup-Datei (ZIP) auswählen");
    if (!confirm("Wirklich ALLE aktuellen Daten durch das Backup ersetzen?")) return;
    $("#r_stat").textContent = "Stelle wieder her …";
    const fd = new FormData(); fd.append("file", f); if ($("#r_pw").value) fd.append("password", $("#r_pw").value);
    const r = await api("/api/admin/restore", {method: "POST", body: fd});
    $("#r_stat").textContent = `Wiederhergestellt: Backup vom ${r.backup_created}, ${r.images} Bilder.`;
    try { await caches.delete(API_CACHE); } catch {}
    toast("Backup wiederhergestellt – bitte ggf. neu anmelden"); setTimeout(() => location.reload(), 1500);
  });
}

// ============================================================ Start
async function boot() {
  if (location.hash.startsWith("#/reset")) { return showReset(hashQuery().get("token") || ""); }
  const lg = location.hash.match(/^#\/legal\/(\w+)/); if (lg) return showLegalPage(lg[1]);
  try {
    if (!Object.keys(TARGETS).length) (await fetch("/api/targets").then(r => r.json())).forEach(t => TARGETS[t.key] = t);
    ME = await api("/api/me");
  } catch (e) { if (e.message !== "401") $view.innerHTML = `<div class="card">Server nicht erreichbar.</div>`; return; }
  if (ME.must_change_pw) return showForcedPassword();
  if (ME.mfa_setup_required) return showForcedMfa();
  if (ME.terms_required) return showTermsGate();
  route();
  updateOutboxBanner(); syncOutbox();
}

// ============================================================ Admin: geplante Backups
async function loadSchedule() {
  const s = await api("/api/admin/backup-schedule");
  const opt = (v, l, cur) => `<option value="${v}" ${String(cur) === String(v) ? "selected" : ""}>${l}</option>`;
  $("#sched").innerHTML = `<form id="bsf" class="form">
      <div><label for="b_mode">Zeitplan</label><select id="b_mode">${opt("off", "aus", s.backup_schedule)}${opt("daily", "täglich", s.backup_schedule)}${opt("weekly", "wöchentlich", s.backup_schedule)}</select></div>
      <div><label for="b_hour">Frühestens ab (Uhr)</label><input id="b_hour" type="number" min="0" max="23" value="${s.backup_hour}"></div>
      <div><label for="b_keep">Aufbewahren (Anzahl)</label><input id="b_keep" type="number" min="1" max="100" value="${s.backup_keep}"></div>
      <div><label for="b_url">WebDAV-Ziel (optional)</label><input id="b_url" value="${esc(s.webdav_url)}" placeholder="https://cloud.example.de/remote.php/dav/files/user/visiox"></div>
      <div><label for="b_user">WebDAV-Benutzer</label><input id="b_user" value="${esc(s.webdav_user)}" autocomplete="off"></div>
      <div><label for="b_enc">Backup-Passwort (Verschlüsselung)</label><input id="b_enc" type="password" autocomplete="new-password" placeholder="${s.encrypted ? "•••••• (aktiv – leer lassen = unverändert)" : "leer = unverschlüsselt"}">
        ${s.encrypted ? `<label class="check small"><input type="checkbox" id="b_enc_off"> Verschlüsselung abschalten</label>` : ""}</div>
      <div><label for="b_pw">WebDAV-Passwort</label><input id="b_pw" type="password" autocomplete="new-password" placeholder="${s.has_webdav_password ? "•••••• (gespeichert)" : ""}"></div>
      <div class="full row"><button type="submit" class="pri">Speichern</button><button type="button" id="b_run">Jetzt sichern</button></div></form>
    <p class="small muted">Mit Backup-Passwort werden alle Backups (auch der Download) mit AES-256 verschlüsselt (Endung .enc). <strong>Passwort gut aufbewahren</strong> – ohne es ist keine Wiederherstellung möglich. Backups liegen unter <code>/data/backups</code> im Container. Ältere automatische Backups werden gelöscht, sobald mehr als die angegebene Anzahl vorhanden ist. WebDAV funktioniert z. B. mit Nextcloud oder Synology.</p>
    ${s.last_run ? `<p class="small">Letzter Lauf: ${esc(s.last_run)} – <span style="color:${s.last_status.startsWith("OK") ? "var(--ok)" : "var(--acc)"}">${esc(s.last_status)}</span></p>` : ""}
    ${s.backups.length ? `<table class="tbl small">${s.backups.map(b => `<tr><td>${esc(b.name)}</td><td>${fmtBytes(b.size)}</td><td style="text-align:right;white-space:nowrap"><a class="btn sm" href="/api/admin/backups/${encodeURIComponent(b.name)}" download>⬇</a> <button type="button" class="sm" data-bdel="${esc(b.name)}" aria-label="Löschen">✕</button></td></tr>`).join("")}</table>` : `<p class="muted small">Noch keine gespeicherten Backups.</p>`}`;
  $("#bsf").addEventListener("submit", async e => {
    e.preventDefault();
    const body = {backup_schedule: val("b_mode"), backup_hour: parseInt(val("b_hour"), 10) || 0, backup_keep: Math.max(1, parseInt(val("b_keep"), 10) || 4),
      webdav_url: val("b_url"), webdav_user: val("b_user")};
    if ($("#b_pw").value) body.webdav_password = $("#b_pw").value;
    if ($("#b_enc").value) body.backup_password = $("#b_enc").value;
    if ($("#b_enc_off")?.checked) body.backup_password = "";
    try { await api("/api/admin/backup-schedule", {method: "PUT", json: body}); toast("Zeitplan gespeichert"); loadSchedule(); } catch (err) { if (err.message !== "401") toast(err.message); }
  });
  action($("#b_run"), async () => { toast("Backup läuft …"); const r = await api("/api/admin/backups/run", {method: "POST"}); toast(r.status); loadSchedule(); });
  $$("[data-bdel]").forEach(b => action(b, async () => { if (!confirm("Backup löschen?")) return; await api(`/api/admin/backups/${encodeURIComponent(b.dataset.bdel)}`, {method: "DELETE"}); loadSchedule(); }));
}

// ============================================================ Admin: Rechtliches & Registrierung
async function viewLegalAdmin() {
  if (!ME.is_admin) { $view.innerHTML = `<div class="card">Nur für Administratoren.</div>`; return; }
  const L = await api("/api/admin/legal");
  $view.innerHTML = `${adminTabs("legal")}<h1>Rechtliches & Registrierung</h1>
  ${!L.legal_address || !L.legal_email ? `<div class="card" style="border-color:var(--acc)"><strong>⚠️ Anbieterangaben unvollständig.</strong> Bitte Anschrift und E-Mail ergänzen – sie werden in AGB, Datenschutzhinweisen und Impressum verwendet.</div>` : ""}
  <form id="lgf"><div class="dash">
    <section class="card"><h2>Anbieter</h2><div class="form" style="grid-template-columns:1fr">
      <div><label for="l_prov">Firma / Name</label><input id="l_prov" value="${esc(L.legal_provider)}"></div>
      <div><label for="l_owner">Inhaber / Verantwortliche Person</label><input id="l_owner" value="${esc(L.legal_owner)}"></div>
      <div><label for="l_addr">Anschrift (ladungsfähig)</label><textarea id="l_addr" rows="2" placeholder="Straße Nr.&#10;PLZ Ort">${esc(L.legal_address)}</textarea></div>
      <div><label for="l_mail">E-Mail</label><input id="l_mail" type="email" value="${esc(L.legal_email)}"></div>
      <div><label for="l_phone">Telefon (optional)</label><input id="l_phone" value="${esc(L.legal_phone)}"></div>
      <div><label for="l_sup">Zuständige Datenschutz-Aufsichtsbehörde (optional)</label><input id="l_sup" value="${esc(L.legal_supervisory)}" placeholder="z. B. LDI NRW, Düsseldorf"></div>
      <div><label for="l_imp">Impressum – weitere Angaben (optional)</label><textarea id="l_imp" rows="2" placeholder="z. B. USt-IdNr.">${esc(L.legal_imprint_extra)}</textarea></div></div></section>
    <section class="card"><h2>Registrierung</h2>
      ${L.local_login ? "" : `<p class="small" style="color:var(--warn)">Lokale Anmeldung ist deaktiviert – Selbstregistrierung nicht möglich.</p>`}
      <label class="check"><input type="checkbox" id="l_reg" ${L.registration_open ? "checked" : ""}> Selbstregistrierung auf der Anmeldeseite erlauben</label>
      <label class="check"><input type="checkbox" id="l_appr" ${L.registration_approval ? "checked" : ""}> Neue Konten erst nach Freischaltung durch einen Admin aktivieren</label>
      <label class="check"><input type="checkbox" id="l_req" ${L.legal_terms_required ? "checked" : ""}> Zustimmung zu den AGB verlangen (Registrierung und Anmeldung)</label>
      <h2 style="margin-top:1rem">AGB-Fassung</h2>
      <p>Aktuelle Fassung <strong>${esc(L.version)}</strong> vom ${esc(L.date)} · zugestimmt: <strong>${L.accepted} / ${L.users}</strong> aktive Benutzer</p>
      <p class="small muted">Nach inhaltlichen Änderungen „Als neue Fassung veröffentlichen“ wählen. Alle Benutzer müssen dann bei der nächsten Anmeldung erneut zustimmen. Zeitpunkt und Fassung jeder Zustimmung werden gespeichert.</p>
      <p class="small"><a href="#/legal/agb" target="_blank">AGB ansehen</a> · <a href="#/legal/datenschutz" target="_blank">Datenschutz ansehen</a> · <a href="#/legal/impressum" target="_blank">Impressum ansehen</a></p></section>
    <section class="card w-full"><h2>AGB-Text</h2><p class="small muted">Leer lassen = mitgelieferte Vorlage. Platzhalter: {provider_line}, {address}, {email}, {url}, {date}. Formatierung: „## Überschrift“, „- Aufzählung“, „**fett**“.</p>
      <textarea id="l_terms" class="code" rows="12" placeholder="(Vorlage wird verwendet)">${esc(L.legal_terms)}</textarea>
      <button type="button" class="sm" id="l_tpl_t" style="margin-top:.4rem">Vorlage zum Bearbeiten einfügen</button></section>
    <section class="card w-full"><h2>Datenschutzhinweise</h2><p class="small muted">Leer lassen = mitgelieferte Vorlage (zusätzlich {phone_line}, {supervisory}).</p>
      <textarea id="l_priv" class="code" rows="10" placeholder="(Vorlage wird verwendet)">${esc(L.legal_privacy)}</textarea>
      <button type="button" class="sm" id="l_tpl_p" style="margin-top:.4rem">Vorlage zum Bearbeiten einfügen</button></section>
  </div>
  <p class="small muted">Die mitgelieferten Texte sind Vorlagen nach deutschem Recht und ersetzen keine Rechtsberatung. Bitte vor dem Einsatz prüfen und an den eigenen Betrieb anpassen.</p>
  <div class="row" style="margin:1rem 0"><button type="submit" class="pri">Speichern</button><button type="button" id="l_pub">Speichern & als neue Fassung veröffentlichen</button></div></form>`;
  $("#l_tpl_t").addEventListener("click", () => { if (!$("#l_terms").value || confirm("Aktuellen Text ersetzen?")) $("#l_terms").value = L.template_terms; });
  $("#l_tpl_p").addEventListener("click", () => { if (!$("#l_priv").value || confirm("Aktuellen Text ersetzen?")) $("#l_priv").value = L.template_privacy; });
  const save = async publish => {
    const body = {legal_provider: val("l_prov"), legal_owner: val("l_owner"), legal_address: val("l_addr"), legal_email: val("l_mail"), legal_phone: val("l_phone"),
      legal_supervisory: val("l_sup"), legal_imprint_extra: val("l_imp"), legal_terms: $("#l_terms").value, legal_privacy: $("#l_priv").value,
      registration_open: $("#l_reg").checked, registration_approval: $("#l_appr").checked, legal_terms_required: $("#l_req").checked, publish};
    await api("/api/admin/legal", {method: "PUT", json: body}); LEGAL = null;
    toast(publish ? "Neue Fassung veröffentlicht – Benutzer stimmen bei der nächsten Anmeldung zu" : "Gespeichert"); viewLegalAdmin();
  };
  $("#lgf").addEventListener("submit", async e => { e.preventDefault(); try { await save(false); } catch (err) { if (err.message !== "401") toast(err.message); } });
  action($("#l_pub"), async () => { if (!confirm("Neue AGB-Fassung veröffentlichen? Alle Benutzer müssen erneut zustimmen.")) return; await save(true); });
}

// ============================================================ Schießstände
async function viewRanges() {
  const list = await api("/api/ranges");
  const form = (r = {}) => `<form class="form" data-rid="${r.id || ""}">
      <div><label>Name *</label><input name="name" required maxlength="150" value="${esc(r.name)}" placeholder="z. B. SV Musterstadt, Stand 2"></div>
      <div><label>Adresse / Ort</label><input name="address" maxlength="300" value="${esc(r.address)}" placeholder="Straße, PLZ Ort"></div>
      <div><label>Stand-ID / Vereinsnummer</label><input name="range_code" maxlength="100" value="${esc(r.range_code)}"></div>
      <div><label>Max. Distanz in m</label><input name="max_distance" type="number" min="1" step="any" value="${r.max_distance ?? ""}"></div>
      <div class="full"><label>Notizen</label><input name="notes" maxlength="2000" value="${esc(r.notes)}" placeholder="z. B. Öffnungszeiten, Standaufsicht"></div>
      <div class="full row"><button type="submit" class="pri">${r.id ? "Speichern" : "Anlegen"}</button>${r.id ? `<button type="button" class="danger" data-del="${r.id}">Löschen</button>` : ""}</div></form>`;
  $view.innerHTML = `<h1>Schießstände</h1><p class="muted small">Stände einmal anlegen und beim Training auswählen – Name, Adresse und Stand-ID landen automatisch im Schießbuch.</p>
    <div class="dash">${list.map(r => `<section class="card"><div class="row between"><h2>${esc(r.name)}</h2><span class="badge">${r.trainings} Training(s)</span></div>${form(r)}</section>`).join("")}
    <section class="card"><h2>+ Neuer Stand</h2>${form()}</section></div>`;
  $$("form[data-rid]").forEach(f => f.addEventListener("submit", async e => {
    e.preventDefault();
    const g = n => f.elements[n].value.trim();
    const body = {name: g("name"), address: strOrNull(g("address")), range_code: strOrNull(g("range_code")), max_distance: numOrNull(g("max_distance")), notes: strOrNull(g("notes"))};
    try { await api(f.dataset.rid ? `/api/ranges/${f.dataset.rid}` : "/api/ranges", {method: f.dataset.rid ? "PATCH" : "POST", json: body}); toast("Gespeichert"); viewRanges(); }
    catch (err) { if (err.message !== "401") toast(err.message); }
  }));
  $$("[data-del]").forEach(b => action(b, async () => { if (!confirm("Stand löschen? Der Ortstext bleibt in bestehenden Trainings erhalten.")) return; await api(`/api/ranges/${b.dataset.del}`, {method: "DELETE"}); viewRanges(); }));
}

