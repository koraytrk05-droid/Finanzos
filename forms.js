/* Finanzos – Eingabeblätter: Buchungen, Konten, Verträge, Budgets, Ziele, Kategorien. */

import { ACCOUNT_TYPES, CATEGORY_ICONS, CONTRACT_STATUS, INTERVALS, PAY_METHODS } from './data.js';
import { balanceAt, budgetSuggestion, cancelBy, catOf, contractRuns, matchContract, matchWindow, nextDate, yearlyOf } from './engine.js';
import { afterBuy } from './coach.js';
import { burst, hideIsland, island, ripple } from './fx.js';
import { icon } from './icons.js';
import { buildHistory, parseEntry } from './parser.js';
import { commit, del, newTx, put, record, S, setting } from './store.js';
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
export const accItems = (keep) => S.accounts.filter((a) => !a.archived || a.id === keep).map((a) => [a.id, a.name]);
export const catChips = (kind, v) => `<div class="cats" data-kind="${kind}">${S.categories.filter((c) => c.kind === kind && (!c.archived || c.id === v)).map((c) => `<label class="cat${c.id === v ? ' on' : ''}"><input type="radio" name="categoryId" value="${esc(c.id)}"${c.id === v ? ' checked' : ''}>${icon(c.icon)}<span>${esc(c.name)}</span></label>`).join('')}</div>`;
const ivItems = Object.entries(INTERVALS).map(([k, v]) => [k, v.name]);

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

export const defaultAccount = () => {
  const l = S.accounts.filter((a) => !a.archived);
  return l.find((a) => a.id === S.settings.defaultAccount) || l.find((a) => a.type === 'giro') || l[0];
};
export function needAccount() {
  if (S.accounts.some((a) => !a.archived)) return false;
  toast('Leg zuerst ein Konto an, damit Buchungen einen Platz haben.');
  accountForm();
  return true;
}

/* ---------- Buchung ---------- */

/* Vollständiges Formular: Bearbeiten und seltene Angaben. Für den schnellen Eintrag gibt es buy.js. */
export function txForm(t0, preset = {}) {
  if (!t0 && needAccount()) return;
  if (t0?.type === 'adjust') return adjustEdit(t0);
  const today = todayISO(), isNew = !t0, def = defaultAccount();
  const t = t0 || { type: 'expense', amount: null, date: today, accountId: def.id, toAccountId: null, merchant: '', categoryId: null, note: '', contractId: null, ...preset };
  const others = S.accounts.filter((a) => !a.archived);
  if (isNew && t.type === 'transfer' && !t.toAccountId) t.toAccountId = others.find((a) => a.id !== t.accountId)?.id;
  const runs = S.contracts.filter((c) => contractRuns(c, t.date) || c.id === t.contractId);
  const history = buildHistory(S.transactions), touched = new Set(Object.keys(preset));
  const names = [...new Set([...S.transactions].sort((a, b) => b.date.localeCompare(a.date)).map((x) => x.merchant).filter(Boolean))].slice(0, 60);

  sheet({
    title: isNew ? 'Buchung mit allen Angaben' : 'Buchung bearbeiten', cls: 'tx',
    primary: isNew ? 'Buchung speichern' : 'Änderungen speichern',
    danger: isNew ? null : { label: icon('trash-2') + 'Löschen', run: () => deleteTx(t0) },
    body: `${segm('type', [['expense', 'Ausgabe'], ['income', 'Einnahme'], ['transfer', 'Umbuchung']], t.type)}
      ${money('Betrag', 'amount', t.amount, { big: true })}
      <div data-for="expense income">${text('<span data-lab>Händler</span>', 'merchant', t.merchant, { list: 'names', ph: 'Zum Beispiel REWE' })}<datalist id="names">${names.map((n) => `<option value="${esc(n)}">`).join('')}</datalist></div>
      <div class="f" data-for="expense income"><span class="f-l">Kategorie</span><div data-cats>${catChips(t.type === 'income' ? 'income' : 'expense', t.categoryId)}</div></div>
      <div class="two"><div>${select('<span data-acc>Konto</span>', 'accountId', accItems(t.accountId), t.accountId)}</div><div data-for="transfer">${select('Auf Konto', 'toAccountId', accItems(t.toAccountId), t.toAccountId || others.find((a) => a.id !== t.accountId)?.id)}</div></div>
      ${date('Datum', 'date', t.date)}<p class="fine" data-datehint hidden></p>
      ${isNew ? `${toggle('Wiederholt sich regelmäßig', 'repeat', false)}<div data-repeat hidden>${select('Rhythmus', 'interval', ivItems, 'monthly', 'Ab dem nächsten Termin trägt Finanzos die Buchung automatisch ein.')}</div>` : ''}
      ${runs.length ? `<div data-for="expense">${select('Gehört zu Vertrag', 'contractId', [['', 'Kein Vertrag'], ...runs.map((c) => [c.id, c.provider])], t.contractId || '')}</div>` : ''}
      ${area('Notiz', 'note', t.note)}`,
    onMount: (form) => {
      const el = form.elements;
      let kind = t.type === 'income' ? 'income' : 'expense';
      const setCats = (k, id) => { kind = k; form.querySelector('[data-cats]').innerHTML = catChips(k, id); const c = form.querySelector('.cat.on'); if (c) showChip(c); };
      const sync = () => {
        const type = el.type.value;
        form.querySelectorAll('[data-for]').forEach((n) => { n.hidden = !n.dataset.for.split(' ').includes(type); });
        form.querySelector('[data-lab]').textContent = type === 'income' ? 'Von wem' : 'Händler';
        form.querySelector('[data-acc]').textContent = type === 'transfer' ? 'Von Konto' : 'Konto';
        if (type !== 'transfer' && type !== kind) setCats(type, null);
        const a = S.accounts.find((x) => x.id === el.accountId.value), h = form.querySelector('[data-datehint]'), d = el.date.value;
        h.hidden = !(isDate(d) && a && (d < a.openingDate || d > today));
        if (!h.hidden) h.textContent = d > today ? 'Liegt in der Zukunft: zählt erst ab diesem Tag und erscheint bis dahin unter „Anstehende Zahlungen“.' : `Liegt vor dem Startstand von ${a.name} (${dateLong(a.openingDate)}). Die Buchung zählt in Auswertungen, der Kontostand bleibt gleich.`;
        if (el.repeat) form.querySelector('[data-repeat]').hidden = !el.repeat.checked;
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
    onSubmit: (form) => saveTx(form, t0),
  });
}

async function saveTx(form, t0) {
  const type = form.elements.type.value, today = todayISO();
  const o = { type, amount: amount(form, 'amount'), date: val(form, 'date'), accountId: val(form, 'accountId'), note: val(form, 'note') };
  if (!isDate(o.date)) bad(form, 'date', 'Wähle ein Datum.');
  if (!o.accountId) bad(form, 'accountId', 'Wähle ein Konto.');
  if (type === 'transfer') {
    o.toAccountId = val(form, 'toAccountId');
    if (!o.toAccountId || o.toAccountId === o.accountId) bad(form, 'toAccountId', 'Wähle zwei verschiedene Konten.');
    Object.assign(o, { merchant: '', categoryId: null, contractId: null });
  } else {
    o.toAccountId = null;
    o.merchant = val(form, 'merchant');
    o.categoryId = form.elements.categoryId?.value || (type === 'income' ? 'einnahme' : 'sonstiges');
    if (!catOf(S, o.categoryId)) o.categoryId = S.categories.find((c) => c.kind === type)?.id;
    o.contractId = type === 'expense' ? val(form, 'contractId') || null : null;
  }
  await commitTx(o, t0, form.elements.repeat?.checked ? val(form, 'interval') : null);
}

/* Buchung speichern, Vertrag und Wiederholung mitführen, danach zeigen, was noch übrig ist */
export async function commitTx(o, t0 = null, interval = null, source = 'manual') {
  const today = todayISO(), type = o.type, t = t0 ? { ...t0, ...o, updatedAt: Date.now() } : newTx({ ...o, source });
  const ops = [], msgs = [];
  if (!t0 && interval) {
    const anchorDay = +o.date.slice(8);
    const r = record({ type, amount: o.amount, merchant: o.merchant || (type === 'transfer' ? 'Umbuchung' : catOf(S, o.categoryId)?.name || ''), categoryId: o.categoryId, accountId: o.accountId, toAccountId: o.toAccountId, interval, nextDate: nextDate(o.date, interval, anchorDay), anchorDay, endDate: null, active: true, auto: true });
    t.recurringId = r.id; ops.push(put('recurring', r)); msgs.push(`Nächste am ${dateLong(r.nextDate)}`);
  }
  const c = t.contractId && t.contractId !== t0?.contractId ? S.contracts.find((x) => x.id === t.contractId) : null;
  if (c?.nextPayment && Math.abs(daysBetween(c.nextPayment, t.date)) <= matchWindow(c.interval)) ops.push(put('contracts', { ...c, nextPayment: nextDate(c.nextPayment, c.interval, c.anchorDay), updatedAt: Date.now() }));
  if (c) msgs.push(`Mit ${c.provider} verknüpft`);
  ops.push(put('transactions', t));
  const before = budgetLevels(today);
  await commit(ops);
  const b = budgetLevels(today).find((x) => x.level > (before.find((y) => y.id === x.id)?.level || 0));
  if (b) msgs.unshift(b.level === 2 ? `${b.name} überschritten` : `${b.name} zu ${Math.floor(b.ratio * 100)} % verbraucht`);
  if (t0) { toast(['Geändert', ...msgs].join('. ')); return t; }
  const v = eur(t.amount, { show: !S.settings.hideAmounts }), name = t.merchant || catOf(S, t.categoryId)?.name || '', acc = S.accounts.find((x) => x.id === t.accountId);
  const what = type === 'transfer' ? `${v} umgebucht` : type === 'income' ? `${v} eingetragen` : `${v} ${name ? `bei ${name} ` : ''}von ${acc?.name || 'Konto'} abgezogen`;
  const daily = type === 'expense' && t.date === today && !t.contractId && !t.recurringId && !(S.settings.remindOff || []).includes('kauf') ? afterBuy(S, today) : null;
  ripple();
  island({
    title: daily && daily.text !== 'Gespeichert' ? daily.text : type === 'income' ? 'Geld ist drin' : 'Gespeichert', text: [what, ...msgs].join('. '),
    ratio: daily ? Math.max(0, daily.a.ratio) : null, icon: b?.level === 2 ? 'triangle-alert' : type === 'transfer' ? 'arrow-left-right' : type === 'income' ? 'arrow-down-left' : 'check',
    level: b?.level === 2 || daily?.a.rest < 0 ? 'alert' : daily && daily.a.ratio <= 0.2 ? 'warn' : 'good', action: { label: 'Rückgängig', run: () => undo(ops, c) },
  });
  return t;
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
  toast('Buchung gelöscht', { label: 'Rückgängig', run: () => commit([put('transactions', t)]).catch(fail) });
}

/* ---------- Wiederkehrende Buchung ---------- */

export function recForm(r0) {
  if (!r0 && needAccount()) return;
  const today = todayISO(), r = r0 || { type: 'income', amount: null, merchant: '', categoryId: null, accountId: defaultAccount().id, toAccountId: null, interval: 'monthly', nextDate: today, endDate: null, auto: true, active: true };
  sheet({
    title: r0 ? 'Wiederkehrende Buchung' : 'Wiederkehrende Buchung anlegen', primary: 'Speichern',
    danger: r0 ? { label: icon('trash-2') + 'Löschen', run: async () => { if (!(await confirmSheet({ title: 'Wiederholung löschen?', text: 'Bereits eingetragene Buchungen bleiben erhalten. Künftige werden nicht mehr eingetragen.', ok: 'Löschen' }))) return false; await commit([del('recurring', r0.id)]); toast('Wiederholung gelöscht'); } } : null,
    body: `${segm('type', [['income', 'Einnahme'], ['expense', 'Ausgabe'], ['transfer', 'Umbuchung']], r.type)}${money('Betrag', 'amount', r.amount, { big: true })}
      ${text('Bezeichnung', 'merchant', r.merchant, { ph: 'Zum Beispiel Gehalt oder Miete' })}
      <div class="f" data-for="expense income"><span class="f-l">Kategorie</span><div data-cats>${catChips(r.type === 'income' ? 'income' : 'expense', r.categoryId)}</div></div>
      <div class="two"><div>${select('<span data-acc>Konto</span>', 'accountId', accItems(r.accountId), r.accountId)}</div><div data-for="transfer">${select('Auf Konto', 'toAccountId', accItems(r.toAccountId), r.toAccountId || S.accounts.find((a) => a.id !== r.accountId && !a.archived)?.id)}</div></div>
      <div class="two"><div>${select('Rhythmus', 'interval', ivItems, r.interval)}</div><div>${date('Nächster Termin', 'nextDate', r.nextDate)}</div></div><p class="fine" data-back hidden></p>
      ${date('Endet am (optional)', 'endDate', r.endDate)}
      ${toggle('Automatisch eintragen', 'auto', r.auto, 'Aus: Finanzos fragt dich am Fälligkeitstag, ob die Zahlung erfolgt ist.')}${r0 ? toggle('Aktiv', 'active', r.active) : ''}`,
    onMount: (form) => {
      let kind = r.type === 'income' ? 'income' : 'expense';
      const sync = () => {
        const type = form.elements.type.value;
        form.querySelectorAll('[data-for]').forEach((n) => { n.hidden = !n.dataset.for.split(' ').includes(type); });
        form.querySelector('[data-acc]').textContent = type === 'transfer' ? 'Von Konto' : 'Konto';
        if (type !== 'transfer' && type !== kind) { kind = type; form.querySelector('[data-cats]').innerHTML = catChips(type, null); }
        backfill(form, 'nextDate', on(form, 'auto'));
      };
      sync(); form.addEventListener('change', sync);
      form.addEventListener('focusout', (e) => {
        if (e.target.name !== 'merchant' || form.elements.categoryId?.value) return;
        const g = parseEntry('1 ' + e.target.value, { today, accounts: [], categories: S.categories }), x = g.found?.category && form.querySelector(`input[name=categoryId][value="${CSS.escape(g.categoryId)}"]`);
        if (x) { x.checked = true; x.closest('.cat').classList.add('on'); showChip(x.closest('.cat'), true); }
      });
    },
    onSubmit: async (form) => {
      const type = form.elements.type.value, a = amount(form, 'amount'), nd = val(form, 'nextDate'), ed = val(form, 'endDate');
      if (!isDate(nd)) bad(form, 'nextDate', 'Wähle den nächsten Termin.');
      if (ed && ed < nd) bad(form, 'endDate', 'Das Ende liegt vor dem nächsten Termin.');
      const to = type === 'transfer' ? val(form, 'toAccountId') : null;
      if (type === 'transfer' && (!to || to === val(form, 'accountId'))) bad(form, 'toAccountId', 'Wähle zwei verschiedene Konten.');
      if (type !== 'transfer' && !val(form, 'merchant')) bad(form, 'merchant', 'Gib eine Bezeichnung ein.');
      await commit([put('recurring', record({ ...r0, type, amount: a, merchant: val(form, 'merchant') || 'Umbuchung', categoryId: type === 'transfer' ? null : form.elements.categoryId?.value || (type === 'income' ? 'einnahme' : 'sonstiges'), accountId: val(form, 'accountId'), toAccountId: to, interval: val(form, 'interval'), nextDate: nd, anchorDay: r0 && r0.nextDate === nd ? r0.anchorDay : +nd.slice(8), endDate: ed || null, auto: on(form, 'auto'), active: r0 ? on(form, 'active') : true }))]);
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

/* ---------- Konto ---------- */

export function accountForm(a0) {
  const today = todayISO(), a = a0 || { type: 'giro', name: '', opening: null, openingDate: today, liquid: true, inTotal: true };
  const used = a0 && (S.transactions.some((t) => t.accountId === a0.id || t.toAccountId === a0.id) || S.contracts.some((c) => c.accountId === a0.id) || S.recurring.some((r) => r.accountId === a0.id || r.toAccountId === a0.id) || S.goals.some((g) => g.accountId === a0.id));
  const remove = async () => {
    if (!used) { if (!(await confirmSheet({ title: `${a0.name} löschen?`, text: 'Auf diesem Konto liegen keine Buchungen.', ok: 'Konto löschen' }))) return false; await commit([del('accounts', a0.id)]); toast('Konto gelöscht'); location.hash = '#/konten'; return; }
    if (balanceAt(S, a0, today) !== 0) { toast('Ein Konto mit Buchungen lässt sich nur archivieren, wenn der Stand 0 € ist. Buche den Rest um oder passe den Stand an.'); return false; }
    const live = [...S.contracts.filter((c) => c.accountId === a0.id && contractRuns(c, today)), ...S.recurring.filter((r) => r.active && (r.accountId === a0.id || r.toAccountId === a0.id))];
    if (live.length) { toast(`Noch in Verwendung: ${live.map((x) => x.provider || x.merchant).slice(0, 3).join(', ')}. Ordne sie zuerst einem anderen Konto zu.`); return false; }
    if (!(await confirmSheet({ title: `${a0.name} archivieren?`, text: 'Das Konto verschwindet aus den Listen, alle Buchungen bleiben für Auswertungen erhalten.', ok: 'Archivieren', danger: false }))) return false;
    await commit([put('accounts', { ...a0, archived: true, updatedAt: Date.now() })]); toast('Konto archiviert'); location.hash = '#/konten';
  };
  sheet({
    title: a0 ? 'Konto bearbeiten' : 'Neues Konto', primary: a0 ? 'Änderungen speichern' : 'Konto anlegen',
    danger: a0 ? (a0.archived ? { label: 'Wiederherstellen', run: async () => { await commit([put('accounts', { ...a0, archived: false, updatedAt: Date.now() })]); toast('Konto wieder aktiv'); } } : { label: icon(used ? 'archive' : 'trash-2') + (used ? 'Archivieren' : 'Löschen'), run: remove }) : null,
    body: `${select('Kontoart', 'type', Object.entries(ACCOUNT_TYPES).map(([k, v]) => [k, v.name]), a.type)}${text('Name', 'name', a.name, { ph: 'Zum Beispiel Girokonto Sparkasse', max: 40 })}
      ${money('<span data-op>Aktueller Stand</span>', 'opening', a.opening, { big: true, sign: true })}<p class="fine" data-ophint></p>
      ${date('Stand vom', 'openingDate', a.openingDate, 'Buchungen ab diesem Tag verändern den Kontostand. Ältere sind im Stand schon enthalten.')}
      ${toggle('Zählt zum verfügbaren Geld', 'liquid', a.liquid, 'Für Konten, von denen du im Alltag bezahlst.')}${toggle('Zählt zum Gesamtvermögen', 'inTotal', a.inTotal !== false)}`,
    onMount: (form) => {
      const el = form.elements; let auto = !a0;
      const sync = (first) => {
        const t = el.type.value;
        form.querySelector('[data-op]').textContent = a0 ? 'Startstand' : t === 'kredit' ? 'Offener Betrag' : t === 'sonstige' ? 'Aktueller Wert' : 'Aktueller Stand';
        form.querySelector('[data-ophint]').textContent = a0 ? 'Willst du nur den heutigen Stand korrigieren, nutze auf der Kontoseite „Stand anpassen“.' : t === 'kredit' ? 'Was du der Bank noch schuldest, steht mit Minus.' : 'Tippe auf das Vorzeichen, wenn das Konto im Minus ist.';
        if (auto && !first) { el.liquid.checked = ACCOUNT_TYPES[t].liquid; if (!el.opening.value) { const neg = t === 'kredit'; el.openingSign.value = neg ? '-' : '+'; form.querySelector('.sign').textContent = neg ? '−' : '+'; } }
      };
      sync(true); el.type.addEventListener('change', () => sync(false)); el.liquid.addEventListener('change', () => { auto = false; });
    },
    onSubmit: async (form) => {
      const type = val(form, 'type'), od = val(form, 'openingDate');
      if (!isDate(od)) bad(form, 'openingDate', 'Wähle ein Datum.');
      if (od > today) bad(form, 'openingDate', 'Der Stand kann nicht in der Zukunft liegen.');
      const name = val(form, 'name') || ACCOUNT_TYPES[type].name;
      if (S.accounts.some((x) => x.id !== a0?.id && !x.archived && x.name.toLowerCase() === name.toLowerCase())) bad(form, 'name', 'Ein Konto mit diesem Namen gibt es schon.');
      const acc = record({ archived: false, order: S.accounts.length, ...a0, type, name, opening: signed(form, 'opening'), openingDate: od, liquid: on(form, 'liquid'), inTotal: on(form, 'inTotal') });
      const ops = [put('accounts', acc)];
      if (!S.settings.defaultAccount && type === 'giro') ops.push(setting('defaultAccount', acc.id));
      await commit(ops); toast(a0 ? 'Konto geändert' : `${name} angelegt`);
    },
  });
}

/* Kontostand auf den echten Wert bringen */
export function adjustForm(a) {
  const today = todayISO(), now = balanceAt(S, a, today);
  sheet({
    title: 'Stand anpassen', primary: 'Stand übernehmen',
    body: `<p>${esc(a.name)} steht in Finanzos bei <b>${eur(now, { show: true })}</b>. Wie viel ist es wirklich?</p>${money('Tatsächlicher Stand', 'real', now, { big: true, sign: true })}<p class="fine" data-diff></p>
      <div class="f"><span class="f-l">Was ist mit der Differenz?</span>${segm('mode', [['adjust', 'Nur korrigieren'], ['count', 'Als Buchung zählen']], 'adjust')}<p class="fine" data-mode></p></div>`,
    onMount: (form) => {
      const sync = () => {
        const v = parseAmount(form.elements.real.value), r = v == null ? null : form.elements.realSign.value === '-' ? -Math.abs(v) : v, d = r == null ? 0 : r - now;
        form.querySelector('[data-diff]').textContent = r == null ? '' : d ? `Differenz: ${eur(d, { sign: true, show: true })}` : 'Keine Differenz.';
        form.querySelector('[data-mode]').textContent = form.elements.mode.value === 'adjust' ? 'Ändert nur den Kontostand, nicht deine Einnahmen und Ausgaben.' : 'Praktisch bei Bargeld: Fehlendes Geld zählt als Ausgabe unter „Sonstiges“, zusätzliches als Einnahme.';
      };
      sync(); form.addEventListener('input', sync); form.addEventListener('change', sync);
    },
    onSubmit: async (form) => {
      const d = signed(form, 'real') - now;
      if (!d) { toast('Der Stand stimmt bereits'); return; }
      const count = form.elements.mode.value === 'count';
      const t = count ? newTx({ type: d < 0 ? 'expense' : 'income', amount: Math.abs(d), date: today, accountId: a.id, merchant: `Differenz ${a.name}`, categoryId: d < 0 ? 'sonstiges' : 'einnahme', source: 'adjust' }) : newTx({ type: 'adjust', amount: d, date: today, accountId: a.id, source: 'adjust' });
      await commit([put('transactions', t)]); toast(`Stand angepasst um ${eur(d, { sign: true })}`, { label: 'Rückgängig', run: () => commit([del('transactions', t.id)]).catch(fail) });
    },
  });
}
function adjustEdit(t) {
  sheet({
    title: 'Korrektur bearbeiten', primary: 'Änderungen speichern', danger: { label: icon('trash-2') + 'Löschen', run: () => deleteTx(t) },
    body: `<p class="fine">Eine Korrektur ändert nur den Kontostand, nicht deine Einnahmen und Ausgaben.</p>${money('Änderung', 'amount', t.amount, { big: true, sign: true })}${date('Datum', 'date', t.date)}${area('Notiz', 'note', t.note)}`,
    onSubmit: async (form) => { const v = signed(form, 'amount'); if (!v) bad(form, 'amount', 'Gib eine Änderung ungleich 0 ein oder lösche die Korrektur.'); if (!isDate(val(form, 'date'))) bad(form, 'date', 'Wähle ein Datum.'); await commit([put('transactions', { ...t, amount: v, date: val(form, 'date'), note: val(form, 'note'), updatedAt: Date.now() })]); toast('Geändert'); },
  });
}

/* ---------- Vertrag ---------- */

const hist = (c, text) => [...(c.history || []), { date: todayISO(), text }];

export function contractForm(c0, sug) {
  if (!c0 && needAccount()) return;
  const today = todayISO();
  const c = c0 || { provider: sug?.name || '', amount: sug?.amount ?? null, interval: sug?.interval || 'monthly', nextPayment: sug?.next || '', payMethod: { paypal: 'PayPal', kredit: 'Kreditkarte', bar: 'Bar' }[S.accounts.find((a) => a.id === (sug?.accountId || defaultAccount().id))?.type] || 'Lastschrift', accountId: sug?.accountId || defaultAccount().id, categoryId: sug?.categoryId || 'abos', noticeValue: null, noticeUnit: 'months', termEnd: null, cancelBy: null, autoBook: true, note: '', status: 'aktiv' };
  sheet({
    title: c0 ? 'Vertrag bearbeiten' : sug ? 'Als Abo übernehmen' : 'Neues Abo oder Vertrag', primary: c0 ? 'Änderungen speichern' : 'Vertrag speichern',
    body: `${text('Anbieter', 'provider', c.provider, { ph: 'Zum Beispiel Netflix', max: 60 })}${money('Betrag', 'amount', c.amount, { big: true })}
      <div class="two"><div>${select('Zahlungsintervall', 'interval', ivItems, c.interval)}</div><div>${date('Nächste Zahlung', 'nextPayment', c.nextPayment)}</div></div><p class="fine" data-back hidden></p><p class="fine" data-year></p>
      <div class="two"><div>${select('Zahlungsmittel', 'payMethod', PAY_METHODS.map((p) => [p, p]), c.payMethod)}</div><div>${select('Konto oder Karte', 'accountId', accItems(c.accountId), c.accountId)}</div></div>
      <div class="f"><span class="f-l">Kategorie</span>${catChips('expense', c.categoryId)}</div>
      ${toggle('Zahlung automatisch eintragen', 'autoBook', c.autoBook, 'Aus: Finanzos fragt dich am Fälligkeitstag, ob abgebucht wurde.')}
      ${c0 ? '' : select('Status', 'status', [['aktiv', 'Aktiv'], ['vorgemerkt', 'Kündigung vorgemerkt'], ['unbekannt', 'Unbekannt']], 'aktiv', 'Eine bestätigte Kündigung trägst du nach dem Anlegen unter „Status ändern“ ein.')}
      <details class="opt"${c.termEnd || c.noticeValue || c.cancelBy ? ' open' : ''}><summary>Laufzeit und Kündigung</summary>
        ${date('Laufzeit bis', 'termEnd', c.termEnd, 'Ende der Mindestlaufzeit oder nächste Verlängerung.')}
        <div class="two"><div>${f('Kündigungsfrist', `<input class="input" name="noticeValue" inputmode="numeric" value="${c.noticeValue ?? ''}" placeholder="1" maxlength="3">`)}</div><div>${select('Einheit', 'noticeUnit', [['days', 'Tage'], ['weeks', 'Wochen'], ['months', 'Monate']], c.noticeUnit || 'months')}</div></div>
        ${date('Kündigungsdatum', 'cancelBy', c.cancelBy, 'Spätester Tag für die Kündigung. Leer lassen, dann rechnet Finanzos ihn aus Laufzeit und Frist aus.')}<p class="fine" data-by></p></details>
      ${area('Notiz', 'note', c.note)}`,
    onMount: (form) => {
      const sync = () => {
        const a = parseAmount(val(form, 'amount')), y = form.querySelector('[data-year]');
        y.textContent = a > 0 ? `Entspricht ${eur(yearlyOf(a, val(form, 'interval')), { show: true })} im Jahr.` : '';
        backfill(form, 'nextPayment', on(form, 'autoBook'));
        const by = cancelBy({ termEnd: val(form, 'termEnd') || null, cancelBy: val(form, 'cancelBy') || null, noticeValue: +val(form, 'noticeValue') || 0, noticeUnit: val(form, 'noticeUnit') });
        form.querySelector('[data-by]').textContent = by ? `Spätestens kündigen am ${dateLong(by)}.` : '';
      };
      sync(); form.addEventListener('input', sync); form.addEventListener('change', sync);
    },
    onSubmit: async (form) => {
      const provider = val(form, 'provider'); if (!provider) bad(form, 'provider', 'Wie heißt der Anbieter?');
      const a = amount(form, 'amount'), np = val(form, 'nextPayment');
      if (!isDate(np)) bad(form, 'nextPayment', 'Wann wird das nächste Mal abgebucht?');
      const nv = val(form, 'noticeValue'); if (nv && !/^\d+$/.test(nv)) bad(form, 'noticeValue', 'Gib eine ganze Zahl ein.');
      const interval = val(form, 'interval');
      if (!c0 && S.contracts.some((x) => sameName(x.provider, provider) && x.amount === a && contractRuns(x, today)) && !(await confirmSheet({ title: 'Schon vorhanden?', text: `Es gibt bereits einen laufenden Vertrag „${provider}“ mit diesem Betrag. Trotzdem noch einen anlegen?`, ok: 'Trotzdem anlegen', danger: false }))) return false;
      const o = { provider, amount: a, interval, nextPayment: np, anchorDay: c0 && c0.nextPayment === np && c0.interval === interval ? c0.anchorDay : +np.slice(8), payMethod: val(form, 'payMethod'), accountId: val(form, 'accountId'), categoryId: form.elements.categoryId?.value || 'abos', autoBook: on(form, 'autoBook'), termEnd: val(form, 'termEnd') || null, noticeValue: nv ? +nv : null, noticeUnit: val(form, 'noticeUnit'), cancelBy: val(form, 'cancelBy') || null, note: val(form, 'note') };
      let h = c0?.history || [{ date: today, text: sug ? `Aus ${plural(sug.count, 'Buchung', 'Buchungen')} erkannt und bestätigt` : 'Vertrag angelegt' }];
      if (c0 && (c0.amount !== a || c0.interval !== interval)) h = [...h, { date: today, text: `Betrag geändert: ${eur(c0.amount, { show: true })} ${INTERVALS[c0.interval].per} auf ${eur(a, { show: true })} ${INTERVALS[interval].per}` }];
      if (c0 && cancelBy(c0) !== cancelBy({ ...c0, ...o })) h = [...h, { date: today, text: 'Laufzeit oder Kündigungsfrist geändert' }];
      const nc = record({ usage: null, cancelledOn: null, endsOn: null, status: val(form, 'status') || 'aktiv', ...c0, ...o, history: h });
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
      const back = c.status === 'abgelaufen' && s !== 'abgelaufen' && c.nextPayment < today;
      if (back) { let n = c.nextPayment; while (n < today) n = nextDate(n, c.interval, c.anchorDay); o.nextPayment = n; }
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
  const today = todayISO(), g = g0 || { name: '', target: null, date: null, monthly: null, accountId: null };
  const free = S.accounts.filter((a) => !a.archived && (a.id === g.accountId || !S.goals.some((x) => x.accountId === a.id)));
  sheet({
    title: g0 ? 'Sparziel bearbeiten' : 'Neues Sparziel', primary: 'Sparziel speichern',
    danger: g0 ? { label: icon('trash-2') + 'Löschen', run: async () => { if (!(await confirmSheet({ title: `${g0.name} löschen?`, text: 'Das Ziel und seine Einzahlungsliste werden entfernt. Deine Kontostände bleiben gleich.', ok: 'Löschen' }))) return false; await commit([del('goals', g0.id)]); location.hash = '#/ziele'; toast('Sparziel gelöscht'); } } : null,
    body: `${text('Name', 'name', g.name, { ph: 'Zum Beispiel Urlaub oder Notgroschen', max: 40 })}${money('Zielbetrag', 'target', g.target, { big: true })}
      ${g0 ? '' : money('Schon gespart (optional)', 'start', null, { cls: 'start' })}
      ${date('Wunschtermin (optional)', 'date', g.date)}${money('Geplante Rate pro Monat (optional)', 'monthly', g.monthly)}
      ${select('Fortschritt aus', 'accountId', [['', 'eigenen Einzahlungen'], ...free.map((a) => [a.id, `Kontostand ${a.name}`])], g.accountId || '', 'Hast du ein eigenes Konto für dieses Ziel, zählt dessen Stand automatisch.')}`,
    onMount: (form) => { const sync = () => { const s = form.querySelector('.start'); if (s) s.hidden = !!form.elements.accountId.value; }; sync(); form.addEventListener('change', sync); },
    onSubmit: async (form) => {
      const name = val(form, 'name'); if (!name) bad(form, 'name', 'Gib deinem Ziel einen Namen.');
      const target = amount(form, 'target'), d = val(form, 'date'), mo = val(form, 'monthly'), st = form.elements.start ? val(form, 'start') : '';
      if (d && d <= today && d !== g0?.date) bad(form, 'date', 'Der Wunschtermin muss in der Zukunft liegen.');
      const acc = val(form, 'accountId') || null;
      const deposits = g0?.deposits || (st && !acc ? [{ id: uid(), date: today, amount: amount(form, 'start') }] : []);
      await commit([put('goals', record({ ...g0, name, target, date: d || null, monthly: mo ? amount(form, 'monthly') : null, accountId: acc, deposits }))]); toast('Sparziel gespeichert');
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
      body: n ? `<p>${plural(n, 'Buchung verwendet', 'Buchungen verwenden')} diese Kategorie.</p>${select('Verschieben nach', 'to', others.map((x) => [x.id, x.name]), fallback)}` : '<p>Keine Buchung verwendet diese Kategorie.</p>',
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
    body: `${select('Konto', 'account', [['', 'Alle Konten'], ...S.accounts.map((a) => [a.id, a.name])], F.account)}${select('Kategorie', 'category', [['', 'Alle Kategorien'], ...S.categories.map((c) => [c.id, c.name])], F.category)}
      <div class="two"><div>${date('Von', 'from', F.from)}</div><div>${date('Bis', 'to', F.to)}</div></div>
      <div class="two"><div>${money('Betrag ab', 'min', F.min)}</div><div>${money('Betrag bis', 'max', F.max)}</div></div>`,
    onSubmit: (form) => {
      const from = val(form, 'from'), to = val(form, 'to'), num = (n) => { const s = val(form, n); if (!s) return null; const v = parseAmount(s); if (v == null) bad(form, n, 'Diesen Betrag kann ich nicht lesen.'); return Math.abs(v); };
      if (from && to && from > to) bad(form, 'to', '„Bis“ liegt vor „Von“.');
      apply({ account: val(form, 'account'), category: val(form, 'category'), from, to, min: num('min'), max: num('max') });
    },
  });
}

/* Offene Zahlung bestätigen oder überspringen */
export async function resolveDue(kind, id, book) {
  const today = todayISO(), store = kind === 'contract' ? 'contracts' : 'recurring', x = S[store].find((r) => r.id === id);
  if (!x) return;
  const key = kind === 'contract' ? 'nextPayment' : 'nextDate', d = x[key], nd = nextDate(d, x.interval, x.anchorDay), ops = [put(store, { ...x, [key]: nd, active: kind === 'recurring' && x.endDate && nd > x.endDate ? false : x.active, updatedAt: Date.now() })];
  let t = null;
  if (book) {
    t = kind === 'contract' ? newTx({ amount: x.amount, date: d, accountId: x.accountId, merchant: x.provider, categoryId: x.categoryId, contractId: id }) : newTx({ type: x.type, amount: x.amount, date: d, accountId: x.accountId, toAccountId: x.toAccountId, merchant: x.merchant, categoryId: x.categoryId, recurringId: id });
    ops.push(put('transactions', t));
  }
  await commit(ops);
  toast(book ? 'Zahlung eingetragen' : `Übersprungen, nächste am ${dateLong(nd)}`, { label: 'Rückgängig', run: () => commit([put(store, x), ...(t ? [del('transactions', t.id)] : [])]).catch(fail) });
}
export const subKey = normKey;
