/* Finanzos – alle Seiten. Jede Funktion bekommt den Zustand und liefert fertiges HTML. */

import { answer, EXAMPLES, insights } from './assistant.js';
import { chart, dataTable, ringPaths, wobble } from './charts.js';
import { ACCOUNT_TYPES, CONTRACT_STATUS, INTERVALS, USAGE } from './data.js';
import {
  available, balanceAt, budgetStatus, cancelBy, catOf, compareMonths, contractPayments, contractRuns, contractTotals, detectSubscriptions, duplicates,
  effect, firstDate, fixedCosts, forecast, goalStatus, monthlyOf, monthsBack, monthStats, netWorth, spendingCurve, unusual, upcoming, wealthSeries, yearlyOf,
} from './engine.js';
import { icon } from './icons.js';
import { APP_VERSION } from './store.js';
import {
  addDays, dateLong, dateShort, dayLabel, daysBetween, esc, eur, eurBig, groupBy, inDays, isHidden, monthEnd, monthName, monthShort, monthStart, normKey, pct, plural, sum, ymAdd, ymOf,
} from './util.js';

/* Merkt sich Filter und Auswahl, solange die App offen ist */
export const ui = {
  filter: { q: '', type: '', account: '', category: '', from: '', to: '', min: null, max: null }, limit: 80,
  txTab: 'verlauf', aboTab: 'laufend', month: null, range: 6, wealth: '6m', chat: [], status: {},
};

/* ---------- Bausteine ---------- */

const badge = (name, cls = '') => `<span class="badge ${cls}">${icon(name)}</span>`;
const act = (a, data = {}) => `data-act="${a}"${Object.entries(data).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('')}`;
const btn = (label, a, data, cls = 'btn') => `<button type="button" class="${cls}" ${act(a, data)}>${label}</button>`;

export function row({ ic, tone = '', title, sub = '', value = '', valueSub = '', vtone = '', href, a, data, extra = '', chevron = false }) {
  const inner = `${ic ? badge(ic, tone) : ''}<span class="row-t"><span class="row-title">${esc(title)}</span>${sub ? `<span class="row-sub">${sub}</span>` : ''}</span>
    ${value || valueSub ? `<span class="row-v"><span class="row-value ${vtone}">${value}</span>${valueSub ? `<span class="row-sub">${valueSub}</span>` : ''}</span>` : ''}${chevron ? icon('chevron-right', 'chev') : ''}`;
  const main = href ? `<a class="row" href="${esc(href)}">${inner}</a>` : a ? `<button type="button" class="row" ${act(a, data)}>${inner}</button>` : `<div class="row">${inner}</div>`;
  return extra ? `<div class="row-wrap">${main}${extra}</div>` : main;
}
const panel = (html, cls = '') => `<section class="panel ${cls}">${html}</section>`;
const head = (title, link) => `<div class="sec"><h2>${esc(title)}</h2>${link || ''}</div>`;
const more = (label, href) => `<a class="link" href="${href}">${label}</a>`;
const empty = (ic, title, text, button = '') => `<div class="empty">${badge(ic, 'big')}<h3>${title}</h3><p>${text}</p>${button}</div>`;
const bar = (ratio, state = 'ok') => `<span class="meter ${state}"><i style="width:${Math.max(0, Math.min(100, ratio * 100)).toFixed(1)}%"></i></span>`;
/* Angefangene Ziele zeigen nie 100 %, solange etwas fehlt */
const part = (r) => (r >= 1 ? 100 : Math.min(99, Math.round(r * 100)));
const ring = (ratio, size = 56) => { const r = size / 2 - 4, c = 2 * Math.PI * r; return `<svg class="pring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true"><circle class="tr" cx="${size / 2}" cy="${size / 2}" r="${r}"/><circle class="fg" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-dasharray="${(c * ratio).toFixed(1)} ${c.toFixed(1)}"/><text x="50%" y="50%" dy=".35em" text-anchor="middle">${part(ratio)}%</text></svg>`; };
const chips = (items, cur, a) => `<div class="chips" role="group">${items.map(([v, label]) => `<button type="button" class="chip${v === cur ? ' on' : ''}" aria-pressed="${v === cur}" ${act(a, { v })}>${label}</button>`).join('')}</div>`;
const seg = (items, cur, a) => `<div class="seg" role="group">${items.map(([v, label]) => `<button type="button" class="${v === cur ? 'on' : ''}" aria-pressed="${v === cur}" ${act(a, { v })}>${label}</button>`).join('')}</div>`;

const accName = (S, id) => S.accounts.find((a) => a.id === id)?.name || 'Konto';
const catName = (S, id) => catOf(S, id)?.name || 'Ohne Kategorie';

function txRow(S, t, accId) {
  const c = catOf(S, t.categoryId);
  if (t.type === 'transfer') {
    const v = accId ? effect(t, accId) : t.amount;
    return row({ ic: 'arrow-left-right', title: t.merchant || 'Umbuchung', sub: esc(`${accName(S, t.accountId)} nach ${accName(S, t.toAccountId)}`), value: accId ? eur(v, { sign: true }) : eur(v), vtone: 'mutedv', a: 'editTx', data: { id: t.id } });
  }
  if (t.type === 'adjust') return row({ ic: 'scale', title: 'Kontostand angepasst', sub: esc(accName(S, t.accountId)), value: eur(t.amount, { sign: true }), vtone: 'mutedv', a: 'editTx', data: { id: t.id } });
  const tags = [esc(c?.name || 'Ohne Kategorie')];
  if (!accId && S.accounts.length > 1) tags.push(esc(accName(S, t.accountId)));
  const auto = t.source === 'auto' ? icon('repeat', 'mini') : '';
  return row({ ic: c?.icon || 'tag', tone: t.type === 'income' ? 'in' : '', title: t.merchant || c?.name || 'Buchung', sub: auto + tags.join(', ') + (t.note ? `<span class="note">${esc(t.note)}</span>` : ''), value: eur(t.type === 'income' ? t.amount : -t.amount, { sign: true }), vtone: t.type === 'income' ? 'in' : '', a: 'editTx', data: { id: t.id } });
}

function planRow(S, x, today, withActions = true) {
  const due = x.kind !== 'tx' && x.date <= today && !(x.ref.autoBook || x.ref.auto);
  const ic = x.type === 'transfer' ? 'arrow-left-right' : catOf(S, x.categoryId)?.icon || (x.type === 'income' ? 'arrow-down-left' : 'calendar-clock');
  const link = x.kind === 'contract' ? { href: '#/abo/' + x.ref.id } : x.kind === 'recurring' ? { a: 'editRec', data: { id: x.ref.id } } : { a: 'editTx', data: { id: x.ref.id } };
  return row({
    ic, tone: x.type === 'income' ? 'in' : '', title: x.name || (x.type === 'transfer' ? 'Umbuchung' : 'Zahlung'), sub: `<span class="${due ? 'warn-t' : ''}">${dateShort(x.date, today)}, ${inDays(x.date, today)}</span>`,
    value: eur(x.type === 'expense' ? -x.amount : x.amount, { sign: x.type === 'income' }), vtone: x.type === 'income' ? 'in' : x.type === 'transfer' ? 'mutedv' : '', ...link,
    extra: due && withActions ? `<div class="row-act">${btn(icon('check') + 'Erfolgt', 'bookDue', { kind: x.kind, id: x.ref.id }, 'btn small')}${btn('Überspringen', 'skipDue', { kind: x.kind, id: x.ref.id }, 'btn small ghost')}</div>` : '',
  });
}

function hint(i) {
  const a = i.action;
  const go = !a ? '' : a.href ? `<a class="link" href="${esc(a.href)}">${esc(a.label)}</a>` : btn(esc(a.label), a.act, { id: a.id }, 'link');
  return `<article class="hint">${badge(i.icon, i.level)}<div><h3>${esc(i.title)}</h3><p>${esc(i.text)}</p>
    <details><summary>Warum sehe ich das?</summary><p>${esc(i.why)}</p></details>
    <div class="hint-act">${go}${btn('Ausblenden', 'hideHint', { id: i.id }, 'link quiet')}</div></div></article>`;
}

/* Jahresringe als leiser Hintergrund im Kopfbereich: dieselben Monatswerte wie in den Analysen */
function heroRings(S, today) {
  const ms = monthsBack(ymOf(today), 12).map((ym) => monthStats(S, ym, today)), P = ringPaths(ms, 200);
  return `<svg class="hero-rings" viewBox="0 0 420 420" aria-hidden="true">${P.map((p, i) => `<path d="${wobble(210, 210, p.outer, i)}"/>`).join('')}</svg>`;
}

/* ---------- Übersicht ---------- */

export function dashboard(S, today) {
  const ym = ymOf(today), nw = netWorth(S, today), st = monthStats(S, ym, today), av = available(S, today), fix = fixedCosts(S, today), f = forecast(S, today);
  const before = netWorth(S, monthEnd(ymAdd(ym, -1))), diff = nw - before;
  const first = firstDate(S, today), from = [addDays(today, -182), first].sort().pop(), pts = wealthSeries(S, from, today);
  const hour = new Date().getHours(), hello = hour < 5 ? 'Gute Nacht' : hour < 11 ? 'Guten Morgen' : hour < 18 ? 'Guten Tag' : 'Guten Abend';
  const accs = S.accounts.filter((a) => !a.archived), tips = insights(S, today), plan = upcoming(S, today, addDays(today, 30));
  const buds = budgetStatus(S, ym, today), freeShare = av.liquid > 0 ? Math.max(0, av.free) / av.liquid : 0;

  /* Kurz vor Monatswechsel: Was geht gleich danach ab? */
  const next = daysBetween(today, av.end) <= 6 ? upcoming(S, today, addDays(av.end, 5)).filter((x) => x.date > av.end) : [], nOut = sum(next.filter((x) => x.type !== 'income'), (x) => x.amount), nIn = sum(next.filter((x) => x.type === 'income'), (x) => x.amount);
  const ahead = nOut ? `<span class="fine ahead">Bis zum ${dateShort(addDays(av.end, 5), av.end)} gehen danach ${eur(nOut)} ab${nIn ? `, ${eur(nIn)} kommen rein` : ''}.</span>` : '';

  const hero = `${heroRings(S, today)}<div class="hero">
    <div class="hero-l" id="heroLabel">Gesamtvermögen</div>
    <div class="hero-n" id="heroValue" data-v="${nw}">${eurBig(nw)}</div>
    <div class="hero-s" id="heroSub">${first < monthStart(ym) ? `${eur(diff, { sign: true })} seit Monatsbeginn` : `Stand ${dateLong(today)}`}</div>
    ${pts.length > 2 ? chart('line', { points: pts, tone: 'champ', hero: true, height: 116, label: 'Vermögensentwicklung der letzten Monate', onScrub: (p) => window.finanzosScrub?.(p) }) : '<div class="hero-gap"></div>'}
    </div>
    <div class="acc-strip">${accs.map((a) => { const b = balanceAt(S, a, today); return `<a class="acc" href="#/konto/${esc(a.id)}">${icon(ACCOUNT_TYPES[a.type].icon)}<span>${esc(a.name)}</span><b>${eur(b)}</b></a>`; }).join('')}<button type="button" class="acc add" ${act('newAccount')}>${icon('plus')}<span>Konto hinzufügen</span></button></div>`;

  const body = `
    <details class="panel avail"><summary><span class="lab">Verfügbar bis Monatsende</span><span class="big">${eurBig(av.free)}</span>
      ${av.liquid > 0 ? `<span class="split" aria-hidden="true"><i class="free" style="flex:${freeShare.toFixed(3)}"></i>${freeShare < 1 ? `<i class="plan" style="flex:${(1 - freeShare).toFixed(3)}"></i>` : ''}</span>` : ''}
      <span class="legend"><span><i class="k free"></i>frei</span>${av.planned ? `<span><i class="k plan"></i>${eur(av.planned)} verplant</span>` : '<span>nichts mehr verplant</span>'}<span class="how">Berechnung${icon('chevron-down')}</span></span>${ahead}</summary>
      <dl class="calc">${av.accounts.map((a) => `<div><dt>${esc(a.name)}</dt><dd>${eur(balanceAt(S, a, today))}</dd></div>`).join('')}
      ${av.out.map((x) => `<div><dt>${esc(x.name || 'Zahlung')}, ${dateShort(x.date, today)}</dt><dd>${eur(-x.amount)}</dd></div>`).join('')}
      <div class="total"><dt>Verfügbar</dt><dd>${eur(av.free)}</dd></div></dl>
      ${av.expected ? `<p class="fine">Noch erwartete Einnahmen von ${eur(av.expected)} sind nicht eingerechnet.</p>` : ''}
      <p class="fine">Spar- und Vermögenskonten zählen nicht dazu. Das stellst du je Konto ein.</p></details>

    ${head(monthName(ym), more('Analysen', '#/analysen'))}
    <section class="panel quad">
      <a href="#/buchungen?type=income&m=${ym}"><span class="lab">Einnahmen</span><b class="in">${eur(st.income, { round: true })}</b></a>
      <a href="#/buchungen?type=expense&m=${ym}"><span class="lab">Ausgaben</span><b>${eur(st.expense, { round: true })}</b></a>
      <a href="#/abos"><span class="lab">Fixkosten pro Monat</span><b>${eur(fix.monthly, { round: true })}</b></a>
      <a href="#/analysen"><span class="lab">Sparquote</span><b>${pct(st.rate)}</b></a>
    </section>

    ${f.quality === 'keine' ? '' : `<a class="panel fcast" href="#/analysen"><span class="lab">Prognose zum Monatsende</span>
      <span class="fc-row"><b class="${f.result >= 0 ? 'in' : 'out'}">${eur(f.result, { sign: true, round: true })}</b><span>${f.result >= 0 ? 'bleiben voraussichtlich übrig' : 'fehlen voraussichtlich'}</span></span>
      <span class="fc-bar" aria-hidden="true"><i class="done" style="width:${(Math.min(1, st.expense / Math.max(1, f.expense, f.income)) * 100).toFixed(1)}%"></i><i class="exp" style="width:${(Math.min(1, (f.expense - st.expense) / Math.max(1, f.expense, f.income)) * 100).toFixed(1)}%"></i></span>
      <span class="fine">${eur(st.expense, { round: true })} ausgegeben, ${eur(f.expense, { round: true })} bis Monatsende erwartet${f.quality === 'gut' ? '' : '. Noch eine grobe Schätzung'}</span></a>`}

    ${head('Assistent', more(tips.length > 2 ? `Alle ${tips.length} Hinweise` : 'Öffnen', '#/assistent'))}
    ${tips.length ? `<section class="hints">${tips.slice(0, 2).map(hint).join('')}</section>` : panel(`<p class="calm">${icon('circle-check')}Gerade gibt es nichts, was deine Aufmerksamkeit braucht.</p>`)}

    ${head('Anstehende Zahlungen', plan.length ? more('Alle', '#/zahlungen') : '')}
    ${plan.length ? panel(plan.slice(0, 4).map((x) => planRow(S, x, today)).join(''), 'list') : panel(empty('calendar-clock', 'Nichts geplant', 'Trag Abos und regelmäßige Zahlungen ein, dann siehst du hier, was als Nächstes abgeht.', btn('Abo hinzufügen', 'newContract')))}

    ${head('Budgets', buds.length ? more('Alle', '#/budgets') : '')}
    ${buds.length ? panel(buds.slice(0, 4).map((b) => budgetRow(S, b)).join(''), 'list') : panel(empty('gauge', 'Noch kein Budget', 'Mit einem Limit pro Monat merkst du früh, wenn es mehr wird.', btn('Budget festlegen', 'newBudget')))}

    ${head('Sparziele', S.goals.length ? more('Alle', '#/ziele') : '')}
    ${S.goals.length ? panel(S.goals.slice(0, 3).map((g) => goalRow(S, g, today)).join(''), 'list') : panel(empty('target', 'Worauf sparst du?', 'Leg ein Ziel an und sieh, wann du es erreichst.', btn('Sparziel anlegen', 'newGoal')))}`;
  return { title: S.settings.name ? `${hello}, ${S.settings.name}` : hello, hero, body, big: true, actions: `<button type="button" class="tb" ${act('toggleHide')} aria-label="${isHidden() ? 'Beträge anzeigen' : 'Beträge ausblenden'}">${icon(isHidden() ? 'eye-off' : 'eye')}</button>` };
}

function budgetRow(S, b) {
  const c = b.id === 'total' ? { name: 'Monat gesamt', icon: 'gauge' } : catOf(S, b.id) || { name: 'Gelöschte Kategorie', icon: 'tag' };
  const txt = b.state === 'over' ? `<span class="out">${eur(-b.left)} über dem Limit</span>` : b.perDay ? `Noch ${eur(b.left)}, ${eur(b.perDay)} pro Tag` : `Noch ${eur(b.left)}`;
  return `<button type="button" class="row bud" ${act('editBudget', { id: b.id })}>${badge(b.state === 'ok' ? c.icon : 'triangle-alert', b.state === 'ok' ? '' : b.state)}<span class="row-t"><span class="bud-h"><span class="row-title">${esc(c.name)}</span><span class="row-value">${eur(b.spent, { round: true })} <small>von ${eur(b.amount, { round: true })}</small></span></span>${bar(b.ratio, b.state)}<span class="row-sub">${txt}</span></span></button>`;
}

function goalRow(S, g, today) {
  const s = goalStatus(S, g, today);
  const sub = s.done ? 'Ziel erreicht' : s.eta ? `Voraussichtlich ${monthName(ymOf(s.eta))}` : 'Noch keine Prognose';
  return `<a class="row goal" href="#/ziel/${esc(g.id)}">${ring(s.ratio)}<span class="row-t"><span class="row-title">${esc(g.name)}</span><span class="row-sub">${eur(s.saved, { round: true })} von ${eur(g.target, { round: true })}</span><span class="row-sub ${s.state === 'behind' ? 'warn-t' : ''}">${sub}${s.state === 'behind' ? ', später als geplant' : ''}</span></span>${icon('chevron-right', 'chev')}</a>`;
}

/* ---------- Buchungen ---------- */

export function filterTx(S, F, today) {
  const q = F.q.trim().toLowerCase(), num = q.replace(/\s|€/g, '');
  return S.transactions.filter((t) => {
    if (F.type && t.type !== F.type) return false;
    if (F.account && t.accountId !== F.account && t.toAccountId !== F.account) return false;
    if (F.category && t.categoryId !== F.category) return false;
    if (F.from && t.date < F.from) return false;
    if (F.to && t.date > F.to) return false;
    if (F.min != null && Math.abs(t.amount) < F.min) return false;
    if (F.max != null && Math.abs(t.amount) > F.max) return false;
    if (!q) return true;
    const hay = `${t.merchant} ${t.note} ${catOf(S, t.categoryId)?.name || ''} ${accName(S, t.accountId)} ${t.type === 'transfer' ? 'umbuchung ' + accName(S, t.toAccountId) : ''} ${t.type === 'adjust' ? 'angepasst korrektur' : ''}`.toLowerCase();
    return q.split(/\s+/).every((w) => hay.includes(w)) || (/^\d/.test(num) && (Math.abs(t.amount) / 100).toFixed(2).replace('.', ',').startsWith(num.replace('.', ',')));
  }).sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));
}

export function txList(S, list, today, limit, accId) {
  const shown = list.slice(0, limit);
  return [...groupBy(shown, (t) => t.date)].map(([d, l]) => {
    const net = sum(l, (t) => (t.type === 'income' ? t.amount : t.type === 'expense' ? -t.amount : 0));
    return `<div class="day"><span>${dayLabel(d, today)}</span>${net ? `<span>${eur(net, { sign: true })}</span>` : ''}</div><section class="panel list">${l.map((t) => txRow(S, t, accId)).join('')}</section>`;
  }).join('') + (list.length > limit ? `<p class="center">${btn(`Weitere ${Math.min(80, list.length - limit)} anzeigen`, 'moreTx', {}, 'btn ghost')}</p>` : '');
}

export function transactionsBody(S, today) {
  const F = ui.filter, list = filterTx(S, F, today);
  const inc = sum(list.filter((t) => t.type === 'income' && t.date <= today), (t) => t.amount), exp = sum(list.filter((t) => t.type === 'expense' && t.date <= today), (t) => t.amount);
  const n = ['account', 'category', 'min', 'max'].filter((k) => F[k] !== '' && F[k] != null).length + (F.from || F.to ? 1 : 0);
  const active = [];
  if (F.from || F.to) active.push([F.from && F.to && ymOf(F.from) === ymOf(F.to) && F.from.endsWith('-01') && F.to === monthEnd(ymOf(F.to)) ? monthName(ymOf(F.from)) : `${F.from ? dateShort(F.from, today) : 'Anfang'} bis ${F.to ? dateShort(F.to, today) : 'heute'}`, 'date']);
  if (F.category) active.push([catName(S, F.category), 'category']);
  if (F.account) active.push([accName(S, F.account), 'account']);
  if (F.min != null || F.max != null) active.push([`${F.min != null ? 'ab ' + eur(F.min, { round: true, show: true }) : ''} ${F.max != null ? 'bis ' + eur(F.max, { round: true, show: true }) : ''}`.trim(), 'amount']);
  return `<div class="filters">${chips([['', 'Alle'], ['expense', 'Ausgaben'], ['income', 'Einnahmen'], ['transfer', 'Umbuchungen']], F.type, 'txType')}<button type="button" class="chip icon${n ? ' on' : ''}" ${act('openFilter')} aria-label="Filter">${icon('sliders-horizontal')}${n || ''}</button></div>
    ${active.length ? `<div class="active">${active.map(([l, k]) => `<button type="button" class="chip on" ${act('dropFilter', { k })}>${esc(l)}${icon('x')}</button>`).join('')}</div>` : ''}
    ${!S.transactions.length ? panel(empty('receipt-text', 'Noch keine Buchungen', 'Tipp auf das Plus und schreib zum Beispiel „35 € bei REWE“. Den Rest erkennt Finanzos.', btn('Erste Buchung eintragen', 'newTx')))
      : !list.length ? panel(empty('search', 'Nichts gefunden', 'Keine Buchung passt zu Suche und Filter.', btn('Filter zurücksetzen', 'resetFilter')))
      : `<div class="sums"><span>${plural(list.length, 'Buchung', 'Buchungen')}</span><span class="in">${eur(inc, { sign: true })}</span><span>${eur(-exp)}</span></div>${txList(S, list, today, ui.limit)}`}`;
}

export function transactions(S, today) {
  const rec = ui.txTab === 'wiederkehrend';
  return {
    title: 'Buchungen',
    hero: `<div class="top-tools">${seg([['verlauf', 'Verlauf'], ['wiederkehrend', 'Wiederkehrend']], ui.txTab, 'txTab')}
      ${rec ? '' : `<label class="search">${icon('search')}<input id="txSearch" type="search" placeholder="Händler, Kategorie, Betrag" value="${esc(ui.filter.q)}" autocomplete="off" enterkeyhint="search" aria-label="Buchungen durchsuchen"></label>`}</div>`,
    body: `<div id="txBody">${rec ? recurringBody(S, today) : transactionsBody(S, today)}</div>`,
  };
}

function recurringBody(S, today) {
  const on = S.recurring.filter((r) => r.active).sort((a, b) => a.nextDate.localeCompare(b.nextDate)), off = S.recurring.filter((r) => !r.active);
  const r1 = (r) => row({ ic: r.type === 'transfer' ? 'arrow-left-right' : catOf(S, r.categoryId)?.icon || 'repeat', tone: r.type === 'income' ? 'in' : '', title: r.merchant || 'Umbuchung', sub: r.active ? `${INTERVALS[r.interval].name}, nächste am ${dateShort(r.nextDate, today)}${r.auto ? '' : ', mit Bestätigung'}` : 'Beendet', value: eur(r.type === 'expense' ? -r.amount : r.amount, { sign: r.type === 'income' }), vtone: r.type === 'income' ? 'in' : r.type === 'transfer' ? 'mutedv' : '', a: 'editRec', data: { id: r.id } });
  const m = (t) => sum(on.filter((r) => r.type === t), (r) => monthlyOf(r.amount, r.interval));
  return `<p class="intro">Gehalt, Miete, Dauerauftrag aufs Sparkonto: Was regelmäßig kommt und geht, trägt Finanzos am Fälligkeitstag für dich ein. Abos und Verträge gehören in den Bereich Abos.</p>
    ${on.length ? `<div class="sums"><span>Pro Monat</span><span class="in">${eur(m('income'), { sign: true })}</span><span>${eur(-m('expense'))}</span></div>${panel(on.map(r1).join(''), 'list')}` : panel(empty('repeat', 'Noch nichts Wiederkehrendes', 'Leg zum Beispiel dein Gehalt und deine Miete an. Damit werden Prognose und verfügbares Geld deutlich genauer.', btn('Hinzufügen', 'newRec')))}
    ${off.length ? head('Beendet') + panel(off.map(r1).join(''), 'list') : ''}${on.length ? `<p class="center">${btn(icon('plus') + 'Wiederkehrende Buchung', 'newRec', {}, 'btn ghost')}</p>` : ''}`;
}

/* ---------- Anstehende Zahlungen ---------- */

export function payments(S, today) {
  const l = upcoming(S, today, addDays(today, 60)), exp = sum(l.filter((x) => x.type === 'expense' && x.date <= addDays(today, 30)), (x) => x.amount);
  const g = groupBy(l, (x) => (x.date < today || (x.date === today) ? 'Fällig' : x.date <= addDays(today, 7) ? 'In den nächsten 7 Tagen' : monthName(ymOf(x.date))));
  return {
    title: 'Anstehende Zahlungen', back: '#/', hero: `<div class="hero small"><div class="hero-l">Ausgaben in den nächsten 30 Tagen</div><div class="hero-n">${eurBig(exp)}</div></div>`,
    body: l.length ? [...g].map(([k, x]) => head(k) + panel(x.map((p) => planRow(S, p, today)).join(''), 'list')).join('') : panel(empty('calendar-clock', 'Nichts geplant', 'In den nächsten 60 Tagen steht nichts an.', btn('Abo hinzufügen', 'newContract'))),
  };
}

/* ---------- Abos und Verträge ---------- */

export const statusPill = (c) => `<span class="pill ${CONTRACT_STATUS[c.status].tone}">${CONTRACT_STATUS[c.status].name}</span>`;

export function contracts(S, today) {
  const t = contractTotals(S, today), sug = detectSubscriptions(S, today);
  const tabs = { laufend: (c) => contractRuns(c, today), vorgemerkt: (c) => c.status === 'vorgemerkt', beendet: (c) => !contractRuns(c, today) };
  const list = S.contracts.filter(tabs[ui.aboTab]).sort((a, b) => (a.nextPayment || '9').localeCompare(b.nextPayment || '9'));
  const line = (c) => {
    const by = cancelBy(c), near = by && contractRuns(c, today) && c.status !== 'gekuendigt' && daysBetween(today, by) >= 0 && daysBetween(today, by) <= 45;
    const sub = near ? `<span class="warn-t">Kündbar bis ${dateShort(by, today)}</span>` : c.status === 'gekuendigt' ? `Endet am ${dateShort(c.endsOn, today)}` : c.status === 'abgelaufen' ? 'Beendet' : c.nextPayment ? `Nächste Zahlung ${dateShort(c.nextPayment, today)}` : 'Kein Zahlungstermin';
    return row({ ic: catOf(S, c.categoryId)?.icon || 'repeat', title: c.provider, sub: sub + (c.status === 'aktiv' ? '' : statusPill(c)), value: eur(c.amount), valueSub: INTERVALS[c.interval].per, href: '#/abo/' + c.id });
  };
  return {
    title: 'Abos & Verträge', actions: `<button type="button" class="tb" ${act('newContract')} aria-label="Abo oder Vertrag hinzufügen">${icon('plus')}</button>`,
    hero: `<div class="hero small"><div class="hero-l">Laufende Kosten pro Monat</div><div class="hero-n">${eurBig(t.monthly)}</div><div class="hero-s">${eur(t.yearly)} im Jahr, ${plural(t.running.length, 'Vertrag', 'Verträge')}</div></div>`,
    body: `${sug.length ? head('Sieht nach einem Abo aus') + `<section class="panel list">${sug.map((s) => row({ ic: catOf(S, s.categoryId)?.icon || 'repeat', title: s.name, sub: `${s.count}-mal ${INTERVALS[s.interval].name.toLowerCase()}, zuletzt ${dateShort(s.last, today)}`, value: eur(s.amount), valueSub: `${eur(yearlyOf(s.amount, s.interval), { round: true })} im Jahr`, extra: `<div class="row-act">${btn(icon('check') + 'Übernehmen', 'acceptSub', { key: s.key }, 'btn small')}${btn('Kein Abo', 'rejectSub', { key: s.key }, 'btn small ghost')}</div>` })).join('')}</section>` : ''}
      ${t.savings || t.markedYearly ? head('Einsparpotenzial') + `<section class="panel save"><div class="save-n">${eur(t.savings + t.markedYearly, { round: true })}<small>im Jahr</small></div>
        ${t.unused.length ? `<p>${eur(t.savings, { round: true })} durch selten oder nie genutzte Verträge: ${t.unused.map((c) => `<a href="#/abo/${esc(c.id)}">${esc(c.provider)}</a>`).join(', ')}.</p>` : ''}
        ${t.marked.length ? `<p>${eur(t.markedYearly, { round: true })} durch vorgemerkte Kündigungen, die noch nicht bestätigt sind: ${t.marked.map((c) => `<a href="#/abo/${esc(c.id)}">${esc(c.provider)}</a>`).join(', ')}.</p>` : ''}</section>` : ''}
      ${S.contracts.length ? `<div class="filters">${chips([['laufend', `Laufend ${S.contracts.filter(tabs.laufend).length}`], ['vorgemerkt', `Vorgemerkt ${S.contracts.filter(tabs.vorgemerkt).length}`], ['beendet', `Beendet ${S.contracts.filter(tabs.beendet).length}`]], ui.aboTab, 'aboTab')}</div>
        ${list.length ? panel(list.map(line).join(''), 'list') : panel(`<p class="calm">${icon('info')}In dieser Ansicht ist nichts eingetragen.</p>`)}`
        : panel(empty('repeat', 'Noch keine Verträge', 'Trag Netflix, Handyvertrag oder Versicherung ein. Du siehst Gesamtkosten, nächste Abbuchungen und Kündigungsfristen auf einen Blick.', btn('Ersten Vertrag anlegen', 'newContract')))}
      ${t.groups.length ? head('Ähnliche Dienste') + panel(t.groups.map((g) => row({ ic: 'layers', title: `${g.items.length}-mal ${g.name}`, sub: esc(g.items.map((c) => c.provider).join(', ')), value: eur(g.yearly, { round: true }), valueSub: 'im Jahr' })).join(''), 'list') : ''}
      ${S.contracts.length ? `<p class="fine pad">„Gekündigt“ zeigt Finanzos nur, wenn du eine Kündigungsbestätigung eingetragen hast. Vorgemerkte Kündigungen zählen weiter als laufende Kosten.</p>` : ''}`,
  };
}

export function contractPage(S, today, id) {
  const c = S.contracts.find((x) => x.id === id);
  if (!c) return missing('#/abos', 'Diesen Vertrag gibt es nicht mehr.');
  const pays = contractPayments(S, c, today), by = cancelBy(c), run = contractRuns(c, today);
  const unit = { days: ['Tag', 'Tage'], weeks: ['Woche', 'Wochen'], months: ['Monat', 'Monate'] }[c.noticeUnit || 'months'];
  const line = (k, v) => (v ? `<div><dt>${k}</dt><dd>${v}</dd></div>` : '');
  const events = [...(c.history || []).map((h, i) => ({ date: h.date, text: esc(h.text), i })), ...pays.map((p) => ({ date: p.date, text: `Zahlung ${eur(p.amount)}`, tx: p.id, i: -1 }))].sort((a, b) => b.date.localeCompare(a.date) || b.i - a.i);
  return {
    title: c.provider, back: '#/abos', actions: `<button type="button" class="tb" ${act('editContract', { id })} aria-label="Bearbeiten">${icon('pencil')}</button>`,
    hero: `<div class="hero small"><div class="hero-n">${eurBig(c.amount)}</div><div class="hero-s">${INTERVALS[c.interval].per}, ${eur(yearlyOf(c.amount, c.interval))} im Jahr</div></div>`,
    body: `${panel(`<div class="status">${statusPill(c)}<p>${{
      aktiv: 'Der Vertrag läuft.', vorgemerkt: 'Du willst kündigen. Der Vertrag läuft weiter, bis dir eine Bestätigung vorliegt und du sie hier einträgst.',
      gekuendigt: `Kündigung bestätigt${c.cancelledOn ? ` am ${dateLong(c.cancelledOn)}` : ''}. Der Vertrag endet am ${c.endsOn ? dateLong(c.endsOn) : '–'}.`, abgelaufen: 'Der Vertrag ist beendet.', unbekannt: 'Der Status ist noch zu klären.',
    }[c.status]}</p>${btn('Status ändern', 'contractStatus', { id })}</div>`)}
      ${run && !c.autoBook && c.nextPayment && c.nextPayment <= today ? panel(planRow(S, { kind: 'contract', ref: c, date: c.nextPayment, type: 'expense', amount: c.amount, name: 'Zahlung erfolgt?', categoryId: c.categoryId }, today), 'list') : ''}
      ${panel(`<dl class="facts">${line('Nächste Zahlung', run && c.nextPayment ? `${dateLong(c.nextPayment)}` : '')}${line('Eintragen', run ? (c.autoBook ? 'automatisch am Fälligkeitstag' : 'nach deiner Bestätigung') : '')}${line('Zahlungsmittel', esc(c.payMethod || ''))}${line('Konto', esc(accName(S, c.accountId)))}${line('Kategorie', esc(catName(S, c.categoryId)))}
        ${line('Laufzeit bis', c.termEnd ? dateLong(c.termEnd) : '')}${line('Kündigungsfrist', c.noticeValue ? `${c.noticeValue} ${unit[c.noticeValue === 1 ? 0 : 1]}` : '')}${line('Spätestens kündigen', by ? `${dateLong(by)}${run && c.status !== 'gekuendigt' ? ` <span class="row-sub">${daysBetween(today, by) >= 0 ? inDays(by, today) : 'verstrichen'}</span>` : ''}` : '')}${line('Notiz', esc(c.note || ''))}</dl>`)}
      ${run && c.status !== 'gekuendigt' ? head('Wie oft nutzt du das?') + `<div class="pad0">${seg(Object.entries(USAGE), c.usage || '', 'usage')}</div><p class="fine pad" data-cid="${esc(id)}">„Selten“ und „Nie“ zählen zum Einsparpotenzial.</p>` : ''}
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
  if (!S.transactions.length) return { title: 'Analysen', hero: '', body: panel(empty('chart-column', 'Hier wachsen deine Auswertungen', 'Sobald du Buchungen einträgst, siehst du Verlauf, Kategorien, Sparquote und Prognose.', btn('Erste Buchung eintragen', 'newTx'))) };
  const ranges = { '1m': 30, '3m': 91, '6m': 182, '1j': 365, max: 99999 };
  const wf = [addDays(today, -ranges[ui.wealth]), firstDate(S, today)].sort().pop(), W = wealthSeries(S, wf, today), wd = W[W.length - 1].value - W[0].value;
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

      ${isCur ? panel(`<h2>Ungewöhnliche Ausgaben</h2>${odd.length + dup.length ? `<div class="list inner">${odd.map((u) => `<div class="row-wrap">${txRow(S, u.tx)}<p class="fine">${dateShort(u.tx.date, today)}, üblich ${u.kind === 'shop' ? 'bei diesem Händler' : 'in dieser Kategorie'}: etwa ${eur(u.usual, { round: true })}. ${btn('Ist in Ordnung', 'okTx', { id: u.tx.id }, 'link')}</p></div>`).join('')}${dup.map((d) => `<div class="row-wrap">${txRow(S, d.tx)}<p class="fine">Möglicherweise doppelt, gleicher Betrag am ${dateShort(d.other.date, today)}. ${btn('Ist in Ordnung', 'okTx', { id: d.tx.id }, 'link')}</p></div>`).join('')}</div>` : '<p class="fine">In den letzten 45 Tagen passt alles zu deinem üblichen Muster. Ab fünf Buchungen je Kategorie wird der Vergleich verlässlich.</p>'}`) : ''}

      <div class="sec"><h2>Entwicklung</h2>${seg([['6', '6 Monate'], ['12', '12 Monate']], String(n), 'range')}</div>
      ${panel(`<h2>Einnahmen und Ausgaben</h2>${legend}${chart('bars2', { months, current: ym, height: 200, label: 'Einnahmen und Ausgaben je Monat' })}${dataTable(['Monat', 'Einnahmen', 'Ausgaben', 'Ergebnis'], used.map((m) => [monthName(m.ym), eur(m.income), eur(m.expense), eur(m.result, { sign: true })]))}`)}
      ${panel(`<h2>Sparquote</h2><p class="lead">${inc ? `<b>${pct(res / inc)}</b> im Schnitt von ${plural(used.length, 'Monat', 'Monaten')}` : 'Dafür fehlen noch Einnahmen'}</p>${chart('bars1', { months: months.map((m) => ({ ym: m.ym, value: m.rate, note: `${eur(m.result, { sign: true, round: true })} übrig` })), tone: 'green', unit: 'pct', current: ym, height: 170, label: 'Sparquote je Monat' })}${dataTable(['Monat', 'Sparquote', 'Ergebnis'], used.map((m) => [monthName(m.ym), pct(m.rate, 1), eur(m.result, { sign: true })]))}`)}
      ${panel(`<h2>Jahresringe</h2><p class="fine">Jeder Ring ist ein Monat, von innen nach außen. Je breiter, desto mehr blieb übrig. Kupferfarbene Ringe stehen für Monate im Minus.</p>${chart('rings', { months: monthsBack(ym, 12).map((m) => monthStats(S, m, today)).filter((m) => m.ym >= firstYm), current: ym, height: 270, label: 'Überschuss der letzten zwölf Monate als Jahresringe' })}`)}
      ${panel(`<h2>Fixkosten</h2><p class="fine">Verträge, wiederkehrende Ausgaben und Kategorien, die du als Fixkosten markiert hast.</p>${chart('bars1', { months: months.map((m) => ({ ym: m.ym, value: m.fixed, note: m.expense ? `${pct(m.fixed / m.expense)} der Ausgaben` : '' })), tone: 'gold', current: ym, height: 170, label: 'Fixkosten je Monat' })}${dataTable(['Monat', 'Fixkosten', 'Anteil'], used.map((m) => [monthName(m.ym), eur(m.fixed), m.expense ? pct(m.fixed / m.expense) : '–']))}`)}
      <div class="sec"><h2>Vermögen</h2></div>
      ${panel(`<p class="lead"><b>${eur(W[W.length - 1].value)}</b> <span class="${wd >= 0 ? 'in' : 'out'}">${eur(wd, { sign: true })}</span></p>${chart('line', { points: W, tone: 'green', height: 210, xLabel: lbl, label: 'Vermögensentwicklung' })}<div class="pad0">${seg([['1m', '1 M'], ['3m', '3 M'], ['6m', '6 M'], ['1j', '1 J'], ['max', 'Alles']], ui.wealth, 'wealth')}</div>${dataTable(['Datum', 'Vermögen'], W.filter((_, i) => i % Math.ceil(W.length / 12) === 0 || i === W.length - 1).map((p) => [dateLong(p.date), eur(p.value)]))}`)}`,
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

/* ---------- Konten ---------- */

export function accounts(S, today) {
  const on = S.accounts.filter((a) => !a.archived), off = S.accounts.filter((a) => a.archived);
  const r = (a) => { const b = balanceAt(S, a, today); return row({ ic: ACCOUNT_TYPES[a.type].icon, title: a.name, sub: ACCOUNT_TYPES[a.type].name + (a.inTotal === false ? ', nicht im Gesamtvermögen' : ''), value: eur(b), vtone: b < 0 ? 'out' : '', href: '#/konto/' + a.id, chevron: true }); };
  return {
    title: 'Konten', back: '#/', actions: `<button type="button" class="tb" ${act('newAccount')} aria-label="Konto hinzufügen">${icon('plus')}</button>`,
    hero: `<div class="hero small"><div class="hero-l">Gesamtvermögen</div><div class="hero-n">${eurBig(netWorth(S, today))}</div></div>`,
    body: `${on.length ? panel(on.map(r).join(''), 'list') : panel(empty('landmark', 'Noch kein Konto', 'Leg zuerst dein Girokonto mit dem aktuellen Stand an.', btn('Konto anlegen', 'newAccount')))}${on.length > 1 ? `<p class="center">${btn(icon('arrow-left-right') + 'Zwischen Konten umbuchen', 'newTransfer', {}, 'btn ghost')}</p>` : ''}${off.length ? head('Archiviert') + panel(off.map(r).join(''), 'list') : ''}`,
  };
}

export function accountPage(S, today, id) {
  const a = S.accounts.find((x) => x.id === id);
  if (!a) return missing('#/konten', 'Dieses Konto gibt es nicht mehr.');
  const b = balanceAt(S, a, today), list = S.transactions.filter((t) => t.accountId === id || t.toAccountId === id).sort((x, y) => y.date.localeCompare(x.date) || (y.createdAt || 0) - (x.createdAt || 0));
  const old = list.filter((t) => t.date < a.openingDate).length;
  return {
    title: a.name, back: '#/konten', actions: `<button type="button" class="tb" ${act('editAccount', { id })} aria-label="Konto bearbeiten">${icon('pencil')}</button>`,
    hero: `<div class="hero small"><div class="hero-l">${ACCOUNT_TYPES[a.type].name}</div><div class="hero-n">${eurBig(b)}</div><div class="hero-s">Startstand ${eur(a.opening)} am ${dateLong(a.openingDate)}</div></div>`,
    body: `<div class="duo">${btn(icon('scale') + 'Stand anpassen', 'adjust', { id })}${S.accounts.filter((x) => !x.archived).length > 1 ? btn(icon('arrow-left-right') + 'Umbuchen', 'newTransfer', { id }, 'btn ghost') : ''}</div>
      ${old ? `<p class="fine pad">${plural(old, 'Buchung liegt', 'Buchungen liegen')} vor dem Startstand. ${old === 1 ? 'Sie ist' : 'Sie sind'} darin schon enthalten und ${old === 1 ? 'zählt' : 'zählen'} nur in Auswertungen.</p>` : ''}
      ${list.length ? txList(S, list, today, ui.limit, id) : panel(empty('receipt-text', 'Noch keine Buchungen', 'Buchungen auf diesem Konto erscheinen hier.'))}`,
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
    body: `${s.account ? `<p class="intro">Verknüpft mit <a href="#/konto/${esc(s.account.id)}">${esc(s.account.name)}</a>. Der Kontostand ist dein Fortschritt.</p>` : `<div class="duo">${btn(icon('plus') + 'Einzahlen', 'deposit', { id, d: 1 })}${btn('Entnehmen', 'deposit', { id, d: -1 }, 'btn ghost')}</div>`}
      ${panel(`<h2>Prognose</h2>${s.done ? '<p class="lead"><b class="in">Ziel erreicht</b></p>' : s.eta ? `<p class="lead"><b>${dateLong(s.eta)}</b></p>` : '<p class="fine">Noch keine Prognose möglich. Zahl etwas ein oder trag eine geplante Monatsrate ein.</p>'}
        <dl class="facts">${line('Dein Tempo', s.rate > 0 ? `${eur(s.rate)} im Monat` : '')}${line('Geplante Rate', g.monthly ? `${eur(g.monthly)} im Monat` : '')}${line('Wunschtermin', g.date ? dateLong(g.date) : '')}${line('Dafür nötig', s.needed ? `${eur(s.needed)} im Monat` : '')}</dl>
        ${s.state === 'behind' ? `<p class="fine warn-t">Mit dem jetzigen Tempo wird es später als gewünscht.</p>` : s.state === 'late' ? '<p class="fine warn-t">Der Wunschtermin ist vorbei. Passe Termin oder Betrag an.</p>' : ''}
        ${s.basis ? `<p class="fine">Grundlage: ${s.basis === 'ist' ? 'was du in den letzten 90 Tagen tatsächlich gespart hast' : 'deine geplante Monatsrate'}.</p>` : ''}`)}
      ${s.account ? '' : head('Einzahlungen') + (l.length ? panel(l.map((d) => row({ ic: d.amount < 0 ? 'arrow-up-right' : 'arrow-down-left', tone: d.amount < 0 ? '' : 'in', title: d.amount < 0 ? 'Entnahme' : 'Einzahlung', sub: dateLong(d.date), value: eur(d.amount, { sign: true }), vtone: d.amount < 0 ? '' : 'in', a: 'editDeposit', data: { id, did: d.id } })).join(''), 'list') : panel('<p class="fine">Noch keine Einzahlung.</p>')) + '<p class="fine pad">Einzahlungen markieren Geld für dieses Ziel. Deine Kontostände ändern sich dadurch nicht. Bewegst du das Geld wirklich, trag zusätzlich eine Umbuchung ein.</p>'}`,
  };
}

/* ---------- Kategorien ---------- */

export function categories(S) {
  const l = (k) => S.categories.filter((c) => c.kind === k && !c.archived), used = groupBy(S.transactions, (t) => t.categoryId);
  const r = (c) => row({ ic: c.icon, title: c.name, sub: [c.fixed ? 'Fixkosten' : '', used.has(c.id) ? plural(used.get(c.id).length, 'Buchung', 'Buchungen') : ''].filter(Boolean).join(', '), a: 'editCategory', data: { id: c.id }, chevron: true });
  return { title: 'Kategorien', back: '#/profil', hero: '', actions: `<button type="button" class="tb" ${act('newCategory')} aria-label="Kategorie hinzufügen">${icon('plus')}</button>`, body: head('Ausgaben') + panel(l('expense').map(r).join(''), 'list') + head('Einnahmen') + panel(l('income').map(r).join(''), 'list') };
}

/* ---------- Profil ---------- */

export function profile(S, today) {
  const set = S.settings, n = S.transactions.length, last = set.lastBackup;
  return {
    title: 'Profil', hero: '',
    body: `${head('Persönlich')}${panel(`<label class="line"><span>Name</span><input data-set="name" value="${esc(set.name || '')}" placeholder="Wie heißt du?" autocomplete="given-name" maxlength="30" enterkeyhint="done"></label>
        <label class="line"><span>Standardkonto</span><select data-set="defaultAccount">${S.accounts.filter((a) => !a.archived).map((a) => `<option value="${esc(a.id)}"${a.id === set.defaultAccount ? ' selected' : ''}>${esc(a.name)}</option>`).join('') || '<option value="">Noch kein Konto</option>'}</select></label>
        <div class="line"><span>Darstellung</span>${seg([['auto', 'Auto'], ['light', 'Hell'], ['dark', 'Dunkel']], set.theme || 'auto', 'theme')}</div>
        <label class="line"><span>Beträge ausblenden</span><input type="checkbox" class="switch" data-set="hideAmounts"${set.hideAmounts ? ' checked' : ''}></label>`, 'form-list')}
      ${head('Verwalten')}${panel([
        row({ ic: 'landmark', title: 'Konten', value: String(S.accounts.filter((a) => !a.archived).length), href: '#/konten', chevron: true }),
        row({ ic: 'tag', title: 'Kategorien', href: '#/kategorien', chevron: true }),
        row({ ic: 'gauge', title: 'Budgets', value: String(S.budgets.length), href: '#/budgets', chevron: true }),
        row({ ic: 'target', title: 'Sparziele', value: String(S.goals.length), href: '#/ziele', chevron: true }),
        row({ ic: 'repeat', title: 'Wiederkehrende Buchungen', value: String(S.recurring.filter((r) => r.active).length), a: 'goRec', chevron: true }),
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
    body: `${panel(`<h2>Backup erstellen</h2><p class="fine">${last ? `Letztes Backup: ${dateLong(last)} (${daysBetween(last, today) === 0 ? 'heute' : `vor ${plural(daysBetween(last, today), 'Tag', 'Tagen')}`}).` : 'Du hast noch kein Backup erstellt.'} Die Datei enthält alle Konten, Buchungen, Verträge, Budgets und Ziele. Speichere sie zum Beispiel in der Dateien-App.</p>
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
      ${panel(`<h2>Was du wissen solltest</h2><ul class="dots"><li>Wer dein entsperrtes iPhone in der Hand hat, kann die App öffnen. Schütze es mit Code und Face ID.</li><li>Löschst du die App vom Home-Bildschirm, löscht iOS auch die Daten. Vorher Backup erstellen.</li><li>Safari und die App auf dem Home-Bildschirm haben getrennte Speicher.</li><li>Finanzos kann keine Push-Mitteilungen senden. Hinweise siehst du, wenn du die App öffnest.</li></ul>`)}
      ${panel(`<h2>Bank und KI</h2><p>Diese Version ist mit keiner Bank und keiner KI verbunden. Der Code hat dafür eine vorbereitete Anschlussstelle, die nur lesen darf. Funktionen, die Geld bewegen, gibt es nicht.</p>`)}`,
  };
}
export function statusRows() {
  const s = ui.status, r = (ok, ic, title, sub) => row({ ic, tone: ok ? 'good' : 'warn', title, sub });
  return [
    r(s.standalone, 'smartphone', s.standalone ? 'Als App installiert' : 'Läuft im Browser', s.standalone ? 'Geöffnet vom Home-Bildschirm' : 'Installiere Finanzos über „Zum Home-Bildschirm“'),
    r(s.offline, 'wifi-off', s.offline ? 'Offline bereit' : 'Noch nicht offline bereit', s.offline ? 'Die App startet auch ohne Internet' : 'Öffne die App einmal mit Internet und starte sie neu'),
    r(s.persisted, 'database', s.persisted ? 'Speicher zugesichert' : 'Speicher nicht zugesichert', s.persisted ? 'iOS räumt die Daten nicht von selbst auf' : 'Erstelle regelmäßig ein Backup'),
    row({ ic: 'info', title: 'Belegter Speicher', value: s.usage != null ? `${(s.usage / 1048576).toLocaleString('de-DE', { maximumFractionDigits: 1 })} MB` : 'unbekannt' }),
  ].join('');
}

function missing(back, text) {
  return { title: 'Nicht gefunden', back, hero: '', body: panel(empty('search', 'Nicht mehr da', text, `<a class="btn" href="${back}">Zurück</a>`)) };
}
