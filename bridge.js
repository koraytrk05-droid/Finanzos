/* Finanzos – Anschlussstelle für spätere Versionen.
   In Version 1 ist hier nichts angeschlossen: Die App spricht mit keiner Bank und keiner KI.

   Eine spätere Bankanbindung braucht nur ein Objekt mit dieser Form:
     { id: 'meine-bank', name: 'Meine Bank',
       async fetchTransactions({ accountId, since }) -> [{ externalId, date: 'JJJJ-MM-TT', amount: Cent (minus = Ausgabe), name, note }] }
   Danach läuft alles durch dieselbe Prüfung wie manuelle Buchungen: keine Doppelten, Kategorie-Erkennung, Vertrags-Zuordnung.
   Bewusst nicht vorgesehen: Funktionen, die Geld bewegen. Quellen dürfen nur lesen.
   Für echte Verbindungen muss zusätzlich die Regel "connect-src" in index.html erweitert werden. */

import { matchContract } from './engine.js';
import { daysBetween, isDate, sameName, uid } from './util.js';

const sources = new Map();
let ai = null;

export function registerSource(src) {
  if (!src || !src.id || !src.name || typeof src.fetchTransactions !== 'function') throw new Error('Datenquelle unvollständig: id, name und fetchTransactions sind nötig.');
  sources.set(src.id, src);
}
export const listSources = () => [...sources.values()].map(({ id, name }) => ({ id, name }));

/* Fremde Umsätze in Finanzos-Buchungen übersetzen und Doppelte aussortieren */
export function ingest(S, rows, { sourceId, accountId, guess = () => 'sonstiges', now = Date.now() }) {
  const seen = new Set(S.transactions.filter((t) => t.externalId).map((t) => t.externalId));
  const free = S.transactions.filter((t) => !t.externalId && t.accountId === accountId);
  const add = [], link = [], skipped = [];
  for (const r of rows) {
    const ext = `${sourceId}:${r.externalId}`;
    if (!r.externalId || !isDate(r.date) || !Number.isInteger(r.amount) || !r.amount || seen.has(ext)) { skipped.push(r); continue; }
    seen.add(ext);
    const type = r.amount < 0 ? 'expense' : 'income', amount = Math.abs(r.amount);
    const i = free.findIndex((t) => t.type === type && t.amount === amount && Math.abs(daysBetween(t.date, r.date)) <= 3 && (!t.merchant || sameName(t.merchant, r.name)));
    if (i >= 0) { link.push({ ...free.splice(i, 1)[0], externalId: ext, updatedAt: now }); continue; }
    const t = { id: uid(), type, amount, date: r.date, accountId, toAccountId: null, merchant: r.name || '', categoryId: guess(r.name, type), note: r.note || '', contractId: null, recurringId: null, source: sourceId, externalId: ext, createdAt: now, updatedAt: now };
    t.contractId = matchContract(S, t)?.id || null;
    add.push(t);
  }
  return { add, link, skipped };
}

/* Optionale KI: { name, async answer(frage, zahlen) -> Text }. Ohne Anmeldung antwortet immer der Regel-Assistent. */
export function registerAI(provider) {
  if (!provider || typeof provider.answer !== 'function') throw new Error('KI-Anbieter unvollständig: answer() fehlt.');
  ai = provider;
}
export const aiProvider = () => ai;
