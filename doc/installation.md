# Installation & Betrieb

[← Zurück zur Übersicht](../README.md)

## Voraussetzungen

- Docker und Docker Compose
- Für den Zugriff von außen: eine Domain und ein Reverse Proxy mit HTTPS (z. B. Caddy, Traefik, nginx Proxy Manager)

## Installation

```bash
git clone https://github.com/DoktorIgnoranz/visiox.git
cd visiox
cp .env.example .env
nano .env                    # BASE_URL = öffentliche Adresse, z. B. https://visiox.example.de
docker compose up -d --build
```

Beim ersten Aufruf erscheint die **Ersteinrichtung** für das Administrator-Konto.

> [!IMPORTANT]
> Die Ersteinrichtung sofort durchführen. Solange kein Administrator existiert, kann jeder mit Zugriff auf die Seite das erste Konto anlegen.

## Reverse Proxy

**Caddy**

```caddyfile
visiox.example.de {
    reverse_proxy visiox:8080
}
```

**nginx**

```nginx
server {
    server_name visiox.example.de;
    client_max_body_size 20m;
    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

HTTPS wird benötigt für SSO, sichere Cookies und die Installation als App (PWA).

## Updates

```bash
git pull
docker compose up -d --build
```

Datenbank-Änderungen werden beim Start automatisch übernommen. Vor größeren Updates ein [Backup](backup.md) erstellen.

## Datenablage

| Pfad | Inhalt |
|---|---|
| `./data/visiox.db` | SQLite-Datenbank (Benutzer, Ergebnisse, Waffen, Munition, Einstellungen) |
| `./data/images/` | Hochgeladene und entzerrte Scheibenfotos |
| `./data/.session_secret` | Schlüssel für Sitzungs-Cookies (wird automatisch erzeugt) |
| `./data/vault/` · `./data/vault.key` | Verschlüsselte Waffen-Dokumente und Tresor-Schlüssel |
| `./data/backups/` | Geplante und manuell erstellte Backups |

## Ressourcen

VisioX läuft mit einem einzigen Uvicorn-Worker und SQLite. Bildanalysen laufen nur beim Upload und nie parallel.
Fotos werden bereits im Browser auf max. 2400 px verkleinert. In Tests lag der Speicherbedarf im Leerlauf bei
rund 90 MB und kurzzeitig bei rund 270 MB während der Analyse eines 12-MP-Fotos. Das Beispiel in
`docker-compose.yml` begrenzt den Container auf 1 CPU und 384 MB RAM.

| | Minimum | Empfohlen |
|---|---|---|
| CPU | 1 Kern, 64 Bit (x86_64) | 2 Kerne |
| RAM für VisioX | 384 MB | 512 MB |
| Speicher für Daten | 1 GB | 5 GB oder mehr |

Pro Serie werden das Originalfoto und die entzerrte Scheibe gespeichert, in Tests zusammen ca. 1 MB.
Das Limit in `docker-compose.yml` kann bei Bedarf angepasst werden:

```yaml
    deploy:
      resources:
        limits:
          cpus: "1.0"
          memory: 384M
```

Bricht die Analyse sehr großer Fotos wegen Speichermangel ab (Container-Neustart, Exit-Code 137), das Limit auf 512M erhöhen.

## Monitoring

- **Healthcheck:** `GET /healthz` prüft, ob die Datenbank erreichbar ist (HTTP 200 bzw. 503). Der Docker-`HEALTHCHECK` nutzt ihn bereits; Uptime Kuma kann ihn direkt abfragen.
- **Prometheus:** Mit gesetztem `METRICS_TOKEN` liefert `GET /metrics` u. a. Benutzer-, Trainings- und Trefferzahlen, Größe von Datenbank und Bildern sowie Zeitpunkt und Erfolg des letzten Backups.

```yaml
scrape_configs:
  - job_name: visiox
    scheme: https
    authorization: {credentials: "<METRICS_TOKEN>"}
    static_configs: [{targets: ["visiox.example.de"]}]
```

## Architekturen

Die GitHub-Action baut das Image für `linux/amd64` und `linux/arm64` und veröffentlicht es unter `ghcr.io/doktorignoranz/visiox`.
