/* Finanzos – Eingabeblätter: Buchungen, Verträge, Budgets, Ziele, Kategorien. */

import { CATEGORY_ICONS, CONTRACT_STATUS, INTERVALS } from './data.js';
import { balanceAt, budgetSuggestion, cancelBy, cashAccount, catOf, contractRuns, matchContract, matchWindow, nextDate, yearlyOf } from './engine.js';
import { afterBuy } from './coach.js';
import { burst, hideIsland, island, ripple } from './fx.js';
import { icon } from './icons.js';
import { buildHistory, parseEntry } from './parser.js';
import { commit, del, newTx, put, record, S } from './store.js';
import { EXTERN } from './umzug.js';
import { amountInput, dateLong, daysBetween, esc, eur, isDate, normKey, parseAmount, plural, sameName, sum, todayISO, uid } from './util.js';

/* ---------- Hinweisleiste ---------- */

let toastTimer;
export function toast(text, action) {
  let el = document.getElementById('toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; el.setAttribute('role', 'status'); document.body.append(el); }
  el.replaceChildren(document.createTextNode(text));
  if (action) { const b = document.createElement('button'); b.type = 'button'; b.textContent = action.label; b.onclick = () => { el.classList.remove('on'); action.run(); }; el.append(b); }
  const host = [...document.querySelectorAll('dialog[open]')].pop() || document.body;
  if (el.parentNode !== host) host.append(el);
  void el.offsetWidth;
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), action ? 6000 : 3200);
}
export const fail = (e) => { console.error(e); toast(e?.message || 'Das hat nicht geklappt. Versuche es noch einmal.'); };

/* ---------- Blatt von unten ---------- */

export function sheet({ title, headHtml, body, primary, danger, onSubmit, onMount, onClose, cls = '' }) {
  const d = document.createElement('dialog');
  d.className = 'sheet ' + cls; d.setAttribute('aria-label', title);
  d.innerHTML = `<form class="sheet-in" novalidate><header class="sheet-h"><span class="grab"></span>${headHtml || `<h2>${esc(title)}</h2>`}<button type="button" class="tb" data-close aria-label="Schließen">${icon('x')}</button></header>
    <div class="sheet-b">${body}</div>${primary ? `<footer class="sheet-f">${danger ? `<button type="button" class="btn danger ghost" data-danger>${danger.label}</button>` : ''}<button class="btn wide" data-ok>${esc(primary)}</button></footer>` : ''}</form>`;
  const form = d.querySelector('form');
  let dirty = false, closing = false, busy = false;
  const fit = () => { const v = window.visualViewport; if (!v) return; d.style.setProperty('--vh', v.height + 'px'); d.style.setProperty('--vt', v.offsetTop + 'px'); d.classList.toggle('kb', window.innerHeight - v.height > 120); };
  const close = (result) => {
    if (closing) return; closing = true;
    const t = document.getElementById('toast'); if (t && d.contains(t)) document.body.append(t);
    d.classList.add('out');
    window.visualViewport?.removeEventListener('resize', fit); window.visualViewport?.removeEventListener('scroll', fit);
    const end = () => { if (d.isConnected) { d.close(); d.remove(); document.documentElement.classList.toggle('locked', !!document.querySelector('dialog[open]')); onClose?.(result); } };
    setTimeout(end, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 220);
  };
  d.querySelector('[data-close]').onclick = () => close();
  d.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  d.addEventListener('click', (e) => { if (e.target === d && !dirty) close(); });
  form.addEventListener('input', () => { dirty = true; });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return; busy = true;
    clearErrors(form);
    try { if ((await onSubmit?.(form)) !== false) close(true); } catch (err) { if (!(err instanceof Invalid)) fail(err); } finally { busy = false; }
  });
  if (danger) d.querySelector('[data-danger]').onclick = async () => { try { if ((await danger.run()) !== false) close(); } catch (err) { fail(err); } };

  /* Nach unten wegwischen */
  const h = d.querySelector('.sheet-h'); let y0 = null;
  h.addEventListener('pointerdown', (e) => { if (!e.target.closest('button, label')) { y0 = e.clientY; h.setPointerCapture(e.pointerId); } });
  h.addEventListener('pointermove', (e) => { if (y0 != null) form.style.transform = `translateY(${Math.max(0, e.clientY - y0)}px)`; });
  const up = (e) => { if (y0 == null) return; const dy = e.clientY - y0; y0 = null; form.style.transform = ''; if (dy > 110) close(); };
  h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up);

  document.body.append(d);
  d.showModal();
  document.documentElement.classList.add('locked');
  fit(); window.visualViewport?.addEventListener('resize', fit); window.visualViewport?.addEventListener('scroll', fit);
  bindFields(form);
  onMount?.(form, close);
  if (!form.querySelector('[autofocus]')) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
  return { form, close };
}

export function confirmSheet({ title, text, ok, danger = true }) {
  return new Promise((res) => sheet({ title, body: `<p>${esc(text)}</p>`, primary: ok, cls: danger ? 'ask-danger' : '', onSubmit: () => true, onClose: (r) => res(!!r) }));
}

/* ---------- Felder ---------- */

class Invalid extends Error {}
function clearErrors(form) { form.querySelectorAll('.err.live').forEach((n) => n.remove()); form.querySelectorAll('[aria-invalid]').forEach((n) => n.removeAttribute('aria-invalid')); }
export function bad(form, name, msg) {
  const el = form.elements[name], n = el instanceof RadioNodeList ? el[0] : el, box = n?.closest('.f') || form.querySelector('.sheet-b');
  const p = document.createElement('p'); p.className = 'err live'; p.setAttribute('role', 'alert'); p.textContent = msg;
  box.append(p); n?.setAttribute?.('aria-invalid', 'true');
  if (n && n.type !== 'radio') n.focus();
  p.scrollIntoView({ block: 'center', behavior: 'smooth' });
  throw new Invalid(msg);
}
export const val = (form, n) => (form.elements[n]?.value ?? '').trim();
const on = (form, n) => !!form.elements[n]?.checked;
function amount(form, n, msg = 'Gib einen Betrag ein, zum Beispiel 35 oder 12,99.') {
  const v = parseAmount(val(form, n));
  if (v == null || v <= 0) bad(form, n, msg);
  return v;
}
function signed(form, n) {
  const raw = val(form, n), v = raw === '' ? 0 : parseAmount(raw);
  if (v == null) bad(form, n, 'Diesen Betrag kann ich nicht lesen. Beispiel: 1.250,40');
  return form.elements[n + 'Sign']?.value === '-' ? -Math.abs(v) : v;
}

const f = (label, inner, hint = '', cls = '') => `<div class="f ${cls}"><label class="f-l">${label}</label>${inner}${hint ? `<p class="fine">${hint}</p>` : ''}</div>`;
const text = (label, name, v = '', o = {}) => f(label, `<input class="input" name="${name}" value="${esc(v)}" placeholder="${esc(o.ph || '')}" autocomplete="off" maxlength="${o.max || 80}" ${o.list ? `list="${o.list}"` : ''} enterkeyhint="done">`, o.hint);
export const money = (label, name, cents, o = {}) => f(label, `<div class="money${o.big ? ' big' : ''}">${o.sign ? `<button type="button" class="sign" data-sign="${name}Sign" aria-label="Vorzeichen wechseln">${(cents ?? o.def ?? 0) < 0 ? '−' : '+'}</button><input type="hidden" name="${name}Sign" value="${(cents ?? o.def ?? 0) < 0 ? '-' : '+'}">` : ''}<input name="${name}" inputmode="decimal" value="${cents == null ? '' : amountInput(cents)}" placeholder="${o.ph || '0,00'}" autocomplete="off" enterkeyhint="done" aria-label="${label}"><span>€</span></div>`, o.hint, o.cls);
export const date = (label, name, v = '', hint = '') => f(label, `<input class="input" type="date" name="${name}" value="${v || ''}">`, hint);
export const select = (label, name, items, v, hint = '') => f(label, `<div class="sel"><select class="input" name="${name}">${items.map(([k, t]) => `<option value="${esc(k)}"${k === v ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>${icon('chevron-down')}</div>`, hint);
export const segm = (name, items, v) => `<div class="seg f-seg" role="radiogroup">${items.map(([k, t]) => `<label class="${k === v ? 'on' : ''}"><input type="radio" name="${name}" value="${k}"${k === v ? ' checked' : ''}>${t}</label>`).join('')}</div>`;
export const toggle = (label, name, v, hint = '') => `<div class="f"><label class="line"><span>${label}</span><input type="checkbox" class="switch" name="${name}"${v ? ' checked' : ''}></label>${hint ? `<p class="fine">${hint}</p>` : ''}</div>`;
const area = (label, name, v = '') => f(label, `<textarea class="input" name="${name}" rows="2" maxlength="300">${esc(v)}</textarea>`);
export const catChips = (kind, v) => `<div class="cats" data-kind="${kind}">${S.categories.filter((c) => c.kind === kind && (!c.archived || c.id === v)).map((c) => `<label class="cat${c.id === v ? ' on' : ''}"><input type="radio" name="categoryId" value="${esc(c.id)}"${c.id === v ? ' checked' : ''}>${icon(c.icon)}<span>${esc(c.name)}</span></label>`).join('')}</div>`;
export const ivItems = Object.entries(INTERVALS).map(([k, v]) => [k, v.name]);
const ivRepeat = ivItems.filter(([k]) => !INTERVALS[k].once);

function bindFields(form) {
  form.addEventListener('change', (e) => {
    const t = e.target;
    if (t.type === 'radio') for (const r of form.querySelectorAll(`input[name="${t.name}"]`)) r.closest('label')?.classList.toggle('on', r.checked);
  });
  form.addEventListener('click', (e) => {
    const s = e.target.closest('[data-sign]'); if (!s) return;
    const h = form.elements[s.dataset.sign]; h.value = h.value === '-' ? '+' : '-'; s.textContent = h.value === '-' ? '−' : '+';
    form.dispatchEvent(new Event('input', { bubbles: true }));
  });
  form.querySelectorAll('.cat.on').forEach((n) => showChip(n));
}
export function showChip(n, smooth = false) { const p = n.parentElement; p.scrollTo({ left: n.offsetLeft - p.clientWidth / 2 + n.offsetWidth / 2, behavior: smooth ? 'smooth' : 'auto' }); }

export const cash = () => cashAccount(S);
export function needCash() { if (cash()) return false; toast('Trag zuerst dein Bargeld ein.'); return true; }

/* ---------- Buchung ---------- */

/* Vollständiges Formular: Bearbeiten und seltene Angaben. Für den schnellen Eintrag gibt es buy.js. */
export function txForm(t0, preset = {}) {
  if (!t0 && needCash()) return;
  if (t0?.type === 'adjust' || t0?.type === 'transfer') return plainEdit(t0);
  const today = todayISO(), isNew = !t0;
  const t = t0 || { type: 'expense', amount: null, date: today, accountId: cash().id, toAccountId: null, merchant: '', categoryId: null, note: '', contractId: null, ...preset };
  const runs = S.contracts.filter((c) => contractRuns(c, t.date) || c.id === t.contractId);
  const history = buildHistory(S.transactions), touched = new Set(Object.keys(preset));
  const names = [...new Set([...S.transactions].sort((a, b) => b.date.localeCompare(a.date)).map((x) => x.merchant).filter(Boolean))].slice(0, 60);

  sheet({
    title: isNew ? 'Mit allen Angaben' : 'Eintrag bearbeiten', cls: 'tx',
    primary: isNew ? 'Speichern' : 'Änderungen speichern',
    danger: isNew ? null : { label: icon('trash-2') + 'Löschen', run: () => deleteTx(t0) },
    body: `${segm('type', [['expense', 'Ausgegeben'], ['income', 'Bekommen']], t.type)}
      ${money('Betrag', 'amount', t.amount, { big: true })}
      ${text('<span data-lab>Wo oder was</span>', 'merchant', t.merchant, { list: 'names', ph: 'Zum Beispiel REWE' })}<datalist id="names">${names.map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
      <div class="f"><span class="f-l">Kategorie</span><div data-cats>${catChips(t.type === 'income' ? 'income' : 'expense', t.categoryId)}</div></div>
      ${date('Datum', 'date', t.date)}<p class="fine" data-datehint hidden></p>
      ${runs.length ? `<div data-for="expense">${select('Gehört zu Vertrag', 'contractId', [['', 'Kein Vertrag'], ...runs.map((c) => [c.id, c.provider])], t.contractId || '')}</div>` : ''}
      ${area('Notiz', 'note', t.note)}`,
    onMount: (form) => {
      const el = form.elements;
      let kind = t.type === 'income' ? 'income' : 'expense';
      const setCats = (k, id) => { kind = k; form.querySelector('[data-cats]').innerHTML = catChips(k, id); const c = form.querySelector('.cat.on'); if (c) showChip(c); };
      const sync = () => {
        const type = el.type.value;
        form.querySelectorAll('[data-for]').forEach((n) => { n.hidden = !n.dataset.for.split(' ').includes(type); });
        form.querySelector('[data-lab]').textContent = type === 'income' ? 'Von wem' : 'Wo oder was';
        if (type !== kind) setCats(type, null);
        const a = S.accounts.find((x) => x.id === t.accountId), h = form.querySelector('[data-datehint]'), d = el.date.value;
        h.hidden = !(isDate(d) && a && a.type === 'bar' && (d < a.openingDate || d > today));
        if (!h.hidden) h.textContent = d > today ? 'Liegt in der Zukunft und zählt erst ab diesem Tag.' : `Liegt vor deinem ersten Eintrag vom ${dateLong(a.openingDate)}. Zählt in den Analysen, dein Bargeld bleibt gleich.`;
      };
      sync();
      form.addEventListener('change', (e) => { if (e.target.name) touched.add(e.target.name); sync(); });
      form.addEventListener('input', (e) => { if (e.target.name) touched.add(e.target.name); });
      const link = () => { if (el.contractId && !touched.has('contractId') && isNew) { const c = matchContract(S, { type: el.type.value, merchant: el.merchant.value, amount: parseAmount(el.amount.value) || 0, date: el.date.value }); el.contractId.value = c ? c.id : ''; } };
      const setCat = (id) => { const r = form.querySelector(`input[name=categoryId][value="${CSS.escape(id)}"]`); if (!r) return; r.checked = true; form.querySelectorAll('.cat').forEach((n) => n.classList.toggle('on', n.contains(r))); showChip(r.closest('.cat'), true); };
      form.addEventListener('focusout', (e) => {
        if (e.target.name === 'merchant' && isNew && !touched.has('categoryId') && el.merchant.value) {
          const r = parseEntry('1 ' + el.merchant.value, { today, accounts: [], categories: S.categories, history });
          if (r.found.category && r.type === el.type.value) setCat(r.categoryId);
        }
        if (['merchant', 'amount', 'date'].includes(e.target.name)) link();
      });
    },
    onSubmit: async (form) => {
      const type = form.elements.type.value, o = { type, amount: amount(form, 'amount'), date: val(form, 'date'), accountId: t.accountId, toAccountId: null, note: val(form, 'note'), merchant: val(form, 'merchant'), categoryId: form.elements.categoryId?.value || (type === 'income' ? 'einnahme' : 'sonstiges'), contractId: type === 'expense' ? val(form, 'contractId') || null : null };
      if (!isDate(o.date)) bad(form, 'date', 'Wähle ein Datum.');
      if (!catOf(S, o.categoryId)) o.categoryId = S.categories.find((c) => c.kind === type)?.id;
      await commitTx(o, t0);
    },
  });
}

/* Eintrag speichern, Vertrag mitführen, danach zeigen, was noch da ist */
export async function commitTx(o, t0 = null, source = 'manual') {
  const today = todayISO(), type = o.type, t = t0 ? { ...t0, ...o, updatedAt: Date.now() } : newTx({ ...o, source });
  const ops = [], msgs = [];
  const c = t.contractId && t.contractId !== t0?.contractId ? S.contracts.find((x) => x.id === t.contractId) : null;
  if (c?.nextPayment && Math.abs(daysBetween(c.nextPayment, t.date)) <= matchWindow(c.interval)) ops.push(put('contracts', paid(c)));
  if (c) msgs.push(`${c.provider} ist damit bezahlt`);
  ops.push(put('transactions', t));
  const before = budgetLevels(today);
  await commit(ops);
  const b = budgetLevels(today).find((x) => x.level > (before.find((y) => y.id === x.id)?.level || 0));
  if (b) msgs.unshift(b.level === 2 ? `${b.name} überschritten` : `${b.name} zu ${Math.floor(b.ratio * 100)} % verbraucht`);
  if (t0) { toast(['Geändert', ...msgs].join('. ')); return t; }
  const v = eur(t.amount, { show: !S.settings.hideAmounts }), name = t.merchant || catOf(S, t.categoryId)?.name || '', a = afterBuy(S, today);
  const what = type === 'income' ? `${v} dazu${name ? ` (${name})` : ''}` : `${v}${name ? ` für ${name}` : ''} abgezogen`;
  if (a.extra) msgs.push(a.extra);
  ripple();
  island({ title: a.text, text: [what, ...msgs].join('. '), ratio: a.p.list.length ? a.ratio : null, icon: b?.level === 2 ? 'triangle-alert' : type === 'income' ? 'arrow-down-left' : 'check', level: b?.level === 2 ? 'alert' : a.level, action: { label: 'Rückgängig', run: () => undo(ops, c) } });
  return t;
}
/* Vertrag nach einer Zahlung: nächster Termin, oder fertig bei einmaligen und letzten Zahlungen */
export function paid(c, today = todayISO(), skipped = false) {
  const nd = nextDate(c.nextPayment, c.interval, c.anchorDay), end = !nd || (c.lastOn && nd > c.lastOn);
  return { ...c, nextPayment: end ? null : nd, updatedAt: Date.now(), ...(end ? { status: 'abgelaufen', history: [...(c.history || []), { date: today, text: skipped ? 'Letzter Termin übersprungen' : INTERVALS[c.interval].once ? 'Einmalige Rechnung bezahlt' : 'Letzte Zahlung erledigt' }] } : {}) };
}
function undo(ops, c) {
  commit([...ops.filter((o) => o.store !== 'contracts').map((o) => del(o.store, o.put.id)), ...(c ? [put('contracts', c)] : [])]).then(() => { hideIsland(); toast('Zurückgenommen'); }).catch(fail);
}
function budgetLevels(today) {
  return S.budgets.map((b) => {
    const v = sum(S.transactions.filter((t) => t.type === 'expense' && t.date.startsWith(today.slice(0, 7)) && t.date <= today && (b.id === 'total' || t.categoryId === b.id)), (t) => t.amount);
    return { id: b.id, name: b.id === 'total' ? 'Monatsbudget' : `Budget ${catOf(S, b.id)?.name || ''}`, ratio: v / b.amount, level: v > b.amount ? 2 : v >= b.amount * 0.8 ? 1 : 0 };
  });
}
export async function deleteTx(t) {
  await commit([del('transactions', t.id)]);
  toast('Eintrag gelöscht', { label: 'Rückgängig', run: () => commit([put('transactions', t)]).catch(fail) });
}

/* ---------- Regelmäßiges Geld ---------- */

export function incomeForm(r0) {
  if (!r0 && needCash()) return;
  const today = todayISO(), r = r0 || { type: 'income', amount: null, merchant: '', categoryId: 'gehalt', accountId: cash().id, toAccountId: null, interval: 'monthly', nextDate: '', endDate: null, auto: false, active: true };
  sheet({
    title: r0 ? 'Regelmäßiges Geld' : 'Was kommt regelmäßig?', primary: 'Speichern',
    danger: r0 ? { label: icon('trash-2') + 'Löschen', run: async () => { await commit([del('recurring', r0.id)]); toast('Gelöscht', { label: 'Rückgängig', run: () => commit([put('recurring', r0)]).catch(fail) }); } } : null,
    body: `${money('Betrag', 'amount', r.amount, { big: true })}${text('Von wem oder was', 'merchant', r.merchant, { ph: 'Zum Beispiel Gehalt oder Taschengeld' })}
      <div class="two"><div>${select('Wie oft', 'interval', ivRepeat, r.interval)}</div><div>${date('Nächstes Mal', 'nextDate', r.nextDate)}</div></div><p class="fine" data-back hidden></p>
      <div class="f"><span class="f-l">Kategorie</span>${catChips('income', r.categoryId)}</div>
      ${toggle('Von selbst zum Bargeld zählen', 'auto', r.auto, 'Aus: Finanzos fragt dich an dem Tag, ob das Geld da ist.')}${r0 ? toggle('Aktiv', 'active', r.active) : ''}`,
    onMount: (form) => { const sync = () => backfill(form, 'nextDate', on(form, 'auto')); sync(); form.addEventListener('change', sync); },
    onSubmit: async (form) => {
      const a = amount(form, 'amount'), nd = val(form, 'nextDate');
      if (!val(form, 'merchant')) bad(form, 'merchant', 'Woher kommt das Geld?');
      if (!isDate(nd)) bad(form, 'nextDate', 'Wann kommt es das nächste Mal?');
      await commit([put('recurring', record({ ...r0, type: 'income', amount: a, merchant: val(form, 'merchant'), categoryId: form.elements.categoryId?.value || 'einnahme', accountId: cash().id, toAccountId: null, interval: val(form, 'interval'), nextDate: nd, anchorDay: r0 && r0.nextDate === nd ? r0.anchorDay : +nd.slice(8), endDate: r.endDate || null, auto: on(form, 'auto'), active: r0 ? on(form, 'active') : true }))]);
      toast('Gespeichert'); window.dispatchEvent(new Event('finanzos:due'));
    },
  });
}

/* Zeigt an, wie viele zurückliegende Zahlungen beim Speichern eingetragen würden */
function backfill(form, name, auto) {
  const p = form.querySelector('[data-back]'), d = val(form, name), today = todayISO();
  if (!p) return;
  let n = 0; for (let x = d; isDate(x) && x <= today && n < 400; n++) x = nextDate(x, val(form, 'interval'), +d.slice(8));
  p.hidden = !(auto && n);
  p.textContent = `Beim Speichern ${n === 1 ? 'wird 1 bereits fällige Zahlung' : `werden ${n} bereits fällige Zahlungen`} eingetragen. Soll das nicht passieren, wähle den nächsten Termin in der Zukunft.`;
}

/* Korrekturen und frühere Umbuchungen: nur Betrag, Datum, Notiz */
function plainEdit(t) {
  const adj = t.type === 'adjust';
  sheet({
    title: adj ? 'Korrektur bearbeiten' : 'Übertrag bearbeiten', primary: 'Änderungen speichern', danger: { label: icon('trash-2') + 'Löschen', run: () => deleteTx(t) },
    body: `<p class="fine">${adj ? 'Eine Korrektur ändert nur dein Bargeld, nicht deine Einnahmen und Ausgaben.' : 'Geld, das von einem früheren Konto kam oder dorthin ging. Zählt nicht als Einnahme oder Ausgabe.'}</p>${money(adj ? 'Änderung' : 'Betrag', 'amount', t.amount, { big: true, sign: adj })}${date('Datum', 'date', t.date)}${area('Notiz', 'note', t.note)}`,
    onSubmit: async (form) => { const v = adj ? signed(form, 'amount') : amount(form, 'amount'); if (!v) bad(form, 'amount', 'Gib eine Änderung ungleich 0 ein oder lösche den Eintrag.'); if (!isDate(val(form, 'date'))) bad(form, 'date', 'Wähle ein Datum.'); await commit([put('transactions', { ...t, amount: v, date: val(form, 'date'), note: val(form, 'note'), updatedAt: Date.now() })]); toast('Geändert'); },
  });
}

/* ---------- Vertrag ---------- */

const hist = (c, text) => [...(c.history || []), { date: todayISO(), text }];

export function contractForm(c0, sug) {
  if (!c0 && needCash()) return;
  const today = todayISO(), bar = cash();
  const c = c0 || { provider: sug?.name || '', amount: sug?.amount ?? null, interval: sug?.interval || 'monthly', nextPayment: sug?.next || '', payMethod: '', accountId: bar.id, categoryId: sug?.categoryId || 'abos', noticeValue: null, noticeUnit: 'months', termEnd: null, cancelBy: null, lastOn: null, autoBook: false, note: '', status: 'aktiv' };
  sheet({
    title: c0 ? 'Vertrag bearbeiten' : sug ? 'Als Vertrag übernehmen' : 'Neuer Vertrag', primary: c0 ? 'Änderungen speichern' : 'Vertrag speichern',
    body: `${text('Name', 'provider', c.provider, { ph: 'Zum Beispiel Netflix oder Miete', max: 60 })}${money('Betrag', 'amount', c.amount, { big: true })}
      <div class="two"><div>${select('Wie oft', 'interval', ivItems, c.interval)}</div><div>${date('Nächste Zahlung', 'nextPayment', c.nextPayment)}</div></div><p class="fine" data-back hidden></p><p class="fine" data-year></p>
      ${toggle('Bezahle ich mit meinem Bargeld', 'cash', c.accountId !== EXTERN, 'Aus: zählt bei den Gesamtkosten mit, wird aber nicht vom Bargeld abgezogen.')}
      <div class="f"><span class="f-l">Kategorie</span>${catChips('expense', c.categoryId)}</div>
      <details class="opt"${c.termEnd || c.noticeValue || c.cancelBy || c.lastOn || c.autoBook ? ' open' : ''}><summary>Laufzeit, Raten, Kündigung</summary>
        ${date('Letzte Zahlung am', 'lastOn', c.lastOn, 'Für Ratenzahlungen. Danach ist der Vertrag erledigt.')}
        ${date('Laufzeit bis', 'termEnd', c.termEnd, 'Ende der Mindestlaufzeit oder nächste Verlängerung.')}
        <div class="two"><div>${f('Kündigungsfrist', `<input class="input" name="noticeValue" inputmode="numeric" value="${c.noticeValue ?? ''}" placeholder="1" maxlength="3">`)}</div><div>${select('Einheit', 'noticeUnit', [['days', 'Tage'], ['weeks', 'Wochen'], ['months', 'Monate']], c.noticeUnit || 'months')}</div></div>
        ${date('Kündigen bis', 'cancelBy', c.cancelBy, 'Leer lassen, dann rechnet Finanzos es aus Laufzeit und Frist aus.')}<p class="fine" data-by></p>
        ${toggle('Von selbst als bezahlt eintragen', 'autoBook', c.autoBook, 'Aus: Du tippst auf „Bezahlt“, erst dann wird abgezogen.')}</details>
      ${area('Notiz', 'note', c.note)}`,
    onMount: (form) => {
      const sync = () => {
        const a = parseAmount(val(form, 'amount')), y = form.querySelector('[data-year]'), iv = val(form, 'interval'), hasDate = isDate(val(form, 'nextPayment'));
        y.textContent = [a > 0 && !INTERVALS[iv].once ? `Das sind ${eur(yearlyOf(a, iv), { show: true })} im Jahr.` : '', hasDate ? '' : 'Ohne Datum kann ich dich nicht erinnern.'].filter(Boolean).join(' ');
        backfill(form, 'nextPayment', on(form, 'autoBook'));
        const by = cancelBy({ termEnd: val(form, 'termEnd') || null, cancelBy: val(form, 'cancelBy') || null, noticeValue: +val(form, 'noticeValue') || 0, noticeUnit: val(form, 'noticeUnit') });
        form.querySelector('[data-by]').textContent = by ? `Spätestens kündigen am ${dateLong(by)}.` : '';
      };
      sync(); form.addEventListener('input', sync); form.addEventListener('change', sync);
    },
    onSubmit: async (form) => {
      const provider = val(form, 'provider'); if (!provider) bad(form, 'provider', 'Wie heißt der Vertrag?');
      const a = amount(form, 'amount'), np = val(form, 'nextPayment') || null, interval = val(form, 'interval'), last = val(form, 'lastOn') || null;
      if (np && !isDate(np)) bad(form, 'nextPayment', 'Wann musst du das nächste Mal bezahlen?');
      if (!np && INTERVALS[interval].once) bad(form, 'nextPayment', 'Bis wann musst du das bezahlen?');
      if (last && np && last < np) bad(form, 'lastOn', 'Die letzte Zahlung liegt vor der nächsten.');
      const nv = val(form, 'noticeValue'); if (nv && !/^\d+$/.test(nv)) bad(form, 'noticeValue', 'Gib eine ganze Zahl ein.');
      if (!c0 && S.contracts.some((x) => sameName(x.provider, provider) && x.amount === a && contractRuns(x, today)) && !(await confirmSheet({ title: 'Schon vorhanden?', text: `„${provider}“ mit diesem Betrag gibt es schon. Trotzdem noch einmal anlegen?`, ok: 'Trotzdem anlegen', danger: false }))) return false;
      const o = { provider, amount: a, interval, nextPayment: np, anchorDay: !np ? null : c0 && c0.nextPayment === np && c0.interval === interval ? c0.anchorDay : +np.slice(8), accountId: on(form, 'cash') ? cash().id : EXTERN, categoryId: form.elements.categoryId?.value || 'abos', autoBook: on(form, 'autoBook'), termEnd: val(form, 'termEnd') || null, noticeValue: nv ? +nv : null, noticeUnit: val(form, 'noticeUnit'), cancelBy: val(form, 'cancelBy') || null, lastOn: last, note: val(form, 'note') };
      let h = c0?.history || [{ date: today, text: sug ? `Aus ${plural(sug.count, 'Eintrag', 'Einträgen')} erkannt und bestätigt` : 'Vertrag angelegt' }];
      if (c0 && (c0.amount !== a || c0.interval !== interval)) h = [...h, { date: today, text: `Betrag geändert: ${eur(c0.amount, { show: true })} ${INTERVALS[c0.interval].per} auf ${eur(a, { show: true })} ${INTERVALS[interval].per}` }];
      if (c0 && cancelBy(c0) !== cancelBy({ ...c0, ...o })) h = [...h, { date: today, text: 'Laufzeit oder Kündigungsfrist geändert' }];
      const nc = record({ usage: null, cancelledOn: null, endsOn: null, status: 'aktiv', payMethod: '', ...c0, ...o, history: h });
      const ops = [put('contracts', nc)];
      if (sug) for (const t of S.transactions) if (sug.txIds.includes(t.id)) ops.push(put('transactions', { ...t, contractId: nc.id, updatedAt: Date.now() }));
      await commit(ops); toast(c0 ? 'Vertrag geändert' : `${provider} gespeichert`); window.dispatchEvent(new Event('finanzos:due'));
    },
  });
}

export function statusForm(c) {
  const today = todayISO(), guess = c.termEnd && c.termEnd >= today ? c.termEnd : '';
  sheet({
    title: 'Status ändern', primary: 'Status speichern',
    body: `<div class="f pick" role="radiogroup" aria-label="Status">${Object.entries(CONTRACT_STATUS).map(([k, v]) => `<label class="${k === c.status ? 'on' : ''}"><input type="radio" name="status" value="${k}"${k === c.status ? ' checked' : ''}><span><b>${v.name}</b><small>${{ aktiv: 'Läuft und wird bezahlt.', vorgemerkt: 'Du willst kündigen oder hast gekündigt, aber noch keine Bestätigung.', gekuendigt: 'Die Kündigung ist vom Anbieter bestätigt.', abgelaufen: 'Der Vertrag ist beendet, es fallen keine Kosten mehr an.', unbekannt: 'Du weißt gerade nicht, ob er noch läuft.' }[k]}</small></span></label>`).join('')}</div>
      <div data-gek hidden><div class="f"><label class="check"><input type="checkbox" name="proof"${c.status === 'gekuendigt' ? ' checked' : ''}><span>Mir liegt eine Kündigungsbestätigung des Anbieters vor.</span></label></div>
        <div class="two"><div>${date('Bestätigt am', 'cancelledOn', c.cancelledOn || today)}</div><div>${date('Vertrag endet am', 'endsOn', c.endsOn || guess)}</div></div><p class="fine">Bis zum Vertragsende laufen die Zahlungen weiter.</p></div>`,
    onMount: (form) => { const sync = () => { form.querySelector('[data-gek]').hidden = form.elements.status.value !== 'gekuendigt'; }; sync(); form.addEventListener('change', sync); },
    onSubmit: async (form) => {
      const s = form.elements.status.value, o = { status: s };
      if (s === 'gekuendigt') {
        if (!on(form, 'proof')) bad(form, 'proof', 'Ohne Bestätigung gilt der Vertrag nicht als gekündigt. Wähle solange „Kündigung vorgemerkt“.');
        o.cancelledOn = val(form, 'cancelledOn'); o.endsOn = val(form, 'endsOn');
        if (!isDate(o.cancelledOn)) bad(form, 'cancelledOn', 'Wann kam die Bestätigung?');
        if (!isDate(o.endsOn)) bad(form, 'endsOn', 'Das Enddatum steht in der Bestätigung.');
      } else if (s === 'aktiv' || s === 'vorgemerkt' || s === 'unbekannt') { o.cancelledOn = null; o.endsOn = null; }
      if (s === c.status && (o.endsOn ?? null) === (c.endsOn ?? null) && (o.cancelledOn ?? null) === (c.cancelledOn ?? null)) return;
      const back = c.status === 'abgelaufen' && s !== 'abgelaufen' && c.nextPayment && c.nextPayment < today;
      if (back && !INTERVALS[c.interval].once) { let n = c.nextPayment; while (n < today) n = nextDate(n, c.interval, c.anchorDay); o.nextPayment = n; }
      const h = s === 'gekuendigt' ? `Kündigung bestätigt am ${dateLong(o.cancelledOn)}, Vertragsende ${dateLong(o.endsOn)}` : `Status: ${CONTRACT_STATUS[s].name}`;
      await commit([put('contracts', { ...c, ...o, history: hist(c, h), updatedAt: Date.now() })]); toast(`${c.provider}: ${CONTRACT_STATUS[s].name}`); window.dispatchEvent(new Event('finanzos:due'));
    },
  });
}

/* ---------- Budget ---------- */

export function budgetForm(id, isNew) {
  const today = todayISO(), b0 = S.budgets.find((b) => b.id === id), free = [['total', 'Monat gesamt'], ...S.categories.filter((c) => c.kind === 'expense' && !c.archived).map((c) => [c.id, c.name])].filter(([k]) => k === id || !S.budgets.some((b) => b.id === k));
  if (!free.length) return toast('Für alle Kategorien gibt es schon ein Budget.');
  const cur = id || free[0][0];
  sheet({
    title: b0 && !isNew ? 'Budget bearbeiten' : 'Neues Budget', primary: 'Budget speichern',
    danger: b0 ? { label: icon('trash-2') + 'Löschen', run: async () => { await commit([del('budgets', b0.id)]); toast('Budget gelöscht', { label: 'Rückgängig', run: () => commit([put('budgets', b0)]).catch(fail) }); } } : null,
    body: `${b0 ? `<p><b>${esc(b0.id === 'total' ? 'Monat gesamt' : catOf(S, b0.id)?.name || '')}</b></p>` : select('Wofür?', 'id', free, cur)}${money('Limit pro Monat', 'amount', b0?.amount ?? null, { big: true })}<p class="fine" data-sug></p>`,
    onMount: (form) => {
      const sync = () => { const v = budgetSuggestion(S, b0?.id || form.elements.id.value, today), p = form.querySelector('[data-sug]'); p.textContent = v ? `Zuletzt im Schnitt rund ${eur(v, { round: true, show: true })} im Monat.` : ''; };
      sync(); form.elements.id?.addEventListener('change', sync);
    },
    onSubmit: async (form) => { await commit([put('budgets', { id: b0?.id || val(form, 'id'), amount: amount(form, 'amount'), updatedAt: Date.now() })]); toast('Budget gespeichert'); },
  });
}

/* ---------- Sparziel ---------- */

export function goalForm(g0) {
  const today = todayISO(), g = g0 || { name: '', target: null, date: null, monthly: null };
  sheet({
    title: g0 ? 'Sparziel bearbeiten' : 'Neues Sparziel', primary: 'Sparziel speichern',
    danger: g0 ? { label: icon('trash-2') + 'Löschen', run: async () => { if (!(await confirmSheet({ title: `${g0.name} löschen?`, text: 'Das Ziel und seine Einzahlungsliste werden entfernt. Dein Bargeld bleibt gleich.', ok: 'Löschen' }))) return false; await commit([del('goals', g0.id)]); location.hash = '#/ziele'; toast('Sparziel gelöscht'); } } : null,
    body: `${text('Name', 'name', g.name, { ph: 'Zum Beispiel Urlaub oder Notgroschen', max: 40 })}${money('Zielbetrag', 'target', g.target, { big: true })}
      ${g0 ? '' : money('Schon gespart (optional)', 'start', null, { cls: 'start' })}
      ${date('Wunschtermin (optional)', 'date', g.date)}${money('Geplante Rate pro Monat (optional)', 'monthly', g.monthly)}`,
    onSubmit: async (form) => {
      const name = val(form, 'name'); if (!name) bad(form, 'name', 'Gib deinem Ziel einen Namen.');
      const target = amount(form, 'target'), d = val(form, 'date'), mo = val(form, 'monthly'), st = form.elements.start ? val(form, 'start') : '';
      if (d && d <= today && d !== g0?.date) bad(form, 'date', 'Der Wunschtermin muss in der Zukunft liegen.');
      const deposits = g0?.deposits || (st ? [{ id: uid(), date: today, amount: amount(form, 'start') }] : []);
      await commit([put('goals', record({ ...g0, name, target, date: d || null, monthly: mo ? amount(form, 'monthly') : null, accountId: null, deposits }))]); toast('Sparziel gespeichert');
    },
  });
}

export function depositForm(g, dir, d0) {
  const today = todayISO(), out = d0 ? d0.amount < 0 : dir < 0;
  const save = (deposits) => commit([put('goals', { ...g, deposits, updatedAt: Date.now() })]);
  sheet({
    title: d0 ? 'Eintrag bearbeiten' : out ? 'Entnehmen' : 'Einzahlen', primary: 'Speichern',
    danger: d0 ? { label: icon('trash-2') + 'Löschen', run: async () => { await save(g.deposits.filter((x) => x.id !== d0.id)); toast('Eintrag gelöscht'); } } : null,
    body: `${money(out ? 'Entnommener Betrag' : 'Betrag', 'amount', d0 ? Math.abs(d0.amount) : g.monthly && !out ? g.monthly : null, { big: true })}${date('Datum', 'date', d0?.date || today)}`,
    onSubmit: async (form) => {
      const a = amount(form, 'amount') * (out ? -1 : 1), d = val(form, 'date'); if (!isDate(d)) bad(form, 'date', 'Wähle ein Datum.'); if (d > today) bad(form, 'date', 'Das Datum liegt in der Zukunft.');
      const rest = (g.deposits || []).filter((x) => x.id !== d0?.id);
      if (sum(rest, (x) => x.amount) + a < 0) bad(form, 'amount', `So viel ist nicht gespart. Vorhanden: ${eur(sum(rest, (x) => x.amount), { show: true })}.`);
      const was = sum(g.deposits || [], (x) => x.amount), is = sum(rest, (x) => x.amount) + a;
      await save([...rest, { id: d0?.id || uid(), date: d, amount: a }]);
      if (was < g.target && is >= g.target) { setTimeout(() => burst(), 260); island({ title: 'Ziel erreicht!', text: `${g.name} ist voll finanziert.`, ratio: 1, icon: 'target' }); } else toast(out ? 'Entnahme gespeichert' : 'Einzahlung gespeichert');
    },
  });
}

/* ---------- Kategorie ---------- */

export function categoryForm(c0) {
  const c = c0 || { name: '', icon: 'tag', kind: 'expense', fixed: false, keywords: [] };
  const n = c0 ? S.transactions.filter((t) => t.categoryId === c0.id).length : 0, core = c0 && (c0.id === 'sonstiges' || c0.id === 'einnahme');
  const remove = async () => {
    const others = S.categories.filter((x) => x.kind === c0.kind && x.id !== c0.id && !x.archived), fallback = c0.kind === 'income' ? 'einnahme' : 'sonstiges';
    return new Promise((res) => sheet({
      title: `${c0.name} löschen?`, primary: 'Löschen', cls: 'ask-danger',
      body: n ? `<p>${plural(n, 'Eintrag verwendet', 'Einträge verwenden')} diese Kategorie.</p>${select('Verschieben nach', 'to', others.map((x) => [x.id, x.name]), fallback)}` : '<p>Kein Eintrag verwendet diese Kategorie.</p>',
      onSubmit: async (form) => {
        const to = n ? val(form, 'to') : fallback, now = Date.now(), mv = (x) => ({ ...x, categoryId: to, updatedAt: now });
        await commit([del('categories', c0.id), ...S.transactions.filter((t) => t.categoryId === c0.id).map((t) => put('transactions', mv(t))), ...S.contracts.filter((x) => x.categoryId === c0.id).map((x) => put('contracts', mv(x))), ...S.recurring.filter((x) => x.categoryId === c0.id).map((x) => put('recurring', mv(x))), ...(S.budgets.some((b) => b.id === c0.id) ? [del('budgets', c0.id)] : [])]);
        toast('Kategorie gelöscht');
      },
      onClose: (ok) => res(ok ? undefined : false),
    }));
  };
  sheet({
    title: c0 ? 'Kategorie bearbeiten' : 'Neue Kategorie', primary: 'Kategorie speichern', danger: c0 && !core ? { label: icon('trash-2') + 'Löschen', run: remove } : null,
    body: `${c0 ? '' : segm('kind', [['expense', 'Ausgabe'], ['income', 'Einnahme']], 'expense')}${text('Name', 'name', c.name, { max: 30 })}
      <div class="f"><span class="f-l">Symbol</span><div class="icons" role="radiogroup">${CATEGORY_ICONS.map((i) => `<label class="${i === c.icon ? 'on' : ''}"><input type="radio" name="icon" value="${i}" aria-label="${i}"${i === c.icon ? ' checked' : ''}>${icon(i)}</label>`).join('')}</div></div>
      ${text('Stichwörter für die Erkennung', 'keywords', (c.keywords || []).join(', '), { max: 400, hint: 'Durch Komma getrennt. Kommt eins davon in der Schnelleingabe vor, wird diese Kategorie gewählt.' })}
      ${c.kind === 'expense' ? toggle('Zählt zu den Fixkosten', 'fixed', c.fixed, 'Fixkosten werden in der Prognose nicht auf den Rest des Monats hochgerechnet.') : ''}`,
    onSubmit: async (form) => {
      const name = val(form, 'name'), kind = c0?.kind || form.elements.kind.value; if (!name) bad(form, 'name', 'Gib einen Namen ein.');
      if (S.categories.some((x) => x.id !== c0?.id && x.kind === kind && x.name.toLowerCase() === name.toLowerCase())) bad(form, 'name', 'Diese Kategorie gibt es schon.');
      const top = Math.max(0, ...S.categories.filter((x) => x.kind === kind && x.id !== 'sonstiges' && x.id !== 'einnahme').map((x) => x.order));
      await commit([put('categories', record({ order: top + 0.01, builtin: false, ...c0, name, kind, icon: form.elements.icon.value, keywords: val(form, 'keywords').toLowerCase().split(/[,;]/).map((x) => x.trim()).filter(Boolean), fixed: kind === 'expense' && on(form, 'fixed') }))]); toast('Kategorie gespeichert');
    },
  });
}

/* ---------- Filter ---------- */

export function filterForm(F, apply) {
  sheet({
    title: 'Filter', primary: 'Anwenden',
    body: `${select('Kategorie', 'category', [['', 'Alle Kategorien'], ...S.categories.map((c) => [c.id, c.name])], F.category)}
      <div class="two"><div>${date('Von', 'from', F.from)}</div><div>${date('Bis', 'to', F.to)}</div></div>
      <div class="two"><div>${money('Betrag ab', 'min', F.min)}</div><div>${money('Betrag bis', 'max', F.max)}</div></div>`,
    onSubmit: (form) => {
      const from = val(form, 'from'), to = val(form, 'to'), num = (n) => { const s = val(form, n); if (!s) return null; const v = parseAmount(s); if (v == null) bad(form, n, 'Diesen Betrag kann ich nicht lesen.'); return Math.abs(v); };
      if (from && to && from > to) bad(form, 'to', '„Bis“ liegt vor „Von“.');
      apply({ category: val(form, 'category'), from, to, min: num('min'), max: num('max') });
    },
  });
}

/* Rechnung bezahlen, Geldeingang bestätigen oder Termin überspringen */
export async function resolveDue(kind, id, book, how = null) {
  const today = todayISO(), store = kind === 'contract' ? 'contracts' : 'recurring', x = S[store].find((r) => r.id === id);
  if (!x) return;
  if (kind === 'contract') {
    if (!x.nextPayment) return;
    const bar = cash(), have = bar ? balanceAt(S, bar, today) : 0;
    /* Reicht das Bargeld nicht, zuerst fragen, womit bezahlt wurde */
    if (book && !how && x.accountId === bar?.id && have < x.amount) return void sheet({
      title: `${x.provider} bezahlt?`, primary: 'Eintragen',
      body: `<p>In bar hast du ${eur(have, { show: true })}, die Rechnung kostet ${eur(x.amount, { show: true })}.</p><div class="f pick" role="radiogroup"><label class="on"><input type="radio" name="how" value="${EXTERN}" checked><span><b>Anders bezahlt</b><small>Zum Beispiel vom Konto. Dein Bargeld bleibt gleich.</small></span></label><label><input type="radio" name="how" value="bar"><span><b>Doch vom Bargeld</b><small>Dein Bargeld steht danach im Minus, bis du es zählst.</small></span></label></div>`,
      onSubmit: async (form) => { await resolveDue(kind, id, true, form.elements.how.value); },
    });
    const c = paid(x, today, !book), ops = [put('contracts', c)]; let t = null;
    if (book) { t = newTx({ amount: x.amount, date: today, accountId: how === EXTERN ? EXTERN : x.accountId, merchant: x.provider, categoryId: x.categoryId, contractId: id }); ops.push(put('transactions', t)); }
    await commit(ops);
    const back = { label: 'Rückgängig', run: () => commit([put('contracts', x), ...(t ? [del('transactions', t.id)] : [])]).then(() => { hideIsland(); toast('Zurückgenommen'); }).catch(fail) };
    if (!book) return void toast(c.nextPayment ? `Übersprungen, nächstes Mal am ${dateLong(c.nextPayment)}` : 'Übersprungen und erledigt', back);
    const a = afterBuy(S, today); ripple();
    return void island({ title: `${x.provider} ist bezahlt`, text: [t.accountId === bar?.id ? a.text : `${eur(x.amount, { show: !S.settings.hideAmounts })} eingetragen`, c.nextPayment ? `nächstes Mal am ${dateLong(c.nextPayment)}` : 'damit erledigt'].join(', '), icon: 'check', level: 'good', ms: 5200, action: back });
  }
  const nd = nextDate(x.nextDate, x.interval, x.anchorDay), ops = [put('recurring', { ...x, nextDate: nd, active: x.endDate && nd > x.endDate ? false : x.active, updatedAt: Date.now() })];
  let t = null;
  if (book) { t = newTx({ type: 'income', amount: x.amount, date: today, accountId: x.accountId, merchant: x.merchant, categoryId: x.categoryId, recurringId: id }); ops.push(put('transactions', t)); }
  await commit(ops);
  const back = { label: 'Rückgängig', run: () => commit([put('recurring', x), ...(t ? [del('transactions', t.id)] : [])]).then(() => { hideIsland(); toast('Zurückgenommen'); }).catch(fail) };
  if (!book) return void toast(`Übersprungen, nächstes Mal am ${dateLong(nd)}`, back);
  ripple(); island({ title: afterBuy(S, today).text, text: `${eur(x.amount, { show: !S.settings.hideAmounts })} ${x.merchant} dazu`, icon: 'hand-coins', action: back });
}
export const subKey = normKey;
