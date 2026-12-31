/* Finanzos – Übersicht: Zifferblatt mit deinem Bargeld, Rechnungen, Gesamtkosten und Erinnerungen. */

import { insights } from './assistant.js';
import { chart } from './charts.js';
import { cashLine, coach } from './coach.js';
import { INTERVALS } from './data.js';
import { budgetStatus, catOf, costList, firstDate, monthStats, netWorth, purse, wealthSeries } from './engine.js';
import { dialScale, rosette } from './fx.js';
import { icon } from './icons.js';
import { act, btn, budgetRow, costRow, empty, goalRow, head, hint, more, panel, txRow, ui } from './views.js';
import { addDays, dateShort, daysBetween, esc, eur, eurBig, inDays, isHidden, monthName, plural, ymOf } from './util.js';

export const SECTIONS = {
  erinnerungen: 'Erinnerungen', rechnungen: 'Nächste Rechnungen', kosten: 'Alle Verträge zusammen', letzte: 'Letzte Einträge', monat: 'Einnahmen und Ausgaben',
  budgets: 'Budgets', ziele: 'Sparziele', verlauf: 'Bargeld-Verlauf', assistent: 'Tipps vom Assistenten',
};
/* Seltener gebrauchte Bereiche sind anfangs aus, außer du nutzt sie schon */
const byDefault = (S, id) => (id === 'budgets' ? S.budgets.length > 0 : id === 'ziele' ? S.goals.length > 0 : id !== 'verlauf' && id !== 'assistent');
export function sectionList(S) {
  const saved = (S.settings.sections || []).filter((x) => SECTIONS[x.id]), have = new Set(saved.map((x) => x.id));
  return [...saved, ...Object.keys(SECTIONS).filter((id) => !have.has(id)).map((id) => ({ id, on: byDefault(S, id) }))];
}

const short = (c) => { if (isHidden()) return '•••'; const a = Math.abs(c) / 100, m = c < 0 ? '\u2212' : ''; return m + (a >= 100000 ? Math.round(a / 1000).toLocaleString('de-DE') + ' Tsd.' : Math.round(a).toLocaleString('de-DE')) + ' €'; };
const num = (key, v, o = {}) => `<span class="${o.cls || ''}" ${o.id ? `id="${o.id}"` : ''} data-roll="${key}" data-v="${v}" data-fmt="${o.fmt || 'big'}"${o.up ? ' data-up' : ''}>${o.fmt === 'eur' ? eur(v) : eurBig(v)}</span>`;
const clamp = (x) => Math.max(0, Math.min(1, x || 0));

/* Die drei Anzeigen des Zifferblatts: Bargeld, alle Rechnungen, was übrig bleibt */
function modes(p) {
  const lack = p.free < 0;
  return {
    bar: { label: 'Dein Bargeld', short: 'Bargeld', v: p.cash, ratio: p.cash > 0 ? clamp(p.free / p.cash) : 0, bad: p.cash < 0, over: lack, mood: p.cash < 0 ? 1 : lack ? 0.75 : p.list.length && p.free < p.cash * 0.2 ? 0.4 : 0,
      sub: p.list.length ? (lack ? `für Rechnungen fehlen ${eur(-p.free)}` : `nach Rechnungen bleiben ${eur(p.free)}`) : p.count ? 'nichts fällig' : 'alles frei' },
    kosten: { label: 'Alle Rechnungen im Monat', short: 'Rechnungen', v: p.monthly, ratio: p.monthly ? clamp(p.cash / p.monthly) : 0, over: p.cash < p.monthly, mood: 0.15, sub: p.count ? `${plural(p.count, 'Vertrag', 'Verträge')}, ${eur(p.yearly)} im Jahr` : 'noch keine Verträge' },
    rest: { label: lack ? 'Dir fehlen' : 'Bleibt übrig', short: lack ? 'Fehlt' : 'Übrig', v: Math.abs(p.free), ratio: p.cash > 0 ? clamp(p.free / p.cash) : 0, bad: lack, over: lack, mood: lack ? 1 : 0, sub: `nach allen Rechnungen der nächsten ${p.days} Tage` },
  };
}

const reminder = (r, i) => { const a = r.action; return `<article class="rem ${r.level}" style="--n:${i}"><span class="badge l-${r.level}">${icon(r.icon)}</span><div><h3>${esc(r.title)}</h3><p>${esc(r.text)}</p>${!a ? '' : a.href ? `<a class="link" href="${esc(a.href)}">${esc(a.label)}</a>` : btn((a.act === 'bookDue' ? icon('check') : '') + esc(a.label), a.act, a.data || {}, a.act === 'bookDue' ? 'btn small' : 'link')}</div></article>`; };

/* Karte für eine Rechnung, je näher der Termin, desto wärmer */
export function billCard(S, x, today, i = 0) {
  const n = daysBetween(today, x.date), first = x.date === x.ref.nextPayment;
  return `<article class="card bill ${n <= 0 ? 'b-now' : n <= 3 ? 'b-soon' : 'b-later'}" style="--n:${i}">${rosette(x.ref.id)}<a class="card-t" href="#/abo/${esc(x.ref.id)}">${icon(catOf(S, x.categoryId)?.icon || 'receipt')}<span>${esc(x.name)}</span></a>
    <span class="card-b">${eur(x.amount)}</span><span class="card-f"><span class="card-k">${n < 0 ? `seit ${plural(-n, 'Tag', 'Tagen')} fällig` : n === 0 ? 'heute fällig' : `${dateShort(x.date, today)}, ${inDays(x.date, today)}`}</span>${first && n <= 7 ? btn('Bezahlt', 'bookDue', { kind: 'contract', id: x.ref.id }, 'pay-b') : ''}</span></article>`;
}

export function dashboard(S, today) {
  const p = purse(S, today), M = modes(p), mode = M[ui.dial] ? ui.dial : 'bar', m = M[mode], hour = new Date().getHours();
  const hello = hour < 5 ? 'Gute Nacht' : hour < 11 ? 'Guten Morgen' : hour < 18 ? 'Guten Tag' : 'Guten Abend';
  const n = p.next ? daysBetween(today, p.next.nextPayment) : null;

  const hero = `<div class="hud" data-dial data-mood="${m.mood}">
    <button type="button" class="dial" data-scale="${mode}" data-ratio="${m.ratio.toFixed(4)}" ${act('explain')} aria-label="${esc(m.label)}: ${esc(eur(m.v))}. Berechnung anzeigen">
      ${dialScale(m.ratio, m.over)}<span class="dial-in"><span class="dial-l">${esc(m.label)}</span>${num('dial-' + mode, m.v, { id: 'heroValue', cls: 'dial-n' + (m.bad ? ' bad' : '') + (Math.abs(m.v) >= 1000000 ? ' s3' : Math.abs(m.v) >= 100000 ? ' s2' : ''), up: true })}<span class="dial-s">${esc(m.sub)}</span></span></button>
    <div class="subs">${Object.keys(M).filter((k) => k !== mode).map((k) => `<button type="button" class="sub" ${act('dial', { v: k })}><span class="sub-d" data-scale="s-${k}" data-ratio="${M[k].ratio.toFixed(4)}">${dialScale(M[k].ratio, M[k].over)}<b>${short(M[k].v)}</b></span><span>${M[k].short}</span></button>`).join('')}
      ${p.next ? `<a href="#/zahlungen" class="sub"><span class="sub-d cash${n <= 0 ? ' hot' : ''}">${icon('calendar-clock')}<b>${n < 0 ? 'fällig' : n === 0 ? 'heute' : plural(n, 'Tag', 'Tage')}</b></span><span>Nächste</span></a>` : `<button type="button" ${act('addContracts')} class="sub"><span class="sub-d cash">${icon('image-plus')}<b>neu</b></span><span>Vertrag</span></button>`}</div>
    <p class="say">${esc(cashLine(p, today, S.settings.tone))}</p>
    <div class="quick-a">${[['newTx', 'shopping-basket', 'Gekauft', {}], ['newTx', 'hand-coins', 'Bekommen', { t: 'income' }], ['countCash', 'banknote', 'Zählen', {}], ['addContracts', 'image-plus', 'Vertrag', {}]].map(([a, i, l, d]) => `<button type="button" ${act(a, d)}><span>${icon(i)}</span>${l}</button>`).join('')}</div>
  </div>`;

  const body = sectionList(S).filter((x) => x.on).map((x) => sections[x.id](S, today, p)).join('');
  const lock = ui.locked ? `<button type="button" class="tb" ${act('lockNow')} aria-label="Jetzt sperren">${icon('lock')}</button>` : '';
  return { title: S.settings.name ? `${hello}, ${S.settings.name}` : hello, alt: `${m.short}: ${eur(m.v)}`, hero, body: body || panel(empty('layout-dashboard', 'Alles ausgeblendet', 'Hol dir Bereiche in der Übersicht zurück.', btn('Übersicht anpassen', 'goCustom'))), big: true,
    actions: `${lock}<button type="button" class="tb" ${act('toggleHide')} aria-label="${isHidden() ? 'Beträge anzeigen' : 'Beträge ausblenden'}">${icon(isHidden() ? 'eye-off' : 'eye')}</button>` };
}

const sections = {
  erinnerungen(S, today) {
    const l = coach(S, today);
    return l.length ? `${head('Erinnerungen', more('Einstellen', '#/anpassen'))}<div class="rems">${l.slice(0, 10).map(reminder).join('')}</div>` : '';
  },
  rechnungen(S, today, p) {
    if (!S.contracts.length) return '';
    return `${head(`Nächste ${p.days} Tage`, more('Alle', '#/zahlungen'))}${p.list.length ? `<div class="cards">${p.list.slice(0, 12).map((x, i) => billCard(S, x, today, i)).join('')}</div>` : panel(`<p class="calm">${icon('circle-check')}In den nächsten ${p.days} Tagen musst du nichts bezahlen.</p>`)}`;
  },
  kosten(S, today, p) {
    const l = costList(S, today), once = l.filter((x) => INTERVALS[x.c.interval].once);
    if (!l.length) return `${head('Deine Verträge')}${panel(empty('image-plus', 'Schick mir deine Rechnungen', 'Screenshot auswählen oder reinschreiben. Ich rechne aus, was du insgesamt brauchst und was jede einzeln kostet.', btn('Verträge hinzufügen', 'addContracts')))}`;
    return `${head('Alle Verträge zusammen', more('Alle ansehen', '#/abos'))}<section class="panel sumup"><div class="sum3"><div><span class="lab">Im Monat</span><b>${eur(p.monthly)}</b></div><div><span class="lab">Nächste ${p.days} Tage</span><b>${eur(p.need)}</b></div><div><span class="lab">Im Jahr</span><b>${eur(p.yearly, { round: true })}</b></div></div>
      <div class="bars">${l.slice(0, 6).map((x) => costRow(S, x, today)).join('')}</div>${l.length > 6 ? `<p class="fine">und ${l.length - 6} weitere</p>` : ''}${once.length ? `<p class="fine">Einmalige Rechnungen zählen nur bei den nächsten ${p.days} Tagen mit.</p>` : ''}</section>`;
  },
  letzte(S, today) {
    const l = S.transactions.filter((t) => t.date <= today).sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 4);
    return `${head('Letzte Einträge', l.length ? more('Alle', '#/buchungen') : '')}${l.length ? panel(l.map((t) => txRow(S, t, today)).join(''), 'list') : panel(empty('shopping-basket', 'Noch nichts gekauft', 'Trag deinen ersten Kauf ein. Er wird sofort von deinem Bargeld abgezogen.', btn('Kauf eintragen', 'newTx')))}`;
  },
  monat(S, today, p) {
    const ym = ymOf(today), st = monthStats(S, ym, today); if (!st.count) return '';
    return `${head(monthName(ym), more('Analysen', '#/analysen'))}<section class="panel quad"><a href="#/buchungen?type=income&m=${ym}"><span class="lab">Bekommen</span><b class="in">${eur(st.income, { round: true })}</b></a><a href="#/buchungen?type=expense&m=${ym}"><span class="lab">Ausgegeben</span><b>${eur(st.expense, { round: true })}</b></a></section>`;
  },
  budgets(S, today) {
    const b = budgetStatus(S, ymOf(today), today);
    return `${head('Budgets', b.length ? more('Alle', '#/budgets') : '')}${b.length ? panel(b.slice(0, 4).map((x) => budgetRow(S, x)).join(''), 'list') : panel(empty('gauge', 'Noch kein Budget', 'Mit einem Limit pro Monat merkst du früh, wenn es mehr wird.', btn('Budget festlegen', 'newBudget')))}`;
  },
  ziele(S, today) {
    return `${head('Sparziele', S.goals.length ? more('Alle', '#/ziele') : '')}${S.goals.length ? panel(S.goals.slice(0, 3).map((g) => goalRow(S, g, today)).join(''), 'list') : panel(empty('target', 'Worauf sparst du?', 'Leg ein Ziel an und sieh, wann du es erreichst.', btn('Sparziel anlegen', 'newGoal')))}`;
  },
  verlauf(S, today) {
    const from = [addDays(today, -91), firstDate({ ...S, transactions: [], accounts: S.accounts.filter((a) => a.type === 'bar') }, today)].sort().pop(), pts = wealthSeries(S, from, today);
    if (pts.length < 3) return `${head('Bargeld-Verlauf')}${panel('<p class="fine">Ab dem dritten Tag siehst du hier, wie sich dein Bargeld entwickelt.</p>')}`;
    const d = pts[pts.length - 1].value - pts[0].value;
    return `<a class="panel night gap" href="#/bargeld" id="wealth"><span class="lab">Bargeld, letzte ${plural(daysBetween(from, today), 'Tag', 'Tage')}</span><span class="fc-row"><b>${eur(netWorth(S, today))}</b><span>${eur(d, { sign: true })}</span></span>${chart('line', { points: pts, tone: 'champ', hero: true, height: 110, label: 'Bargeld-Verlauf' })}</a>`;
  },
  assistent(S, today) {
    const tips = insights(S, today).filter((t) => t.id !== 'open' && !t.id.startsWith('w_'));
    return `${head('Tipps', more(tips.length > 2 ? `Alle ${tips.length}` : 'Assistent öffnen', '#/assistent'))}${tips.length ? `<section class="hints">${tips.slice(0, 2).map(hint).join('')}</section>` : panel(`<p class="calm">${icon('circle-check')}Gerade gibt es nichts, was deine Aufmerksamkeit braucht.</p>`)}`;
  },
};

/* So kommen die Zahlen zustande */
export function explainPurse(S, today) {
  const p = purse(S, today), r = (k, v, t = '') => `<div class="${t}"><dt>${k}</dt><dd>${v}</dd></div>`, mine = p.list.filter((x) => x.accountId === p.acc?.id);
  return `<dl class="calc">${r('Bargeld jetzt', eur(p.cash))}${mine.map((x) => r(`${esc(x.name)}<small>${x.date < today ? 'überfällig' : dateShort(x.date, today)}</small>`, eur(-x.amount))).join('')}${r(p.free < 0 ? 'Es fehlen' : 'Bleibt übrig', `<span class="${p.free < 0 ? 'out' : ''}">${eur(Math.abs(p.free))}</span>`, 'total')}</dl>
    ${p.money.length ? `<p class="fine">Noch nicht mitgezählt: ${p.money.slice(0, 3).map((x) => `${esc(x.name)} ${eur(x.amount)} am ${dateShort(x.date, today)}`).join(', ')}.</p>` : ''}${p.other ? `<p class="fine">Dazu ${eur(p.other)} für Rechnungen, die nicht vom Bargeld abgehen.</p>` : ''}
    <p class="fine">Gezählt werden alle Rechnungen der nächsten ${p.days} Tage. ${p.count ? `Auf den Monat umgerechnet kosten deine ${plural(p.count, 'Vertrag', 'Verträge')} ${eur(p.monthly)}.` : 'Du hast noch keine Verträge eingetragen.'}</p>`;
}
