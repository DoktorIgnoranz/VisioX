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
