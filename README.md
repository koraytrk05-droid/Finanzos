# Finanzos

Persönliche Finanz-App für das iPhone. Läuft kostenlos über GitHub Pages und funktioniert offline.

**Hier liegt nur der Programmcode, also die leere Hülle.** Alle Finanzdaten bleiben auf dem iPhone, auf dem sie eingetragen wurden. Jede Person, die den Link öffnet, startet mit einer eigenen, leeren App.

**Wichtig:** Lade niemals ein Backup in dieses Repository hoch. Es ist öffentlich.

## Installieren

1. `https://koraytrk05-droid.github.io/Finanzos/` in Safari öffnen.
2. Unten auf die drei Punkte tippen, dann **Teilen**, dann **Zum Home-Bildschirm**. „Als Web-App öffnen“ eingeschaltet lassen.
3. Finanzos über das neue Symbol öffnen und erst dort Daten eingeben. Safari und die installierte App haben getrennte Speicher.

## So ist die Privatsphäre geschützt

- **Getrennt:** Jedes Gerät hat seinen eigenen Speicher (IndexedDB). Es gibt keinen Server und kein gemeinsames Konto.
- **Verschlüsselt:** Mit einem Code (Profil, Schutz) wird jeder Datensatz mit AES-GCM 256 Bit verschlüsselt. Der Schlüssel ist mit dem Code verpackt (PBKDF2, 600.000 Runden) und auf Wunsch zusätzlich mit Face ID (WebAuthn PRF, ab iOS 18).
- **Kein Abfluss:** Eine Content Security Policy verbietet jede Verbindung zu fremden Servern.
- **Grenze:** Ohne festgelegten Code kann jeder die App öffnen, der das entsperrte iPhone in der Hand hat. Ein vergessener Code lässt sich nicht zurücksetzen, dann hilft nur ein Backup.

## Verträge und Erinnerungen

- Verträge kommen als Screenshot oder als Text in die App. Die Texterkennung läuft vollständig auf dem iPhone, Bilder werden weder gespeichert noch verschickt. Sie ist etwa 5 MB groß und wird erst beim ersten Screenshot geladen, danach geht es offline.
- Ab ein bis drei Tagen vor dem Zahltag erinnert die App bei jedem Öffnen, bis „Bezahlt“ getippt wurde.
- Eine Web-App ohne eigenen Server kann keine Mitteilungen senden, solange sie geschlossen ist. Dafür lassen sich die Rechnungen als Liste kopieren oder als Kalenderdatei weitergeben.
- Eine Bankverbindung gibt es nicht. Gerechnet wird nur mit Bargeld und Verträgen.

## Dateien

| Datei | Aufgabe |
| --- | --- |
| `index.html`, `boot.js` | Grundgerüst, Sicherheitsregel, Hilfe bei fehlenden Dateien |
| `styles.css` | Gestaltung |
| `app.js` | Start, Navigation, Aktionen, automatische Sperre |
| `hud.js` | Übersicht mit Zifferblatt |
| `fx.js` | Animationen: WebGL-Zifferblatt, rollende Zahlen, Meldungen |
| `buy.js` | Schnellkauf und Bargeld zählen |
| `add.js` | Verträge hinzufügen, per Screenshot oder Text |
| `scan.js` | Erkennt Name, Betrag, Rhythmus und Zahltag in Text |
| `ocr.js`, Ordner `ocr` | Texterkennung für Bilder (Tesseract, Apache-2.0) |
| `remind.js` | Kalenderdatei und Liste zum Kopieren |
| `umzug.js` | Stellt Daten aus Version 1 und 2 um |
| `coach.js` | Erinnerungen, angepasst an Stand, Uhrzeit und Ton |
| `options.js` | Anpassen, Schutz, Bargeld |
| `views.js`, `forms.js` | Übrige Seiten und Eingabeblätter |
| `lock.js`, `lockui.js` | Verschlüsselung und Sperrbildschirm |
| `store.js`, `db.js` | Datenhaltung, Backup, IndexedDB |
| `engine.js` | Rechenkern |
| `parser.js` | Erkennt Sätze wie „35 € bei REWE“ |
| `assistant.js` | Regelbasierter Finanzassistent |
| `charts.js`, `icons.js`, `data.js`, `util.js` | Diagramme, Symbole (Lucide, ISC), Stammdaten, Hilfen |
| `sw.js`, `manifest.json`, `icon-*.png` | Offline-Betrieb und Installation |

## So rechnet Finanzos

- **Bargeld:** Startbetrag plus alles Bekommene, minus alle Käufe und bezahlten Rechnungen.
- **Bleibt übrig:** Bargeld minus alle Rechnungen der nächsten 30 Tage. Angekündigtes Geld zählt erst, wenn es da ist.
- **Alle Rechnungen im Monat:** Jeder Vertrag wird auf den Monat umgerechnet, ein Jahresbeitrag also durch zwölf geteilt. Einmalige Rechnungen zählen nur bei den nächsten 30 Tagen.
- **Gekündigt** ist ein Vertrag nur mit eingetragener Bestätigung.

## Aktualisieren

Bei jeder Änderung muss `VERSION` in `sw.js` steigen, sonst bleibt auf dem iPhone die alte Fassung aktiv. Beim nächsten Öffnen erscheint „Eine neue Version ist bereit“. Die Daten bleiben erhalten.
