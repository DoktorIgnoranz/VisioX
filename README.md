# VisioX

Selbst gehostete Web-App zum Erfassen und Auswerten von Schießtrainings – ein einzelner
Docker-Container mit SQLite, ohne externe Datenbank.

## Funktionen

- **Benutzerverwaltung**: lokale Konten mit Passwort, Rollen (Admin/Benutzer), Aktivieren/Deaktivieren,
  Passwort-Reset mit Wechselpflicht, MFA-Reset, Löschen
- **MFA**: TOTP per Authenticator-App (QR-Code) inkl. 10 Wiederherstellungscodes; optional für alle Pflicht
- **SSO** per OpenID Connect (Entra ID, Authentik, Keycloak …) – zusätzlich oder statt lokaler Anmeldung
- **Dashboard, frei anpassbar**: Widgets hinzufügen/entfernen, sortieren, Breite ändern – wird pro Benutzer gespeichert
  (Kennzahlen, Leistungsverlauf mit gleitendem Durchschnitt, Trainings/Schuss pro Monat, Wochentage,
  Ringverteilung, Leistung nach Waffe/Distanz/KW-LW/Scheibe, Munitionsbestand, letzte Trainings)
- **Ergebnisse** mit Distanz, Munition, Kurz-/Langwaffe (KW/LW) und Waffe – filterbar nach all diesen Kriterien
- **Waffen** als Vorlagen (Art, Kaliber, Standard-Scheibe, -Distanz …) – auf der Waffenseite wird nur die
  passende Munition mit Lagerbestand angezeigt
- **Munitionslager** mit Bestand, Warnschwelle, Zu-/Abgängen, Buchungshistorie und Abbuchung des Verbrauchs aus Trainings
- **Foto-Upload pro Serie** mit automatischer Trefferkennung, Ringwertung (ganz/Zehntel), manueller Korrektur
  und digitalisierter Scheibe (SVG)
- **Dark Mode** (automatisch oder manuell), mobil nutzbar (PWA), REST-API mit API-Tokens (`/api/docs`)

## Schnellstart

```bash
cp .env.example .env        # BASE_URL anpassen, ggf. SSO eintragen
docker compose up -d --build
```

Beim ersten Aufruf erscheint die **Ersteinrichtung** für das Administrator-Konto.
Bitte diese direkt nach dem Start durchführen, bevor die App öffentlich erreichbar ist.

Daten (Datenbank `visiox.db` und Bilder) liegen in `./data` → für ein Backup diesen Ordner sichern.

### Update von der Vorversion

`./data` weiterverwenden – eine vorhandene `schiesstracker.db` wird automatisch übernommen und
um die neuen Felder erweitert. Bestehende Ergebnisse bleiben erhalten.

## Anmeldung

| Variable | Bedeutung |
|---|---|
| `AUTH_MODE=app` | integrierte Benutzerverwaltung (Standard), SSO optional zusätzlich |
| `LOCAL_LOGIN=false` | nur SSO erlauben |
| `REQUIRE_MFA=true` | alle lokalen Konten müssen MFA einrichten |
| `AUTH_MODE=header` | Benutzer kommt per Header vom Reverse-Proxy (Forward-Auth) |

Passwörter werden mit scrypt gehasht. Nach 5 Fehlversuchen wird der Login für 10 Minuten gesperrt.
Passwortänderung, Deaktivierung und MFA-Reset melden alle anderen Sitzungen des Benutzers ab.

### SSO (OIDC)

Redirect-URI beim Identity Provider: **`<BASE_URL>/auth/callback`**.
SSO ist aktiv, sobald `OIDC_DISCOVERY_URL` und `OIDC_CLIENT_ID` gesetzt sind.
Mit `OIDC_ALLOWED_GROUPS` / `OIDC_ALLOWED_EMAILS` lässt sich der Zugang einschränken,
mit `OIDC_ADMIN_GROUPS` werden Admin-Rechte über Gruppen vergeben.
MFA für SSO-Konten wird beim Identity Provider verwaltet.

## Reverse Proxy / HTTPS

Für sichere Cookies, SSO und die Installation als App wird HTTPS benötigt. Beispiel Caddy:

```
visiox.example.de {
    reverse_proxy visiox:8080
}
```

Bei nginx `client_max_body_size 20m;` setzen.

## Waffen & Munition

- Das **Kaliber** (Textfeld, z. B. `4,5 mm`, `.22 lr`) verbindet Waffe und Munition. Schreibweisen wie
  `4,5 mm`/`4.5mm` oder `.22 lr`/`.22 L.R.` werden als gleich erkannt; Vorschläge erscheinen beim Tippen.
- Der **Geschossdurchmesser in mm** der Waffe wird für die Ringwertung genutzt.
- Im Training wird der Verbrauch über „Schuss abbuchen“ vom Lager gebucht. Wird später eine Serie ergänzt,
  bucht der Button nur die Differenz. Wechselt man die Munition im Training, wird die alte Buchung zurückgebucht.

## Tipps für gute Trefferkennung

1. Eine Scheibe pro Foto, formatfüllend und möglichst senkrecht von vorne.
2. **Farbiges Papier (z. B. grün oder rot) hinter die Scheibe legen** – dann werden Treffer im weißen
   *und* im schwarzen Bereich zuverlässig gefunden.
3. Passen die Ringe nicht exakt: im Editor „Mitte“ und −/+ nutzen. Loch-in-Loch-Treffer kurz prüfen.

## API

Token unter **Konto → API-Tokens** erstellen und als `Authorization: Bearer <token>` senden.
Interaktive Doku: `<BASE_URL>/api/docs`. Wichtige Endpunkte:

| Pfad | Zweck |
|---|---|
| `GET /api/trainings?weapon_id=&ammo_id=&category=KW&distance=25&days=90&target_type=` | Ergebnisse gefiltert |
| `POST /api/trainings` | Training anlegen (mit `weapon_id` werden Vorgaben der Waffe übernommen) |
| `POST /api/trainings/{id}/series` | Serie mit Foto (`multipart`, Feld `image`) oder manuell |
| `PUT /api/series/{id}/hits` | Treffer setzen (mm relativ zur Mitte, x rechts, y unten) |
| `POST /api/trainings/{id}/book-ammo` | Munitionsverbrauch abbuchen |
| `GET/POST /api/weapons`, `GET /api/weapons/{id}` | Waffen inkl. passender Munition |
| `GET/POST /api/ammo`, `POST /api/ammo/{id}/adjust` | Munition und Bestandsbuchungen |
| `GET /api/dashboard?…` | alle Dashboard-Kennzahlen (gleiche Filter wie Ergebnisse) |

## Projektstruktur

```
app/main.py       Trainings, Serien, Statistik, Dashboard
app/auth.py       Login (lokal, MFA, OIDC, Header), Sitzungen
app/users.py      Konto, MFA-Verwaltung, API-Tokens, Benutzerverwaltung
app/inventory.py  Waffen und Munition
app/security.py   Passwort-Hashing, TOTP, Login-Sperre
app/detect.py     Bilderkennung
app/targets.py    Scheibenmaße & Wertung
static/           Web-Oberfläche (Vanilla JS, PWA)
```
