/* Finanzos – Übersicht: Zifferblatt, Schnellaktionen, Erinnerungen, Karten und frei wählbare Bereiche. */

import { insights } from './assistant.js';
import { chart } from './charts.js';
import { basisText, coach, restLine } from './coach.js';
import { ACCOUNT_TYPES } from './data.js';
import { allowance, available, balanceAt, budgetStatus, firstDate, fixedCosts, forecast, monthStats, netWorth, upcoming, wealthSeries } from './engine.js';
import { dialScale, rosette } from './fx.js';
import { icon } from './icons.js';
import { act, btn, budgetRow, empty, goalRow, head, hint, more, panel, planRow, ui } from './views.js';
import { addDays, dateShort, daysBetween, esc, eur, eurBig, isHidden, monthEnd, monthName, monthStart, pct, sum, ymAdd, ymOf } from './util.js';

export const SECTIONS = {
  erinnerungen: 'Erinnerungen', konten: 'Konten und Bargeld', monat: 'Einnahmen, Ausgaben, Sparquote', verfuegbar: 'Verfügbar bis Monatsende', prognose: 'Prognose zum Monatsende',
  zahlungen: 'Anstehende Zahlungen', budgets: 'Budgets', ziele: 'Sparziele', vermoegen: 'Vermögensentwicklung', assistent: 'Tipps vom Assistenten',
};
export function sectionList(S) {
  const saved = (S.settings.sections || []).filter((x) => SECTIONS[x.id]), have = new Set(saved.map((x) => x.id));
  return [...saved, ...Object.keys(SECTIONS).filter((id) => !have.has(id)).map((id) => ({ id, on: true }))];
}

const short = (c) => { if (isHidden()) return '•••'; const a = Math.abs(c) / 100, m = c < 0 ? '\u2212' : ''; return m + (a >= 100000 ? Math.round(a / 1000).toLocaleString('de-DE') + ' Tsd.' : Math.round(a).toLocaleString('de-DE')) + ' €'; };
const num = (key, v, o = {}) => `<span class="${o.cls || ''}" ${o.id ? `id="${o.id}"` : ''} data-roll="${key}" data-v="${v}" data-fmt="${o.fmt || 'big'}"${o.up ? ' data-up' : ''}>${o.fmt === 'eur' ? eur(v) : eurBig(v)}</span>`;

/* Die drei Anzeigen des Zifferblatts */
function modes(S, today) {
  const a = allowance(S, today), av = available(S, today), nw = netWorth(S, today), before = netWorth(S, monthEnd(ymAdd(ymOf(today), -1)));
  const first = firstDate(S, today), pts = wealthSeries(S, [addDays(today, -365), first].sort().pop(), today), top = Math.max(1, ...pts.map((p) => p.value));
  const over = a.state === 'drueber';
  return {
    heute: { label: over ? 'Heute drüber' : 'Heute übrig', v: over ? -a.rest : a.rest, ratio: Math.max(0, a.ratio), over: over || a.state === 'leer', mood: { frei: 0, halb: 0.1, knapp: 0.55, drueber: 1, leer: 1, none: 0 }[a.state], sub: a.state === 'none' ? 'Noch kein Konto' : a.per > 0 ? `von ${eur(a.per)} am Tag` : 'alles verplant', short: 'Heute' },
    monat: { label: `Frei bis ${dateShort(av.end, today)}`, v: av.free, ratio: av.liquid > 0 ? Math.max(0, av.free) / av.liquid : 0, over: av.free < 0, mood: av.free < 0 ? 1 : 0, sub: av.planned ? `${eur(av.planned)} verplant` : 'nichts mehr verplant', short: 'Monat' },
    vermoegen: { label: 'Gesamtvermögen', v: nw, ratio: nw > 0 ? nw / top : 0, over: nw < 0, mood: nw < 0 ? 0.8 : 0, sub: first < monthStart(ymOf(today)) ? `${eur(nw - before, { sign: true })} seit Monatsbeginn` : 'alles zusammen', short: 'Vermögen' },
    a, av, nw,
  };
}

export function accountCard(S, a, today, i = 0) {
  const b = balanceAt(S, a, today);
  return `<a class="card c-${a.type}" href="${a.type === 'bar' ? '#/bargeld' : '#/konto/' + esc(a.id)}" style="--n:${i}">${rosette(a.id)}<span class="card-t">${icon(ACCOUNT_TYPES[a.type].icon)}<span>${esc(a.name)}</span></span><span class="card-b">${num('acc-' + esc(a.id), b, { fmt: 'eur' })}</span><span class="card-k">${ACCOUNT_TYPES[a.type].name}</span></a>`;
}

const reminder = (r, i) => `<article class="rem ${r.level}" style="--n:${i}"><span class="badge l-${r.level}">${icon(r.icon)}</span><div><h3>${esc(r.title)}</h3><p>${esc(r.text)}</p>${r.action ? (r.action.href ? `<a class="link" href="${esc(r.action.href)}">${esc(r.action.label)}</a>` : btn(esc(r.action.label), r.action.act, {}, 'link')) : ''}</div></article>`;

export function dashboard(S, today) {
  const M = modes(S, today), mode = M[ui.dial] ? ui.dial : 'heute', m = M[mode], ym = ymOf(today), hour = new Date().getHours();
  const hello = hour < 5 ? 'Gute Nacht' : hour < 11 ? 'Guten Morgen' : hour < 18 ? 'Guten Tag' : 'Guten Abend';
  const cash = S.accounts.find((a) => a.type === 'bar' && !a.archived), rest = Object.keys(M).filter((k) => ['heute', 'monat', 'vermoegen'].includes(k) && k !== mode);
  const line = restLine(M.a, S.settings.tone, hour);

  const hero = `<div class="hud" data-dial data-mood="${m.mood}">
    <button type="button" class="dial" data-scale="${mode}" data-ratio="${m.ratio.toFixed(4)}" ${act(mode === 'heute' ? 'explainRest' : mode === 'monat' ? 'openAvail' : 'openWealth')} aria-label="${esc(m.label)}: ${esc(eur(m.v))}. Berechnung anzeigen">
      ${dialScale(m.ratio, m.over)}<span class="dial-in"><span class="dial-l">${esc(m.label)}</span>${num('dial-' + mode, m.v, { id: 'heroValue', cls: 'dial-n' + (m.over ? ' bad' : '') + (Math.abs(m.v) >= 1000000 ? ' s3' : Math.abs(m.v) >= 100000 ? ' s2' : ''), up: true })}<span class="dial-s">${esc(m.sub)}</span></span></button>
    <div class="subs">${rest.map((k) => `<button type="button" class="sub" ${act('dial', { v: k })}><span class="sub-d" data-scale="s-${k}" data-ratio="${M[k].ratio.toFixed(4)}">${dialScale(M[k].ratio, M[k].over)}<b>${short(M[k].over && k === 'heute' ? -M[k].v : M[k].v)}</b></span><span>${M[k].short}</span></button>`).join('')}
      <${cash ? 'a href="#/bargeld"' : `button type="button" ${act('countCash')}`} class="sub"><span class="sub-d cash">${icon('banknote')}<b>${cash ? short(balanceAt(S, cash, today)) : 'zählen'}</b></span><span>Bargeld</span></${cash ? 'a' : 'button'}></div>
    ${mode === 'heute' ? `<p class="say">${esc(line[1])}</p>` : ''}
    <div class="quick-a">${[['newTx', 'shopping-basket', 'Gekauft', {}], ['newTx', 'arrow-down-left', 'Bekommen', { t: 'income' }], ['countCash', 'banknote', 'Bargeld', {}], ['newTransfer', 'arrow-left-right', 'Umbuchen', {}]].map(([a, i, l, d]) => `<button type="button" ${act(a, d)}><span>${icon(i)}</span>${l}</button>`).join('')}</div>
  </div>`;

  const body = sectionList(S).filter((x) => x.on).map((x) => sections[x.id](S, today, M, ym)).join('');
  const lock = ui.locked ? `<button type="button" class="tb" ${act('lockNow')} aria-label="Jetzt sperren">${icon('lock')}</button>` : '';
  return { title: S.settings.name ? `${hello}, ${S.settings.name}` : hello, alt: mode === 'heute' && M.a.state !== 'none' ? (m.over && M.a.per > 0 ? `${eur(m.v)} drüber` : `Heute noch ${eur(Math.max(0, m.v))}`) : `${m.label}: ${eur(m.v)}`, hero, body: body || panel(empty('layout-dashboard', 'Alles ausgeblendet', 'Hol dir Bereiche in der Übersicht zurück.', btn('Übersicht anpassen', 'goCustom'))), big: true,
    actions: `${lock}<button type="button" class="tb" ${act('toggleHide')} aria-label="${isHidden() ? 'Beträge anzeigen' : 'Beträge ausblenden'}">${icon(isHidden() ? 'eye-off' : 'eye')}</button>` };
}

const sections = {
  erinnerungen(S, today) {
    const l = coach(S, today).filter((r) => r.id !== 'rest' && !(ui.hushed || []).includes(r.id));
    return l.length ? `${head('Erinnerungen', more('Einstellen', '#/anpassen'))}<div class="rems">${l.map(reminder).join('')}</div>` : '';
  },
  konten(S, today) {
    const l = S.accounts.filter((a) => !a.archived);
    return `${head('Konten', more('Alle', '#/konten'))}<div class="cards">${l.map((a, i) => accountCard(S, a, today, i)).join('')}<button type="button" class="card add" ${act('newAccount')}>${icon('plus')}<span>Konto hinzufügen</span></button></div>`;
  },
  monat(S, today, M, ym) {
    const st = monthStats(S, ym, today), fix = fixedCosts(S, today);
    return `${head(monthName(ym), more('Analysen', '#/analysen'))}<section class="panel quad">
      <a href="#/buchungen?type=income&m=${ym}"><span class="lab">Einnahmen</span><b class="in">${eur(st.income, { round: true })}</b></a>
      <a href="#/buchungen?type=expense&m=${ym}"><span class="lab">Ausgaben</span><b>${eur(st.expense, { round: true })}</b></a>
      <a href="#/abos"><span class="lab">Fixkosten pro Monat</span><b>${eur(fix.monthly, { round: true })}</b></a>
      <a href="#/analysen"><span class="lab">Sparquote</span><b>${pct(st.rate)}</b></a></section>`;
  },
  verfuegbar(S, today, M) {
    const av = M.av, share = av.liquid > 0 ? Math.max(0, av.free) / av.liquid : 0;
    const next = daysBetween(today, av.end) <= 6 ? upcoming(S, today, addDays(av.end, 5)).filter((x) => x.date > av.end) : [], nOut = sum(next.filter((x) => x.type !== 'income'), (x) => x.amount), nIn = sum(next.filter((x) => x.type === 'income'), (x) => x.amount);
    const ahead = nOut ? `<span class="fine ahead">Bis zum ${dateShort(addDays(av.end, 5), av.end)} gehen danach ${eur(nOut)} ab${nIn ? `, ${eur(nIn)} kommen rein` : ''}.</span>` : '';
    return `<details class="panel avail gap" id="avail"${ui.availOpen ? ' open' : ''}><summary><span class="lab">Verfügbar bis Monatsende</span><span class="big">${eurBig(av.free)}</span>
      ${av.liquid > 0 ? `<span class="split" aria-hidden="true"><i class="free" style="flex:${share.toFixed(3)}"></i>${share < 1 ? `<i class="plan" style="flex:${(1 - share).toFixed(3)}"></i>` : ''}</span>` : ''}
      <span class="legend"><span><i class="k free"></i>frei</span>${av.planned ? `<span><i class="k plan"></i>${eur(av.planned)} verplant</span>` : '<span>nichts mehr verplant</span>'}<span class="how">Berechnung${icon('chevron-down')}</span></span>${ahead}</summary>
      <dl class="calc">${av.accounts.map((a) => `<div><dt>${esc(a.name)}</dt><dd>${eur(balanceAt(S, a, today))}</dd></div>`).join('')}${av.out.map((x) => `<div><dt>${esc(x.name || 'Zahlung')}, ${dateShort(x.date, today)}</dt><dd>${eur(-x.amount)}</dd></div>`).join('')}<div class="total"><dt>Verfügbar</dt><dd>${eur(av.free)}</dd></div></dl>
      ${av.expected ? `<p class="fine">Noch erwartete Einnahmen von ${eur(av.expected)} sind nicht eingerechnet.</p>` : ''}<p class="fine">Spar- und Vermögenskonten zählen nicht dazu. Das stellst du je Konto ein.</p></details>`;
  },
  prognose(S, today, M, ym) {
    const f = forecast(S, today), st = monthStats(S, ym, today);
    if (f.quality === 'keine') return '';
    return `<a class="panel fcast gap" href="#/analysen"><span class="lab">Prognose zum Monatsende</span><span class="fc-row"><b class="${f.result >= 0 ? 'in' : 'out'}">${eur(f.result, { sign: true, round: true })}</b><span>${f.result >= 0 ? 'bleiben voraussichtlich übrig' : 'fehlen voraussichtlich'}</span></span>
      <span class="fc-bar" aria-hidden="true"><i class="done" style="width:${(Math.min(1, st.expense / Math.max(1, f.expense, f.income)) * 100).toFixed(1)}%"></i><i class="exp" style="width:${(Math.min(1, (f.expense - st.expense) / Math.max(1, f.expense, f.income)) * 100).toFixed(1)}%"></i></span>
      <span class="fine">${eur(st.expense, { round: true })} ausgegeben, ${eur(f.expense, { round: true })} bis Monatsende erwartet${f.quality === 'gut' ? '' : '. Noch eine grobe Schätzung'}</span></a>`;
  },
  zahlungen(S, today) {
    const plan = upcoming(S, today, addDays(today, 30));
    return `${head('Anstehende Zahlungen', plan.length ? more('Alle', '#/zahlungen') : '')}${plan.length ? panel(plan.slice(0, 4).map((x) => planRow(S, x, today)).join(''), 'list') : panel(empty('calendar-clock', 'Nichts geplant', 'Trag Abos und regelmäßige Zahlungen ein, dann siehst du hier, was als Nächstes abgeht.', btn('Abo hinzufügen', 'newContract')))}`;
  },
  budgets(S, today, M, ym) {
    const b = budgetStatus(S, ym, today);
    return `${head('Budgets', b.length ? more('Alle', '#/budgets') : '')}${b.length ? panel(b.slice(0, 4).map((x) => budgetRow(S, x)).join(''), 'list') : panel(empty('gauge', 'Noch kein Budget', 'Mit einem Limit pro Monat merkst du früh, wenn es mehr wird. Es fließt auch in „Heute übrig“ ein.', btn('Budget festlegen', 'newBudget')))}`;
  },
  ziele(S, today) {
    return `${head('Sparziele', S.goals.length ? more('Alle', '#/ziele') : '')}${S.goals.length ? panel(S.goals.slice(0, 3).map((g) => goalRow(S, g, today)).join(''), 'list') : panel(empty('target', 'Worauf sparst du?', 'Leg ein Ziel an und sieh, wann du es erreichst.', btn('Sparziel anlegen', 'newGoal')))}`;
  },
  vermoegen(S, today, M) {
    const from = [addDays(today, -182), firstDate(S, today)].sort().pop(), pts = wealthSeries(S, from, today);
    if (pts.length < 3) return '';
    const d = pts[pts.length - 1].value - pts[0].value;
    return `<a class="panel night gap" href="#/analysen" id="wealth"><span class="lab">Vermögen, letzte ${daysBetween(from, today) > 150 ? '6 Monate' : daysBetween(from, today) + ' Tage'}</span><span class="fc-row"><b>${eur(M.nw)}</b><span>${eur(d, { sign: true })}</span></span>${chart('line', { points: pts, tone: 'champ', hero: true, height: 110, label: 'Vermögensentwicklung' })}</a>`;
  },
  assistent(S, today) {
    const tips = insights(S, today).filter((t) => t.id !== 'open' && !t.id.startsWith('w_'));
    return `${head('Tipps', more(tips.length > 2 ? `Alle ${tips.length}` : 'Assistent öffnen', '#/assistent'))}${tips.length ? `<section class="hints">${tips.slice(0, 2).map(hint).join('')}</section>` : panel(`<p class="calm">${icon('circle-check')}Gerade gibt es nichts, was deine Aufmerksamkeit braucht.</p>`)}`;
  },
};

/* Erklärung zu „Heute übrig“ */
export function explainRest(S, today) {
  const a = allowance(S, today), r = (k, v, t = '') => `<div class="${t}"><dt>${k}</dt><dd>${v}</dd></div>`;
  const total = S.budgets.find((b) => b.id === 'total');
  const rows = a.basis === 'limit' ? r('Dein Tageslimit', eur(a.per)) : a.basis === 'budget' ? r('Monatsbudget', eur(total.amount)) + r(`Rest für ${a.days} ${a.days === 1 ? 'Tag' : 'Tage'}, pro Tag`, eur(a.per))
    : r('Geld auf Alltagskonten heute früh', eur(a.pool + a.planned + a.buffer)) + (a.planned ? r('Noch geplante Zahlungen', eur(-a.planned)) : '') + (a.buffer ? r('Dein Puffer', eur(-a.buffer)) : '') + r(`Geteilt durch ${a.days} ${a.days === 1 ? 'Tag' : 'Tage'}`, eur(a.per));
  return `<p>Grundlage ist ${esc(basisText(a, today))}.</p><dl class="calc">${rows}${r('Heute schon ausgegeben', eur(-a.spent))}${r(a.rest < 0 ? 'Heute drüber' : 'Heute übrig', eur(a.rest), 'total')}${a.tomorrow != null ? r('Ab morgen pro Tag', eur(a.tomorrow)) : ''}</dl><p class="fine">Verträge und wiederkehrende Zahlungen zählen nicht als Tagesausgabe, weil sie schon eingeplant sind. Unter „Anpassen“ kannst du einen Puffer oder ein eigenes Tageslimit festlegen.</p>`;
}
