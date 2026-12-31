/* Finanzos – Finanzassistent.
   Arbeitet mit festen, nachvollziehbaren Regeln auf deinen eigenen Daten. Keine KI, kein Internet.
   Er liest nur: Es gibt hier keine Funktion, die Geld bewegt oder Einträge ändert. */

import { INTERVALS } from './data.js';
import { findMerchant, takeAmount } from './parser.js';
import {
  budgetStatus, budgetSuggestion, cancelBy, catOf, compareMonths, contractPayments, contractRuns, contractTotals, costList,
  detectSubscriptions, duplicates, fixedCosts, forecast, goalStatus, isFixed, monthlyOf, monthsBack, monthStats, purse,
  unusual, upcoming, yearlyOf,
} from './engine.js';
import { addDays, dateLong, dateShort, dayLabel, daysBetween, eur, groupBy, inDays, monthEnd, monthName, MONTHS, monthStart, normKey, pct, plural, sum, todayISO, weekday, ymAdd, ymOf } from './util.js';

const RANK = { alert: 0, warn: 1, tip: 2, info: 3, good: 4 };

/* ---------- Hinweise ---------- */

export function insights(S, today = todayISO()) {
  const out = [], ym = ymOf(today), day = +today.slice(8), prev = ymAdd(ym, -1);
  const add = (id, level, icon, title, text, why, action) => out.push({ id, level, icon, title, text, why, action });
  const st = monthStats(S, ym, today), pm = monthStats(S, prev, today);
  const nameOf = (id) => catOf(S, id)?.name || 'Ohne Kategorie';

  /* Offene Zahlungen */
  const plan30 = upcoming(S, today, addDays(today, 30));
  const open = plan30.filter((x) => x.kind === 'contract' && x.date <= today && !x.ref.autoBook);
  if (open.length) add('open', 'warn', 'calendar-clock', open.length === 1 ? `${open[0].name} ist fällig` : `${open.length} Zahlungen warten auf Bestätigung`,
    `${eur(sum(open, (x) => x.amount))} insgesamt. Trag ein, ob die ${open.length === 1 ? 'Zahlung' : 'Zahlungen'} erfolgt ${open.length === 1 ? 'ist' : 'sind'}, damit dein Bargeld stimmt.`,
    'Diese Termine sind erreicht und werden nicht automatisch eingetragen.', { label: 'Zahlungen ansehen', href: '#/zahlungen' });

  /* Bargeld reicht nicht */
  const pu = purse(S, today);
  if (pu.cash < 0) add('neg', 'alert', 'triangle-alert', 'Dein Bargeld steht im Minus', `Aktueller Stand: ${eur(pu.cash)}. Da fehlt ein Eintrag. Zähl kurz nach.`, 'Dein Startbetrag und alle Einträge.', { label: 'Bargeld öffnen', href: '#/bargeld' });
  else if (pu.gap) add('low', 'alert', 'triangle-alert', 'Dein Bargeld reicht voraussichtlich nicht', `Am ${dateLong(pu.gap.date)} fehlen ${eur(pu.gap.missing)}, wenn ${pu.gap.name} fällig ist.`, 'Dein Bargeld plus angekündigtes Geld, minus alle Rechnungen der nächsten 30 Tage. Spontane Käufe sind noch nicht enthalten.', { label: 'Rechnungen ansehen', href: '#/zahlungen' });

  /* Budgets */
  for (const b of budgetStatus(S, ym, today).sort((x, y) => (y.state === 'over') - (x.state === 'over'))) {
    const n = b.id === 'total' ? 'Monatsbudget' : `Budget ${nameOf(b.id)}`, act = { label: 'Budgets öffnen', href: '#/budgets' };
    if (b.state === 'over') add(`bo_${b.id}_${ym}`, 'warn', 'gauge', `${n} überschritten`, `${eur(b.spent)} von ${eur(b.amount)} ausgegeben, ${eur(-b.left)} über dem Limit.`, 'Alle Ausgaben dieses Monats in diesem Bereich.', act);
    else if (b.state === 'warn') add(`bw_${b.id}_${ym}`, 'warn', 'gauge', `${n} zu ${pct(Math.floor(b.ratio * 100) / 100)} verbraucht`, `Noch ${eur(b.left)} übrig, das sind ${eur(b.perDay)} pro Tag bis Monatsende.`, 'Hinweis ab 80 % des Limits.', act);
    else if (b.projected && b.projected > b.amount * 1.05 && day >= 8) add(`bp_${b.id}_${ym}`, 'tip', 'gauge', `${n} wird voraussichtlich knapp`, `Beim bisherigen Tempo landest du bei etwa ${eur(b.projected, { round: true })} statt ${eur(b.amount, { round: true })}. Mit ${eur(b.perDay)} pro Tag bleibst du im Rahmen.`, `Bisherige Ausgaben geteilt durch ${day} Tage, hochgerechnet auf ${b.days} Tage.`, act);
  }

  /* Verträge */
  const tot = contractTotals(S, today);
  for (const c of S.contracts) {
    const act = { label: 'Vertrag öffnen', href: '#/abo/' + c.id }, by = cancelBy(c), pays = contractPayments(S, c, today);
    if (contractRuns(c, today) && by && (c.status === 'aktiv' || c.status === 'vorgemerkt' || c.status === 'unbekannt')) {
      const n = daysBetween(today, by);
      if (n >= 0 && n <= 45) add('kf_' + c.id + by, c.status === 'vorgemerkt' || n <= 14 ? 'alert' : 'warn', 'calendar-x', `${c.provider}: Kündigungsfrist endet ${inDays(by, today)}`, `Spätester Tag ist der ${dateLong(by)}. Es geht um ${eur(yearlyOf(c.amount, c.interval))} im Jahr.`, 'Kündigungsdatum aus deinem Vertragseintrag.', act);
      else if (n < 0 && c.status === 'vorgemerkt') add('kv_' + c.id + by, 'alert', 'calendar-x', `${c.provider}: Kündigungsdatum verstrichen`, `Die Kündigung ist nur vorgemerkt, nicht bestätigt. Der ${dateLong(by)} ist vorbei. Prüfe, ob du gekündigt hast.`, 'Status „Kündigung vorgemerkt“ und Datum in der Vergangenheit.', act);
    }
    if (c.status === 'vorgemerkt' && !by) add('km_' + c.id, 'tip', 'calendar-x', `${c.provider}: Kündigung noch offen`, `Vorgemerkt, aber nicht bestätigt. Bis dahin laufen ${eur(monthlyOf(c.amount, c.interval))} pro Monat weiter.`, 'Status „Kündigung vorgemerkt“.', act);
    if (c.status === 'unbekannt') add('ku_' + c.id, 'info', 'circle-help', `${c.provider}: Status klären`, 'Du hast den Status als unbekannt eingetragen. Prüfe, ob der Vertrag noch läuft.', 'Status „unbekannt“.', act);
    if (c.termEnd && c.termEnd < today && (c.status === 'aktiv')) add('lz_' + c.id + c.termEnd, 'info', 'calendar-clock', `${c.provider}: Laufzeit ist abgelaufen`, `Eingetragen war der ${dateLong(c.termEnd)}. Prüfe, ob sich der Vertrag verlängert hat, und trag das neue Datum ein.`, 'Laufzeitende aus deinem Vertragseintrag.', act);
    const after = c.endsOn && (c.status === 'gekuendigt' || c.status === 'abgelaufen')
      ? S.transactions.find((t) => t.type === 'expense' && t.date > c.endsOn && t.date <= today && normKey(t.merchant) === normKey(c.provider)) : null;
    if (after) add('ka_' + after.id, 'alert', 'triangle-alert', `${c.provider} hat trotz Kündigung abgebucht`, `${eur(after.amount)} am ${dateLong(after.date)}, Vertragsende war der ${dateLong(c.endsOn)}. Halte deine Kündigungsbestätigung bereit.`, 'Buchung beim gleichen Anbieter nach dem Vertragsende.', act);
    if (contractRuns(c, today) && pays.length >= 1 && pays[0].amount > c.amount * 1.01) add('pe_' + pays[0].id, 'warn', 'trending-up', `${c.provider} ist teurer geworden`, `Zuletzt ${eur(pays[0].amount)} statt ${eur(c.amount)}. Aufs Jahr gerechnet sind das ${eur(yearlyOf(pays[0].amount - c.amount, c.interval))} mehr.`, 'Letzte Zahlung verglichen mit dem Betrag im Vertrag.', act);
  }
  if (tot.unused.length) add('nutz', 'tip', 'scissors', `${eur(tot.savings, { round: true })} im Jahr möglich`, `${tot.unused.map((c) => c.provider).slice(0, 3).join(', ')}${tot.unused.length > 3 ? ' und weitere' : ''}: Du nutzt ${tot.unused.length === 1 ? 'diesen Vertrag' : 'diese Verträge'} selten oder nie.`, 'Jahreskosten aller laufenden Verträge, die du als „selten“ oder „nie“ genutzt markiert hast.', { label: 'Verträge ansehen', href: '#/abos' });
  for (const g of tot.groups) add('grp_' + g.name + g.items.length, 'tip', 'layers', `${g.items.length} Dienste für ${g.name}`, `${g.items.map((c) => c.provider).join(', ')} kosten zusammen ${eur(g.yearly, { round: true })} im Jahr. Abwechselnd buchen statt parallel spart einen Teil davon.`, 'Mehrere laufende Verträge aus derselben Gruppe.', { label: 'Verträge ansehen', href: '#/abos' });
  const subs = detectSubscriptions(S, today);
  if (subs.length) add('sub_' + subs.map((s) => s.key).join('_').slice(0, 60), 'tip', 'repeat', subs.length === 1 ? `${subs[0].name} sieht nach einem Vertrag aus` : `${subs.length} mögliche Verträge gefunden`, subs.slice(0, 3).map((s) => `${s.name} ${eur(s.amount)} ${INTERVALS[s.interval].per}`).join(', ') + '. Bestätige oder verwirf die Vorschläge.', 'Gleicher Händler, ähnlicher Betrag, regelmäßiger Abstand.', { label: 'Vorschläge prüfen', href: '#/abos' });

  /* Auffällige Ausgaben */
  for (const u of unusual(S, today).slice(0, 3)) add('un_' + u.tx.id, 'warn', 'search', `Ungewöhnlich hoch: ${u.tx.merchant || nameOf(u.tx.categoryId)}`, `${eur(u.tx.amount)} am ${dateShort(u.tx.date, today)}. Üblich sind hier etwa ${eur(u.usual, { round: true })}.`, u.kind === 'shop' ? 'Vergleich mit deinen früheren Buchungen bei diesem Händler.' : 'Vergleich mit deinen früheren Buchungen in dieser Kategorie.', { label: 'Eintrag ansehen', act: 'editTx', id: u.tx.id });
  for (const d of duplicates(S, today).slice(0, 2)) add('du_' + d.tx.id, 'warn', 'copy', `Doppelt eingetragen? ${d.tx.merchant}`, `Zweimal ${eur(d.tx.amount)} innerhalb eines Tages (${dateShort(d.other.date, today)} und ${dateShort(d.tx.date, today)}).`, 'Gleicher Händler und Betrag an aufeinanderfolgenden Tagen.', { label: 'Eintrag ansehen', act: 'editTx', id: d.tx.id });

  /* Entwicklung einzelner Kategorien, jeweils bis zum gleichen Monatstag */
  if (day >= 8) {
    const past = monthsBack(prev, 3).filter((m) => monthStats(S, m, today).count >= 5);
    if (past.length >= 2) {
      const avg = new Map();
      for (const m of past) for (const x of compareMonths(S, m, '0000-00', today, day)) avg.set(x.categoryId, (avg.get(x.categoryId) || 0) + x.a / past.length);
      const cur = compareMonths(S, ym, '0000-00', today, day).filter((x) => !catOf(S, x.categoryId)?.fixed);
      const up = cur.map((x) => ({ ...x, avg: avg.get(x.categoryId) || 0 })).filter((x) => x.avg > 2000 && x.a > x.avg * 1.35 && x.a - x.avg > 2500).sort((a, b) => (b.a - b.avg) - (a.a - a.avg))[0];
      if (up) add(`cu_${up.categoryId}_${ym}`, 'tip', 'trending-up', `Mehr für ${nameOf(up.categoryId)} als sonst`, `${eur(up.a, { round: true })} bis zum ${day}., üblich sind zu diesem Zeitpunkt ${eur(up.avg, { round: true })}.`, `Durchschnitt der letzten ${past.length} Monate bis zum gleichen Tag.`, { label: 'Einträge ansehen', href: `#/buchungen?cat=${up.categoryId}&m=${ym}` });
      const down = cur.map((x) => ({ ...x, avg: avg.get(x.categoryId) || 0 })).filter((x) => x.avg > 5000 && x.a < x.avg * 0.7).sort((a, b) => (a.a - a.avg) - (b.a - b.avg))[0];
      if (down && day >= 15) add(`cd_${down.categoryId}_${ym}`, 'good', 'trending-down', `Weniger für ${nameOf(down.categoryId)}`, `${eur(down.avg - down.a, { round: true })} unter deinem üblichen Stand am ${day}. des Monats.`, `Durchschnitt der letzten ${past.length} Monate bis zum gleichen Tag.`, { label: 'Analysen öffnen', href: '#/analysen' });
    }
  }
  /* Viele kleine Beträge */
  const small = S.transactions.filter((t) => t.type === 'expense' && t.date.startsWith(ym) && t.date <= today && t.amount < 1000 && !isFixed(S, t));
  for (const [cid, l] of groupBy(small, (t) => t.categoryId)) if (l.length >= 8 && sum(l, (t) => t.amount) >= 3000) add(`kl_${cid}_${ym}`, 'tip', 'coins', `${l.length} kleine Ausgaben, ${eur(sum(l, (t) => t.amount), { round: true })} zusammen`, `${nameOf(cid)}: im Schnitt ${eur(sum(l, (t) => t.amount) / l.length)}. Jede zweite weglassen spart rund ${eur((sum(l, (t) => t.amount) / 2 / day) * 365, { round: true })} im Jahr.`, 'Einzelbeträge unter 10 € in diesem Monat, aufs Jahr hochgerechnet.', { label: 'Einträge ansehen', href: `#/buchungen?cat=${cid}&m=${ym}` });

  /* Prognose, Fixkosten, Sparquote */
  const f = forecast(S, today);
  if (f.quality !== 'keine' && f.quality !== 'grob' && f.income > 0 && f.result < 0) add('pg_' + ym, 'warn', 'trending-down', 'Der Monat endet voraussichtlich im Minus', `Erwartet: ${eur(f.income, { round: true })} Einnahmen, ${eur(f.expense, { round: true })} Ausgaben. Es fehlen ${eur(-f.result, { round: true })}.`, 'Bisherige Buchungen, geplante Rechnungen und dein übliches Tempo bei variablen Ausgaben.', { label: 'Prognose ansehen', href: '#/analysen' });
  const fix = fixedCosts(S, today), months = monthsBack(prev, 3).map((m) => monthStats(S, m, today)).filter((m) => m.income > 0);
  const avgInc = months.length ? sum(months, (m) => m.income) / months.length : 0;
  if (avgInc && fix.monthly > avgInc * 0.5) add('fx_' + ym, 'tip', 'lock', `Fixkosten binden ${pct(fix.monthly / avgInc)} deiner Einnahmen`, `${eur(fix.monthly, { round: true })} im Monat sind fest verplant. Eine verbreitete Faustregel nennt 50 % als Obergrenze.`, 'Laufende Verträge im Verhältnis zu deinen durchschnittlichen Einnahmen.', { label: 'Verträge ansehen', href: '#/abos' });
  if (months.length >= 2) {
    const r = sum(months, (m) => m.result) / sum(months, (m) => m.income);
    if (r >= 0.2) add('sq_' + ym, 'good', 'sprout', `Starke Sparquote: ${pct(r)}`, `In den letzten ${months.length} Monaten blieben im Schnitt ${eur(sum(months, (m) => m.result) / months.length, { round: true })} übrig.`, 'Einnahmen minus Ausgaben, geteilt durch Einnahmen.', { label: 'Analysen öffnen', href: '#/analysen' });
    else if (r < 0.05) add('sq_' + ym, 'tip', 'sprout', r < 0 ? 'Du gibst mehr aus, als reinkommt' : `Sparquote zuletzt nur ${pct(r)}`, `${months.length === 1 ? 'Im letzten Monat' : `In den letzten ${months.length} Monaten`} lag das Ergebnis im Schnitt bei ${eur(sum(months, (m) => m.result) / months.length, { round: true })}. Leg gleich einen festen Betrag zur Seite, wenn Geld kommt.`, 'Einnahmen minus Ausgaben, geteilt durch Einnahmen.', { label: 'Analysen öffnen', href: '#/analysen' });
  }

  /* Sparziele */
  for (const g of S.goals) {
    const s = goalStatus(S, g, today), act = { label: 'Sparziel öffnen', href: '#/ziel/' + g.id };
    if (s.done) add('zd_' + g.id, 'good', 'target', `Ziel erreicht: ${g.name}`, `${eur(s.saved)} von ${eur(g.target)} gespart.`, 'Gesparter Betrag im Vergleich zum Ziel.', act);
    else if (s.state === 'behind') add('zb_' + g.id + ym, 'tip', 'target', `${g.name}: Tempo reicht noch nicht`, `Mit ${eur(s.needed)} pro Monat schaffst du es bis ${dateLong(g.date)}. Aktuell ${s.basis === 'ist' ? 'sparst' : 'planst'} du ${eur(s.basis === 'ist' ? s.rate : g.monthly)}.`, 'Restbetrag geteilt durch die verbleibenden Monate.', act);
  }

  /* Budgetvorschlag */
  if (!S.budgets.length && months.length) {
    const cats = [...pm.byCategory].filter(([id]) => !catOf(S, id)?.fixed).sort((a, b) => b[1] - a[1])[0];
    const v = cats && budgetSuggestion(S, cats[0], today);
    if (v) add('bs_' + cats[0], 'tip', 'gauge', `Budget für ${nameOf(cats[0])} festlegen`, `Dein größter beeinflussbarer Posten: zuletzt rund ${eur(v, { round: true })} im Monat. Ein Limit zeigt dir früh, wenn es mehr wird.`, 'Durchschnitt der letzten Monate.', { label: 'Budgets öffnen', href: '#/budgets' });
  }

  /* Rückblick zum Monatsanfang */
  if (day <= 5 && pm.count) add('rb_' + prev, 'info', 'calendar', `Rückblick ${monthName(prev, false)}`, `${eur(pm.income, { round: true })} Einnahmen, ${eur(pm.expense, { round: true })} Ausgaben, Ergebnis ${eur(pm.result, { round: true, sign: true })}${pm.rate != null ? `, Sparquote ${pct(pm.rate)}` : ''}.`, 'Alle Buchungen des Vormonats.', { label: 'Analysen öffnen', href: '#/analysen?m=' + prev });

  /* Bald fällig */
  const week = plan30.filter((x) => x.type === 'expense' && x.date > today && x.date <= addDays(today, 7));
  if (week.length) add('w_' + week[0].key, 'info', 'calendar', `${eur(sum(week, (x) => x.amount), { round: true })} in den nächsten 7 Tagen`, week.slice(0, 3).map((x) => `${x.name || 'Zahlung'} ${inDays(x.date, today)}`).join(', ') + (week.length > 3 ? ` und ${week.length - 3} weitere` : '') + '.', 'Deine Verträge und vorgemerkte Einträge.', { label: 'Zahlungen ansehen', href: '#/zahlungen' });

  /* Sicherung */
  const last = S.settings.lastBackup, n = S.transactions.length;
  if ((!last && n >= 15) || (last && daysBetween(last, today) > 30 && n > 0)) add('bk_' + ym, 'warn', 'shield-check', 'Zeit für ein Backup', `${last ? `Das letzte ist ${daysBetween(last, today)} Tage alt.` : 'Du hast noch keins erstellt.'} Deine Daten liegen nur auf diesem iPhone. Löschst du die App, sind sie ohne Backup weg.`, 'Erinnerung alle 30 Tage.', { label: 'Backup erstellen', href: '#/sicherung' });

  const gone = new Set(S.settings.dismissedInsights || []);
  return out.filter((i) => !gone.has(i.id)).sort((a, b) => RANK[a.level] - RANK[b.level]);
}

/* ---------- Fragen beantworten ---------- */

export const EXAMPLES = ['Wie viel brauche ich für alle Rechnungen?', 'Reicht mein Bargeld?', 'Was muss ich demnächst bezahlen?', 'Kann ich mir 50 € leisten?', 'Was habe ich diesen Monat für Lebensmittel ausgegeben?', 'Wo kann ich sparen?', 'Größte Ausgaben diesen Monat', 'Vergleich mit dem Vormonat'];

function period(q, today) {
  const ym = ymOf(today), wd = weekday(today);
  const m = q.match(/letzte[nr]?\s+(\d{1,3})\s+tage/);
  if (m) return { from: addDays(today, -m[1] + 1), to: today, label: `in den letzten ${m[1]} Tagen` };
  if (/vorgestern/.test(q)) return { from: addDays(today, -2), to: addDays(today, -2), label: 'vorgestern' };
  if (/gestern/.test(q)) return { from: addDays(today, -1), to: addDays(today, -1), label: 'gestern' };
  if (/heute/.test(q)) return { from: today, to: today, label: 'heute' };
  if (/(letzte|vergangene|vorige)[nr]?\s+woche/.test(q)) return { from: addDays(today, -wd - 7), to: addDays(today, -wd - 1), label: 'letzte Woche' };
  if (/woche/.test(q)) return { from: addDays(today, -wd), to: today, label: 'diese Woche' };
  if (/(letzte|vergangene|vorige)[nrs]?\s+jahr|vorjahr/.test(q)) { const y = +ym.slice(0, 4) - 1; return { from: `${y}-01-01`, to: `${y}-12-31`, label: `${y}` }; }
  if (/(letzte|vergangene|vorige)[nr]?\s+monat|vormonat/.test(q)) { const p = ymAdd(ym, -1); return { from: monthStart(p), to: monthEnd(p), label: 'im ' + monthName(p) }; }
  const i = MONTHS.findIndex((x) => q.includes(x.toLowerCase()));
  const y = q.match(/\b(20\d{2})\b/);
  if (i >= 0) {
    let p = `${y ? y[1] : ym.slice(0, 4)}-${String(i + 1).padStart(2, '0')}`;
    if (!y && p > ym) p = ymAdd(p, -12);
    return { from: monthStart(p), to: monthEnd(p), label: 'im ' + monthName(p) };
  }
  if (y) return { from: `${y[1]}-01-01`, to: `${y[1]}-12-31`, label: `${y[1]}` };
  if (/jahr/.test(q)) return { from: ym.slice(0, 4) + '-01-01', to: today, label: 'dieses Jahr' };
  if (/insgesamt|gesamt|jemals|bisher/.test(q)) return { from: '0000-01-01', to: today, label: 'insgesamt' };
  return { from: monthStart(ym), to: today, label: 'diesen Monat' };
}

function subject(S, q) {
  const padded = ' ' + q + ' ';
  const words = q.split(/[\s,.?!]+/);
  const hit = findMerchant(q);
  const own = [...new Set(S.transactions.map((t) => t.merchant).filter((m) => m && m.length > 2))].filter((m) => padded.includes(' ' + m.toLowerCase() + ' ')).sort((a, b) => b.length - a.length)[0];
  if (own || hit) { const n = own || hit.name; return { kind: 'merchant', name: n, key: normKey(n) }; }
  const c = S.categories.find((x) => q.includes(x.name.toLowerCase()) || x.name.toLowerCase().split(/[ &,]+/).some((w) => w.length > 3 && words.includes(w)) || x.keywords?.some((k) => k.length > 3 && words.includes(k)));
  return c ? { kind: 'category', name: c.name, id: c.id, type: c.kind } : null;
}

const ans = (title, text, rows = [], action = null) => ({ title, text, rows, action });
const txRow = (t, today) => ({ label: t.merchant || 'Ohne Namen', sub: dayLabel(t.date, today), value: eur(t.amount) });

export function answer(S, question, today = todayISO()) {
  const q = String(question).toLowerCase().replace(/[?!]/g, ' ').replace(/\s+/g, ' ').trim();
  const has = (re) => re.test(q);
  if (!q) return null;
  const ym = ymOf(today), p = period(q, today), sub = subject(S, q);
  const name = (id) => catOf(S, id)?.name || 'Ohne Kategorie';
  const inP = (t) => t.date >= p.from && t.date <= p.to && t.date <= today;

  if (has(/überweis|schick|sende|bezahl(e|en)? (die|meine|das)|kündige/) && !has(/überwiesen|wie viel|wieviel|was|habe ich/)) return ans('Das kann ich nicht', 'Ich kann kein Geld bewegen und keine Verträge kündigen. Ich lese nur deine Daten und erkläre sie. Bezahlen und kündigen musst du selbst, direkt beim Anbieter.');

  const pu = purse(S, today), toBills = { label: 'Rechnungen ansehen', href: '#/zahlungen' };
  if (has(/leisten|drin|kaufen/) && takeAmount(' ' + q + ' ').amount) {
    const v = takeAmount(' ' + q + ' ').amount, left = pu.free - v;
    return ans(v > pu.cash ? `${eur(v)} hast du nicht in bar` : left < 0 ? `${eur(v)} fehlen dir dann für Rechnungen` : `${eur(v)} passen rechnerisch`,
      left < 0 ? 'Nach allen Rechnungen der nächsten 30 Tage bleibt dafür nicht genug übrig.' : 'Alle Rechnungen der nächsten 30 Tage wären weiter gedeckt. Die Entscheidung liegt bei dir.',
      [{ label: 'Bargeld', value: eur(pu.cash) }, { label: 'Rechnungen in 30 Tagen', value: eur(-pu.needCash) }, { label: 'Dein Kauf', value: eur(-v) }, { label: left < 0 ? 'Es fehlen' : 'Bleibt übrig', value: eur(Math.abs(left)), strong: true }], toBills);
  }
  if (has(/(alle|meine|gesamt|insgesamt|zusammen).*(rechnung|vertr|abo)|(rechnung|vertr|abo).*(insgesamt|zusammen|kosten)|brauche ich|wie viel brauch/)) {
    const l = costList(S, today);
    return ans(l.length ? `${eur(pu.monthly)} im Monat für alle Rechnungen` : 'Noch keine Verträge', l.length ? `${plural(l.length, 'Vertrag', 'Verträge')}, ${eur(pu.yearly)} im Jahr. In den nächsten 30 Tagen brauchst du ${eur(pu.need)}.` : 'Schick einen Screenshot oder schreib deine Rechnungen auf, dann rechne ich sie zusammen.', l.map((x) => ({ label: x.c.provider, sub: `${INTERVALS[x.c.interval].name}${x.c.nextPayment ? `, ${inDays(x.c.nextPayment, today)}` : ''}`, value: eur(x.c.amount) })), { label: 'Verträge ansehen', href: '#/abos' });
  }
  if (has(/verfügbar|zur verfügung|übrig|frei(es)? geld|noch ausgeben|reicht|bargeld|wie viel geld|wieviel geld|kontostand|vermögen/)) {
    return ans(pu.free < 0 ? `Dir fehlen ${eur(-pu.free)}` : `${eur(pu.free)} bleiben übrig`, `Dein Bargeld nach allen Rechnungen der nächsten 30 Tage.${pu.money.length ? ` Angekündigtes Geld (${eur(sum(pu.money, (x) => x.amount))}) ist nicht mitgezählt.` : ''}`, [{ label: 'Bargeld', value: eur(pu.cash) }, ...pu.list.filter((x) => x.accountId === pu.acc?.id).slice(0, 8).map((x) => ({ label: x.name, sub: inDays(x.date, today), value: eur(-x.amount) }))], toBills);
  }
  if (has(/budget/)) {
    const b = budgetStatus(S, ym, today);
    if (!b.length) return ans('Noch keine Budgets', 'Leg ein Limit für den Monat oder für einzelne Kategorien fest, dann behalte ich es im Blick.', [], { label: 'Budgets öffnen', href: '#/budgets' });
    const over = b.filter((x) => x.state === 'over').length;
    return ans(over ? `${plural(over, 'Budget ist', 'Budgets sind')} überschritten` : 'Alle Budgets im Rahmen', `Stand ${dateLong(today)}.`, b.map((x) => ({ label: x.id === 'total' ? 'Monat gesamt' : name(x.id), sub: x.left >= 0 ? `noch ${eur(x.left)}` : `${eur(-x.left)} darüber`, value: pct(x.ratio) })), { label: 'Budgets öffnen', href: '#/budgets' });
  }
  if (has(/ungewöhnlich|auffällig|verdächtig|doppelt/)) {
    const u = unusual(S, today), d = duplicates(S, today);
    return ans(u.length + d.length ? `${plural(u.length + d.length, 'Auffälligkeit', 'Auffälligkeiten')}` : 'Nichts Auffälliges', u.length + d.length ? 'Verglichen mit deinen eigenen früheren Buchungen.' : 'In den letzten 45 Tagen passt alles zu deinem üblichen Muster. Für verlässliche Vergleiche brauche ich mindestens fünf Buchungen je Kategorie.', [...u.map((x) => ({ ...txRow(x.tx, today), sub: `${dayLabel(x.tx.date, today)}, üblich ${eur(x.usual, { round: true })}` })), ...d.map((x) => ({ ...txRow(x.tx, today), sub: 'möglicherweise doppelt' }))]);
  }
  if (has(/spar(en|tipp|potenzial|möglich)|einspar/) && !has(/sparziel|gespart|sparquote/)) {
    const t = contractTotals(S, today), rows = [];
    for (const c of t.unused) rows.push({ label: c.provider, sub: `${c.usage} genutzt`, value: eur(yearlyOf(c.amount, c.interval), { round: true }) + ' / Jahr' });
    const cats = [...monthStats(S, ym, today).byCategory].filter(([id]) => !catOf(S, id)?.fixed).sort((a, b) => b[1] - a[1]).slice(0, 3);
    for (const [id, v] of cats) rows.push({ label: name(id), sub: '10 % weniger als diesen Monat', value: eur(v * 0.1, { round: true }) + ' / Monat' });
    return ans(t.savings ? `Bis zu ${eur(t.savings, { round: true })} im Jahr bei Verträgen` : 'Hier lässt sich ansetzen', rows.length ? 'Zuerst selten genutzte Verträge, danach deine größten beeinflussbaren Kategorien.' : 'Dafür brauche ich mehr Einträge. Markiere außerdem bei deinen Verträgen, wie oft du sie nutzt.', rows, { label: 'Verträge ansehen', href: '#/abos' });
  }
  if (has(/sparquote|gespart/)) {
    const rows = monthsBack(ym, 6).map((m) => monthStats(S, m, today)).filter((m) => m.income || m.expense).reverse();
    const c = monthStats(S, ym, today);
    return ans(c.rate == null ? 'Noch keine Sparquote' : `Sparquote ${pct(c.rate)}`, c.rate == null ? 'Diesen Monat ist noch keine Einnahme eingetragen.' : `Von ${eur(c.income)} Einnahmen sind bisher ${eur(c.result)} übrig.`, rows.map((m) => ({ label: monthName(m.ym), sub: `Ergebnis ${eur(m.result, { round: true })}`, value: pct(m.rate) })));
  }
  if (has(/sparziel|\bziel/)) {
    return ans(S.goals.length ? 'Deine Sparziele' : 'Noch keine Sparziele', S.goals.length ? 'Prognose nach deinem Spartempo der letzten 90 Tage.' : 'Leg ein Ziel an, dann rechne ich aus, wann du es erreichst.', S.goals.map((g) => { const s = goalStatus(S, g, today); return { label: g.name, sub: s.done ? 'erreicht' : s.eta ? `voraussichtlich ${dateLong(s.eta)}` : 'noch keine Prognose', value: pct(s.ratio) }; }), { label: 'Sparziele öffnen', href: '#/ziele' });
  }
  if (has(/prognose|monatsende|ende des monats/)) {
    const f = forecast(S, today);
    return ans(`Voraussichtlich ${eur(f.result, { sign: true, round: true })} im ${monthName(ym, false)}`, f.quality === 'gut' ? 'Berechnet aus deinen Buchungen, geplanten Zahlungen und deinem üblichen Tempo.' : 'Noch eine grobe Schätzung, weil erst wenige Daten vorliegen.', [{ label: 'Einnahmen erwartet', value: eur(f.income, { round: true }) }, { label: 'Ausgaben bisher', value: eur(-f.actualExpense, { round: true }) }, { label: 'Noch geplante Zahlungen', value: eur(-f.planOut, { round: true }) }, { label: 'Übliche Alltagsausgaben', sub: `${eur(f.daily)} pro Tag, ${plural(f.rest, 'Tag', 'Tage')}`, value: eur(-f.variable, { round: true }) }], { label: 'Analysen öffnen', href: '#/analysen' });
  }
  if (has(/anstehend|demnächst|abgebucht|fällig|bezahlen|nächste[nr]? (zahlung|abbuchung|rechnung|tage)|steht an/)) {
    const l = upcoming(S, today, addDays(today, 30));
    return ans(l.length ? `${plural(l.length, 'Zahlung', 'Zahlungen')} in 30 Tagen` : 'Nichts geplant', l.length ? `Ausgaben: ${eur(sum(l.filter((x) => x.type === 'expense'), (x) => x.amount))}` : 'In den nächsten 30 Tagen steht nichts an.', l.slice(0, 8).map((x) => ({ label: x.name || 'Zahlung', sub: inDays(x.date, today), value: eur(x.type === 'income' ? x.amount : -x.amount) })), { label: 'Alle ansehen', href: '#/zahlungen' });
  }
  if (has(/abo|vertrag|verträge|fixkosten/)) {
    const t = contractTotals(S, today), f = fixedCosts(S, today);
    return ans(`${eur(t.monthly)} im Monat`, `${plural(t.running.length, 'laufender Vertrag', 'laufende Verträge')} für ${eur(t.yearly, { round: true })} im Jahr.`, f.items.slice(0, 12).map((i) => ({ label: i.name, sub: INTERVALS[i.ref.interval].name, value: eur(i.ref.amount) })), { label: 'Verträge ansehen', href: '#/abos' });
  }
  if (has(/größte|höchste|teuerste|meiste/) && !has(/kategorie/)) {
    const l = S.transactions.filter((t) => t.type === 'expense' && inP(t) && (!sub || (sub.kind === 'category' ? t.categoryId === sub.id : normKey(t.merchant) === sub.key))).sort((a, b) => b.amount - a.amount).slice(0, 6);
    return ans(l.length ? `Größte Ausgaben ${p.label}` : `Keine Ausgaben ${p.label}`, l.length ? `Spitzenreiter ist ${l[0].merchant || name(l[0].categoryId)} mit ${eur(l[0].amount)}.` : 'Für diesen Zeitraum ist nichts eingetragen.', l.map((t) => txRow(t, today)));
  }
  if (has(/vergleich|verglichen|mehr als|weniger als|veränder|entwick/)) {
    const day = +today.slice(8), prev = ymAdd(ym, -1), rows = compareMonths(S, ym, prev, today, day);
    const a = sum(rows, (r) => r.a), b = sum(rows, (r) => r.b);
    if (!b) return ans('Noch kein Vergleich möglich', `Für ${monthName(prev)} sind keine Ausgaben eingetragen.`);
    return ans(a === b ? 'Genauso viel wie im Vormonat' : `${eur(Math.abs(a - b), { round: true })} ${a > b ? 'mehr' : 'weniger'} als im Vormonat`, `Jeweils bis zum ${day}. des Monats: ${eur(a, { round: true })} gegenüber ${eur(b, { round: true })}.`, rows.slice(0, 6).map((r) => ({ label: name(r.categoryId), sub: `${eur(r.b, { round: true })} auf ${eur(r.a, { round: true })}`, value: eur(r.delta, { sign: true, round: true }) })), { label: 'Analysen öffnen', href: '#/analysen' });
  }
  if (has(/einnahme|verdient|gehalt|bekommen|eingenommen/)) {
    const l = S.transactions.filter((t) => t.type === 'income' && inP(t));
    return ans(`${eur(sum(l, (t) => t.amount))} Einnahmen ${p.label}`, l.length ? plural(l.length, 'Eintrag', 'Einträge') + '.' : 'Für diesen Zeitraum ist keine Einnahme eingetragen.', [...l].sort((a, b) => b.amount - a.amount).slice(0, 6).map((t) => txRow(t, today)));
  }
  if (sub || has(/ausgegeben|ausgabe|ausgaben|gekostet|kosten|bezahlt/)) {
    const type = sub?.type || 'expense';
    const l = S.transactions.filter((t) => t.type === type && inP(t) && (!sub || (sub.kind === 'category' ? t.categoryId === sub.id : normKey(t.merchant).startsWith(sub.key))));
    const v = sum(l, (t) => t.amount), what = sub ? (sub.kind === 'category' ? `für ${sub.name}` : `bei ${sub.name}`) : '';
    if (!l.length) return ans(`Nichts gefunden ${what}`.trim(), `${p.label[0].toUpperCase() + p.label.slice(1)} ist dazu nichts eingetragen.`);
    const rows = sub ? [...l].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6).map((t) => txRow(t, today))
      : [...groupBy(l, (t) => t.categoryId)].map(([id, x]) => [id, sum(x, (t) => t.amount)]).sort((a, b) => b[1] - a[1]).slice(0, 7).map(([id, x]) => ({ label: name(id), sub: pct(x / v), value: eur(x) }));
    return ans(`${eur(v)} ${what} ${p.label}`.replace(/\s+/g, ' '), `${plural(l.length, 'Eintrag', 'Einträge')}, im Schnitt ${eur(v / l.length)}.`, rows);
  }
  return { ...ans('Das habe ich nicht verstanden', 'Ich arbeite mit festen Regeln und kenne nur bestimmte Themen: Ausgaben und Einnahmen nach Zeitraum, Kategorie oder Laden, Bargeld, Rechnungen und Verträge, Prognose, Budgets, Sparziele und Sparmöglichkeiten.'), unknown: true };
}
