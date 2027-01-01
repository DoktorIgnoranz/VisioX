# Mitmachen bei VisioX

Danke für dein Interesse! So gehst du vor:

1. **Issue zuerst:** Für größere Änderungen bitte vorher ein Issue anlegen und die Idee kurz beschreiben.
2. **Fork & Branch:** `feature/kurzer-name` oder `fix/kurzer-name`.
3. **Lokal starten:**
   ```bash
   python -m venv .venv && . .venv/bin/activate
   pip install -r requirements.txt
   DATA_DIR=./data uvicorn app.main:app --reload --port 8080
   ```
4. **Testen:** Die Änderung im Browser am Desktop und mobil prüfen, auch im Dark Mode.
5. **Pull Request:** Die Vorlage ausfüllen und Screenshots bei Oberflächenänderungen anhängen.

## Neue Scheibentypen
Scheiben sind in `app/targets.py` definiert (Ringdurchmesser in mm, Spiegel, Zehntelwertung).
Bitte die Quelle der Maße (z. B. Sportordnung) im PR angeben und ein Beispielfoto beilegen.

## Richtlinien
- Sparsam bleiben: keine zusätzlichen Dienste oder schweren Abhängigkeiten ohne guten Grund.
- Keine echten personenbezogenen Daten, Seriennummern oder Zugangsdaten in Issues, Screenshots oder Tests.
