# Änderungsprotokoll

## [5.0.0]

### Neu
- Leihwaffen (z. B. Vereinswaffen) mit Verleiher: schlankes Formular ohne Seriennummer, Reinigung und Dokumente, eigener Bereich in der Waffenliste, Schnellanlage direkt im Training
- Bei Leihwaffen wird Munition standardmäßig nicht vom eigenen Lager abgebucht; keine Reinigungshinweise für Leihwaffen
- Virtuelle Scheibe von Hand an das Foto anpassen: verschieben, Größe per Griff, Pfeiltasten, Mausrad oder zwei Finger, optional Verzerrung (Höhe/Breite) und Drehung, „Automatische Erkennung wiederherstellen“
- Sichtbarkeit der Ringe im Foto einstellbar

### Geändert
- Aufgeräumte Navigation mit Gruppen „Ausrüstung“ und „Planung“, Benutzermenü und Handy-Menü
- Trainingsformular in nummerierte Schritte gegliedert, optionale Angaben einklappbar
- Serien-Editor mit Werkzeugleiste, Zoomstufen und kompakter Ergebnisspalte
- Waffenformular mit Umschalter „Eigene Waffe / Leihwaffe“ und einklappbaren Zusatzangaben

### Technik
- Datenbank: neue Spalten `weapons.loan` und `weapons.lender` (automatische Migration)
- API: `GET /api/weapons?loan=true|false`, Kalibrierung mit `aspect` und `angle`, Serien liefern `auto_calib`
- Service-Worker-Cache `visiox-shell-v6`

## [4.0.0]

### Neu
- Disziplinen (8 Vorlagen + eigene) mit Übernahme von Scheibe, Distanz und Wertung; Filter nach Disziplin
- Persönliche Bestwerte je Disziplin und Waffe, Hinweis „Neuer Bestwert“ im Training
- Ziele mit Fortschritt und Frist, Dashboard-Kachel
- Gruppen & Mannschaften: Einladung mit Zustimmung, Rangliste, Trainer-Ansicht
- PDF-Nachweis der Schießaktivität (12 Monate, gesamt/KW/LW) aus der Bedürfnis-Ampel
- Trefferkennung lernt aus Kalibrier-Korrekturen; Fotos mit mehreren Scheiben werden geteilt
- Erinnerungen per E-Mail, Kalender mit iCal-Abo
- Wetterdaten (Open-Meteo), Auswertung nach Wind und Temperatur
- Visierungs-Tagebuch, Vergleichsansicht A/B, englische Oberfläche
- Audit-Protokoll, Datenexport und Selbstlöschung, Passkeys, verschlüsselte Backups

## [3.1.0]

### Neu
- Selbstregistrierung (optional, mit Admin-Freischaltung) mit Pflicht-Zustimmung zu den AGB
- AGB, Datenschutzhinweise und Impressum als anpassbare Vorlagen; Zustimmung wird mit Fassung und Zeitpunkt gespeichert, neue Fassungen erfordern erneute Zustimmung
- Schießstände (Name, Adresse, Stand-ID, max. Distanz) zur Auswahl im Training und im Schießbuch
- Verschlüsselter Dokumenten-Tresor pro Waffe
- Wiederlader-Modus mit Ladedaten (Pulver, Ladung, Zündhütchen, OAL, Hülse)
- Preis pro Schuss und Kostenkachel im Dashboard
- Bedürfnis-Ampel (12/18-Regel) im Dashboard, getrennt nach KW/LW
- Geplante Backups (täglich/wöchentlich) mit Rotation und optionalem WebDAV-Upload
- /healthz prüft die Datenbank, /metrics für Prometheus (per METRICS_TOKEN)
- Docker-Images für amd64 und arm64

## [3.0.0]

### Neu
- Schießbuch-Export als PDF und CSV mit Bestätigungsfeld
- Art des Durchgangs: Training, Vereinsabend, Wettkampf inkl. Veranstaltung/Schießstand
- Notizen und Bedingungen pro Durchgang
- Automatischer Munitionsabzug (abschaltbar), Losnummern, Mindestbestand-Warnung
- Schusszähler und Reinigungshinweis pro Waffe, Seriennummer, Kaufdatum, Optik, Zubehör
- Streukreis in mm und MOA, Ghost-Target/Heatmap, Zehntelwertung
- API-Tokens, PWA mit Offline-Warteschlange, Backup & Restore
- Admin-Bereich: Benutzer löschen, Passwort und MFA zurücksetzen, SMTP-Einstellungen mit Test-Mail
- Passwort vergessen per E-Mail

## [2.0.0]
- Benutzerverwaltung, MFA, Dark Mode, Waffen- und Munitionsverwaltung, anpassbares Dashboard, Filter

## [1.0.0]
- Erste Version: Trainings erfassen, Scheibenfotos hochladen, automatische Ringzählung, SSO
