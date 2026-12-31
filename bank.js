/* Finanzos – Kontoauszüge lesen. Alles passiert auf diesem Gerät, die Datei wird nirgends hochgeladen.
   Versteht CSV-Dateien der meisten Banken (Sparkasse, Revolut, N26, ING, DKB, Volksbank, Commerzbank, PayPal …) und CAMT-XML.

   Für eine spätere direkte Verbindung: Eine Quelle muss nur dasselbe liefern wie parseStatement(), also
   { bank, rows: [{ date, amount (Cent, minus = Ausgabe), name, note, kind, balance }], skipped, balance }.
   planImport() prüft dann auf Doppelte und ordnet alles zu. Zugangsschlüssel gehören nie in diese Dateien, sie sind öffentlich. */

import { effect } from './engine.js';
import { findMerchant } from './parser.js';
import { addDays, daysBetween, iso, isDate, normKey, parseAmount, sameName, uid } from './util.js';
import { matchContract } from './engine.js';

/* ---------- Datei lesen ---------- */

export function decode(buf) {
  const u8 = new Uint8Array(buf);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(u8).replace(/^\ufeff/, ''); } catch { return new TextDecoder('windows-1252').decode(u8); }
}

export function csvRows(text) {
  const head = text.split(/\r?\n/).slice(0, 25).join('\n');
  const sep = [';', ',', '\t'].map((s) => [s, head.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === sep) { row.push(cell.trim()); cell = ''; }
    else if (c === '\n') { row.push(cell.trim()); cell = ''; if (row.some(Boolean)) rows.push(row); row = []; }
    else if (c !== '\r') cell += c;
  }
  row.push(cell.trim()); if (row.some(Boolean)) rows.push(row);
  return rows;
}

const COL = {
  date: ['buchungstag', 'buchungsdatum', 'completed date', 'abschlussdatum', 'datum des abschlusses', 'booking date', 'datum', 'date', 'buchung', 'started date', 'boekdatum'],
  start: ['started date', 'startdatum', 'datum des beginns'],
  name: ['beguenstigter/zahlungspflichtiger', 'name zahlungsbeteiligter', 'auftraggeber/empfänger', 'auftraggeber/empfaenger', 'begünstigter / auftraggeber', 'partner name', 'payee', 'zahlungsempfänger*in', 'empfänger', 'empfaenger', 'naam / omschrijving', 'naam tegenpartij', 'name', 'description', 'beschreibung', 'umsatzbeschreibung', 'transaktionsbeschreibung'],
  payer: ['zahlungspflichtige*r'],
  purpose: ['verwendungszweck', 'payment reference', 'buchungstext', 'mededelingen', 'omschrijving-1', 'betreff', 'hinweis', 'reference', 'info'],
  kind: ['buchungstext', 'umsatzart', 'type', 'art', 'typ', 'transaction type', 'umsatztyp', 'mutatiesoort'],
  amount: ['betrag', 'amount', 'betrag (€)', 'betrag (eur)', 'amount (eur)', 'umsatz', 'netto', 'bedrag', 'bedrag (eur)', 'umsatz in eur', 'betrag in eur'],
  debit: ['soll', 'belastung', 'ausgang', 'paid out'], credit: ['haben', 'gutschrift', 'eingang', 'paid in'],
  sign: ['af bij', 'soll/haben'], fee: ['fee', 'gebühr', 'gebuehr'],
  currency: ['währung', 'waehrung', 'currency'], state: ['state', 'status', 'info'], balance: ['balance', 'saldo', 'kontostand', 'saldo nach buchung', 'saldo na mutatie'],
  product: ['product', 'produkt'],
};
const clean = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();

function findHeader(rows) {
  for (let i = 0; i < Math.min(rows.length, 25); i++) {
    const h = rows[i].map(clean), at = (k) => { for (const n of COL[k]) { const j = h.indexOf(n); if (j >= 0) return j; } return -1; };
    const m = Object.fromEntries(Object.keys(COL).map((k) => [k, at(k)]));
    if (m.date >= 0 && (m.amount >= 0 || m.debit >= 0) && rows[i].length >= 3) return { i, m, h };
  }
  return null;
}

export function readDate(s) {
  s = String(s || '').trim();
  if (/^\d{5}(\.\d+)?$/.test(s) && +s > 36000 && +s < 73000) return addDays('1899-12-30', Math.floor(+s)); // Excel zählt Tage
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return isDate(m[0]) ? m[0] : null;
  m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})/); if (m) { const y = +m[3] < 100 ? 2000 + +m[3] : +m[3], d = iso(y, +m[2], +m[1]); return isDate(d) ? d : null; }
  m = s.match(/^(\d{4})(\d{2})(\d{2})$/); if (m) { const d = `${m[1]}-${m[2]}-${m[3]}`; return isDate(d) ? d : null; }
  return null;
}

const BANKS = [
  ['Sparkasse', (h) => h.includes('auftragskonto') && h.some((x) => x.startsWith('beguenstigter'))], ['Revolut', (h) => (h.includes('started date') || h.includes('datum des beginns') || h.includes('startdatum')) && (h.includes('state') || h.includes('status'))],
  ['N26', (h) => h.includes('partner name') || (h.includes('payee') && h.includes('payment reference'))], ['DKB', (h) => h.some((x) => x.startsWith('zahlungsempfänger*'))],
  ['Volksbank', (h) => h.includes('name zahlungsbeteiligter')], ['ING', (h) => h.includes('auftraggeber/empfänger') && h.includes('saldo')], ['ING', (h) => h.includes('af bij')], ['PayPal', (h) => h.includes('netto') && h.includes('uhrzeit')], ['Commerzbank', (h) => h.includes('umsatzart') && h.includes('iban kontoinhaber')],
];

/* Datei jeder unterstützten Art -> Umsätze */
export async function readFile(buf) {
  const u = new Uint8Array(buf);
  return u[0] === 0x50 && u[1] === 0x4b ? fromRows(await xlsxRows(u)) : parseStatement(decode(buf));
}

/* Excel-Datei (.xlsx) öffnen: ein ZIP mit XML darin. Gelesen wird das erste Tabellenblatt. */
async function xlsxRows(u) {
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength), files = new Map(), bad = () => new Error('Diese Excel-Datei lässt sich nicht lesen. Exportiere sie als CSV.');
  let e = u.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0 || !globalThis.DecompressionStream) throw bad();
  let p = dv.getUint32(e + 16, true); const n = dv.getUint16(e + 10, true), td = new TextDecoder();
  for (let i = 0; i < n && dv.getUint32(p, true) === 0x02014b50; i++) { const nl = dv.getUint16(p + 28, true), name = td.decode(u.subarray(p + 46, p + 46 + nl)); files.set(name, { how: dv.getUint16(p + 10, true), size: dv.getUint32(p + 20, true), at: dv.getUint32(p + 42, true) }); p += 46 + nl + dv.getUint16(p + 30, true) + dv.getUint16(p + 32, true); }
  const text = async (name) => { const f = files.get(name); if (!f) return ''; const s = f.at + 30 + dv.getUint16(f.at + 26, true) + dv.getUint16(f.at + 28, true), d = u.subarray(s, s + f.size); return f.how === 0 ? td.decode(d) : new Response(new Blob([d]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text(); };
  const un = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, c) => String.fromCodePoint(+c)).replace(/&amp;/g, '&'), ts = (s) => un([...s.matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g)].map((m) => m[1]).join(''));
  const shared = [...(await text('xl/sharedStrings.xml')).matchAll(/<(?:\w+:)?si>([\s\S]*?)<\/(?:\w+:)?si>/g)].map((m) => ts(m[1]));
  const sheet = [...files.keys()].filter((k) => /^xl\/worksheets\/[^/]+\.xml$/.test(k)).sort((a, b) => a.length - b.length || a.localeCompare(b))[0]; if (!sheet) throw bad();
  return [...(await text(sheet)).matchAll(/<(?:\w+:)?row[^>]*>([\s\S]*?)<\/(?:\w+:)?row>/g)].map((r) => {
    const out = [];
    for (const c of r[1].matchAll(/<(?:\w+:)?c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
      const ref = c[1].match(/r="([A-Z]+)/)?.[1], i = ref ? [...ref].reduce((a, x) => a * 26 + x.charCodeAt(0) - 64, 0) - 1 : out.length, t = c[1].match(/\bt="(\w+)"/)?.[1], b = c[2] || '', v = b.match(/<(?:\w+:)?v>([\s\S]*?)<\/(?:\w+:)?v>/)?.[1] ?? '';
      while (out.length < i) out.push(''); out[i] = t === 's' ? shared[+v] ?? '' : t === 'inlineStr' ? ts(b) : /^-?\d+\.\d{3,}$|E-?\d+$/i.test(v) && !/^\d{5}\./.test(v) ? (+v).toFixed(2) : un(v);
    }
    return out;
  }).filter((r) => r.some(Boolean));
}

/* -> { bank, rows: [{ date, amount (Cent, minus = Ausgabe), name, note, kind, balance }], skipped, balance } */
export function parseStatement(text) {
  if (/^\s*<\?xml|^\s*<Document/i.test(text)) return parseCamt(text);
  if (/^%PDF/.test(text)) throw new Error('Das ist eine PDF-Datei. Exportiere den Auszug als CSV (bei Revolut „Excel“).');
  return fromRows(csvRows(text));
}

function fromRows(rows) {
  const H = findHeader(rows);
  if (!H) throw new Error('In dieser Datei finde ich keine Umsätze. Exportiere sie als CSV-Datei, bei der Sparkasse als „CSV-CAMT“.');
  const { m, h } = H, bank = BANKS.find(([, f]) => f(h))?.[0] || 'Bank', out = [], skipped = { currency: 0, pending: 0, unreadable: 0 }, get = (r, k) => (m[k] >= 0 ? r[m[k]] ?? '' : '');
  let last = null;
  for (const r of rows.slice(H.i + 1)) {
    if (r.length < 3) continue;
    const st = clean(get(r, 'state')), cur = get(r, 'currency').toUpperCase();
    if (/vorgemerkt|pending|ausstehend|revert|storniert|zurückgewiesen|declined|failed|abgelehnt/.test(st)) { skipped.pending++; continue; }
    if (cur && /^[A-Z]{3}$/.test(cur) && cur !== 'EUR') { skipped.currency++; continue; }
    const date = readDate(get(r, 'date')) || readDate(get(r, 'start'));
    let amount = m.amount >= 0 ? parseAmount(get(r, 'amount')) : null;
    if (amount == null && (m.debit >= 0 || m.credit >= 0)) { const d = parseAmount(get(r, 'debit')), c = parseAmount(get(r, 'credit')); amount = c ? Math.abs(c) : d ? -Math.abs(d) : null; }
    const sg = clean(get(r, 'sign')); if (amount != null && (sg === 'af' || sg === 's' || sg === 'soll')) amount = -Math.abs(amount);
    if (bank === 'Revolut') { const fee = parseAmount(get(r, 'fee')); if (fee && amount != null) amount -= Math.abs(fee); }
    if (!date || amount == null) { if (r.filter(Boolean).length > 3) skipped.unreadable++; continue; }
    if (!amount) continue;
    const kind = get(r, 'kind'); let name = get(r, 'name'); if (m.payer >= 0 && amount > 0) name = get(r, 'payer') || name;
    const note = get(r, 'purpose') === name ? '' : get(r, 'purpose'), balance = m.balance >= 0 ? parseAmount(get(r, 'balance')) : null;
    out.push({ date, amount, name: name || note || kind || 'Umsatz', note, kind, balance, product: get(r, 'product') });
    if (balance != null) last = { date, balance, i: out.length - 1 };
  }
  if (!out.length) throw new Error('Die Datei enthält keine gebuchten Umsätze in Euro.');
  /* Neuester Kontostand: Manche Banken sortieren absteigend */
  let balance = null;
  if (last) { const asc = out[0].date <= out[out.length - 1].date, l = asc ? [...out].reverse() : out, f = l.find((x) => x.balance != null); balance = f ? { date: f.date, amount: f.balance } : null; }
  return { bank, rows: out, skipped, balance };
}

function parseCamt(text) {
  const tag = (s, t) => { const m = s.match(new RegExp(`<(?:\\w+:)?${t}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${t}>`)); return m ? m[1] : ''; };
  const un = (s) => s.replace(/<[^>]+>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  const rows = [], skipped = { currency: 0, pending: 0, unreadable: 0 };
  for (const m of text.matchAll(/<(?:\w+:)?Ntry>([\s\S]*?)<\/(?:\w+:)?Ntry>/g)) {
    const e = m[1], a = e.match(/<(?:\w+:)?Amt Ccy="(\w+)"[^>]*>([\d.]+)</); if (!a) continue;
    if (a[1] !== 'EUR') { skipped.currency++; continue; }
    if (/PDNG/.test(tag(e, 'Sts'))) { skipped.pending++; continue; }
    const out = /DBIT/.test(tag(e, 'CdtDbtInd')), date = readDate(un(tag(e, 'BookgDt'))), v = Math.round(parseFloat(a[2]) * 100); if (!date || !v) { skipped.unreadable++; continue; }
    const party = tag(tag(e, 'RltdPties'), out ? 'Cdtr' : 'Dbtr'), note = un([...e.matchAll(/<(?:\w+:)?Ustrd>([\s\S]*?)<\/(?:\w+:)?Ustrd>/g)].map((x) => x[1]).join(' '));
    rows.push({ date, amount: out ? -v : v, name: un(tag(party, 'Nm')) || note || 'Umsatz', note, kind: un(tag(e, 'AddtlNtryInf')), balance: null });
  }
  if (!rows.length) throw new Error('Diese XML-Datei enthält keine gebuchten Umsätze in Euro.');
  return { bank: 'Bank', rows, skipped, balance: null };
}

/* ---------- Umsatz verstehen ---------- */

const tidy = (s) => { const t = s.replace(/\/\/.*$/, '').replace(/\b(sagt danke|danke|gmbh|co|kg|ag|se|mbh|ohg|e\.?k\.?|filiale?|fil\.?)\b\.?/gi, ' ').replace(/[*#]+/g, ' ').replace(/\b\d{3,}\b/g, ' ').replace(/[\s.,&/-]+$/g, '').replace(/\s+/g, ' ').trim() || s.trim(); return (t === t.toUpperCase() ? t.toLowerCase().replace(/(^|[\s\-/(])([a-zäöü])/g, (_, a, b) => a + b.toUpperCase()) : t).slice(0, 60); };
const CASH = /\b(bargeldauszahlung|geldautomat|gaa|ga nr|atm|cash withdrawal|abhebung|geldausgabe|cash at|barauszahlung|geldopname)\b/i;
const OWN = /\b(top-?up|aufladung|umbuchung|übertrag|uebertrag|eigene|own account|to pocket|geld hinzugefügt|sparrate)\b/i;

export function understand(r) {
  let who = r.name;
  const pp = /paypal/i.test(r.name) && r.note.match(/(?:einkauf bei|ihr einkauf bei)\s+([^,/]+)/i); if (pp) who = pp[1];
  const text = `${r.name} ${r.note} ${r.kind}`, hit = findMerchant(tidy(who)) || findMerchant(who.replace(/[^\wäöüß&+.'’\- ]/gi, ' ')) || (pp ? null : /paypal|landesbank|kartenzahlung|visa|mastercard/i.test(r.name) ? findMerchant(r.note.replace(/[/*]/g, ' ')) : null);
  /* Namen, die auch Personen oder Firmen tragen, nur bei genauer Übereinstimmung */
  const t = tidy(who), vague = hit && /^(müller|real|spar|blau|sky|globus|hit|expert|gravis|depot|poco|action|bolt|tier|jet|star)/i.test(hit.name) && normKey(t) !== normKey(hit.name) && !/drogerie|markt|filiale/i.test(who);
  return { merchant: hit && !vague && !(r.amount > 0 && normKey(t) !== normKey(hit.name)) ? hit.name : t, cash: r.amount < 0 && CASH.test(text), own: OWN.test(text) };
}

const hash = (s) => { let a = 0x811c9dc5, b = 0x1b873593; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = Math.imul(b ^ c, 2246822519); } return (a >>> 0).toString(36) + (b >>> 0).toString(36); };

/* Plan für die Übernahme: nichts wird gespeichert, bevor du zustimmst */
export function planImport(S, parsed, accountId, guess, now = Date.now()) {
  const seen = new Set(S.transactions.flatMap((t) => [t.externalId, t.externalId2]).filter(Boolean)), used = new Set(), count = new Map(), items = [];
  const cash = S.accounts.find((a) => a.type === 'bar' && !a.archived && a.id !== accountId);
  const mine = S.transactions.filter((t) => !t.externalId && effect(t, accountId) !== 0 && t.type !== 'adjust');
  const others = S.transactions.filter((t) => (t.type === 'income' || t.type === 'expense') && t.accountId !== accountId && !t.contractId && !t.recurringId);
  for (const r of parsed.rows) {
    const k = `${r.date}|${r.amount}|${normKey(r.name)}|${normKey(r.note)}`, n = (count.get(k) || 0) + 1; count.set(k, n);
    const ext = `bank:${accountId}:${hash(k)}:${n}`, u = understand(r), type = r.amount < 0 ? 'expense' : 'income', amount = Math.abs(r.amount);
    if (seen.has(ext)) { items.push({ kind: 'known', r }); continue; }
    /* schon von Hand eingetragen? */
    const near = mine.filter((t) => !used.has(t.id) && effect(t, accountId) === r.amount && Math.abs(daysBetween(t.date, r.date)) <= 4)
      .sort((a, b) => sameName(b.merchant, u.merchant) - sameName(a.merchant, u.merchant) || Math.abs(daysBetween(a.date, r.date)) - Math.abs(daysBetween(b.date, r.date)))[0];
    if (near) { used.add(near.id); items.push({ kind: 'link', r, tx: { ...near, externalId: ext, updatedAt: now } }); continue; }
    const base = { id: uid(), amount, date: r.date, note: r.note.slice(0, 200), contractId: null, recurringId: null, source: 'bank', externalId: ext, createdAt: now, updatedAt: now };
    if (u.cash && cash) { items.push({ kind: 'cash', r, tx: { ...base, type: 'transfer', accountId, toAccountId: cash.id, merchant: 'Abhebung', categoryId: null } }); continue; }
    /* Gegenstück auf einem anderen eigenen Konto? */
    const pair = others.find((t) => !used.has(t.id) && t.type !== type && t.amount === amount && Math.abs(daysBetween(t.date, r.date)) <= 3 && (u.own || OWN.test(`${t.merchant} ${t.note}`) || S.accounts.some((a) => a.id !== accountId && sameName(a.name, r.name))));
    if (pair) { used.add(pair.id); const from = type === 'expense' ? accountId : pair.accountId, to = type === 'expense' ? pair.accountId : accountId; items.push({ kind: 'move', r, tx: { ...pair, type: 'transfer', accountId: from, toAccountId: to, merchant: '', categoryId: null, externalId: pair.externalId || ext, externalId2: ext, updatedAt: now } }); continue; }
    const t = { ...base, type, accountId, toAccountId: null, merchant: u.merchant, categoryId: guess(u.merchant, type) };
    t.contractId = matchContract(S, t)?.id || null;
    items.push({ kind: 'new', r, tx: t });
  }
  const of = (k) => items.filter((i) => i.kind === k);
  const dates = parsed.rows.map((r) => r.date).sort();
  return { items, neu: of('new'), link: of('link'), cash: of('cash'), move: of('move'), known: of('known'), from: dates[0], to: dates[dates.length - 1] };
}
