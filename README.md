# Finanzos

Persönliche Finanz-App für das iPhone. Läuft kostenlos über GitHub Pages, speichert alle Finanzdaten ausschließlich auf dem Gerät und funktioniert offline.

**Wichtig:** Lade niemals eine Backup-Datei in dieses Repository hoch. Es ist öffentlich.

## Dateien

Alle Dateien liegen direkt nebeneinander, ohne Unterordner, damit der Upload vom iPhone klappt.

| Datei | Aufgabe |
| --- | --- |
| `index.html` | Grundgerüst und Sicherheitsregel gegen fremde Verbindungen |
| `boot.js` | Setzt das Farbschema und meldet fehlende Dateien |
| `styles.css` | Gestaltung, Light Mode und Dark Mode |
| `app.js` | Start, Navigation, alle Aktionen |
| `views.js` | Alle Seiten |
| `forms.js` | Alle Eingabeblätter |
| `store.js` | Datenhaltung, Backup, Wiederherstellung |
| `db.js` | IndexedDB |
| `engine.js` | Rechenkern: Kontostände, Prognose, Abo-Erkennung, Budgets, Ziele |
| `parser.js` | Erkennt Sätze wie „35 € bei REWE“ |
| `assistant.js` | Regelbasierter Finanzassistent |
| `bridge.js` | Vorbereitete Anschlussstelle für Bank oder KI, in Version 1 nicht verbunden |
| `charts.js` | Diagramme |
| `icons.js` | Symbole (Lucide, ISC-Lizenz) |
| `data.js` | Kategorien, Händler, Intervalle |
| `util.js` | Geld, Datum, Text |
| `sw.js` | Offline-Betrieb |
| `manifest.json` | App-Name, Symbol, Vollbild |
| `icon-180.png`, `icon-192.png`, `icon-512.png` | App-Symbol |

## Veröffentlichen mit dem iPhone

1. ZIP in der Dateien-App antippen. Es entsteht der Ordner `finanzos`.
2. In Safari auf github.com anmelden oder ein kostenloses Konto anlegen.
3. `github.com/new` öffnen. Name: `Finanzos`, Sichtbarkeit: **Public**, **Add README** einschalten, dann **Create repository**.
4. `github.com/koraytrk05-droid/Finanzos/upload/main` öffnen.
5. **choose your files** antippen, zum Ordner `finanzos` gehen, alle 22 Dateien auswählen und öffnen.
6. Warten, bis alle Dateien in der Liste stehen. Dann **Commit changes**.
7. `github.com/koraytrk05-droid/Finanzos/settings/pages` öffnen. Source: **Deploy from a branch**, Branch: **main**, Ordner: **/ (root)**, dann **Save**.
8. Einige Minuten warten, dann `https://koraytrk05-droid.github.io/Finanzos/` öffnen.

## Installieren

1. Die Adresse in Safari öffnen, auf **Teilen** tippen (in iOS 26 hinter den drei Punkten neben der Adresse).
2. **Zum Home-Bildschirm** wählen, „Als Web-App öffnen“ eingeschaltet lassen, **Hinzufügen**.
3. Finanzos über das neue Symbol öffnen und erst dort Daten eingeben. Safari und die installierte App haben getrennte Speicher.

## Aktualisieren

1. In Finanzos ein Backup speichern.
2. Geänderte Dateien wie in Schritt 4 bis 6 hochladen. Gleichnamige Dateien werden ersetzt.
3. In `sw.js` muss `VERSION` höher sein als vorher, sonst bleibt die alte Fassung aktiv.
4. App öffnen, „Aktualisieren“ antippen. Die Finanzdaten bleiben erhalten.

## So rechnet Finanzos

- **Startstand:** Buchungen ab dem Tag des Startstands verändern den Kontostand. Ältere sind darin schon enthalten und zählen nur in Auswertungen.
- **Umbuchungen** ändern zwei Kontostände, nie Einnahmen oder Ausgaben.
- **Verfügbar:** Alltagskonten minus alle geplanten Zahlungen bis Monatsende.
- **Prognose:** Bisheriges plus Geplantes plus üblicher Tageswert mal Resttage. Fixkosten und ungewöhnlich hohe Einzelausgaben werden nicht hochgerechnet.
- **Sparquote:** (Einnahmen − Ausgaben) ÷ Einnahmen.
- **Gekündigt** ist ein Vertrag nur mit eingetragener Kündigungsbestätigung.

## Checkliste zum Testen

- [ ] Plus antippen, „35 € bei REWE ausgegeben“ eingeben: Betrag, Händler, Kategorie und Datum stimmen, der Kontostand sinkt um 35 €.
- [ ] „1000 € Gehalt bekommen“ zählt als Einnahme.
- [ ] „100 € aufs Sparkonto“ ändert beide Konten, das Gesamtvermögen bleibt gleich.
- [ ] Buchung bearbeiten, löschen, „Rückgängig“ antippen.
- [ ] Konto öffnen, „Stand anpassen“.
- [ ] Abo mit nächster Zahlung heute anlegen: Die Zahlung wird genau einmal eingetragen.
- [ ] Abo-Status „Gekündigt“ ohne Häkchen bei der Bestätigung wird abgelehnt.
- [ ] Budget 50 € für Lebensmittel anlegen, dann 60 € ausgeben: Warnung erscheint.
- [ ] Sparziel anlegen und einzahlen: Fortschritt und Prognose erscheinen.
- [ ] Backup speichern, in der Dateien-App prüfen, wieder einspielen.
- [ ] Flugmodus einschalten, App ganz schließen, neu öffnen und etwas buchen.
- [ ] Dark Mode und Light Mode unter Profil umschalten.
- [ ] Profil, „Datenschutz & Status“: installiert und offline bereit.

## Grenzen dieser Version

- Keine Bankverbindung, keine KI, keine Push-Mitteilungen.
- Kein eigener App-Code zum Sperren. Der Schutz ist die iPhone-Sperre.
- Eine Währung: Euro.
