/* Finanzos – alle Seiten. Jede Funktion bekommt den Zustand und liefert fertiges HTML. */

import { answer, EXAMPLES, insights } from './assistant.js';
import { chart, dataTable } from './charts.js';
import { remindDays } from './coach.js';
import { CONTRACT_STATUS, INTERVALS, USAGE } from './data.js';
import {
  budgetStatus, cancelBy, catOf, compareMonths, contractPayments, contractRuns, contractTotals, costList, detectSubscriptions, duplicates,
  firstDate, forecast, goalStatus, monthlyOf, monthsBack, monthStats, purse, spendingCurve, unusual, upcoming, wealthSeries, yearlyOf,
} from './engine.js';
import { icon } from './icons.js';
import { hasBills } from './remind.js';
import { APP_VERSION } from './store.js';
import { EXTERN } from './umzug.js';
import {
  addDays, dateLong, dateShort, dayLabel, daysBetween, esc, eur, eurBig, groupBy, inDays, monthEnd, monthName, monthShort, monthStart, normKey, pct, plural, sum, ymAdd, ymOf,
} from './util.js';

/* Merkt sich Filter und Auswahl, solange die App offen ist */
export const ui = {
  filter: { q: '', type: '', category: '', from: '', to: '', min: null, max: null }, limit: 80,
  aboTab: 'laufend', month: null, range: 6, wealth: '6m', chat: [], status: {}, dial: 'bar', locked: false,
};

/* ---------- Bausteine ---------- */

const badge = (name, cls = '') => `<span class="badge ${cls}">${icon(name)}</span>`;
export const act = (a, data = {}) => `data-act="${a}"${Object.entries(data).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('')}`;
export const btn = (label, a, data, cls = 'btn') => `<button type="button" class="${cls}" ${act(a, data)}>${label}</button>`;

export function row({ ic, tone = '', title, sub = '', value = '', valueSub = '', vtone = '', href, a, data, extra = '', chevron = false }) {
  const inner = `${ic ? badge(ic, tone) : ''}<span class="row-t"><span class="row-title">${esc(title)}</span>${sub ? `<span class="row-sub">${sub}</span>` : ''}</span>
    ${value || valueSub ? `<span class="row-v"><span class="row-value ${vtone}">${value}</span>${valueSub ? `<span class="row-sub">${valueSub}</span>` : ''}</span>` : ''}${chevron ? icon('chevron-right', 'chev') : ''}`;
  const main = href ? `<a class="row" href="${esc(href)}">${inner}</a>` : a ? `<button type="button" class="row" ${act(a, data)}>${inner}</button>` : `<div class="row">${inner}</div>`;
  return extra ? `<div class="row-wrap">${main}${extra}</div>` : main;
}
export const panel = (html, cls = '') => `<section class="panel ${cls}">${html}</section>`;
export const head = (title, link) => `<div class="sec"><h2>${esc(title)}</h2>${link || ''}</div>`;
export const more = (label, href) => `<a class="link" href="${href}">${label}</a>`;
export const empty = (ic, title, text, button = '') => `<div class="empty">${badge(ic, 'big')}<h3>${title}</h3><p>${text}</p>${button}</div>`;
const bar = (ratio, state = 'ok') => `<span class="meter ${state}"><i style="width:${Math.max(0, Math.min(100, ratio * 100)).toFixed(1)}%"></i></span>`;
/* Angefangene Ziele zeigen nie 100 %, solange etwas fehlt */
const part = (r) => (r >= 1 ? 100 : Math.min(99, Math.round(r * 100)));
const ring = (ratio, size = 56) => { const r = size / 2 - 4, c = 2 * Math.PI * r; return `<svg class="pring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true"><circle class="tr" cx="${size / 2}" cy="${size / 2}" r="${r}"/><circle class="fg" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-dasharray="${(c * ratio).toFixed(1)} ${c.toFixed(1)}"/><text x="50%" y="50%" dy=".35em" text-anchor="middle">${part(ratio)}%</text></svg>`; };
const chips = (items, cur, a) => `<div class="chips" role="group">${items.map(([v, label]) => `<button type="button" class="chip${v === cur ? ' on' : ''}" aria-pressed="${v === cur}" ${act(a, { v })}>${label}</button>`).join('')}</div>`;
const seg = (items, cur, a) => `<div class="seg" role="group">${items.map(([v, label]) => `<button type="button" class="${v === cur ? 'on' : ''}" aria-pressed="${v === cur}" ${act(a, { v })}>${label}</button>`).join('')}</div>`;

const catName = (S, id) => catOf(S, id)?.name || 'Ohne Kategorie';
/* Woher das Geld kam, wenn es nicht das Bargeld war */
const from = (S, id) => { const a = S.accounts.find((x) => x.id === id); return !a || a.type === 'bar' ? '' : a.id === EXTERN ? 'nicht vom Bargeld' : a.name; };

export function txRow(S, t, today) {
  const c = catOf(S, t.categoryId), when = today ? dateShort(t.date, today) : '';
  if (t.type === 'transfer') return row({ ic: 'arrow-left-right', title: t.note || 'Übertrag', sub: esc([when, from(S, t.accountId) ? 'zum Bargeld' : 'vom Bargeld'].filter(Boolean).join(', ')), value: eur(from(S, t.toAccountId) ? -t.amount : t.amount, { sign: true }), vtone: 'mutedv', a: 'editTx', data: { id: t.id } });
  if (t.type === 'adjust') return row({ ic: 'scale', title: 'Bargeld angepasst', sub: when, value: eur(t.amount, { sign: true }), vtone: 'mutedv', a: 'editTx', data: { id: t.id } });
  const tags = [when, c?.name || 'Ohne Kategorie', from(S, t.accountId)].filter(Boolean).map(esc), paid = t.contractId ? icon('receipt', 'mini') : t.source === 'auto' ? icon('repeat', 'mini') : '';
  return row({ ic: c?.icon || 'tag', tone: t.type === 'income' ? 'in' : '', title: t.merchant || c?.name || 'Eintrag', sub: paid + tags.join(', ') + (t.note ? `<span class="note">${esc(t.note)}</span>` : ''), value: eur(t.type === 'income' ? t.amount : -t.amount, { sign: true }), vtone: t.type === 'income' ? 'in' : '', a: 'editTx', data: { id: t.id } });
}

/* Ein Vertrag mit seinem Preis und seinem Anteil an allen Rechnungen */
export function costRow(S, x, today) {
  const c = x.c, iv = INTERVALS[c.interval], by = cancelBy(c), near = by && c.status !== 'gekuendigt' && daysBetween(today, by) >= 0 && daysBetween(today, by) <= 45;
  const when = near ? `<span class="warn-t">Kündbar bis ${dateShort(by, today)}</span>` : !c.nextPayment ? '<span class="warn-t">Zahltag fehlt</span>' : `${dateShort(c.nextPayment, today)}, ${inDays(c.nextPayment, today)}`;
  const extra = iv.once ? 'einmalig' : c.interval === 'monthly' ? 'im Monat' : iv.per;
  return `<a class="cost" href="#/abo/${esc(c.id)}"><span class="b-h">${icon(catOf(S, c.categoryId)?.icon || 'receipt')}<span>${esc(c.provider)}</span><b>${eur(c.amount)}</b></span>${iv.once ? '' : `<span class="b-t"><i style="width:${Math.max(2, x.bar * 100).toFixed(1)}%"></i></span>`}<span class="cost-s"><span>${when}</span><span>${extra}${c.interval !== 'monthly' && !iv.once ? `, ${eur(x.monthly)} im Monat` : ''}</span></span></a>`;
}

export function planRow(S, x, today, withActions = true) {
  const n = daysBetween(today, x.date), bill = x.kind === 'contract', first = bill ? x.date === x.ref.nextPayment : x.kind === 'recurring' && x.date === x.ref.nextDate, due = x.kind !== 'tx' && n <= 0 && !(x.ref.autoBook || x.ref.auto);
  const can = withActions && first && !(x.ref.autoBook || x.ref.auto) && n <= (bill ? 7 : 0), data = { kind: x.kind, id: x.ref.id };
  const link = bill ? { href: '#/abo/' + x.ref.id } : x.kind === 'recurring' ? { a: 'editIncome', data: { id: x.ref.id } } : { a: 'editTx', data: { id: x.ref.id } };
  return row({
    ic: catOf(S, x.categoryId)?.icon || (x.type === 'income' ? 'hand-coins' : 'receipt'), tone: x.type === 'income' ? 'in' : due ? 'alert' : '', title: x.name || 'Zahlung', sub: `<span class="${due ? 'out' : n <= 3 && bill ? 'warn-t' : ''}">${dateShort(x.date, today)}, ${inDays(x.date, today)}</span>`,
    value: eur(x.type === 'income' ? x.amount : -x.amount, { sign: x.type === 'income' }), vtone: x.type === 'income' ? 'in' : '', ...link,
    extra: can ? `<div class="row-act">${btn(icon('check') + (bill ? 'Bezahlt' : 'Ist da'), 'bookDue', data, 'btn small')}${due ? btn('Überspringen', 'skipDue', data, 'btn small ghost') : ''}</div>` : '',
  });
}

export function hint(i) {
  const a = i.action;
  const go = !a ? '' : a.href ? `<a class="link" href="${esc(a.href)}">${esc(a.label)}</a>` : btn(esc(a.label), a.act, { id: a.id }, 'link');
  return `<article class="hint">${badge(i.icon, 'l-' + i.level)}<div><h3>${esc(i.title)}</h3><p>${esc(i.text)}</p>
    <details><summary>Warum sehe ich das?</summary><p>${esc(i.why)}</p></details>
    <div class="hint-act">${go}${btn('Ausblenden', 'hideHint', { id: i.id }, 'link quiet')}</div></div></article>`;
}

export function budgetRow(S, b) {
  const c = b.id === 'total' ? { name: 'Monat gesamt', icon: 'gauge' } : catOf(S, b.id) || { name: 'Gelöschte Kategorie', icon: 'tag' };
  const txt = b.state === 'over' ? `<span class="out">${eur(-b.left)} über dem Limit</span>` : b.perDay ? `Noch ${eur(b.left)}, ${eur(b.perDay)} pro Tag` : `Noch ${eur(b.left)}`;
  return `<button type="button" class="row bud" ${act('editBudget', { id: b.id })}>${badge(b.state === 'ok' ? c.icon : 'triangle-alert', b.state === 'ok' ? '' : b.state)}<span class="row-t"><span class="bud-h"><span class="row-title">${esc(c.name)}</span><span class="row-value">${eur(b.spent, { round: true })} <small>von ${eur(b.amount, { round: true })}</small></span></span>${bar(b.ratio, b.state)}<span class="row-sub">${txt}</span></span></button>`;
}

export function goalRow(S, g, today) {
  const s = goalStatus(S, g, today);
  const sub = s.done ? 'Ziel erreicht' : s.eta ? `Voraussichtlich ${monthName(ymOf(s.eta))}` : 'Noch keine Prognose';
  return `<a class="row goal" href="#/ziel/${esc(g.id)}">${ring(s.ratio)}<span class="row-t"><span class="row-title">${esc(g.name)}</span><span class="row-sub">${eur(s.saved, { round: true })} von ${eur(g.target, { round: true })}</span><span class="row-sub ${s.state === 'behind' ? 'warn-t' : ''}">${sub}${s.state === 'behind' ? ', später als geplant' : ''}</span></span>${icon('chevron-right', 'chev')}</a>`;
}

/* ---------- Buchungen ---------- */

export function filterTx(S, F, today) {
  const q = F.q.trim().toLowerCase(), num = q.replace(/\s|€/g, '');
  return S.transactions.filter((t) => {
    if (F.type && t.type !== F.type) return false;
    if (F.category && t.categoryId !== F.category) return false;
    if (F.from && t.date < F.from) return false;
    if (F.to && t.date > F.to) return false;
    if (F.min != null && Math.abs(t.amount) < F.min) return false;
    if (F.max != null && Math.abs(t.amount) > F.max) return false;
    if (!q) return true;
    const hay = `${t.merchant} ${t.note} ${catOf(S, t.categoryId)?.name || ''} ${from(S, t.accountId)} ${t.type === 'transfer' ? 'übertrag' : ''} ${t.type === 'adjust' ? 'angepasst korrektur' : ''}`.toLowerCase();
    return q.split(/\s+/).every((w) => hay.includes(w)) || (/^\d/.test(num) && (Math.abs(t.amount) / 100).toFixed(2).replace('.', ',').startsWith(num.replace('.', ',')));
  }).sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));
}

export function txList(S, list, today, limit) {
  const shown = list.slice(0, limit);
  return [...groupBy(shown, (t) => t.date)].map(([d, l]) => {
    const net = sum(l, (t) => (t.type === 'income' ? t.amount : t.type === 'expense' ? -t.amount : 0));
    return `<div class="day"><span>${dayLabel(d, today)}</span>${net ? `<span>${eur(net, { sign: true })}</span>` : ''}</div><section class="panel list">${l.map((t) => txRow(S, t)).join('')}</section>`;
  }).join('') + (list.length > limit ? `<p class="center">${btn(`Weitere ${Math.min(80, list.length - limit)} anzeigen`, 'moreTx', {}, 'btn ghost')}</p>` : '');
}

export function transactionsBody(S, today) {
  const F = ui.filter, list = filterTx(S, F, today);
  const inc = sum(list.filter((t) => t.type === 'income' && t.date <= today), (t) => t.amount), exp = sum(list.filter((t) => t.type === 'expense' && t.date <= today), (t) => t.amount);
  const n = ['category', 'min', 'max'].filter((k) => F[k] !== '' && F[k] != null).length + (F.from || F.to ? 1 : 0);
  const active = [];
  if (F.from || F.to) active.push([F.from && F.to && ymOf(F.from) === ymOf(F.to) && F.from.endsWith('-01') && F.to === monthEnd(ymOf(F.to)) ? monthName(ymOf(F.from)) : `${F.from ? dateShort(F.from, today) : 'Anfang'} bis ${F.to ? dateShort(F.to, today) : 'heute'}`, 'date']);
  if (F.category) active.push([catName(S, F.category), 'category']);
  if (F.min != null || F.max != null) active.push([`${F.min != null ? 'ab ' + eur(F.min, { round: true, show: true }) : ''} ${F.max != null ? 'bis ' + eur(F.max, { round: true, show: true }) : ''}`.trim(), 'amount']);
  return `<div class="filters">${chips([['', 'Alle'], ['expense', 'Ausgegeben'], ['income', 'Bekommen']], F.type, 'txType')}<button type="button" class="chip icon${n ? ' on' : ''}" ${act('openFilter')} aria-label="Filter">${icon('sliders-horizontal')}${n || ''}</button></div>
    ${active.length ? `<div class="active">${active.map(([l, k]) => `<button type="button" class="chip on" ${act('dropFilter', { k })}>${esc(l)}${icon('x')}</button>`).join('')}</div>` : ''}
    ${!S.transactions.length ? panel(empty('receipt-text', 'Noch keine Einträge', 'Tipp auf das Plus und schreib zum Beispiel „35 € bei REWE“. Den Rest erkennt Finanzos.', btn('Ersten Kauf eintragen', 'newTx')))
      : !list.length ? panel(empty('search', 'Nichts gefunden', 'Kein Eintrag passt zu Suche und Filter.', btn('Filter zurücksetzen', 'resetFilter')))
      : `<div class="sums"><span>${plural(list.length, 'Eintrag', 'Einträge')}</span><span class="in">${eur(inc, { sign: true })}</span><span>${eur(-exp)}</span></div>${txList(S, list, today, ui.limit)}`}`;
}

export function transactions(S, today) {
  return {
    title: 'Verlauf',
    hero: `<div class="top-tools"><label class="search">${icon('search')}<input id="txSearch" type="search" placeholder="Laden, Kategorie, Betrag" value="${esc(ui.filter.q)}" autocomplete="off" enterkeyhint="search" aria-label="Einträge durchsuchen"></label></div>`,
    body: `<div id="txBody">${transactionsBody(S, today)}</div>`,
  };
}

/* ---------- Regelmäßiges Geld ---------- */

export function income(S, today) {
  const l = S.recurring.filter((r) => r.type === 'income'), on = l.filter((r) => r.active).sort((a, b) => a.nextDate.localeCompare(b.nextDate)), off = l.filter((r) => !r.active), m = sum(on, (r) => monthlyOf(r.amount, r.interval)), p = purse(S, today);
  const r1 = (r) => row({ ic: catOf(S, r.categoryId)?.icon || 'hand-coins', tone: 'in', title: r.merchant || 'Geld', sub: r.active ? `${INTERVALS[r.interval].name}, nächstes Mal ${dateShort(r.nextDate, today)}` : 'Beendet', value: eur(r.amount, { sign: true }), vtone: 'in', a: 'editIncome', data: { id: r.id } });
  const open = upcoming(S, today, today).filter((x) => x.kind === 'recurring' && x.type === 'income' && !x.ref.auto);
  return {
    title: 'Regelmäßiges Geld', back: '#/profil', actions: `<button type="button" class="tb" ${act('newIncome')} aria-label="Hinzufügen">${icon('plus')}</button>`,
    hero: on.length ? `<div class="hero small"><div class="hero-l">Kommt im Monat</div><div class="hero-n">${eurBig(m)}</div><div class="hero-s">${p.monthly ? `${eur(m - p.monthly, { sign: true })} nach allen Rechnungen` : 'noch ohne Rechnungen'}</div></div>` : '',
    body: `${open.length ? head('Ist das Geld da?') + panel(open.map((x) => planRow(S, x, today)).join(''), 'list') : ''}${on.length ? panel(on.map(r1).join(''), 'list') : panel(empty('hand-coins', 'Kommt regelmäßig Geld?', 'Gehalt, Taschengeld, Unterhalt: Finanzos fragt dich an dem Tag, ob es da ist, und rechnet aus, ob es für alle Rechnungen reicht.', btn('Hinzufügen', 'newIncome')))}${off.length ? head('Beendet') + panel(off.map(r1).join(''), 'list') : ''}`,
  };
}

/* ---------- Anstehende Zahlungen ---------- */

export function payments(S, today) {
  const l = upcoming(S, today, addDays(today, 60)).filter((x) => x.kind !== 'recurring' || x.type === 'income'), p = purse(S, today);
  const g = groupBy(l, (x) => (x.date <= today ? 'Jetzt fällig' : x.date <= addDays(today, 3) ? 'In den nächsten 3 Tagen' : x.date <= addDays(today, 7) ? 'Diese Woche' : monthName(ymOf(x.date))));
  return {
    title: 'Was ansteht', back: '#/', hero: `<div class="hero small"><div class="hero-l">Rechnungen in den nächsten ${p.days} Tagen</div><div class="hero-n">${eurBig(p.need)}</div><div class="hero-s">${p.free < 0 ? `${eur(-p.free)} fehlen dir noch in bar` : `${eur(p.free)} bleiben dir danach in bar`}</div></div>`,
    body: l.length ? [...g].map(([k, x]) => head(k) + panel(x.map((y) => planRow(S, y, today)).join(''), 'list')).join('') : panel(empty('calendar-clock', 'Nichts geplant', 'In den nächsten 60 Tagen steht nichts an.', btn('Verträge hinzufügen', 'addContracts'))),
  };
}

/* ---------- Abos und Verträge ---------- */

export const statusPill = (c) => `<span class="pill ${CONTRACT_STATUS[c.status].tone}">${CONTRACT_STATUS[c.status].name}</span>`;

/* Erinnerung auch dann, wenn die App zu ist */
export const outside = (S, today) => (hasBills(S, today) ? `${head('Erinnern, auch wenn die App zu ist')}${panel(`<p class="fine">In Finanzos erinnere ich dich ab ${plural(remindDays(S), 'Tag', 'Tage')} vorher, sobald du die App öffnest. Damit sich dein iPhone von selbst meldet, gib deine Rechnungen weiter:</p>
  <div class="duo two-b">${btn(icon('copy') + 'Liste kopieren', 'copyBills')}${btn(icon('calendar-plus') + 'Kalenderdatei', 'calFile', {}, 'btn ghost')}</div>`)}` : '');

export function contracts(S, today) {
  const t = contractTotals(S, today), sug = detectSubscriptions(S, today), p = purse(S, today), costs = costList(S, today);
  const tabs = { laufend: (c) => contractRuns(c, today), vorgemerkt: (c) => c.status === 'vorgemerkt', beendet: (c) => !contractRuns(c, today) && !p.run.includes(c) }, count = (k) => (k === 'laufend' ? costs.length : S.contracts.filter(tabs[k]).length);
  if (!count(ui.aboTab)) ui.aboTab = 'laufend';
  const list = S.contracts.filter(tabs[ui.aboTab]), some = count('vorgemerkt') + count('beendet') > 0;
  const line = (c) => row({ ic: catOf(S, c.categoryId)?.icon || 'receipt', title: c.provider, sub: c.status === 'gekuendigt' ? `Endete am ${dateShort(c.endsOn, today)}` : statusPill(c), value: eur(c.amount), valueSub: INTERVALS[c.interval].per, href: '#/abo/' + c.id });
  const next = p.list.filter((x) => x.date === x.ref.nextPayment && x.date <= addDays(today, 7));
  return {
    title: 'Verträge', actions: `<button type="button" class="tb" ${act('addContracts')} aria-label="Vertrag hinzufügen">${icon('plus')}</button>`,
    hero: `<div class="hero small"><div class="hero-l">Alle Rechnungen zusammen, im Monat</div><div class="hero-n">${eurBig(p.monthly)}</div><div class="hero-s">${p.count ? `${plural(p.count, 'Vertrag', 'Verträge')}, ${eur(p.yearly)} im Jahr` : 'Noch keine Verträge'}</div></div>`,
    body: `<button type="button" class="drop" ${act('addContracts')}><span class="drop-i">${icon('image-plus')}</span><span><b>Vertrag hinzufügen</b><small>Screenshot schicken oder reinschreiben</small></span></button>
      ${next.length ? head('Jetzt dran') + panel(next.map((x) => planRow(S, x, today)).join(''), 'list') : ''}
      ${costs.length ? `${head('So viel brauchst du')}<section class="panel quad"><div><span class="lab">Nächste ${p.days} Tage</span><b>${eur(p.need, { round: p.need >= 1000000 })}</b></div><div><span class="lab">Du hast in bar</span><b>${eur(p.cash, { round: p.cash >= 1000000 })}</b></div><div class="full"><span class="lab">${p.free < 0 ? 'Dir fehlen dafür noch' : 'Danach bleiben dir'}</span><b class="${p.free < 0 ? 'out' : 'in'}">${eur(Math.abs(p.free))}</b></div></section>` : ''}
      ${sug.length ? head('Sieht nach einem Vertrag aus') + `<section class="panel list">${sug.map((s) => row({ ic: catOf(S, s.categoryId)?.icon || 'repeat', title: s.name, sub: `${s.count}-mal ${INTERVALS[s.interval].name.toLowerCase()}, zuletzt ${dateShort(s.last, today)}`, value: eur(s.amount), valueSub: `${eur(yearlyOf(s.amount, s.interval), { round: true })} im Jahr`, extra: `<div class="row-act">${btn(icon('check') + 'Übernehmen', 'acceptSub', { key: s.key }, 'btn small')}${btn('Kein Vertrag', 'rejectSub', { key: s.key }, 'btn small ghost')}</div>` })).join('')}</section>` : ''}
      ${S.contracts.length ? `${head('Jeder einzeln')}${some ? `<div class="filters">${chips(['laufend', 'vorgemerkt', 'beendet'].filter((k) => k === 'laufend' || count(k)).map((k) => [k, `${{ laufend: 'Laufend', vorgemerkt: 'Vorgemerkt', beendet: 'Erledigt' }[k]} ${count(k)}`]), ui.aboTab, 'aboTab')}</div>` : ''}
        ${ui.aboTab === 'laufend' ? (costs.length ? panel(`<div class="bars">${costs.map((x) => costRow(S, x, today)).join('')}</div>`) : panel(`<p class="calm">${icon('info')}Gerade läuft kein Vertrag.</p>`)) : panel(list.map(line).join(''), 'list')}` : panel(empty('receipt', 'Noch keine Verträge', 'Schick einen Screenshot von einer Rechnung oder Abo-Liste. Oder schreib zum Beispiel „Miete 450 am 1.“'))}
      ${outside(S, today)}
      ${t.savings || t.markedYearly ? head('Einsparpotenzial') + `<section class="panel save"><div class="save-n">${eur(t.savings + t.markedYearly, { round: true })}<small>im Jahr</small></div>
        ${t.unused.length ? `<p>${eur(t.savings, { round: true })} durch selten oder nie genutzte Verträge: ${t.unused.map((c) => `<a href="#/abo/${esc(c.id)}">${esc(c.provider)}</a>`).join(', ')}.</p>` : ''}
        ${t.marked.length ? `<p>${eur(t.markedYearly, { round: true })} durch vorgemerkte Kündigungen, die noch nicht bestätigt sind: ${t.marked.map((c) => `<a href="#/abo/${esc(c.id)}">${esc(c.provider)}</a>`).join(', ')}.</p>` : ''}</section>` : ''}
      ${t.groups.length ? head('Ähnliche Dienste') + panel(t.groups.map((g) => row({ ic: 'layers', title: `${g.items.length}-mal ${g.name}`, sub: esc(g.items.map((c) => c.provider).join(', ')), value: eur(g.yearly, { round: true }), valueSub: 'im Jahr' })).join(''), 'list') : ''}`,
  };
}

export function contractPage(S, today, id) {
  const c = S.contracts.find((x) => x.id === id);
  if (!c) return missing('#/abos', 'Diesen Vertrag gibt es nicht mehr.');
  const pays = contractPayments(S, c, today), by = cancelBy(c), run = contractRuns(c, today), soon = c.nextPayment && !c.autoBook && contractRuns(c, c.nextPayment) && daysBetween(today, c.nextPayment) <= 7;
  const unit = { days: ['Tag', 'Tage'], weeks: ['Woche', 'Wochen'], months: ['Monat', 'Monate'] }[c.noticeUnit || 'months'];
  const line = (k, v) => (v ? `<div><dt>${k}</dt><dd>${v}</dd></div>` : '');
  const events = [...(c.history || []).map((h, i) => ({ date: h.date, text: esc(h.text), i })), ...pays.map((p) => ({ date: p.date, text: `Zahlung ${eur(p.amount)}`, tx: p.id, i: -1 }))].sort((a, b) => b.date.localeCompare(a.date) || b.i - a.i);
  return {
    title: c.provider, back: '#/abos', actions: `<button type="button" class="tb" ${act('editContract', { id })} aria-label="Bearbeiten">${icon('pencil')}</button>`,
    hero: `<div class="hero small"><div class="hero-n">${eurBig(c.amount)}</div><div class="hero-s">${INTERVALS[c.interval].once ? 'einmalig' : `${INTERVALS[c.interval].per}, ${eur(yearlyOf(c.amount, c.interval))} im Jahr`}</div></div>`,
    body: `${soon ? panel(planRow(S, { kind: 'contract', ref: c, date: c.nextPayment, type: 'expense', amount: c.amount, name: daysBetween(today, c.nextPayment) <= 0 ? 'Jetzt bezahlen' : 'Bald bezahlen', categoryId: c.categoryId }, today), 'list') + '<div class="gap"></div>' : ''}${panel(`<div class="status">${statusPill(c)}<p>${{
      aktiv: c.nextPayment ? 'Der Vertrag läuft.' : 'Der Vertrag läuft. Trag den Zahltag ein, dann erinnere ich dich.', vorgemerkt: 'Du willst kündigen. Der Vertrag läuft weiter, bis dir eine Bestätigung vorliegt und du sie hier einträgst.',
      gekuendigt: `Kündigung bestätigt${c.cancelledOn ? ` am ${dateLong(c.cancelledOn)}` : ''}. Der Vertrag endet am ${c.endsOn ? dateLong(c.endsOn) : '–'}.`, abgelaufen: INTERVALS[c.interval].once ? 'Diese Rechnung ist erledigt.' : 'Der Vertrag ist beendet.', unbekannt: 'Der Status ist noch zu klären.',
    }[c.status]}</p>${btn('Status ändern', 'contractStatus', { id })}</div>`)}
      ${panel(`<dl class="facts">${line('Nächste Zahlung', run && c.nextPayment ? `${dateLong(c.nextPayment)}` : '')}${line('Erinnerung', run && c.nextPayment ? `ab ${plural(remindDays(S), 'Tag', 'Tage')} vorher` : '')}${line('Bezahlt mit', c.accountId === EXTERN ? 'nicht vom Bargeld' : 'Bargeld')}${line('Abgezogen', run ? (c.autoBook ? 'von selbst am Zahltag' : 'wenn du „Bezahlt“ tippst') : '')}${line('Letzte Zahlung', c.lastOn ? dateLong(c.lastOn) : '')}${line('Kategorie', esc(catName(S, c.categoryId)))}
        ${line('Laufzeit bis', c.termEnd ? dateLong(c.termEnd) : '')}${line('Kündigungsfrist', c.noticeValue ? `${c.noticeValue} ${unit[c.noticeValue === 1 ? 0 : 1]}` : '')}${line('Spätestens kündigen', by ? `${dateLong(by)}${run && c.status !== 'gekuendigt' ? ` <span class="row-sub">${daysBetween(today, by) >= 0 ? inDays(by, today) : 'verstrichen'}</span>` : ''}` : '')}${line('Notiz', esc(c.note || ''))}</dl>`)}
      ${run && c.status !== 'gekuendigt' && !INTERVALS[c.interval].once ? head('Wie oft nutzt du das?') + `<div class="pad0">${seg(Object.entries(USAGE), c.usage || '', 'usage')}</div><p class="fine pad" data-cid="${esc(id)}">„Selten“ und „Nie“ zählen zum Einsparpotenzial.</p>` : ''}
      ${head('Historie')}${panel(events.length ? `<ol class="time">${events.slice(0, 30).map((e) => `<li><time>${dateShort(e.date, today)}</time><span>${e.text}</span></li>`).join('')}</ol>${pays.length > 1 ? `<p class="fine">Bisher bezahlt: ${eur(sum(pays, (p) => p.amount))} in ${pays.length} Zahlungen.</p>` : ''}` : '<p class="fine">Noch keine Einträge.</p>')}
      <p class="center">${btn(icon('trash-2') + 'Vertrag löschen', 'delContract', { id }, 'btn danger ghost')}</p>`,
  };
}

/* ---------- Analysen ---------- */

export function analysis(S, today) {
  const cur = ymOf(today), ym = ui.month && ui.month <= cur ? ui.month : cur, isCur = ym === cur, st = monthStats(S, ym, today), prevYm = ymAdd(ym, -1);
  const day = +today.slice(8), cmp = compareMonths(S, ym, prevYm, today, isCur ? day : 31), pv = sum(cmp, (x) => x.b);
  const cats = [...st.byCategory].sort((a, b) => b[1] - a[1]), top = cats[0]?.[1] || 1;
  const n = ui.range, months = monthsBack(ym, n).map((m) => monthStats(S, m, today)), firstYm = ymOf(firstDate(S, today));
  const used = months.filter((m) => m.ym >= firstYm), f = isCur ? forecast(S, today) : null, odd = isCur ? unusual(S, today) : [], dup = isCur ? duplicates(S, today) : [];
  const total = S.budgets.find((b) => b.id === 'total');
  if (!S.transactions.length) return { title: 'Analysen', hero: '', body: panel(empty('chart-column', 'Hier wachsen deine Auswertungen', 'Sobald du Käufe einträgst, siehst du Verlauf, Kategorien und Prognose.', btn('Ersten Kauf eintragen', 'newTx'))) };
  const ranges = { '1m': 30, '3m': 91, '6m': 182, '1j': 365, max: 99999 };
  const wf = [addDays(today, -ranges[ui.wealth]), firstDate({ transactions: [], accounts: S.accounts.filter((a) => a.type === 'bar') }, today)].sort().pop(), W = wealthSeries(S, wf, today), wd = W[W.length - 1].value - W[0].value;
  const legend = `<div class="legend"><span><i class="k green"></i>Einnahmen</span><span><i class="k gold"></i>Ausgaben</span></div>`;
  const lbl = (p) => (daysBetween(wf, today) > 62 ? `${monthShort(ymOf(p.date))} ${p.date.slice(2, 4)}` : dateShort(p.date, today));
  const inc = sum(used, (m) => m.income), res = sum(used, (m) => m.result);
  return {
    title: 'Analysen',
    hero: `<div class="mnav"><button type="button" class="tb" ${act('month', { d: -1 })} aria-label="Vorheriger Monat" ${ym <= firstYm ? 'disabled' : ''}>${icon('chevron-left')}</button><b>${monthName(ym)}</b><button type="button" class="tb" ${act('month', { d: 1 })} aria-label="Nächster Monat" ${isCur ? 'disabled' : ''}>${icon('chevron-right')}</button></div>
      <div class="hero small"><div class="hero-l">${st.result >= 0 ? 'Überschuss' : 'Minus'}${isCur ? ' bisher' : ''}</div><div class="hero-n">${eurBig(st.result)}</div><div class="hero-s">${eur(st.income)} Einnahmen, ${eur(st.expense)} Ausgaben</div></div>`,
    body: `${f && f.quality !== 'keine' ? panel(`<h2>Prognose bis Monatsende</h2><p class="lead"><b class="${f.result >= 0 ? 'in' : 'out'}">${eur(f.result, { sign: true, round: true })}</b> ${f.result >= 0 ? 'bleiben voraussichtlich übrig' : 'fehlen voraussichtlich'}</p>
        <div class="legend"><span><i class="k kl gold"></i>Ausgaben</span><span><i class="k kl gold dash"></i>Prognose</span><span><i class="k kl mute"></i>Vormonat</span></div>
        ${chart('curve', { data: spendingCurve(S, ym, today), limit: total?.amount, height: 200, label: 'Aufsummierte Ausgaben im Monat mit Prognose' })}
        <details class="tbl"><summary>So wird gerechnet</summary><dl class="calc"><div><dt>Einnahmen bisher</dt><dd>${eur(f.actualIncome)}</dd></div>${f.planIn ? `<div><dt>Einnahmen geplant</dt><dd>${eur(f.planIn)}</dd></div>` : ''}<div><dt>Ausgaben bisher</dt><dd>${eur(-f.actualExpense)}</dd></div><div><dt>Geplante Zahlungen</dt><dd>${eur(-f.planOut)}</dd></div><div><dt>Alltag, ${eur(f.daily)} an ${plural(f.rest, 'Tag', 'Tagen')}</dt><dd>${eur(-f.variable)}</dd></div><div class="total"><dt>Ergebnis</dt><dd>${eur(f.result, { sign: true })}</dd></div></dl>
        <p class="fine">${{ gut: 'Der Tageswert mischt dein Tempo in diesem Monat mit dem Durchschnitt der letzten Monate.', mittel: 'Es liegen erst wenige Daten vor. Mit jedem Monat wird die Prognose genauer.', grob: 'Sehr grobe Schätzung, weil erst wenige Tage erfasst sind.' }[f.quality]} Ungewöhnlich hohe Einzelausgaben werden nicht hochgerechnet.</p></details>`) : ''}

      ${panel(`<h2>Ausgaben nach Kategorien</h2>${cats.length ? `<div class="bars">${cats.map(([id, v]) => `<a href="#/buchungen?cat=${esc(id)}&m=${ym}&type=expense"><span class="b-h">${icon(catOf(S, id)?.icon || 'tag')}<span>${esc(catName(S, id))}</span><b>${eur(v)}</b><small>${pct(v / st.expense)}</small></span><span class="b-t"><i style="width:${((v / top) * 100).toFixed(1)}%"></i></span></a>`).join('')}</div>` : '<p class="fine">In diesem Monat sind keine Ausgaben eingetragen.</p>'}`)}

      ${panel(`<h2>Vergleich mit ${monthName(prevYm, false)}</h2>${pv ? `<p class="lead"><b class="${st.expense <= pv ? 'in' : 'out'}">${eur(st.expense - pv, { sign: true, round: true })}</b> gegenüber ${monthName(prevYm, false)}${isCur ? `, jeweils bis zum ${day}.` : ''}</p>
        <div class="cmp">${cmp.filter((x) => Math.abs(x.delta) >= 100).slice(0, 6).map((x) => `<div><span>${esc(catName(S, x.categoryId))}</span><small>${eur(x.b, { round: true })} auf ${eur(x.a, { round: true })}</small><b class="${x.delta > 0 ? 'out' : 'in'}">${eur(x.delta, { sign: true, round: true })}</b></div>`).join('')}</div>` : `<p class="fine">Für ${monthName(prevYm)} liegen keine Ausgaben vor.</p>`}`)}

      ${isCur ? panel(`<h2>Ungewöhnliche Ausgaben</h2>${odd.length + dup.length ? `<div class="list inner">${odd.map((u) => `<div class="row-wrap">${txRow(S, u.tx)}<p class="fine">${dateShort(u.tx.date, today)}, üblich ${u.kind === 'shop' ? 'bei diesem Händler' : 'in dieser Kategorie'}: etwa ${eur(u.usual, { round: true })}. ${btn('Ist in Ordnung', 'okTx', { id: u.tx.id }, 'link')}</p></div>`).join('')}${dup.map((d) => `<div class="row-wrap">${txRow(S, d.tx)}<p class="fine">Möglicherweise doppelt, gleicher Betrag am ${dateShort(d.other.date, today)}. ${btn('Ist in Ordnung', 'okTx', { id: d.tx.id }, 'link')}</p></div>`).join('')}</div>` : '<p class="fine">In den letzten 45 Tagen passt alles zu deinem üblichen Muster. Ab fünf Einträgen je Kategorie wird der Vergleich verlässlich.</p>'}`) : ''}

      <div class="sec"><h2>Entwicklung</h2>${seg([['6', '6 Monate'], ['12', '12 Monate']], String(n), 'range')}</div>
      ${panel(`<h2>Einnahmen und Ausgaben</h2>${legend}${chart('bars2', { months, current: ym, height: 200, label: 'Einnahmen und Ausgaben je Monat' })}${dataTable(['Monat', 'Einnahmen', 'Ausgaben', 'Ergebnis'], used.map((m) => [monthName(m.ym), eur(m.income), eur(m.expense), eur(m.result, { sign: true })]))}`)}
      ${panel(`<h2>Sparquote</h2><p class="lead">${inc ? `<b>${pct(res / inc)}</b> im Schnitt von ${plural(used.length, 'Monat', 'Monaten')}` : 'Dafür fehlen noch Einnahmen'}</p>${chart('bars1', { months: months.map((m) => ({ ym: m.ym, value: m.rate, note: `${eur(m.result, { sign: true, round: true })} übrig` })), tone: 'green', unit: 'pct', current: ym, height: 170, label: 'Sparquote je Monat' })}${dataTable(['Monat', 'Sparquote', 'Ergebnis'], used.map((m) => [monthName(m.ym), pct(m.rate, 1), eur(m.result, { sign: true })]))}`)}
      ${panel(`<h2>Jahresringe</h2><p class="fine">Jeder Ring ist ein Monat, von innen nach außen. Je breiter, desto mehr blieb übrig. Kupferfarbene Ringe stehen für Monate im Minus.</p>${chart('rings', { months: monthsBack(ym, 12).map((m) => monthStats(S, m, today)).filter((m) => m.ym >= firstYm), current: ym, height: 270, label: 'Überschuss der letzten zwölf Monate als Jahresringe' })}`)}
      ${panel(`<h2>Fixkosten</h2><p class="fine">Verträge und Kategorien, die du als Fixkosten markiert hast.</p>${chart('bars1', { months: months.map((m) => ({ ym: m.ym, value: m.fixed, note: m.expense ? `${pct(m.fixed / m.expense)} der Ausgaben` : '' })), tone: 'gold', current: ym, height: 170, label: 'Fixkosten je Monat' })}${dataTable(['Monat', 'Fixkosten', 'Anteil'], used.map((m) => [monthName(m.ym), eur(m.fixed), m.expense ? pct(m.fixed / m.expense) : '–']))}`)}
      <div class="sec"><h2>Bargeld</h2></div>
      ${panel(`<p class="lead"><b>${eur(W[W.length - 1].value)}</b> <span class="${wd >= 0 ? 'in' : 'out'}">${eur(wd, { sign: true })}</span></p>${chart('line', { points: W, tone: 'green', height: 210, xLabel: lbl, label: 'Bargeld-Verlauf' })}<div class="pad0">${seg([['1m', '1 M'], ['3m', '3 M'], ['6m', '6 M'], ['1j', '1 J'], ['max', 'Alles']], ui.wealth, 'wealth')}</div>${dataTable(['Datum', 'Bargeld'], W.filter((_, i) => i % Math.ceil(W.length / 12) === 0 || i === W.length - 1).map((p) => [dateLong(p.date), eur(p.value)]))}`)}`,
  };
}

/* ---------- Assistent ---------- */

export function assistantPage(S, today) {
  const tips = insights(S, today), hidden = (S.settings.dismissedInsights || []).length;
  return {
    title: 'Assistent', back: '#/', hero: '',
    body: `<p class="intro">Ich arbeite mit festen Regeln auf deinen eigenen Daten, ohne KI und ohne Internet. Ich lese nur: Geld bewegen oder Verträge kündigen kann ich nicht.</p>
      <form class="ask" data-form="ask"><input name="q" placeholder="Frag nach deinen Finanzen" autocomplete="off" enterkeyhint="send" aria-label="Frage an den Assistenten"><button class="tb gold" aria-label="Fragen">${icon('send')}</button></form>
      <div class="chips scroll">${EXAMPLES.map((q) => `<button type="button" class="chip" ${act('ask', { q })}>${esc(q)}</button>`).join('')}</div>
      <div id="chat">${ui.chat.map((c) => { const a = answer(S, c, today); return !a ? '' : `<article class="qa"><p class="q">${esc(c)}</p><div class="panel a"><h3>${esc(a.title)}</h3><p>${esc(a.text)}</p>${a.rows.length ? `<dl class="calc">${a.rows.map((r) => `<div${r.strong ? ' class="total"' : ''}><dt>${esc(r.label)}${r.sub ? `<small>${esc(r.sub)}</small>` : ''}</dt><dd>${esc(r.value)}</dd></div>`).join('')}</dl>` : ''}${a.action ? `<a class="link" href="${a.action.href}">${esc(a.action.label)}</a>` : ''}</div></article>`; }).join('')}</div>
      ${head(tips.length ? plural(tips.length, 'Hinweis', 'Hinweise') : 'Hinweise', hidden ? btn('Ausgeblendete zeigen', 'showHints', {}, 'link') : '')}
      ${tips.length ? `<section class="hints">${tips.map(hint).join('')}</section>` : panel(`<p class="calm">${icon('circle-check')}Gerade gibt es nichts, was deine Aufmerksamkeit braucht. Je mehr du einträgst, desto mehr kann ich erkennen.</p>`)}`,
  };
}

/* ---------- Budgets, Sparziele ---------- */

export function budgets(S, today) {
  const l = budgetStatus(S, ymOf(today), today), cat = l.filter((b) => b.id !== 'total'), tot = l.find((b) => b.id === 'total');
  const day = +today.slice(8);
  return {
    title: 'Budgets', back: '#/', actions: `<button type="button" class="tb" ${act('newBudget')} aria-label="Budget hinzufügen">${icon('plus')}</button>`,
    hero: tot ? `<div class="hero small"><div class="hero-l">${tot.left >= 0 ? `Noch übrig im ${monthName(ymOf(today), false)}` : 'Über dem Monatsbudget'}</div><div class="hero-n">${eurBig(Math.abs(tot.left))}</div><div class="hero-s">${eur(tot.spent)} von ${eur(tot.amount)} ausgegeben</div></div>` : '',
    body: l.length ? `${tot ? head('Monatsbudget') + panel(budgetRow(S, tot), 'list') : panel(empty('gauge', 'Monatsbudget festlegen', 'Ein Limit für alle Ausgaben zusammen.', btn('Festlegen', 'newBudget', { id: 'total' })))}
      ${cat.length ? head('Nach Kategorie') + panel(cat.map((b) => budgetRow(S, b)).join(''), 'list') : ''}
      ${l.some((b) => b.projected && b.state !== 'over' && b.projected > b.amount) ? head('Beim jetzigen Tempo') + panel(l.filter((b) => b.projected && b.state !== 'over' && b.projected > b.amount).map((b) => `<p class="fine"><b>${esc(b.id === 'total' ? 'Monat gesamt' : catName(S, b.id))}</b> landet bei etwa ${eur(b.projected, { round: true })} statt ${eur(b.amount, { round: true })}.</p>`).join('') + `<p class="fine">Bisherige Ausgaben, hochgerechnet von ${day} auf ${l[0].days} Tage.</p>`) : ''}
      <p class="center">${btn(icon('plus') + 'Budget hinzufügen', 'newBudget', {}, 'btn ghost')}</p>`
      : panel(empty('gauge', 'Noch kein Budget', 'Leg ein Limit für den ganzen Monat oder für einzelne Kategorien fest. Ab 80 % bekommst du einen Hinweis.', btn('Budget festlegen', 'newBudget'))),
  };
}

export function goals(S, today) {
  const tot = sum(S.goals, (g) => goalStatus(S, g, today).saved);
  return {
    title: 'Sparziele', back: '#/', actions: `<button type="button" class="tb" ${act('newGoal')} aria-label="Sparziel hinzufügen">${icon('plus')}</button>`,
    hero: S.goals.length ? `<div class="hero small"><div class="hero-l">Für deine Ziele gespart</div><div class="hero-n">${eurBig(tot)}</div></div>` : '',
    body: S.goals.length ? panel(S.goals.map((g) => goalRow(S, g, today)).join(''), 'list') : panel(empty('target', 'Worauf sparst du?', 'Leg Betrag und Wunschtermin fest. Finanzos rechnet aus, was du monatlich brauchst und wann du ankommst.', btn('Sparziel anlegen', 'newGoal'))),
  };
}

export function goalPage(S, today, id) {
  const g = S.goals.find((x) => x.id === id);
  if (!g) return missing('#/ziele', 'Dieses Sparziel gibt es nicht mehr.');
  const s = goalStatus(S, g, today), l = [...(g.deposits || [])].sort((a, b) => b.date.localeCompare(a.date));
  const line = (k, v) => (v ? `<div><dt>${k}</dt><dd>${v}</dd></div>` : '');
  return {
    title: g.name, back: '#/ziele', actions: `<button type="button" class="tb" ${act('editGoal', { id })} aria-label="Sparziel bearbeiten">${icon('pencil')}</button>`,
    hero: `<div class="hero small"><div class="hero-n">${eurBig(s.saved)}</div><div class="hero-s">von ${eur(g.target)}</div>${bar(s.ratio, 'champ')}<div class="hero-s">${part(s.ratio)} % geschafft${s.done ? '' : `, ${eur(s.left)} fehlen`}</div></div>`,
    body: `<div class="duo">${btn(icon('plus') + 'Einzahlen', 'deposit', { id, d: 1 })}${btn('Entnehmen', 'deposit', { id, d: -1 }, 'btn ghost')}</div>
      ${panel(`<h2>Prognose</h2>${s.done ? '<p class="lead"><b class="in">Ziel erreicht</b></p>' : s.eta ? `<p class="lead"><b>${dateLong(s.eta)}</b></p>` : '<p class="fine">Noch keine Prognose möglich. Zahl etwas ein oder trag eine geplante Monatsrate ein.</p>'}
        <dl class="facts">${line('Dein Tempo', s.rate > 0 ? `${eur(s.rate)} im Monat` : '')}${line('Geplante Rate', g.monthly ? `${eur(g.monthly)} im Monat` : '')}${line('Wunschtermin', g.date ? dateLong(g.date) : '')}${line('Dafür nötig', s.needed ? `${eur(s.needed)} im Monat` : '')}</dl>
        ${s.state === 'behind' ? `<p class="fine warn-t">Mit dem jetzigen Tempo wird es später als gewünscht.</p>` : s.state === 'late' ? '<p class="fine warn-t">Der Wunschtermin ist vorbei. Passe Termin oder Betrag an.</p>' : ''}
        ${s.basis ? `<p class="fine">Grundlage: ${s.basis === 'ist' ? 'was du in den letzten 90 Tagen tatsächlich gespart hast' : 'deine geplante Monatsrate'}.</p>` : ''}`)}
      ${head('Einzahlungen') + (l.length ? panel(l.map((d) => row({ ic: d.amount < 0 ? 'arrow-up-right' : 'arrow-down-left', tone: d.amount < 0 ? '' : 'in', title: d.amount < 0 ? 'Entnahme' : 'Einzahlung', sub: dateLong(d.date), value: eur(d.amount, { sign: true }), vtone: d.amount < 0 ? '' : 'in', a: 'editDeposit', data: { id, did: d.id } })).join(''), 'list') : panel('<p class="fine">Noch keine Einzahlung.</p>')) + '<p class="fine pad">Einzahlungen merken nur, wie viel du für dieses Ziel zurückgelegt hast. Dein Bargeld ändert sich dadurch nicht.</p>'}`,
  };
}

/* ---------- Kategorien ---------- */

export function categories(S) {
  const l = (k) => S.categories.filter((c) => c.kind === k && !c.archived), used = groupBy(S.transactions, (t) => t.categoryId);
  const r = (c) => row({ ic: c.icon, title: c.name, sub: [c.fixed ? 'Fixkosten' : '', used.has(c.id) ? plural(used.get(c.id).length, 'Eintrag', 'Einträge') : ''].filter(Boolean).join(', '), a: 'editCategory', data: { id: c.id }, chevron: true });
  return { title: 'Kategorien', back: '#/profil', hero: '', actions: `<button type="button" class="tb" ${act('newCategory')} aria-label="Kategorie hinzufügen">${icon('plus')}</button>`, body: head('Ausgaben') + panel(l('expense').map(r).join(''), 'list') + head('Einnahmen') + panel(l('income').map(r).join(''), 'list') };
}

/* ---------- Profil ---------- */

export function profile(S, today) {
  const set = S.settings, n = S.transactions.length, last = set.lastBackup;
  return {
    title: 'Profil', hero: '',
    body: `${ui.update ? panel(row({ ic: 'refresh-cw', tone: 'good', title: 'Neue Version bereit', sub: 'Antippen zum Aktualisieren, deine Daten bleiben', a: 'update', chevron: true }), 'list') : ''}${head('Persönlich')}${panel(`<label class="line"><span>Name</span><input data-set="name" value="${esc(set.name || '')}" placeholder="Wie heißt du?" autocomplete="given-name" maxlength="30" enterkeyhint="done"></label>
        <label class="line"><span>Beträge ausblenden</span><input type="checkbox" class="switch" data-set="hideAmounts"${set.hideAmounts ? ' checked' : ''}></label>`, 'form-list')}
      ${head('Dein Finanzos')}${panel([
        row({ ic: 'palette', title: 'Anpassen', sub: 'Erinnerungen, Zifferblatt, Übersicht', href: '#/anpassen', chevron: true }),
        row({ ic: ui.lockMeta ? 'shield-check' : 'lock-open', tone: ui.lockMeta ? 'good' : 'warn', title: 'Schutz', sub: ui.lockMeta ? `Verschlüsselt mit ${ui.lockMeta.kind === 'pass' ? 'Passwort' : 'Code'}${ui.lockMeta.face ? ' und Face ID' : ''}` : 'Noch kein Code festgelegt', href: '#/schutz', chevron: true }),
      ].join(''), 'list')}
      ${head('Verwalten')}${panel([
        row({ ic: 'banknote', title: 'Bargeld', href: '#/bargeld', chevron: true }),
        row({ ic: 'receipt', title: 'Verträge', value: String(purse(S, today).count), href: '#/abos', chevron: true }),
        row({ ic: 'hand-coins', title: 'Regelmäßiges Geld', value: String(S.recurring.filter((r) => r.active && r.type === 'income').length), href: '#/einkommen', chevron: true }),
        row({ ic: 'tag', title: 'Kategorien', href: '#/kategorien', chevron: true }),
        row({ ic: 'gauge', title: 'Budgets', value: String(S.budgets.length), href: '#/budgets', chevron: true }),
        row({ ic: 'target', title: 'Sparziele', value: String(S.goals.length), href: '#/ziele', chevron: true }),
        row({ ic: 'sparkles', title: 'Assistent', href: '#/assistent', chevron: true }),
      ].join(''), 'list')}
      ${head('Daten')}${panel([
        row({ ic: 'shield-check', tone: !last && n >= 15 ? 'warn' : '', title: 'Backup & Wiederherstellung', sub: last ? `Letztes Backup ${dateLong(last)}` : 'Noch kein Backup erstellt', href: '#/sicherung', chevron: true }),
        row({ ic: 'lock', title: 'Datenschutz & Status', href: '#/datenschutz', chevron: true }),
      ].join(''), 'list')}
      <p class="fine pad center">Finanzos ${APP_VERSION}</p>`,
  };
}

export function backup(S, today) {
  const last = S.settings.lastBackup;
  return {
    title: 'Backup', back: '#/profil', hero: '',
    body: `${panel(`<h2>Backup erstellen</h2><p class="fine">${last ? `Letztes Backup: ${dateLong(last)} (${daysBetween(last, today) === 0 ? 'heute' : `vor ${plural(daysBetween(last, today), 'Tag', 'Tagen')}`}).` : 'Du hast noch kein Backup erstellt.'} Die Datei enthält dein Bargeld, alle Einträge, Verträge, Budgets und Ziele. Speichere sie zum Beispiel in der Dateien-App.</p>
        <label class="line"><span>Mit Passwort verschlüsseln</span><input type="checkbox" class="switch" id="encToggle"></label>
        <div id="encBox" hidden><input id="encPw" class="input" type="password" placeholder="Passwort, mindestens 8 Zeichen" autocomplete="new-password"><p class="fine">Ohne dieses Passwort lässt sich das Backup nicht öffnen. Es gibt keine Rücksetzung.</p></div>
        <p class="err" id="encErr" hidden></p>${btn(icon('download') + 'Backup-Datei speichern', 'export', {}, 'btn wide')}`)}
      ${panel(`<h2>Wiederherstellen</h2><p class="fine">Wähle eine Backup-Datei. Du siehst zuerst, was darin steht, und entscheidest dann.</p><label class="btn ghost wide">${icon('upload')}Backup-Datei wählen<input type="file" id="importFile" accept=".json,application/json,text/plain" hidden></label>`)}
      ${panel(`<h2>Sicherungspunkte auf diesem iPhone</h2><p class="fine">Finanzos legt täglich und vor jedem Import automatisch einen Stand ab, die letzten fünf bleiben erhalten. Sie helfen bei Fehlern, ersetzen aber kein Backup: Löschst du die App, sind sie weg.</p><div id="snaps"><p class="fine">Wird geladen …</p></div>`)}
      ${panel(`<h2>Alle Daten löschen</h2><p class="fine">Entfernt sämtliche Finanzdaten und Einstellungen von diesem iPhone.</p>${btn(icon('trash-2') + 'Alles löschen', 'wipe', {}, 'btn danger ghost wide')}`)}`,
  };
}

export function privacy() {
  return {
    title: 'Datenschutz & Status', back: '#/profil', hero: '',
    body: `${panel(`<div id="status">${statusRows()}</div>`, 'list')}
      ${panel(`<h2>Wo deine Daten liegen</h2><p>Nur auf diesem iPhone, in der Datenbank dieser App. Im GitHub-Repository steht ausschließlich der Programmcode.</p><p>Eine Sicherheitsregel in der App (Content Security Policy) verbietet dem Browser jede Verbindung zu fremden Servern. Es gibt keine Werbung, keine Statistik und kein Konto.</p>`)}
      ${panel(`<h2>Was du wissen solltest</h2><ul class="dots"><li>Mit einem Code unter Profil, Schutz ist alles auf diesem iPhone verschlüsselt. Ohne Code kann jeder die App öffnen, der dein entsperrtes iPhone in der Hand hat.</li><li>Löschst du die App vom Home-Bildschirm, löscht iOS auch die Daten. Vorher Backup erstellen.</li><li>Safari und die App auf dem Home-Bildschirm haben getrennte Speicher.</li><li>Finanzos kann keine Mitteilungen senden, solange die App geschlossen ist. Dafür gibst du deine Rechnungen an Kalender oder Erinnerungen weiter.</li></ul>`)}
      ${panel(`<h2>Screenshots, Bank und KI</h2><p>Screenshots liest eine Texterkennung direkt auf deinem iPhone. Das Bild wird nicht gespeichert und nirgends hingeschickt. Mit einer Bank oder KI ist Finanzos nicht verbunden, und es bewegt kein Geld.</p>`)}`,
  };
}
export function statusRows() {
  const s = ui.status, r = (ok, ic, title, sub) => row({ ic, tone: ok ? 'good' : 'warn', title, sub });
  return [
    r(s.standalone, 'smartphone', s.standalone ? 'Als App installiert' : 'Läuft im Browser', s.standalone ? 'Geöffnet vom Home-Bildschirm' : 'Installiere Finanzos über „Zum Home-Bildschirm“'),
    r(s.offline, 'wifi-off', s.offline ? 'Offline bereit' : 'Noch nicht offline bereit', s.offline ? 'Die App startet auch ohne Internet' : 'Öffne die App einmal mit Internet und starte sie neu'),
    row({ ic: ui.lockMeta ? 'shield-check' : 'lock-open', tone: ui.lockMeta ? 'good' : 'warn', title: ui.lockMeta ? 'Daten verschlüsselt' : 'Daten nicht verschlüsselt', sub: ui.lockMeta ? 'AES mit 256 Bit, geschützt durch deinen Code' : 'Leg unter Schutz einen Code fest', href: '#/schutz' }),
    r(s.persisted, 'database', s.persisted ? 'Speicher zugesichert' : 'Speicher nicht zugesichert', s.persisted ? 'iOS räumt die Daten nicht von selbst auf' : 'Erstelle regelmäßig ein Backup'),
    row({ ic: 'info', title: 'Belegter Speicher', value: s.usage != null ? `${(s.usage / 1048576).toLocaleString('de-DE', { maximumFractionDigits: 1 })} MB` : 'unbekannt' }),
  ].join('');
}

function missing(back, text) {
  return { title: 'Nicht gefunden', back, hero: '', body: panel(empty('search', 'Nicht mehr da', text, `<a class="btn" href="${back}">Zurück</a>`)) };
}
