/* Finanzos – Stammdaten: Kontoarten, Kategorien, Intervalle, bekannte Händler */

export const ACCOUNT_TYPES = {
  giro:     { name: 'Girokonto',            icon: 'landmark',    liquid: true },
  spar:     { name: 'Sparkonto',            icon: 'piggy-bank',  liquid: false },
  kredit:   { name: 'Kreditkarte',          icon: 'credit-card', liquid: true },
  paypal:   { name: 'PayPal',               icon: 'wallet',      liquid: true },
  bar:      { name: 'Bargeld',              icon: 'banknote',    liquid: true },
  sonstige: { name: 'Sonstiger Vermögenswert', icon: 'gem',      liquid: false },
};

/* fixed = zählt zu den Fixkosten */
export const DEFAULT_CATEGORIES = [
  ['lebensmittel', 'Lebensmittel', 'shopping-cart', 0, 'supermarkt einkauf einkaufen lebensmittel wocheneinkauf bäcker bäckerei brot metzger markt getränke obst gemüse'],
  ['restaurant', 'Restaurant & Café', 'utensils', 0, 'restaurant café cafe kaffee essen mittagessen abendessen frühstück pizza döner burger sushi eis bier imbiss kantine lieferdienst'],
  ['wohnen', 'Wohnen & Miete', 'house', 1, 'miete kaltmiete warmmiete hausgeld wohnung nebenkosten'],
  ['energie', 'Strom, Gas & Wasser', 'zap', 1, 'strom gas wasser heizung energie stadtwerke'],
  ['telefon', 'Internet & Telefon', 'wifi', 1, 'handy handyvertrag internet telefon mobilfunk dsl'],
  ['versicherung', 'Versicherungen', 'shield', 1, 'versicherung haftpflicht hausrat krankenversicherung kfz-versicherung'],
  ['abos', 'Abos & Streaming', 'tv', 1, 'abo streaming mitgliedschaft fitnessstudio'],
  ['mobilitaet', 'Mobilität', 'car', 0, 'tanken benzin diesel bahn zug ticket bus taxi parken parkhaus werkstatt auto uber fahrrad'],
  ['drogerie', 'Drogerie & Pflege', 'spray-can', 0, 'drogerie friseur kosmetik shampoo'],
  ['gesundheit', 'Gesundheit', 'heart-pulse', 0, 'apotheke arzt zahnarzt medikamente brille physio'],
  ['shopping', 'Kleidung & Shopping', 'shopping-bag', 0, 'kleidung schuhe jacke hose shirt pullover shopping'],
  ['elektronik', 'Elektronik', 'laptop', 0, 'elektronik laptop kopfhörer ladekabel handyhülle'],
  ['haushalt', 'Haushalt & Garten', 'sofa', 0, 'möbel baumarkt haushalt garten pflanzen lampe werkzeug'],
  ['freizeit', 'Freizeit & Kultur', 'clapperboard', 0, 'kino konzert theater museum freizeit spiel spiele buch bücher sport schwimmbad verein party'],
  ['reisen', 'Reisen', 'plane', 0, 'urlaub hotel flug reise hostel ferienwohnung'],
  ['bildung', 'Bildung', 'graduation-cap', 0, 'kurs studium semesterbeitrag seminar schulung nachhilfe'],
  ['familie', 'Kinder & Familie', 'baby', 0, 'kita windeln spielzeug kinder taschengeld'],
  ['haustiere', 'Haustiere', 'paw-print', 0, 'tierarzt tierfutter katzenfutter hundefutter'],
  ['geschenke', 'Geschenke & Spenden', 'gift', 0, 'geschenk spende blumen'],
  ['gebuehren', 'Steuern & Gebühren', 'landmark', 0, 'steuer gebühr gebühren strafzettel bußgeld kontoführung rundfunkbeitrag'],
  ['sonstiges', 'Sonstiges', 'tag', 0, ''],
].map(([id, name, icon, fixed, kw], i) => ({ id, name, icon, fixed: !!fixed, kind: 'expense', keywords: kw.split(' ').filter(Boolean), order: i, builtin: true }))
  .concat([
    ['gehalt', 'Gehalt & Lohn', 'briefcase', 'gehalt lohn bezüge sold ausbildungsvergütung rente bafög'],
    ['neben', 'Nebenverdienst', 'hand-coins', 'nebenjob honorar rechnung trinkgeld provision'],
    ['erstattung', 'Erstattungen', 'rotate-ccw', 'erstattung rückerstattung zurück gutschrift steuererstattung rückzahlung'],
    ['zinsen', 'Zinsen & Dividenden', 'percent', 'zinsen dividende dividenden'],
    ['verkauf', 'Verkäufe', 'tag', 'verkauft verkauf kleinanzeigen flohmarkt'],
    ['geldgeschenk', 'Geldgeschenke', 'gift', 'geschenkt geburtstag'],
    ['einnahme', 'Sonstige Einnahmen', 'arrow-down-left', ''],
  ].map(([id, name, icon, kw], i) => ({ id, name, icon, fixed: false, kind: 'income', keywords: kw.split(' ').filter(Boolean), order: 100 + i, builtin: true })));

export const CATEGORY_ICONS = ['tag', 'shopping-cart', 'utensils', 'coffee', 'house', 'zap', 'wifi', 'phone', 'shield', 'tv', 'music', 'car', 'fuel', 'train-front', 'spray-can', 'heart-pulse', 'dumbbell', 'shopping-bag', 'shirt', 'laptop', 'sofa', 'hammer', 'flower-2', 'clapperboard', 'gamepad-2', 'book-open', 'plane', 'graduation-cap', 'baby', 'paw-print', 'gift', 'landmark', 'briefcase', 'hand-coins', 'percent', 'gem'];

/* Monatsfaktor = wie viele Zahlungen fallen im Schnitt pro Monat an */
export const INTERVALS = {
  weekly:     { name: 'Wöchentlich',     per: 'pro Woche',      days: 7,  perMonth: 52 / 12 },
  biweekly:   { name: 'Alle 2 Wochen',   per: 'alle 2 Wochen',  days: 14, perMonth: 26 / 12 },
  fourweekly: { name: 'Alle 4 Wochen',   per: 'alle 4 Wochen',  days: 28, perMonth: 13 / 12 },
  monthly:    { name: 'Monatlich',       per: 'pro Monat',      months: 1,  perMonth: 1 },
  bimonthly:  { name: 'Alle 2 Monate',   per: 'alle 2 Monate',  months: 2,  perMonth: 1 / 2 },
  quarterly:  { name: 'Vierteljährlich', per: 'pro Quartal',    months: 3,  perMonth: 1 / 3 },
  halfyearly: { name: 'Halbjährlich',    per: 'pro Halbjahr',   months: 6,  perMonth: 1 / 6 },
  yearly:     { name: 'Jährlich',        per: 'pro Jahr',       months: 12, perMonth: 1 / 12 },
  once:       { name: 'Einmalig',        per: 'einmalig',       once: true, perMonth: 0 },
};

export const PAY_METHODS = ['Lastschrift', 'Kreditkarte', 'Debitkarte', 'PayPal', 'Apple Pay', 'App Store', 'Überweisung', 'Dauerauftrag', 'Bar', 'Sonstiges'];

export const CONTRACT_STATUS = {
  aktiv:      { name: 'Aktiv',                 tone: 'good' },
  vorgemerkt: { name: 'Kündigung vorgemerkt',  tone: 'warn' },
  gekuendigt: { name: 'Gekündigt',             tone: 'muted' },
  abgelaufen: { name: 'Abgelaufen',            tone: 'muted' },
  unbekannt:  { name: 'Status unbekannt',      tone: 'warn' },
};

export const USAGE = { oft: 'Oft', selten: 'Selten', nie: 'Nie' };

/* Händlername -> Kategorie. Schreibweise links wird in der App angezeigt. */
const M = {
  lebensmittel: 'REWE|EDEKA|ALDI|Lidl|PENNY|Netto|Kaufland|real|Norma|Tegut|Globus|Marktkauf|nahkauf|HIT|Alnatura|denns|Bio Company|Flink|Gorillas|Picnic|Trinkgut|Getränke Hoffmann|Spar|Billa|Hofer|Migros|Coop|Albert Heijn|Jumbo|Dirk|Hello Fresh|HelloFresh',
  restaurant: "McDonald's|Burger King|KFC|Subway|Starbucks|Lieferando|Wolt|Uber Eats|Domino's|Pizza Hut|Vapiano|L'Osteria|Nordsee|Dunkin|Backwerk|Dean & David|Five Guys|Thuisbezorgd|Tchibo|Kamps",
  energie: 'E.ON|Vattenfall|EnBW|RWE|Stadtwerke|Octopus Energy|LichtBlick|Tibber|Yello|Naturstrom|Eneco|Essent',
  telefon: 'Telekom|Vodafone|O2|1&1|Congstar|Aldi Talk|freenet|klarmobil|Drillisch|winSIM|Unitymedia|KPN|Ziggo|Odido|Blau',
  versicherung: 'Allianz|HUK-Coburg|HUK24|ERGO|AXA|Generali|R+V|DEVK|CosmosDirekt|Techniker Krankenkasse|AOK|Barmer|DAK|LVM|Signal Iduna|Getsafe|ADAC',
  abos: 'Netflix|Spotify|Disney+|Amazon Prime|Prime Video|YouTube Premium|Apple Music|Apple TV+|Apple One|iCloud|iCloud+|Google One|DAZN|Sky|WOW|RTL+|Joyn|Paramount+|Crunchyroll|Audible|Deezer|Tidal|Claude|ChatGPT|Microsoft 365|Adobe|Dropbox|Canva|Notion|PlayStation Plus|Xbox Game Pass|Nintendo Switch Online|McFit|FitX|Fitness First|John Reed|Urban Sports Club|Gymondo|Patreon|Twitch|Duolingo|Strava|NordVPN',
  mobilitaet: 'Shell|Aral|Esso|JET|TotalEnergies|Agip|HEM|OMV|BP|Star Tankstelle|Deutsche Bahn|DB|BVG|HVV|MVG|RMV|VRR|FlixBus|FlixTrain|Uber|Bolt|Lime|TIER|MILES|Share Now|SIXT|Europcar|EasyPark|PayByPhone|NS|Nextbike|A.T.U',
  drogerie: 'dm|Rossmann|Müller|Budni|Douglas|Kruidvat|Etos|Sephora',
  gesundheit: 'DocMorris|Shop Apotheke|Fielmann|Apollo Optik|Mister Spex|medpex',
  shopping: 'H&M|Zara|C&A|Zalando|About You|Peek & Cloppenburg|Primark|Uniqlo|Nike|adidas|Deichmann|Snipes|Foot Locker|Decathlon|Kik|TK Maxx|Galeria|SHEIN|Temu|Vinted|Amazon|eBay|Otto|bol.com|Etsy|ASOS',
  elektronik: 'MediaMarkt|Saturn|Apple Store|Apple|Cyberport|Notebooksbilliger|Alternate|Conrad|Coolblue|Gravis|Samsung|Expert',
  haushalt: 'IKEA|OBI|Bauhaus|Hornbach|toom|Hagebau|Hellweg|XXXLutz|Höffner|Poco|JYSK|Action|HEMA|TEDi|Woolworth|Depot|Nanu-Nana|Westwing|Home24',
  freizeit: 'CinemaxX|UCI|Cineplex|CineStar|Eventim|Ticketmaster|Steam|PlayStation Store|Nintendo|Nintendo eShop|Epic Games|Thalia|Hugendubel|Kindle',
  reisen: 'Booking.com|Airbnb|Lufthansa|Ryanair|easyJet|Eurowings|KLM|TUI|Expedia|Hostelworld|Check24|Motel One|DER Touristik|Trivago',
  bildung: 'Udemy|Coursera|Babbel|Volkshochschule|LinkedIn Learning',
  haustiere: 'Fressnapf|Zooplus|Futterhaus',
  gebuehren: 'Finanzamt|Rundfunkbeitrag|GEZ|Bürgeramt|Zulassungsstelle',
};
export const MERCHANTS = Object.entries(M).flatMap(([cat, list]) => list.split('|').map((name) => ({ name, cat })));

/* Anbieter, bei denen schon zwei gleiche Zahlungen auf ein Abo hindeuten */
export const SUB_BRANDS = new Set([...M.abos.split('|'), ...M.telefon.split('|'), ...M.versicherung.split('|'), ...M.energie.split('|')]);

/* Gleichartige Dienste – für den Hinweis auf doppelte Abos */
export const SUB_GROUPS = {
  'Video-Streaming': ['Netflix', 'Disney+', 'Amazon Prime', 'Prime Video', 'Apple TV+', 'WOW', 'Sky', 'RTL+', 'Joyn', 'Paramount+', 'Crunchyroll', 'DAZN', 'YouTube Premium'],
  'Musik-Streaming': ['Spotify', 'Apple Music', 'Deezer', 'Tidal', 'YouTube Premium'],
  'Cloud-Speicher': ['iCloud', 'iCloud+', 'Google One', 'Dropbox', 'Microsoft 365'],
  'Fitness': ['McFit', 'FitX', 'Fitness First', 'John Reed', 'Urban Sports Club', 'Gymondo'],
};
