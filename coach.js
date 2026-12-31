/* Finanzos – Erinnerungen. Rechnungen zuerst, dann Bargeld. Der Ton richtet sich nach deiner Wahl. */

import { balanceAt, budgetStatus, cancelBy, cashAccount, catOf, contractRuns, goalStatus, purse, spentOn, upcoming } from './engine.js';
import { addDays, dateShort, daysBetween, eur, inDays, pct, plural, sum, ymOf } from './util.js';

export const TONES = { locker: 'Locker', sachlich: 'Sachlich', streng: 'Streng' };
export const REMINDERS = { bar: 'Bargeld', geld: 'Geldeingang', eintragen: 'Eintragen nicht vergessen', erfolg: 'Budgets und Sparziele' };
export const remindDays = (S) => Math.min(3, Math.max(1, +S.settings.remindDays || 3));

const E = (v) => eur(v, { round: Math.abs(v) >= 100000 });
const list = (l) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} und ${l[l.length - 1]}`);

/* Satz unter dem Zifferblatt */
export function cashLine(p, today, tone = 'locker') {
  const T = (l, s, x) => ({ locker: l, sachlich: s, streng: x })[tone] || l, late = p.list.filter((x) => x.date <= today);
  if (!p.count) return T('Schick mir deine Verträge, dann rechne ich mit.', 'Noch keine Verträge eingetragen.', 'Ohne deine Verträge kann ich nicht rechnen. Trag sie ein.');
  if (late.length) return `${list(late.slice(0, 2).map((x) => x.name))}${late.length > 2 ? ' und weitere' : ''} ${late.length === 1 ? 'ist' : 'sind'} jetzt fällig.`;
  if (p.free < 0 && !p.gap) return `Reicht für alle Rechnungen, sobald ${p.money[0]?.name || 'neues Geld'} da ist.`;
  if (p.free < 0) return T(`Leg bis ${dateShort(p.first.date, today)} noch etwas zur Seite.`, `Ab ${dateShort(p.first.date, today)} reicht das Bargeld nicht für alle Rechnungen.`, 'Halt dein Geld zusammen, sonst reicht es nicht.');
  if (!p.list.length) return `In den nächsten ${p.days} Tagen ist nichts fällig.`;
  if (p.free < p.cash * 0.2) return T('Reicht für alle Rechnungen, viel bleibt aber nicht.', 'Alle Rechnungen sind gedeckt, der Rest ist knapp.', 'Gedeckt, mehr nicht. Gib nichts Unnötiges aus.');
  return T('Alle Rechnungen sind gedeckt.', `Alle Rechnungen der nächsten ${p.days} Tage sind gedeckt.`, 'Gedeckt. Lass es dabei.');
}

export function coach(S, today, hour = new Date().getHours()) {
  const set = S.settings, tone = set.tone || 'locker', off = new Set(set.remindOff || []), out = [], T = (l, s, x) => ({ locker: l, sachlich: s, streng: x })[tone] || l;
  const add = (kind, id, level, icon, title, text, action) => { if (!off.has(kind)) out.push({ kind, id, level, icon, title, text, action }); };
  const p = purse(S, today), before = remindDays(S), cash = cashAccount(S);

  if (set.oldMoney) add('bar', 'umzug', 'warn', 'landmark', `${E(set.oldMoney)} lagen auf alten Konten`, 'Finanzos rechnet jetzt nur noch mit Bargeld. Hast du das Geld in bar?', { label: 'Zum Bargeld', act: 'takeOld' });

  /* Rechnungen: überfällig, heute und bis zu drei Tage vorher, jeden Tag aufs Neue */
  const near = p.list.filter((x) => x.date <= addDays(today, before) && x.date === x.ref.nextPayment);
  for (const x of near.slice(0, 6)) {
    const n = daysBetween(today, x.date), pay = { label: 'Bezahlt', act: 'bookDue', data: { kind: 'contract', id: x.ref.id } };
    if (n < 0) add('plan', 'r_' + x.ref.id, 'alert', 'bell-ring', `${x.name} ist seit ${plural(-n, 'Tag', 'Tagen')} fällig`, `${eur(x.amount)}. ${T('Schon erledigt? Dann tipp auf „Bezahlt“.', 'Bitte bezahlen oder als bezahlt eintragen.', 'Bezahl das jetzt, sonst kommt eine Mahnung.')}`, pay);
    else if (n === 0) add('plan', 'r_' + x.ref.id, 'alert', 'bell-ring', `Heute ${x.name} bezahlen`, `${eur(x.amount)} ${x.ref.accountId === cash?.id && p.cash < x.amount ? `sind fällig, in bar hast du ${eur(p.cash)}.` : 'sind heute fällig.'}`, pay);
    else add('plan', 'r_' + x.ref.id, n === 1 ? 'warn' : 'info', 'bell-ring', n === 1 ? `Morgen ${x.name} bezahlen` : `${x.name} in ${n} Tagen bezahlen`, `${eur(x.amount)} am ${dateShort(x.date, today)}.`, pay);
  }

  /* Reicht das Geld? */
  if (p.gap) add('plan', 'fehlt', 'alert', 'triangle-alert', `Dir fehlen ${E(p.gap.missing)} für Rechnungen`, `In den nächsten ${p.days} Tagen brauchst du ${E(p.needCash)} in bar.`, { label: 'So wird gerechnet', act: 'explain' });

  const open = S.contracts.filter((c) => contractRuns(c, today) && !c.nextPayment);
  if (open.length) add('plan', 'ohne', 'warn', 'calendar-clock', open.length === 1 ? `${open[0].provider}: Wann ist Zahltag?` : `${open.length} Verträge ohne Zahltag`, 'Ohne Datum kann ich dich nicht erinnern.', { label: 'Datum eintragen', act: 'editContract', data: { id: open[0].id } });
  for (const c of S.contracts) { const by = contractRuns(c, today) && c.status !== 'gekuendigt' && cancelBy(c), n = by ? daysBetween(today, by) : -1; if (n >= 0 && n <= 30) add('plan', 'k_' + c.id, n <= 7 ? 'alert' : 'warn', 'calendar-x', `${c.provider}: Kündigungsfrist endet ${inDays(by, today)}`, `Letzter Tag ist der ${dateShort(by, today)}.`, { label: 'Vertrag ansehen', href: '#/abo/' + c.id }); }
  if (!S.contracts.length) add('plan', 'los', 'tip', 'image-plus', 'Welche Rechnungen hast du?', 'Schick einen Screenshot oder schreib sie auf. Ich rechne alles zusammen und erinnere dich vorher.', { label: 'Verträge hinzufügen', act: 'addContracts' });

  /* Geldeingang */
  const inc = upcoming(S, today, addDays(today, 4)).filter((x) => x.kind === 'recurring' && x.type === 'income' && x.date === x.ref.nextDate)[0];
  if (inc) { const n = daysBetween(today, inc.date); if (n <= 0) { if (!inc.ref.auto) add('geld', 'geld', 'good', 'hand-coins', `Ist ${inc.name || 'dein Geld'} da?`, `${eur(inc.amount)} ${n < 0 ? 'waren angekündigt' : 'sind für heute angekündigt'}.`, { label: 'Ja, dazuzählen', act: 'bookDue', data: { kind: 'recurring', id: inc.ref.id } }); } else add('geld', 'geld', 'good', 'hand-coins', `${inc.name || 'Geld'} kommt ${inDays(inc.date, today)}`, `${eur(inc.amount)} sind angekündigt.`, { label: 'Ansehen', href: '#/einkommen' }); }

  /* Bargeld */
  if (cash) {
    const b = balanceAt(S, cash, today), last = S.transactions.filter((t) => t.accountId === cash.id || t.toAccountId === cash.id).reduce((m, t) => (t.date > m && t.date <= today ? t.date : m), cash.openingDate), idle = daysBetween(last, today), count = { label: 'Bargeld zählen', act: 'countCash' };
    if (b < 0) add('bar', 'bar-minus', 'alert', 'banknote', 'Bargeld steht im Minus', 'Da fehlt ein Eintrag. Zähl kurz nach.', count);
    else if (idle >= 5) add('bar', 'bar-zaehlen', 'info', 'banknote', `Noch ${eur(b)} in bar?`, `Seit ${idle} Tagen kein Eintrag. Einmal zählen, dann stimmt es wieder.`, count);
  }
  const lastTx = S.transactions.filter((t) => t.source !== 'auto' && t.type === 'expense' && t.date <= today).reduce((m, t) => (t.date > m ? t.date : m), '');
  if (lastTx && !out.some((x) => x.id === 'bar-zaehlen')) {
    const n = daysBetween(lastTx, today);
    if (n >= 2) add('eintragen', 'luecke', 'info', 'pencil', `Seit ${n} Tagen nichts gekauft?`, T('Kurz nachtragen dauert zehn Sekunden.', 'Fehlende Käufe verfälschen dein Bargeld.', 'Trag nach, sonst stimmt dein Bargeld nicht.'), { label: 'Eintragen', act: 'newTx' });
    else if (n === 1 && hour >= 18 && !spentOn(S, today)) add('eintragen', 'abend', 'info', 'pencil', 'Heute schon alles drin?', 'Bäcker, Kaffee, Parken: Kleines vergisst man schnell.', { label: 'Eintragen', act: 'newTx' });
  }

  /* Budgets und Ziele */
  const b = budgetStatus(S, ymOf(today), today).filter((x) => x.state !== 'ok')[0], bn = b && (b.id === 'total' ? 'Monatsbudget' : catOf(S, b.id)?.name);
  if (b) add('erfolg', 'b-' + b.id, b.state === 'over' ? 'alert' : 'warn', 'gauge', b.state === 'over' ? `${bn}: ${E(-b.left)} drüber` : `${bn}: noch ${E(b.left)}`, b.state === 'over' ? 'Das Limit für diesen Monat ist erreicht.' : `Das sind ${E(b.perDay)} am Tag bis Monatsende.`, { label: 'Budgets', href: '#/budgets' });
  const g = S.goals.map((x) => ({ g: x, s: goalStatus(S, x, today) })).filter((x) => !x.s.done && x.s.ratio >= 0.05).sort((x, y) => y.s.ratio - x.s.ratio)[0];
  if (g) add('erfolg', 'ziel', 'info', 'target', `${g.g.name}: ${pct(g.s.ratio)}`, `Noch ${E(g.s.left)} bis zum Ziel.`, { label: 'Sparziel', href: '#/ziel/' + g.g.id });

  const rank = { alert: 0, warn: 1, good: 2, info: 3, tip: 4 }, isBill = (x) => x.id.startsWith('r_');
  return out.sort((x, y) => isBill(y) - isBill(x) || rank[x.level] - rank[y.level]);
}

/* Kurze Fassung für die Meldung beim Öffnen */
export function greeting(S, today) {
  const l = coach(S, today), due = l.filter((x) => x.id.startsWith('r_')), p = purse(S, today);
  if (due.length > 1) { const near = p.list.filter((x) => due.some((d) => d.id === 'r_' + x.ref.id) && x.date === x.ref.nextPayment); return { title: `${due.length} Rechnungen stehen an`, text: `${eur(sum(near, (x) => x.amount))} für ${list(near.slice(0, 2).map((x) => x.name))}${near.length > 2 ? ' und weitere' : ''}`, icon: 'bell-ring', level: due[0].level === 'info' ? 'warn' : due[0].level }; }
  return l[0] && ['alert', 'warn', 'good'].includes(l[0].level) || due.length ? l[0] : { title: `${eur(p.cash)} in bar`, text: p.count ? (p.free >= 0 ? `Nach allen Rechnungen bleiben ${eur(p.free)}` : `Für Rechnungen fehlen ${eur(-p.free)}`) : 'Noch keine Verträge eingetragen', icon: 'banknote', level: p.free < 0 ? 'warn' : 'good' };
}

/* Nach einem Kauf: was jetzt noch da ist */
export function afterBuy(S, today) {
  const p = purse(S, today);
  return { p, text: `Noch ${eur(p.cash)} in bar`, extra: p.free < 0 && p.list.length ? `Für Rechnungen fehlen ${E(-p.free)}` : '', ratio: p.cash > 0 ? Math.max(0, p.free) / p.cash : 0, level: p.cash < 0 || p.free < 0 ? 'alert' : p.free < p.cash * 0.2 ? 'warn' : 'good' };
}
