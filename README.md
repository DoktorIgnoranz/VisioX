<div align="center">

<img src="static/icon.svg" alt="VisioX" width="96">

# VisioX

🌐 **Sprachen:** Deutsch · [English](README.en.md)

**Das selbst gehostete Schießbuch mit automatischer Trefferauswertung.**

[![Version](https://img.shields.io/badge/version-4.0.0-1d3557)](CHANGELOG.md)
[![Lizenz: MIT](https://img.shields.io/badge/Lizenz-MIT-2a9d8f)](LICENSE)
[![Docker](https://img.shields.io/badge/Docker-ready-2496ED?logo=docker&logoColor=white)](#-schnellstart)
[![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)](requirements.txt)
[![RAM](https://img.shields.io/badge/RAM-ab%20384%20MB-e76f51)](doc/installation.md#ressourcen)
[![PWA](https://img.shields.io/badge/PWA-offline%20f%C3%A4hig-5A0FC8)](doc/benutzerhandbuch.md#offline-nutzung)

</div>

🎯 Zielscheiben fotografieren und Ringe automatisch zählen lassen<br>
✏️ Treffer im Editor korrigieren, Zehntelwertung pro Durchgang<br>
📒 Digitales Schießbuch mit **PDF-Export** für den Bedürfnisnachweis<br>
🏆 Training, Vereinsabend und Wettkampf unterscheiden<br>
🔫 Waffen mit **Schusszähler** und Reinigungshinweis verwalten<br>
📦 Munitionslager mit **automatischem Abzug**, Losnummern, Mindestbestand, **Ladedaten** und **Kosten pro Schuss**<br>
🚦 **Bedürfnis-Ampel** (12/18-Regel) direkt auf dem Dashboard<br>
📍 Schießstände einmal anlegen, im Schießbuch automatisch eingetragen<br>
🔒 Verschlüsselter **Dokumenten-Tresor** pro Waffe (Rechnung, WBK-Scan, Schussbild)<br>
🔥 **Ghost-Target & Heatmap**: Sehen, ob du konstant „links-tief“ abziehst<br>
📏 Streukreis in mm und MOA<br>
📊 Frei anpassbares Dashboard<br>
📴 Offline-Erfassung im Schießkeller, Synchronisierung bei Empfang<br>
🔐 Benutzerverwaltung, MFA, SSO (OIDC), Passwort-Reset per E-Mail, Registrierung mit **AGB-Zustimmung**<br>
💾 Backup & Restore per Knopfdruck und **automatisch** (lokal + WebDAV)<br>
🩺 Healthcheck und Prometheus-Metriken<br>
🎖️ **Disziplinen**, persönliche **Bestwerte** und **Ziele** mit Fortschritt<br>
👥 **Gruppen & Mannschaften** mit Trainer-Ansicht und Rangliste<br>
📅 **Kalender** mit iCal-Abo für Outlook und Handy, **Erinnerungen** per E-Mail<br>
🌦️ **Wetterdaten** für Außenstände und Auswertung nach Wind/Temperatur<br>
⚖️ **Vergleichsansicht** (z. B. Laborierung A gegen B), **Visierungs-Tagebuch**<br>
🧠 Trefferkennung **lernt aus Korrekturen**, Mehrfachscheiben-Fotos werden automatisch geteilt<br>
🔑 **Passkeys**, Audit-Protokoll, **Datenexport** und Selbstlöschung (DSGVO), verschlüsselte Backups<br>
🇬🇧 Oberfläche auf Deutsch oder Englisch<br>
🔌 REST-API mit Tokens für eigene Apps

<p align="center">
  <img src="doc/images/dashboard.png" alt="VisioX Dashboard" width="900">
</p>

---

## 💡 Warum gibt es dieses Projekt?

Wer regelmäßig schießt, kennt das:

- Ergebnisse landen auf Papierzetteln, in Notiz-Apps oder gar nicht
- Das Schießbuch für den Bedürfnisnachweis wird kurz vor dem Termin mühsam zusammengesucht
- Niemand weiß genau, wie viele Schuss die Waffe seit der letzten Reinigung hatte
- Die Munition ist leer, wenn man sie braucht
- Ob man sich wirklich verbessert, bleibt ein Bauchgefühl

VisioX macht daraus einen einfachen Ablauf: **Scheibe fotografieren, Ergebnis prüfen, fertig.**
Alles andere (Schießbuch, Statistik, Schusszähler, Munitionsbestand) entsteht automatisch.

Keine Cloud. Kein Abo. Deine Daten bleiben auf deinem Server.

## 👥 Für wen ist VisioX?

### 🎯 Sportschützen, die besser werden wollen
Jede Serie wird digitalisiert. Verlauf, Ringverteilung, Streukreis und die Heatmap über Wochen zeigen,
woran du wirklich arbeiten musst: Visierung, Abzug oder Konstanz.

👉 *Stell es dir vor wie „ein Trainingstagebuch, das selbst mitrechnet“.*

### 📒 Schützen mit Waffenbesitzkarte
Jeder Termin wird sauber mit Datum, Waffe, Kaliber, Disziplin und Art erfasst. Der Export als PDF liefert ein
übersichtliches Schießbuch mit Monatsübersicht und Feld für Unterschrift und Vereinsstempel.

👉 *Stell es dir vor wie „das Schießbuch, das nie vergessen wird“.*

### 🏠 Selfhoster & Vereine
Ein Docker-Container, SQLite, wenig Ressourcen. Mehrere Benutzer, MFA, SSO über Entra ID, Authentik oder Keycloak,
Backups per Knopfdruck. Läuft auf dem NAS, dem Proxmox-Host oder dem Vereinsserver.

👉 *Stell es dir vor wie „eine Schießsport-App, die dir gehört“.*

## 📸 Einblicke

<table>
  <tr>
    <td width="50%"><img src="doc/images/dashboard.png" alt="Dashboard"><br><sub><b>Dashboard:</b> frei anordbare Kacheln mit Leistungsverlauf, Ringverteilung und Trainingshäufigkeit</sub></td>
    <td width="50%"><img src="doc/images/dashboard-dark.png" alt="Dark Mode"><br><sub><b>Dark Mode:</b> automatisch nach Systemeinstellung oder manuell</sub></td>
  </tr>
  <tr>
    <td><img src="doc/images/series-editor.png" alt="Serien-Editor"><br><sub><b>Serien-Editor:</b> erkannte Treffer auf dem Foto, Ringwertung, Streukreis und Notizen</sub></td>
    <td><img src="doc/images/analysis.png" alt="Analyse"><br><sub><b>Ghost-Target & Heatmap:</b> alle Treffer einer Waffe übereinandergelegt</sub></td>
  </tr>
  <tr>
    <td><img src="doc/images/results.png" alt="Ergebnisse"><br><sub><b>Ergebnisse:</b> filtern nach Waffe, Distanz, Munition, KW/LW und Art</sub></td>
    <td><img src="doc/images/weapon.png" alt="Waffe"><br><sub><b>Waffe:</b> passende Munition, Schusszähler und Reinigungsintervall</sub></td>
  </tr>
  <tr>
    <td><img src="doc/images/dashboard-need.png" alt="Bedürfnis-Status"><br><sub><b>Bedürfnis-Ampel:</b> Termine und Monate der letzten 12 Monate, getrennt nach KW/LW</sub></td>
    <td><img src="doc/images/ranges.png" alt="Schießstände"><br><sub><b>Schießstände:</b> Name, Adresse, Stand-ID und max. Distanz für das Schießbuch</sub></td>
  </tr>
  <tr>
    <td><img src="doc/images/goals.png" alt="Ziele & Bestwerte"><br><sub><b>Ziele & Bestwerte:</b> Fortschritt je Ziel, Bestwerte je Disziplin und Waffe</sub></td>
    <td><img src="doc/images/compare.png" alt="Vergleich"><br><sub><b>Vergleich:</b> zwei Zeiträume, Waffen oder Laborierungen nebeneinander</sub></td>
  </tr>
  <tr>
    <td><img src="doc/images/calendar.png" alt="Kalender"><br><sub><b>Kalender:</b> Termine mit iCal-Abo für Outlook und Handy</sub></td>
    <td><img src="doc/images/settings-more.png" alt="Konto"><br><sub><b>Konto:</b> Sprache, Erinnerungen, Passkeys, Datenexport</sub></td>
  </tr>
  <tr>
    <td><img src="doc/images/ammo-reload.png" alt="Ladedaten"><br><sub><b>Wiederlader-Modus:</b> Pulver, Ladung, Zündhütchen, OAL und Preis pro Schuss</sub></td>
    <td><img src="doc/images/terms-gate.png" alt="AGB"><br><sub><b>AGB-Zustimmung:</b> bei Registrierung und nach jeder neuen Fassung</sub></td>
  </tr>
  <tr>
    <td><img src="doc/images/ammo.png" alt="Munition"><br><sub><b>Munitionslager:</b> Bestand, Losnummern und Mindestbestand-Warnung</sub></td>
    <td><img src="doc/images/logbook-pdf.png" alt="Schießbuch PDF"><br><sub><b>Schießbuch-Export:</b> PDF mit Monatsübersicht und Bestätigungsfeld</sub></td>
  </tr>
</table>

<p align="center">
  <img src="doc/images/mobile-dashboard.png" alt="Dashboard mobil" width="230">
  <img src="doc/images/mobile-training.png" alt="Training mobil" width="230">
  <img src="doc/images/mobile-register.png" alt="Registrierung mobil" width="230"><br>
  <sub><b>Mobil:</b> als App installierbar, Erfassung auch offline am Schießstand</sub>
</p>

> [!NOTE]
> Die Screenshots stammen aus einer Demo-Installation mit Beispieldaten.

## ✨ Funktionen

| Bereich | Was VisioX kann |
|---|---|
| **Trefferauswertung** | Lernt aus Kalibrier-Korrekturen je Scheibentyp · Fotos mit mehreren Scheiben (Streifen, 2×2, 5×2) werden geteilt · Automatische Erkennung von Spiegel, Perspektive und Treffern · ganze Ringe oder Zehntel · Innenzehner · Handkorrektur · digitalisierte Scheibe als SVG |
| **Schießbuch** | Training / Vereinsabend / Wettkampf mit Veranstaltung · Distanz, KW/LW, Waffe, Munition · Notizen pro Durchgang · Export als PDF & CSV |
| **Waffen** | Vorlagen für neue Trainings · Gesamtschusszähler · „Schuss seit Reinigung“ mit Schwellenwert · Reinigungs- und Wartungshistorie · Seriennummer, Kaufdatum, Optik, Zubehör |
| **Munition** | Lagerbestand · automatischer Abzug (abschaltbar bei Vereinsmunition) · Losnummer · Mindestbestand-Warnung · Buchungsverlauf · Preis pro Schuss · Ladedaten für Wiederlader (Pulver, Ladung, Zündhütchen, OAL, Hülse) |
| **Disziplinen & Ziele** | 8 Vorlagen (LG/LP 40/60, KK liegend, KK 3×20, Sportpistole, Pistole 50 m) + eigene · Bestwerte je Disziplin/Waffe mit Hinweis „Neuer Bestwert“ · Ziele (Ø, Bestergebnis, Anzahl Trainings/Schuss) mit Frist |
| **Gruppen** | Mannschaften/Vereinsgruppen · Einladung mit Zustimmung · Rangliste je Disziplin · Trainer sieht Ergebnisse der Mitglieder |
| **Kalender & Erinnerungen** | Termine · iCal-Abo · tägliche E-Mail bei fälliger Reinigung, Mindestbestand, Bedürfnis-Ampel oder anstehenden Terminen |
| **Wetter** | Open-Meteo (ohne API-Key) über Stand-Koordinaten · Wind/Temperatur manuell möglich · Leistung nach Wetter |
| **Schießstände** | Name, Adresse, Stand-ID, max. Distanz · Auswahl im Training · landet automatisch im Schießbuch |
| **Dokumenten-Tresor** | Dateien pro Waffe (Rechnung, WBK-Scan, Schussbild, Anleitung) · verschlüsselt gespeichert (Fernet/AES) · max. 10 MB je Datei |
| **Analyse** | Vergleichsansicht A/B · Bedürfnis-Ampel mit PDF-Nachweis · (12/18-Regel, KW/LW getrennt) · Munitionskosten pro Monat/Jahr · Anpassbares Dashboard · Leistungsverlauf · Ringverteilung · Leistung nach Waffe, Distanz, Art · Heatmap · Streukreis & mittlerer Radius in mm/MOA |
| **Rechtliches** | Selbstregistrierung (optional mit Admin-Freischaltung) · AGB-Zustimmung mit Fassung und Zeitpunkt · Vorlagen für AGB, Datenschutzhinweise und Impressum · neue Fassung erfordert erneute Zustimmung |
| **Sicherheit** | Passkeys (WebAuthn) · Audit-Protokoll · Datenexport & Selbstlöschung · Lokale Konten mit scrypt · TOTP-MFA mit Wiederherstellungscodes · SSO per OIDC · Login-Sperre · Passwort-Reset per E-Mail |
| **Administration** | Benutzerverwaltung · Sperren aufheben · MFA zurücksetzen · SMTP-Einstellungen mit Test-Mail · Backup & Restore als ZIP · geplante Backups mit Rotation und WebDAV-Upload · AES-256-Verschlüsselung der Backups · Audit-Protokoll |
| **Technik** | Ein Container · SQLite · PWA mit Offline-Warteschlange · REST-API + OpenAPI-Doku · API-Tokens mit Ablaufdatum · `/healthz` · `/metrics` (Prometheus) · Images für amd64 und arm64 |

Unterstützte Scheiben: **Luftgewehr 10 m · Luftpistole 10 m · KK-Gewehr 50 m · Pistole 25 m / 50 m**. Weitere lassen sich einfach ergänzen.

## 🖥️ Hardwareanforderungen

VisioX ist bewusst sparsam gebaut: ein Container, SQLite statt separatem Datenbankserver, ein einzelner Worker.
Die Bildanalyse läuft nur beim Hochladen eines Fotos, Fotos werden schon im Browser auf max. 2400 px verkleinert.

| | Minimum | Empfohlen |
|---|---|---|
| **CPU** | 1 Kern, 64 Bit (x86_64 oder ARM64) | 2 Kerne |
| **RAM für VisioX** | 384 MB | 512 MB |
| **Speicher für Daten** | 1 GB | 5 GB oder mehr bei vielen Fotos |
| **Software** | Docker Engine mit Docker Compose v2 | zusätzlich Reverse Proxy mit HTTPS |
| **Client** | aktueller Browser (Desktop oder Smartphone) | Smartphone mit Kamera für Scheibenfotos |

**Gemessene Werte** aus Tests (Richtwerte, keine Garantie):

| Situation | Verbrauch |
|---|---|
| Leerlauf | ca. 90 MB RAM |
| Analyse eines 12-MP-Fotos | kurzzeitig ca. 270 MB RAM |
| Bilder pro Serie (Original + entzerrte Scheibe) | ca. 1 MB, also rund 1 GB je 1.000 Serien |
| Datenbank | wenige MB, auch bei vielen Einträgen |

> [!TIP]
> Passende Plattformen sind z. B. ein Mini-PC, ein NAS mit Docker-Unterstützung oder eine kleine VM bzw. ein LXC-Container unter Proxmox.
> Für Backups zusätzlich freien Speicher in Höhe der Datenmenge einplanen, da das ZIP vorübergehend daneben entsteht.
> Das fertige Image wird für **amd64 und arm64** gebaut (z. B. Raspberry Pi 4/5 mit 64-Bit-OS). Ein Praxistest auf dem Pi steht noch aus – Rückmeldungen gerne als Issue.

HTTPS wird für SSO, sichere Cookies und die App-Installation auf dem Handy benötigt. Details: [Installation & Betrieb](doc/installation.md#ressourcen).

## 🚀 Schnellstart

```bash
git clone https://github.com/DoktorIgnoranz/visiox.git
cd visiox
cp .env.example .env        # mindestens BASE_URL anpassen
docker compose up -d --build
```

`http://localhost:8080` (bzw. die IP deines Servers) öffnen und das erste Administrator-Konto anlegen. Fertig.

> [!IMPORTANT]
> Nach der Ersteinrichtung unter **Admin → Rechtliches & Registrierung** Anschrift und E-Mail ergänzen (für AGB, Datenschutzhinweise und Impressum).
> Die Ersteinrichtung direkt nach dem Start durchführen, bevor VisioX aus dem Internet erreichbar ist.
> Für SSO, sichere Cookies und die App-Installation wird HTTPS über einen Reverse Proxy benötigt.

Alternativ mit dem fertigen Image aus der GitHub Container Registry:

```yaml
services:
  visiox:
    image: ghcr.io/doktorignoranz/visiox:latest
    restart: unless-stopped
    env_file: .env
    ports: ["8080:8080"]
    volumes: ["./data:/data"]
```

## 📚 Dokumentation

| Thema | |
|---|---|
| [Installation & Betrieb](doc/installation.md) | Docker, Reverse Proxy, Updates, Ressourcen |
| [Konfiguration](doc/konfiguration.md) | Umgebungsvariablen, SSO (Entra ID, Authentik, Keycloak), MFA, E-Mail |
| [Benutzerhandbuch](doc/benutzerhandbuch.md) | Trainings, Trefferkennung, Waffen, Munition, Export, Offline |
| [API](doc/api.md) | Tokens, Endpunkte, Beispiele |
| [Backup & Wiederherstellung](doc/backup.md) | ZIP-Backup, Restore, manuelle Sicherung |
| [Änderungsprotokoll](CHANGELOG.md) | Neuerungen je Version |

## 🧭 Roadmap

- [ ] Native Mobile-App über die vorhandene API
- [ ] S3 als weiteres Backup-Ziel
- [ ] Weitere Scheiben (z. B. BDS, Laufende Scheibe, Zimmerstutzen)
- [ ] Push-Benachrichtigungen aufs Handy
- [ ] Import von Ergebnissen elektronischer Trefferanlagen

Ideen und Wünsche gerne als [Issue](../../issues/new/choose).

## 🤝 Mitmachen

Beiträge sind willkommen, von Fehlerberichten über neue Scheibentypen bis zu Pull Requests.
Bitte zuerst [CONTRIBUTING.md](CONTRIBUTING.md) und den [Verhaltenskodex](CODE_OF_CONDUCT.md) lesen.

## 🔒 Sicherheit

Sicherheitslücken bitte **nicht** als öffentliches Issue melden, sondern wie in [SECURITY.md](SECURITY.md) beschrieben.

## ⚠️ Haftungsausschluss

VisioX ersetzt keine amtliche oder sportrechtliche Auswertung. Die automatische Trefferkennung ist ein Hilfsmittel
und sollte bei Bedarf kontrolliert werden. Ob ein exportiertes Schießbuch als Nachweis anerkannt wird,
entscheiden Verein, Verband bzw. Behörde. Die Bedürfnis-Ampel dient nur der Orientierung und ist keine Rechtsberatung.
Die mitgelieferten AGB, Datenschutzhinweise und das Impressum sind Vorlagen und sollten vor dem produktiven Einsatz geprüft werden.

## 📄 Lizenz

Veröffentlicht unter der [MIT-Lizenz](LICENSE).

<div align="center">
<br>
<b>Made by Behle-Tech</b> · Hendrik Behle
</div>
