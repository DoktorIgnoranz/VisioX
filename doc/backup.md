# Backup & Wiederherstellung

[← Zurück zur Übersicht](../README.md)

## Backup über die Oberfläche

**Admin → E-Mail & Backup → Backup herunterladen** erzeugt ein ZIP mit

- einem konsistenten Snapshot der Datenbank (`visiox.db`)
- allen Scheibenbildern (`images/`)
- einer `manifest.json` mit Version und Zeitstempel

Das Backup kann im laufenden Betrieb erstellt werden. Es enthält auch das gespeicherte SMTP-Passwort, daher sicher aufbewahren.

## Wiederherstellung

**Admin → E-Mail & Backup → Backup wiederherstellen** ersetzt **alle** aktuellen Daten und Bilder.
Backups älterer Versionen werden automatisch auf den aktuellen Stand migriert. Nach der Wiederherstellung ist ggf. eine neue Anmeldung nötig.

## Manuelle Sicherung

Alternativ den Ordner `./data` bei gestopptem Container sichern:

```bash
docker compose stop
tar czf visiox-data-$(date +%F).tar.gz data
docker compose start
```

## Automatische Backups

Unter **Admin → E-Mail & Backup → Automatische Backups**:

| Einstellung | Bedeutung |
|---|---|
| Zeitplan | aus, täglich oder wöchentlich |
| Frühestens ab | Stunde, ab der das Backup laufen darf (z. B. 3 Uhr nachts) |
| Aufbewahren | Anzahl automatischer Backups, ältere werden gelöscht (Rotation) |
| WebDAV-Ziel | Optional: Ordner-URL, z. B. Nextcloud `https://cloud.example.de/remote.php/dav/files/<user>/visiox` |

Backups liegen unter `./data/backups/`. Der Ordner liegt auf demselben Datenträger – für echten Schutz zusätzlich WebDAV nutzen
oder `./data/backups/` extern sichern. „Jetzt sichern“ erstellt sofort ein Backup (wird nicht rotiert).
Der Zeitplan wird alle 5 Minuten geprüft; die Last ist vernachlässigbar.

Das Backup enthält Datenbank, Scheibenbilder, verschlüsselte Dokumente und – falls automatisch erzeugt – den Tresor-Schlüssel.
Mit einem **Backup-Passwort** (mind. 10 Zeichen) werden alle Backups – geplant, „Jetzt sichern“ und Download – mit AES-256-GCM verschlüsselt (Endung `.zip.enc`).
Zur Wiederherstellung das Passwort unter „Wiederherstellen“ angeben. **Ohne Passwort ist keine Wiederherstellung möglich.**
