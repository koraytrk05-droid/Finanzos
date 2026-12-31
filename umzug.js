/* Finanzos – Umzug auf „nur Bargeld und Verträge“ (ab Version 3).
   Reine Funktion: Zustand rein, Datenbank-Änderungen raus. Läuft beliebig oft, ändert aber nur, was noch alt ist.
   Es wird keine Buchung gelöscht. Frühere Konten bleiben archiviert erhalten. */

import { balanceAt } from './engine.js';

export const EXTERN = 'extern'; // Sammelkonto für Verträge, die nicht vom Bargeld abgehen
const OLD = ['sections', 'dailyLimit', 'buffer', 'payLast', 'allowMode', 'limits', 'imports'];

export function moveOps(S, today, now = Date.now()) {
  if (!S.accounts.length && !S.settings.onboarded) return [];
  const ops = [], put = (store, x) => ops.push({ store, put: { ...x, updatedAt: now } }), bars = S.accounts.filter((a) => a.type === 'bar' && !a.archived);
  const cash = bars.find((a) => a.id === S.settings.defaultAccount) || bars[0] || S.accounts.find((a) => a.type === 'bar');
  const live = S.accounts.filter((a) => !a.archived && a.id !== cash?.id && a.id !== EXTERN), known = new Set([cash?.id, EXTERN]);
  const id = cash?.id || 'bargeld';
  if (!cash) put('accounts', { id, type: 'bar', name: 'Bargeld', opening: 0, openingDate: today, liquid: true, inTotal: true, archived: false, order: 0, createdAt: now });
  else if (cash.archived || !cash.liquid || cash.inTotal === false) put('accounts', { ...cash, archived: false, liquid: true, inTotal: true });
  if (!S.accounts.some((a) => a.id === EXTERN)) put('accounts', { id: EXTERN, type: 'sonstige', name: 'Nicht vom Bargeld', opening: 0, openingDate: today, liquid: false, inTotal: false, archived: true, order: 99, createdAt: now });
  /* Ein zweiter Geldbeutel fließt mit seinem Stand ins Bargeld */
  for (const a of live) {
    put('accounts', { ...a, archived: true, liquid: false, inTotal: false });
    const b = a.type === 'bar' ? balanceAt(S, a, today) : 0;
    if (b > 0) put('transactions', { id: `umzug_${a.id}`, type: 'transfer', amount: b, date: today, accountId: a.id, toAccountId: id, merchant: '', categoryId: null, note: a.name, contractId: null, recurringId: null, source: 'umzug', createdAt: now });
  }
  /* Lag dort noch Geld, fragt Finanzos einmal nach */
  const old = live.filter((a) => ['giro', 'spar', 'paypal'].includes(a.type)).reduce((s, a) => s + Math.max(0, balanceAt(S, a, today)), 0);
  if (old) ops.push({ store: 'settings', put: { key: 'oldMoney', value: old } });

  /* Ab jetzt wird nichts mehr von selbst abgezogen: Du tippst auf „Bezahlt“ */
  for (const c of S.contracts) if (!known.has(c.accountId)) put('contracts', { ...c, accountId: id, autoBook: false });
  /* Regelmäßige Ausgaben wie die Miete werden zu Verträgen, ihre bisherigen Zahlungen bleiben verknüpft */
  for (const r of S.recurring) {
    if (r.type === 'income') { if (r.accountId !== id) put('recurring', { ...r, accountId: id, auto: false }); continue; }
    ops.push({ store: 'recurring', del: r.id });
    if (r.type !== 'expense' || !r.active) continue;
    const cid = 'v_' + r.id;
    put('contracts', { id: cid, provider: r.merchant || 'Zahlung', amount: r.amount, interval: r.interval, nextPayment: r.nextDate, anchorDay: r.anchorDay, payMethod: '', accountId: id, categoryId: r.categoryId, noticeValue: null, noticeUnit: 'months', termEnd: null, cancelBy: null, cancelledOn: null, endsOn: null, lastOn: r.endDate || null, status: 'aktiv', usage: null, autoBook: false, note: '', history: [{ date: today, text: 'Aus regelmäßiger Buchung übernommen' }], createdAt: now });
    for (const t of S.transactions) if (t.recurringId === r.id) put('transactions', { ...t, recurringId: null, contractId: cid });
  }
  /* Sparziele, die an einem Konto hingen, behalten ihren Stand als Einzahlung */
  for (const g of S.goals) if (g.accountId && g.accountId !== id) { const a = S.accounts.find((x) => x.id === g.accountId), b = a ? Math.max(0, balanceAt(S, a, today)) : 0; put('goals', { ...g, accountId: null, deposits: [...(g.deposits || []), ...(b ? [{ id: 'umzug_' + g.id, date: today, amount: b }] : [])] }); }

  if (S.settings.defaultAccount !== id) ops.push({ store: 'settings', put: { key: 'defaultAccount', value: id } });
  if (ops.length) for (const k of OLD) if (k in S.settings) ops.push({ store: 'settings', del: k });
  return ops;
}

/* Geld von früheren Konten zum Bargeld nehmen */
export function takeOldOps(S, today, make) {
  const cash = S.accounts.find((a) => a.type === 'bar' && !a.archived), ops = [{ store: 'settings', del: 'oldMoney' }];
  for (const a of S.accounts) { const b = a.archived && ['giro', 'spar', 'paypal'].includes(a.type) ? balanceAt(S, a, today) : 0; if (b > 0) ops.push({ store: 'transactions', put: make({ type: 'transfer', amount: b, date: today, accountId: a.id, toAccountId: cash.id, note: a.name, source: 'umzug' }) }); }
  return ops;
}
