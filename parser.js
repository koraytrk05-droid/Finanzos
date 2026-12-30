/* Finanzos – versteht kurze Sätze wie "35 € bei REWE ausgegeben" oder "gestern 200 € aufs Sparkonto".
   Feste Regeln, keine KI, alles auf dem Gerät. */

import { ACCOUNT_TYPES, MERCHANTS } from './data.js';
import { addDays, dim, iso, MONTHS, normKey, parseAmount, weekday, ymd } from './util.js';

const WORDNUM = { ein: 1, eine: 1, einen: 1, zwei: 2, drei: 3, vier: 4, 'fünf': 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, elf: 11, 'zwölf': 12, 'fünfzehn': 15, zwanzig: 20, 'dreißig': 30, vierzig: 40, 'fünfzig': 50, sechzig: 60, siebzig: 70, achtzig: 80, neunzig: 90, hundert: 100, einhundert: 100, zweihundert: 200, 'fünfhundert': 500, tausend: 1000 };
const WD = ['montag', 'dienstag', 'mittwoch', 'donnerstag', 'freitag', 'samstag', 'sonntag'];
const MONRE = 'januar|jan|februar|feb|märz|mär|april|apr|mai|juni|jun|juli|jul|august|aug|september|sept|sep|oktober|okt|november|nov|dezember|dez';
const monthNo = (w) => MONTHS.findIndex((m) => m.toLowerCase().startsWith(w.slice(0, 3))) + 1;

const INCOME = /(^|\s)(bekommen|erhalten|gehalt|lohn|verdient|einnahme|eingenommen|gutschrift|erstattet|erstattung|rückerstattung|steuererstattung|zurückbekommen|zurückerhalten|zurück|verkauft|zinsen|dividende|dividenden|bafög|rente|eingang|gutgeschrieben|geschenkt bekommen)(?=\s|$)/;
const MOVE = /(^|\s)(umbuch\w*|umgebucht|überwiesen|überweis\w*|übertrag\w*|verschoben|verschieb\w*|gelegt|zurückgelegt|eingezahlt|gespart|sparen|transferiert|transfer|geschoben|aufgeladen)(?=\s|$)/;
const FILLER = /(^|\s)(ich|habe|hab|hat|ha|wir|haben|ausgegeben|ausgabe|bezahlt|gezahlt|zahlung|gekauft|bekommen|erhalten|verdient|einnahme|eingenommen|gekostet|kostet|kosten|kaufen|überwiesen|umgebucht|abgebucht|eingegangen|eingang|zurück|für|bei|beim|im|in|von|vom|an|mit|per|am|um|zu|zum|zur|auf|aufs|der|die|das|dem|den|ein|eine|einen|einem|einer|mein|meine|meinem|meinen|meiner|war|waren|es|noch|und|heute|insgesamt|circa|ca|etwa|wurden|wurde|gewesen|euro|eur)(?=\s|$)/g;

const nk = (s) => normKey(s);
const cap = (s) => s.replace(/(^|[\s-])([a-zäöü])/g, (_, a, b) => a + b.toUpperCase());
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const KNOWN = MERCHANTS
  .map((m) => ({ ...m, low: m.name.toLowerCase(), re: new RegExp(`(^|[\\s,(])${reEsc(m.name.toLowerCase()).replace(/ /g, '\\s*')}(?=[\\s,.)!]|$)`) }))
  .sort((a, b) => b.name.length - a.name.length);

export function findMerchant(text) {
  const s = ' ' + text.toLowerCase() + ' ';
  return KNOWN.find((m) => m.re.test(s)) || null;
}

/* ---------- Datum ---------- */

export function takeDate(s, today) {
  let date = null;
  const [ty, tm, td] = ymd(today);
  const cut = (re, f) => {
    if (date) return;
    const m = s.match(re);
    if (!m) return;
    const d = f(m);
    if (!d) return;
    date = d; s = s.replace(m[0], ' ');
  };
  const back = (w, strict) => { let n = (weekday(today) - w + 7) % 7; if (n === 0 && strict) n = 7; return addDays(today, -n); };
  const fit = (y, m, d) => {
    if (m < 1 || m > 12 || d < 1) return null;
    if (y) { if (y < 100) y += 2000; return d <= dim(y, m) ? iso(y, m, d) : null; }
    let r = d <= dim(ty, m) ? iso(ty, m, d) : null;
    if (r && r > addDays(today, 45)) r = iso(ty - 1, m, Math.min(d, dim(ty - 1, m)));
    return r;
  };
  cut(/(^|\s)vorgestern(\s+(früh|morgen|mittag|abend))?(?=\s|$)/, () => addDays(today, -2));
  cut(/(^|\s)gestern(\s+(früh|morgen|mittag|nachmittag|abend|nacht))?(?=\s|$)/, () => addDays(today, -1));
  cut(/(^|\s)heute(\s+(früh|morgen|mittag|nachmittag|abend))?(?=\s|$)/, () => today);
  cut(/(^|\s)übermorgen(?=\s|$)/, () => addDays(today, 2));
  cut(/(^|\s)morgen(?=\s|$)/, () => addDays(today, 1));
  cut(/(^|\s)vor\s+(\d{1,3}|einem|einer|zwei|drei|vier|fünf|sechs|sieben)\s+(tag|tagen|woche|wochen)(?=\s|$)/, (m) => {
    const n = +m[2] || { einem: 1, einer: 1 }[m[2]] || WORDNUM[m[2]] || 1;
    return addDays(today, -n * (m[3].startsWith('woche') ? 7 : 1));
  });
  cut(/(^|\s)(?:(?:am|vom)\s+)?(\d{1,2})\.\s?(\d{1,2})\.(\d{4}|\d{2})?(?=[\s,]|$)/, (m) => fit(+m[4] || 0, +m[3], +m[2]));
  cut(new RegExp(`(^|\\s)(?:(?:am|vom)\\s+)?(\\d{1,2})\\.?\\s+(${MONRE})\\.?(?:\\s+(\\d{4}))?(?=[\\s,]|$)`), (m) => fit(+m[4] || 0, monthNo(m[3]), +m[2]));
  cut(new RegExp(`(^|\\s)(?:am\\s+)?(letzten|vergangenen|letzter|diesen)?\\s*(${WD.join('|')})(?:abend|mittag|morgen|nachmittag|früh)?(?=[\\s,]|$)`), (m) => back(WD.indexOf(m[3]), /letz|verg/.test(m[2] || '')));
  cut(/(^|\s)(?:am|vom)\s+(\d{1,2})\.(?=\s|$)/, (m) => {
    const d = +m[2]; if (d < 1 || d > 31) return null;
    const pm = tm === 1 ? 12 : tm - 1, py = tm === 1 ? ty - 1 : ty;
    return d <= td ? iso(ty, tm, d) : iso(py, pm, Math.min(d, dim(py, pm)));
  });
  return { date, rest: s };
}

/* ---------- Betrag ---------- */

export function takeAmount(s) {
  let m, v;
  if ((m = s.match(/(^|\s)([+-]?\d+)\s*(?:€|euro|eur)\s*(\d{2})(?:\s*cent)?(?=\s|$)/))) return { amount: Math.abs(+m[2]) * 100 + +m[3], rest: s.replace(m[0], ' ') };
  if ((m = s.match(/([+-]?\d[\d.,]*)\s*(?:€|euro|eur)(?=[\s,.!]|$)/)) && (v = parseAmount(m[1].replace(/[.,]$/, ''))) != null) return { amount: Math.abs(v), rest: s.replace(m[0], ' ') };
  if ((m = s.match(/(?:€|eur|euro)\s*(\d[\d.,]*)/)) && (v = parseAmount(m[1].replace(/[.,]$/, ''))) != null) return { amount: Math.abs(v), rest: s.replace(m[0], ' ') };
  if ((m = s.match(/(^|\s)(\d{1,3})\s*cent(?=\s|$)/))) return { amount: +m[2], rest: s.replace(m[0], ' ') };
  if ((m = s.match(/(^|\s)([a-zäöüß]+)\s+(?:€|euro)(?=\s|$)/)) && WORDNUM[m[2]]) return { amount: WORDNUM[m[2]] * 100, rest: s.replace(m[0], ' ') };
  const nums = [...s.matchAll(/(^|\s)([+-]?\d[\d.,]*)(?=\s|$)/g)]
    .map((x) => ({ raw: x[2], v: parseAmount(x[2].replace(/[.,]$/, '')), dec: /[.,]\d{1,2}$/.test(x[2]) }))
    .filter((x) => x.v);
  if (!nums.length) return { amount: null, rest: s };
  const pick = nums.find((x) => x.dec) || nums[nums.length - 1];
  return { amount: Math.abs(pick.v), rest: s.replace(pick.raw, ' ') };
}

/* ---------- Konten ---------- */

const TYPE_WORDS = [
  ['paypal', 'paypal'], ['kreditkarte', 'kredit'], ['visa', 'kredit'], ['mastercard', 'kredit'], ['amex', 'kredit'],
  ['girokonto', 'giro'], ['giro', 'giro'], ['girokarte', 'giro'], ['ec-karte', 'giro'], ['bankkonto', 'giro'],
  ['sparkonto', 'spar'], ['tagesgeldkonto', 'spar'], ['tagesgeld', 'spar'], ['sparbuch', 'spar'], ['sparschwein', 'spar'],
  ['bargeld', 'bar'], ['geldbeutel', 'bar'], ['portemonnaie', 'bar'], ['geldbörse', 'bar'],
];

function accountWords(accounts) {
  const l = [];
  for (const a of accounts) if (a.name.trim().length >= 2) l.push([a.name.trim().toLowerCase(), a]);
  for (const [w, type] of TYPE_WORDS) { const a = accounts.find((x) => x.type === type); if (a) l.push([w, a]); }
  return l.sort((a, b) => b[0].length - a[0].length);
}
function accountAfter(s, words, preps) {
  for (const [w, a] of words) {
    const m = s.match(new RegExp(`(^|\\s)(${preps})\\s+(?:(?:mein|meine|meinem|meinen|meiner|das|dem|die|der)\\s+)?${reEsc(w)}(?=[\\s,.!]|$)`));
    if (m) return { account: a, rest: s.replace(m[0], ' ') };
  }
  return null;
}

/* ---------- Hauptfunktion ---------- */

/* history: Map(normKey(Händler) -> { name, categoryId, type }) aus früheren Buchungen */
export function parseEntry(text, { today, accounts, categories, history = new Map(), defaultAccountId }) {
  const found = {};
  const accs = accounts.filter((a) => !a.archived);
  const original = String(text || '').trim();
  let s = ' ' + original.toLowerCase().replace(/\u00a0/g, ' ').replace(/[!?;:]/g, ' ').replace(/\s+/g, ' ') + ' ';
  if (!original) return { amount: null, found };

  const plus = /(^|\s)\+\s*\d/.test(s);
  s = s.replace(/([+-])\s+(\d)/, '$1$2');

  const d = takeDate(s, today); s = d.rest;
  if (d.date) found.date = true;
  const a = takeAmount(s); s = a.rest;
  if (a.amount) found.amount = true;

  let purpose = null, type = null, accountId = defaultAccountId || accs[0]?.id || null, toAccountId = null, merchant = '', categoryId = null;
  const words = accountWords(accs);
  const def = accs.find((x) => x.id === accountId);
  const cash = accs.find((x) => x.type === 'bar'), giro = def && def.type !== 'bar' ? def : accs.find((x) => x.type === 'giro');

  /* Konto ohne Verhältniswort: "PayPal 200 € auf Girokonto" */
  const bare = (str, not) => {
    const hit = words.find(([w, x]) => x.id !== not.id && new RegExp(`(^|\\s)${reEsc(w)}(?=\\s|$)`).test(str));
    return hit ? { account: hit[1] } : null;
  };

  /* Bargeld abheben oder einzahlen */
  if (/(^|\s)(abgehoben|abheben|geldautomat|bankautomat|atm)(?=\s|$)/.test(s)) {
    const src = accountAfter(s, words, 'von|vom|aus|mit');
    if (cash && giro && cash !== giro) { type = 'transfer'; accountId = (src?.account || giro).id; toAccountId = cash.id; found.type = found.account = true; }
    else merchant = 'Bargeldabhebung';
    if (type) return done();
  }

  /* Umbuchung zwischen eigenen Konten */
  const to = accountAfter(s, words, 'auf|aufs|ins|in|zum|zur|zu|nach|an');
  if (to) {
    const from = accountAfter(to.rest, words, 'von|vom|aus|ab|mit') || bare(to.rest, to.account);
    if (from && from.account.id !== to.account.id) { type = 'transfer'; accountId = from.account.id; toAccountId = to.account.id; }
    else if (MOVE.test(s) || to.account.type === 'spar') {
      const src = giro && giro.id !== to.account.id ? giro : accs.find((x) => x.id !== to.account.id);
      if (src && !INCOME.test(s)) { type = 'transfer'; accountId = src.id; toAccountId = to.account.id; }
    }
    if (type) { found.type = found.account = true; return done(); }
  }

  /* Zahlungsmittel */
  const pay = accountAfter(s, words, 'mit|per|via|über|vom|von|auf|aufs');
  if (pay) { accountId = pay.account.id; s = pay.rest; found.account = true; }
  else if (/(^|\s)(in bar|bar bezahlt|bar gezahlt|cash|mit bargeld)(?=\s|$)|\sbar\s*$/.test(s) && !/\s(der|die|eine|einer)\s+bar\s/.test(s)) {
    if (cash) { accountId = cash.id; found.account = true; }
    s = s.replace(/(^|\s)(in bar|bar bezahlt|bar gezahlt|cash|mit bargeld)(?=\s|$)|\sbar\s*$/, ' ');
  }

  type = plus || INCOME.test(s) ? 'income' : 'expense';
  if (type === 'income' || /ausgegeben|bezahlt|gezahlt|gekauft|ausgabe/.test(s)) found.type = true;

  /* Händler: erst bekannte Namen, dann eigene Historie, dann Satzbau */
  const cats = categories.filter((c) => c.kind === type && !c.archived);
  const byWord = (str) => {
    const w = str.split(/[\s,./]+/).filter(Boolean);
    for (const c of cats) if (w.some((x) => c.keywords?.includes(x) || c.name.toLowerCase() === x)) return c.id;
    for (const c of cats) if (c.name.length > 3 && str.includes(c.name.toLowerCase())) return c.id;
    return null;
  };
  const known = findMerchant(s);
  purpose = s.match(/(^|\s)für\s+(?!mich|uns|ihn|sie|den|die|das\s)([^,]+)/);
  if (known) { merchant = known.name; found.merchant = true; }
  if (!merchant) {
    const own = [...history.values()].filter((h) => h.name && s.includes(' ' + h.name.toLowerCase() + ' ')).sort((x, y) => y.name.length - x.name.length)[0];
    if (own) { merchant = own.name; found.merchant = true; }
  }
  if (!merchant) {
    const m = s.match(/(^|\s)(?:bei|beim|von|vom|im|an)\s+(.+?)(?=\s+(?:für|mit|per|am|ausgegeben|bezahlt|gezahlt|gekauft|bekommen|erhalten|zurück|überwiesen|gewesen|geschenkt)\s|\s*$)/);
    let raw = m ? m[2] : s;
    raw = (' ' + raw + ' ').replace(/[.,]+(?=\s)/g, ' ');
    let prev; do { prev = raw; raw = raw.replace(FILLER, ' '); } while (raw !== prev);
    raw = raw.replace(/\s+/g, ' ').trim();
    if (raw && raw.length <= 60) {
      const i = original.toLowerCase().indexOf(raw);
      merchant = cap(i >= 0 ? original.slice(i, i + raw.length) : raw);
      found.merchant = true;
    }
  }

  /* Kategorie: "für ..." vor eigener Historie vor bekannten Händlern vor Stichwörtern */
  const hist = history.get(nk(merchant));
  categoryId = (purpose && byWord(purpose[2])) || (hist && hist.type === type ? hist.categoryId : null)
    || (known && type === 'expense' ? known.cat : null) || byWord(s);
  if (categoryId && !cats.some((c) => c.id === categoryId)) categoryId = null;
  if (categoryId) found.category = true;
  else categoryId = cats.find((c) => c.id === (type === 'income' ? 'einnahme' : 'sonstiges'))?.id || cats[0]?.id || null;
  return done();

  function done() {
    const note = purpose && merchant && !nk(merchant).includes(nk(purpose[2])) && type !== 'transfer'
      ? cap(purpose[2].replace(FILLER, ' ').replace(/\s+/g, ' ').trim()) : '';
    return { type, amount: a.amount, date: d.date || today, accountId, toAccountId, merchant, categoryId: type === 'transfer' ? null : categoryId, note, found };
  }
}

/* Frühere Buchungen als Gedächtnis: Korrigierst du eine Kategorie, merkt sich die App das für den Händler. */
export function buildHistory(transactions) {
  const h = new Map();
  for (const t of [...transactions].sort((x, y) => (x.updatedAt || 0) - (y.updatedAt || 0))) {
    if ((t.type === 'expense' || t.type === 'income') && t.merchant) h.set(nk(t.merchant), { name: t.merchant, categoryId: t.categoryId, type: t.type, accountId: t.accountId });
  }
  return h;
}

export function guessCategory(name, type, categories, history) {
  const r = parseEntry('1 ' + name, { today: '2000-01-01', accounts: [], categories, history });
  if (r.type === type && r.categoryId) return r.categoryId;
  return categories.find((c) => c.id === (type === 'income' ? 'einnahme' : 'sonstiges'))?.id || null;
}
export const typeName = (type) => ACCOUNT_TYPES[type]?.name || 'Konto';
