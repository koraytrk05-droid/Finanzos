/* Finanzos – Hilfsfunktionen: Geld, Datum, Text.
   Beträge werden überall als ganze Cent gespeichert, damit keine Rundungsfehler entstehen. */

export const uid = () =>
  (globalThis.crypto && crypto.randomUUID)
    ? crypto.randomUUID()
    : Date.now().toString(36) + Math.random().toString(36).slice(2, 12);

/* ---------- Text ---------- */

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

/* Vergleichsschlüssel: "REWE Markt GmbH 123" -> "rewemarkt" */
export function normKey(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\b(gmbh|ag|se|kg|co|inc|ltd|bv|ug|ev|ohg|deutschland|europe|sagt danke)\b/g, ' ')
    .replace(/[^a-z0-9+&]/g, '')
    .replace(/(\D{3,})\d+$/, '$1');
}

export function sameName(a, b) {
  const x = normKey(a), y = normKey(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const [s, l] = x.length < y.length ? [x, y] : [y, x];
  return s.length >= 4 && l.startsWith(s);
}

/* ---------- Geld ---------- */

let hidden = false;
export const setHidden = (v) => { hidden = !!v; };
export const isHidden = () => hidden;

const nf2 = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nf0 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });
const NB = '\u00a0', MINUS = '\u2212';

/* 123456 -> "1.234,56 €" */
export function eur(cents, { sign = false, round = false, show = false } = {}) {
  if (hidden && !show) return '•••••' + NB + '€';
  const v = Math.round(cents || 0);
  const abs = Math.abs(v) / 100;
  const body = (round ? nf0.format(Math.round(abs)) : nf2.format(abs)) + NB + '€';
  const zero = round ? Math.round(abs) === 0 : v === 0;
  if (v < 0 && !zero) return MINUS + body;
  return (sign && !zero ? '+' : '') + body;
}

/* Große Zahl mit kleiner gesetzten Cent */
export function eurBig(cents) {
  if (hidden) return `<span class="num">•••••</span><span class="cents">${NB}€</span>`;
  const [whole, dec] = nf2.format(Math.abs(cents || 0) / 100).split(',');
  return `<span class="num">${cents < 0 ? MINUS : ''}${whole}</span><span class="cents">,${dec}${NB}€</span>`;
}

export function eurAxis(cents) {
  if (hidden) return '•';
  const v = cents / 100, a = Math.abs(v), m = v < 0 ? MINUS : '';
  if (a >= 1e6) return m + nf2.format(a / 1e6).replace(/,?0+$/, '') + NB + 'Mio.';
  if (a >= 10000) return m + nf0.format(a / 1000) + NB + 'Tsd.';
  return m + nf0.format(a);
}

export const pct = (x, digits = 0) =>
  x == null || !isFinite(x) ? '–'
    : (x < 0 ? MINUS : '') + new Intl.NumberFormat('de-DE', { maximumFractionDigits: digits }).format(Math.abs(x * 100)) + NB + '%';

/* "1.234,56" | "1234.56" | "35" | "-12,5" -> Cent, sonst null */
export function parseAmount(input) {
  let s = String(input ?? '').replace(/[€\s\u00a0]|eur(o)?/gi, '').replace(MINUS, '-');
  if (!s) return null;
  let neg = false;
  if (/^[-+]/.test(s)) { neg = s[0] === '-'; s = s.slice(1); }
  if (!/^\d[\d.,]*$|^[.,]\d+$/.test(s)) return null;
  const c = s.lastIndexOf(','), d = s.lastIndexOf('.');
  if (c >= 0 && d >= 0) s = c > d ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (c >= 0) { if (s.indexOf(',') !== c) return null; s = s.replace(',', '.'); }
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  else if (d >= 0 && s.indexOf('.') !== d) return null;
  const n = Math.round(parseFloat(s) * 100);
  if (!isFinite(n) || Math.abs(n) > 1e12) return null;
  return neg ? -n : n;
}

/* Cent -> Text für Eingabefelder */
export const amountInput = (cents) =>
  cents == null ? '' : (Math.abs(cents) / 100).toFixed(cents % 100 ? 2 : 0).replace('.', ',');

/* ---------- Datum (immer als Text JJJJ-MM-TT, unabhängig von Zeitzonen) ---------- */

const p2 = (n) => String(n).padStart(2, '0');
export const iso = (y, m, d) => `${y}-${p2(m)}-${p2(d)}`;
export function todayISO(now = new Date()) { return iso(now.getFullYear(), now.getMonth() + 1, now.getDate()); }
export const ymd = (s) => s.split('-').map(Number);
const utc = (s) => { const [y, m, d] = ymd(s); return Date.UTC(y, m - 1, d); };
export const dim = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
export function addDays(s, n) {
  const t = new Date(utc(s) + n * 864e5);
  return iso(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}
export const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
export function addMonths(s, n, anchor) {
  const [y, m, d] = ymd(s);
  const t = y * 12 + (m - 1) + n, ny = Math.floor(t / 12), nm = (t % 12) + 1;
  return iso(ny, nm, Math.min(anchor || d, dim(ny, nm)));
}
export const ymOf = (s) => s.slice(0, 7);
export const ymAdd = (ym, n) => addMonths(ym + '-01', n).slice(0, 7);
export const monthStart = (ym) => ym + '-01';
export function monthEnd(ym) { const [y, m] = ymd(ym + '-01'); return iso(y, m, dim(y, m)); }
export const weekday = (s) => (new Date(utc(s)).getUTCDay() + 6) % 7; // 0 = Montag
export function isDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = ymd(s);
  return m >= 1 && m <= 12 && d >= 1 && d <= dim(y, m);
}

export const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
export const MON = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
export const DAYS = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];

export const monthName = (ym, year = true) => { const [y, m] = ymd(ym + '-01'); return MONTHS[m - 1] + (year ? ' ' + y : ''); };
export const monthShort = (ym) => MON[+ym.slice(5, 7) - 1];
export function dateLong(s) { const [y, m, d] = ymd(s); return `${d}. ${MONTHS[m - 1]} ${y}`; }
/* Das Jahr steht nur dabei, wenn es sonst missverständlich wäre */
export function dateShort(s, today) {
  const [y, m, d] = ymd(s), near = today && (y === +today.slice(0, 4) || Math.abs(daysBetween(today, s)) <= 120);
  return `${d}.${NB}${MON[m - 1]}${near ? '' : NB + y}`;
}
export function dayLabel(s, today) {
  const n = daysBetween(s, today);
  if (n === 0) return 'Heute';
  if (n === 1) return 'Gestern';
  if (n === -1) return 'Morgen';
  return `${DAYS[weekday(s)]}, ${dateShort(s, today)}`;
}
export function inDays(s, today) {
  const n = daysBetween(today, s);
  if (n === 0) return 'heute';
  if (n === 1) return 'morgen';
  if (n === -1) return 'seit gestern fällig';
  if (n < 0) return `seit ${-n} Tagen fällig`;
  return `in ${n} Tagen`;
}

/* ---------- Statistik ---------- */

export const sum = (arr, f = (x) => x) => arr.reduce((s, x) => s + f(x), 0);
export function median(arr) {
  if (!arr.length) return 0;
  const a = [...arr].sort((x, y) => x - y), i = a.length >> 1;
  return a.length % 2 ? a[i] : (a[i - 1] + a[i]) / 2;
}
export function groupBy(arr, f) {
  const m = new Map();
  for (const x of arr) { const k = f(x); (m.get(k) || m.set(k, []).get(k)).push(x); }
  return m;
}
export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
