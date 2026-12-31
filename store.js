/* Finanzos – Datenhaltung der App: laden, ändern, sichern, wiederherstellen. */

import * as db from './db.js';
import { ACCOUNT_TYPES, CONTRACT_STATUS, DEFAULT_CATEGORIES, INTERVALS } from './data.js';
import { dueBookings } from './engine.js';
import { createLock } from './lock.js';
import { moveOps, takeOldOps } from './umzug.js';
import { isDate, setHidden, todayISO, uid } from './util.js';

export const APP_VERSION = '3.0.0';
const FORMAT = 1;

export let S = { accounts: [], transactions: [], categories: [], contracts: [], recurring: [], budgets: [], goals: [], settings: {} };
const listeners = new Set();
export const onChange = (f) => listeners.add(f);
const emit = () => listeners.forEach((f) => f(S));

export async function init() {
  S = await db.loadAll();
  if (!S.categories.length) {
    const ops = DEFAULT_CATEGORIES.map((c) => ({ store: 'categories', put: { ...c } }));
    await db.batch(ops);
    S.categories = ops.map((o) => o.put);
  }
  sortAll();
  setHidden(S.settings.hideAmounts);
}

function sortAll() {
  S.categories.sort((a, b) => a.order - b.order);
  S.accounts.sort((a, b) => a.order - b.order);
}

/* Erst speichern, dann anzeigen: Schlägt das Speichern fehl, bleibt der alte Stand sichtbar. */
export async function commit(ops, { silent = false } = {}) {
  if (!ops.length) return;
  await db.batch(ops);
  const next = { ...S }, maps = new Map();
  for (const o of ops) {
    if (o.store === 'snapshots') continue;
    if (o.store === 'settings') {
      next.settings = { ...next.settings };
      if ('del' in o) delete next.settings[o.del]; else next.settings[o.put.key] = o.put.value;
      continue;
    }
    if (!maps.has(o.store)) maps.set(o.store, new Map(S[o.store].map((x) => [x.id, x])));
    const m = maps.get(o.store);
    if (o.clear) m.clear(); else if ('del' in o) m.delete(o.del); else m.set(o.put.id, o.put);
  }
  for (const [store, m] of maps) next[store] = [...m.values()];
  S = next;
  sortAll();
  if (!silent) emit();
}

export const put = (store, value) => ({ store, put: value });
export const del = (store, id) => ({ store, del: id });
export const setting = (key, value) => ({ store: 'settings', put: { key, value } });

export async function setSetting(key, value) {
  if (key === 'hideAmounts') setHidden(value);
  await commit([setting(key, value)]);
}

/* Fällige automatische Zahlungen eintragen. Gibt die neuen Buchungen zurück. */
export async function processDue(today = todayISO()) {
  const d = dueBookings(S, today);
  await commit([...d.txs.map((t) => put('transactions', t)), ...d.contracts.map((c) => put('contracts', c)), ...d.recurring.map((r) => put('recurring', r))]);
  return d.txs;
}

/* Daten aus Version 1 und 2 auf „nur Bargeld und Verträge“ umstellen. Vorher entsteht ein Sicherungspunkt. */
export async function upgrade(today = todayISO(), keep = true) {
  const ops = moveOps(S, today); if (!ops.length) return false;
  if (keep) await snapshot('Vor Version 3');
  await commit(ops, { silent: true }); return true;
}
export const takeOld = (today = todayISO()) => commit(takeOldOps(S, today, newTx));

/* ---------- Sicherung ---------- */

export function exportData() {
  const { settings, ...rest } = S;
  return {
    app: 'Finanzos', format: FORMAT, version: APP_VERSION, exportedAt: new Date().toISOString(),
    data: { ...rest, settings: { ...settings } },
  };
}

const enc = new TextEncoder(), dec = new TextDecoder();
function b64(buf) { const a = new Uint8Array(buf); let s = ''; for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000)); return btoa(s); }
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function deriveKey(password, salt, iterations) {
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function backupText(password) {
  const plain = JSON.stringify(exportData(), null, password ? 0 : 1);
  if (!password) return plain;
  if (!globalThis.crypto?.subtle) throw new Error('Verschlüsselung ist nur über eine sichere Verbindung (https) möglich.');
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12)), iterations = 310000;
  const key = await deriveKey(password, salt, iterations);
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(plain));
  return JSON.stringify({ app: 'Finanzos', format: FORMAT, encrypted: true, exportedAt: new Date().toISOString(), iterations, salt: b64(salt), iv: b64(iv), cipher: b64(cipher) });
}

/* Datei lesen. Gibt { needsPassword } oder { backup } zurück. */
export async function readBackup(text, password) {
  let j;
  try { j = JSON.parse(text.replace(/^\ufeff/, '')); } catch { throw new Error('Das ist keine gültige JSON-Datei.'); }
  if (!j || j.app !== 'Finanzos') throw new Error('Diese Datei stammt nicht von Finanzos.');
  if (!(j.format <= FORMAT)) throw new Error('Dieses Backup stammt aus einer neueren Version. Aktualisiere zuerst die App.');
  if (j.encrypted) {
    if (!password) return { needsPassword: true };
    try {
      const key = await deriveKey(password, unb64(j.salt), Math.min(+j.iterations || 0, 2e6) || 1);
      j = JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(j.iv) }, key, unb64(j.cipher))));
    } catch { throw new Error('Das Passwort passt nicht zu diesem Backup.'); }
  }
  return { backup: { exportedAt: j.exportedAt, data: check(j.data) } };
}

/* Jeden Datensatz prüfen, bevor er in die Datenbank darf */
export function check(d) {
  if (!d || typeof d !== 'object') throw new Error('Das Backup enthält keine Daten.');
  for (const s of db.STORES) if (!Array.isArray(d[s])) throw new Error(`Im Backup fehlt der Bereich „${s}“. Die Datei ist unvollständig.`);
  const bad = (what, x) => { throw new Error(`Das Backup ist beschädigt: ${what} ist ungültig${x?.id ? ` (Eintrag ${String(x.id).slice(0, 12)})` : ''}. Es wurde nichts geändert.`); };
  const int = Number.isInteger, str = (v) => typeof v === 'string';
  for (const s of db.STORES) { const ids = new Set(); for (const x of d[s]) { if (!x || !str(x.id) || !x.id || ids.has(x.id)) bad('eine Kennung', x); ids.add(x.id); } }
  const acc = new Set(d.accounts.map((a) => a.id)), cat = new Set(d.categories.map((c) => c.id));
  for (const a of d.accounts) if (!str(a.name) || !ACCOUNT_TYPES[a.type] || !int(a.opening) || !isDate(a.openingDate)) bad('ein Konto', a);
  for (const c of d.categories) if (!str(c.name) || !['expense', 'income'].includes(c.kind)) bad('eine Kategorie', c);
  for (const t of d.transactions) {
    if (!['expense', 'income', 'transfer', 'adjust'].includes(t.type) || !int(t.amount) || (t.type !== 'adjust' && t.amount <= 0) || !isDate(t.date)) bad('eine Buchung', t);
    if (!acc.has(t.accountId) || (t.type === 'transfer' && !acc.has(t.toAccountId))) bad('die Kontozuordnung einer Buchung', t);
  }
  for (const c of d.contracts) if (!str(c.provider) || !int(c.amount) || !INTERVALS[c.interval] || !CONTRACT_STATUS[c.status] || (c.nextPayment && !isDate(c.nextPayment))) bad('ein Vertrag', c);
  for (const r of d.recurring) if (!int(r.amount) || !INTERVALS[r.interval] || !isDate(r.nextDate) || !acc.has(r.accountId)) bad('eine wiederkehrende Buchung', r);
  for (const b of d.budgets) if (!int(b.amount) || (b.id !== 'total' && !cat.has(b.id))) bad('ein Budget', b);
  for (const g of d.goals) if (!str(g.name) || !int(g.target) || (g.deposits && !g.deposits.every((x) => int(x.amount) && isDate(x.date)))) bad('ein Sparziel', g);
  return { ...d, settings: d.settings && typeof d.settings === 'object' ? d.settings : {} };
}

/* mode 'replace' = alles ersetzen, 'merge' = Fehlendes ergänzen, bei gleicher Kennung gewinnt der neuere Eintrag */
export async function restore(data, mode) {
  await snapshot(mode === 'replace' ? 'Vor Wiederherstellung' : 'Vor Zusammenführen');
  const ops = [];
  if (mode === 'replace') {
    for (const s of db.STORES) { ops.push({ store: s, clear: true }); for (const x of data[s]) ops.push(put(s, x)); }
    for (const k of Object.keys(S.settings)) ops.push(del('settings', k));
    for (const [k, v] of Object.entries(data.settings)) ops.push(setting(k, v));
  } else {
    for (const s of db.STORES) {
      const mine = new Map(S[s].map((x) => [x.id, x]));
      for (const x of data[s]) { const m = mine.get(x.id); if (!m || (x.updatedAt || 0) > (m.updatedAt || 0)) ops.push(put(s, x)); }
    }
  }
  await commit(ops, { silent: true });
  setHidden(S.settings.hideAmounts);
  emit();
  return ops.filter((o) => o.put && o.store !== 'settings').length;
}

const hasData = () => S.accounts.length + S.transactions.length > 0;

export async function snapshot(reason) {
  if (!hasData()) return;
  const all = await db.getSnapshots();
  const ops = [put('snapshots', { id: new Date().toISOString(), reason, count: S.transactions.length, accounts: S.accounts.length, data: exportData().data })];
  for (const old of all.slice(4)) ops.push(del('snapshots', old.id));
  await db.batch(ops);
}
export async function dailySnapshot(today = todayISO()) {
  if (!hasData()) return;
  const all = await db.getSnapshots();
  if (!all.some((s) => s.reason === 'Automatisch' && todayISO(new Date(s.id)) === today)) await snapshot('Automatisch');
}
export const snapshots = db.getSnapshots;

/* ---------- Schutz ---------- */

const EMPTY = () => ({ accounts: [], transactions: [], categories: [], contracts: [], recurring: [], budgets: [], goals: [], settings: {} });
export const readLock = db.readLock;
export const saveLock = db.saveLock;
/* Sperren: Schlüssel und alle Daten aus dem Arbeitsspeicher der App entfernen */
export function lockNow() { db.setKey(null); S = EMPTY(); }
export const unlockWith = (key) => db.setKey(key);
export async function enableLock(secret, kind) { const { meta, key } = await createLock(secret, kind); await db.rekey(key, meta); return meta; }
export const disableLock = () => db.rekey(null, null);

export async function wipe() {
  db.setKey(null);
  await db.batch([...db.STORES, 'settings', 'snapshots'].map((store) => ({ store, clear: true })));
  S = { accounts: [], transactions: [], categories: [], contracts: [], recurring: [], budgets: [], goals: [], settings: {} };
  await init();
  emit();
}

/* ---------- Neue Datensätze ---------- */

const stamp = (o) => ({ ...o, id: o.id || uid(), createdAt: o.createdAt || Date.now(), updatedAt: Date.now() });
export const newTx = (o) => stamp({ type: 'expense', merchant: '', categoryId: null, accountId: null, toAccountId: null, note: '', contractId: null, recurringId: null, source: 'manual', ...o });
export const record = stamp;
