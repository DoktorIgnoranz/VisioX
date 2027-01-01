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
