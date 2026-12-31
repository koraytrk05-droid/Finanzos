/* Finanzos – erkennt Verträge und Rechnungen in Text, egal ob getippt oder aus einem Screenshot gelesen.
   Feste Regeln, keine KI, alles auf dem Gerät. Nichts wird gespeichert, bevor du es bestätigst. */

import { nextDate } from './engine.js';
import { findMerchant } from './parser.js';
import { SUB_BRANDS } from './data.js';
import { addDays, addMonths, dim, iso, isDate, MONTHS, normKey, parseAmount, sameName, weekday, ymd } from './util.js';

const EN = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const NL = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
const MW = '(januar[iy]?|jan|jänner|februar[iy]?|feb|märz|maerz|march|maart|mrz|mär|mar|april|apr|mai|may|mei|jun[ie]?|jul[iy]?|august(?:us)?|aug|september|sept|sep|o[kc]tober|o[kc]t|november|nov|de[zc]ember|de[zc])';
const mno = (w) => { w = w.toLowerCase().replace('ae', 'ä'); if (w === 'mrz') return 3; for (const L of [MONTHS.map((m) => m.toLowerCase()), EN, NL]) { const i = L.findIndex((m) => m.startsWith(w.slice(0, 3)) || (w.length > 3 && m === w)); if (i >= 0) return i + 1; } return w.startsWith('jän') ? 1 : 0; };

/* ---------- Bausteine ---------- */

const ORD = ['ersten', 'zweiten', 'dritten', 'vierten', 'fünften', 'sechsten', 'siebten', 'achten', 'neunten', 'zehnten', 'elften', 'zwölften', 'dreizehnten', 'vierzehnten', 'fünfzehnten'];
export function clean(text) {
  return String(text || '').replace(/[\u00a0\u202f\u2009]/g, ' ').replace(/[‐‑–—]/g, '-').replace(/[„“”]/g, '"')
    .replace(/(\d)\s*[,.]\s+(\d{2})(?=\s*(?:€|eur))/gi, '$1,$2').replace(/(\d[.,]\d{2})\s?[£¢ǝ]/g, '$1 €').replace(/(\d[.,]\d{2})\s?[eEC](?=\s|$)/gm, '$1 €').replace(/(\d)(?:ten|sten)\b/g, '$1.').replace(new RegExp(`(am |jeden |zum |ab )(${ORD.join('|')})(?=\\s|$|,)(?! monat)`, 'gi'), (_, a, w) => `${a}${ORD.indexOf(w.toLowerCase()) + 1}.`).replace(/\bEUR0\b/g, 'EURO').replace(/\t/g, ' ');
}

export function rhythm(s) {
  const t = s.toLowerCase();
  if (/viertelj[aä]hr|quartal|quarterly|alle 3 monate|per kwartaal|3 monate\b/.test(t)) return 'quarterly';
  if (/halbj[aä]hr|alle 6 monate|6 monate\b/.test(t)) return 'halfyearly';
  if (/alle (2|zwei) monate|zweimonatlich/.test(t)) return 'bimonthly';
  if (/alle (4|vier) wochen|every 4 weeks/.test(t)) return 'fourweekly';
  if (/alle (2|zwei) wochen|14-?t[aä]g/.test(t)) return 'biweekly';
  if (/monatsabo|monatsbeitrag|monatlich|\bmtl\b|pro monat|im monat|je(den|weils zum)?\s*monat|\/\s*mon(at)?\b|jeden monat|monthly|per month|\/\s*month|\/\s*mo\b|per maand|maandelijks|1 monat\b|\(monat\)/.test(t)) return 'monthly';
  if (/jahresabo|jahresbeitrag|j[aä]hrlich|pro jahr|im jahr|\/\s*jahr|jeden? jahr|yearly|annual|per year|\/\s*year|per jaar|jaarlijks|1 jahr\b/.test(t)) return 'yearly';
  if (/w[oö]chentlich|pro woche|jede woche|\/\s*woche|weekly|per week/.test(t)) return 'weekly';
  if (/einmalig|einmalzahlung/.test(t)) return 'once';
  return null;
}

/* Alle Datumsangaben. Fehlt das Jahr, ist das nächste passende Datum gemeint, bei `past` (Umsatzliste) das letzte. */
export function findDates(s, today, past = false) {
  const t = s.toLowerCase(), out = [], [ty, tm] = ymd(today), used = [];
  const add = (m, date, sure = true) => { if (date && isDate(date) && !used.some(([a, b]) => m.index < b && m.index + m[0].length > a)) { used.push([m.index, m.index + m[0].length]); out.push({ date, at: m.index, raw: m[0], sure }); } };
  const fit = (y, mo, d) => {
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    if (y) { if (y < 100) y += 2000; return d <= dim(y, mo) && Math.abs(y - ty) <= 12 ? iso(y, mo, d) : null; }
    if (past) for (const k of [ty, ty - 1]) if (d <= dim(k, mo)) { const x = iso(k, mo, d); if (x <= today && x >= addDays(today, -100)) return x; }
    for (const k of [ty, ty + 1]) if (d <= dim(k, mo)) { const x = iso(k, mo, d); if (x >= addDays(today, -4)) return x; }
    return null;
  };
  for (const m of t.matchAll(/(\d{4})-(\d{2})-(\d{2})/g)) add(m, fit(+m[1], +m[2], +m[3]));
  for (const m of t.matchAll(/(\d{1,2})\s?[./]\s?(\d{1,2})\s?[./]\s?(\d{4}|\d{2}(?!\d|[.,]\d|\s?(?:€|eur)))/g)) add(m, fit(+m[3], +m[2], +m[1]));
  for (const m of t.matchAll(new RegExp(`(\\d{1,2})\\.?\\s*${MW}\\.?(?:\\s+(\\d{4}))?`, 'g'))) add(m, fit(+m[3] || 0, mno(m[2]), +m[1]));
  for (const m of t.matchAll(new RegExp(`${MW}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?(?![\\d.,])`, 'g'))) add(m, fit(+m[3] || 0, mno(m[1]), +m[2]));
  for (const m of t.matchAll(/(?:^|[\s(])(\d{1,2})\.(\d{1,2})\.(?=[\s,;)]|$)/g)) add(m, fit(0, +m[2], +m[1]));
  for (const m of t.matchAll(/(?:^|\s)((?:am|ab|bis|zum|nächste\w*|nächstes mal)\s+)(\d{1,2})\.(\d{1,2})(?=\s|$|,)/g)) add(m, fit(0, +m[3], +m[2]));
  for (const m of t.matchAll(/(?:^|\s)(?:immer |jeweils |jeden |zum |am |ab |every |op de )+(?:the )?(\d{1,2})(?:\.|e|th|st|nd|rd)?(?=[\s,;)]|$)(?!\s*(?:€|eur|cent|monate|woche|tag|jahr))/g)) {
    const d = +m[1]; if (d < 1 || d > 31) continue;
    let x = iso(ty, tm, Math.min(d, dim(ty, tm))); if (x < today) { const n = addMonths(iso(ty, tm, 1), 1), [y2, m2] = ymd(n); x = iso(y2, m2, Math.min(d, dim(y2, m2))); }
    add(m, x); if (out.length) out[out.length - 1].day = d;
  }
  for (const m of t.matchAll(/(?:^|\s)(\d{1,2})\.(?=\s*(?:des|jeden|im)\s+monat)/g)) { const d = +m[1]; let x = iso(ty, tm, Math.min(d, dim(ty, tm))); if (x < today) x = addMonths(x, 1, d); add(m, x); if (out.length) out[out.length - 1].day = d; }
  for (const [re, n] of [[/(?:^|\s)übermorgen/g, 2], [/(?:^|\s)morgen(?=\s|$|[,.])/g, 1], [/(?:^|\s)heute/g, 0]]) for (const m of t.matchAll(re)) add(m, addDays(today, n));
  for (const m of t.matchAll(/in (\d{1,3}) (tag|woche)/g)) add(m, addDays(today, m[1] * (m[2] === 'woche' ? 7 : 1)));
  for (const m of t.matchAll(/(?:^|\s)(?:am |nächsten |kommenden )(montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag)/g)) { const w = ['montag', 'dienstag', 'mittwoch', 'donnerstag', 'freitag', 'samstag', 'sonntag'].indexOf(m[1]); add(m, addDays(today, (w - weekday(today) + 7) % 7 || 7)); }
  if (/monatsanfang/.test(t)) add({ index: t.indexOf('monatsanfang'), 0: 'monatsanfang' }, addMonths(iso(ty, tm, 1), 1));
  if (/monatsende/.test(t)) add({ index: t.indexOf('monatsende'), 0: 'monatsende' }, iso(ty, tm, dim(ty, tm)));
  return out.sort((a, b) => a.at - b.at);
}

/* Beträge einer Zeile. Datumsangaben, Uhrzeiten und lange Nummern zählen nicht. */
export function findAmounts(s, today, bare = false) {
  let t = s; for (const d of findDates(s, today)) t = t.slice(0, d.at) + ' '.repeat(d.raw.length) + t.slice(d.at + d.raw.length);
  t = t.replace(/\d{1,2}:\d{2}(:\d{2})?/g, (x) => ' '.repeat(x.length)); const out = [];
  const push = (m, raw, cur) => { const v = parseAmount(raw.replace(/\s/g, '')); if (v && v > 0 && v < 1e8 && !out.some((o) => Math.abs(o.at - m.index) < 3)) out.push({ v, at: m.index, raw: m[0], cur }); };
  const N = '(\\d{1,3}(?:[.\\s]\\d{3})+(?:,\\d{2})?|\\d+(?:[.,]\\d{1,2})?)';
  for (const m of t.matchAll(new RegExp(`${N}(?:,-|,--)?\\s*(?:€|euro?\\b)`, 'gi'))) push(m, m[1], true);
  for (const m of t.matchAll(new RegExp(`(?:€|\\beur)\\s*${N}`, 'gi'))) push(m, m[1], true);
  for (const m of t.matchAll(/(?:^|[\s(])(\d{1,5}[.,]\d{2})(?=[\s)*]|$)/g)) push(m, m[1], false);
  if (bare && !out.length) for (const m of t.matchAll(/(?:^|\s)(\d{1,3}(?:\.\d{3})+|\d{1,5})(?=\s|$|,(?!\d))(?!\s*(?:monate?\b|wochen?\b|tagen?\b|tage?\b|jahre?n?\b|raten?\b|gb|mbit|%|x\b))/gi)) push(m, m[1], false);
  return out.sort((a, b) => a.at - b.at);
}

const NOISE = /^(zu|an|in|der|die|das|dein[e]?|mein[e]?|ihr[e]?|von|vom|ist|da|(?:meine?|deine?|ihre?|unsere?|alle|aktive|laufende)\s.*(?:vertr[aä]ge?|abos?|abonnements?|rechnung(?:en)?|zahlung(?:en)?|kosten|lastschriften|mitgliedschaft).*|mahnung|zahlungserinnerung|daueraufträge?|lastschriften|umsätze|erinnerung|vertrag|mitgliedschaft|standard plan|plan|tarif|premium|standard|basis|basic|family|individual|zahlungen?|überweisung|lastschrift|abos?|abonnements?|aktive?|inaktiv|abgelaufen|verträge|rechnungen?|übersicht|zurück|fertig|bearbeiten|suchen?|menü|home|start|profil|einstellungen|mehr|alle|details?|weiter|ok|heute|gestern|posteingang|nachricht|subscriptions?|active|expired|done|back|edit|konto|account|kategorie|kosten|gesamt|summe|hallo.*|guten (tag|morgen|abend).*|sehr geehrte.*|liebe[r]?\s.*|vielen dank.*|lte|5g|4g|wlan)$/i;
const WORDS = /\b(monatlich|mtl\.?|jährlich|jaehrlich|vierteljährlich|halbjährlich|wöchentlich|einmalig|monthly|yearly|annual(ly)?|weekly|pro (monat|jahr|woche)|im (monat|jahr)|jeden monat|jedes jahr|alle \d+ (monate|wochen)|per (month|year|week|maand|jaar)|je monat|(1|3|6|12) monate?|verlänger(t|ung)( sich)?( automatisch)?( am)?|renews?( on)?|nächste[rs]? (zahlung|abbuchung|rechnung|ausführung|fälligkeit|rate|belastung|lastschrift|mal)( am)?|nächste|offene[rn]? betrag|offen(er)?|\d+ raten?|raten|je|letzte|next (payment|billing)( date)?|fällig( am)?|abbuchung( am)?|(wird )?abgebucht( am)?|zahlbar( bis)?|zu zahlen|bezahlen|zahlen|kostet|kosten|beitrag|rate|betrag|preis|summe|gesamt|rechnung|vertrag|abo|ich (muss|zahle|habe)|muss ich|immer|jeden|jeweils|ersten|ten|mein|meine|den|wird|und wird|des monats|am|zum|bis|ab|für|von|bei|inkl\.? mwst\.?|euro?|per lastschrift|und)\b/gi;
export function nameFrom(line, today) {
  let t = line; for (const d of findDates(line, today).sort((a, b) => b.at - a.at)) t = t.slice(0, d.at) + ' ' + t.slice(d.at + d.raw.length);
  for (const a of findAmounts(t, today).sort((x, y) => y.at - x.at)) t = t.slice(0, a.at) + ' ' + t.slice(a.at + a.raw.length);
  t = t.replace(/\/\s*(monat|jahr|woche|mon|month|year|mo)\b/gi, ' '); let p; do { p = t; t = t.replace(WORDS, ' '); } while (t !== p);
  t = t.replace(/\(\s*\)|[€|•·*>›»«<=_~"]+|\.{2,}/g, ' ').replace(/(^|\s)[\d.,:;/%()+\-]+(?=\s|$)/g, ' ').replace(/\s+/g, ' ').replace(/^[\s,.:;\-]+|[\s,.:;\-]+$/g, '').trim();
  return (t.match(/[a-zäöüß]/gi) || []).length >= 2 && !NOISE.test(t) ? t.slice(0, 40) : '';
}
const cap = (s) => (s === s.toLowerCase() ? s.replace(/(^|[\s-])([a-zäöü])/g, (_, a, b) => a + b.toUpperCase()) : s);
const brandOf = (s0) => { const s = s0.replace(/[|•·"():]|-(?=[A-ZÄÖÜa-zäöü]{4,})/g, ' '), m = findMerchant(s); return m && !/^(real|spar|bar|star|hit|db|bp|ns|jet|action|expert|depot|blau|sky)$/i.test(m.name) ? m : m && new RegExp(`(^|\\s)${m.name}(\\s|$)`).test(s) && /^[A-Z]/.test(m.name) && s.trim().length < 24 ? m : null; };

/* ---------- Ein Vertrag aus mehreren Zeilen ---------- */

const GOOD = [[/rechnungsbetrag|zu zahlen|zahlbetrag|zahlungsbetrag|gesamtbetrag|endbetrag|offener betrag|amount due|total/i, 7], [/abbuch|abgebucht|lastschrift|einziehen|eingezogen|fällig|überweis/i, 5], [/monatlich|mtl\b|pro monat|\/\s*mon|jährlich|pro jahr|beitrag|abschlag|rate\b|grundpreis|paketpreis|miete/i, 4], [/gesamt|summe|betrag|preis/i, 2]];
const BAD = /mwst|ust\.|umsatzsteuer|steuer|netto|anschluss|einmalig|rabatt|gutschrift|guthaben|bisher|statt|ersparnis|versand|kaution|pro (min|sms|gb)|ct\b|vormonat|bereits/i;
const DUE = /fällig|abbuch|abgebucht|zahlbar|zahlen|überweis|einzug|eingezogen|einziehen|lastschrift|nächste|verlänger|renew|next|bis zum|spätestens|jeden|jeweils/i, OLD = /rechnungsdatum|rechnung vom|datum der rechnung|erstellt|zeitraum|vom |geburt|bestellt|kunde seit|abgeschlossen am/i;

function one(lines, today, typed) {
  const all = lines.join('\n'), am = [];
  lines.forEach((l, i) => { for (const a of findAmounts(l, today, typed)) { const ctx = l + ' ' + (findAmounts(l, today).length === 1 && nameFrom(l, today) === '' ? lines[i - 1] || '' : ''); let p = a.cur ? 3 : 0; for (const [re, n] of GOOD) if (re.test(ctx)) p += n; if (BAD.test(l)) p -= 6; am.push({ ...a, p, i }); } });
  if (!am.length) return null;
  am.sort((x, y) => y.p - x.p || y.v - x.v); const best = am[0];
  /* Anbieter: bekannte Marke, dann Firmenzeile, dann erste sinnvolle Zeile */
  const hits = new Map(); lines.forEach((l, i) => { const b = brandOf(l); if (b) { const h = hits.get(b.name) || { n: 0, i }; h.n++; hits.set(b.name, h); } });
  const brand = [...hits].filter(([n]) => !/^(paypal|apple|visa)$/i.test(n) || hits.size === 1).sort((a, b) => b[1].n - a[1].n || a[1].i - b[1].i)[0]?.[0];
  const firm = lines.map((l) => l.match(/([A-ZÄÖÜ0-9][\wäöüÄÖÜß&.+\- ]{1,34}?)\s+(GmbH|AG|SE|KG|e\.\s?V\.|eG|UG|B\.V\.|Ltd|Inc)/)?.[1]).find(Boolean);
  const pay = all.match(/\b(Klarna|Riverty|Ratepay|Scalapay|Paydirekt)\b/i)?.[1];
  let name = brand || (firm && firm.trim()) || (pay && cap(pay.toLowerCase())) || '';
  if (!name) { const own = nameFrom(lines[best.i], today), i = best.i, first = lines.map((l) => (/^(von|from|an|to|betreff):/i.test(l) || DUE.test(l) ? '' : nameFrom(l, today))).find((x) => x); name = own || (typed ? '' : first) || nameFrom(lines[i - 1] || '', today) || first || ''; }
  /* Datum: das mit Hinweis wie „fällig“ gewinnt */
  const ds = []; lines.forEach((l, i) => { for (const d of findDates(l, today, !typed && !DUE.test(l) && !DUE.test(lines[i - 1] || ''))) ds.push({ ...d, i, p: (DUE.test(l) || DUE.test(lines[i - 1] || '') && l.length < 24 ? 5 : 0) - (OLD.test(l) ? 5 : 0) + (d.date >= today ? 2 : 0) + (d.day ? 2 : 0) - (/laufzeit|vertragsende|kündig/i.test(l) ? 6 : 0) }); });
  const parts = +(all.match(/(\d{1,2})\s*(?:monats)?raten\b/i)?.[1] || 0), interval = rhythm(lines[best.i]) || rhythm(all) || null, d = ds.filter((x) => x.p > -3).sort((a, b) => b.p - a.p || a.date.localeCompare(b.date))[0];
  let next = d?.date || null, guess = !d; const iv = interval || 'monthly';
  if (next && next < addDays(today, -4)) { guess = true; if (iv === 'once') next = null; else { const a = +next.slice(8); for (let k = 0; next < today && k < 400; k++) next = nextDate(next, iv, a); } }
  const nt = all.match(/kündigungsfrist[^\d]{0,24}(\d{1,2})\s*(tag|woche|monat)/i) || all.match(/(\d{1,2})\s*(tag|woche|monat)\w*\s+(?:vor (?:ablauf|ende)|kündigungsfrist)/i);
  const te = lines.map((l) => (/laufzeit bis|vertragsende|endet am|läuft bis|laufzeitende/i.test(l) ? findDates(l, today)[0]?.date : null)).find(Boolean) || null;
  return { provider: cap(name), amount: best.v, interval: iv, nextPayment: next, day: d?.day || null, guessDate: guess, guessInterval: !interval, noticeValue: nt ? +nt[1] : null, noticeUnit: nt ? { tag: 'days', woche: 'weeks', monat: 'months' }[nt[2].toLowerCase()] : 'months', termEnd: te, ...(parts > 1 && parts < 73 && iv !== 'once' ? { parts } : {}) };
}

const isSub = (n) => [...SUB_BRANDS].some((b) => normKey(b) === normKey(n));

/* ---------- Hauptfunktion ---------- */

/* Termin der letzten Rate */
export function lastPart(next, interval, parts, day) { let d = next; for (let k = 1; d && k < parts; k++) d = nextDate(d, interval, day || +next.slice(8)); return d; }

export function parseContracts(text, today, { typed = false } = {}) {
  let lines = clean(text).split(/\n+/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return [];
  let res = [];
  if (typed) {
    lines = lines.flatMap((l) => l.split(/\s*;\s*/)).filter(Boolean);
    /* „Netflix 13,99 am 12., Handy 20 € am 15.“: Komma trennt, wenn beide Teile Name und Betrag haben */
    lines = lines.flatMap((l) => { const p = l.split(/,(?=\s)|\s+und\s+(?=[^\d])/); return p.length > 1 && p.every((x) => findAmounts(x, today, true).length && nameFrom(x, today)) ? p : [l]; });
    const has = lines.filter((l) => findAmounts(l, today, true).length);
    res = has.length >= 2 && has.filter((l) => nameFrom(l, today) || brandOf(l)).length >= 2 ? lines.filter((l) => findAmounts(l, today, true).length).map((l) => one([l], today, true)) : [one(lines, today, true)];
    for (const r of res) if (r?.guessInterval && !r.parts && !isSub(r.provider)) { const l = lines.find((x) => normKey(x).includes(normKey(r.provider))) || lines.join(' '); if (/schulden|geliehen|strafzettel|bußgeld|mahnung|nachzahlung|zahnarzt|reparatur|rechnung/i.test(l) || (/\bbis\b/i.test(l) && r.nextPayment && !r.day)) r.interval = 'once'; }
  } else {
    lines = lines.filter((l, i) => !(i < 3 && /^\W*\d{1,2}[:.]\d{2}\b/.test(l) && l.length < 26 && !/€/.test(l)));
    const info = lines.map((l) => ({ l, b: brandOf(l), a: findAmounts(l, today).filter((x) => x.cur || /[.,]\d{2}$/.test(x.raw.trim())) }));
    const invoice = /rechnungsnummer|rechnungsbetrag|rechnungs-nr|rechnungsnr|kundennummer|vertragsnummer|zu zahlen|gesamtbetrag|zahlbetrag/i.test(lines.join(' ')), priced = info.filter((x) => x.a.length && !BAD.test(x.l) && !/^(gesamt|summe|insgesamt|total)/i.test(x.l));
    const brands = new Set(info.filter((x) => x.b).map((x) => x.b.name)), timed = info.filter((x) => findDates(x.l, today).length || rhythm(x.l)).length, plain = info.filter((x) => !x.a.length && !findDates(x.l, today).length && !rhythm(x.l) && nameFrom(x.l, today)).length;
    if (!invoice && priced.length >= 2 && (brands.size >= 2 || priced.filter((x) => nameFrom(x.l, today)).length >= 2 || priced.length >= 3 || (timed >= 2 && plain >= 2))) {
      /* Liste: Jeder Block beginnt mit einem Namen und enthält genau einen Betrag */
      let cur = null, day = ''; const blocks = [], dateOnly = (x) => !x.a.length && !x.b && !rhythm(x.l) && !DUE.test(x.l) && findDates(x.l, today, true).length === 1 && !nameFrom(x.l, today);
      /* Umsatzlisten: Das Datum steht als Überschrift über den Beträgen */
      const heads = info.findIndex(dateOnly), above = heads >= 0 && heads < info.findIndex((x) => x.a.length) && heads < info.findIndex((x) => x.b || x.a.length);
      const start = (i) => { cur = { lines: above && day ? [day] : [], a: false, i }; blocks.push(cur); };
      info.forEach((x, i) => {
        if (above && dateOnly(x)) { day = x.l; if (cur && !cur.a) blocks.pop(); cur = null; return; }
        const nm = x.b?.name || nameFrom(x.l, today), only = !x.a.length && !findDates(x.l, today).length && !rhythm(x.l);
        const isHead = x.b ? true : nm && (x.a.length || only);
        if (!cur || (cur.a && isHead) || (cur.a && x.a.length) || (x.b && cur.brand && cur.brand !== x.b.name)) start(i);
        cur.lines.push(x.l); if (x.a.length) cur.a = true; if (x.b) cur.brand = x.b.name;
      });
      res = blocks.filter((b) => b.a && !/^(gesamt|summe|insgesamt|total)/i.test(b.lines[b.lines.length - 1])).map((b) => {
        const r = one(b.lines, today, false); if (r && !b.brand) { const first = b.lines.map((l) => nameFrom(l, today)).find(Boolean); if (first) r.provider = cap(first); } return r;
      });
    } else {
      res = [one(lines, today, false)];
      /* Einzelne Rechnung ohne Rhythmus und ohne bekannten Abo-Anbieter ist eher einmalig */
      const r = res[0]; if (r && r.guessInterval && /rechnung|mahnung|zahlungserinnerung|überweisen|zahlbar bis|ihren einkauf|bestellung/i.test(lines.join(' ')) && !isSub(r.provider)) { r.interval = 'once'; if (r.nextPayment && r.nextPayment < today && !r.day) r.guessDate = false; }
    }
  }
  const out = [];
  for (const r of res) if (r && (r.provider || res.length === 1) && !out.some((o) => o.amount === r.amount && sameName(o.provider, r.provider))) out.push(r);
  return out;
}
