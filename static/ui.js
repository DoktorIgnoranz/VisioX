"use strict";
/* VisioX 5.0 – aufgeräumte Oberfläche, Leihwaffen und manuelles Anpassen der virtuellen Scheibe.
   Wird nach app.js und features.js geladen und ersetzt einzelne Ansichten. */
(() => {
  const opt = (v, label, cur) => `<option value="${esc(v)}" ${String(cur ?? "") === String(v) ? "selected" : ""}>${esc(label)}</option>`;
  const nf = n => Number(n || 0).toLocaleString("de-DE");
  const showErr = e => { if (e && e.message !== "401") toast(e.message); };
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  /* Seitenkopf mit optionalem Zurück-Pfeil und Aktionen */
  function head(title, back, actions = "") {
    return `<div class="phead"><div class="phead-t">${back ? `<a class="back" href="${back}" aria-label="Zurück">←</a>` : ""}<h1>${title}</h1></div>${actions ? `<div class="row">${actions}</div>` : ""}</div>`;
  }
  /* Kaliber vergleichbar machen (wie norm_cal im Backend) */
  const normCal = c => String(c || "").toLowerCase().replace(/,/g, ".").replace(/^(kal(iber)?|cal(iber)?)\.?\s*/, "").replace(/[\s_]|(?<=[a-z])\./g, "");
  function guessMm(cal) {
    const c = normCal(cal);
    if (!c) return null;
    const known = {".22lr": 5.6, "22lr": 5.6, ".22": 5.6, "4.5mm": 4.5, "4.5": 4.5, "9mm": 9.0, "9mmluger": 9.0, "9x19": 9.0,
      ".38special": 9.1, ".357mag": 9.1, ".357magnum": 9.1, ".32s&wlongwc": 7.9, ".45acp": 11.5, ".308win": 7.8, ".223rem": 5.7};
    if (known[c]) return known[c];
    const m = c.match(/^(\d+(?:\.\d+)?)mm/);
    return m ? +m[1] : null;
  }

  // ================================================================ Navigation
  const NAV = [
    {href: "#/", label: "Dashboard"},
    {href: "#/results", label: "Ergebnisse"},
    {href: "#/analysis", label: "Analyse"},
    {label: "Ausrüstung", items: [["#/weapons", "Waffen"], ["#/ammo", "Munition"], ["#/ranges", "Schießstände"], ["#/disciplines", "Disziplinen"]]},
    {label: "Planung", items: [["#/goals", "Ziele"], ["#/calendar", "Kalender"], ["#/groups", "Gruppen"]]},
  ];
  const ACTIVE = {"#/results": /^#\/(results|training|series|offline)/, "#/weapons": /^#\/weapons?([/?]|$)/, "#/ammo": /^#\/ammo/,
    "#/analysis": /^#\/(analysis|compare)/, "#/settings": /^#\/settings/, "#/admin/users": /^#\/admin/};
  const isActive = (href, h) => href === "#/" ? (h === "#/" || h === "" || h === "#") : (ACTIVE[href] ? ACTIVE[href].test(h) : h.startsWith(href));

  renderNav = function () {
    const nav = $("#nav");
    if (!nav) return;
    if (!ME) { nav.innerHTML = ""; nav.classList.remove("open"); return; }
    const h = location.hash || "#/";
    const link = (href, label) => `<a href="${href}" class="${isActive(href, h) ? "act" : ""}">${esc(label)}</a>`;
    const main = NAV.map(n => n.items
      ? `<details class="nav-dd ${n.items.some(([x]) => isActive(x, h)) ? "act" : ""}"><summary>${esc(n.label)}</summary><div class="nav-menu">${n.items.map(([x, l]) => link(x, l)).join("")}</div></details>`
      : link(n.href, n.label)).join("");
    const name = String(ME.name || ME.username || "Konto");
    nav.innerHTML = `<div class="nav-main">${main}</div>
      <div class="nav-side"><a class="btn pri sm nav-new" href="#/training/new" title="Neues Training">+<span> Training</span></a>
        <details class="nav-dd nav-user ${isActive("#/settings", h) || isActive("#/admin/users", h) ? "act" : ""}"><summary title="${esc(name)}"><span class="avatar">${esc(name.trim().charAt(0).toUpperCase() || "?")}</span><span class="uname">${esc(name)}</span></summary>
          <div class="nav-menu right">${link("#/settings", "Konto & Einstellungen")}${ME.is_admin ? link("#/admin/users", "Administration") : ""}<button type="button" class="nav-logout">Abmelden</button></div></details>
        <button type="button" class="nav-burger icon-btn" aria-label="Menü öffnen" aria-expanded="false">☰</button></div>`;
    nav.classList.remove("open");
    $(".nav-burger", nav).addEventListener("click", e => {
      e.stopPropagation();
      const open = nav.classList.toggle("open");
      e.currentTarget.setAttribute("aria-expanded", String(open));
      $$(".nav-main .nav-dd", nav).forEach(d => d.open = open);  // im Handy-Menü alle Gruppen aufklappen
    });
    $$(".nav-dd", nav).forEach(d => d.addEventListener("toggle", () => {
      if (d.open && !nav.classList.contains("open")) $$(".nav-dd[open]", nav).forEach(o => { if (o !== d) o.open = false; });
    }));
    $(".nav-logout", nav).addEventListener("click", () => logout().catch(showErr));
  };
  document.addEventListener("click", e => {
    const nav = $("#nav");
    if (!nav) return;
    if (e.target.closest("#nav a")) {
      nav.classList.remove("open");
      $$(".nav-dd[open]", nav).forEach(d => d.open = false);
    } else if (!e.target.closest("#nav")) {
      nav.classList.remove("open");
      $$(".nav-dd[open]", nav).forEach(d => d.open = false);
    }
  });

  // ================================================================ Waffen: Liste
  function weaponCard(w) {
    const sub = [w.loan ? (w.lender ? "von " + w.lender : "Leihwaffe") : null, [w.manufacturer, w.model].filter(Boolean).join(" "), w.caliber].filter(Boolean).join(" · ");
    return `<a class="wcard ${w.active ? "" : "off"}" href="#/weapon/${w.id}">
      <div class="wcard-h"><strong>${esc(w.name)}</strong><span class="badge">${esc(w.category)}</span>${w.loan ? '<span class="badge loan">Leihwaffe</span>' : ""}</div>
      <div class="muted small">${esc(sub || "–")}</div>
      <div class="wstats"><span><b>${nf(w.trainings)}</b> Trainings</span><span><b>${nf(w.total_shots)}</b> Schuss</span>${w.caliber ? `<span><b>${nf(w.ammo_stock)}</b> Munition</span>` : ""}</div>
      <div class="row small">${w.last_used ? `<span class="muted">zuletzt ${fmtDate(w.last_used)}</span>` : `<span class="muted">noch nicht benutzt</span>`}${w.loan ? "" : careBadge(w)}</div></a>`;
  }
  async function uiWeapons() {
    const ws = await api("/api/weapons");
    const own = ws.filter(w => w.active && !w.loan), loan = ws.filter(w => w.active && w.loan), old = ws.filter(w => !w.active);
    const sect = (title, hint, list, empty) => `<section><div class="sect-h"><h2>${title}</h2>${hint ? `<span class="muted small">${hint}</span>` : ""}</div>
      ${list.length ? `<div class="cards">${list.map(weaponCard).join("")}</div>` : `<p class="muted small">${empty}</p>`}</section>`;
    $view.innerHTML = head("Waffen", null, `<a class="btn" href="#/weapon/new?loan=1">+ Leihwaffe</a><a class="btn pri" href="#/weapon/new">+ Eigene Waffe</a>`) +
      (ws.length ? "" : `<div class="card hintbox"><strong>Tipp für den Einstieg:</strong> Du schießt mit Waffen vom Verein? Lege sie einmal als <a href="#/weapon/new?loan=1">Leihwaffe</a> an – ohne Seriennummer oder Dokumente. Beim Training wählst du sie dann einfach aus.</div>`) +
      sect("Eigene Waffen", "mit Inventar, Schusszähler und Reinigung", own, "Noch keine eigenen Waffen angelegt.") +
      sect("Leihwaffen", "z. B. Vereinswaffen – ideal für den Einstieg", loan, "Keine Leihwaffen angelegt.") +
      (old.length ? `<details class="card" style="margin-top:1.2rem"><summary><h2>Ausgemustert (${old.length})</h2></summary><div class="cards">${old.map(weaponCard).join("")}</div></details>` : "");
  }
  const _viewWeapons = viewWeapons;
  replaceRoute(_viewWeapons, uiWeapons);
  viewWeapons = uiWeapons;

  // ================================================================ Waffen: Detail (Leihwaffen schlanker)
  const _viewWeapon = viewWeapon;
  viewWeapon = async function (id) {
    await _viewWeapon(id);
    const w = await api(`/api/weapons/${id}`);
    const h1 = $("h1", $view);
    if (h1) h1.insertAdjacentHTML("beforeend", ` ${w.loan ? `<span class="badge loan">Leihwaffe${w.lender ? " · " + esc(w.lender) : ""}</span>` : ""}${w.active ? "" : ' <span class="badge">ausgemustert</span>'}`);
    if (!w.loan) return;
    $("#careF")?.closest("section")?.remove();
    $("#docF")?.closest("section")?.remove();
    const tbl = $(".dash section .tbl", $view);
    if (tbl) tbl.innerHTML = [["Art", `${catName(w.category)} (${esc(w.category)})`], ["Verliehen von", esc(w.lender || "–")],
      ["Hersteller / Modell", esc([w.manufacturer, w.model].filter(Boolean).join(" ") || "–")],
      ["Kaliber", esc(w.caliber || "–") + (w.caliber_mm ? ` · ${fmt(w.caliber_mm, 2)} mm` : "")], ["Standard-Scheibe", esc(w.target_name || "–")],
      ["Standard-Distanz", w.default_distance ? fmt(w.default_distance, 0) + " m" : "–"], ["Optik / Visierung", esc(w.optics || "–")],
      ["Geschossen", `${nf(w.total_shots)} Schuss in ${nf(w.trainings)} Training(s)`]].map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join("");
  };

  // ================================================================ Waffen: Formular
  viewWeaponForm = async function (id) {
    const q = hashQuery();
    const [w, cals] = await Promise.all([id ? api(`/api/weapons/${id}`) : Promise.resolve({category: "LW", active: true, loan: q.get("loan") === "1"}), api("/api/calibers")]);
    let loan = !!w.loan;
    const moreOpen = !!(w.manufacturer || w.model || w.serial || w.purchase_date || w.optics || w.accessories || w.initial_shots || w.clean_interval);
    $view.innerHTML = head(id ? "Waffe bearbeiten" : "Waffe anlegen", id ? `#/weapon/${id}` : "#/weapons") + `
    <form id="wf" class="stack">
      <div class="card"><div class="seg wide" role="radiogroup" aria-label="Besitz">
          <button type="button" role="radio" data-own="0">Eigene Waffe</button><button type="button" role="radio" data-own="1">Leihwaffe</button></div>
        <p class="muted small" id="w_ownhint" style="margin:.6rem 0 0"></p></div>
      <section class="card"><h2>Grunddaten</h2><div class="form">
        <div><label for="w_name">Bezeichnung *</label><input id="w_name" required maxlength="100" value="${esc(w.name)}"></div>
        <div><label for="w_cat">Art</label><select id="w_cat">${opt("LW", "Langwaffe (LW)", w.category)}${opt("KW", "Kurzwaffe (KW)", w.category)}</select></div>
        <div class="loan-only"><label for="w_lender">Verliehen von</label><input id="w_lender" maxlength="150" value="${esc(w.lender)}" placeholder="z. B. SV Musterstadt"></div>
        <div><label for="w_cal">Kaliber</label><input id="w_cal" list="callist" value="${esc(w.caliber)}" placeholder="z. B. 4,5 mm / .22 lr / 9 mm Luger">
          <datalist id="callist">${[...new Set([...cals, "4,5 mm", ".22 lr", "9 mm Luger", ".38 Special", ".357 Mag"])].map(c => `<option value="${esc(c)}">`).join("")}</datalist>
          <p class="small muted">Munition mit gleichem Kaliber wird automatisch zugeordnet.</p></div>
        <div><label for="w_calmm">Geschossdurchmesser in mm</label><input id="w_calmm" type="number" step="0.01" min="1" max="30" value="${w.caliber_mm ?? ""}"><p class="small muted">Für die Wertung (Lochgröße).</p></div>
      </div></section>
      <section class="card"><h2>Vorgaben für neue Trainings</h2><div class="form">
        <div><label for="w_target">Standard-Scheibe</label><select id="w_target">${opt("", "– keine –", w.default_target)}${Object.values(TARGETS).map(t => opt(t.key, t.name, w.default_target)).join("")}</select></div>
        <div><label for="w_dist">Standard-Distanz in m</label><input id="w_dist" type="number" step="any" min="1" value="${w.default_distance ?? ""}"></div>
      </div></section>
      <details class="card" ${moreOpen ? "open" : ""}><summary><h2>Weitere Angaben <span class="muted small">(optional)</span></h2></summary><div class="form">
        <div><label for="w_man">Hersteller</label><input id="w_man" value="${esc(w.manufacturer)}"></div>
        <div><label for="w_model">Modell</label><input id="w_model" value="${esc(w.model)}"></div>
        <div><label for="w_optics">Optik / Visierung</label><input id="w_optics" value="${esc(w.optics)}" placeholder="z. B. Diopter, ZF 3-12x50"></div>
        <div class="own-only"><label for="w_serial">Seriennummer</label><input id="w_serial" value="${esc(w.serial)}"></div>
        <div class="own-only"><label for="w_buy">Kaufdatum</label><input id="w_buy" type="date" value="${esc(w.purchase_date)}"></div>
        <div class="own-only"><label for="w_init">Schusszahl vor Erfassung</label><input id="w_init" type="number" min="0" step="1" value="${w.initial_shots ?? 0}"></div>
        <div class="own-only"><label for="w_clean">Reinigungshinweis alle … Schuss</label><input id="w_clean" type="number" min="1" step="1" value="${w.clean_interval ?? ""}" placeholder="z. B. 500"></div>
        <div class="full own-only"><label for="w_acc">Zubehör</label><input id="w_acc" value="${esc(w.accessories)}" placeholder="z. B. Riemen, Handstopp, Koffer"></div>
      </div></details>
      <section class="card"><div class="form">
        <div class="full"><label for="w_notes">Notizen</label><textarea id="w_notes" rows="3">${esc(w.notes)}</textarea></div>
        <div class="full"><label class="check"><input type="checkbox" id="w_active" ${w.active ? "checked" : ""}> Aktiv (beim Training zur Auswahl anbieten)</label></div>
      </div></section>
      <div class="actionbar"><button class="pri" type="submit">Speichern</button><a class="btn" href="${id ? `#/weapon/${id}` : "#/weapons"}">Abbrechen</a>
        ${id ? `<button type="button" class="danger" id="wdel" style="margin-left:auto">Löschen</button>` : ""}</div>
    </form>`;
    const setLoan = v => {
      loan = v;
      $$("[data-own]").forEach(b => { const on = b.dataset.own === (v ? "1" : "0"); b.classList.toggle("on", on); b.setAttribute("aria-checked", String(on)); });
      $$(".own-only").forEach(e => e.hidden = v);
      $$(".loan-only").forEach(e => e.hidden = !v);
      $("#w_name").placeholder = v ? "z. B. Vereins-LG Walther" : "z. B. Walther LG400";
      $("#w_ownhint").textContent = v
        ? "Leihwaffe, z. B. vom Verein: ohne Seriennummer, Reinigung und Dokumente. Beim Training wird Munition standardmäßig nicht vom eigenen Lager abgebucht."
        : "Eigene Waffe mit Inventardaten, Schusszähler, Reinigungshinweis und Dokumenten.";
    };
    $$("[data-own]").forEach(b => b.addEventListener("click", () => setLoan(b.dataset.own === "1")));
    setLoan(loan);
    $("#w_target").addEventListener("change", e => { const t = TARGETS[e.target.value]; if (t && !val("w_dist")) $("#w_dist").value = t.distance; if (t && !val("w_calmm")) $("#w_calmm").value = t.caliber; });
    $("#w_cal").addEventListener("change", () => { const mm = guessMm(val("w_cal")); if (mm && !val("w_calmm")) $("#w_calmm").value = mm; });
    $("#wf").addEventListener("submit", async e => {
      e.preventDefault();
      const body = {name: val("w_name"), category: val("w_cat"), manufacturer: strOrNull(val("w_man")), model: strOrNull(val("w_model")),
        caliber: strOrNull(val("w_cal")), caliber_mm: numOrNull(val("w_calmm")), default_target: strOrNull(val("w_target")),
        default_distance: numOrNull(val("w_dist")), serial: strOrNull(val("w_serial")), notes: strOrNull(val("w_notes")), active: $("#w_active").checked,
        purchase_date: strOrNull(val("w_buy")), optics: strOrNull(val("w_optics")), accessories: strOrNull(val("w_acc")),
        initial_shots: parseInt(val("w_init") || "0", 10) || 0, clean_interval: val("w_clean") ? parseInt(val("w_clean"), 10) : null,
        loan, lender: loan ? strOrNull(val("w_lender")) : null};
      try { const r = await api(id ? `/api/weapons/${id}` : "/api/weapons", {method: id ? "PATCH" : "POST", json: body}); location.hash = `#/weapon/${r.id}`; }
      catch (err) { showErr(err); }
    });
    if (id) action($("#wdel"), async () => {
      if (!confirm("Waffe löschen? Bestehende Ergebnisse bleiben erhalten (Waffenname wird als Text übernommen). Alternativ die Waffe nur deaktivieren.")) return;
      await api(`/api/weapons/${id}`, {method: "DELETE"}); location.hash = "#/weapons";
    });
  };

  // ================================================================ Training anlegen / bearbeiten
  viewTrainingForm = async function (id) {
    const q = hashQuery();
    const [weapons, allAmmo, ranges, discs] = await Promise.all([api("/api/weapons"), api("/api/ammo"), api("/api/ranges"), disciplines(true)]);
    const tr = id ? await api(`/api/trainings/${id}`) : {date: new Date().toISOString().slice(0, 10), scoring: "ring", weapon_id: +q.get("weapon_id") || null};
    const moreOpen = !!(tr.range_id || tr.location || tr.outdoor || tr.wind != null || tr.temp != null || tr.notes);
    $view.innerHTML = head(id ? "Training bearbeiten" : "Neues Training", id ? `#/training/${id}` : "#/results") + `
    <form id="tf" class="stack">
      <section class="card"><h2><span class="step">1</span> Wann &amp; was</h2><div class="form">
        <div><label for="f_date">Datum</label><input id="f_date" type="date" required value="${esc(tr.date)}"></div>
        <div><label for="t_event">Art</label><select id="t_event">${Object.entries(EVENT_TYPES).map(([k, v]) => opt(k, v, tr.event_type || "training")).join("")}</select></div>
        <div><label for="t_disc">Disziplin</label><select id="t_disc">${opt("", "– keine –", tr.discipline_id)}${discs.map(x => opt(x.id, x.name + (x.shots ? ` (${x.shots} Schuss)` : ""), tr.discipline_id)).join("")}</select><p class="small muted" id="disc_hint"></p></div>
        <div><label for="t_evname">Veranstaltung (optional)</label><input id="t_evname" maxlength="200" value="${esc(tr.event_name)}" placeholder="z. B. Kreismeisterschaft"></div>
      </div></section>
      <section class="card"><h2><span class="step">2</span> Waffe &amp; Munition</h2><div class="form">
        <div><label for="t_weapon">Waffe</label><select id="t_weapon"></select>
          <p class="small" style="margin:.35rem 0 0"><a href="#" id="loan_q">+ Leihwaffe schnell anlegen</a></p></div>
        <div><label for="t_ammo">Munition</label><select id="t_ammo"></select><p class="small muted" id="ammo_hint"></p>
          <label class="check small"><input type="checkbox" id="t_auto" ${tr.ammo_auto === 0 ? "" : "checked"}> Vom eigenen Lager abbuchen</label></div>
        <div class="full hintbox" id="loanbox" hidden>
          <strong>Leihwaffe anlegen</strong><div class="form" style="margin-top:.5rem">
            <div><label for="lq_name">Bezeichnung *</label><input id="lq_name" maxlength="100" placeholder="z. B. Vereins-LG"></div>
            <div><label for="lq_lender">Verliehen von</label><input id="lq_lender" maxlength="150" placeholder="z. B. SV Musterstadt"></div>
            <div><label for="lq_cat">Art</label><select id="lq_cat">${opt("LW", "Langwaffe (LW)")}${opt("KW", "Kurzwaffe (KW)")}</select></div>
            <div><label for="lq_cal">Kaliber</label><input id="lq_cal" list="lq_cals" placeholder="z. B. 4,5 mm"><datalist id="lq_cals">${["4,5 mm", ".22 lr", "9 mm Luger", ".38 Special"].map(c => `<option value="${c}">`).join("")}</datalist></div>
          </div><div class="row" style="margin-top:.6rem"><button type="button" class="pri" id="lq_save">Anlegen &amp; auswählen</button><button type="button" id="lq_cancel">Abbrechen</button></div></div>
      </div></section>
      <section class="card"><h2><span class="step">3</span> Scheibe &amp; Wertung</h2><div class="form">
        <div><label for="t_type">Scheibe</label><select id="t_type">${Object.values(TARGETS).map(t => opt(t.key, t.name, tr.target_type || localStorage.getItem("vx_last_type") || "lg10")).join("")}</select></div>
        <div><label for="t_dist">Distanz in m</label><input id="t_dist" type="number" min="1" step="any" inputmode="decimal" value="${tr.distance ?? ""}"></div>
        <div><label for="t_cat">Kurz- / Langwaffe</label><select id="t_cat">${opt("LW", "Langwaffe (LW)", tr.category)}${opt("KW", "Kurzwaffe (KW)", tr.category)}</select></div>
        <div><label for="t_scoring">Wertung</label><select id="t_scoring">${opt("ring", "Ganze Ringe", tr.scoring)}${opt("decimal", "Zehntelwertung", tr.scoring)}</select></div>
        <div><label for="t_cal">Geschossdurchmesser in mm</label><input id="t_cal" type="number" step="0.01" min="1" max="30" value="${tr.caliber ?? ""}"></div>
      </div></section>
      <details class="card" ${moreOpen ? "open" : ""}><summary><h2><span class="step">4</span> Ort, Wetter &amp; Notizen <span class="muted small">(optional)</span></h2></summary><div class="form">
        <div><label for="t_range">Schießstand</label><select id="t_range">${opt("", "– frei eingeben –", tr.range_id)}${ranges.map(r => opt(r.id, r.name, tr.range_id)).join("")}</select>
          ${ranges.length ? "" : `<p class="small muted"><a href="#/ranges">Stände anlegen</a>, um sie hier auszuwählen.</p>`}</div>
        <div><label for="t_loc">Ort / Stand</label><input id="t_loc" value="${esc(tr.location)}"></div>
        <div><label class="check" style="margin-top:1.5rem"><input type="checkbox" id="t_out" ${tr.outdoor ? "checked" : ""}> Im Freien (Wetter erfassen)</label></div>
        <div class="row" style="flex-wrap:nowrap"><div style="flex:1"><label for="t_wind">Wind km/h</label><input id="t_wind" type="number" min="0" max="200" step="any" value="${tr.wind ?? ""}" placeholder="auto"></div>
          <div style="flex:1"><label for="t_temp">Temperatur °C</label><input id="t_temp" type="number" min="-50" max="60" step="any" value="${tr.temp ?? ""}" placeholder="auto"></div></div>
        <div class="full"><label for="t_notes">Notizen</label><textarea id="t_notes" rows="3">${esc(tr.notes)}</textarea></div>
      </div></details>
      <div class="actionbar"><button class="pri" type="submit">Speichern</button><a class="btn" href="${id ? `#/training/${id}` : "#/results"}">Abbrechen</a></div>
    </form>`;
    const wSel = $("#t_weapon"), aSel = $("#t_ammo"), typeSel = $("#t_type"), calEl = $("#t_cal");
    const fillWeapons = cur => {
      const vis = weapons.filter(w => w.active || w.id === cur);
      const own = vis.filter(w => !w.loan), loan = vis.filter(w => w.loan);
      const o = w => opt(w.id, `${w.name}${w.caliber ? " (" + w.caliber + ")" : ""}${w.loan && w.lender ? " – " + w.lender : ""}`, cur);
      wSel.innerHTML = opt("", "– keine –", cur) + (own.length ? `<optgroup label="Eigene Waffen">${own.map(o).join("")}</optgroup>` : "") +
        (loan.length ? `<optgroup label="Leihwaffen">${loan.map(o).join("")}</optgroup>` : "");
    };
    const fillAmmo = cur => {
      const w = weapons.find(x => x.id === +wSel.value);
      const key = w ? normCal(w.caliber) : "";
      const list = w && key ? allAmmo.filter(a => normCal(a.caliber) === key) : allAmmo;
      aSel.innerHTML = opt("", "– keine –", cur) + list.map(a => opt(a.id, `${a.name}${a.caliber ? " (" + a.caliber + ")" : ""} – Bestand ${nf(a.stock)}`, cur)).join("");
      $("#ammo_hint").textContent = w && key ? (list.length ? `Passend zu ${w.caliber}: ${nf(list.reduce((s, a) => s + a.stock, 0))} Schuss auf Lager` : `Keine Munition im Kaliber ${w.caliber} angelegt`) : "";
      return list;
    };
    const ph = () => calEl.placeholder = "Standard: " + TARGETS[typeSel.value].caliber;
    const onWeapon = userChange => {
      const w = weapons.find(x => x.id === +wSel.value);
      if (w) {
        $("#t_cat").value = w.category;
        if (w.default_target && TARGETS[w.default_target]) typeSel.value = w.default_target;
        if (w.default_distance) $("#t_dist").value = w.default_distance;
        if (w.caliber_mm) calEl.value = w.caliber_mm;
        if (userChange && !id) $("#t_auto").checked = !w.loan;  // Leihwaffe: meist Vereinsmunition
        ph();
      }
      const list = fillAmmo(aSel.value);
      if (w && list.length === 1 && userChange) aSel.value = list[0].id;
      $("#ammo_hint").textContent += w?.loan ? (($("#ammo_hint").textContent ? " · " : "") + "Leihwaffe: Haken setzen, wenn du eigene Munition schießt.") : "";
    };
    fillWeapons(tr.weapon_id);
    typeSel.addEventListener("change", () => { ph(); if (!val("t_dist")) $("#t_dist").value = TARGETS[typeSel.value].distance; });
    wSel.addEventListener("change", () => onWeapon(true));
    fillAmmo(tr.ammo_id);
    // Leihwaffe direkt im Training anlegen
    const box = $("#loanbox");
    $("#loan_q").addEventListener("click", e => { e.preventDefault(); box.hidden = false; $("#lq_cat").value = $("#t_cat").value; $("#lq_name").focus(); });
    $("#lq_cancel").addEventListener("click", () => { box.hidden = true; });
    action($("#lq_save"), async () => {
      const name = val("lq_name");
      if (!name) return toast("Bitte eine Bezeichnung eingeben");
      const cal = strOrNull(val("lq_cal"));
      const w = await api("/api/weapons", {method: "POST", json: {name, loan: true, lender: strOrNull(val("lq_lender")), category: val("lq_cat"), caliber: cal,
        caliber_mm: guessMm(cal), default_target: typeSel.value, default_distance: numOrNull(val("t_dist")), active: true}});
      weapons.push(w); fillWeapons(w.id); box.hidden = true; onWeapon(true); toast("Leihwaffe angelegt");
    });
    const dSel = $("#t_disc");
    const applyDisc = init => {
      const x = discs.find(d => d.id === +dSel.value);
      $("#disc_hint").textContent = x ? [x.shots && `${x.shots} Schuss`, x.series_count && `${x.series_count} Serien`, x.time_limit && `${x.time_limit} min`].filter(Boolean).join(" · ") : "";
      if (x && !init) { if (x.target_type) { typeSel.value = x.target_type; ph(); } if (x.category) $("#t_cat").value = x.category; if (x.distance) $("#t_dist").value = x.distance; if (x.scoring) $("#t_scoring").value = x.scoring; }
    };
    dSel.addEventListener("change", () => applyDisc(false)); applyDisc(true);
    const rSel = $("#t_range");
    const applyRange = () => { const r = ranges.find(x => x.id === +rSel.value); $("#t_loc").disabled = !!r; if (r) { $("#t_loc").value = r.label || r.name; if (r.max_distance && numOrNull(val("t_dist")) > r.max_distance) toast(`Hinweis: ${r.name} hat max. ${fmt(r.max_distance, 0)} m`); } };
    rSel.addEventListener("change", applyRange); applyRange();
    if (!id && tr.weapon_id) onWeapon(true);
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
        if (!id && isOfflineErr(err) && typeof outbox !== "undefined") {  // offline: lokal speichern und später synchronisieren
          const localId = "L" + Date.now();
          await outbox.add({type: "training", localId, body, uid: ME.id});
          toast("Offline gespeichert – wird synchronisiert, sobald wieder Netz da ist");
          location.hash = `#/offline/${localId}`;
        } else showErr(err);
      }
    });
  };

  // ================================================================ Serien-Editor mit „Scheibe anpassen“
  /* Kalibrierung: mm (Scheibe) -> Pixel (entzerrtes Foto). Skalierung x = ppmm, y = ppmm·aspect, dann Drehung, dann Verschiebung. */
  const tfm = c => { const a = (c.angle || 0) * Math.PI / 180; return {cos: Math.cos(a), sin: Math.sin(a), sx: c.ppmm, sy: c.ppmm * (c.aspect || 1)}; };
  const toPx = (c, x, y) => { const t = tfm(c), u = x * t.sx, v = y * t.sy; return {x: c.cx + u * t.cos - v * t.sin, y: c.cy + u * t.sin + v * t.cos}; };
  const toMm = (c, px, py) => { const t = tfm(c), dx = px - c.cx, dy = py - c.cy; return {x: (dx * t.cos + dy * t.sin) / t.sx, y: (-dx * t.sin + dy * t.cos) / t.sy}; };
  const svgTf = c => `translate(${c.cx} ${c.cy}) rotate(${c.angle || 0}) scale(${c.ppmm} ${c.ppmm * (c.aspect || 1)})`;

  viewSeries = async function (id) {
    const s = await api(`/api/series/${id}`);
    const tr = s.training, t = TARGETS[tr.target_type], cal = tr.caliber || t.caliber;
    let dec = s.scoring === "decimal";
    const norm = c => c ? {aspect: 1, angle: 0, ...c} : null;
    const photo = !!(s.has_image && s.calib);
    const st = {hits: s.hits.map(h => ({x: h.x, y: h.y, source: h.source})), calib: norm(s.calib), mode: "view", tab: photo ? "photo" : "digital",
      zoom: 1, sel: null, dirty: false, calibDirty: false, timer: null, drag: null, pointers: new Map(), pinch: null,
      advanced: !!(s.calib && (Math.abs((s.calib.aspect || 1) - 1) > 0.001 || Math.abs(s.calib.angle || 0) > 0.01)),
      opacity: clamp(+(localStorage.getItem("vx_ring_op") || 0.85), 0.2, 1)};
    const base = (s.auto_calib || s.calib || {}).ppmm || 1;
    const warn = s.detect_info?.warnings || [];
    $view.innerHTML = head(`Serie ${s.position} · ${fmtDate(tr.date)}`, `#/training/${tr.id}`, `<span class="muted small" id="savestat" aria-live="polite"></span>`) + `
    ${warn.length ? `<div class="card warnbox small"><span>⚠️</span><div>${warn.map(esc).join("<br>")}${photo ? `<br><a href="#" id="go_fit">Scheibe jetzt anpassen →</a>` : ""}</div></div>` : ""}
    <div class="editor">
      <div class="ed-main">
        <div class="toolbar">
          <div class="seg" role="group" aria-label="Ansicht">${photo ? `<button type="button" data-tab="photo">Foto</button>` : ""}<button type="button" data-tab="digital">Digital</button></div>
          <div class="seg" role="group" aria-label="Werkzeug">
            <button type="button" data-mode="view" title="Ansehen">✋<span> Ansehen</span></button>
            <button type="button" data-mode="add" title="Treffer setzen oder verschieben">➕<span> Treffer</span></button>
            <button type="button" data-mode="del" title="Treffer entfernen">🗑️<span> Entfernen</span></button>
            ${photo ? `<button type="button" data-mode="fit" class="photo-only" title="Virtuelle Scheibe an das Foto anpassen">🎯<span> Scheibe anpassen</span></button>` : ""}</div>
          <div class="seg photo-only" role="group" aria-label="Zoom"><button type="button" id="z_out" aria-label="Verkleinern">−</button><button type="button" id="z_lbl" disabled>100 %</button><button type="button" id="z_in" aria-label="Vergrößern">+</button></div>
        </div>
        <div class="stage" id="stage"></div>
        <p class="muted small" id="hint"></p>
        ${photo ? `<div class="card fitpanel" id="fitpanel" hidden>
          <div class="row between"><h2>Scheibe anpassen</h2><button type="button" class="pri sm" id="fit_done">Fertig</button></div>
          <p class="small muted" style="margin-top:0">Scheibe ziehen = verschieben · <span style="color:#d4a017">gelben Griff</span> auf den Rand des schwarzen Spiegels ziehen = Größe. Die Treffer bleiben an ihrer Stelle im Foto, die Wertung wird neu berechnet.</p>
          <div class="fitgrid">
            <div><span class="lbl">Position</span><div class="dpad"><button type="button" data-nudge="0,-1" aria-label="Nach oben">↑</button><button type="button" data-nudge="-1,0" aria-label="Nach links">←</button><button type="button" data-nudge="0,1" aria-label="Nach unten">↓</button><button type="button" data-nudge="1,0" aria-label="Nach rechts">→</button></div></div>
            <div><span class="lbl">Größe</span><div class="seg"><button type="button" data-fit="s-" aria-label="Kleiner">−</button><button type="button" disabled id="fit_s"></button><button type="button" data-fit="s+" aria-label="Größer">+</button></div></div>
            <div><span class="lbl">Ringe sichtbar</span><input type="range" id="fit_op" min="0.2" max="1" step="0.05" value="${st.opacity}" aria-label="Sichtbarkeit der Ringe" style="width:140px"></div>
          </div>
          <label class="check small"><input type="checkbox" id="fit_adv" ${st.advanced ? "checked" : ""}> Verzerrung und Drehung korrigieren (bei schräg fotografierter Scheibe)</label>
          <div class="fitgrid" id="fit_advbox">
            <div><span class="lbl">Höhe / Breite</span><div class="seg"><button type="button" data-fit="a-" aria-label="Flacher">−</button><button type="button" disabled id="fit_a"></button><button type="button" data-fit="a+" aria-label="Höher">+</button></div></div>
            <div><span class="lbl">Drehung</span><div class="seg"><button type="button" data-fit="r-" aria-label="Links drehen">⟲</button><button type="button" disabled id="fit_r"></button><button type="button" data-fit="r+" aria-label="Rechts drehen">⟳</button></div></div>
          </div>
          <div class="row"><button type="button" id="fit_auto" ${s.auto_calib ? "" : "disabled"}>↺ Automatische Erkennung wiederherstellen</button></div>
          <p class="small muted" style="margin-bottom:0">Tastatur: Pfeiltasten verschieben (mit Umschalt schneller), + / − ändert die Größe. Am Handy: mit zwei Fingern Größe ändern.</p>
        </div>` : ""}
      </div>
      <aside class="ed-side">
        <div class="card">
          <div class="row between" style="align-items:flex-end"><div><div class="muted small">Ergebnis</div><div class="result-total" id="total"></div></div>
            <div style="text-align:right"><div class="muted small" id="shotinfo"></div><div class="small" id="computed"></div></div></div>
          <details style="margin-top:.8rem" ${s.manual_total != null || s.manual_shots != null || s.scoring_override ? "open" : ""}><summary class="small">Ergebnis von Hand korrigieren</summary>
            <div style="margin-top:.6rem"><label for="mt">Summe (leer = automatisch)</label>
              <div class="row" style="flex-wrap:nowrap"><input id="mt" type="number" step="${dec ? "0.1" : "1"}" min="0" value="${s.manual_total ?? ""}"><button type="button" id="mt_save">OK</button></div></div>
            <div style="margin-top:.6rem"><label for="ms">Schusszahl (leer = Anzahl Treffer)</label>
              <div class="row" style="flex-wrap:nowrap"><input id="ms" type="number" step="1" min="0" value="${s.manual_shots ?? ""}"><button type="button" id="ms_save">OK</button></div></div>
            <div style="margin-top:.6rem"><label for="sc_mode">Wertung dieser Serie</label>
              <select id="sc_mode"><option value="">wie Training (${tr.scoring === "decimal" ? "Zehntel" : "ganze Ringe"})</option><option value="ring" ${s.scoring_override === "ring" ? "selected" : ""}>Ganze Ringe</option><option value="decimal" ${s.scoring_override === "decimal" ? "selected" : ""}>Zehntelwertung (z. B. 10,9)</option></select></div>
          </details>
        </div>
        <div class="card"><h2>Treffer</h2><div class="shots"><table id="shots"></table></div><div class="small muted" id="group" style="margin-top:.6rem"></div></div>
        <details class="card" ${s.notes ? "open" : ""}><summary><h2>Notizen &amp; Bedingungen</h2></summary>
          <textarea id="snotes" rows="3" maxlength="5000" placeholder="z. B. Visierung 2 Klicks hoch, Wind von links, Gegenlicht">${esc(s.notes)}</textarea>
          <button type="button" id="snotes_save" style="margin-top:.5rem">Notiz speichern</button></details>
        <div class="row">${s.has_image ? `<button type="button" id="redetect">🔄 Neu erkennen</button>` : ""}
          <a class="btn" href="${s.svg_url}" download="serie-${s.position}.svg">⬇️ SVG</a><button type="button" class="danger" id="sdel" style="margin-left:auto">Serie löschen</button></div>
      </aside>
    </div>`;
    const stage = $("#stage");
    const setStat = m => $("#savestat").textContent = m;
    const ZOOMS = [1, 1.5, 2, 3, 4];

    function handlesSVG(svg) {
      const c = st.calib, m = svg.getScreenCTM(), k = m && m.a ? 1 / m.a : 1;  // Bildpixel pro Bildschirmpixel
      const br = t.black_d / 2, r1 = t.ring1_d / 2;
      const hs = toPx(c, br, 0), hv = toPx(c, 0, br), hr = toPx(c, 0, -r1);
      let out = `<g class="handles">`;
      out += `<line x1="${c.cx}" y1="${c.cy}" x2="${hs.x}" y2="${hs.y}" stroke="#ffd166" stroke-width="${1.5 * k}" stroke-dasharray="${5 * k} ${4 * k}"/>`;
      out += `<g data-h="move"><circle cx="${c.cx}" cy="${c.cy}" r="${16 * k}" fill="rgba(0,229,255,.25)" stroke="#00e5ff" stroke-width="${2 * k}"/>
        <path d="M${c.cx - 9 * k} ${c.cy}h${18 * k}M${c.cx} ${c.cy - 9 * k}v${18 * k}" stroke="#00e5ff" stroke-width="${2 * k}"/></g>`;
      out += `<circle data-h="scale" cx="${hs.x}" cy="${hs.y}" r="${12 * k}" fill="#ffd166" stroke="#000" stroke-width="${1.5 * k}"><title>Größe</title></circle>`;
      if (st.advanced) {
        out += `<circle data-h="aspect" cx="${hv.x}" cy="${hv.y}" r="${11 * k}" fill="#b197fc" stroke="#000" stroke-width="${1.5 * k}"><title>Höhe</title></circle>`;
        out += `<line x1="${c.cx}" y1="${c.cy}" x2="${hr.x}" y2="${hr.y}" stroke="#63e6be" stroke-width="${1.2 * k}" stroke-dasharray="${3 * k} ${4 * k}"/>
          <circle data-h="rotate" cx="${hr.x}" cy="${hr.y}" r="${11 * k}" fill="#63e6be" stroke="#000" stroke-width="${1.5 * k}"><title>Drehung</title></circle>`;
      }
      return out + `</g>`;
    }
    function render() {
      if (!photo && st.tab === "photo") st.tab = "digital";
      if (st.tab !== "photo" && st.mode === "fit") st.mode = "view";
      $$("[data-tab]").forEach(b => b.classList.toggle("on", b.dataset.tab === st.tab));
      $$("[data-mode]").forEach(b => b.classList.toggle("on", b.dataset.mode === st.mode));
      $$(".photo-only").forEach(e => e.hidden = st.tab !== "photo");
      if ($("#fitpanel")) $("#fitpanel").hidden = st.mode !== "fit";
      stage.classList.toggle("fit", st.mode === "fit");
      const touch = st.mode === "view" ? "auto" : "none";
      if (st.tab === "photo") {
        const c = st.calib;
        if (!stage.querySelector("img")) {
          stage.innerHTML = `<div class="stage-inner" id="inner"><img src="${s.image_url}" alt="Foto der Scheibe"><svg class="ov" id="ov" viewBox="0 0 ${c.w} ${c.h}" preserveAspectRatio="none"></svg></div>`;
          bindPointer($("#ov"));
          $("#inner img").addEventListener("load", () => render());
        }
        $("#inner").style.width = (st.zoom * 100) + "%";
        $("#z_lbl").textContent = Math.round(st.zoom * 100) + " %";
        const ov = $("#ov"); ov.style.touchAction = touch;
        ov.innerHTML = `<g transform="${svgTf(c)}"><g opacity="${st.opacity}">${ringsSVG(t, true)}</g>${hitsSVG(t, st.hits, cal, true, st.sel)}</g>${st.mode === "fit" ? handlesSVG(ov) : ""}`;
        if (st.mode === "fit") {
          $("#fit_s").textContent = Math.round(c.ppmm / base * 1000) / 10 + " %";
          $("#fit_a").textContent = fmt(c.aspect || 1, 3);
          $("#fit_r").textContent = fmt(c.angle || 0, 1) + "°";
          $("#fit_advbox").hidden = !st.advanced;
        }
      } else {
        if (!stage.querySelector("#dg")) { stage.innerHTML = `<div class="stage-inner" style="background:#f4f1ea">${digitalTarget(t, [], cal, {id: "dg"})}</div>`; bindPointer($("#dg")); }
        const dg = $("#dg"); dg.style.touchAction = touch;
        dg.querySelector("g.hits").innerHTML = hitsSVG(t, st.hits, cal, false, st.sel);
      }
      $("#hint").textContent = {view: "Ansehen – zum Bearbeiten oben ein Werkzeug wählen.", add: "Tippen = neuer Treffer · vorhandenen Treffer ziehen = verschieben.",
        del: "Auf einen Treffer tippen, um ihn zu entfernen.", fit: "Scheibe ziehen = verschieben · gelben Griff ziehen = Größe."}[st.mode];
      const rows = st.hits.map((h, i) => ({i, h, sc: scoreHit(t, h.x, h.y, cal)}));
      const computed = Math.round(rows.reduce((a, r) => a + (dec ? r.sc.decimal : r.sc.ring), 0) * 10) / 10;
      const mt = $("#mt").value, ms = $("#ms").value;
      $("#total").textContent = fmt(mt !== "" ? parseFloat(mt) : computed, dec ? 1 : 0);
      $("#computed").textContent = mt !== "" ? `berechnet ${fmt(computed, dec ? 1 : 0)}` : "";
      $("#shotinfo").textContent = `${ms !== "" ? ms : rows.length} Schuss${dec ? " · Zehntel" : ""}`;
      $("#shots").innerHTML = rows.length ? rows.map(r => `<tr class="${r.i === st.sel ? "sel" : ""}"><td class="muted">${r.i + 1}</td>
        <td><strong>${dec ? fmt(r.sc.decimal, 1) : r.sc.ring}</strong>${r.sc.inner ? ' <span class="badge">IZ</span>' : ""}</td><td class="muted small">${r.h.source === "auto" ? "automatisch" : "von Hand"}</td>
        <td style="text-align:right"><button type="button" class="sm" data-rm="${r.i}" aria-label="Treffer ${r.i + 1} entfernen">✕</button></td></tr>`).join("") : `<tr><td class="muted">Noch keine Treffer – Werkzeug „Treffer“ wählen und auf die Scheibe tippen.</td></tr>`;
      const g = groupStats(st.hits);
      const moa = mm => tr.distance ? ` (${fmt(mm / (tr.distance * 0.290888), 2)} MOA)` : "";
      $("#group").innerHTML = g ? `Trefferlage: ${fmt(Math.abs(g.mx), 1)} mm ${g.mx >= 0 ? "rechts" : "links"}, ${fmt(Math.abs(g.my), 1)} mm ${g.my >= 0 ? "tief" : "hoch"}` +
        (st.hits.length > 1 ? `<br>Streukreis: <strong>${fmt(g.spread, 1)} mm</strong>${moa(g.spread)} · mittlerer Radius ${fmt(g.mr, 1)} mm` : "") : "";
    }
    function changed(calib = false) {
      st.dirty = true; if (calib) st.calibDirty = true;
      setStat("Änderungen …"); clearTimeout(st.timer); st.timer = setTimeout(save, 900); render();
    }
    const calOut = c => ({cx: +c.cx.toFixed(2), cy: +c.cy.toFixed(2), ppmm: +c.ppmm.toFixed(5), w: c.w, h: c.h, aspect: +(c.aspect || 1).toFixed(4), angle: +(c.angle || 0).toFixed(2)});
    async function save() {
      clearTimeout(st.timer); if (!st.dirty) return;
      st.dirty = false; setStat("Speichere …");
      try {
        if (st.calibDirty) { st.calibDirty = false; await api(`/api/series/${id}`, {method: "PATCH", json: {calib: calOut(st.calib)}}); }
        await api(`/api/series/${id}/hits`, {method: "PUT", json: st.hits.map(h => ({x: +h.x.toFixed(2), y: +h.y.toFixed(2), source: h.source}))});
        setStat("Gespeichert ✓");
      } catch (e) { st.dirty = true; setStat("Speichern fehlgeschlagen – " + e.message); }
    }
    /* Kalibrierung ändern: Treffer behalten ihre Position im Foto, ihre mm-Koordinaten werden neu berechnet */
    function recalib(fn) {
      const old = {...st.calib}, px = st.hits.map(h => toPx(old, h.x, h.y));
      fn(st.calib);
      const c = st.calib;
      c.ppmm = clamp(c.ppmm, base * 0.2, base * 5);
      c.aspect = clamp(c.aspect || 1, 0.5, 2);
      c.angle = ((((c.angle || 0) + 180) % 360) + 360) % 360 - 180;
      st.hits.forEach((h, i) => { const m = toMm(c, px[i].x, px[i].y); h.x = m.x; h.y = m.y; });
      changed(true);
    }
    const nudge = (dx, dy, f = 1) => recalib(c => { const step = 0.5 * c.ppmm * f; c.cx += dx * step; c.cy += dy * step; });
    const scaleBy = f => recalib(c => { c.ppmm *= f; });
    function bindPointer(svg) {
      const isOv = svg.id === "ov";
      const pt = e => {
        const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY;
        const q = p.matrixTransform(svg.getScreenCTM().inverse());
        if (!isOv) return {x: q.x, y: q.y};
        const m = toMm(st.calib, q.x, q.y);
        return {px: q.x, py: q.y, x: m.x, y: m.y};
      };
      const nearest = p => {
        const scr = svg.getScreenCTM().a * (isOv ? st.calib.ppmm : 1);
        const thr = Math.max(cal * 0.75, 16 / scr);
        let best = null, bd = Infinity;
        st.hits.forEach((h, i) => { const d = Math.hypot(h.x - p.x, h.y - p.y); if (d < bd) { bd = d; best = i; } });
        return bd <= thr ? best : null;
      };
      svg.addEventListener("pointerdown", e => {
        if (st.mode === "view") return;
        e.preventDefault();
        const p = pt(e);
        if (st.mode === "fit" && isOv) {
          st.pointers.set(e.pointerId, {x: p.px, y: p.py});
          if (st.pointers.size === 2) {  // Zwei-Finger-Geste: Größe + Position
            const [a, b] = [...st.pointers.values()];
            st.pinch = {d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, c: {...st.calib}};
            st.drag = null;
          } else {
            const hnd = e.target.closest("[data-h]")?.dataset.h || "pan";
            st.drag = {kind: hnd, sx: p.px, sy: p.py, c: {...st.calib}};
          }
        } else if (st.mode === "add") {
          let i = nearest(p);
          if (i == null) { st.hits.push({x: p.x, y: p.y, source: "manual"}); i = st.hits.length - 1; changed(); }
          st.sel = i; st.drag = {kind: "hit", i};
        } else if (st.mode === "del") {
          const i = nearest(p); if (i != null) { st.hits.splice(i, 1); st.sel = null; changed(); } return;
        }
        try { svg.setPointerCapture(e.pointerId); } catch {}
        render();
      });
      svg.addEventListener("pointermove", e => {
        if (!st.drag && !st.pinch) return;
        const p = pt(e);
        if (st.pinch && st.pointers.has(e.pointerId)) {
          st.pointers.set(e.pointerId, {x: p.px, y: p.py});
          const [a, b] = [...st.pointers.values()], pc = st.pinch;
          const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
          recalib(c => { c.ppmm = pc.c.ppmm * d / pc.d; c.cx = pc.c.cx + ((a.x + b.x) / 2 - pc.mx); c.cy = pc.c.cy + ((a.y + b.y) / 2 - pc.my); });
          return;
        }
        const dr = st.drag;
        if (dr.kind === "hit") { const h = st.hits[dr.i]; h.x = p.x; h.y = p.y; h.source = "manual"; changed(); return; }
        const c0 = dr.c, dx = p.px - c0.cx, dy = p.py - c0.cy, tt = tfm(c0);
        if (dr.kind === "move" || dr.kind === "pan") recalib(c => { c.cx = c0.cx + (p.px - dr.sx); c.cy = c0.cy + (p.py - dr.sy); });
        else if (dr.kind === "scale") { const u = dx * tt.cos + dy * tt.sin; if (u > 2) recalib(c => { c.ppmm = u / (t.black_d / 2); }); }
        else if (dr.kind === "aspect") { const v = -dx * tt.sin + dy * tt.cos; if (v > 2) recalib(c => { c.aspect = v / (t.black_d / 2 * c.ppmm); }); }
        else if (dr.kind === "rotate") recalib(c => { c.angle = Math.atan2(dy, dx) * 180 / Math.PI + 90; });
      });
      const end = e => { st.pointers.delete(e.pointerId); if (st.pointers.size < 2) st.pinch = null; st.drag = null; };
      svg.addEventListener("pointerup", end); svg.addEventListener("pointercancel", end);
      if (isOv) svg.addEventListener("wheel", e => {
        if (st.mode !== "fit") return;
        e.preventDefault(); scaleBy(e.deltaY < 0 ? 1.005 : 1 / 1.005);
      }, {passive: false});
    }
    const onKey = e => {
      if (st.mode !== "fit" || st.tab !== "photo") return;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || "")) return;
      const f = e.shiftKey ? 5 : 1;
      const map = {ArrowLeft: () => nudge(-1, 0, f), ArrowRight: () => nudge(1, 0, f), ArrowUp: () => nudge(0, -1, f), ArrowDown: () => nudge(0, 1, f),
        "+": () => scaleBy(1 + 0.005 * f), "=": () => scaleBy(1 + 0.005 * f), "-": () => scaleBy(1 / (1 + 0.005 * f))};
      if (map[e.key]) { e.preventDefault(); map[e.key](); }
    };
    const onResize = () => { if (st.mode === "fit") render(); };
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    cleanup = async () => { document.removeEventListener("keydown", onKey); window.removeEventListener("resize", onResize); await save(); };

    $$("[data-tab]").forEach(b => b.addEventListener("click", () => { st.tab = b.dataset.tab; stage.innerHTML = ""; render(); }));
    $$("[data-mode]").forEach(b => b.addEventListener("click", () => { st.mode = b.dataset.mode; render(); }));
    $("#z_in").addEventListener("click", () => { st.zoom = ZOOMS[Math.min(ZOOMS.length - 1, ZOOMS.indexOf(st.zoom) + 1)]; render(); });
    $("#z_out").addEventListener("click", () => { st.zoom = ZOOMS[Math.max(0, ZOOMS.indexOf(st.zoom) - 1)]; render(); });
    $("#go_fit")?.addEventListener("click", e => { e.preventDefault(); st.tab = "photo"; st.mode = "fit"; render(); $("#fitpanel")?.scrollIntoView({behavior: "smooth", block: "nearest"}); });
    if (photo) {
      $$("[data-nudge]").forEach(b => b.addEventListener("click", ev => { const [x, y] = b.dataset.nudge.split(",").map(Number); nudge(x, y, ev.shiftKey ? 5 : 1); }));
      $$("[data-fit]").forEach(b => b.addEventListener("click", ev => {
        const f = ev.shiftKey ? 5 : 1;
        ({"s-": () => scaleBy(1 / (1 + 0.005 * f)), "s+": () => scaleBy(1 + 0.005 * f),
          "a-": () => recalib(c => { c.aspect = (c.aspect || 1) - 0.005 * f; }), "a+": () => recalib(c => { c.aspect = (c.aspect || 1) + 0.005 * f; }),
          "r-": () => recalib(c => { c.angle = (c.angle || 0) - 0.5 * f; }), "r+": () => recalib(c => { c.angle = (c.angle || 0) + 0.5 * f; })})[b.dataset.fit]();
      }));
      $("#fit_op").addEventListener("input", e => { st.opacity = +e.target.value; localStorage.setItem("vx_ring_op", e.target.value); render(); });
      $("#fit_adv").addEventListener("change", e => {
        st.advanced = e.target.checked;
        if (!st.advanced && (Math.abs((st.calib.aspect || 1) - 1) > 0.001 || st.calib.angle)) recalib(c => { c.aspect = 1; c.angle = 0; }); else render();
      });
      $("#fit_done").addEventListener("click", () => { st.mode = "view"; render(); save(); });
      if (s.auto_calib) $("#fit_auto").addEventListener("click", () => {
        if (!confirm("Automatisch erkannte Lage wiederherstellen? Die Treffer bleiben an ihrer Stelle im Foto.")) return;
        recalib(c => Object.assign(c, {cx: s.auto_calib.cx, cy: s.auto_calib.cy, ppmm: s.auto_calib.ppmm, aspect: 1, angle: 0}));
      });
    }
    $("#shots").addEventListener("click", e => { const b = e.target.closest("[data-rm]"); if (!b) return; st.hits.splice(+b.dataset.rm, 1); st.sel = null; changed(); });
    const patchNum = async (field, el, int) => {
      const v = el.value.trim() === "" ? null : (int ? parseInt(el.value, 10) : parseFloat(el.value));
      if (v !== null && (!isFinite(v) || v < 0)) return toast("Bitte eine gültige Zahl eingeben");
      await api(`/api/series/${id}`, {method: "PATCH", json: {[field]: v}}); toast(v === null ? "Automatischer Wert aktiv" : "Gespeichert"); render();
    };
    action($("#mt_save"), () => patchNum("manual_total", $("#mt")));
    action($("#ms_save"), () => patchNum("manual_shots", $("#ms"), true));
    $("#sc_mode").addEventListener("change", async e => {
      try { const r = await api(`/api/series/${id}`, {method: "PATCH", json: {scoring: e.target.value || null}}); dec = r.scoring === "decimal"; $("#mt").step = dec ? "0.1" : "1"; render(); toast("Wertung geändert"); }
      catch (err) { showErr(err); }
    });
    action($("#snotes_save"), async () => { await api(`/api/series/${id}`, {method: "PATCH", json: {notes: strOrNull($("#snotes").value.trim())}}); toast("Notiz gespeichert"); });
    action($("#sdel"), async () => { if (!confirm("Serie löschen?")) return; st.dirty = false; await api(`/api/series/${id}`, {method: "DELETE"}); location.hash = `#/training/${tr.id}`; });
    if ($("#redetect")) action($("#redetect"), async () => {
      if (!confirm("Automatische Erkennung erneut ausführen? Von Hand gesetzte Treffer und die angepasste Scheibe gehen verloren.")) return;
      st.dirty = false; setStat("Werte aus …"); await api(`/api/series/${id}/redetect`, {method: "POST"}); viewSeries(id);
    });
    render();
    requestAnimationFrame(render);  // Griffe nach dem Layout in korrekter Bildschirmgröße zeichnen
  };
})();
