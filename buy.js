/* Finanzos – Schnellkauf und Bargeld. Betrag tippen, Name antippen, fertig: Der Rest wird sofort neu berechnet. */

import { ACCOUNT_TYPES } from './data.js';
import { allowance, balanceAt, catOf, matchContract } from './engine.js';
import { accItems, catChips, commitTx, date, defaultAccount, needAccount, segm, select, sheet, showChip, toast, txForm, val } from './forms.js';
import { bindKeypad, dialScale, island, keypad, roll, typeAmount } from './fx.js';
import { icon } from './icons.js';
import { buildHistory, parseEntry } from './parser.js';
import { commit, del, newTx, put, record, S, setting } from './store.js';
import { addDays, amountInput, daysBetween, esc, eur, groupBy, isDate, median, normKey, parseAmount, sum, todayISO } from './util.js';

const E = (v) => eur(v, { show: !S.settings.hideAmounts });

/* Häufige Käufe der letzten Monate, mit Betrag, wenn er meist gleich ist */
function favourites(today) {
  const l = S.transactions.filter((t) => t.type === 'expense' && !t.contractId && !t.recurringId && t.merchant && t.source !== 'adjust' && daysBetween(t.date, today) <= 150 && t.date <= today);
  const own = [...groupBy(l, (t) => normKey(t.merchant)).values()].filter((x) => x.length >= 2).sort((a, b) => b.length - a.length).slice(0, 7).map((x) => {
    const m = median(x.map((t) => t.amount)), same = x.filter((t) => Math.abs(t.amount - m) <= m * 0.12).length / x.length;
    return { name: x[x.length - 1].merchant, amount: same >= 0.7 ? Math.round(m / 10) * 10 : null, categoryId: x[x.length - 1].categoryId, accountId: x[x.length - 1].accountId };
  });
  const base = ['Supermarkt', 'Bäcker', 'Kaffee', 'Döner', 'Tanken', 'Drogerie', 'Kino'].map((name) => ({ name, amount: null }));
  return [...own, ...base.filter((b) => !own.some((o) => normKey(o.name) === normKey(b.name)))].slice(0, 9);
}

export function buyForm(preset = {}) {
  if (needAccount()) return;
  const today = todayISO(), def = defaultAccount(), history = buildHistory(S.transactions), fav = favourites(today), accs = S.accounts.filter((a) => !a.archived && a.type !== 'sonstige').sort((a, b) => (b.liquid === true) - (a.liquid === true)), before = allowance(S, today);
  const lastPay = [...S.transactions].filter((t) => t.type === 'expense' && t.source !== 'auto').sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))[0];
  const st = { type: preset.type || 'expense', text: '', amount: '', merchant: '', note: '', categoryId: null, accountId: preset.accountId || (S.settings.payLast && accs.some((a) => a.id === lastPay?.accountId) ? lastPay.accountId : def.id), toAccountId: null, date: today, ...preset, lock: new Set(Object.keys(preset)) };
  if (!st.toAccountId) st.toAccountId = accs.find((a) => a.id !== st.accountId)?.id || null;
  const cents = () => parseAmount(st.amount) || 0;

  sheet({
    title: 'Eintragen', headHtml: segm('type', [['expense', 'Gekauft'], ['income', 'Bekommen'], ['transfer', 'Umbuchen']], st.type), cls: 'buy', primary: 'Eintragen',
    body: `<div class="till"><span class="till-d" data-scale-local>${dialScale(before.ratio)}</span><span class="till-t"><span class="till-n"><input name="amount" readonly inputmode="none" value="" placeholder="0" aria-label="Betrag in Euro"><span>€</span></span><span class="till-s" aria-live="polite"></span></span></div>
      <div class="ask-in" data-for="expense income"><input id="quick" class="input" autocomplete="off" autocapitalize="sentences" enterkeyhint="done" aria-label="Was gekauft"><button type="button" class="tb" data-clear aria-label="Text löschen" hidden>${icon('x')}</button></div>
      <div class="chips scroll fav" data-for="expense">${fav.map((f, i) => `<button type="button" class="chip" data-fav="${i}">${icon(catOf(S, f.categoryId || parseEntry('1 ' + f.name, { today, accounts: [], categories: S.categories, history }).categoryId)?.icon || 'tag')}${esc(f.name)}${f.amount ? ` <small>${esc(E(f.amount))}</small>` : ''}</button>`).join('')}</div>
      <div data-for="expense income"><div class="pays" role="radiogroup" aria-label="Bezahlt mit">${accs.map((a) => `<label class="pay"><input type="radio" name="accountId" value="${esc(a.id)}">${icon(ACCOUNT_TYPES[a.type].icon)}<span>${esc(a.name)}</span><small data-bal="${esc(a.id)}"></small></label>`).join('')}</div></div>
      <div class="two" data-for="transfer" hidden><div>${select('Von', 'from', accItems(st.accountId), st.accountId)}</div><div>${select('Auf', 'toAccountId', accItems(st.toAccountId), st.toAccountId)}</div></div>
      <div class="metas"><button type="button" class="chip" data-open="cat" data-for="expense income"></button><button type="button" class="chip" data-open="date"></button><button type="button" class="chip" data-more aria-label="Alle Angaben">${icon('ellipsis')}</button></div>
      <div data-box="cat" hidden></div><div data-box="date" hidden><div class="chips">${[['Heute', 0], ['Gestern', -1], ['Vorgestern', -2]].map(([l, n]) => `<button type="button" class="chip" data-day="${addDays(today, n)}">${l}</button>`).join('')}</div>${date('Anderes Datum', 'date', st.date)}</div>
      ${keypad()}`,
    onMount: (form, close) => {
      const q = (s) => form.querySelector(s), quick = q('#quick'), amt = form.elements.amount;
      let shown = null, shownRatio = before.ratio, openBox = null, shownAcc = null;
      const cat = () => catOf(S, st.categoryId);
      const paint = () => {
        const t = st.type, v = cents(), acc = accs.find((a) => a.id === st.accountId), b = acc ? balanceAt(S, acc, today) : 0;
        form.querySelectorAll('[data-for]').forEach((n) => { n.hidden = !n.dataset.for.split(' ').includes(t); });
        form.querySelectorAll('input[name=type]').forEach((r) => { r.checked = r.value === t; r.closest('label').classList.toggle('on', r.checked); });
        form.querySelectorAll('input[name=accountId]').forEach((r) => { r.checked = r.value === st.accountId; r.closest('label').classList.toggle('on', r.checked); if (r.checked && shownAcc !== st.accountId) { shownAcc = st.accountId; const n = r.closest('label'), box = n.parentElement; box.scrollLeft = n.offsetLeft - 20; } });
        for (const a of accs) { const n = q(`[data-bal="${CSS.escape(a.id)}"]`), x = balanceAt(S, a, today), after = a.id === st.accountId && v && st.date <= today ? x + (t === 'income' ? v : -v) : x; n.textContent = E(after); n.classList.toggle('out', after < 0 && a.type === 'bar'); }
        amt.value = st.amount; amt.style.setProperty('--len', Math.max(1, st.amount.length)); q('.till').classList.toggle('has', !!v);
        quick.placeholder = t === 'income' ? 'Von wem? Zum Beispiel Oma 50 €' : 'Was gekauft? Zum Beispiel Döner 7 €'; q('.pays').setAttribute('aria-label', t === 'income' ? 'Geld kommt auf' : 'Bezahlt mit'); q('[data-clear]').hidden = !quick.value;
        const c = q('[data-open=cat]'), d = q('[data-open=date]'); c.innerHTML = `${icon(cat()?.icon || 'tag')}${esc(cat()?.name || 'Kategorie')}`; c.classList.toggle('on', openBox === 'cat'); d.innerHTML = `${icon('calendar')}${st.date === today ? 'Heute' : st.date === addDays(today, -1) ? 'Gestern' : st.date.slice(8) + '.' + st.date.slice(5, 7) + '.'}`; d.classList.toggle('on', openBox === 'date');
        /* Was danach übrig ist */
        const s = q('.till-s'), today$ = t === 'expense' && st.date === today, rest = before.rest - (today$ ? v : 0), ratio = before.per > 0 ? Math.max(0, rest / before.per) : 0;
        const txt = t === 'transfer' ? 'Bleibt dein Geld, wechselt nur das Konto' : t === 'income' ? (v ? `${acc?.name || ''}: ${E(b + v)}` : 'Kommt sofort dazu') : acc?.type === 'bar' && v > b && today$ ? `Im Geldbeutel sind nur ${E(b)}` : !['none', 'leer'].includes(before.state) ? (rest < 0 ? `${v ? 'Danach' : 'Heute schon'} ${E(-rest)} drüber` : v ? `Danach heute noch ${E(rest)}` : `Heute noch ${E(rest)}`) : v && acc ? `${acc.name} danach: ${E(b - v)}` : 'Wird sofort abgezogen';
        if (txt !== shown) { shown = txt; s.textContent = txt; } q('.till').dataset.level = t !== 'expense' ? 'good' : rest < 0 || (acc?.type === 'bar' && v > b) ? 'alert' : ratio <= 0.2 ? 'warn' : 'good';
        if (ratio !== shownRatio) { shownRatio = ratio; const L = q('.till-d').querySelectorAll('line'), on = Math.round(Math.min(1, ratio) * L.length); L.forEach((l, i) => l.classList.toggle('on', i < on)); q('.till-d .hand').style.setProperty('--a', Math.min(1, ratio) * 360 + 'deg'); }
      };
      const setCat = (id) => { st.categoryId = id; if (openBox === 'cat') q('[data-box=cat]').innerHTML = catChips(st.type === 'income' ? 'income' : 'expense', id); };
      const box = (n) => { openBox = openBox === n ? null : n; q('[data-box=cat]').hidden = openBox !== 'cat'; q('[data-box=date]').hidden = openBox !== 'date'; q('.pad-k').hidden = !!openBox; if (openBox === 'cat') { q('[data-box=cat]').innerHTML = catChips(st.type === 'income' ? 'income' : 'expense', st.categoryId); const o = q('.cat.on'); if (o) showChip(o); } paint(); };
      const read = () => {
        const r = parseEntry(quick.value, { today, accounts: S.accounts, categories: S.categories, history, defaultAccountId: st.lock.has('accountId') ? st.accountId : def.id });
        if (r.type && r.found?.type && !st.lock.has('type')) st.type = r.type;
        if (!st.lock.has('amount')) st.amount = r.amount ? amountInput(r.amount) : '';
        if (r.found?.account && !st.lock.has('accountId')) st.accountId = r.accountId;
        if (r.toAccountId && !st.lock.has('toAccountId')) { st.toAccountId = r.toAccountId; form.elements.toAccountId.value = r.toAccountId; form.elements.from.value = st.accountId = r.accountId; }
        if (r.date && !st.lock.has('date')) { st.date = r.date; form.elements.date.value = r.date; }
        st.merchant = r.merchant || ''; st.note = r.note || '';
        if (!st.lock.has('categoryId') && r.type === st.type && r.type !== 'transfer') setCat(quick.value.trim() ? r.categoryId : null);
        paint();
      };
      quick.addEventListener('input', read);
      quick.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !cents()) { e.preventDefault(); quick.blur(); } });
      bindKeypad(form, (k) => { quick.blur(); form.dispatchEvent(new Event('input')); st.amount = typeAmount(st.amount, k); st.lock.add('amount'); if (!st.amount) st.lock.delete('amount'); amt.classList.remove('tick'); void amt.offsetWidth; amt.classList.add('tick'); paint(); });
      amt.addEventListener('keydown', (e) => { if (/^[0-9,.]$/.test(e.key) || e.key === 'Backspace') { e.preventDefault(); st.amount = typeAmount(st.amount, e.key === 'Backspace' ? 'del' : e.key === '.' ? ',' : e.key); st.lock.add('amount'); paint(); } });
      form.addEventListener('click', (e) => {
        const t = e.target.closest('[data-fav],[data-open],[data-day],[data-more],[data-clear]'); if (!t) return;
        if (t.dataset.fav) { const f = fav[+t.dataset.fav]; quick.value = f.name; if (f.amount && !st.lock.has('amount')) st.amount = amountInput(f.amount); const keep = st.amount; const had = st.lock.has('amount'); st.lock.add('amount'); read(); if (!had) st.lock.delete('amount'); st.amount = keep; if (f.categoryId && !st.lock.has('categoryId')) setCat(f.categoryId); if (f.accountId && !st.lock.has('accountId') && accs.some((a) => a.id === f.accountId)) st.accountId = f.accountId; form.querySelectorAll('[data-fav]').forEach((n) => n.classList.toggle('on', n === t)); paint(); }
        else if (t.dataset.open) box(t.dataset.open);
        else if (t.dataset.day) { st.date = t.dataset.day; st.lock.add('date'); form.elements.date.value = st.date; box('date'); }
        else if ('clear' in t.dataset) { quick.value = ''; st.lock.delete('amount'); read(); quick.focus(); }
        else { close(); setTimeout(() => txForm(null, { type: st.type, ...(cents() ? { amount: cents() } : {}), ...(st.merchant ? { merchant: st.merchant } : {}), ...(st.categoryId ? { categoryId: st.categoryId } : {}), accountId: st.accountId, ...(st.type === 'transfer' ? { toAccountId: st.toAccountId } : {}), date: st.date, note: st.note }), 240); }
      });
      form.addEventListener('change', (e) => {
        const n = e.target.name, v = e.target.value; if (!n || n === 'amount') return;
        if (n === 'type') { st.type = v; st.lock.add('type'); if (openBox === 'cat') box('cat'); st.categoryId = null; if (quick.value) { const r = parseEntry(quick.value, { today, accounts: [], categories: S.categories, history }); st.categoryId = r.type === v ? r.categoryId : null; } }
        else if (n === 'from') { st.accountId = v; st.lock.add('accountId'); } else { st[n] = v; st.lock.add(n); if (n === 'categoryId') { form.querySelectorAll('.cat').forEach((c) => c.classList.toggle('on', c.contains(e.target))); setTimeout(() => openBox === 'cat' && box('cat'), 160); } if (n === 'date') box('date'); }
        paint();
      });
      form._st = st; form._cents = cents; paint();
    },
    onSubmit: async (form) => {
      const v = cents(), nudge = (sel, msg) => { const n = form.querySelector(sel); n.classList.remove('shake'); void n.offsetWidth; n.classList.add('shake'); toast(msg); return false; };
      if (!(v > 0)) return nudge('.till', 'Tipp einen Betrag ein.');
      if (!isDate(st.date)) return nudge('.metas', 'Wähle ein Datum.');
      if (st.type === 'transfer') { if (!st.toAccountId || st.toAccountId === st.accountId) return nudge('.two', 'Wähle zwei verschiedene Konten.'); await commitTx({ type: 'transfer', amount: v, date: st.date, accountId: st.accountId, toAccountId: st.toAccountId, merchant: '', categoryId: null, contractId: null, note: '' }); return; }
      const fallback = st.type === 'income' ? 'einnahme' : 'sonstiges', o = { type: st.type, amount: v, date: st.date, accountId: st.accountId, toAccountId: null, merchant: st.merchant, categoryId: catOf(S, st.categoryId)?.id || catOf(S, fallback)?.id || S.categories.find((c) => c.kind === st.type)?.id, note: st.note };
      o.contractId = matchContract(S, o)?.id || null;
      await commitTx(o, null, null, form.querySelector('#quick').value ? 'quick' : 'manual');
    },
  });
}

/* ---------- Bargeld zählen ---------- */

const PIECES = [20000, 10000, 5000, 2000, 1000, 500, 200, 100, 50, 20, 10, 5, 2, 1];
export function countCash() {
  const today = todayISO(), cash = S.accounts.find((a) => a.type === 'bar' && !a.archived), now = cash ? balanceAt(S, cash, today) : 0, n = Object.fromEntries(PIECES.map((p) => [p, 0]));
  let typed = null;
  const total = () => (typed != null ? typed : sum(PIECES, (p) => p * n[p]));
  sheet({
    title: cash ? 'Bargeld zählen' : 'Bargeld eintragen', cls: 'count', primary: 'Übernehmen',
    body: `<div class="till has" data-level="good"><span class="till-t"><span class="till-n big-n" data-total>0,00 €</span><span class="till-s" aria-live="polite"></span></span></div>
      <p class="fine">Tipp auf jeden Schein und jede Münze, die du hast. Oder schreib die Summe direkt hin.</p>
      <div class="pieces">${PIECES.map((p) => `<div class="piece ${p >= 500 ? 'note' : 'coin'} p${p}"><button type="button" class="plus" data-p="${p}" data-d="1" aria-label="${p >= 100 ? p / 100 + ' Euro' : p + ' Cent'} hinzufügen"><b>${p >= 100 ? p / 100 : p}</b><small>${p >= 100 ? '€' : 'ct'}</small></button><span class="cnt" data-c="${p}"></span><button type="button" class="less" data-p="${p}" data-d="-1" aria-label="Eins weniger" hidden>${icon('minus')}</button></div>`).join('')}</div>
      <div class="f"><label class="f-l">Oder Summe eingeben</label><div class="money"><input name="total" inputmode="decimal" placeholder="0,00" autocomplete="off" enterkeyhint="done"><span>€</span></div></div>
      ${cash ? `<div class="f" data-diffbox hidden><span class="f-l" data-difflab></span>${segm('mode', [['count', 'Als Buchung zählen'], ['adjust', 'Nur korrigieren']], 'count')}<p class="fine" data-modehint></p></div>` : ''}`,
    onMount: (form) => {
      const q = (s) => form.querySelector(s); let shown = 0, chosen = false;
      const paint = () => {
        const t = total(), el = q('[data-total]'); if (t !== shown) { roll(el, eur(shown, { show: true }), eur(t, { show: true }), t > shown); shown = t; }
        for (const p of PIECES) { q(`[data-c="${p}"]`).textContent = n[p] ? '×' + n[p] : ''; q(`.less[data-p="${p}"]`).hidden = !n[p]; q(`.p${p}`).classList.toggle('on', !!n[p]); }
        const d = t - now; q('.till-s').textContent = !cash ? 'So viel ist in deinem Geldbeutel' : t === 0 && typed == null ? `Bisher in Finanzos: ${eur(now, { show: true })}` : d ? `${eur(Math.abs(d), { show: true })} ${d < 0 ? 'weniger' : 'mehr'} als erwartet` : 'Stimmt genau';
        if (cash) { const b = q('[data-diffbox]'); b.hidden = !d || (t === 0 && typed == null); if (!chosen) { const v = d < 0 ? 'count' : 'adjust'; form.elements.mode.value = v; form.querySelectorAll('input[name=mode]').forEach((r) => r.closest('label').classList.toggle('on', r.checked)); } q('[data-difflab]').textContent = d < 0 ? 'Was ist mit dem fehlenden Geld?' : 'Woher kommt das zusätzliche Geld?'; q('[data-modehint]').textContent = form.elements.mode.value === 'count' ? (d < 0 ? `${eur(-d, { show: true })} zählen heute als Ausgabe unter „Sonstiges“.` : `${eur(d, { show: true })} zählen heute als Einnahme.`) : 'Nur der Bargeldstand ändert sich, nicht deine Ausgaben.'; }
      };
      form.addEventListener('click', (e) => { const b = e.target.closest('[data-p]'); if (!b) return; typed = null; form.elements.total.value = ''; n[b.dataset.p] = Math.max(0, n[b.dataset.p] + +b.dataset.d); const c = b.closest('.piece'); c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop'); paint(); });
      form.elements.total.addEventListener('input', (e) => { const v = parseAmount(e.target.value); typed = v == null ? null : Math.abs(v); paint(); });
      form.addEventListener('change', (e) => { if (e.target.name === 'mode') { chosen = true; paint(); } });
      paint();
    },
    onSubmit: async (form) => {
      const t = total();
      if (!cash) {
        const a = record({ type: 'bar', name: 'Bargeld', opening: t, openingDate: today, liquid: true, inTotal: true, archived: false, order: S.accounts.length });
        await commit([put('accounts', a), ...(S.settings.defaultAccount ? [] : [setting('defaultAccount', a.id)])]); island({ title: `${E(t)} in bar`, text: 'Jeder Barkauf wird ab jetzt abgezogen.', icon: 'banknote' }); return;
      }
      if (t === 0 && typed == null) { toast('Tipp auf deine Scheine und Münzen oder gib die Summe ein.'); return false; }
      const d = t - now; if (!d) { island({ title: 'Stimmt genau', text: `${E(t)} in bar`, icon: 'check' }); return; }
      const count = val(form, 'mode') === 'count' || form.elements.mode.value === 'count';
      const x = count ? newTx({ type: d < 0 ? 'expense' : 'income', amount: Math.abs(d), date: today, accountId: cash.id, merchant: 'Bargeld-Differenz', categoryId: d < 0 ? 'sonstiges' : 'einnahme', source: 'adjust' }) : newTx({ type: 'adjust', amount: d, date: today, accountId: cash.id, source: 'adjust' });
      await commit([put('transactions', x)]);
      island({ title: `${E(t)} in bar`, text: `${E(Math.abs(d))} ${d < 0 ? 'weniger' : 'mehr'} als gedacht, angepasst.`, icon: 'banknote', action: { label: 'Rückgängig', run: () => commit([del('transactions', x.id)]).catch((e) => toast(e.message)) } });
    },
  });
}
