/* Finanzos – Start, Navigation und alle Aktionen */

import { buyForm, countCash } from './buy.js';
import { mountCharts } from './charts.js';
import { coach } from './coach.js';
import { allowance, detectSubscriptions } from './engine.js';
import * as F from './forms.js';
import { burst, colors, dialScale, forgetNumbers, hideIsland, island, mountDial, rollNumbers, still, sweep } from './fx.js';
import { dashboard, explainRest, sectionList } from './hud.js';
import { icon } from './icons.js';
import { faceAvailable } from './lock.js';
import * as K from './lockui.js';
import * as O from './options.js';
import * as st from './store.js';
import { addDays, dateLong, esc, eurBig, isHidden, monthEnd, monthStart, parseAmount, plural, todayISO, ymAdd, ymOf } from './util.js';
import * as V from './views.js';

const $ = (s) => document.querySelector(s), { ui } = V, { toast, fail } = F;
const standalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let today = todayISO(), route = { path: '', arg: '', query: new URLSearchParams() }, scrolls = {}, lastKey = null, firstPaint = true, depth = 0;

/* ---------- Seiten ---------- */

const TABS = [['', 'house', 'Übersicht'], ['buchungen', 'receipt-text', 'Buchungen'], ['abos', 'repeat', 'Abos'], ['analysen', 'chart-column', 'Analysen'], ['profil', 'user-round', 'Profil']];
const PARENT = { konten: '', konto: '', bargeld: '', zahlungen: '', budgets: '', ziele: '', ziel: '', assistent: '', abo: 'abos', kategorien: 'profil', sicherung: 'profil', datenschutz: 'profil', anpassen: 'profil', schutz: 'profil', bank: 'profil' };
const PAGES = {
  '': dashboard, buchungen: V.transactions, abos: V.contracts, abo: V.contractPage, analysen: V.analysis, profil: V.profile, konten: V.accounts, konto: V.accountPage,
  zahlungen: V.payments, budgets: V.budgets, ziele: V.goals, ziel: V.goalPage, assistent: V.assistantPage, kategorien: V.categories, sicherung: V.backup, datenschutz: V.privacy,
  anpassen: O.customize, schutz: O.security, bank: O.bankPage, bargeld: O.cashPage,
};

function parseRoute() {
  const [p, q = ''] = location.hash.replace(/^#\/?/, '').split('?'), [path = '', arg = ''] = p.split('/');
  return { path: path in PAGES ? path : '', arg: decodeURIComponent(arg), query: new URLSearchParams(q), key: `${path}/${arg}` };
}

function applyQuery() {
  const q = route.query;
  if (route.path === 'buchungen' && [...q.keys()].length) {
    const m = q.get('m');
    Object.assign(ui, { txTab: 'verlauf', limit: 80, filter: { q: '', type: q.get('type') || '', account: '', category: q.get('cat') || '', from: m ? monthStart(m) : '', to: m ? monthEnd(m) : '', min: null, max: null } });
  }
  if (route.path === 'analysen' && q.get('m')) ui.month = q.get('m');
}

const tabOf = (path) => PARENT[path] ?? path;
/* Die untere Leiste bleibt stehen, nur die Markierung gleitet */
function dock(tab) {
  const d = $('#dock');
  if (!d.childElementCount) d.innerHTML = `<div class="tabs"><i class="glide" aria-hidden="true"></i>${TABS.map(([p, ic, l]) => `<a href="#/${p}" data-tab="${p}">${icon(ic)}<span>${l}</span></a>`).join('')}</div><button type="button" class="fab" data-act="newTx" aria-label="Kauf eintragen">${icon('plus')}</button>`;
  const i = Math.max(0, TABS.findIndex(([p]) => p === tab));
  d.querySelectorAll('[data-tab]').forEach((a, j) => { a.classList.toggle('on', i === j); if (i === j) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  d.style.setProperty('--tab', i);
}

function render({ enter = '' } = {}) {
  if (!st.S.accounts.length && !st.S.settings.onboarded) return welcome();
  document.body.classList.remove('welcome');
  const page = PAGES[route.path](st.S, today, route.arg);
  $('#bar').innerHTML = `${page.back ? `<button type="button" class="tb back" data-act="back" aria-label="Zurück">${icon('chevron-left')}</button>` : ''}<h1>${esc(page.title)}</h1>${page.alt ? `<span class="alt" aria-hidden="true">${esc(page.alt)}</span>` : ''}<span class="bar-a">${page.actions || ''}</span>`;
  $('#bar').classList.toggle('has-alt', !!page.alt);
  $('#top').innerHTML = page.hero || '';
  $('#top').className = 'top' + (page.big ? ' home' : '') + (page.hero ? '' : ' none');
  const m = $('#main'); m.innerHTML = page.body;
  m.className = ''; if (enter) { void m.offsetWidth; m.className = enter; }
  dock(tabOf(route.path));
  document.title = page.title + ' – Finanzos';
  mountDial($('#top')); sweep($('#app'), firstPaint && route.path === ''); rollNumbers($('#app'), firstPaint);
  if ($('#heroValue') || route.path !== '') firstPaint = false;
  mountCharts(document, !!enter); onScroll();
  if (route.path === 'sicherung') showSnapshots();
  if (route.path === 'datenschutz') refreshStatus();
}
/* Beim Abfahren der Vermögenslinie zeigt die Zahl darüber den Wert des Tages */
window.finanzosScrub = (p) => { const b = $('#wealth .fc-row b'), s = $('#wealth .fc-row span'); if (!b) return; b._o ??= [b.innerHTML, s.innerHTML]; [b.innerHTML, s.innerHTML] = p ? [isHidden() ? '•••••' : eurBig(p.value), esc(dateLong(p.date))] : b._o; };

let ticking = false;
function onScroll() {
  if (ticking) return; ticking = true;
  requestAnimationFrame(() => { ticking = false; const y = scrollY; $('#bar').classList.toggle('lift', y > 6); $('#bar').classList.toggle('past', y > 210); $('#top').style.setProperty('--s', Math.max(0, Math.min(1, y / 320)).toFixed(3)); });
}

const order = (p) => TABS.findIndex(([x]) => x === tabOf(p));
function navigate() {
  if (lastKey != null) scrolls[lastKey] = scrollY;
  const prev = lastKey, from = route.path; route = parseRoute(); lastKey = route.key; depth++;
  applyQuery(); ui.availOpen = false;
  const same = prev === route.key, a = order(from), b = order(route.path);
  render({ enter: same ? '' : navigate.back ? 'in-l' : a !== b ? (b > a ? 'in-r' : 'in-l') : PARENT[route.path] != null ? 'in-r' : 'in-l' });
  if (!same) scrollTo(0, navigate.back ? scrolls[route.key] || 0 : 0);
  navigate.back = false;
}
function refresh() { if (K.isShown()) return; const y = scrollY; render(); scrollTo(0, y); }

/* ---------- Willkommen ---------- */

function welcome() {
  document.body.classList.add('welcome');
  $('#bar').innerHTML = ''; $('#dock').innerHTML = ''; $('#main').className = '';
  const install = isIOS && !standalone() && !ui.skipInstall;
  const steps = [['ellipsis', 'Tippe unten in Safari auf die <b>drei Punkte</b> und dann auf <b>Teilen</b>. In älteren Versionen siehst du das Teilen-Symbol direkt.'], ['square-plus', 'Wähle <b>Zum Home-Bildschirm</b> und lass „Als Web-App öffnen“ eingeschaltet.'], ['smartphone', 'Tippe auf <b>Hinzufügen</b> und öffne Finanzos über das neue Symbol.']];
  $('#top').className = 'top'; $('#top').innerHTML = `<div class="hud wel-hud" data-dial data-mood="0"><div class="dial" data-scale="wel" data-ratio="1">${dialScale(1)}<span class="dial-in"><img src="icon-192.png" alt="" width="84" height="84"></span></div></div>`;
  $('#main').innerHTML = `<div class="wel">${install ? `<h1>Dein eigenes Finanzos</h1><p>Zuerst auf den Home-Bildschirm. Safari und die installierte App haben getrennte Speicher, darum trägst du deine Daten erst dort ein.</p>
      <ol class="steps">${steps.map(([i, t]) => `<li>${icon(i)}<span>${t}</span></li>`).join('')}</ol><button type="button" class="link" data-act="skipInstall">Nur im Browser ausprobieren</button>`
    : `<form data-form="welcome" novalidate data-step="0">
      <section data-s="0"><h1>Dein Geld. Nur bei dir.</h1><p>Dieses Finanzos ist leer und gehört nur dir. Alles, was du einträgst, bleibt auf diesem iPhone.</p>
        <div class="panel form-list"><label class="line"><span>Wie heißt du?</span><input name="name" placeholder="Optional" maxlength="30" autocomplete="given-name" enterkeyhint="done"></label></div>
        <button type="button" class="btn wide" data-act="welNext">Los geht’s</button><label class="link file">Backup wiederherstellen<input type="file" id="importFile" accept=".json,application/json,text/plain" hidden></label></section>
      <section data-s="1" hidden><h1>Was hast du gerade?</h1><p>Schreib auf, was heute da ist. Was du nicht nutzt, lässt du leer.</p>
        <div class="panel form-list">${[['bar', 'Bargeld im Geldbeutel', 'banknote'], ['giro', 'Girokonto', 'landmark'], ['spar', 'Sparkonto', 'piggy-bank'], ['paypal', 'PayPal', 'wallet'], ['kredit', 'Kreditkarte, offen', 'credit-card']].map(([k, l, i]) => `<label class="line">${icon(i)}<span>${l}</span><span class="mini-money">${k === 'kredit' ? '−' : k === 'giro' ? '<button type="button" data-act="sign" aria-label="Vorzeichen wechseln">+</button>' : ''}<input name="${k}" inputmode="decimal" placeholder="0,00" autocomplete="off" enterkeyhint="done"> €</span></label>`).join('')}</div>
        <button type="button" class="btn wide" data-act="welNext">Weiter</button><button type="button" class="link quiet" data-act="welBack">Zurück</button></section>
      <section data-s="2" hidden><h1>Wann kommt neues Geld?</h1><p>Damit weiß Finanzos, wie lange dein Geld reichen muss, und rechnet dir jeden Tag aus, was übrig ist.</p>
        <div class="panel form-list"><label class="line"><span>Betrag im Monat</span><span class="mini-money"><input name="salary" inputmode="decimal" placeholder="Optional" autocomplete="off" enterkeyhint="done"> €</span></label><label class="line"><span>Nächster Eingang</span><input type="date" name="payday" min="${today}"></label></div>
        <button class="btn wide">Finanzos starten</button><button type="button" class="link quiet" data-act="welBack">Zurück</button></section>
      <p class="err" id="welErr" hidden></p></form>`}</div>`;
  mountDial($('#top')); sweep($('#top'), true);
}
function welStep(d) {
  const f = $('form[data-form=welcome]'), n = Math.max(0, Math.min(2, +f.dataset.step + d)); f.dataset.step = n; $('#welErr').hidden = true;
  f.querySelectorAll('[data-s]').forEach((s) => { const on = +s.dataset.s === n; s.hidden = !on; s.className = on ? (d > 0 ? 'in-r' : 'in-l') : ''; });
  $('.wel-hud .dial').dataset.ratio = [1, 0.66, 0.33][n]; sweep($('#top')); scrollTo(0, 0);
}

async function finishWelcome(form) {
  const err = $('#welErr'), v = (n) => form.elements[n].value.trim(), bad = (t, n) => { const want = +form.elements[n].closest('[data-s]').dataset.s; while (+form.dataset.step !== want) welStep(want > +form.dataset.step ? 1 : -1); err.textContent = t; err.hidden = false; form.elements[n]?.focus(); };
  const names = { giro: 'Girokonto', spar: 'Sparkonto', bar: 'Bargeld', paypal: 'PayPal', kredit: 'Kreditkarte' }, accs = [];
  for (const [type, name] of Object.entries(names)) {
    if (v(type) === '') continue;
    let a = parseAmount(v(type));
    if (a == null) return bad(`Den Betrag bei ${name} kann ich nicht lesen. Beispiel: 1.250,40`, type);
    if (type === 'kredit' || (type === 'giro' && form.querySelector('[data-act=sign]').textContent !== '+')) a = -Math.abs(a);
    accs.push(st.record({ type, name, opening: a, openingDate: today, liquid: type !== 'spar', inTotal: true, archived: false, order: accs.length }));
  }
  const pay = v('salary') ? parseAmount(v('salary')) : null, day = v('payday');
  if (v('salary') && !(pay > 0)) return bad('Den Betrag beim Einkommen kann ich nicht lesen. Beispiel: 2.400', 'salary');
  if (pay && !day) return bad('Wann kommt das nächste Einkommen? Wähle ein Datum.', 'payday');
  if (!accs.length) accs.push(st.record({ type: 'giro', name: 'Girokonto', opening: 0, openingDate: today, liquid: true, inTotal: true, archived: false, order: 0 }));
  const main = accs.find((a) => a.type === 'giro') || accs[0];
  await st.commit([
    ...accs.map((a) => st.put('accounts', a)), st.setting('onboarded', true), st.setting('defaultAccount', main.id), ...(v('name') ? [st.setting('name', v('name'))] : []),
    ...(pay ? [st.put('recurring', st.record({ type: 'income', amount: pay, merchant: 'Gehalt', categoryId: 'gehalt', accountId: main.id, toAccountId: null, interval: 'monthly', nextDate: day, anchorDay: +day.slice(8), endDate: null, active: true, auto: true }))] : []),
  ], { silent: true });
  await due(); firstPaint = true; forgetNumbers(); location.hash = '#/'; route = parseRoute(); lastKey = route.key; render({ enter: 'in-r' }); scrollTo(0, 0); persist(); logLimit();
  burst(innerWidth / 2, 240, 70);
  setTimeout(() => F.sheet({ title: 'Mit Code schützen?', primary: 'Code festlegen', body: `<div class="empty"><span class="badge big">${icon('shield-check')}</span><p>Dann sind alle Einträge auf diesem iPhone verschlüsselt, und niemand sieht deine Zahlen, der es in die Hand bekommt. Du findest das später auch unter Profil, Schutz.</p></div>`, onSubmit: () => { setTimeout(() => actions.lockOn(), 260); } }), still() ? 0 : 1100);
}

/* ---------- Aktionen ---------- */

const find = (store, id) => st.S[store].find((x) => x.id === id);
const later = (key, id) => st.setSetting(key, [...new Set([...(st.S.settings[key] || []), id])].slice(-300));
const actions = {
  back: () => { if (depth > 1) { navigate.back = true; history.back(); } else location.hash = '#/' + (PARENT[route.path] || ''); },
  newTx: (d) => buyForm({ ...(d?.t ? { type: d.t } : {}), ...(route.path === 'konto' && find('accounts', route.arg) && !find('accounts', route.arg).archived ? { accountId: route.arg } : {}) }),
  newTransfer: (d) => buyForm({ type: 'transfer', ...(d.id ? { accountId: d.id } : {}) }),
  buyCash: (d) => buyForm({ accountId: d.id }), cashGot: (d) => buyForm({ type: 'income', accountId: d.id }), countCash: () => countCash(),
  cashIn: (d) => { const g = F.defaultAccount(); if (!g || g.id === d.id) return toast('Leg zuerst das Konto an, von dem du abhebst.'); buyForm({ type: 'transfer', accountId: g.id, toAccountId: d.id }); },
  explainRest: () => F.sheet({ title: 'Heute übrig', body: explainRest(st.S, today) + `<p class="center"><button type="button" class="btn ghost" data-act="goCustom">Anpassen</button></p>` }),
  goCustom: () => { document.querySelectorAll('dialog[open] [data-close]').forEach((b) => b.click()); location.hash = '#/anpassen'; },
  dial: (d) => { ui.dial = d.v; refresh(); const x = $('.dial'); if (!still()) x.animate([{ transform: 'scale(.9) rotate(-6deg)', opacity: 0.4 }, { transform: 'none', opacity: 1 }], { duration: 480, easing: 'cubic-bezier(.2,1.3,.3,1)' }); },
  openAvail: () => { ui.availOpen = true; refresh(); ($('#avail') || $('#main')).scrollIntoView({ block: 'center', behavior: 'smooth' }); }, openWealth: () => { const w = $('#wealth'); if (w) w.scrollIntoView({ block: 'center', behavior: 'smooth' }); else location.hash = '#/analysen'; },
  look: async (d) => { applyLook(d.v); await st.setSetting('look', d.v); }, motion: async (d) => { applyMotion(d.v); await st.setSetting('motion', d.v); }, tone: (d) => st.setSetting('tone', d.v), allowMode: async (d) => { await st.setSetting('allowMode', d.v); await logLimit(true); },
  moveSec: (d) => { const l = sectionList(st.S), i = l.findIndex((x) => x.id === d.id), j = i + +d.d; if (j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; return st.setSetting('sections', l); },
  lockOn: () => K.setupLock(setMeta), lockOff: () => K.dropLock(ui.lockMeta, setMeta), codeNew: () => K.newCode(ui.lockMeta, setMeta), faceOn: () => K.enableFace(ui.lockMeta, setMeta), faceOff: () => K.removeFace(ui.lockMeta, setMeta), autoLock: (d) => K.autoLock(ui.lockMeta, +d.v, setMeta), lockNow: () => lockApp(),
  shareApp: async () => { const url = location.href.split('#')[0].split('?')[0]; try { if (navigator.share) await navigator.share({ title: 'Finanzos', text: 'Finanzos, die private Finanz-App. Jeder hat seine eigene, leere Version.', url }); else { await navigator.clipboard.writeText(url); toast('Link kopiert'); } } catch (e) { if (e.name !== 'AbortError') toast(`Der Link: ${url}`); } },
  welNext: () => welStep(1), welBack: () => welStep(-1),
  editTx: (d) => { const t = find('transactions', d.id); if (t) F.txForm(t); },
  editRec: (d) => { const r = find('recurring', d.id); if (r) F.recForm(r); },
  newRec: () => F.recForm(),
  goRec: () => { ui.txTab = 'wiederkehrend'; location.hash = '#/buchungen'; },
  newAccount: () => F.accountForm(), editAccount: (d) => F.accountForm(find('accounts', d.id)), adjust: (d) => F.adjustForm(find('accounts', d.id)),
  newContract: () => F.contractForm(), editContract: (d) => F.contractForm(find('contracts', d.id)), contractStatus: (d) => F.statusForm(find('contracts', d.id)),
  delContract: async (d) => {
    const c = find('contracts', d.id);
    if (!(await F.confirmSheet({ title: `${c.provider} löschen?`, text: 'Der Eintrag und seine Historie werden aus Finanzos entfernt. Der Vertrag beim Anbieter ist damit nicht gekündigt. Bereits eingetragene Zahlungen bleiben erhalten.', ok: 'Eintrag löschen' }))) return;
    await st.commit([st.del('contracts', c.id), ...st.S.transactions.filter((t) => t.contractId === c.id).map((t) => st.put('transactions', { ...t, contractId: null, updatedAt: Date.now() })), st.setting('dismissedSubs', [...(st.S.settings.dismissedSubs || []), F.subKey(c.provider)])], { silent: true });
    location.hash = '#/abos'; toast('Vertrag gelöscht');
  },
  usage: (d) => { const c = find('contracts', route.arg); return st.commit([st.put('contracts', { ...c, usage: c.usage === d.v ? null : d.v, updatedAt: Date.now() })]); },
  acceptSub: (d) => { const s = detectSubscriptions(st.S, today).find((x) => x.key === d.key); if (s) F.contractForm(null, s); },
  rejectSub: async (d) => { const old = st.S.settings.dismissedSubs || []; await later('dismissedSubs', d.key); toast('Wird nicht mehr vorgeschlagen', { label: 'Rückgängig', run: () => st.setSetting('dismissedSubs', old).catch(fail) }); },
  bookDue: (d) => F.resolveDue(d.kind, d.id, true), skipDue: (d) => F.resolveDue(d.kind, d.id, false),
  newBudget: (d) => F.budgetForm(d.id, true), editBudget: (d) => F.budgetForm(d.id),
  newGoal: () => F.goalForm(), editGoal: (d) => F.goalForm(find('goals', d.id)),
  deposit: (d) => F.depositForm(find('goals', d.id), +d.d), editDeposit: (d) => { const g = find('goals', d.id); F.depositForm(g, 1, g.deposits.find((x) => x.id === d.did)); },
  newCategory: () => F.categoryForm(), editCategory: (d) => F.categoryForm(find('categories', d.id)),
  toggleHide: () => st.setSetting('hideAmounts', !st.S.settings.hideAmounts),
  hideHint: async (d) => { const old = st.S.settings.dismissedInsights || []; await later('dismissedInsights', d.id); toast('Hinweis ausgeblendet', { label: 'Rückgängig', run: () => st.setSetting('dismissedInsights', old).catch(fail) }); },
  showHints: () => st.setSetting('dismissedInsights', []),
  okTx: (d) => later('okTx', d.id),
  ask: (d) => ask(d.q),
  txTab: (d) => { ui.txTab = d.v; refresh(); }, txType: (d) => { ui.filter.type = d.v; ui.limit = 80; refresh(); },
  openFilter: () => F.filterForm(ui.filter, (f) => { Object.assign(ui.filter, f); ui.limit = 80; refresh(); }),
  dropFilter: (d) => { const f = ui.filter; if (d.k === 'date') f.from = f.to = ''; else if (d.k === 'amount') f.min = f.max = null; else f[d.k] = ''; refresh(); },
  resetFilter: () => { ui.filter = { q: '', type: '', account: '', category: '', from: '', to: '', min: null, max: null }; refresh(); },
  moreTx: () => { ui.limit += 80; refresh(); },
  aboTab: (d) => { ui.aboTab = d.v; refresh(); }, month: (d) => { ui.month = ymAdd(ui.month || ymOf(today), +d.d); refresh(); },
  range: (d) => { ui.range = +d.v; refresh(); }, wealth: (d) => { ui.wealth = d.v; refresh(); },
  theme: async (d) => { applyTheme(d.v); await st.setSetting('theme', d.v); },
  export: doExport, wipe: doWipe,
  restoreSnap: async (d) => {
    const s = (await st.snapshots()).find((x) => x.id === d.id); if (!s) return;
    if (!(await F.confirmSheet({ title: 'Diesen Stand wiederherstellen?', text: `${plural(s.count, 'Buchung', 'Buchungen')} vom ${new Date(s.id).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })}. Dein jetziger Stand wird vorher als Sicherungspunkt abgelegt.`, ok: 'Wiederherstellen', danger: false }))) return;
    await st.restore(st.check(s.data), 'replace'); applySettings(); toast('Stand wiederhergestellt'); await due();
  },
  skipInstall: () => { ui.skipInstall = true; render(); },
  sign: (d, el) => { el.textContent = el.textContent === '+' ? '−' : '+'; },
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  if (el.closest('summary')) e.preventDefault();
  if (el.closest('label')) e.preventDefault();
  const f = actions[el.dataset.act];
  /* Direkt im Tippen ausführen: Nur dann öffnet iOS Tastatur und Teilen-Menü */
  if (f) try { f(el.dataset, el)?.catch?.(fail); } catch (err) { fail(err); }
});
document.addEventListener('submit', (e) => {
  const k = e.target.dataset?.form; if (!k) return;
  e.preventDefault();
  if (k === 'ask') { const i = e.target.elements.q; if (i.value.trim()) ask(i.value.trim()); }
  if (k === 'welcome') finishWelcome(e.target).catch(fail);
});
document.addEventListener('change', (e) => {
  const t = e.target, k = t.dataset?.set;
  if (k) return void st.setSetting(k, t.type === 'checkbox' ? t.checked : t.value.trim()).catch(fail);
  if (t.dataset?.sw) return void switchOpt(t.dataset.sw, t.checked).catch(fail);
  if (t.dataset?.sec) return void st.setSetting('sections', sectionList(st.S).map((x) => (x.id === t.dataset.sec ? { ...x, on: t.checked } : x))).catch(fail);
  if (t.dataset?.money) { const v = t.value.trim() === '' ? 0 : parseAmount(t.value); if (v == null || v < 0) { toast('Diesen Betrag kann ich nicht lesen.'); return; } return void st.setSetting(t.dataset.money, v).then(() => logLimit(true)).catch(fail); }
  if (t.id === 'encToggle') $('#encBox').hidden = !t.checked;
  if (t.id === 'bankFile' && t.files[0]) { const f = t.files[0]; t.value = ''; O.importStatement(f).catch(fail); }
  if (t.id === 'importFile' && t.files[0]) { const f = t.files[0]; t.value = ''; doImport(f).catch(fail); }
});
document.addEventListener('input', (e) => {
  if (e.target.id !== 'txSearch') return;
  ui.filter.q = e.target.value; ui.limit = 80;
  $('#txBody').innerHTML = V.transactionsBody(st.S, today);
});
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.target.dataset?.set || e.target.dataset?.money || e.target.id === 'txSearch')) e.target.blur(); });

function ask(q) {
  ui.chat = [q, ...ui.chat.filter((x) => x !== q)].slice(0, 12);
  refresh();
  $('#chat')?.firstElementChild?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

/* ---------- Backup ---------- */

async function doExport() {
  const enc = $('#encToggle')?.checked, pw = enc ? $('#encPw').value : '', err = $('#encErr');
  err.hidden = true;
  if (enc && pw.length < 8) { err.textContent = 'Das Passwort braucht mindestens 8 Zeichen.'; err.hidden = false; return; }
  const name = `Finanzos-Backup-${today}${enc ? '-verschluesselt' : ''}.json`, text = await st.backupText(pw || null);
  const file = new File([text], name, { type: 'application/json' });
  const done = async () => { await st.setSetting('lastBackup', today); toast('Backup erstellt'); };
  const download = async () => {
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000); await done();
  };
  const share = async () => {
    try { await navigator.share({ files: [file] }); await done(); return true; }
    catch (e) {
      if (e.name === 'AbortError') { toast('Abgebrochen, es wurde kein Backup gespeichert'); return true; }
      if (e.name === 'NotAllowedError') return false;
      await download(); return true;
    }
  };
  if (!navigator.canShare?.({ files: [file] })) return download();
  if (!(await share())) F.sheet({ title: 'Backup ist bereit', body: '<p>Tippe auf „Sichern“ und wähle zum Beispiel „In Dateien sichern“.</p>', primary: 'Sichern', onSubmit: async () => { await share(); } });
}

async function doImport(file) {
  if (file.size > 60e6) throw new Error('Diese Datei ist zu groß für ein Finanzos-Backup.');
  const text = await file.text();
  let r = await st.readBackup(text);
  if (r.needsPassword) {
    r = await new Promise((res) => {
      let got = null;
      F.sheet({
        title: 'Backup ist verschlüsselt', primary: 'Öffnen', body: '<div class="f"><label class="f-l">Passwort</label><input class="input" type="password" name="pw" autocomplete="off" autofocus></div>',
        onSubmit: async (form) => { got = await st.readBackup(text, form.elements.pw.value); }, onClose: () => res(got),
      });
    });
    if (!r) return;
  }
  const { data, exportedAt } = r.backup, fresh = !st.S.accounts.length && !st.S.transactions.length;
  const when = exportedAt && !isNaN(new Date(exportedAt)) ? new Date(exportedAt).toLocaleString('de-DE', { dateStyle: 'long', timeStyle: 'short' }) : 'unbekannt';
  F.sheet({
    title: 'Backup einspielen', primary: 'Einspielen',
    body: `<dl class="facts"><div><dt>Erstellt</dt><dd>${esc(when)}</dd></div><div><dt>Konten</dt><dd>${data.accounts.length}</dd></div><div><dt>Buchungen</dt><dd>${data.transactions.length}</dd></div><div><dt>Verträge</dt><dd>${data.contracts.length}</dd></div><div><dt>Budgets</dt><dd>${data.budgets.length}</dd></div><div><dt>Sparziele</dt><dd>${data.goals.length}</dd></div></dl>
      ${fresh ? '' : `<div class="f pick" role="radiogroup"><label class="on"><input type="radio" name="mode" value="replace" checked><span><b>Alles ersetzen</b><small>Danach ist nur noch der Inhalt des Backups vorhanden.</small></span></label><label><input type="radio" name="mode" value="merge"><span><b>Zusammenführen</b><small>Ergänzt Fehlendes. Bei gleichen Einträgen gilt der neuere.</small></span></label></div><p class="fine">Vorher legt Finanzos einen Sicherungspunkt deines jetzigen Stands an.</p>`}`,
    onSubmit: async (form) => {
      const mode = form.elements.mode?.value || 'replace', n = await st.restore(data, mode);
      if (!st.S.settings.onboarded) await st.setSetting('onboarded', true);
      applySettings(); await due();
      toast(mode === 'merge' ? (n ? `${plural(n, 'Eintrag', 'Einträge')} übernommen` : 'Alles war schon vorhanden') : 'Backup wiederhergestellt');
    },
  });
}

function doWipe() {
  F.sheet({
    title: 'Alles löschen?', primary: 'Endgültig löschen', cls: 'ask-danger',
    body: '<p>Alle Konten, Buchungen, Verträge, Budgets, Ziele und Sicherungspunkte auf diesem iPhone werden gelöscht. Backup-Dateien, die du gespeichert hast, bleiben erhalten.</p><div class="f"><label class="f-l">Tippe zur Bestätigung LÖSCHEN</label><input class="input" name="w" autocomplete="off" autocapitalize="characters"></div>',
    onSubmit: async (form) => {
      if (form.elements.w.value.trim().toUpperCase() !== 'LÖSCHEN') { toast('Zur Bestätigung bitte LÖSCHEN eintippen.'); return false; }
      await st.wipe(); clearUi(); setMeta(null); applySettings(); location.hash = '#/'; toast('Alle Daten gelöscht');
    },
  });
}

async function showSnapshots() {
  const el = $('#snaps'); if (!el) return;
  try {
    const l = await st.snapshots();
    el.innerHTML = l.length ? l.map((s) => `<div class="snap"><span><b>${new Date(s.id).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })}</b><small>${esc(s.reason)}, ${plural(s.count, 'Buchung', 'Buchungen')}</small></span><button type="button" class="btn small ghost" data-act="restoreSnap" data-id="${esc(s.id)}">Wiederherstellen</button></div>`).join('') : '<p class="fine">Noch keine vorhanden. Der erste entsteht beim nächsten Start.</p>';
  } catch (e) { el.innerHTML = `<p class="fine">${esc(e.message)}</p>`; }
}

async function switchOpt(k, on) {
  if (k[0] === '!') return st.setSetting(k.slice(1), on);
  const off = new Set(st.S.settings.remindOff || []); if (on) off.delete(k); else off.add(k);
  return st.setSetting('remindOff', [...off]);
}

/* ---------- Schutz ---------- */

const setMeta = (m) => { ui.lockMeta = m; ui.locked = !!m; if (st.S.accounts.length || st.S.settings.onboarded) refresh(); };
function clearUi() { ui.chat = []; ui.month = null; ui.dial = 'heute'; ui.filter = { q: '', type: '', account: '', category: '', from: '', to: '', min: null, max: null }; scrolls = {}; forgetNumbers(); }
/* Alles aus Anzeige und Arbeitsspeicher entfernen, dann den Sperrbildschirm zeigen */
function lockApp() {
  if (!ui.lockMeta || K.isShown()) return;
  st.lockNow(); clearUi(); hideIsland(); document.getElementById('toast')?.classList.remove('on');
  for (const s of ['#bar', '#top', '#main']) $(s).innerHTML = '';
  document.title = 'Finanzos'; showLockScreen();
}
function showLockScreen() {
  K.showLock(ui.lockMeta, {
    onOpen: async () => { await st.init(); firstPaint = true; today = todayISO(); applySettings(); await enterApp(); },
    onWipe: async () => { clearUi(); ui.lockMeta = null; ui.locked = false; applySettings(); location.hash = '#/'; route = parseRoute(); lastKey = route.key; render(); toast('Alles gelöscht. Du kannst neu starten.'); },
  });
}
let leftAt = 0, holdUntil = 0;
/* Dateiauswahl und Teilen-Menü verlassen kurz die App, dabei nicht sperren */
document.addEventListener('click', (e) => { if (e.target.closest('input[type=file], label:has(input[type=file]), [data-act=export], [data-act=shareApp], [data-act=faceOn]')) holdUntil = Date.now() + 180000; }, true);
function leave() {
  leftAt = Date.now(); $('#cover').hidden = !(ui.lockMeta || st.S.settings.hideAmounts);
  if (ui.lockMeta?.auto === 0 && Date.now() > holdUntil) lockApp();
}
async function comeBack() {
  const m = ui.lockMeta, away = (Date.now() - leftAt) / 1000;
  if (m && !K.isShown() && m.auto >= 0 && leftAt && away >= m.auto && Date.now() > holdUntil) lockApp();
  $('#cover').hidden = true; holdUntil = 0;
  if (!K.isShown()) { await wake(); if (leftAt && away > 1800) greet(); }
}

/* Tageswert merken, damit Serien stimmen */
async function logLimit(force = false) {
  const S = st.S; if (!S.accounts.length) return;
  const log = S.settings.limits || {}; if (log[today] && !force) return;
  const a = allowance(S, today), min = addDays(today, -60);
  await st.setSetting('limits', { ...Object.fromEntries(Object.entries(log).filter(([d]) => d >= min)), [today]: a.per });
}
/* Kurze Erinnerung beim Öffnen */
function greet() {
  const S = st.S; if ((S.settings.remindOff || []).includes('oeffnen') || !S.accounts.length || isHidden()) return;
  const l = coach(S, today), a = allowance(S, today), first = l[0]; if (!first) return;
  const extra = l.find((x) => x.id !== 'rest' && (x.level === 'alert' || x.level === 'warn'));
  island({ title: first.title, text: extra ? extra.title : first.text, ratio: first.id === 'rest' && a.per > 0 ? Math.max(0, a.ratio) : null, icon: first.icon, level: first.level, ms: 5200 });
}

/* ---------- Umgebung ---------- */

function applyTheme(t) {
  const h = document.documentElement;
  if (t === 'light' || t === 'dark') h.dataset.theme = t; else delete h.dataset.theme;
  try { if (t === 'light' || t === 'dark') localStorage.setItem('finanzos-theme', t); else localStorage.removeItem('finanzos-theme'); } catch { /* nicht wichtig */ }
}

function applyLook(v) {
  const h = document.documentElement; if (v && v !== 'gruen') h.dataset.look = v; else delete h.dataset.look;
  try { if (v && v !== 'gruen') localStorage.setItem('finanzos-look', v); else localStorage.removeItem('finanzos-look'); } catch { /* nicht wichtig */ }
  colors(); $('meta[name=theme-color]').content = getComputedStyle(h).getPropertyValue('--forest').trim() || '#16382B';
}
function applyMotion(v) { if (v === 'ruhig') document.documentElement.dataset.motion = 'ruhig'; else delete document.documentElement.dataset.motion; }
function applySettings() { const s = st.S.settings; applyTheme(s.theme || 'auto'); applyLook(s.look || 'gruen'); applyMotion(s.motion); }

async function persist() { try { if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist(); } catch { /* nicht unterstützt */ } }

async function refreshStatus() {
  const s = { standalone: standalone(), offline: false, persisted: false, usage: null };
  try { s.offline = !!navigator.serviceWorker?.controller && !!(await caches.match('app.js', { ignoreSearch: true })); } catch { /* ohne Cache */ }
  try { s.persisted = !!(await navigator.storage?.persisted?.()); s.usage = (await navigator.storage?.estimate?.())?.usage ?? null; } catch { /* nicht unterstützt */ }
  ui.status = s;
  const el = $('#status'); if (el) el.innerHTML = V.statusRows();
}

async function due() {
  const l = await st.processDue(today);
  if (l.length) toast(l.length === 1 ? `${l[0].merchant || 'Umbuchung'} wurde eingetragen` : `${l.length} fällige Zahlungen wurden eingetragen`);
}
window.addEventListener('finanzos:due', () => due().catch(fail));

async function wake() {
  const t = todayISO();
  if (t !== today) { today = t; await due(); await logLimit(); refresh(); st.dailySnapshot(t).catch(console.error); }
}

function worker() {
  if (!('serviceWorker' in navigator)) return;
  let had = !!navigator.serviceWorker.controller, reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !reloading) { reloading = true; location.reload(); } had = true; });
  navigator.serviceWorker.register('sw.js').then((r) => {
    const offer = (w) => { if (w && navigator.serviceWorker.controller) toastUpdate(w); };
    if (r.waiting) offer(r.waiting);
    r.addEventListener('updatefound', () => { const w = r.installing; w?.addEventListener('statechange', () => { if (w.state === 'installed') offer(w); }); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) r.update().catch(() => {}); });
  }).catch((e) => console.warn('Offline-Betrieb nicht verfügbar:', e));
}
function toastUpdate(w) { toast('Eine neue Version ist bereit', { label: 'Aktualisieren', run: () => w.postMessage('aktualisieren') }); }

/* ---------- Start ---------- */

/* Nach dem Laden oder Entsperren: Fälliges eintragen, Seite zeigen, begrüßen */
async function enterApp() {
  route = parseRoute(); lastKey = route.key; applyQuery(); depth = 1;
  const l = await st.processDue(today); await logLimit();
  render({ enter: 'in-r' });
  if (st.S.accounts.length) { persist(); setTimeout(greet, still() ? 200 : 1500); }
  if (l.length) toast(l.length === 1 ? `${l[0].merchant || 'Umbuchung'} wurde eingetragen` : `${l.length} fällige Zahlungen wurden eingetragen`);
  st.dailySnapshot(today).catch(console.error);
}

async function start() {
  try {
    ui.lockMeta = await st.readLock(); ui.locked = !!ui.lockMeta;
    faceAvailable().then((v) => { ui.canFace = v; });
    st.onChange(() => refresh());
    if (ui.lockMeta) showLockScreen(); else { await st.init(); applySettings(); await enterApp(); }
    $('#app').hidden = false; $('#splash').classList.add('gone'); setTimeout(() => $('#splash')?.remove(), 600);
    if (!ui.lockMeta) { mountDial($('#top')); mountCharts(document, false); }
    window.finanzosReady = true;
    window.addEventListener('hashchange', () => { if (K.isShown()) return; navigate(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) leave(); else comeBack().catch(fail); });
    window.addEventListener('pagehide', () => { if (ui.lockMeta) $('#cover').hidden = false; }); window.addEventListener('pageshow', () => { if (!document.hidden) $('#cover').hidden = true; });
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('unhandledrejection', (e) => fail(e.reason));
    window.addEventListener('error', (e) => { if (e.message && !/ResizeObserver/.test(e.message)) fail(e.error || new Error(e.message)); });
    worker();
  } catch (e) { console.error(e); window.finanzosFail(e.message); }
}
history.scrollRestoration = 'manual';
start();
