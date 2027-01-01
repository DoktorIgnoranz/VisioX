# Sicherheitsrichtlinie

## Unterstützte Versionen
| Version | Unterstützt |
|---|---|
| 3.1.x | ✅ |
| < 3.1 | ❌ |

## Sicherheitslücke melden
Bitte **kein öffentliches Issue** anlegen. Nutze stattdessen
[GitHub Security Advisories](../../security/advisories/new) („Report a vulnerability“).

Hilfreich sind: betroffene Version, Schritte zur Reproduktion und mögliche Auswirkungen.
Du erhältst eine Rückmeldung, sobald die Meldung geprüft wurde.

## Betriebshinweise
- VisioX nur über HTTPS (Reverse Proxy) aus dem Internet erreichbar machen.
- MFA für alle Administratoren aktivieren.
- API-Tokens mit Ablaufdatum erstellen und nicht mehr benötigte widerrufen.
- Regelmäßig Backups erstellen und das Image aktuell halten.
