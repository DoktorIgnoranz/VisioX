# API

[← Zurück zur Übersicht](../README.md)

VisioX stellt eine REST-API bereit, die auch von der Weboberfläche genutzt wird. Die interaktive
OpenAPI-Dokumentation ist unter **`<BASE_URL>/api/docs`** erreichbar.

## Authentifizierung

Unter **Konto → API-Tokens** ein Token erstellen (optional mit Ablaufdatum) und bei jedem Request mitsenden:

```http
Authorization: Bearer vx_xxxxxxxxxxxxxxxx
```

Tokens funktionieren unabhängig von MFA und SSO und können jederzeit widerrufen werden.

## Wichtige Endpunkte

| Methode | Pfad | Zweck |
|---|---|---|
| GET | `/api/trainings` | Ergebnisse, filterbar mit `weapon_id`, `ammo_id`, `category`, `distance`, `event_type`, `target_type`, `days`, `date_from`, `date_to` |
| POST | `/api/trainings` | Training anlegen (mit `weapon_id` werden Vorgaben übernommen) |
| POST | `/api/trainings/{id}/series` | Durchgang mit Foto (`multipart/form-data`, Feld `image`) oder manuell (`manual_total`, `manual_shots`) |
| PUT | `/api/series/{id}/hits` | Treffer setzen, mm relativ zur Mitte (x rechts, y unten) |
| PATCH | `/api/series/{id}` | Notizen, Wertung, Handkorrektur |
| GET | `/api/series/{id}/target.svg` | Digitalisierte Scheibe |
| GET | `/api/weapons/{id}` | Waffe inkl. passender Munition und Schusszähler |
| POST | `/api/weapons/{id}/care` | Reinigung/Wartung eintragen |
| GET/POST | `/api/ammo` | Munition, `POST /api/ammo/{id}/adjust` für Buchungen |
| GET | `/api/dashboard` | Kennzahlen (gleiche Filter wie `/api/trainings`) |
| GET | `/api/analysis` | Alle Treffer für Heatmap/Ghost-Target |
| GET | `/api/export/logbook.pdf` | Schießbuch als PDF (`signature=footer\|row\|none`), CSV über `logbook.csv` |

## Beispiele

```bash
# Kurzwaffen-Trainings der letzten 90 Tage
curl -H "Authorization: Bearer $TOKEN" "https://visiox.example.de/api/trainings?category=KW&days=90"

# Neues Training mit Waffe 1 und Foto
TID=$(curl -s -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"weapon_id":1,"ammo_id":1,"event_type":"training"}' \
  https://visiox.example.de/api/trainings | jq .id)
curl -H "Authorization: Bearer $TOKEN" -F image=@scheibe.jpg \
  https://visiox.example.de/api/trainings/$TID/series
```
