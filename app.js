/* Finanzos – Start, Navigation und alle Aktionen */

import { addContracts } from './add.js';
import { buyForm, countCash } from './buy.js';
import { mountCharts } from './charts.js';
import { greeting, remindDays } from './coach.js';
import { cashAccount, detectSubscriptions, purse } from './engine.js';
import * as F from './forms.js';
import { burst, colors, dialScale, forgetNumbers, hideIsland, island, mountDial, rollNumbers, still, sweep } from './fx.js';
import { dashboard, explainPurse, sectionList } from './hud.js';
import { icon } from './icons.js';
import { faceAvailable } from './lock.js';
import * as K from './lockui.js';
import * as O from './options.js';
import { billText, calendarFile } from './remind.js';
import * as st from './store.js';
import { dateLong, esc, eurBig, isHidden, monthEnd, monthStart, parseAmount, plural, todayISO, ymAdd, ymOf } from './util.js';
import * as V from './views.js';

const $ = (s) => document.querySelector(s), { ui } = V, { toast, fail } = F;
const standalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let today = todayISO(), route = { path: '', arg: '', query: new URLSearchParams() }, scrolls = {}, lastKey = null, firstPaint = true, depth = 0;

/* ---------- Seiten ---------- */

const TABS = [['', 'house', 'Übersicht'], ['abos', 'receipt', 'Verträge'], ['buchungen', 'history', 'Verlauf'], ['analysen', 'chart-column', 'Analysen'], ['profil', 'user-round', 'Profil']];
const PARENT = { bargeld: '', zahlungen: '', budgets: 'profil', ziele: 'profil', ziel: 'profil', assistent: 'profil', abo: 'abos', einkommen: 'profil', kategorien: 'profil', sicherung: 'profil', datenschutz: 'profil', anpassen: 'profil', schutz: 'profil' };
const PAGES = {
  '': dashboard, buchungen: V.transactions, abos: V.contracts, abo: V.contractPage, analysen: V.analysis, profil: V.profile, einkommen: V.income,
  zahlungen: V.payments, budgets: V.budgets, ziele: V.goals, ziel: V.goalPage, assistent: V.assistantPage, kategorien: V.categories, sicherung: V.backup, datenschutz: V.privacy,
  anpassen: O.customize, schutz: O.security, bargeld: O.cashPage,
};
const noFilter = () => ({ q: '', type: '', category: '', from: '', to: '', min: null, max: null });

function parseRoute() {
  const [p, q = ''] = location.hash.replace(/^#\/?/, '').split('?'), [path = '', arg = ''] = p.split('/');
  return { path: path in PAGES ? path : '', arg: decodeURIComponent(arg), query: new URLSearchParams(q), key: `${path}/${arg}` };
}

function applyQuery() {
  const q = route.query;
  if (route.path === 'buchungen' && [...q.keys()].length) {
    const m = q.get('m');
    Object.assign(ui, { limit: 80, filter: { ...noFilter(), type: q.get('type') || '', category: q.get('cat') || '', from: m ? monthStart(m) : '', to: m ? monthEnd(m) : '' } });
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
/* Beim Abfahren der Bargeldlinie zeigt die Zahl darüber den Wert des Tages */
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
  applyQuery();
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
      <section data-s="1" hidden><h1>Wie viel hast du in bar?</h1><p>Zähl kurz durch. Jeder Kauf wird danach automatisch abgezogen.</p>
        <div class="money big wel-cash"><input name="bar" inputmode="decimal" placeholder="0,00" autocomplete="off" enterkeyhint="done" aria-label="Bargeld"><span>€</span></div>
        <button type="button" class="btn wide" data-act="welNext">Weiter</button><button type="button" class="link quiet" data-act="welBack">Zurück</button></section>
      <section data-s="2" hidden><h1>Kommt regelmäßig Geld?</h1><p>Gehalt oder Taschengeld zum Beispiel. Damit weiß Finanzos, ob es für alle Rechnungen reicht. Du kannst das auch auslassen.</p>
        <div class="panel form-list"><label class="line"><span>Betrag im Monat</span><span class="mini-money"><input name="salary" inputmode="decimal" placeholder="Optional" autocomplete="off" enterkeyhint="done"> €</span></label><label class="line"><span>Nächstes Mal am</span><input type="date" name="payday" min="${today}"></label></div>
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
  const have = v('bar') === '' ? 0 : parseAmount(v('bar'));
  if (have == null) return bad('Diesen Betrag kann ich nicht lesen. Beispiel: 110 oder 85,40', 'bar');
  const pay = v('salary') ? parseAmount(v('salary')) : null, day = v('payday');
  if (v('salary') && !(pay > 0)) return bad('Diesen Betrag kann ich nicht lesen. Beispiel: 1.200', 'salary');
  if (pay && !day) return bad('Wann kommt das Geld das nächste Mal? Wähle ein Datum.', 'payday');
  const bar = st.record({ id: 'bargeld', type: 'bar', name: 'Bargeld', opening: Math.abs(have), openingDate: today, liquid: true, inTotal: true, archived: false, order: 0 });
  await st.commit([
    st.put('accounts', bar), st.setting('onboarded', true), st.setting('defaultAccount', bar.id), ...(v('name') ? [st.setting('name', v('name'))] : []),
    ...(pay ? [st.put('recurring', st.record({ type: 'income', amount: pay, merchant: 'Gehalt', categoryId: 'gehalt', accountId: bar.id, toAccountId: null, interval: 'monthly', nextDate: day, anchorDay: +day.slice(8), endDate: null, active: true, auto: false }))] : []),
  ], { silent: true });
  await st.upgrade(today, false);
  await due(); firstPaint = true; forgetNumbers(); location.hash = '#/'; route = parseRoute(); lastKey = route.key; render({ enter: 'in-r' }); scrollTo(0, 0); persist();
  burst(innerWidth / 2, 240, 70);
  setTimeout(() => F.sheet({ title: 'Mit Code schützen?', primary: 'Code festlegen', body: `<div class="empty"><span class="badge big">${icon('shield-check')}</span><p>Dann sind alle Einträge auf diesem iPhone verschlüsselt, und niemand sieht deine Zahlen, der es in die Hand bekommt. Du findest das später auch unter Profil, Schutz.</p></div>`, onSubmit: () => { setTimeout(() => actions.lockOn(), 260); } }), still() ? 0 : 1100);
}

/* ---------- Aktionen ---------- */

const find = (store, id) => st.S[store].find((x) => x.id === id);
const later = (key, id) => st.setSetting(key, [...new Set([...(st.S.settings[key] || []), id])].slice(-300));
const actions = {
  back: () => { if (depth > 1) { navigate.back = true; history.back(); } else location.hash = '#/' + (PARENT[route.path] || ''); },
  newTx: (d) => buyForm(d?.t ? { type: d.t } : {}), countCash: () => countCash(), addContracts: () => addContracts(),
  takeOld: async () => { if (await F.confirmSheet({ title: 'Zum Bargeld dazuzählen?', text: 'Das Geld von deinen alten Konten kommt zu deinem Bargeld dazu. Mach das nur, wenn du es wirklich in bar hast.', ok: 'Dazuzählen', danger: false })) await st.takeOld(today); else await st.commit([st.del('settings', 'oldMoney')]); },
  explain: () => F.sheet({ title: 'So wird gerechnet', body: explainPurse(st.S, today) }),
  goCustom: () => { document.querySelectorAll('dialog[open] [data-close]').forEach((b) => b.click()); location.hash = '#/anpassen'; },
  dial: (d) => { ui.dial = d.v; refresh(); const x = $('.dial'); if (!still()) x.animate([{ transform: 'scale(.9) rotate(-6deg)', opacity: 0.4 }, { transform: 'none', opacity: 1 }], { duration: 480, easing: 'cubic-bezier(.2,1.3,.3,1)' }); },
remindDays: (d) => st.setSetting('remindDays', +d.v), copyBills: () => copyBills(), calFile: () => calendarSheet(),
  look: async (d) => { applyLook(d.v); await st.setSetting('look', d.v); }, motion: async (d) => { applyMotion(d.v); await st.setSetting('motion', d.v); }, tone: (d) => st.setSetting('tone', d.v),
  moveSec: (d) => { const l = sectionList(st.S), i = l.findIndex((x) => x.id === d.id), j = i + +d.d; if (j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; return st.setSetting('sections', l); },
  lockOn: () => K.setupLock(setMeta), lockOff: () => K.dropLock(ui.lockMeta, setMeta), codeNew: () => K.newCode(ui.lockMeta, setMeta), faceOn: () => K.enableFace(ui.lockMeta, setMeta), faceOff: () => K.removeFace(ui.lockMeta, setMeta), autoLock: (d) => K.autoLock(ui.lockMeta, +d.v, setMeta), lockNow: () => lockApp(),
  shareApp: async () => { const url = location.href.split('#')[0].split('?')[0]; try { if (navigator.share) await navigator.share({ title: 'Finanzos', text: 'Finanzos, die private Finanz-App. Jeder hat seine eigene, leere Version.', url }); else { await navigator.clipboard.writeText(url); toast('Link kopiert'); } } catch (e) { if (e.name !== 'AbortError') toast(`Der Link: ${url}`); } },
  welNext: () => welStep(1), welBack: () => welStep(-1),
  editTx: (d) => { const t = find('transactions', d.id); if (t) F.txForm(t); },
  newIncome: () => F.incomeForm(), editIncome: (d) => { const r = find('recurring', d.id); if (r) F.incomeForm(r); },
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
  txType: (d) => { ui.filter.type = d.v; ui.limit = 80; refresh(); },
  openFilter: () => F.filterForm(ui.filter, (f) => { Object.assign(ui.filter, f); ui.limit = 80; refresh(); }),
  dropFilter: (d) => { const f = ui.filter; if (d.k === 'date') f.from = f.to = ''; else if (d.k === 'amount') f.min = f.max = null; else f[d.k] = ''; refresh(); },
  resetFilter: () => { ui.filter = noFilter(); refresh(); },
  moreTx: () => { ui.limit += 80; refresh(); },
  aboTab: (d) => { ui.aboTab = d.v; refresh(); }, month: (d) => { ui.month = ymAdd(ui.month || ymOf(today), +d.d); refresh(); },
  range: (d) => { ui.range = +d.v; refresh(); }, wealth: (d) => { ui.wealth = d.v; refresh(); },
  theme: async (d) => { applyTheme(d.v); await st.setSetting('theme', d.v); },
  export: doExport, wipe: doWipe,
  restoreSnap: async (d) => {
    const s = (await st.snapshots()).find((x) => x.id === d.id); if (!s) return;
    if (!(await F.confirmSheet({ title: 'Diesen Stand wiederherstellen?', text: `${plural(s.count, 'Eintrag', 'Einträge')} vom ${new Date(s.id).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })}. Dein jetziger Stand wird vorher als Sicherungspunkt abgelegt.`, ok: 'Wiederherstellen', danger: false }))) return;
    await st.restore(st.check(s.data), 'replace'); await st.upgrade(today); applySettings(); refresh(); toast('Stand wiederhergestellt'); await due();
  },
  update: () => ui.update?.postMessage('aktualisieren'),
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
  if (t.id === 'encToggle') $('#encBox').hidden = !t.checked;
  if (t.id === 'importFile' && t.files[0]) { const f = t.files[0]; t.value = ''; doImport(f).catch(fail); }
});
document.addEventListener('input', (e) => {
  if (e.target.id !== 'txSearch') return;
  ui.filter.q = e.target.value; ui.limit = 80;
  $('#txBody').innerHTML = V.transactionsBody(st.S, today);
});
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.target.dataset?.set || e.target.id === 'txSearch')) e.target.blur(); });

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
    body: `<dl class="facts"><div><dt>Erstellt</dt><dd>${esc(when)}</dd></div><div><dt>Einträge</dt><dd>${data.transactions.length}</dd></div><div><dt>Verträge</dt><dd>${data.contracts.length}</dd></div><div><dt>Budgets</dt><dd>${data.budgets.length}</dd></div><div><dt>Sparziele</dt><dd>${data.goals.length}</dd></div></dl>
      ${fresh ? '' : `<div class="f pick" role="radiogroup"><label class="on"><input type="radio" name="mode" value="replace" checked><span><b>Alles ersetzen</b><small>Danach ist nur noch der Inhalt des Backups vorhanden.</small></span></label><label><input type="radio" name="mode" value="merge"><span><b>Zusammenführen</b><small>Ergänzt Fehlendes. Bei gleichen Einträgen gilt der neuere.</small></span></label></div><p class="fine">Vorher legt Finanzos einen Sicherungspunkt deines jetzigen Stands an.</p>`}`,
    onSubmit: async (form) => {
      const mode = form.elements.mode?.value || 'replace', n = await st.restore(data, mode); await st.upgrade(today);
      if (!st.S.settings.onboarded) await st.setSetting('onboarded', true);
      applySettings(); refresh(); await due();
      toast(mode === 'merge' ? (n ? `${plural(n, 'Eintrag', 'Einträge')} übernommen` : 'Alles war schon vorhanden') : 'Backup wiederhergestellt');
    },
  });
}

function doWipe() {
  F.sheet({
    title: 'Alles löschen?', primary: 'Endgültig löschen', cls: 'ask-danger',
    body: '<p>Bargeld, alle Einträge, Verträge, Budgets, Ziele und Sicherungspunkte auf diesem iPhone werden gelöscht. Backup-Dateien, die du gespeichert hast, bleiben erhalten.</p><div class="f"><label class="f-l">Tippe zur Bestätigung LÖSCHEN</label><input class="input" name="w" autocomplete="off" autocapitalize="characters"></div>',
    onSubmit: async (form) => {
      if (form.elements.w.value.trim().toUpperCase() !== 'LÖSCHEN') { toast('Zur Bestätigung bitte LÖSCHEN eintippen.'); return false; }
      await st.wipe(); clearUi(); setMeta(null); applySettings(); location.hash = '#/'; toast('Alle Daten gelöscht');
    },
  });
}

/* ---------- Erinnern, auch wenn die App zu ist ---------- */

async function copyBills() {
  const text = billText(st.S, today, remindDays(st.S));
  try { await navigator.clipboard.writeText(text); } catch { return void F.sheet({ title: 'Deine Rechnungen', body: `<div class="f"><textarea class="input" rows="9" readonly>${esc(text)}</textarea></div><p class="fine">Halte den Text gedrückt und wähle „Alles auswählen“, dann „Kopieren“.</p>` }); }
  F.sheet({ title: 'Liste ist kopiert', body: '<ol class="steps small"><li><span>Öffne die Claude-App und füge die Liste in einen Chat ein.</span></li><li><span>Claude legt dir daraus Erinnerungen in der iPhone-App „Erinnerungen“ an.</span></li></ol><p class="fine">Du kannst die Liste auch selbst in „Erinnerungen“ oder „Notizen“ einfügen. Erst beim Einfügen verlassen deine Rechnungen Finanzos, vorher nicht.</p>' });
}
function calendarSheet() {
  const file = new File([calendarFile(st.S, today, remindDays(st.S))], 'Finanzos-Rechnungen.ics', { type: 'text/calendar' });
  F.sheet({
    title: 'In den iPhone-Kalender', primary: 'Datei weitergeben',
    body: '<ol class="steps small"><li><span>Tippe auf „Datei weitergeben“ und wähle <b>Mail</b>. Schick sie an dich selbst.</span></li><li><span>Öffne die Mail in der App <b>Mail</b> und tippe auf die Datei.</span></li><li><span>Wähle <b>Alle hinzufügen</b>.</span></li></ol><p class="fine">Der Kalender meldet sich dann um 9 Uhr an den Tagen vor jeder Zahlung. Das iPhone nimmt Kalenderdateien nicht überall an, über Mail klappt es am zuverlässigsten. Änderst du später einen Vertrag, passt du den Termin im Kalender selbst an.</p>',
    onSubmit: async () => {
      if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return false; } }
      const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    },
  });
}

async function showSnapshots() {
  const el = $('#snaps'); if (!el) return;
  try {
    const l = await st.snapshots();
    el.innerHTML = l.length ? l.map((s) => `<div class="snap"><span><b>${new Date(s.id).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })}</b><small>${esc(s.reason)}, ${plural(s.count, 'Eintrag', 'Einträge')}</small></span><button type="button" class="btn small ghost" data-act="restoreSnap" data-id="${esc(s.id)}">Wiederherstellen</button></div>`).join('') : '<p class="fine">Noch keine vorhanden. Der erste entsteht beim nächsten Start.</p>';
  } catch (e) { el.innerHTML = `<p class="fine">${esc(e.message)}</p>`; }
}

async function switchOpt(k, on) {
  if (k[0] === '!') return st.setSetting(k.slice(1), on);
  const off = new Set(st.S.settings.remindOff || []); if (on) off.delete(k); else off.add(k);
  return st.setSetting('remindOff', [...off]);
}

/* ---------- Schutz ---------- */

const setMeta = (m) => { ui.lockMeta = m; ui.locked = !!m; if (st.S.accounts.length || st.S.settings.onboarded) refresh(); };
function clearUi() { ui.chat = []; ui.month = null; ui.dial = 'bar'; ui.aboTab = 'laufend'; ui.filter = noFilter(); scrolls = {}; forgetNumbers(); }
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
document.addEventListener('click', (e) => { if (e.target.closest('input[type=file], label:has(input[type=file]), [data-act=export], [data-act=shareApp], [data-act=faceOn], [data-act=calFile], [data-act=copyBills]')) holdUntil = Date.now() + 180000; }, true);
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

/* Kurze Erinnerung beim Öffnen */
function greet() {
  const S = st.S; if ((S.settings.remindOff || []).includes('oeffnen') || !cashAccount(S) || isHidden() || document.querySelector('dialog[open]')) return;
  const g = greeting(S, today), p = purse(S, today);
  island({ title: g.title, text: g.text, ratio: g.icon === 'banknote' && p.list.length && p.cash > 0 ? Math.max(0, p.free) / p.cash : null, icon: g.icon, level: g.level, ms: 5600 });
}
/* Einmaliger Hinweis nach dem Umzug von Version 1 oder 2 */
function moved() {
  F.sheet({ title: 'Neu: nur Bargeld und Verträge', primary: st.S.contracts.length ? 'Alles klar' : 'Erste Verträge hinzufügen',
    body: `<ol class="steps small"><li>${icon('banknote')}<span>Auf der Hauptseite steht jetzt <b>dein Bargeld</b>. Konten und Bank sind weg.</span></li><li>${icon('image-plus')}<span>Verträge schickst du als <b>Screenshot</b> oder schreibst sie rein.</span></li><li>${icon('receipt')}<span>Du siehst, was <b>alle zusammen</b> kosten und was jeder einzeln kostet.</span></li><li>${icon('bell-ring')}<span>Ab <b>3 Tage vorher</b> erinnere ich dich, was du bezahlen musst.</span></li></ol><p class="fine">Deine Einträge sind alle noch da. Unter Profil, Backup liegt der Stand von vorher.</p>`,
    onSubmit: () => { if (!st.S.contracts.length) setTimeout(() => addContracts(), 280); } });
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
  if (l.length) toast(l.length === 1 ? `${l[0].merchant || 'Zahlung'} wurde eingetragen` : `${l.length} fällige Zahlungen wurden eingetragen`);
}
window.addEventListener('finanzos:due', () => due().catch(fail));

async function wake() {
  const t = todayISO();
  if (t !== today) { today = t; await due(); refresh(); st.dailySnapshot(t).catch(console.error); }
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
/* Auf dem Sperrbildschirm wäre der Hinweis unsichtbar, darum erst nach dem Entsperren zeigen */
function toastUpdate(w) { ui.update = w || ui.update; if (!ui.update || K.isShown()) return; toast('Eine neue Version ist bereit', { label: 'Aktualisieren', run: () => actions.update() }); if (route.path === 'profil') refresh(); }

/* ---------- Start ---------- */

/* Nach dem Laden oder Entsperren: Fälliges eintragen, Seite zeigen, begrüßen */
async function enterApp() {
  route = parseRoute(); lastKey = route.key; applyQuery(); depth = 1;
  const fresh = await st.upgrade(today), l = await st.processDue(today);
  render({ enter: 'in-r' });
  if (st.S.accounts.length) { persist(); setTimeout(fresh ? moved : greet, still() ? 200 : fresh ? 900 : 1500); }
  if (l.length) toast(l.length === 1 ? `${l[0].merchant || 'Zahlung'} wurde eingetragen` : `${l.length} fällige Zahlungen wurden eingetragen`);
  if (ui.update) setTimeout(() => toastUpdate(), still() ? 0 : 7600);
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
