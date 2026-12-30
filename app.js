/* Finanzos – Start, Navigation und alle Aktionen */

import { mountCharts } from './charts.js';
import { detectSubscriptions } from './engine.js';
import * as F from './forms.js';
import { icon } from './icons.js';
import * as st from './store.js';
import { dateLong, esc, eurBig, isHidden, monthEnd, monthStart, parseAmount, plural, todayISO, ymAdd, ymOf } from './util.js';
import * as V from './views.js';

const $ = (s) => document.querySelector(s), { ui } = V, { toast, fail } = F;
const standalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let today = todayISO(), route = { path: '', arg: '', query: new URLSearchParams() }, scrolls = {}, lastKey = null, firstPaint = true, depth = 0;

/* ---------- Seiten ---------- */

const TABS = [['', 'house', 'Übersicht'], ['buchungen', 'receipt-text', 'Buchungen'], ['abos', 'repeat', 'Abos'], ['analysen', 'chart-column', 'Analysen'], ['profil', 'user-round', 'Profil']];
const PARENT = { konten: '', konto: '', zahlungen: '', budgets: '', ziele: '', ziel: '', assistent: '', abo: 'abos', kategorien: 'profil', sicherung: 'profil', datenschutz: 'profil' };
const PAGES = {
  '': V.dashboard, buchungen: V.transactions, abos: V.contracts, abo: V.contractPage, analysen: V.analysis, profil: V.profile, konten: V.accounts, konto: V.accountPage,
  zahlungen: V.payments, budgets: V.budgets, ziele: V.goals, ziel: V.goalPage, assistent: V.assistantPage, kategorien: V.categories, sicherung: V.backup, datenschutz: V.privacy,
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

function render({ enter = false } = {}) {
  if (!st.S.accounts.length && !st.S.settings.onboarded) return welcome();
  document.body.classList.remove('welcome');
  const page = PAGES[route.path](st.S, today, route.arg), tab = PARENT[route.path] ?? route.path;
  $('#bar').innerHTML = `${page.back ? `<button type="button" class="tb back" data-act="back" aria-label="Zurück">${icon('chevron-left')}</button>` : ''}<h1>${esc(page.title)}</h1><span class="bar-a">${page.actions || ''}</span>`;
  $('#top').innerHTML = page.hero || '';
  $('#top').className = 'top' + (page.big ? ' home' : '') + (page.hero ? '' : ' none');
  $('#main').innerHTML = page.body;
  $('#main').classList.toggle('enter', enter);
  $('#dock').innerHTML = `<div class="tabs">${TABS.map(([p, ic, l]) => `<a href="#/${p}" class="${p === tab ? 'on' : ''}"${p === tab ? ' aria-current="page"' : ''}>${icon(ic)}<span>${l}</span></a>`).join('')}</div><button type="button" class="fab" data-act="newTx" aria-label="Buchung hinzufügen">${icon('plus')}</button>`;
  document.title = page.title + ' – Finanzos';
  heroScrub();
  mountCharts(document, enter);
  if (route.path === 'sicherung') showSnapshots();
  if (route.path === 'datenschutz') refreshStatus();
}

/* Beim Abfahren der Vermögenslinie zeigt die große Zahl den Wert des Tages */
function heroScrub() {
  const v = $('#heroValue'); if (!v) return;
  const sub = $('#heroSub'), s0 = sub.innerHTML, n0 = +v.dataset.v;
  window.finanzosScrub = (p) => { v.innerHTML = eurBig(p ? p.value : n0); sub.innerHTML = p ? esc(dateLong(p.date)) : s0; };
  if (firstPaint && !isHidden() && n0 && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const t0 = performance.now(), D = 900;
    const step = (t) => { if (!v.isConnected) return; const k = Math.min(1, (t - t0) / D), e = 1 - (1 - k) ** 4; v.innerHTML = eurBig(Math.round(n0 * e)); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }
  firstPaint = false;
}

function navigate() {
  if (lastKey != null) scrolls[lastKey] = scrollY;
  const prev = lastKey; route = parseRoute(); lastKey = route.key; depth++;
  applyQuery();
  const same = prev === route.key;
  render({ enter: !same });
  if (!same) scrollTo(0, navigate.back ? scrolls[route.key] || 0 : 0);
  navigate.back = false;
}
function refresh() { const y = scrollY; render(); scrollTo(0, y); }

/* ---------- Willkommen ---------- */

function welcome() {
  document.body.classList.add('welcome');
  $('#bar').innerHTML = ''; $('#dock').innerHTML = '';
  $('#top').className = 'top none'; $('#top').innerHTML = '';
  const install = isIOS && !standalone() && !ui.skipInstall;
  const steps = [['share', 'Tippe in Safari auf <b>Teilen</b>. In iOS 26 findest du es hinter den drei Punkten neben der Adresse.'], ['square-plus', 'Wähle <b>Zum Home-Bildschirm</b> und lass „Als Web-App öffnen“ eingeschaltet.'], ['smartphone', 'Tippe auf <b>Hinzufügen</b> und öffne Finanzos über das neue Symbol.']];
  $('#main').innerHTML = `<div class="wel"><img src="icon-192.png" alt="" width="76" height="76"><h1>${install ? 'Zuerst installieren' : 'Willkommen bei Finanzos'}</h1>
    ${install ? `<p>Safari und die App auf dem Home-Bildschirm haben getrennte Speicher. Gib deine Daten deshalb erst in der installierten App ein.</p>
      <ol class="steps">${steps.map(([i, t]) => `<li>${icon(i)}<span>${t}</span></li>`).join('')}</ol><button type="button" class="link" data-act="skipInstall">Nur im Browser ausprobieren</button>`
    : `<p>Alles, was du einträgst, bleibt auf diesem iPhone. Trag ein, was du heute hast. Konten, die du nicht nutzt, lässt du leer.</p>
      <form data-form="welcome" novalidate>
        <div class="panel form-list"><label class="line"><span>Dein Name</span><input name="name" placeholder="Optional" maxlength="30" autocomplete="given-name" enterkeyhint="next"></label></div>
        <h2>Deine Konten</h2><div class="panel form-list">${[['giro', 'Girokonto', 'landmark'], ['spar', 'Sparkonto', 'piggy-bank'], ['bar', 'Bargeld', 'banknote'], ['paypal', 'PayPal', 'wallet'], ['kredit', 'Kreditkarte, offen', 'credit-card']].map(([k, l, i]) => `<label class="line">${icon(i)}<span>${l}</span><span class="mini-money">${k === 'kredit' ? '−' : k === 'giro' ? '<button type="button" data-act="sign" aria-label="Vorzeichen wechseln">+</button>' : ''}<input name="${k}" inputmode="decimal" placeholder="0,00" autocomplete="off" enterkeyhint="done"> €</span></label>`).join('')}</div>
        <h2>Regelmäßiges Einkommen</h2><div class="panel form-list"><label class="line"><span>Betrag im Monat</span><span class="mini-money"><input name="salary" inputmode="decimal" placeholder="Optional" autocomplete="off" enterkeyhint="done"> €</span></label><label class="line"><span>Nächster Eingang</span><input type="date" name="payday" min="${today}"></label></div>
        <p class="err" id="welErr" hidden></p><button class="btn wide">Finanzos starten</button></form>
      <label class="link file">Backup wiederherstellen<input type="file" id="importFile" accept=".json,application/json,text/plain" hidden></label>`}</div>`;
}

async function finishWelcome(form) {
  const err = $('#welErr'), v = (n) => form.elements[n].value.trim(), bad = (t, n) => { err.textContent = t; err.hidden = false; form.elements[n]?.focus(); };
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
  await due(); firstPaint = true; location.hash = '#/'; route = parseRoute(); lastKey = route.key; render({ enter: true }); scrollTo(0, 0); persist();
}

/* ---------- Aktionen ---------- */

const find = (store, id) => st.S[store].find((x) => x.id === id);
const later = (key, id) => st.setSetting(key, [...new Set([...(st.S.settings[key] || []), id])].slice(-300));
const actions = {
  back: () => { if (depth > 1) { navigate.back = true; history.back(); } else location.hash = '#/' + (PARENT[route.path] || ''); },
  newTx: () => F.txForm(null, route.path === 'konto' && find('accounts', route.arg) && !find('accounts', route.arg).archived ? { accountId: route.arg } : {}),
  newTransfer: (d) => F.txForm(null, { type: 'transfer', ...(d.id ? { accountId: d.id } : {}) }),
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
    await st.restore(st.check(s.data), 'replace'); applyTheme(st.S.settings.theme); toast('Stand wiederhergestellt'); await due();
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
    body: `<dl class="facts"><div><dt>Erstellt</dt><dd>${esc(when)}</dd></div><div><dt>Konten</dt><dd>${data.accounts.length}</dd></div><div><dt>Buchungen</dt><dd>${data.transactions.length}</dd></div><div><dt>Verträge</dt><dd>${data.contracts.length}</dd></div><div><dt>Budgets</dt><dd>${data.budgets.length}</dd></div><div><dt>Sparziele</dt><dd>${data.goals.length}</dd></div></dl>
      ${fresh ? '' : `<div class="f pick" role="radiogroup"><label class="on"><input type="radio" name="mode" value="replace" checked><span><b>Alles ersetzen</b><small>Danach ist nur noch der Inhalt des Backups vorhanden.</small></span></label><label><input type="radio" name="mode" value="merge"><span><b>Zusammenführen</b><small>Ergänzt Fehlendes. Bei gleichen Einträgen gilt der neuere.</small></span></label></div><p class="fine">Vorher legt Finanzos einen Sicherungspunkt deines jetzigen Stands an.</p>`}`,
    onSubmit: async (form) => {
      const mode = form.elements.mode?.value || 'replace', n = await st.restore(data, mode);
      if (!st.S.settings.onboarded) await st.setSetting('onboarded', true);
      applyTheme(st.S.settings.theme); await due();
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
      await st.wipe(); ui.chat = []; ui.month = null; actions.resetFilter(); applyTheme('auto'); location.hash = '#/'; toast('Alle Daten gelöscht');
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

/* ---------- Umgebung ---------- */

function applyTheme(t) {
  const h = document.documentElement;
  if (t === 'light' || t === 'dark') h.dataset.theme = t; else delete h.dataset.theme;
  try { if (t === 'light' || t === 'dark') localStorage.setItem('finanzos-theme', t); else localStorage.removeItem('finanzos-theme'); } catch { /* nicht wichtig */ }
}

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
function toastUpdate(w) { toast('Eine neue Version ist bereit', { label: 'Aktualisieren', run: () => w.postMessage('aktualisieren') }); }

/* ---------- Start ---------- */

async function start() {
  try {
    await st.init();
    applyTheme(st.S.settings.theme || 'auto');
    st.onChange(() => refresh());
    route = parseRoute(); lastKey = route.key; applyQuery(); depth = 1;
    const l = await st.processDue(today);
    render({ enter: true });
    $('#app').hidden = false; $('#splash').classList.add('gone'); setTimeout(() => $('#splash')?.remove(), 500);
    window.finanzosReady = true;
    if (l.length) toast(l.length === 1 ? `${l[0].merchant || 'Umbuchung'} wurde eingetragen` : `${l.length} fällige Zahlungen wurden eingetragen`);
    window.addEventListener('hashchange', navigate);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) wake().catch(fail); });
    window.addEventListener('scroll', () => $('#bar').classList.toggle('lift', scrollY > 6), { passive: true });
    window.addEventListener('unhandledrejection', (e) => fail(e.reason));
    window.addEventListener('error', (e) => { if (e.message) fail(e.error || new Error(e.message)); });
    if (st.S.accounts.length) persist();
    worker();
    st.dailySnapshot(today).catch(console.error);
  } catch (e) { console.error(e); window.finanzosFail(e.message); }
}
history.scrollRestoration = 'manual';
start();
