# VisioX

Schlanke, selbst gehostete Web-App zum Erfassen und Auswerten von Schießtrainings –
als einzelner Docker-Container mit SQLite, ohne externe Datenbank.

## Funktionen

- **Trainings & Serien**: Datum, Disziplin, Ort, Waffe, Notizen; beliebig viele Serien (Durchgänge) pro Training
- **Foto-Upload pro Serie** (Handy-Kamera oder Galerie, auch mehrere Bilder auf einmal)
- **Automatische Trefferkennung und Ringwertung** (ganze Ringe oder Zehntelwertung, Innenzehner)
- **Manuelle Korrektur**: Treffer setzen, verschieben, löschen; Scheibenmitte und Maßstab nachjustieren;
  zusätzlich Handkorrektur der Summe und der Schusszahl
- **Digitalisierte Scheibe** nur mit Treffern, Trefferlage (MPI) und Streukreis, Download als SVG
- **Verlauf**: Diagramm Ringe pro Schuss je Disziplin
- **Mobil nutzbar** (responsive, als PWA auf dem Homescreen installierbar)
- **SSO per OpenID Connect** (Entra ID, Authentik, Keycloak, Authelia, Zitadel …) oder Forward-Auth-Header
- **REST-API mit API-Tokens** für eine spätere eigene App, OpenAPI-Doku unter `/api/docs`

Unterstützte Scheiben: Luftgewehr 10 m, Luftpistole 10 m, KK-Gewehr 50 m, Pistole 25 m/50 m.
Weitere lassen sich in `app/targets.py` ergänzen (Ring-1-Durchmesser, Ringabstand, Spiegel, Kaliber).

## Schnellstart

```bash
cp .env.example .env        # Werte anpassen
docker compose up -d --build
```

Danach erreichbar unter `http://<host>:8080`. Zum reinen Ausprobieren ohne SSO: `AUTH_MODE=none`
(dann aber **nicht** ins Internet stellen).

Daten (SQLite-DB und Bilder) liegen im Volume `./data` → für ein Backup einfach diesen Ordner sichern.

## SSO einrichten (OIDC)

Redirect-URI beim Identity Provider: **`<BASE_URL>/auth/callback`**
(optional Post-Logout-Redirect: `<BASE_URL>/`)

| Provider | `OIDC_DISCOVERY_URL` |
|---|---|
| Microsoft Entra ID | `https://login.microsoftonline.com/<TENANT-ID>/v2.0/.well-known/openid-configuration` |
| Authentik | `https://auth.example.de/application/o/<slug>/.well-known/openid-configuration` |
| Keycloak | `https://sso.example.de/realms/<realm>/.well-known/openid-configuration` |

Entra ID: App-Registrierung → Plattform „Web“ → Redirect-URI eintragen → Client-Secret erstellen.
Mit `OIDC_ALLOWED_EMAILS` bzw. `OIDC_ALLOWED_GROUPS` lässt sich der Zugriff einschränken.
Es wird Authorization Code Flow mit PKCE, State und Nonce verwendet.

**Header-Modus** (`AUTH_MODE=header`): Für Forward-Auth (z. B. Authentik-Outpost, Authelia, oauth2-proxy).
Der Proxy muss den Header `HEADER_USER` setzen **und** von Clients mitgesendete Header entfernen.
Den Container dann nicht direkt, sondern nur über den Proxy erreichbar machen.

## Reverse Proxy / HTTPS

Für SSO und die PWA-Installation wird HTTPS benötigt. Beispiel Caddy:

```
visiox.example.de {
    reverse_proxy visiox:8080
}
```

Bei nginx `client_max_body_size 20m;` setzen.

## Tipps für gute Trefferkennung

1. Eine Scheibe pro Foto, formatfüllend und möglichst senkrecht von vorne.
2. **Farbiges Papier (z. B. grün oder rot) hinter die Scheibe legen.** Die Farbe scheint durch die Löcher –
   so werden Treffer im weißen *und* im schwarzen Bereich zuverlässig gefunden.
   Ohne farbigen Hintergrund sind Treffer im schwarzen Spiegel oft nicht erkennbar.
3. Gleichmäßiges Licht, keine harten Schatten.
4. Passen die eingeblendeten Ringe nicht exakt: Modus „Mitte“ und −/+ nutzen.
   Überlappende Löcher („Loch-in-Loch“) werden nur anhand der Fläche geschätzt – bitte immer kurz kontrollieren.

Die Erkennung ist ein bewusst einfaches, ressourcenschonendes Bildverarbeitungsverfahren (OpenCV) und
ersetzt keine amtliche Auswertung. Die Wertung folgt dem Messzylinder-Prinzip (Lochrand berührt Ringlinie).

## API für eine eigene App

1. In der Web-Oberfläche unter **Einstellungen → API-Tokens** ein Token erstellen.
2. Bei jedem Request `Authorization: Bearer <token>` mitsenden.
3. Vollständige, interaktive Doku: `<BASE_URL>/api/docs` (OpenAPI-JSON: `/api/openapi.json`).

| Methode | Pfad | Zweck |
|---|---|---|
| GET | `/api/targets` | Scheibendefinitionen (Maße in mm) |
| GET/POST | `/api/trainings` | Trainings auflisten / anlegen |
| GET/PATCH/DELETE | `/api/trainings/{id}` | Training inkl. Serien |
| POST | `/api/trainings/{id}/series` | Serie anlegen, `multipart/form-data` mit `image` (optional), `manual_total`, `manual_shots` |
| GET/PATCH/DELETE | `/api/series/{id}` | Serie; PATCH: `manual_total`, `manual_shots` (null = automatisch), `calib`, `notes` |
| PUT | `/api/series/{id}/hits` | alle Treffer ersetzen: `[{"x": 1.2, "y": -0.8}]` |
| POST | `/api/series/{id}/redetect` | Erkennung neu ausführen |
| GET | `/api/series/{id}/image` | entzerrtes Foto (`?original=true` für Original) |
| GET | `/api/series/{id}/target.svg` | digitalisierte Scheibe |
| GET | `/api/stats?target_type=lg10` | Verlauf |

Trefferkoordinaten: Millimeter relativ zur Scheibenmitte, `x` nach rechts, `y` nach unten.
Kalibrierung (`calib`): `cx`, `cy` (Mitte in Pixeln des entzerrten Fotos), `ppmm` (Pixel pro mm), `w`, `h`.

## Ressourcen

- Eine Python-/Uvicorn-Instanz mit einem Worker, SQLite, keine weiteren Dienste
- Bildanalyse nur beim Upload; gleichzeitig läuft immer nur eine Analyse
- Fotos werden im Browser vor dem Upload auf max. 2400 px verkleinert
- Im Test: ca. 90 MB RAM im Leerlauf, Spitze ca. 270 MB während der Analyse eines 12-MP-Fotos,
  ca. 1–2 s pro Bild (Werte hängen von Hardware und Bildgröße ab)

## Projektstruktur

```
app/main.py      REST-API
app/auth.py      OIDC-Login, Header-Auth, API-Tokens
app/detect.py    Bilderkennung (Spiegel, Entzerrung, Treffer)
app/targets.py   Scheibenmaße & Wertung
app/render.py    SVG der digitalen Scheibe
static/          Web-Oberfläche (Vanilla JS, PWA)
```
