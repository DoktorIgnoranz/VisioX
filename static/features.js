"use strict";
/* VisioX 4.0 – Erweiterungen: Ziele & Bestwerte, Kalender, Gruppen, Disziplinen, Vergleich, Protokoll,
   Kontoeinstellungen (Sprache, Erinnerungen, Passkeys, Export, Löschen) */

function replaceRoute(oldFn, newFn) { for (const r of routes) if (r[1] === oldFn) r[1] = newFn; }
const optH = (v, label, cur) => `<option value="${esc(v)}" ${String(cur ?? "") === String(v) ? "selected" : ""}>${esc(label)}</option>`;
const KINDS = {training: "Training", club: "Vereinsabend", competition: "Wettkampf", other: "Sonstiges"};

routes.push(
  [/^#\/goals$/, viewGoals], [/^#\/calendar$/, viewCalendar], [/^#\/groups$/, viewGroups],
  [/^#\/disciplines$/, viewDisciplines], [/^#\/compare/, viewCompare], [/^#\/admin\/audit$/, viewAudit]);

// ------------------------------------------------------------ Dashboard-Kacheln
Object.assign(WIDGETS, {
  goals: {title: "Ziele", size: "half"},
  bests: {title: "Persönliche Bestwerte", size: "half"},
  events: {title: "Nächste Termine", size: "half"},
});
DEFAULT_LAYOUT.splice(2, 0, {id: "goals", size: "half"}, {id: "events", size: "half"});
function goalBar(g) {
  const col = g.done ? "var(--ok)" : g.overdue ? "var(--acc)" : "var(--bar)";
  return `<div style="margin-bottom:.6rem"><div class="row between"><strong>${esc(g.title)}</strong><span class="small">${fmt(g.current, g.metric === "avg_per_shot" ? 2 : 0)} / ${fmt(g.target, g.metric === "avg_per_shot" ? 2 : 0)}</span></div>
    <div class="hbar" style="grid-template-columns:1fr"><span class="track"><span class="fill" style="display:block;width:${g.progress * 100}%;background:${col}"></span></span></div>
    <span class="small muted">${esc(g.metric_label)}${g.due_date ? ` · bis ${fmtDate(g.due_date)}` : ""}${g.done ? " · erreicht" : g.overdue ? " · überfällig" : ""}</span></div>`;
}
const _widgetBody = widgetBody;
widgetBody = function (id, d) {
  if (id === "goals") return d.goals?.length ? d.goals.map(goalBar).join("") + `<a class="small" href="#/goals">Ziele verwalten →</a>` : `<p class="muted small">Noch keine Ziele. <a href="#/goals">Ziel anlegen</a></p>`;
  if (id === "bests") {
    const b = d.bests; if (!b) return "";
    return `<table class="tbl small">${b.disciplines.map(x => `<tr><td>${esc(x.name)}</td><td style="text-align:right"><a href="#/training/${x.training_id}">${fmt(x.total, x.total % 1 ? 1 : 0)}</a> <span class="muted">${fmtDate(x.date)}</span></td></tr>`).join("")}
      ${b.weapons.map(x => `<tr><td>Ø ${esc(x.name)}</td><td style="text-align:right"><a href="#/training/${x.training_id}">${fmt(x.avg, 2)}</a> <span class="muted">${fmtDate(x.date)}</span></td></tr>`).join("")}
      ${b.best_series ? `<tr><td>Beste Serie</td><td style="text-align:right"><a href="#/series/${b.best_series.series_id}">Ø ${fmt(b.best_series.avg, 2)}</a></td></tr>` : ""}</table>` || `<p class="muted small">Noch keine Bestwerte.</p>`;
  }
  if (id === "events") return d.events?.length ? `<ul class="list">${d.events.map(e => `<li><span><strong>${fmtDate(e.date)}${e.time ? " " + esc(e.time) : ""}</strong> · ${esc(e.title)}</span></li>`).join("")}</ul><a class="small" href="#/calendar">Kalender →</a>` : `<p class="muted small">Keine Termine geplant. <a href="#/calendar">Termin anlegen</a></p>`;
  let html = _widgetBody(id, d);
  if (id === "need" && d.need) html += `<div class="row" style="margin-top:.4rem">${["", "KW", "LW"].map(c => `<a class="btn sm" href="/api/export/logbook.pdf?days=365&signature=row&title=${encodeURIComponent("Nachweis Schießaktivität (12 Monate)" + (c ? " – " + catName(c) : ""))}${c ? "&category=" + c : ""}">Nachweis ${c ? catName(c) : "gesamt"}</a>`).join("")}</div>`;
  return html;
};

// ------------------------------------------------------------ Ziele & Bestwerte
async function viewGoals() {
  const [goals, bests, discs, weapons] = await Promise.all([api("/api/goals"), api("/api/bests"), disciplines(true), api("/api/weapons")]);
  $view.innerHTML = `<h1>Ziele & Bestwerte</h1><div class="dash">
    <section class="card"><h2>Meine Ziele</h2>${goals.length ? goals.map(g => goalBar(g) + `<button type="button" class="sm" data-gdel="${g.id}" style="margin:-.3rem 0 .6rem">Ziel löschen</button>`).join("") : `<p class="muted small">Noch keine Ziele.</p>`}</section>
    <section class="card"><h2>Neues Ziel</h2><form id="gf" class="form" style="grid-template-columns:1fr 1fr">
      <div class="full"><label for="g_title">Titel</label><input id="g_title" required maxlength="150" placeholder="z. B. Ø 9,5 bis zum Sommer"></div>
      <div><label for="g_metric">Kennzahl</label><select id="g_metric">${optH("avg_per_shot", "Ø Ringe pro Schuss")}${optH("best_total", "Bestes Ergebnis (Ringe)")}${optH("trainings", "Anzahl Trainings")}${optH("shots", "Anzahl Schuss")}</select></div>
      <div><label for="g_target">Zielwert</label><input id="g_target" type="number" step="any" min="0" required></div>
      <div><label for="g_disc">Disziplin (optional)</label><select id="g_disc">${optH("", "alle")}${discs.map(x => optH(x.id, x.name)).join("")}</select></div>
      <div><label for="g_weapon">Waffe (optional)</label><select id="g_weapon">${optH("", "alle")}${weapons.map(w => optH(w.id, w.name)).join("")}</select></div>
      <div><label for="g_start">Ab</label><input id="g_start" type="date" value="${new Date().toISOString().slice(0, 10)}"></div>
      <div><label for="g_due">Bis (optional)</label><input id="g_due" type="date"></div>
      <div class="full"><button class="pri" type="submit">Ziel anlegen</button></div></form></section>
    <section class="card w-full"><h2>Persönliche Bestwerte</h2>${widgetBody("bests", {bests})}
      <p class="small muted">Bestwerte je Disziplin zählen nur vollständige Durchgänge (Schusszahl der Disziplin). Neue Bestwerte werden beim Training angezeigt.</p></section></div>`;
  $("#gf").addEventListener("submit", async e => {
    e.preventDefault();
    try { await api("/api/goals", {method: "POST", json: {title: val("g_title"), metric: val("g_metric"), target: numOrNull(val("g_target")), discipline_id: +val("g_disc") || null, weapon_id: +val("g_weapon") || null, start_date: strOrNull(val("g_start")), due_date: strOrNull(val("g_due"))}}); toast("Ziel angelegt"); viewGoals(); }
    catch (err) { if (err.message !== "401") toast(err.message); }
  });
  $$("[data-gdel]").forEach(b => action(b, async () => { if (!confirm("Ziel löschen?")) return; await api(`/api/goals/${b.dataset.gdel}`, {method: "DELETE"}); viewGoals(); }));
}

// ------------------------------------------------------------ Disziplinen
async function viewDisciplines() {
  const list = await disciplines(true);
  const form = (x = {}) => `<form class="form" data-did="${x.id || ""}">
    <div><label>Name *</label><input name="name" required maxlength="100" value="${esc(x.name)}"></div>
    <div><label>Scheibe</label><select name="target_type">${optH("", "–", x.target_type)}${Object.values(TARGETS).map(t => optH(t.key, t.name, x.target_type)).join("")}</select></div>
    <div><label>KW / LW</label><select name="category">${optH("", "–", x.category)}${optH("KW", "Kurzwaffe", x.category)}${optH("LW", "Langwaffe", x.category)}</select></div>
    <div><label>Distanz m</label><input name="distance" type="number" min="1" step="any" value="${x.distance ?? ""}"></div>
    <div><label>Schuss gesamt</label><input name="shots" type="number" min="1" value="${x.shots ?? ""}"></div>
    <div><label>Serien</label><input name="series_count" type="number" min="1" value="${x.series_count ?? ""}"></div>
    <div><label>Zeitlimit min</label><input name="time_limit" type="number" min="1" value="${x.time_limit ?? ""}"></div>
    <div><label>Wertung</label><select name="scoring">${optH("ring", "Ganze Ringe", x.scoring)}${optH("decimal", "Zehntel", x.scoring)}</select></div>
    <div class="full row"><button type="submit" class="pri">${x.id ? "Speichern" : "Anlegen"}</button>${x.id ? `<button type="button" class="danger" data-ddel="${x.id}">Löschen</button>` : ""}</div></form>`;
  $view.innerHTML = `<div class="tabs"><a class="btn" href="#/ranges">Schießstände</a><a class="btn pri" href="#/disciplines">Disziplinen</a></div><h1>Disziplinen</h1>
    <p class="muted small">Disziplinen legen Scheibe, Schusszahl und Wertung fest. Beim Training ausgewählt, werden die Werte übernommen und Ergebnisse vergleichbar.</p>
    <div class="card"><h2>Vorlagen</h2><table class="tbl small">${list.filter(x => x.preset).map(x => `<tr><td>${esc(x.name)}</td><td>${esc(x.target_name || "")}</td><td>${x.shots || "–"} Schuss</td><td>${x.time_limit ? x.time_limit + " min" : ""}</td></tr>`).join("")}</table></div>
    <div class="dash">${list.filter(x => !x.preset).map(x => `<section class="card"><h2>${esc(x.name)}</h2>${form(x)}</section>`).join("")}<section class="card"><h2>+ Eigene Disziplin</h2>${form()}</section></div>`;
  $$("form[data-did]").forEach(f => f.addEventListener("submit", async e => {
    e.preventDefault();
    const g = n => f.elements[n].value.trim(), n = k => g(k) === "" ? null : Number(g(k));
    const body = {name: g("name"), target_type: strOrNull(g("target_type")), category: strOrNull(g("category")), distance: n("distance"), shots: n("shots"), series_count: n("series_count"), time_limit: n("time_limit"), scoring: g("scoring")};
    try { await api(f.dataset.did ? `/api/disciplines/${f.dataset.did}` : "/api/disciplines", {method: f.dataset.did ? "PATCH" : "POST", json: body}); toast("Gespeichert"); viewDisciplines(); }
    catch (err) { if (err.message !== "401") toast(err.message); }
  }));
  $$("[data-ddel]").forEach(b => action(b, async () => { if (!confirm("Disziplin löschen?")) return; await api(`/api/disciplines/${b.dataset.ddel}`, {method: "DELETE"}); viewDisciplines(); }));
}
// Stände-Seite: Reiter + Koordinaten für Wetter
const _viewRanges = viewRanges;
viewRanges = async function () {
  await _viewRanges();
  $view.insertAdjacentHTML("afterbegin", `<div class="tabs"><a class="btn pri" href="#/ranges">Schießstände</a><a class="btn" href="#/disciplines">Disziplinen</a></div>`);
  const list = await api("/api/ranges");
  $$("form[data-rid]").forEach(f => {
    const r = list.find(x => String(x.id) === f.dataset.rid); if (!r) return;
    f.insertAdjacentHTML("beforeend", `<div class="full small muted">Wetter: ${r.lat != null ? `Koordinaten ${fmt(r.lat, 3)}, ${fmt(r.lon, 3)}` : "keine Koordinaten"} · <a href="#" data-geo="${r.id}">Koordinaten suchen</a></div>`);
  });
  $$("[data-geo]").forEach(a => a.addEventListener("click", async e => {
    e.preventDefault();
    const r = list.find(x => String(x.id) === a.dataset.geo);
    const q = prompt("Ort suchen (z. B. Stadt):", (r.address || r.name || "").split(",").pop().trim()); if (!q) return;
    try {
      const res = await api("/api/geocode?q=" + encodeURIComponent(q));
      if (!res.length) return toast("Nichts gefunden");
      const pick = res.length === 1 ? res[0] : res[(parseInt(prompt(res.map((x, i) => `${i + 1}: ${x.name}, ${x.admin || ""} ${x.country || ""}`).join("\n") + "\n\nNummer wählen:", "1"), 10) || 1) - 1];
      if (!pick) return;
      await api(`/api/ranges/${r.id}/coords`, {method: "PUT", json: {lat: pick.lat, lon: pick.lon}}); toast("Koordinaten gespeichert"); viewRanges();
    } catch (err) { if (err.message !== "401") toast(err.message); }
  }));
};
replaceRoute(_viewRanges, viewRanges);

// ------------------------------------------------------------ Kalender
async function viewCalendar() {
  const [up, past, ranges, prefs] = await Promise.all([api("/api/events"), api("/api/events?past=true"), api("/api/ranges"), api("/api/account/preferences")]);
  const item = e => `<li><span><strong>${fmtDate(e.date)}${e.time ? " " + esc(e.time) : ""}</strong> · ${esc(e.title)} <span class="badge">${KINDS[e.kind] || ""}</span>${e.range_name ? ` <span class="muted small">${esc(e.range_name)}</span>` : ""}${e.notes ? `<br><span class="muted small">${esc(e.notes)}</span>` : ""}</span>
    <span class="row"><a class="btn sm" href="#/training/new">Training erfassen</a><button type="button" class="sm" data-edel="${e.id}" aria-label="Löschen">✕</button></span></li>`;
  $view.innerHTML = `<h1>Kalender</h1><div class="dash">
    <section class="card"><h2>Nächste Termine</h2>${up.length ? `<ul class="list">${up.map(item).join("")}</ul>` : `<p class="muted small">Keine Termine.</p>`}</section>
    <section class="card"><h2>+ Termin</h2><form id="ef" class="form">
      <div><label for="e_date">Datum</label><input id="e_date" type="date" required></div>
      <div><label for="e_time">Uhrzeit</label><input id="e_time" type="time"></div>
      <div class="full"><label for="e_title">Titel</label><input id="e_title" required maxlength="150" placeholder="z. B. Kreismeisterschaft LG"></div>
      <div><label for="e_kind">Art</label><select id="e_kind">${Object.entries(KINDS).map(([k, v]) => optH(k, v)).join("")}</select></div>
      <div><label for="e_range">Stand</label><select id="e_range">${optH("", "–")}${ranges.map(r => optH(r.id, r.name)).join("")}</select></div>
      <div class="full"><label for="e_notes">Notizen</label><input id="e_notes" maxlength="2000"></div>
      <div class="full"><button class="pri" type="submit">Speichern</button></div></form></section>
    <section class="card"><h2>In Outlook / am Handy abonnieren</h2>
      <p class="small muted">Die Adresse als Internet-Kalender abonnieren (Outlook: Kalender hinzufügen → Aus dem Internet; iPhone: Einstellungen → Kalender → Accounts → Kalenderabo). Wer die Adresse kennt, kann die Termine lesen.</p>
      ${prefs.cal_url ? `<input readonly value="${esc(prefs.cal_url)}" id="calurl" aria-label="Kalender-Adresse"><div class="row" style="margin-top:.5rem"><button type="button" id="calcopy">Kopieren</button><button type="button" id="calnew">Neue Adresse erzeugen</button></div>` : `<button type="button" class="pri" id="calnew">Abo-Adresse erzeugen</button>`}</section>
    ${past.length ? `<section class="card"><h2>Vergangene Termine</h2><ul class="list">${past.map(item).join("")}</ul></section>` : ""}</div>`;
  $("#ef").addEventListener("submit", async e => {
    e.preventDefault();
    try { await api("/api/events", {method: "POST", json: {date: val("e_date"), time: strOrNull(val("e_time")), title: val("e_title"), kind: val("e_kind"), range_id: +val("e_range") || null, notes: strOrNull(val("e_notes"))}}); toast("Termin gespeichert"); viewCalendar(); }
    catch (err) { if (err.message !== "401") toast(err.message); }
  });
  $$("[data-edel]").forEach(b => action(b, async () => { if (!confirm("Termin löschen?")) return; await api(`/api/events/${b.dataset.edel}`, {method: "DELETE"}); viewCalendar(); }));
  $("#calcopy")?.addEventListener("click", () => { navigator.clipboard?.writeText(val("calurl")); toast("Adresse kopiert"); });
  action($("#calnew"), async () => { if (prefs.cal_url && !confirm("Neue Adresse erzeugen? Die alte funktioniert dann nicht mehr.")) return; await api("/api/calendar/token", {method: "POST"}); viewCalendar(); });
}

// ------------------------------------------------------------ Gruppen / Mannschaften
async function viewGroups() {
  const [groups, discs] = await Promise.all([api("/api/groups"), disciplines()]);
  const invites = groups.filter(g => g.my_status === "invited"), mine = groups.filter(g => g.my_status === "active");
  $view.innerHTML = `<h1>Gruppen & Mannschaften</h1>
    <p class="muted small">Trainer bzw. Mannschaftsführer sehen die Ergebnisse der Mitglieder – aber erst, nachdem das Mitglied die Einladung angenommen hat. Austreten ist jederzeit möglich.</p>
    ${invites.map(g => `<div class="card row between" style="border-color:var(--warn)"><span>Einladung in <strong>${esc(g.name)}</strong></span><span class="row"><button type="button" class="pri" data-acc="${g.id}">Annehmen</button><button type="button" data-leave="${g.id}">Ablehnen</button></span></div>`).join("")}
    <div id="glist"></div>
    <div class="card"><h2>+ Neue Gruppe</h2><form id="grf" class="row"><input id="gr_name" required maxlength="100" placeholder="z. B. 1. Mannschaft LG" style="flex:1"><button class="pri" type="submit">Anlegen</button></form></div>`;
  for (const g of mine) {
    const ov = await api(`/api/groups/${g.id}/overview?days=90`);
    $("#glist").insertAdjacentHTML("beforeend", `<div class="card"><div class="row between"><h2>${esc(g.name)}</h2><span class="badge">${g.my_role === "trainer" ? "Trainer" : "Mitglied"}</span></div>
      <div class="row small" style="margin-bottom:.5rem"><label for="gd_${g.id}" style="margin:0">Disziplin</label><select id="gd_${g.id}" data-gdisc="${g.id}" style="width:auto">${optH("", "alle")}${discs.map(d => optH(d.id, d.name)).join("")}</select> <span class="muted">letzte 90 Tage</span></div>
      <div id="gov_${g.id}">${groupTable(g, ov)}</div>
      ${g.members.filter(m => m.status === "invited").length ? `<p class="small muted">Eingeladen: ${g.members.filter(m => m.status === "invited").map(m => esc(m.name)).join(", ")}</p>` : ""}
      ${g.my_role === "trainer" ? `<form class="row" data-inv="${g.id}" style="margin-top:.6rem"><input name="login" required placeholder="Benutzername oder E-Mail" style="flex:1;min-width:160px"><select name="role" style="width:auto"><option value="member">Mitglied</option><option value="trainer">Trainer</option></select><button class="pri" type="submit">Einladen</button></form>` : ""}
      <button type="button" class="sm" data-leave="${g.id}" style="margin-top:.6rem">Gruppe verlassen</button><div id="gm_${g.id}"></div></div>`);
  }
  $$("[data-gdisc]").forEach(s => s.addEventListener("change", async () => { const g = mine.find(x => x.id === +s.dataset.gdisc); $("#gov_" + g.id).innerHTML = groupTable(g, await api(`/api/groups/${g.id}/overview?days=90${s.value ? "&discipline_id=" + s.value : ""}`)); bindMember(); }));
  $("#grf").addEventListener("submit", async e => { e.preventDefault(); try { await api("/api/groups", {method: "POST", json: {name: val("gr_name")}}); viewGroups(); } catch (err) { toast(err.message); } });
  $$("form[data-inv]").forEach(f => f.addEventListener("submit", async e => { e.preventDefault(); try { await api(`/api/groups/${f.dataset.inv}/invite`, {method: "POST", json: {login: f.elements.login.value.trim(), role: f.elements.role.value}}); toast("Einladung verschickt – sichtbar nach Anmeldung des Mitglieds"); viewGroups(); } catch (err) { toast(err.message); } }));
  $$("[data-acc]").forEach(b => action(b, async () => { await api(`/api/groups/${b.dataset.acc}/accept`, {method: "POST"}); viewGroups(); }));
  $$("[data-leave]").forEach(b => action(b, async () => { if (!confirm("Gruppe verlassen?")) return; await api(`/api/groups/${b.dataset.leave}/members/${ME.id}`, {method: "DELETE"}); viewGroups(); }));
  bindMember();
  function bindMember() {
    $$("[data-mem]").forEach(a => a.addEventListener("click", async e => {
      e.preventDefault();
      const [gid, uid] = a.dataset.mem.split(":");
      const trs = await api(`/api/groups/${gid}/members/${uid}/trainings`);
      $("#gm_" + gid).innerHTML = `<h2 style="margin-top:1rem">${esc(a.textContent)}</h2>${trs.length ? `<div class="tbl-wrap"><table class="tbl small"><tr><th>Datum</th><th>Disziplin / Scheibe</th><th>Waffe</th><th>Schuss</th><th>Ringe</th><th>Ø</th></tr>${trs.map(t => `<tr><td>${fmtDate(t.date)}</td><td>${esc(t.discipline_name || t.target_name)}</td><td>${esc(t.weapon_name || "")}</td><td>${t.shots}</td><td>${fmt(t.total, t.scoring === "decimal" ? 1 : 0)}</td><td>${fmt(t.avg_per_shot, 2)}</td></tr>`).join("")}</table></div>` : `<p class="muted small">Keine Trainings.</p>`}`;
    }));
    $$("[data-kick]").forEach(b => action(b, async () => { const [gid, uid] = b.dataset.kick.split(":"); if (!confirm("Mitglied entfernen?")) return; await api(`/api/groups/${gid}/members/${uid}`, {method: "DELETE"}); viewGroups(); }));
  }
}
function groupTable(g, ov) {
  return `<div class="tbl-wrap"><table class="tbl small"><tr><th>#</th><th>Name</th><th>Trainings</th><th>Schuss</th><th>Ø</th><th>Bestes</th><th>Zuletzt</th>${ov.is_trainer ? "<th></th>" : ""}</tr>
    ${ov.members.map((m, i) => `<tr><td>${i + 1}</td><td>${ov.is_trainer ? `<a href="#" data-mem="${g.id}:${m.id}">${esc(m.name)}</a>` : esc(m.name)}${m.role === "trainer" ? ' <span class="badge">T</span>' : ""}</td><td>${m.trainings}</td><td>${m.shots}</td><td>${fmt(m.avg, 2)}</td><td>${m.best_total != null ? fmt(m.best_total, 1) : "–"}</td><td>${m.last ? fmtDate(m.last) : "–"}</td>${ov.is_trainer ? `<td>${m.id !== ME.id ? `<button type="button" class="sm" data-kick="${g.id}:${m.id}" aria-label="Entfernen">✕</button>` : ""}</td>` : ""}</tr>`).join("")}</table></div>`;
}

// ------------------------------------------------------------ Vergleich
async function viewCompare() {
  const [o, discs] = await Promise.all([filterOptions(true), disciplines()]);
  const q = hashQuery();
  const side = k => Object.fromEntries(["days", "weapon_id", "ammo_id", "discipline_id", "target_type", "category"].map(f => [f, q.get(k + "_" + f) || (f === "days" ? "365" : "")]));
  const A = side("a"), B = side("b");
  const sel = (k, v) => `<div class="form" style="grid-template-columns:1fr 1fr">
    <div><label>Zeitraum</label><select data-k="${k}_days">${optH("", "Gesamt", v.days)}${optH(30, "30 Tage", v.days)}${optH(90, "90 Tage", v.days)}${optH(180, "6 Monate", v.days)}${optH(365, "12 Monate", v.days)}</select></div>
    <div><label>Scheibe</label><select data-k="${k}_target_type">${optH("", "automatisch", v.target_type)}${Object.values(TARGETS).map(t => optH(t.key, t.name, v.target_type)).join("")}</select></div>
    <div><label>Waffe</label><select data-k="${k}_weapon_id">${optH("", "Alle", v.weapon_id)}${o.weapons.map(w => optH(w.id, w.name, v.weapon_id)).join("")}</select></div>
    <div><label>Munition / Laborierung</label><select data-k="${k}_ammo_id">${optH("", "Alle", v.ammo_id)}${o.ammo.map(a => optH(a.id, a.name, v.ammo_id)).join("")}</select></div>
    <div><label>Disziplin</label><select data-k="${k}_discipline_id">${optH("", "Alle", v.discipline_id)}${discs.map(d => optH(d.id, d.name, v.discipline_id)).join("")}</select></div>
    <div><label>KW / LW</label><select data-k="${k}_category">${optH("", "Alle", v.category)}${optH("KW", "Kurzwaffe", v.category)}${optH("LW", "Langwaffe", v.category)}</select></div></div>`;
  $view.innerHTML = `<div class="row between"><h1>Vergleich</h1><a class="btn" href="#/analysis">← Analyse</a></div>
    <p class="muted small">Zwei Zeiträume, Waffen oder Laborierungen nebeneinander – z. B. Munition A gegen Munition B.</p>
    <div class="dash"><section class="card"><h2>A</h2>${sel("a", A)}<div id="ca"></div></section><section class="card"><h2>B</h2>${sel("b", B)}<div id="cb"></div></section>
    <section class="card w-full"><h2>Gegenüberstellung</h2><div id="cmp"></div></section></div>`;
  $$("[data-k]").forEach(s => s.addEventListener("change", () => { const p = new URLSearchParams(); $$("[data-k]").forEach(x => x.value && p.set(x.dataset.k, x.value)); location.hash = "#/compare?" + p; }));
  const load = async v => { const [an, db] = await Promise.all([api("/api/analysis" + qs(v)), api("/api/dashboard" + qs(v))]); return {an, db}; };
  const [ra, rb] = await Promise.all([load(A), load(B)]);
  const ghost = r => { const t = TARGETS[r.an.target_type]; if (!t || !r.an.hits.length) return `<p class="muted small">Keine digitalisierten Treffer.</p>`;
    const vb = t.ring1_d / 2 * 1.08, c = t.caliber, g = r.an.group;
    return `<svg viewBox="${-vb} ${-vb} ${2 * vb} ${2 * vb}" style="width:100%;height:auto;border-radius:8px;margin-top:.6rem" role="img" aria-label="Trefferbild"><defs><radialGradient id="hg${r === ra ? "a" : "b"}"><stop offset="0" stop-color="#ff1f3d" stop-opacity="${Math.max(0.08, Math.min(0.5, 6 / r.an.hits.length))}"/><stop offset="1" stop-color="#ff1f3d" stop-opacity="0"/></radialGradient></defs>
      <rect x="${-vb}" y="${-vb}" width="${2 * vb}" height="${2 * vb}" fill="#f4f1ea"/>${ringsSVG(t)}${r.an.hits.map(h => `<circle cx="${h.x}" cy="${h.y}" r="${c * 1.8}" fill="url(#hg${r === ra ? "a" : "b"})"/>`).join("")}${r.an.hits.map(h => `<circle cx="${h.x}" cy="${h.y}" r="${c * 0.16}" fill="#ffd166" stroke="#000" stroke-width="${c * 0.04}"/>`).join("")}
      <circle cx="${g.mpi_x}" cy="${g.mpi_y}" r="${g.mean_radius}" fill="none" stroke="#2a9d8f" stroke-width="${c * 0.1}" stroke-dasharray="${c * 0.4} ${c * 0.3}"/></svg>`; };
  $("#ca").innerHTML = ghost(ra); $("#cb").innerHTML = ghost(rb);
  const rows = [["Trainings", r => r.db.kpis.trainings, 0, 1], ["Schuss", r => r.db.kpis.shots, 0, 1], ["Ø Ringe/Schuss", r => r.db.kpis.avg_per_shot, 2, 1],
    ["Beste Serie Ø", r => r.db.kpis.best_series?.avg, 2, 1], ["Treffer digitalisiert", r => r.an.hits.length, 0, 1],
    ["Mittlerer Radius mm", r => r.an.hits.length ? r.an.group.mean_radius : null, 1, -1], ["Max. Streuung mm", r => r.an.hits.length ? r.an.group.spread : null, 1, -1],
    ["Trefferlage", r => r.an.hits.length && TARGETS[r.an.target_type] ? dirText(r.an.group.mpi_x, r.an.group.mpi_y, TARGETS[r.an.target_type]) : "–", null, 0]];
  $("#cmp").innerHTML = `<table class="tbl"><tr><th></th><th>A</th><th>B</th></tr>${rows.map(([l, f, d, better]) => { const a = f(ra), b = f(rb);
    const win = better && a != null && b != null && a !== b ? ((a > b) === (better > 0) ? "a" : "b") : "";
    const cell = (v, k) => `<td style="${win === k ? "color:var(--ok);font-weight:700" : ""}">${d == null ? esc(v) : fmt(v, d)}</td>`;
    return `<tr><th>${l}</th>${cell(a, "a")}${cell(b, "b")}</tr>`; }).join("")}</table><p class="small muted">Grün = besserer Wert. Bei wenigen Treffern sind Unterschiede oft Zufall.</p>`;
}
// Analyse: Wetter-Auswertung ergänzen
const _viewAnalysis = viewAnalysis;
viewAnalysis = async function () {
  await _viewAnalysis();
  try {
    const w = await api("/api/weather-stats");
    if (!w.count) return;
    const tbl = (list, title) => `<h3 style="margin:.6rem 0 .3rem">${title}</h3>${hbars(list.filter(x => x.avg != null).map(x => ({label: x.label, value: x.avg, text: `Ø ${fmt(x.avg, 2)} · ${x.trainings}×`})), {max: 10.9})}`;
    $view.insertAdjacentHTML("beforeend", `<div class="card"><h2>Leistung nach Wetter</h2><p class="small muted">${w.count} Training(s) mit Wetterdaten (alle Filter ignoriert).</p>${tbl(w.wind, "Wind")}${tbl(w.temp, "Temperatur")}</div>`);
  } catch {}
};
replaceRoute(_viewAnalysis, viewAnalysis);

// ------------------------------------------------------------ Admin: Protokoll
async function viewAudit() {
  if (!ME.is_admin) { $view.innerHTML = `<div class="card">Nur für Administratoren.</div>`; return; }
  const q = hashQuery().get("q") || "";
  const list = await api("/api/admin/audit" + qs({q}));
  $view.innerHTML = `${adminTabs("audit")}<h1>Protokoll</h1><p class="muted small">Sicherheitsrelevante Aktionen der letzten 12 Monate (Anmeldungen, Benutzerverwaltung, Einstellungen, Backups, Kontolöschungen). Ältere Einträge werden automatisch gelöscht.</p>
    <form id="af2" class="row" style="margin-bottom:.6rem"><input id="aq" value="${esc(q)}" placeholder="Suchen (Aktion, Benutzer, IP)" style="flex:1"><button type="submit">Suchen</button></form>
    <div class="card"><div class="tbl-wrap"><table class="tbl small"><tr><th>Zeit (UTC)</th><th>Benutzer</th><th>Aktion</th><th>Status</th><th>IP</th></tr>
    ${list.map(a => `<tr><td style="white-space:nowrap">${esc(a.ts)}</td><td>${esc(a.actor || "–")}</td><td title="${esc(a.target)}">${esc(a.action)}</td><td>${a.status >= 400 ? `<span class="badge red">${a.status}</span>` : a.status}</td><td>${esc(a.ip || "")}</td></tr>`).join("") || `<tr><td colspan="5" class="muted">Keine Einträge.</td></tr>`}</table></div></div>`;
  $("#af2").addEventListener("submit", e => { e.preventDefault(); location.hash = "#/admin/audit" + qs({q: val("aq")}); });
}

// ------------------------------------------------------------ Konto: Sprache, Erinnerungen, Passkeys, Export, Löschen
const b64uToBuf = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), c => c.charCodeAt(0)).buffer;
const bufToB64u = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
function credToJSON(c) {
  const r = c.response, out = {id: c.id, rawId: bufToB64u(c.rawId), type: c.type, clientExtensionResults: c.getClientExtensionResults?.() || {}, response: {clientDataJSON: bufToB64u(r.clientDataJSON)}};
  if (r.attestationObject) { out.response.attestationObject = bufToB64u(r.attestationObject); if (r.getTransports) out.response.transports = r.getTransports(); }
  if (r.authenticatorData) { out.response.authenticatorData = bufToB64u(r.authenticatorData); out.response.signature = bufToB64u(r.signature); if (r.userHandle) out.response.userHandle = bufToB64u(r.userHandle); }
  if (c.authenticatorAttachment) out.authenticatorAttachment = c.authenticatorAttachment;
  return out;
}
const _viewSettings = viewSettings;
viewSettings = async function () {
  await _viewSettings();
  const [p, pks, learn] = await Promise.all([api("/api/account/preferences"), api("/api/account/passkeys").catch(() => []), api("/api/detection/learning").catch(() => [])]);
  const n = p.notify;
  const dash = $(".dash") || $view;
  dash.insertAdjacentHTML("beforeend", `
  <section class="card"><h2>Sprache</h2><select id="lang">${optH("auto", "Automatisch (Browser)", p.lang)}${optH("de", "Deutsch", p.lang)}${optH("en", "English", p.lang)}</select>
    <p class="small muted">Englisch übersetzt die Oberfläche. PDFs, E-Mails und Rechtstexte bleiben deutsch.</p></section>
  <section class="card"><h2>Erinnerungen per E-Mail</h2>
    ${!p.has_email ? `<p class="small" style="color:var(--warn)">Bitte im Profil eine E-Mail-Adresse hinterlegen.</p>` : ""}${!p.mail ? `<p class="small" style="color:var(--warn)">Der Administrator hat den E-Mail-Versand noch nicht eingerichtet.</p>` : ""}
    <label class="check"><input type="checkbox" id="n_on" ${n.enabled ? "checked" : ""}> Erinnerungen aktivieren (max. 1 E-Mail pro Tag)</label>
    <label class="check small"><input type="checkbox" id="n_clean" ${n.cleaning ? "checked" : ""}> Reinigung fällig</label>
    <label class="check small"><input type="checkbox" id="n_ammo" ${n.ammo ? "checked" : ""}> Munition unter Mindestbestand</label>
    <label class="check small"><input type="checkbox" id="n_need" ${n.need ? "checked" : ""}> Bedürfnis-Ampel nicht grün (monatlich)</label>
    <label class="check small"><input type="checkbox" id="n_ev" ${n.events ? "checked" : ""}> Termine in den nächsten 3 Tagen</label>
    <div class="row" style="margin-top:.5rem"><button type="button" class="pri" id="n_save">Speichern</button><button type="button" id="n_test">Jetzt prüfen & senden</button></div></section>
  <section class="card"><h2>Passkeys</h2>
    ${p.passkeys_available ? `<p class="small muted">Anmeldung per Fingerabdruck, Gesichtserkennung oder Sicherheitsschlüssel – ohne Passwort. Ein Passkey ersetzt auch die MFA-Abfrage. Benötigt HTTPS.</p>
    ${pks.length ? `<table class="tbl small">${pks.map(k => `<tr><td>${esc(k.name)}</td><td class="muted">seit ${fmtDate(k.created_at)}${k.last_used ? ` · zuletzt ${fmtDate(k.last_used)}` : ""}</td><td><button type="button" class="sm" data-pkdel="${k.id}" aria-label="Entfernen">✕</button></td></tr>`).join("")}</table>` : ""}
    <button type="button" class="pri" id="pk_add" style="margin-top:.5rem">Passkey hinzufügen</button>` : `<p class="small muted">Auf diesem Server nicht verfügbar (nur mit integrierter Benutzerverwaltung).</p>`}</section>
  <section class="card"><h2>Lernende Trefferkennung</h2><p class="small muted">Korrigierst du die Scheibenkalibrierung im Serien-Editor, merkt sich VisioX die Abweichung je Scheibentyp und wendet sie ab 3 Korrekturen automatisch an.</p>
    ${learn.length ? `<table class="tbl small">${learn.map(l => `<tr><td>${esc(TARGETS[l.target_type]?.name || l.target_type)}</td><td>${l.samples} Korrektur(en)</td><td class="muted">Maßstab ${fmt((l.ratio - 1) * 100, 1)} % · ${fmt(l.dx, 1)}/${fmt(l.dy, 1)} mm</td></tr>`).join("")}</table><button type="button" class="sm" id="learn_reset" style="margin-top:.4rem">Gelerntes zurücksetzen</button>` : `<p class="small muted">Noch nichts gelernt.</p>`}</section>
  <section class="card"><h2>Meine Daten</h2><p class="small muted">Alle eigenen Daten als ZIP: Einträge (JSON), Schießbuch (CSV), Scheibenfotos und Dokumente.</p>
    <a class="btn" href="/api/account/export" download>⬇️ Meine Daten exportieren</a>
    <h2 style="margin-top:1.2rem;color:var(--acc)">Konto löschen</h2><p class="small">Löscht dein Konto mit allen Trainings, Bildern, Waffen, Munition und Dokumenten endgültig. Vorher exportieren!</p>
    <input id="del_confirm" placeholder="Zur Bestätigung „${esc(ME.username || ME.email || "")}“ eingeben" autocomplete="off">
    ${ME.has_password ? `<input id="del_pw" type="password" placeholder="Passwort" autocomplete="current-password" style="margin-top:.4rem">` : ""}
    <button type="button" class="danger" id="del_go" style="margin-top:.5rem">Konto endgültig löschen</button></section>`);
  $("#lang").addEventListener("change", async e => { await api("/api/account/preferences", {method: "PUT", json: {...n, lang: e.target.value}}); localStorage.setItem("vx_lang", e.target.value); location.reload(); });
  const readN = () => ({enabled: $("#n_on").checked, cleaning: $("#n_clean").checked, ammo: $("#n_ammo").checked, need: $("#n_need").checked, events: $("#n_ev").checked});
  action($("#n_save"), async () => { await api("/api/account/preferences", {method: "PUT", json: readN()}); toast("Gespeichert"); });
  action($("#n_test"), async () => { await api("/api/account/preferences", {method: "PUT", json: readN()}); const r = await api("/api/account/reminders/test", {method: "POST"}); toast(r.message); });
  $$("[data-pkdel]").forEach(b => action(b, async () => { if (!confirm("Passkey entfernen?")) return; await api(`/api/account/passkeys/${b.dataset.pkdel}`, {method: "DELETE"}); viewSettings(); }));
  if ($("#pk_add")) action($("#pk_add"), async () => {
    if (!window.PublicKeyCredential) return toast("Dieser Browser unterstützt keine Passkeys");
    const o = await api("/api/account/passkeys/options", {method: "POST"});
    o.challenge = b64uToBuf(o.challenge); o.user.id = b64uToBuf(o.user.id);
    (o.excludeCredentials || []).forEach(c => c.id = b64uToBuf(c.id));
    let cred; try { cred = await navigator.credentials.create({publicKey: o}); } catch (e) { return toast("Abgebrochen"); }
    const name = prompt("Name für diesen Passkey:", /iPhone|iPad/.test(navigator.userAgent) ? "iPhone" : /Android/.test(navigator.userAgent) ? "Android" : "Dieser Computer") || "Passkey";
    await api("/api/account/passkeys", {method: "POST", json: {credential: credToJSON(cred), name}}); toast("Passkey gespeichert"); viewSettings();
  });
  if ($("#learn_reset")) action($("#learn_reset"), async () => { await api("/api/detection/learning", {method: "DELETE"}); viewSettings(); });
  action($("#del_go"), async () => {
    if (!confirm("Konto und ALLE Daten endgültig löschen? Das kann nicht rückgängig gemacht werden.")) return;
    await api("/api/account/delete", {method: "POST", json: {confirm: val("del_confirm"), password: $("#del_pw")?.value || null}});
    ME = null; toast("Konto gelöscht"); location.hash = "#/"; showLogin();
  });
};
replaceRoute(_viewSettings, viewSettings);

// ------------------------------------------------------------ Login mit Passkey
const _showLogin = showLogin;
showLogin = async function () {
  await _showLogin();
  if (!AUTH?.passkeys || !window.PublicKeyCredential || !$("#lf")) return;
  $("#lf").insertAdjacentHTML("afterend", `<button type="button" id="pk_login" style="width:100%;justify-content:center;margin-top:.6rem">Mit Passkey anmelden</button>`);
  $("#pk_login").addEventListener("click", async () => {
    try {
      const o = await api("/api/auth/passkey/options", {method: "POST"});
      o.challenge = b64uToBuf(o.challenge); (o.allowCredentials || []).forEach(c => c.id = b64uToBuf(c.id));
      const cred = await navigator.credentials.get({publicKey: o});
      await api("/api/auth/passkey", {method: "POST", json: {credential: credToJSON(cred)}}); boot();
    } catch (e) { toast(e.name === "NotAllowedError" ? "Abgebrochen" : e.message); }
  });
};

// ------------------------------------------------------------ Start
boot();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
