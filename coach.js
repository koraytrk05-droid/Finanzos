/* Finanzos – Erinnerungen. Kurze Sätze, die sich nach deinem Stand, der Uhrzeit und deinem gewählten Ton richten. */

import { allowance, balanceAt, budgetStatus, catOf, goalStatus, streak, upcoming } from './engine.js';
import { addDays, dayLabel, daysBetween, eur, pct, plural, sum, weekday, ymOf } from './util.js';

export const TONES = { locker: 'Locker', sachlich: 'Sachlich', streng: 'Streng' };
export const REMINDERS = { rest: 'Was heute noch übrig ist', bar: 'Bargeld', plan: 'Abbuchungen und Gehalt', eintragen: 'Eintragen nicht vergessen', erfolg: 'Erfolge und Sparziele' };

const E = (v) => eur(v, { round: Math.abs(v) >= 10000 });

/* Hauptsatz zum Tageswert */
export function restLine(a, tone = 'locker', hour = new Date().getHours()) {
  const v = E(Math.abs(a.rest)), next = a.tomorrow != null ? E(a.tomorrow) : null;
  const L = {
    none: { locker: ['Leg los', 'Trag dein erstes Konto oder dein Bargeld ein.'], sachlich: ['Kein Konto vorhanden', 'Lege ein Konto oder Bargeld an.'], streng: ['Ohne Zahlen kein Plan', 'Trag jetzt dein erstes Konto ein.'] },
    leer: { locker: ['Heute besser nichts ausgeben', 'Alles bis zum nächsten Geld ist schon verplant.'], sachlich: ['Kein Spielraum heute', 'Das verfügbare Geld ist vollständig verplant.'], streng: ['Null Euro. Punkt.', 'Dein Geld ist verplant. Jede Ausgabe fehlt später.'] },
    drueber: { locker: [`${v} drüber`, next ? `Kein Drama. Morgen sind es wieder ${next}.` : 'Kein Drama, morgen geht es neu los.'], sachlich: [`${v} über dem Tageswert`, next ? `Neuer Wert ab morgen: ${next} pro Tag.` : 'Der Zeitraum endet heute.'], streng: [`${v} zu viel`, next ? `Das kostet dich ab morgen: nur noch ${next} am Tag.` : 'Heute ist Schluss mit Ausgeben.'] },
    knapp: { locker: [`Nur noch ${v} für heute`, 'Wird eng, aber passt noch.'], sachlich: [`Noch ${v} für heute`, `${pct(1 - a.ratio)} des Tageswerts sind verbraucht.`], streng: [`${v}. Mehr nicht.`, 'Überleg dir gut, ob du das heute brauchst.'] },
    halb: { locker: [`Noch ${v} für heute`, 'Gut die Hälfte ist weg, du liegst noch im Plan.'], sachlich: [`Noch ${v} für heute`, `${E(a.spent)} von ${E(a.per)} ausgegeben.`], streng: [`Noch ${v}`, 'Die Hälfte ist weg. Teil dir den Rest ein.'] },
    frei: { locker: [`${v} für heute`, a.spent ? 'Läuft. Du liegst gut im Plan.' : hour < 11 ? 'Guter Start. Noch nichts ausgegeben.' : hour >= 20 ? 'Den ganzen Tag nichts ausgegeben. Stark.' : 'Noch nichts ausgegeben heute.'], sachlich: [`${v} für heute verfügbar`, a.spent ? `${E(a.spent)} von ${E(a.per)} ausgegeben.` : 'Heute noch keine Ausgabe eingetragen.'], streng: [`${v} für heute`, a.spent ? 'Im Rahmen. Bleib dabei.' : 'Noch nichts weg. Lass es dabei.'] },
  }[a.state];
  return L[tone] || L.locker;
}

export const basisText = (a, today) => a.basis === 'limit' ? 'dein eigenes Tageslimit' : a.basis === 'budget' ? `dein Monatsbudget, verteilt auf ${plural(a.days, 'Tag', 'Tage')}` : a.income ? `dein Geld bis zum nächsten Eingang ${dayLabel(a.income.date, today).toLowerCase() === 'morgen' ? 'morgen' : `in ${plural(daysBetween(today, a.income.date), 'Tag', 'Tagen')}`}` : `dein Geld bis Monatsende, ${plural(a.days, 'Tag', 'Tage')}`;

export function coach(S, today, hour = new Date().getHours()) {
  const set = S.settings, tone = set.tone || 'locker', off = new Set(set.remindOff || []), out = [];
  const add = (kind, id, level, icon, title, text, action) => { if (!off.has(kind)) out.push({ kind, id, level, icon, title, text, action }); };
  const a = allowance(S, today), [t1, t2] = restLine(a, tone, hour), T = (l, s, x) => ({ locker: l, sachlich: s, streng: x })[tone] || l;
  add('rest', 'rest', { frei: 'good', halb: 'good', knapp: 'warn', drueber: 'alert', leer: 'alert', none: 'info' }[a.state], 'gauge', t1, t2, a.state === 'none' ? { label: 'Konto anlegen', act: 'newAccount' } : { label: 'So wird gerechnet', act: 'explainRest' });

  /* Fällig und bald fällig */
  const plan = upcoming(S, today, addDays(today, 8)), open = plan.filter((x) => x.kind !== 'tx' && x.date <= today && !(x.ref.autoBook || x.ref.auto));
  if (open.length) add('plan', 'offen', 'warn', 'calendar-clock', open.length === 1 ? `${open[0].name || 'Zahlung'} bestätigen` : `${open.length} Zahlungen bestätigen`, `${E(sum(open, (x) => x.amount))} waren fällig. Schon passiert?`, { label: 'Ansehen', href: '#/zahlungen' });
  const tmr = plan.filter((x) => x.date === addDays(today, 1) && x.type === 'expense');
  if (tmr.length) add('plan', 'morgen', 'info', 'calendar', `Morgen gehen ${E(sum(tmr, (x) => x.amount))} ab`, tmr.slice(0, 3).map((x) => x.name || 'Zahlung').join(', ') + (tmr.length > 3 ? ' und weitere' : '') + '. Ist schon eingerechnet.', { label: 'Zahlungen', href: '#/zahlungen' });
  if (a.income) {
    const n = daysBetween(today, a.income.date);
    if (n <= 7) add('plan', 'geld', 'good', 'arrow-down-left', n === 1 ? 'Morgen kommt Geld' : `Noch ${n} Tage bis ${a.income.name || 'Geldeingang'}`, `${E(a.income.amount)} sind angekündigt.${a.basis === 'geld' && a.per > 0 ? ` Bis dahin ${E(a.per)} am Tag.` : ''}`, { label: 'Zahlungen', href: '#/zahlungen' });
  }

  /* Bargeld */
  const cash = S.accounts.find((x) => x.type === 'bar' && !x.archived);
  if (cash) {
    const b = balanceAt(S, cash, today), last = S.transactions.filter((t) => t.accountId === cash.id || t.toAccountId === cash.id).reduce((m, t) => (t.date > m && t.date <= today ? t.date : m), cash.openingDate), idle = daysBetween(last, today);
    if (b < 0) add('bar', 'bar-minus', 'alert', 'banknote', 'Bargeld steht im Minus', 'Da fehlt eine Abhebung. Zähl kurz nach.', { label: 'Bargeld zählen', act: 'countCash' });
    else if (b < 1000) add('bar', 'bar-leer', 'warn', 'banknote', `Nur noch ${eur(b)} in bar`, T('Zeit für den Geldautomaten?', 'Eintrag bei der nächsten Abhebung nicht vergessen.', 'Danach bleibt der Geldbeutel zu.'), { label: 'Bargeld', href: '#/bargeld' });
    else if (idle >= 5) add('bar', 'bar-zaehlen', 'info', 'banknote', `Noch ${eur(b)} in bar?`, `Seit ${idle} Tagen kein Eintrag. Einmal zählen, dann stimmt es wieder.`, { label: 'Bargeld zählen', act: 'countCash' });
  } else if (S.accounts.length) add('bar', 'bar-neu', 'tip', 'banknote', 'Bargeld mitzählen', 'Trag ein, was im Geldbeutel ist. Jeder Barkauf wird dann automatisch abgezogen.', { label: 'Bargeld eintragen', act: 'countCash' });

  /* Lange nichts eingetragen */
  const lastTx = S.transactions.filter((t) => t.source !== 'auto' && t.date <= today).reduce((m, t) => (t.date > m ? t.date : m), '');
  if (lastTx) {
    const n = daysBetween(lastTx, today);
    if (n >= 2) add('eintragen', 'luecke', 'warn', 'pencil', `Seit ${n} Tagen nichts eingetragen`, T('War da wirklich nichts? Kurz nachtragen dauert zehn Sekunden.', 'Fehlende Ausgaben verfälschen den Tageswert.', 'Ohne Einträge sind die Zahlen wertlos. Trag nach.'), { label: 'Nachtragen', act: 'newTx' });
    else if (n === 1 && hour >= 18 && !a.spent) add('eintragen', 'abend', 'info', 'pencil', 'Heute schon alles drin?', 'Bäcker, Kaffee, Parken: Kleines vergisst man schnell.', { label: 'Eintragen', act: 'newTx' });
  }

  /* Budgets */
  const b = budgetStatus(S, ymOf(today), today).filter((x) => x.id !== 'total' && x.state !== 'ok')[0];
  if (b) add('rest', 'b-' + b.id, b.state === 'over' ? 'alert' : 'warn', catOf(S, b.id)?.icon || 'gauge', b.state === 'over' ? `${catOf(S, b.id)?.name}: ${E(-b.left)} drüber` : `${catOf(S, b.id)?.name}: noch ${E(b.left)}`, b.state === 'over' ? 'Das Monatslimit ist erreicht.' : `Das sind ${E(b.perDay)} am Tag bis Monatsende.`, { label: 'Budgets', href: '#/budgets' });

  /* Erfolge */
  const st = streak(S, today);
  if (st >= 3) add('erfolg', 'serie', 'good', 'flame', `${st} Tage in Folge im Rahmen`, T('Weiter so, die Serie lebt.', 'Kein Tag über dem Tageswert.', 'Nicht nachlassen.'), { label: 'Analysen', href: '#/analysen' });
  const g = S.goals.map((x) => ({ g: x, s: goalStatus(S, x, today) })).filter((x) => !x.s.done).sort((x, y) => y.s.ratio - x.s.ratio)[0];
  if (g && g.s.ratio >= 0.05) add('erfolg', 'ziel', 'info', 'target', `${g.g.name}: ${pct(g.s.ratio)}`, `Noch ${E(g.s.left)} bis zum Ziel.${a.state === 'frei' && a.rest >= 1000 && hour >= 18 ? ` ${E(Math.floor(a.rest / 200) * 100)} von heute würden dich näher bringen.` : ''}`, { label: 'Sparziel', href: '#/ziel/' + g.g.id });
  if (weekday(today) === 4 && a.basis !== 'limit' && a.per > 0 && a.days > 2) add('rest', 'wochenende', 'info', 'sparkles', `${E(a.per * 2 + Math.max(0, a.rest))} bis Sonntag`, T('Damit lässt sich ein Wochenende planen.', 'Tageswerte von heute bis Sonntag.', 'Nicht alles am Freitag ausgeben.'), { label: 'So wird gerechnet', act: 'explainRest' });

  const rank = { alert: 0, warn: 1, good: 2, info: 3, tip: 4 };
  const head = out.filter((x) => x.id === 'rest'), rest = out.filter((x) => x.id !== 'rest').sort((x, y) => rank[x.level] - rank[y.level]);
  return [...head, ...rest];
}

/* Satz direkt nach einem Kauf */
export function afterBuy(S, today, tone = S.settings.tone || 'locker') {
  const a = allowance(S, today), v = E(Math.abs(a.rest));
  if (a.state === 'none' || a.state === 'leer') return { a, text: 'Gespeichert' };
  if (a.rest < 0) return { a, text: { locker: `${v} drüber für heute`, sachlich: `${v} über dem Tageswert`, streng: `${v} zu viel heute` }[tone] };
  return { a, text: { locker: `Noch ${v} für heute`, sachlich: `Verbleibend heute: ${v}`, streng: `Noch ${v}. Mehr nicht.` }[tone] };
}
