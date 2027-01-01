# Änderungsprotokoll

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
- `/healthz` prüft die Datenbank, `/metrics` für Prometheus (per `METRICS_TOKEN`)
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
