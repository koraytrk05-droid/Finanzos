# Finanzos

Persönliche Finanz-App für das iPhone. Läuft kostenlos über GitHub Pages und funktioniert offline.

**Hier liegt nur der Programmcode, also die leere Hülle.** Alle Finanzdaten bleiben auf dem iPhone, auf dem sie eingetragen wurden. Jede Person, die den Link öffnet, startet mit einer eigenen, leeren App.

**Wichtig:** Lade niemals ein Backup oder einen Kontoauszug in dieses Repository hoch. Es ist öffentlich.

## Installieren

1. `https://koraytrk05-droid.github.io/Finanzos/` in Safari öffnen.
2. Unten auf die drei Punkte tippen, dann **Teilen**, dann **Zum Home-Bildschirm**. „Als Web-App öffnen“ eingeschaltet lassen.
3. Finanzos über das neue Symbol öffnen und erst dort Daten eingeben. Safari und die installierte App haben getrennte Speicher.

## So ist die Privatsphäre geschützt

- **Getrennt:** Jedes Gerät hat seinen eigenen Speicher (IndexedDB). Es gibt keinen Server und kein gemeinsames Konto.
- **Verschlüsselt:** Mit einem Code (Profil, Schutz) wird jeder Datensatz mit AES-GCM 256 Bit verschlüsselt. Der Schlüssel ist mit dem Code verpackt (PBKDF2, 600.000 Runden) und auf Wunsch zusätzlich mit Face ID (WebAuthn PRF, ab iOS 18).
- **Kein Abfluss:** Eine Content Security Policy verbietet jede Verbindung zu fremden Servern.
- **Grenze:** Ohne festgelegten Code kann jeder die App öffnen, der das entsperrte iPhone in der Hand hat. Ein vergessener Code lässt sich nicht zurücksetzen, dann hilft nur ein Backup.

## Bank

Kontoauszüge (CSV, Excel, CAMT) von Sparkasse, Revolut, N26, ING, DKB, Volksbank, Commerzbank, PayPal und vielen anderen liest die App direkt auf dem iPhone ein. Eine automatische Verbindung ist nicht enthalten: Sie braucht einen geheimen Schlüssel, der in öffentlichem Code nichts zu suchen hat, und deshalb einen privaten Server je Person.

## Dateien

| Datei | Aufgabe |
| --- | --- |
| `index.html`, `boot.js` | Grundgerüst, Sicherheitsregel, Hilfe bei fehlenden Dateien |
| `styles.css` | Gestaltung |
| `app.js` | Start, Navigation, Aktionen, automatische Sperre |
| `hud.js` | Übersicht mit Zifferblatt |
| `fx.js` | Animationen: WebGL-Zifferblatt, rollende Zahlen, Meldungen |
| `buy.js` | Schnellkauf und Bargeld zählen |
| `coach.js` | Erinnerungen, angepasst an Stand, Uhrzeit und Ton |
| `options.js` | Anpassen, Schutz, Bank, Bargeld |
| `views.js`, `forms.js` | Übrige Seiten und Eingabeblätter |
| `lock.js`, `lockui.js` | Verschlüsselung und Sperrbildschirm |
| `bank.js` | Kontoauszüge lesen, Doppelte erkennen |
| `store.js`, `db.js` | Datenhaltung, Backup, IndexedDB |
| `engine.js` | Rechenkern |
| `parser.js` | Erkennt Sätze wie „35 € bei REWE“ |
| `assistant.js` | Regelbasierter Finanzassistent |
| `charts.js`, `icons.js`, `data.js`, `util.js` | Diagramme, Symbole (Lucide, ISC), Stammdaten, Hilfen |
| `sw.js`, `manifest.json`, `icon-*.png` | Offline-Betrieb und Installation |

## So rechnet Finanzos

- **Heute übrig:** Geld auf Alltagskonten minus geplante Zahlungen minus Puffer, geteilt durch die Tage bis zum nächsten Geldeingang (sonst bis Monatsende), minus heutige Ausgaben. Ein Monatsbudget begrenzt zusätzlich. Alternativ gilt ein festes Tageslimit.
- **Startstand:** Buchungen ab dem Tag des Startstands verändern den Kontostand. Ältere zählen nur in Auswertungen.
- **Umbuchungen** ändern zwei Kontostände, nie Einnahmen oder Ausgaben.
- **Gekündigt** ist ein Vertrag nur mit eingetragener Bestätigung.

## Aktualisieren

Bei jeder Änderung muss `VERSION` in `sw.js` steigen, sonst bleibt auf dem iPhone die alte Fassung aktiv. Beim nächsten Öffnen erscheint „Eine neue Version ist bereit“. Die Daten bleiben erhalten.
