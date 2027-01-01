"""AGB, Datenschutzhinweise und Impressum.

Die Texte sind Vorlagen, die mit den Anbieterangaben aus dem Admin-Bereich befüllt werden.
Eigene Texte können im Admin-Bereich hinterlegt werden (leer = Vorlage).
Hinweis: Die Vorlagen ersetzen keine Rechtsberatung.
"""
import time

from .config import settings
from .mailer import get_setting, set_setting

LEGAL_KEYS = ("legal_provider", "legal_owner", "legal_address", "legal_email", "legal_phone",
              "legal_terms", "legal_privacy", "legal_imprint_extra", "legal_supervisory")
DEFAULTS = {"legal_provider": "Behle-Tech", "legal_owner": "Hendrik Behle"}

TERMS_TEMPLATE = """## § 1 Geltungsbereich und Anbieter
(1) Diese Allgemeinen Geschäftsbedingungen (AGB) gelten für die Nutzung der Webanwendung „VisioX“ unter {url} (nachfolgend „Dienst“).
(2) Anbieter des Dienstes ist {provider_line}, {address} (nachfolgend „Anbieter“). Kontakt: {email}.
(3) Abweichende Bedingungen der Nutzer gelten nicht, es sei denn, der Anbieter stimmt ihnen ausdrücklich in Textform zu.

## § 2 Leistungsbeschreibung
(1) Der Dienst ermöglicht es, Trainings- und Wettkampfergebnisse im Schießsport zu dokumentieren, Fotos von Zielscheiben auszuwerten, Waffen, Munition und Schießstände zu verwalten sowie ein digitales Schießbuch zu führen und zu exportieren.
(2) Die Nutzung ist unentgeltlich. Ein Anspruch auf einen bestimmten Funktionsumfang besteht nicht.
(3) Die automatische Trefferkennung ist ein Hilfsmittel. Ergebnisse können fehlerhaft sein und sind vom Nutzer zu prüfen. Der Dienst ersetzt keine amtliche oder sportrechtliche Auswertung. Ob ein exportiertes Schießbuch als Nachweis (z. B. für ein waffenrechtliches Bedürfnis) anerkannt wird, entscheiden Verein, Verband bzw. die zuständige Behörde.
(4) Hinweise im Dienst, etwa zum Stand der Trainingsnachweise, dienen nur der Orientierung und stellen keine Rechtsberatung dar.

## § 3 Registrierung und Benutzerkonto
(1) Die Nutzung setzt ein Benutzerkonto voraus. Mit Abschluss der Registrierung und Zustimmung zu diesen AGB kommt ein unentgeltlicher Nutzungsvertrag zustande. Ein Anspruch auf Registrierung besteht nicht; der Anbieter kann neue Konten vor der Freischaltung prüfen.
(2) Die Registrierung ist Personen ab 16 Jahren gestattet. Minderjährige benötigen die Zustimmung ihrer gesetzlichen Vertreter.
(3) Die bei der Registrierung angegebenen Daten müssen zutreffend sein. Nutzer halten ihre Zugangsdaten geheim und schützen ihr Konto angemessen; die Aktivierung der Zwei-Faktor-Anmeldung (MFA) wird empfohlen. Bei Verdacht auf Missbrauch ist der Anbieter unverzüglich zu informieren.
(4) API-Tokens sind wie Passwörter zu behandeln und bei Verlust sofort zu widerrufen.

## § 4 Pflichten der Nutzer
(1) Der Dienst darf nur im Rahmen der geltenden Gesetze genutzt werden.
(2) Nutzer sind für die von ihnen eingegebenen und hochgeladenen Inhalte (z. B. Fotos, Dokumente, Waffen- und Munitionsdaten) selbst verantwortlich. Es dürfen keine Inhalte hochgeladen werden, die Rechte Dritter verletzen oder personenbezogene Daten Dritter ohne Berechtigung enthalten.
(3) Untersagt sind insbesondere Versuche, die Sicherheit des Dienstes zu umgehen, fremde Konten zu nutzen, den Dienst durch automatisierte Massenanfragen zu überlasten oder Schadsoftware hochzuladen.

## § 5 Inhalte und Nutzungsrechte
(1) Alle Rechte an den Inhalten verbleiben beim Nutzer.
(2) Der Nutzer räumt dem Anbieter ein einfaches, auf die Vertragslaufzeit beschränktes Recht ein, die Inhalte ausschließlich zur Erbringung des Dienstes zu speichern, zu verarbeiten, anzuzeigen und zu sichern (Backups).

## § 6 Verfügbarkeit und Datensicherung
(1) Der Anbieter bemüht sich um eine hohe Verfügbarkeit, schuldet sie jedoch nicht. Wartungsarbeiten, Updates und Störungen können zu Unterbrechungen führen.
(2) Der Anbieter erstellt Datensicherungen nach eigenem Ermessen. Nutzern wird empfohlen, wichtige Daten regelmäßig über die Exportfunktionen (PDF/CSV) selbst zu sichern.
(3) Der Anbieter kann den Dienst weiterentwickeln und Funktionen ändern, sofern dies für den Nutzer zumutbar ist.

## § 7 Haftung
(1) Der Anbieter haftet unbeschränkt für Vorsatz und grobe Fahrlässigkeit, für Schäden aus der Verletzung des Lebens, des Körpers oder der Gesundheit sowie nach dem Produkthaftungsgesetz.
(2) Bei leichter Fahrlässigkeit haftet der Anbieter nur bei Verletzung einer wesentlichen Vertragspflicht, deren Erfüllung die ordnungsgemäße Durchführung des Vertrags überhaupt erst ermöglicht und auf deren Einhaltung der Nutzer regelmäßig vertrauen darf (Kardinalpflicht). In diesem Fall ist die Haftung auf den vertragstypischen, vorhersehbaren Schaden begrenzt.
(3) Im Übrigen ist die Haftung ausgeschlossen. Die vorstehenden Regelungen gelten auch zugunsten der Erfüllungsgehilfen des Anbieters.

## § 8 Laufzeit und Kündigung
(1) Der Nutzungsvertrag läuft auf unbestimmte Zeit.
(2) Nutzer können den Vertrag jederzeit ohne Einhaltung einer Frist kündigen, z. B. per E-Mail an {email}.
(3) Der Anbieter kann den Vertrag mit einer Frist von vier Wochen in Textform kündigen. Das Recht zur außerordentlichen Kündigung aus wichtigem Grund, insbesondere bei schwerwiegenden Verstößen gegen § 4, bleibt unberührt.
(4) Nach Vertragsende werden das Konto und die gespeicherten Inhalte gelöscht, soweit keine gesetzlichen Aufbewahrungspflichten entgegenstehen. Daten in Datensicherungen werden im Rahmen des regulären Sicherungszyklus entfernt. Nutzer sollten ihre Daten vorher exportieren.

## § 9 Datenschutz
Informationen zur Verarbeitung personenbezogener Daten enthalten die Datenschutzhinweise, die im Dienst jederzeit abrufbar sind.

## § 10 Änderungen dieser AGB
(1) Der Anbieter kann diese AGB mit Wirkung für die Zukunft ändern, wenn hierfür ein sachlicher Grund besteht, etwa geänderte Rechtslage oder neue Funktionen.
(2) Geänderte AGB werden dem Nutzer bei der nächsten Anmeldung angezeigt und gelten erst nach seiner ausdrücklichen Zustimmung. Stimmt der Nutzer nicht zu, kann er den Dienst bis zu einer Zustimmung nicht weiter nutzen; beide Seiten können den Vertrag dann nach § 8 kündigen.

## § 11 Verbraucherstreitbeilegung
Der Anbieter ist nicht bereit und nicht verpflichtet, an Streitbeilegungsverfahren vor einer Verbraucherschlichtungsstelle teilzunehmen.

## § 12 Schlussbestimmungen
(1) Es gilt das Recht der Bundesrepublik Deutschland unter Ausschluss des UN-Kaufrechts. Bei Verbrauchern gilt diese Rechtswahl nur, soweit dadurch nicht der Schutz durch zwingende Bestimmungen des Rechts des Staates entzogen wird, in dem der Verbraucher seinen gewöhnlichen Aufenthalt hat.
(2) Sind einzelne Bestimmungen unwirksam, richtet sich die Rechtsfolge nach § 306 BGB.

Stand: {date}
"""

PRIVACY_TEMPLATE = """## 1. Verantwortlicher
{provider_line}
{address}
E-Mail: {email}{phone_line}

## 2. Welche Daten verarbeitet werden
- **Kontodaten:** Benutzername, Anzeigename, E-Mail-Adresse, Passwort (nur als sicherer Hash), MFA-Einstellungen, Zeitpunkt der letzten Anmeldung sowie Zeitpunkt und Fassung der AGB-Zustimmung.
- **Inhalte:** Trainings- und Wettkampfergebnisse, Fotos von Zielscheiben, Notizen, Angaben zu Waffen (z. B. Seriennummer, Kaufdatum), Munition, Schießständen und hochgeladene Dokumente. Dokumente werden verschlüsselt gespeichert.
- **Technische Daten:** Beim Aufruf verarbeitet der Server technisch notwendig die IP-Adresse. Fehlgeschlagene Anmeldeversuche werden zum Schutz vor Angriffen kurzzeitig im Arbeitsspeicher gezählt.
- **Bei Anmeldung per SSO:** die vom Identitätsanbieter übermittelte Kennung, Name, E-Mail-Adresse und ggf. Gruppenzugehörigkeit.

## 3. Zwecke und Rechtsgrundlagen
- Bereitstellung des Dienstes und Verwaltung des Kontos: Art. 6 Abs. 1 lit. b DSGVO (Vertrag).
- Erinnerungen per E-Mail (nur wenn vom Nutzer eingeschaltet) und gemeinsame Gruppen (nur nach Annahme der Einladung; Trainer sehen dann die Ergebnisse der Mitglieder): Art. 6 Abs. 1 lit. b DSGVO.
- Sicherheit des Dienstes, Missbrauchsabwehr und Datensicherungen: Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse an einem sicheren und stabilen Betrieb).
- Nachweis der AGB-Zustimmung: Art. 6 Abs. 1 lit. b und f DSGVO.

## 4. Cookies und lokale Speicherung
Es wird ausschließlich ein technisch notwendiges Sitzungs-Cookie verwendet. Für die Offline-Funktion und das Farbschema speichert die App Daten lokal im Browser. Dies ist für den ausdrücklich gewünschten Dienst unbedingt erforderlich (§ 25 Abs. 2 Nr. 2 TDDDG). Es gibt kein Tracking, keine Werbung und keine Analyse-Dienste.

## 5. Empfänger
Daten werden nicht verkauft und nicht zu Werbezwecken weitergegeben. Für Wetterdaten zu Trainings im Freien werden die Koordinaten des Schießstands und das Datum (ohne Bezug zur Person) an Open-Meteo übermittelt. Empfänger können sein: der Hosting-Dienstleister, ein E-Mail-Dienstleister für Systemnachrichten (z. B. Passwort-Reset) und, falls genutzt, der SSO-Identitätsanbieter. Mit Auftragsverarbeitern werden die erforderlichen Verträge nach Art. 28 DSGVO geschlossen.

## 6. Speicherdauer
Daten werden gespeichert, solange das Konto besteht. Nach Löschung des Kontos werden die Daten entfernt; in Datensicherungen verbleiben sie bis zum Ablauf des Sicherungszyklus.

## 7. Ihre Rechte
Über „Konto → Meine Daten exportieren“ können Sie alle Daten selbst herunterladen und unter „Konto löschen“ Ihr Konto selbst entfernen. Sie haben das Recht auf Auskunft (Art. 15 DSGVO), Berichtigung (Art. 16), Löschung (Art. 17), Einschränkung der Verarbeitung (Art. 18), Datenübertragbarkeit (Art. 20) und Widerspruch gegen Verarbeitungen auf Grundlage berechtigter Interessen (Art. 21). Außerdem können Sie sich bei einer Datenschutz-Aufsichtsbehörde beschweren (Art. 77 DSGVO){supervisory}.

## 8. Sicherheit
Die Übertragung erfolgt verschlüsselt (HTTPS). Passwörter werden nur als Hash gespeichert, Dokumente verschlüsselt abgelegt. Eine Zwei-Faktor-Anmeldung steht zur Verfügung.

Stand: {date}
"""


def legal_values(db) -> dict:
    v = {k: get_setting(db, k, DEFAULTS.get(k, "")) or "" for k in LEGAL_KEYS}
    return v


def _fill(text: str, v: dict, date: str) -> str:
    provider = v["legal_provider"] or "[Anbieter]"
    owner = v["legal_owner"]
    repl = {
        "provider_line": f"{provider}, Inhaber {owner}" if owner and owner != provider else provider,
        "provider": provider, "owner": owner or provider,
        "address": (v["legal_address"] or "[Anschrift im Admin-Bereich ergänzen]").replace("\n", ", "),
        "email": v["legal_email"] or "[E-Mail im Admin-Bereich ergänzen]",
        "phone_line": f"\nTelefon: {v['legal_phone']}" if v["legal_phone"] else "",
        "supervisory": f", zuständig ist: {v['legal_supervisory']}" if v["legal_supervisory"] else "",
        "url": settings.BASE_URL, "date": date,
    }
    out = text
    for k, val in repl.items():
        out = out.replace("{" + k + "}", val)
    return out


def terms_version(db) -> str:
    return get_setting(db, "terms_version", "1")


def terms_date(db) -> str:
    return get_setting(db, "terms_date", "") or time.strftime("%d.%m.%Y")


def terms_required(db) -> bool:
    return settings.AUTH_MODE != "none" and get_setting(db, "legal_terms_required", "1") == "1"


def documents(db) -> dict:
    v = legal_values(db)
    d = terms_date(db)
    terms = _fill(v["legal_terms"] or TERMS_TEMPLATE, v, d)
    privacy = _fill(v["legal_privacy"] or PRIVACY_TEMPLATE, v, d)
    addr = v["legal_address"] or "[Anschrift im Admin-Bereich ergänzen]"
    imprint = f"## Angaben gemäß § 5 DDG\n{_fill('{provider_line}', v, d)}\n{addr}\n\n## Kontakt\nE-Mail: {v['legal_email'] or '–'}"
    if v["legal_phone"]:
        imprint += f"\nTelefon: {v['legal_phone']}"
    if v["legal_imprint_extra"]:
        imprint += "\n\n" + v["legal_imprint_extra"]
    imprint += ("\n\n## Verbraucherstreitbeilegung\nWir sind nicht bereit und nicht verpflichtet, an "
                "Streitbeilegungsverfahren vor einer Verbraucherschlichtungsstelle teilzunehmen.")
    complete = bool(v["legal_address"] and v["legal_email"])
    return {"terms": terms, "privacy": privacy, "imprint": imprint, "version": terms_version(db), "date": d,
            "provider": v["legal_provider"], "complete": complete}


def publish_new_version(db):
    cur = terms_version(db)
    try:
        new = str(int(cur) + 1)
    except ValueError:
        new = time.strftime("%Y%m%d%H%M")
    set_setting(db, "terms_version", new)
    set_setting(db, "terms_date", time.strftime("%d.%m.%Y"))
    return new
