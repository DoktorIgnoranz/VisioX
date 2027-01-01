"use strict";
/* VisioX – Englische Oberfläche. Übersetzt die gerenderten deutschen Texte per Wörterbuch (ohne Build-Schritt).
   Sprache: Konto → Sprache (auto/de/en). PDFs, E-Mails und Rechtstexte bleiben deutsch. */
(function () {
  const D = {
    "Dashboard": "Dashboard", "Ergebnisse": "Results", "Analyse": "Analysis", "Ziele": "Goals", "Kalender": "Calendar", "Waffen": "Firearms",
    "Munition": "Ammunition", "Stände": "Ranges", "Gruppen": "Groups", "Konto": "Account", "Admin": "Admin", "Lade …": "Loading …",
    "Anmelden": "Sign in", "Benutzername": "Username", "Passwort": "Password", "Passwort vergessen?": "Forgot password?", "oder": "or",
    "Noch kein Konto?": "No account yet?", "Jetzt registrieren": "Sign up now", "Registrieren": "Sign up", "Anzeigename": "Display name",
    "E-Mail": "E-mail", "E-Mail (optional)": "E-mail (optional)", "Konto anlegen": "Create account", "Zurück zur Anmeldung": "Back to sign in",
    "Mind. 10 Zeichen, Groß-/Kleinbuchstaben und eine Ziffer.": "At least 10 characters, upper/lower case and a digit.",
    "Wird für „Passwort vergessen“ benötigt.": "Needed for “Forgot password”.", "Ich habe die": "I have read the", "gelesen und stimme ihnen zu.": "and agree to them.",
    "Hinweise zur Verarbeitung deiner Daten:": "How your data is processed:", "Datenschutzhinweise": "Privacy notice", "Datenschutz": "Privacy", "Impressum": "Imprint",
    "AGB": "Terms", "AGB zustimmen": "Accept terms", "Zustimmen und fortfahren": "Accept and continue", "Abmelden": "Sign out",
    "Ich habe die AGB gelesen und stimme ihnen zu.": "I have read and accept the terms.", "Informationen zur Datenverarbeitung findest du in den": "Information on data processing can be found in the",
    "Datenschutzhinweisen": "privacy notice", "Ersteinrichtung": "Initial setup", "Lege das erste Administrator-Konto an.": "Create the first administrator account.",
    "Mit Passkey anmelden": "Sign in with passkey", "Keine Anmeldemethode konfiguriert.": "No sign-in method configured.", "Fast geschafft": "Almost done",
    "Zur Anmeldung": "To sign in", "Passwort vergessen": "Forgot password", "Link anfordern": "Request link", "E-Mail unterwegs": "E-mail on its way",
    "Bitte auch den Spam-Ordner prüfen.": "Please also check your spam folder.", "Neues Passwort festlegen": "Set new password", "Neues Passwort": "New password",
    "Neues Passwort wiederholen": "Repeat new password", "Zwei-Faktor-Bestätigung": "Two-factor verification", "Bestätigen": "Confirm",
    // Dashboard
    "Anpassen": "Customize", "Fertig": "Done", "Neues Training": "New session", "Kennzahlen": "Key figures", "Trainings": "Sessions",
    "Schuss": "Rounds", "Ø Ringe/Schuss": "Avg. rings/shot", "Beste Serie (Ø)": "Best series (avg.)", "Innenzehner": "Inner tens", "Letztes Training": "Last session",
    "Leistungsverlauf (Ø Ringe pro Schuss)": "Performance trend (avg. rings per shot)", "Leistungsverlauf": "Performance trend", "Trainings pro Monat": "Sessions per month",
    "Schuss pro Monat": "Rounds per month", "Ø Ringe pro Schuss je Monat": "Avg. rings per shot by month", "Trainings nach Wochentag": "Sessions by weekday",
    "Ringverteilung aller Treffer": "Ring distribution of all hits", "Ringverteilung": "Ring distribution", "Leistung nach Waffe": "Performance by firearm",
    "Leistung nach Distanz": "Performance by distance", "Kurzwaffe / Langwaffe": "Handgun / long gun", "Leistung nach Scheibe": "Performance by target",
    "Munitionsbestand": "Ammunition stock", "Wartung & Schusszähler": "Maintenance & round counter", "Training / Verein / Wettkampf": "Training / club / competition",
    "Letzte Trainings": "Recent sessions", "Bedürfnis-Status (12/18-Regel)": "Requirement status (12/18 rule)", "Munitionskosten": "Ammunition costs",
    "Persönliche Bestwerte": "Personal bests", "Nächste Termine": "Upcoming events", "Gesamt": "Total", "Kurzwaffe": "Handgun", "Langwaffe": "Long gun",
    "erfüllt": "met", "Dieser Monat": "This month", "Seit 1. Januar": "Since 1 January", "Letzte 12 Monate": "Last 12 months", "Kosten pro Monat": "Cost per month",
    "Widget hinzufügen:": "Add widget:", "Breite ändern": "Change width", "Nach oben": "Move up", "Nach unten": "Move down", "Entfernen": "Remove",
    "Standard wiederherstellen": "Restore default", "Dashboard gespeichert": "Dashboard saved", "Noch keine Trainings.": "No sessions yet.",
    "Noch keine Ziele.": "No goals yet.", "Ziele verwalten →": "Manage goals →", "Kalender →": "Calendar →", "Keine Termine geplant.": "No events planned.",
    "Termin anlegen": "Add event", "Noch keine Bestwerte.": "No personal bests yet.", "Beste Serie": "Best series", "Keine aktiven Waffen.": "No active firearms.",
    "niedrig": "low", "seit Reinigung": "since cleaning", "Reinigung fällig": "Cleaning due", "bald reinigen": "clean soon", "Für ein Diagramm werden mindestens 2 Werte benötigt.": "At least 2 values are needed for a chart.",
    "Keine Widgets – über „Anpassen“ hinzufügen.": "No widgets – add them via “Customize”.", "Noch keine Daten.": "No data yet.", "gleitender Ø (5)": "moving avg. (5)",
    // Filter
    "Zeitraum": "Period", "Waffe": "Firearm", "Art": "Type", "KW / LW": "HG / LG", "Distanz": "Distance", "Scheibe": "Target", "Disziplin": "Discipline",
    "Alle": "All", "alle": "all", "Filter zurücksetzen": "Reset filters", "30 Tage": "30 days", "90 Tage": "90 days", "6 Monate": "6 months", "12 Monate": "12 months",
    "Vereinsabend": "Club evening", "Wettkampf": "Competition", "Sonstiges": "Other",
    // Ergebnisse / Training
    "Keine Ergebnisse für diese Filter.": "No results for these filters.", "Schießbuch exportieren (PDF / CSV)": "Export logbook (PDF / CSV)", "PDF herunterladen": "Download PDF",
    "CSV herunterladen": "Download CSV", "Unterschrift / Stempel": "Signature / stamp", "Bestätigungsfeld am Ende": "Confirmation field at the end", "Spalte je Eintrag": "Column per entry",
    "ohne": "none", "Titel (optional)": "Title (optional)", "Von": "From", "Bis": "To", "Training bearbeiten": "Edit session", "Datum": "Date",
    "Veranstaltung / Schießstand": "Event / range", "Waffe (Vorlage)": "Firearm (template)", "– keine –": "– none –", "Aus eigenem Lager abbuchen": "Deduct from own stock",
    "Kurz- / Langwaffe": "Handgun / long gun", "Distanz in m": "Distance in m", "Wertung": "Scoring", "Ganze Ringe": "Whole rings", "Zehntelwertung": "Decimal scoring",
    "Geschossdurchmesser mm (leer = Standard)": "Bullet diameter mm (empty = default)", "Schießstand": "Range", "– frei eingeben –": "– enter manually –", "Ort / Stand": "Location / range",
    "Im Freien (Wetter erfassen)": "Outdoors (record weather)", "Wind km/h": "Wind km/h", "Temperatur °C": "Temperature °C", "Notizen": "Notes", "Speichern": "Save",
    "Abbrechen": "Cancel", "Bearbeiten": "Edit", "Löschen": "Delete", "Serie hinzufügen": "Add series", "Scheiben pro Foto": "Targets per photo",
    "1 (Einzelscheibe)": "1 (single target)", "2 nebeneinander": "2 side by side", "3 nebeneinander": "3 side by side", "5 nebeneinander (Streifen)": "5 side by side (strip)",
    "2 untereinander": "2 stacked", "2 × 2": "2 × 2", "5 × 2 (Zehnerstreifen)": "5 × 2 (strip of ten)", "Foto aufnehmen": "Take photo", "Bild(er) wählen": "Choose image(s)",
    "Ohne Foto erfassen": "Enter without photo", "Neuer Bestwert!": "New personal best!", "Munitionsverbrauch": "Ammunition used", "aus eigenem Lager": "from own stock",
    "Mindestbestand erreicht": "Minimum stock reached", "Noch keine Durchgänge": "No series yet", "Wetter": "Weather", "Ort": "Location", "Zehntel": "Decimal",
    "Serie löschen": "Delete series", "Neu erkennen": "Re-detect", "Treffer": "Hits", "Mitte": "Center", "Ringe größer": "Rings larger", "Ringe kleiner": "Rings smaller",
    "Handkorrektur Summe (leer = automatisch)": "Manual total (empty = automatic)", "Schusszahl (leer = Anzahl Treffer)": "Rounds (empty = number of hits)",
    "Wertung dieses Durchgangs": "Scoring of this series", "Notizen & Bedingungen": "Notes & conditions", "Notiz speichern": "Save note", "manuell korrigiert": "manually corrected",
    "Streukreis": "Group size", "Ergebnis": "Result", "Ringe": "Rings", "Summe": "Total", "Foto": "Photo",
    // Waffen / Munition
    "Waffe anlegen": "Add firearm", "Stammdaten": "Details", "Hersteller / Modell": "Make / model", "Hersteller": "Manufacturer", "Modell": "Model", "Kaliber": "Caliber",
    "Standard-Scheibe": "Default target", "Standard-Distanz": "Default distance", "Seriennummer": "Serial number", "Kaufdatum": "Purchase date", "Optik / Visierung": "Optics / sights",
    "Zubehör": "Accessories", "Status": "Status", "aktiv": "active", "ausgemustert": "retired", "Passende Munition auf Lager": "Matching ammunition in stock",
    "Schusszähler & Reinigung": "Round counter & cleaning", "Gesamtschusszahl": "Total rounds", "Seit letzter Reinigung": "Since last cleaning", "Intervall": "Interval",
    "Reinigung": "Cleaning", "Wartung": "Maintenance", "Notiz (optional)": "Note (optional)", "Eintragen": "Add", "Dokumente": "Documents",
    "Noch keine Dokumente.": "No documents yet.", "Hochladen": "Upload", "Rechnung": "Invoice", "WBK / Behörde": "Permit / authority", "Schussbild": "Test target", "Anleitung": "Manual",
    "Visierungs-Tagebuch": "Sight log", "Einstellungen je Distanz, z. B. „12 Klicks hoch“.": "Settings per distance, e.g. “12 clicks up”.", "Distanz m": "Distance m", "Höhe": "Elevation",
    "Seite": "Windage", "Optik / Visier": "Optics / sight", "Notiz": "Note", "Noch keine Einträge.": "No entries yet.", "Trefferbild": "Shot pattern",
    "Alle Treffer dieser Waffe übereinandergelegt.": "All hits of this firearm overlaid.", "Analyse / Heatmap öffnen": "Open analysis / heatmap", "Leistung mit dieser Waffe": "Performance with this firearm",
    "Alle Ergebnisse anzeigen →": "Show all results →", "Munition anlegen": "Add ammunition", "Bezeichnung": "Name", "Geschoss / Gewicht": "Bullet / weight", "Losnummer": "Lot number",
    "Anfangsbestand": "Initial stock", "Mindestbestand (Warnung ab ≤)": "Minimum stock (warn at ≤)", "Preis pro Schuss in €": "Price per round in €",
    "Wiederladung (Laborierung erfassen)": "Reload (record load data)", "Pulver": "Powder", "Ladung": "Charge", "Zündhütchen": "Primer", "OAL / COAL": "OAL / COAL",
    "Hülse / Vorbereitung": "Case / preparation", "Lagerbestand": "Stock", "Zugang": "Add stock", "Abgang": "Remove stock", "Buchungen": "Bookings", "Keine Buchungen.": "No bookings.",
    "Bestand": "Stock", "Noch keine Munition angelegt.": "No ammunition yet.", "Jetzt anlegen": "Add now", "Anzahl": "Quantity", "Grund (optional)": "Reason (optional)",
    "Gesamtpreis € bei Zugang (optional)": "Total price € when adding (optional)",
    // Stände / Disziplinen / Ziele / Kalender / Gruppen
    "Schießstände": "Shooting ranges", "Disziplinen": "Disciplines", "Neuer Stand": "New range", "Name": "Name", "Adresse / Ort": "Address / location",
    "Stand-ID / Vereinsnummer": "Range ID / club number", "Max. Distanz in m": "Max. distance in m", "Anlegen": "Create", "Koordinaten suchen": "Find coordinates",
    "Vorlagen": "Presets", "Eigene Disziplin": "Custom discipline", "Schuss gesamt": "Total rounds", "Serien": "Series", "Zeitlimit min": "Time limit min",
    "Ziele & Bestwerte": "Goals & personal bests", "Meine Ziele": "My goals", "Neues Ziel": "New goal", "Titel": "Title", "Kennzahl": "Metric", "Zielwert": "Target value",
    "Disziplin (optional)": "Discipline (optional)", "Waffe (optional)": "Firearm (optional)", "Ab": "From", "Bis (optional)": "Until (optional)", "Ziel anlegen": "Create goal",
    "Ziel löschen": "Delete goal", "Ø Ringe pro Schuss": "Avg. rings per shot", "Bestes Ergebnis (Ringe)": "Best result (rings)", "Anzahl Trainings": "Number of sessions",
    "Anzahl Schuss": "Number of rounds", "Termin": "Event", "Uhrzeit": "Time", "Stand": "Range", "Keine Termine.": "No events.", "Training erfassen": "Record session",
    "In Outlook / am Handy abonnieren": "Subscribe in Outlook / on your phone", "Kopieren": "Copy", "Neue Adresse erzeugen": "Generate new address",
    "Abo-Adresse erzeugen": "Create subscription address", "Vergangene Termine": "Past events", "Gruppen & Mannschaften": "Groups & teams", "Neue Gruppe": "New group",
    "Annehmen": "Accept", "Ablehnen": "Decline", "Einladen": "Invite", "Mitglied": "Member", "Trainer": "Coach", "Gruppe verlassen": "Leave group",
    "letzte 90 Tage": "last 90 days", "Bestes": "Best", "Zuletzt": "Last", "Einladung in": "Invitation to",
    // Analyse / Vergleich
    "Analyse – Ghost-Target & Heatmap": "Analysis – ghost target & heatmap", "Vergleichen": "Compare", "Vergleich": "Comparison", "Anzeige": "Display", "Heatmap": "Heatmap",
    "Einzeltreffer": "Individual hits", "Trefferlage je Training": "Point of impact per session", "Trefferlage & Streuung je Training": "Point of impact & dispersion per session",
    "Mittlere Trefferlage": "Mean point of impact", "Mittlerer Radius": "Mean radius", "Max. Streuung": "Max. spread", "Mittl. Radius": "Mean radius", "Trefferlage": "Point of impact",
    "Verlauf mittlerer Radius (mm) – kleiner ist besser.": "Mean radius over time (mm) – smaller is better.", "Gegenüberstellung": "Side by side", "← Analyse": "← Analysis",
    "Munition / Laborierung": "Ammunition / load", "automatisch": "automatic", "Leistung nach Wetter": "Performance by weather", "Keine digitalisierten Treffer.": "No digitised hits.",
    // Konto
    "Konto & Einstellungen": "Account & settings", "Profil": "Profile", "Darstellung": "Appearance", "Farbschema": "Colour scheme", "Hell": "Light", "Dunkel": "Dark",
    "Automatisch (wie System)": "Automatic (system)", "Passwort ändern": "Change password", "Aktuelles Passwort": "Current password", "Passwort speichern": "Save password",
    "Zwei-Faktor-Authentifizierung (MFA)": "Two-factor authentication (MFA)", "MFA einrichten": "Set up MFA", "Deaktivieren": "Disable", "Aktivieren": "Enable",
    "API-Tokens (für eigene App / Skripte)": "API tokens (for your own app / scripts)", "Token-Name": "Token name", "Erstellen": "Create", "Widerrufen": "Revoke",
    "Keine Tokens": "No tokens", "Gültigkeit": "Validity", "unbegrenzt gültig": "no expiry", "1 Jahr": "1 year", "Sprache": "Language",
    "Automatisch (Browser)": "Automatic (browser)", "Erinnerungen per E-Mail": "E-mail reminders", "Erinnerungen aktivieren (max. 1 E-Mail pro Tag)": "Enable reminders (max. 1 e-mail per day)",
    "Munition unter Mindestbestand": "Ammunition below minimum stock", "Bedürfnis-Ampel nicht grün (monatlich)": "Requirement status not green (monthly)",
    "Termine in den nächsten 3 Tagen": "Events in the next 3 days", "Jetzt prüfen & senden": "Check & send now", "Passkeys": "Passkeys", "Passkey hinzufügen": "Add passkey",
    "Lernende Trefferkennung": "Learning hit detection", "Noch nichts gelernt.": "Nothing learned yet.", "Gelerntes zurücksetzen": "Reset learned data", "Meine Daten": "My data",
    "Meine Daten exportieren": "Export my data", "Konto löschen": "Delete account", "Konto endgültig löschen": "Delete account permanently",
    // Admin
    "Benutzer": "Users", "Benutzerverwaltung": "User management", "Benutzer anlegen": "Add user", "E-Mail & Backup": "E-mail & backup",
    "Rechtliches & Registrierung": "Legal & sign-up", "Protokoll": "Audit log", "Letzte Anmeldung": "Last sign-in", "MFA": "MFA", "MFA zurücksetzen": "Reset MFA",
    "Sperre aufheben": "Unlock", "Reset-Mail senden": "Send reset e-mail", "Benutzer löschen": "Delete user", "Administrator": "Administrator",
    "E-Mail-Versand (SMTP)": "E-mail delivery (SMTP)", "SMTP-Server": "SMTP server", "Port": "Port", "Verschlüsselung": "Encryption", "Absender-Adresse": "Sender address",
    "Absender-Name": "Sender name", "Test-Mail senden": "Send test e-mail", "Backup & Wiederherstellung": "Backup & restore", "Version": "Version", "Datenbank": "Database",
    "Scheibenbilder": "Target images", "Benutzer / Trainings": "Users / sessions", "Backup herunterladen": "Download backup", "Wiederherstellen": "Restore",
    "Backup wiederherstellen": "Restore backup", "Automatische Backups": "Automatic backups", "Zeitplan": "Schedule", "Frühestens ab (Uhr)": "Not before (hour)",
    "Aufbewahren (Anzahl)": "Keep (count)", "WebDAV-Ziel (optional)": "WebDAV target (optional)", "WebDAV-Benutzer": "WebDAV user", "WebDAV-Passwort": "WebDAV password",
    "Backup-Passwort (Verschlüsselung)": "Backup password (encryption)", "Verschlüsselung abschalten": "Disable encryption", "Jetzt sichern": "Back up now",
    "Noch keine gespeicherten Backups.": "No stored backups yet.", "aus": "off", "täglich": "daily", "wöchentlich": "weekly", "Anbieter": "Provider",
    "Firma / Name": "Company / name", "Inhaber / Verantwortliche Person": "Owner / responsible person", "Anschrift (ladungsfähig)": "Postal address", "Telefon (optional)": "Phone (optional)",
    "Registrierung": "Sign-up", "AGB-Fassung": "Terms version", "AGB-Text": "Terms text", "Vorlage zum Bearbeiten einfügen": "Insert template for editing",
    "Speichern & als neue Fassung veröffentlichen": "Save & publish as new version", "Zeit (UTC)": "Time (UTC)", "Aktion": "Action", "Suchen": "Search",
    "Nur für Administratoren.": "Administrators only.", "Seite nicht gefunden.": "Page not found.", "Zum Dashboard": "To dashboard", "Zurück": "Back", "← Zurück": "← Back",
    "Server nicht erreichbar.": "Server unreachable.", "Gespeichert": "Saved", "Jetzt synchronisieren": "Sync now",
    // Meldungen
    "Ziel angelegt": "Goal created", "Termin gespeichert": "Event saved", "Passkey gespeichert": "Passkey saved", "Konto gelöscht": "Account deleted", "Abgebrochen": "Cancelled",
    "Adresse kopiert": "Address copied", "Koordinaten gespeichert": "Coordinates saved", "Nichts gefunden": "Nothing found", "Willkommen bei VisioX!": "Welcome to VisioX!",
    "Danke – Zustimmung gespeichert": "Thank you – acceptance saved", "Bitte das Häkchen setzen": "Please tick the box", "Dokument verschlüsselt gespeichert": "Document stored encrypted",
    "Offline gespeichert – wird synchronisiert, sobald wieder Netz da ist": "Saved offline – will sync when you are back online", "Lagerbestand aktualisiert": "Stock updated",
    "Eingetragen – Zähler zurückgesetzt": "Recorded – counter reset", "Profil gespeichert": "Profile saved", "Passwort geändert": "Password changed", "Zeitplan gespeichert": "Schedule saved",
    "Backup läuft …": "Backup running …", "E-Mail-Einstellungen gespeichert": "E-mail settings saved",
  };
  const RX = [
    [/^vor (\d+) Tag\(en\)$/, "$1 day(s) ago"], [/^(\d+)\/18 Termine · (\d+)\/12 Monate$/, "$1/18 days · $2/12 months"],
    [/^noch (\d+) Termin\(e\) bis 18 oder (\d+) Monat\(e\) ohne Training$/, "$1 more day(s) to 18 or $2 month(s) without training"],
    [/^([\d.]+) Training\(s\)$/, "$1 session(s)"], [/^Nachweis (gesamt|Kurzwaffe|Langwaffe)$/, m => "Proof " + ({gesamt: "total", Kurzwaffe: "handgun", Langwaffe: "long gun"}[m])],
    [/^gesamt ([\d.]+) Schuss$/, "total $1 rounds"], [/^Bestand ([\d.]+)$/, "stock $1"],
  ];
  const lang = () => { const l = localStorage.getItem("vx_lang") || (typeof ME !== "undefined" && ME && ME.lang) || "auto"; return l === "auto" ? (navigator.language || "de").slice(0, 2) === "de" ? "de" : "en" : l; };
  const SPLIT = /^([^\p{L}\p{N}]*)(.*?)(\s*[*→:]?)$/su;
  function tr(text) {
    if (D[text]) return D[text];
    const m = text.match(SPLIT); if (!m) return null;
    const [, pre, core, post] = m;
    if (D[core]) return pre + D[core] + post;
    if (D[core + post.trim()]) return pre + D[core + post.trim()];
    if (D[(core + post).trim()]) return pre + D[(core + post).trim()];
    for (const [re, rep] of RX) { const mm = core.match(re); if (mm) return pre + (typeof rep === "function" ? rep(mm[1]) : core.replace(re, rep)) + post; }
    return null;
  }
  function walk(root) {
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = []; let n; while ((n = tw.nextNode())) nodes.push(n);
    for (const t of nodes) {
      const p = t.parentNode; if (!p || p.closest?.(".legal, textarea, script, style, code")) continue;
      const raw = t.nodeValue, s = raw.trim(); if (!s || s.length > 120) continue;
      const out = tr(s); if (out && out !== s) t.nodeValue = raw.replace(s, out);
    }
    (root.querySelectorAll ? root.querySelectorAll("[placeholder],[title],[aria-label]") : []).forEach(el => {
      for (const a of ["placeholder", "title", "aria-label"]) { const v = el.getAttribute(a); if (v) { const o = tr(v.trim()); if (o) el.setAttribute(a, o); } }
    });
    if (root.querySelectorAll) root.querySelectorAll("option").forEach(o => { const v = o.textContent.trim(); const x = tr(v); if (x) o.textContent = x; });
  }
  let active = false, obs = null;
  function apply() {
    const en = lang() === "en";
    document.documentElement.lang = en ? "en" : "de";
    if (!en || active) return;
    active = true;
    walk(document.body);
    obs = new MutationObserver(ms => { obs.disconnect(); for (const m of ms) { if (m.type === "childList") m.addedNodes.forEach(nd => nd.nodeType === 1 ? walk(nd) : nd.nodeType === 3 && nd.parentNode && walk(nd.parentNode)); else if (m.target.parentNode) walk(m.target.parentNode); } obs.observe(document.body, {childList: true, subtree: true, characterData: true}); });
    obs.observe(document.body, {childList: true, subtree: true, characterData: true});
    const origConfirm = window.confirm; window.confirm = msg => origConfirm(tr(msg) || msg);
  }
  // Sprache aus dem Konto übernehmen, sobald der Benutzer bekannt ist
  const _route = route;
  route = async function () { if (ME && ME.lang && !localStorage.getItem("vx_lang")) { localStorage.setItem("vx_lang", ME.lang); } apply(); return _route.apply(this, arguments); };
  apply();
})();
