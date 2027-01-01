# Konfiguration

[← Zurück zur Übersicht](../README.md)

Die Konfiguration erfolgt über die Datei `.env`. E-Mail-Einstellungen werden in der Oberfläche gepflegt (siehe unten).

## Umgebungsvariablen

| Variable | Beschreibung | Standard |
|---|---|---|
| `BASE_URL` | Öffentliche Adresse von VisioX (für SSO-Redirect und Links in E-Mails) | `http://localhost:8080` |
| `AUTH_MODE` | `app` = Benutzerverwaltung (+ optional SSO) · `header` = Forward-Auth · `none` = ohne Login (nur Test!) | `app` |
| `LOCAL_LOGIN` | Anmeldung mit Benutzername/Passwort erlauben | `true` |
| `REQUIRE_MFA` | MFA für alle lokalen Konten erzwingen | `false` |
| `OIDC_DISCOVERY_URL` | Discovery-URL des Identity Providers | – |
| `OIDC_CLIENT_ID` / `OIDC_CLIENT_SECRET` | Zugangsdaten der App-Registrierung | – |
| `OIDC_SCOPES` | Angeforderte Scopes | `openid email profile` |
| `OIDC_BUTTON` | Beschriftung des SSO-Buttons | `Mit SSO anmelden` |
| `OIDC_AUTO_CREATE` | Neue SSO-Benutzer automatisch anlegen | `true` |
| `OIDC_ALLOWED_EMAILS` / `OIDC_ALLOWED_GROUPS` | Zugriff einschränken (kommagetrennt) | – |
| `OIDC_ADMIN_GROUPS` | Gruppen mit Admin-Rechten | – |
| `OIDC_GROUPS_CLAIM` | Name des Gruppen-Claims | `groups` |
| `HEADER_USER` / `HEADER_NAME` | Header im Modus `header` | `X-Forwarded-Email` |
| `SESSION_SECRET` | Schlüssel für Sitzungs-Cookies (leer = automatisch) | – |
| `SESSION_DAYS` | Gültigkeit einer Anmeldung in Tagen | `30` |
| `MAX_UPLOAD_MB` | Maximale Bildgröße | `15` |
| `VAULT_KEY` | Schlüssel für den Dokumenten-Tresor (Fernet). Leer = automatisch erzeugt und mitgesichert | – |
| `WEATHER` | Wetterdaten über Open-Meteo abrufen (`false` = keine externen Abfragen) | `true` |
| `TZ` | Zeitzone für geplante Backups und Erinnerungen | `UTC` |
| `METRICS_TOKEN` | Aktiviert `/metrics` für Prometheus (Abruf mit `Authorization: Bearer <Token>`) | – (aus) |

## SSO (OpenID Connect)

SSO ist aktiv, sobald `OIDC_DISCOVERY_URL` und `OIDC_CLIENT_ID` gesetzt sind. Beim Identity Provider als
Redirect-URI **`<BASE_URL>/auth/callback`** eintragen.

| Provider | Discovery-URL |
|---|---|
| Microsoft Entra ID | `https://login.microsoftonline.com/<TENANT-ID>/v2.0/.well-known/openid-configuration` |
| Authentik | `https://auth.example.de/application/o/<slug>/.well-known/openid-configuration` |
| Keycloak | `https://sso.example.de/realms/<realm>/.well-known/openid-configuration` |

**Entra ID:** App-Registrierung anlegen → Plattform „Web“ → Redirect-URI eintragen → Clientgeheimnis erstellen.
Für Gruppen-basierte Rechte den Gruppen-Claim im Token aktivieren.

Verwendet wird der Authorization Code Flow mit PKCE, State und Nonce. MFA für SSO-Konten wird beim Identity Provider verwaltet.

## Lokale Konten & MFA

- Passwörter werden mit scrypt gehasht und müssen mind. 10 Zeichen, Groß-/Kleinbuchstaben und eine Ziffer enthalten.
- Nach 5 Fehlversuchen wird ein Konto für 10 Minuten gesperrt (Admins können die Sperre aufheben).
- MFA per Authenticator-App (TOTP) mit 10 Wiederherstellungscodes, einzurichten unter **Konto**.
- Passwortänderungen, Deaktivierung und MFA-Reset melden alle anderen Sitzungen ab.

## E-Mail (Passwort vergessen)

Unter **Admin → E-Mail & Backup** SMTP-Server, Port, Verschlüsselung (STARTTLS/SSL), Zugangsdaten und Absender eintragen
und mit **Test-Mail senden** prüfen. Danach erscheint auf der Anmeldeseite „Passwort vergessen?“.

- Reset-Links sind 60 Minuten gültig und nur einmal verwendbar.
- Die Antwort auf eine Anfrage ist immer gleich, damit keine Konten erraten werden können.
- Das SMTP-Passwort wird in der Datenbank gespeichert. Am besten ein eigenes Postfach bzw. App-Passwort verwenden.

## Registrierung & Rechtliches

Unter **Admin → Rechtliches & Registrierung**:

- **Anbieterangaben** (Firma, Inhaber, Anschrift, E-Mail, optional Telefon und Aufsichtsbehörde) werden automatisch in AGB, Datenschutzhinweise und Impressum eingesetzt. Vorbelegt sind „Behle-Tech“ und „Hendrik Behle“; Anschrift und E-Mail müssen ergänzt werden.
- **Selbstregistrierung** schaltet auf der Anmeldeseite „Jetzt registrieren“ frei. Optional werden neue Konten erst nach Freischaltung durch einen Admin (Benutzerverwaltung → aktivieren) nutzbar.
- **AGB-Zustimmung:** Bei der Registrierung ist ein Häkchen Pflicht. Bestehende, per SSO oder vom Admin angelegte Konten sehen die AGB bei der nächsten Anmeldung und müssen zustimmen, bevor sie weiterarbeiten können. Fassung und Zeitpunkt jeder Zustimmung werden gespeichert.
- **Neue Fassung:** Nach inhaltlichen Änderungen „Speichern & als neue Fassung veröffentlichen“ wählen. Alle Benutzer müssen dann erneut zustimmen (eine stillschweigende Zustimmung ist bei Verbrauchern in der Regel unwirksam).
- **Eigene Texte:** Leer gelassene Felder verwenden die mitgelieferte Vorlage. Über „Vorlage zum Bearbeiten einfügen“ lässt sie sich anpassen.
- Die Seiten sind ohne Anmeldung erreichbar: `/#/legal/agb`, `/#/legal/datenschutz`, `/#/legal/impressum` (auch im Footer verlinkt).

> [!CAUTION]
> Die Vorlagen orientieren sich am deutschen Recht (BGB-AGB-Recht, DSGVO, DDG, TDDDG, VSBG), ersetzen aber keine Rechtsberatung.
> Vor dem Einsatz für fremde Nutzer prüfen und an den eigenen Betrieb anpassen.

## Dokumenten-Tresor

Dateien pro Waffe werden mit Fernet (AES-128-CBC + HMAC-SHA256) verschlüsselt unter `/data/vault/` gespeichert.
Ohne `VAULT_KEY` erzeugt VisioX den Schlüssel `/data/vault.key` selbst und nimmt ihn ins Backup auf.
Wer Backups ohne Schlüssel möchte, setzt `VAULT_KEY` – dann den Schlüssel unbedingt getrennt aufbewahren, sonst sind die Dokumente nach einer Wiederherstellung nicht mehr lesbar.

## Passkeys

Passkeys funktionieren nur über **HTTPS** (oder `localhost`) und nur, wenn `BASE_URL` genau der Adresse im Browser entspricht –
der Passkey wird an diese Domain gebunden. Nach einem Domainwechsel müssen Passkeys neu angelegt werden.
Ein Passkey ersetzt bei der Anmeldung Passwort und MFA.

## Erinnerungen

Setzen einen eingerichteten E-Mail-Versand voraus. Jeder Benutzer schaltet sie unter **Konto** selbst ein.
VisioX prüft einmal täglich ab 8 Uhr und sendet höchstens eine Sammel-Mail. Ein Hinweis wird erst erneut gemeldet, wenn er zwischendurch erledigt war.
