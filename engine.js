/* Finanzos – Rechenkern.
   Reine Funktionen: Zustand rein, Ergebnis raus. Keine Oberfläche, keine Datenbank.
   S = { accounts, transactions, categories, contracts, recurring, budgets, goals, settings } */

import { INTERVALS, SUB_BRANDS, SUB_GROUPS } from './data.js';
import { addDays, addMonths, daysBetween, dim, groupBy, median, monthEnd, monthStart, normKey, sameName, sum, ymAdd, ymd, ymOf } from './util.js';

/* ---------- Buchungen und Kontostände ---------- */

/* Wirkung einer Buchung auf ein Konto. Umbuchungen gleichen sich über beide Konten aus. */
export function effect(t, accountId) {
  if (t.type === 'transfer') return (t.toAccountId === accountId ? t.amount : 0) - (t.accountId === accountId ? t.amount : 0);
  if (t.accountId !== accountId) return 0;
  if (t.type === 'income' || t.type === 'adjust') return t.amount;
  return -t.amount;
}

const cache = new WeakMap();
function ledger(S) {
  let L = cache.get(S.transactions);
  if (L) return L;
  L = new Map();
  const add = (id, date, v) => { if (id && v) (L.get(id) || L.set(id, []).get(id)).push([date, v]); };
  for (const t of S.transactions) {
    add(t.accountId, t.date, effect(t, t.accountId));
    if (t.type === 'transfer' && t.toAccountId !== t.accountId) add(t.toAccountId, t.date, t.amount);
  }
  cache.set(S.transactions, L);
  return L;
}

/* Der Startstand gilt ab dem Startdatum. Ältere Buchungen sind darin schon enthalten:
   sie zählen in Auswertungen und werden für den Verlauf zurückgerechnet. */
export function balanceAt(S, acc, date) {
  const rows = ledger(S).get(acc.id) || [];
  let b = acc.opening || 0;
  if (date >= acc.openingDate) { for (const [d, v] of rows) if (d >= acc.openingDate && d <= date) b += v; }
  else for (const [d, v] of rows) if (d > date && d < acc.openingDate) b -= v;
  return b;
}

const counted = (S) => S.accounts.filter((a) => a.inTotal !== false);
export const liquidAccounts = (S) => S.accounts.filter((a) => a.liquid && !a.archived);
export const netWorth = (S, date) => sum(counted(S), (a) => balanceAt(S, a, date));

export function firstDate(S, today) {
  let f = today;
  for (const a of S.accounts) if (a.openingDate < f) f = a.openingDate;
  for (const t of S.transactions) if (t.date < f) f = t.date;
  return f;
}

export function wealthSeries(S, from, to) {
  const n = daysBetween(from, to), out = [];
  if (n <= 0) return [{ date: to, value: netWorth(S, to) }];
  const step = n <= 62 ? 1 : n <= 400 ? 7 : Math.ceil(n / 60);
  for (let i = 0; i < n; i += step) { const d = addDays(from, i); out.push({ date: d, value: netWorth(S, d) }); }
  out.push({ date: to, value: netWorth(S, to) });
  return out;
}

/* ---------- Monatswerte ---------- */

export const catOf = (S, id) => S.categories.find((c) => c.id === id);
export function isFixed(S, t) {
  return !!(t.contractId || t.recurringId || catOf(S, t.categoryId)?.fixed);
}

export function monthStats(S, ym, today) {
  const r = { ym, income: 0, expense: 0, fixed: 0, count: 0, byCategory: new Map(), incomeByCategory: new Map() };
  const fixedCats = new Set(S.categories.filter((c) => c.fixed).map((c) => c.id));
  for (const t of S.transactions) {
    if (!t.date.startsWith(ym) || t.date > today) continue;
    if (t.type === 'income') {
      r.income += t.amount; r.count++;
      r.incomeByCategory.set(t.categoryId, (r.incomeByCategory.get(t.categoryId) || 0) + t.amount);
    } else if (t.type === 'expense') {
      r.expense += t.amount; r.count++;
      if (t.contractId || t.recurringId || fixedCats.has(t.categoryId)) r.fixed += t.amount;
      r.byCategory.set(t.categoryId, (r.byCategory.get(t.categoryId) || 0) + t.amount);
    }
  }
  r.result = r.income - r.expense;
  r.rate = r.income > 0 ? r.result / r.income : null;
  return r;
}

export function monthsBack(ym, n) { return Array.from({ length: n }, (_, i) => ymAdd(ym, i - n + 1)); }

export function compareMonths(S, ymA, ymB, today, untilDay = 31) {
  const A = new Map(), B = new Map();
  for (const t of S.transactions) {
    if (t.type !== 'expense' || t.date > today || +t.date.slice(8) > untilDay) continue;
    const m = t.date.startsWith(ymA) ? A : t.date.startsWith(ymB) ? B : null;
    if (m) m.set(t.categoryId, (m.get(t.categoryId) || 0) + t.amount);
  }
  return [...new Set([...A.keys(), ...B.keys()])]
    .map((id) => ({ categoryId: id, a: A.get(id) || 0, b: B.get(id) || 0, delta: (A.get(id) || 0) - (B.get(id) || 0) }))
    .sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta));
}

/* ---------- Wiederkehrendes ---------- */

export function nextDate(date, interval, anchorDay) {
  const iv = INTERVALS[interval] || INTERVALS.monthly;
  if (iv.once) return null;
  return iv.days ? addDays(date, iv.days) : addMonths(date, iv.months, anchorDay || +date.slice(8));
}
export const monthlyOf = (amount, interval) => Math.round(amount * (INTERVALS[interval] || INTERVALS.monthly).perMonth);
export const yearlyOf = (amount, interval) => Math.round(amount * (INTERVALS[interval] || INTERVALS.monthly).perMonth * 12);
export const matchWindow = (interval) => { const iv = INTERVALS[interval]; return iv.once ? 20 : iv.days ? Math.floor(iv.days / 3) : Math.min(10, iv.months * 10); };

/* Fällt am Datum noch eine Zahlung für diesen Vertrag an? */
export function contractRuns(c, date) {
  if (c.status === 'abgelaufen') return false;
  if (c.lastOn && date > c.lastOn) return false; // letzte Rate
  if (c.status === 'gekuendigt') return !!c.endsOn && date <= c.endsOn;
  return true;
}
export const contractCosts = (c, today) => contractRuns(c, today);

/* Alle geplanten Zahlungen im Zeitraum. Offene, noch nicht bestätigte Termine vor `from` kommen als überfällig mit. */
export function scheduled(S, from, to) {
  const out = [];
  const walk = (start, interval, anchor, ok, push) => {
    let d = start;
    for (let i = 0; d && d <= to && i < 500; i++) {
      if (!ok(d)) break;
      push(d);
      d = nextDate(d, interval, anchor);
    }
  };
  for (const c of S.contracts) {
    if (!c.nextPayment) continue;
    walk(c.nextPayment, c.interval, c.anchorDay, (d) => contractRuns(c, d), (d) =>
      out.push({ key: `c_${c.id}_${d}`, kind: 'contract', ref: c, date: d, type: 'expense', amount: c.amount, name: c.provider, categoryId: c.categoryId, accountId: c.accountId, overdue: d < from }));
  }
  for (const r of S.recurring) {
    if (!r.active || !r.nextDate) continue;
    walk(r.nextDate, r.interval, r.anchorDay, (d) => !r.endDate || d <= r.endDate, (d) =>
      out.push({ key: `r_${r.id}_${d}`, kind: 'recurring', ref: r, date: d, type: r.type, amount: r.amount, name: r.merchant, categoryId: r.categoryId, accountId: r.accountId, toAccountId: r.toAccountId, overdue: d < from }));
  }
  for (const t of S.transactions) {
    if (t.date >= from && t.date <= to && t.type !== 'adjust') out.push({ key: `t_${t.id}`, kind: 'tx', ref: t, date: t.date, type: t.type, amount: t.amount, name: t.merchant, categoryId: t.categoryId, accountId: t.accountId, toAccountId: t.toAccountId, overdue: false });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount);
}

/* Geplantes ab morgen. Heute fällige, noch nicht gebuchte Termine zählen als offen. */
export function upcoming(S, today, to) {
  return scheduled(S, today, to).filter((x) => !(x.kind === 'tx' && x.date <= today));
}

/* Welche fälligen Zahlungen sind automatisch einzutragen? Gibt Datenbank-Änderungen zurück. */
export function dueBookings(S, today, now = Date.now()) {
  const txs = [], contracts = [], recurring = [];
  const ids = new Set(S.transactions.map((t) => t.id));
  const book = (o) => {
    if (ids.has(o.id)) return;
    ids.add(o.id);
    txs.push({ note: '', toAccountId: null, contractId: null, recurringId: null, source: 'auto', createdAt: now, updatedAt: now, ...o });
  };
  for (const c0 of S.contracts) {
    let c = c0;
    if (c.status === 'gekuendigt' && c.endsOn && c.endsOn < today) {
      c = { ...c, status: 'abgelaufen', updatedAt: now, history: [...(c.history || []), { date: today, text: `Vertrag beendet, Kündigung war bestätigt zum ${c.endsOn.split('-').reverse().join('.')}` }] };
    }
    /* Letzte Rate bezahlt: Der nächste Termin läge hinter dem Ende */
    if (c.lastOn && c.status !== 'abgelaufen' && c.nextPayment > c.lastOn && c.lastOn < today) c = { ...c, status: 'abgelaufen', updatedAt: now, history: [...(c.history || []), { date: today, text: 'Letzte Zahlung erledigt' }] };
    if (c0.autoBook && c0.nextPayment && c0.status !== 'unbekannt' && c0.status !== 'abgelaufen') {
      let d = c.nextPayment;
      for (let i = 0; d && d <= today && i < 500; i++) {
        if (!contractRuns(c0, d)) break;
        const w = matchWindow(c.interval), day = d;
        const manual = S.transactions.some((t) => t.contractId === c.id && Math.abs(daysBetween(t.date, day)) <= w);
        if (!manual) book({ id: `auto_${c.id}_${d}`, type: 'expense', amount: c.amount, date: d, accountId: c.accountId, merchant: c.provider, categoryId: c.categoryId, contractId: c.id });
        d = nextDate(d, c.interval, c.anchorDay);
      }
      if (d !== c.nextPayment) c = { ...c, nextPayment: d, updatedAt: now, ...(d ? {} : { status: 'abgelaufen', history: [...(c.history || []), { date: today, text: 'Einmalige Rechnung bezahlt' }] }) };
    }
    if (c !== c0) contracts.push(c);
  }
  for (const r0 of S.recurring) {
    if (!r0.active || !r0.auto || !r0.nextDate) continue;
    let d = r0.nextDate;
    for (let i = 0; d <= today && (!r0.endDate || d <= r0.endDate) && i < 500; i++) {
      book({ id: `auto_${r0.id}_${d}`, type: r0.type, amount: r0.amount, date: d, accountId: r0.accountId, toAccountId: r0.toAccountId || null, merchant: r0.merchant, categoryId: r0.categoryId, recurringId: r0.id });
      d = nextDate(d, r0.interval, r0.anchorDay);
    }
    const ended = r0.endDate && d > r0.endDate;
    if (d !== r0.nextDate || ended) recurring.push({ ...r0, nextDate: d, active: ended ? false : r0.active, updatedAt: now });
  }
  return { txs, contracts, recurring };
}

/* Laufende Fixkosten, auf den Monat umgerechnet */
export function fixedCosts(S, today) {
  const items = [
    ...S.contracts.filter((c) => contractRuns(c, today)).map((c) => ({ name: c.provider, monthly: monthlyOf(c.amount, c.interval), kind: 'contract', ref: c })),
    ...S.recurring.filter((r) => r.active && r.type === 'expense').map((r) => ({ name: r.merchant, monthly: monthlyOf(r.amount, r.interval), kind: 'recurring', ref: r })),
  ].sort((a, b) => b.monthly - a.monthly);
  return { items, monthly: sum(items, (i) => i.monthly) };
}

/* ---------- Verfügbares Geld und Prognose ---------- */

export function available(S, today) {
  const acc = liquidAccounts(S), ids = new Set(acc.map((a) => a.id));
  const liquid = sum(acc, (a) => balanceAt(S, a, today));
  const end = monthEnd(ymOf(today));
  const plan = upcoming(S, today, end);
  const out = plan.filter((x) => ids.has(x.accountId) && (x.type === 'expense' || (x.type === 'transfer' && !ids.has(x.toAccountId))));
  const inc = plan.filter((x) => (x.type === 'income' && ids.has(x.accountId)) || (x.type === 'transfer' && ids.has(x.toAccountId) && !ids.has(x.accountId)));
  const planned = sum(out, (x) => x.amount);
  return { liquid, planned, expected: sum(inc, (x) => x.amount), free: liquid - planned, out, inc, accounts: acc, end };
}

export function forecast(S, today) {
  const ym = ymOf(today), [y, m, day] = ymd(today), days = dim(y, m), rest = days - day, end = monthEnd(ym);
  const st = monthStats(S, ym, today);
  const odd = new Set(unusual(S, today).map((u) => u.tx.id));
  const vari = (t) => t.type === 'expense' && t.date <= today && !odd.has(t.id) && !isFixed(S, t);
  const exp = S.transactions.filter((t) => t.type !== 'adjust' && t.date <= today);
  const first = exp.reduce((f, t) => (t.date < f ? t.date : f), today);

  const startNow = first > monthStart(ym) ? first : monthStart(ym);
  const daysNow = daysBetween(startNow, today) + 1;
  const varNow = sum(S.transactions.filter((t) => vari(t) && t.date >= startNow), (t) => t.amount);
  const rateNow = varNow / daysNow;

  const histEnd = monthEnd(ymAdd(ym, -1));
  let histStart = monthStart(ymAdd(ym, -3));
  if (first > histStart) histStart = first;
  const histDays = histStart <= histEnd ? daysBetween(histStart, histEnd) + 1 : 0;
  let rateHist = null;
  if (histDays >= 14) rateHist = sum(S.transactions.filter((t) => vari(t) && t.date >= histStart && t.date <= histEnd), (t) => t.amount) / histDays;

  const w = Math.min(1, daysNow / days);
  const daily = rateHist == null ? rateNow : w * rateNow + (1 - w) * rateHist;

  const plan = upcoming(S, today, end);
  const planOut = sum(plan.filter((x) => x.type === 'expense'), (x) => x.amount);
  const planIn = sum(plan.filter((x) => x.type === 'income'), (x) => x.amount);
  const variable = Math.round(daily * rest);
  const income = st.income + planIn, expense = st.expense + planOut + variable;
  const av = available(S, today);
  const quality = !st.count && rateHist == null ? 'keine' : rateHist != null && histDays >= 45 ? 'gut' : daysNow >= 10 || rateHist != null ? 'mittel' : 'grob';
  return {
    ym, day, days, rest, daily, income, expense, result: income - expense, planIn, planOut, variable,
    actualIncome: st.income, actualExpense: st.expense, plan,
    liquidEnd: av.liquid + av.expected - av.planned - variable,
    rate: income > 0 ? (income - expense) / income : null, quality, rateHist, rateNow,
  };
}

/* Aufsummierte Ausgaben je Tag: Ist, Prognose, Vormonat */
export function spendingCurve(S, ym, today) {
  const cum = (key, until) => {
    const [y, m] = ymd(key + '-01'), n = dim(y, m), a = new Array(n).fill(0);
    for (const t of S.transactions) if (t.type === 'expense' && t.date.startsWith(key) && t.date <= until) a[+t.date.slice(8) - 1] += t.amount;
    for (let i = 1; i < n; i++) a[i] += a[i - 1];
    return a;
  };
  const cur = cum(ym, today), prev = cum(ymAdd(ym, -1), today);
  if (ym !== ymOf(today)) return { actual: cur, forecast: null, prev };
  const f = forecast(S, today), actual = cur.slice(0, f.day), fc = new Array(cur.length).fill(null);
  let v = actual[f.day - 1];
  fc[f.day - 1] = v;
  v += sum(f.plan.filter((x) => x.type === 'expense' && x.date <= today), (x) => x.amount);
  for (let d = f.day + 1; d <= f.days; d++) {
    const key = `${ym}-${String(d).padStart(2, '0')}`;
    v += f.daily + sum(f.plan.filter((x) => x.type === 'expense' && x.date === key), (x) => x.amount);
    fc[d - 1] = v;
  }
  return { actual, forecast: fc, prev };
}

/* Kleinster erwarteter Stand eines Kontos in den nächsten Tagen (nur feste Termine) */
export function lowPoint(S, acc, today, days = 30) {
  let b = balanceAt(S, acc, today), low = { value: b, date: today };
  for (const x of upcoming(S, today, addDays(today, days))) {
    b += x.type === 'transfer' ? (x.toAccountId === acc.id ? x.amount : 0) - (x.accountId === acc.id ? x.amount : 0)
      : x.accountId !== acc.id ? 0 : x.type === 'income' ? x.amount : -x.amount;
    if (b < low.value) low = { value: b, date: x.date < today ? today : x.date, cause: x.name };
  }
  return low;
}

/* ---------- Abo-Erkennung ---------- */

const RHYTHM = [
  ['weekly', 7, 1], ['biweekly', 14, 2], ['monthly', 30.4, 4], ['bimonthly', 61, 6],
  ['quarterly', 91, 8], ['halfyearly', 182, 12], ['yearly', 365, 15],
];

export function detectSubscriptions(S, today) {
  const dismissed = new Set(S.settings.dismissedSubs || []);
  const known = [...S.contracts.map((c) => c.provider), ...S.recurring.map((r) => r.merchant)];
  const brands = [...SUB_BRANDS];
  const rows = S.transactions.filter((t) => t.type === 'expense' && !t.contractId && !t.recurringId && t.merchant && t.date <= today);
  const out = [];
  for (const [key, list] of groupBy(rows, (t) => normKey(t.merchant))) {
    if (!key || dismissed.has(key) || list.length < 2) continue;
    const name = list[list.length - 1].merchant;
    if (known.some((k) => sameName(k, name))) continue;
    const brand = brands.some((b) => normKey(b) === key);
    const mid = median(list.map((t) => t.amount));
    const same = list.filter((t) => Math.abs(t.amount - mid) <= Math.max(mid * 0.12, 50)).sort((a, b) => a.date.localeCompare(b.date));
    if (same.length < 2 || same.length < list.length * 0.7) continue;
    const gaps = same.slice(1).map((t, i) => daysBetween(same[i].date, t.date));
    const g = median(gaps);
    const hit = RHYTHM.find(([, d, tol]) => Math.abs(g - d) <= tol);
    if (!hit) continue;
    const [interval, d, tol] = hit;
    const regular = gaps.filter((x) => Math.abs(x - d) <= tol + 1).length / gaps.length;
    if (regular < 0.75) continue;
    const enough = same.length >= 3 || brand || (interval === 'yearly' && same.length >= 2);
    if (!enough) continue;
    const last = same[same.length - 1];
    if (daysBetween(last.date, today) > d * 1.6 + tol) continue; // zuletzt ausgeblieben
    let next = nextDate(last.date, interval);
    while (next < today) next = nextDate(next, interval, +last.date.slice(8));
    out.push({
      key, name, interval, amount: last.amount, count: same.length, txIds: same.map((t) => t.id),
      accountId: last.accountId, categoryId: last.categoryId, last: last.date, next,
      sure: same.length >= 3 && regular === 1 ? 'hoch' : 'mittel',
    });
  }
  return out.sort((a, b) => yearlyOf(b.amount, b.interval) - yearlyOf(a.amount, a.interval));
}

/* Passt eine Ausgabe zu einem laufenden Vertrag? */
export function matchContract(S, t) {
  if (t.type !== 'expense' || !t.merchant) return null;
  return S.contracts.find((c) => contractRuns(c, t.date) && sameName(c.provider, t.merchant) && Math.abs(c.amount - t.amount) <= Math.max(c.amount * 0.25, 100)) || null;
}

export function contractPayments(S, c, today) {
  return S.transactions.filter((t) => t.contractId === c.id && t.date <= today).sort((a, b) => b.date.localeCompare(a.date));
}

/* Spätester Kündigungstag: eigener Eintrag oder Laufzeitende minus Kündigungsfrist */
export function cancelBy(c) {
  if (c.cancelBy) return c.cancelBy;
  if (!c.termEnd) return null;
  const n = +c.noticeValue || 0;
  if (c.noticeUnit === 'months') return addMonths(c.termEnd, -n);
  return addDays(c.termEnd, -n * (c.noticeUnit === 'weeks' ? 7 : 1));
}

export function contractTotals(S, today) {
  const run = S.contracts.filter((c) => contractRuns(c, today));
  const y = (l) => sum(l, (c) => yearlyOf(c.amount, c.interval));
  const open = run.filter((c) => c.status === 'aktiv' || c.status === 'unbekannt');
  const unused = open.filter((c) => c.usage === 'nie' || c.usage === 'selten');
  const marked = run.filter((c) => c.status === 'vorgemerkt');
  const groups = Object.entries(SUB_GROUPS)
    .map(([name, brands]) => ({ name, items: open.filter((c) => brands.some((b) => normKey(b) === normKey(c.provider))) }))
    .filter((g) => g.items.length >= 2)
    .map((g) => ({ ...g, yearly: y(g.items) }));
  return {
    running: run, monthly: sum(run, (c) => monthlyOf(c.amount, c.interval)), yearly: y(run),
    unused, savings: y(unused), marked, markedYearly: y(marked), groups,
  };
}

/* ---------- Auffälligkeiten ---------- */

export function unusual(S, today, days = 45) {
  const from = addDays(today, -days), histFrom = addDays(today, -365);
  const rows = S.transactions.filter((t) => t.type === 'expense' && t.date <= today && t.date >= histFrom && !t.contractId && !t.recurringId);
  const byCat = groupBy(rows, (t) => t.categoryId), byShop = groupBy(rows, (t) => normKey(t.merchant));
  const ignored = new Set(S.settings.okTx || []);
  const out = [];
  for (const t of rows) {
    if (t.date < from || ignored.has(t.id)) continue;
    const before = (l) => l.filter((x) => x.id !== t.id && x.date <= t.date).map((x) => x.amount);
    const shop = t.merchant ? before(byShop.get(normKey(t.merchant))) : [], cat = before(byCat.get(t.categoryId));
    const pick = shop.length >= 3 ? [shop, 'shop'] : cat.length >= 5 ? [cat, 'cat'] : null;
    if (!pick) continue;
    const [base, kind] = pick, med = median(base), mad = median(base.map((x) => Math.abs(x - med))) * 1.4826;
    if (t.amount >= 3000 && t.amount > med * 2.5 && t.amount > med + 3 * Math.max(mad, med * 0.15)) out.push({ tx: t, usual: med, kind, factor: t.amount / Math.max(med, 1) });
  }
  return out.sort((a, b) => b.tx.date.localeCompare(a.tx.date));
}

export function duplicates(S, today, days = 30) {
  const from = addDays(today, -days), ignored = new Set(S.settings.okTx || []);
  const rows = S.transactions.filter((t) => t.type === 'expense' && t.date >= from && t.date <= today && t.merchant && t.amount >= 500);
  const out = [];
  for (const [, l] of groupBy(rows, (t) => normKey(t.merchant) + t.amount)) {
    l.sort((a, b) => a.date.localeCompare(b.date));
    for (let i = 1; i < l.length; i++) if (daysBetween(l[i - 1].date, l[i].date) <= 1 && !ignored.has(l[i].id)) out.push({ tx: l[i], other: l[i - 1] });
  }
  return out;
}

/* ---------- Budgets und Sparziele ---------- */

export function budgetStatus(S, ym, today) {
  const st = monthStats(S, ym, today), [y, m] = ymd(ym + '-01'), days = dim(y, m);
  const cur = ym === ymOf(today), day = cur ? +today.slice(8) : days;
  return S.budgets.map((b) => {
    const spent = b.id === 'total' ? st.expense : st.byCategory.get(b.id) || 0;
    const ratio = b.amount ? spent / b.amount : 0, left = b.amount - spent;
    const projected = cur && day >= 5 ? Math.round((spent / day) * days) : null;
    return {
      ...b, spent, left, ratio, projected, days, day,
      perDay: cur && left > 0 ? Math.floor(left / (days - day + 1)) : 0,
      state: spent > b.amount ? 'over' : ratio >= 0.8 ? 'warn' : 'ok',
    };
  }).sort((a, b) => (b.id === 'total') - (a.id === 'total') || b.ratio - a.ratio);
}

export function budgetSuggestion(S, categoryId, today) {
  const ms = monthsBack(ymAdd(ymOf(today), -1), 3).map((ym) => monthStats(S, ym, today)).filter((s) => s.count);
  if (!ms.length) return null;
  const v = sum(ms, (s) => (categoryId === 'total' ? s.expense : s.byCategory.get(categoryId) || 0)) / ms.length;
  return v > 0 ? Math.ceil(v / 500) * 500 : null;
}

export function goalStatus(S, g, today) {
  const acc = g.accountId && S.accounts.find((a) => a.id === g.accountId);
  const from = addDays(today, -90);
  let saved, rate = 0;
  if (acc) {
    saved = balanceAt(S, acc, today);
    const f = [...S.transactions.filter((t) => effect(t, acc.id) && t.type !== 'adjust').map((t) => t.date), acc.openingDate].sort()[0];
    const start = f > from ? f : from, months = daysBetween(start, today) / 30.4;
    const adj = sum(S.transactions.filter((t) => t.type === 'adjust' && t.accountId === acc.id && t.date > start && t.date <= today), (t) => t.amount);
    if (months >= 0.9) rate = (saved - balanceAt(S, acc, start) - adj) / months;
  } else {
    const list = g.deposits || [];
    saved = sum(list, (d) => d.amount);
    const f = list.map((d) => d.date).sort()[0];
    if (f) {
      const start = f > from ? f : from, months = Math.max(1, daysBetween(start, today) / 30.4);
      rate = sum(list.filter((d) => d.date >= start && d.date <= today), (d) => d.amount) / months;
    }
  }
  const left = Math.max(0, g.target - saved), done = g.target > 0 && saved >= g.target;
  const basis = rate > 0 ? 'ist' : g.monthly > 0 ? 'plan' : null, use = basis === 'ist' ? rate : g.monthly || 0;
  let eta = null;
  if (!done && basis) { const mo = left / use; if (mo < 1200) eta = addDays(addMonths(today, Math.floor(mo)), Math.round((mo % 1) * 30)); }
  let needed = null;
  if (!done && g.date && g.date > today) needed = Math.ceil(left / Math.max(1, daysBetween(today, g.date) / 30.4));
  const state = done ? 'done' : g.date && g.date <= today ? 'late' : !eta ? 'none' : g.date ? (eta <= g.date ? 'track' : 'behind') : 'track';
  return { saved, left, ratio: g.target ? Math.max(0, Math.min(1, saved / g.target)) : 0, done, rate: Math.round(rate), basis, eta, needed, state, account: acc || null };
}

/* ---------- Bargeld und Rechnungen ---------- */

export const cashAccount = (S) => S.accounts.find((a) => a.type === 'bar' && !a.archived) || null;
export const paysCash = (S, c) => c.accountId === cashAccount(S)?.id;

/* Alle Rechnungen, die in den nächsten Tagen fällig werden, überfällige zuerst */
export const bills = (S, today, days = 30) => scheduled(S, today, addDays(today, days - 1)).filter((x) => x.kind === 'contract');

/* Was ist da, was wird gebraucht, was bleibt */
export function purse(S, today, days = 30) {
  const acc = cashAccount(S), cash = acc ? balanceAt(S, acc, today) : 0, list = bills(S, today, days), mine = list.filter((x) => paysCash(S, x.ref));
  const need = sum(list, (x) => x.amount), needCash = sum(mine, (x) => x.amount), run = S.contracts.filter((c) => contractRuns(c, today) || (c.nextPayment && c.nextPayment <= today && contractRuns(c, c.nextPayment)));
  const money = upcoming(S, today, addDays(today, days - 1)).filter((x) => x.type === 'income');
  /* Tag für Tag: Reicht es, auch wenn angekündigtes Geld mitzählt? */
  let left = cash, plain = cash, gap = null, first = null;
  for (const x of [...money, ...mine].sort((a, b) => a.date.localeCompare(b.date) || (a.type === 'income' ? -1 : 1))) {
    left += x.type === 'income' ? x.amount : -x.amount; if (x.type !== 'income') plain -= x.amount;
    if (left < 0 && (!gap || left < -gap.missing)) gap = { date: x.date < today ? today : x.date, name: x.name, missing: -left };
    if (plain < 0 && !first) first = { date: x.date < today ? today : x.date, name: x.name };
  }
  const next = run.filter((c) => c.nextPayment && contractRuns(c, c.nextPayment)).sort((a, b) => a.nextPayment.localeCompare(b.nextPayment) || b.amount - a.amount)[0] || null;
  return { acc, cash, list, need, needCash, other: need - needCash, free: cash - needCash, gap, first, next, days, run, count: run.length, monthly: sum(run, (c) => monthlyOf(c.amount, c.interval)), yearly: sum(run, (c) => yearlyOf(c.amount, c.interval)), money };
}

/* Jeder laufende Vertrag mit seinem Anteil an den Gesamtkosten, teuerster zuerst */
export function costList(S, today) {
  const p = purse(S, today), l = p.run.map((c) => ({ c, monthly: monthlyOf(c.amount, c.interval), yearly: yearlyOf(c.amount, c.interval) })).sort((a, b) => b.monthly - a.monthly || b.c.amount - a.c.amount), top = l[0]?.monthly || 1;
  return l.map((x) => ({ ...x, share: p.monthly ? x.monthly / p.monthly : 0, bar: x.monthly / top }));
}

export const spentOn = (S, date) => sum(S.transactions.filter((t) => t.type === 'expense' && t.date === date && !t.contractId && !t.recurringId), (t) => t.amount);
