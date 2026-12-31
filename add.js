/* Finanzos – Verträge hinzufügen: Screenshot auswählen oder reinschreiben, prüfen, speichern. */

import { INTERVALS } from './data.js';
import { contractRuns, monthlyOf } from './engine.js';
import { cash, contractForm, ivItems, needCash, sheet, toast } from './forms.js';
import { burst, island } from './fx.js';
import { icon } from './icons.js';
import { buildHistory, guessCategory } from './parser.js';
import { lastPart, parseContracts } from './scan.js';
import { commit, del, put, record, S } from './store.js';
import { addMonths, amountInput, dateLong, dim, esc, eur, inDays, iso, isDate, normKey, parseAmount, plural, sameName, sum, todayISO, ymd } from './util.js';

const E = (v) => eur(v, { show: true });
/* Nächster 1., 15. oder letzter Tag eines Monats */
function nextDay(today, d) { const [y, m] = ymd(today); let x = iso(y, m, Math.min(d, dim(y, m))); if (x <= today) { const [y2, m2] = ymd(addMonths(iso(y, m, 1), 1)); x = iso(y2, m2, Math.min(d, dim(y2, m2))); } return x; }

export function addContracts(files = null) {
  if (needCash()) return;
  const today = todayISO(), hist = buildHistory(S.transactions);
  let items = [], n = 0, busy = 0, alive = true;
  const wrap = (r, src) => ({ ...r, src, key: 'v' + ++n, raw: JSON.stringify(r) });
  const ready = () => items.filter((x) => x.provider.trim() && x.amount > 0);

  const card = (x) => {
    const same = S.contracts.find((c) => contractRuns(c, today) && sameName(c.provider, x.provider)), cat = S.categories.find((c) => c.id === guessCategory(x.provider || 'x', 'expense', S.categories, hist));
    return `<article class="found${x.provider.trim() && x.amount > 0 ? '' : ' todo'}" data-key="${x.key}">
      <div class="found-h"><span class="badge">${icon(cat?.icon || 'receipt')}</span><input name="p_${x.key}" value="${esc(x.provider)}" placeholder="Name eintragen" maxlength="60" autocomplete="off" enterkeyhint="done" aria-label="Name"><button type="button" class="tb" data-drop aria-label="${esc(x.provider || 'Eintrag')} entfernen">${icon('x')}</button></div>
      <div class="found-g"><label><span>Betrag</span><span class="found-m"><input name="a_${x.key}" inputmode="decimal" value="${x.amount ? amountInput(x.amount) : ''}" placeholder="0,00" autocomplete="off" enterkeyhint="done">€</span></label>
        <label><span>${x.guessInterval && !INTERVALS[x.interval].once ? 'Wie oft (angenommen)' : 'Wie oft'}</span><select name="i_${x.key}">${ivItems.map(([k, t]) => `<option value="${k}"${k === x.interval ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
        <label class="${x.nextPayment ? '' : 'miss'}"><span>Nächste Zahlung</span><input type="date" name="d_${x.key}" value="${x.nextPayment || ''}"></label></div>
      ${x.nextPayment ? `<p class="fine" data-when>${dateLong(x.nextPayment)}, ${inDays(x.nextPayment, today)}${x.parts ? `. ${x.parts} Raten, die letzte am ${dateLong(lastPart(x.nextPayment, x.interval, x.parts, x.day))}` : ''}</p>` : `<div class="found-d"><span class="fine warn-t">Wann musst du bezahlen?</span>${[['Am 1.', 1], ['Am 15.', 15], ['Monatsende', 31]].map(([l, d]) => `<button type="button" class="chip" data-day="${d}">${l}</button>`).join('')}</div>`}
      ${same ? `<p class="fine same">${icon('info')}„${esc(same.provider)}“ hast du schon mit ${E(same.amount)}. Beim Speichern wird der Eintrag aktualisiert.</p>` : ''}</article>`;
  };

  sheet({
    title: 'Verträge hinzufügen', cls: 'add', primary: 'Speichern',
    body: `<label class="drop"><span class="drop-i">${icon('image-plus')}</span><span><b>Screenshot auswählen</b><small>Rechnung, Abo-Liste oder Mail, auch mehrere auf einmal</small></span><input type="file" id="shot" accept="image/*" multiple hidden></label>
      <div class="reading" hidden><span class="meter champ"><i style="width:0"></i></span><p class="fine"></p></div>
      <div class="f"><label class="f-l" for="billtext">Oder einfach reinschreiben</label><textarea class="input" id="billtext" name="billtext" rows="3" maxlength="4000" placeholder="Netflix 13,99 am 12.&#10;Miete 450 am 1.&#10;Handy 20 € am 15." autocapitalize="sentences" spellcheck="false"></textarea></div>
      <div class="founds" aria-live="polite"></div>
      <p class="fine center" data-hint>Alles wird nur auf deinem iPhone gelesen. Gespeichert wird erst, wenn du es bestätigst.</p>
      <p class="center"><button type="button" class="link" data-manual>Lieber einzeln ausfüllen</button></p>`,
    onClose: () => { alive = false; },
    onMount: (form, close) => {
      const q = (s) => form.querySelector(s), box = q('.founds'), okBtn = q('[data-ok]');
      const foot = () => { const l = ready(), m = sum(l, (x) => monthlyOf(x.amount, x.interval)); okBtn.disabled = !l.length || busy > 0; okBtn.textContent = busy ? 'Wird gelesen …' : !l.length ? 'Speichern' : l.length === 1 ? `${l[0].provider.trim()} speichern` : `${l.length} speichern, ${E(m)} im Monat`; };
      const paint = () => { box.innerHTML = items.length ? `<h3>${items.length === 1 ? 'Das habe ich erkannt' : `${items.length} erkannt, stimmt das so?`}</h3>${items.map(card).join('')}` : ''; q('[data-hint]').hidden = !!items.length; foot(); };
      form._paint = paint;

      /* Text: bei jeder Eingabe neu lesen, schon bearbeitete Karten bleiben */
      let wait; q('#billtext').addEventListener('input', (e) => {
        clearTimeout(wait); wait = setTimeout(() => {
          const old = items.filter((x) => x.src === 'text'), now = parseContracts(e.target.value, today, { typed: true }).map((r) => { const raw = JSON.stringify(r); return old.find((x) => x.raw === raw) || old.find((x) => x.provider === r.provider && x.edited) || wrap(r, 'text'); });
          items = [...items.filter((x) => x.src !== 'text'), ...now]; paint();
        }, 180);
      });

      const read = async (list) => {
        const bar = q('.reading'), fill = bar.querySelector('i'), msg = bar.querySelector('p'); busy++; bar.hidden = false; foot(); let got = 0, failed = '';
        const { readImage } = await import('./ocr.js');
        for (const [i, f] of list.entries()) {
          msg.textContent = list.length > 1 ? `Bild ${i + 1} von ${list.length} wird gelesen …` : 'Bild wird gelesen …'; fill.style.width = '4%';
          try {
            const t = await readImage(f, (p) => { fill.style.width = Math.max(4, p * 100) + '%'; }); if (!alive) return;
            const found = parseContracts(t, today).filter((r) => !items.some((x) => normKey(x.provider) === normKey(r.provider) && x.amount === r.amount));
            got += found.length; items.push(...found.map((r) => wrap(r, 'img'))); paint();
          } catch (e) { failed = e.message; }
        }
        busy--; bar.hidden = true; if (!alive) return; foot();
        if (failed) toast(failed); else if (!got) toast('Darauf habe ich keinen Betrag gefunden. Schneide das Bild zu oder schreib es hin.');
        else box.scrollIntoView({ block: 'start', behavior: 'smooth' });
      };
      const pick = (list) => read([...list]).catch((e) => { busy = 0; q('.reading').hidden = true; foot(); toast(e.message || 'Das hat nicht geklappt.'); });
      q('#shot').addEventListener('change', (e) => { const l = [...e.target.files]; e.target.value = ''; if (l.length) pick(l); });
      form.addEventListener('paste', (e) => { const l = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith('image/')); if (l.length) { e.preventDefault(); pick(l); } });
      if (files?.length) pick(files);

      box.addEventListener('input', (e) => {
        const x = items.find((i) => i.key === e.target.closest('[data-key]')?.dataset.key), k = e.target.name?.[0]; if (!x) return; x.edited = true;
        if (k === 'p') x.provider = e.target.value; else if (k === 'a') x.amount = Math.abs(parseAmount(e.target.value) || 0); else if (k === 'i') { x.interval = e.target.value; x.guessInterval = false; } else if (k === 'd') { x.nextPayment = isDate(e.target.value) ? e.target.value : null; x.day = null; }
        foot();
      });
      box.addEventListener('change', (e) => { if (/^[pdi]_/.test(e.target.name)) paint(); });
      box.addEventListener('click', (e) => {
        const b = e.target.closest('[data-drop],[data-day]'), x = items.find((i) => i.key === b?.closest('[data-key]').dataset.key); if (!x) return;
        if (b.dataset.day) { x.nextPayment = nextDay(today, +b.dataset.day); x.day = +b.dataset.day; x.edited = true; } else items = items.filter((i) => i !== x);
        paint();
      });
      q('[data-manual]').onclick = () => { close(); setTimeout(() => contractForm(), 260); };
      paint();
    },
    onSubmit: async (form) => {
      const l = ready(); if (!l.length || busy) return false;
      const miss = l.find((x) => INTERVALS[x.interval].once && !x.nextPayment); if (miss) { toast(`Bis wann musst du ${miss.provider} bezahlen?`); return false; }
      const ops = [], undo = [];
      for (const x of l) {
        const name = x.provider.trim(), old = S.contracts.find((c) => contractRuns(c, today) && sameName(c.provider, name) && !ops.some((o) => o.put.id === c.id)), day = x.nextPayment ? x.day || +x.nextPayment.slice(8) : null;
        const o = { provider: old?.provider || name, amount: x.amount, interval: x.interval, nextPayment: x.nextPayment || old?.nextPayment || null, anchorDay: day || old?.anchorDay || null };
        const extra = { ...(x.noticeValue ? { noticeValue: x.noticeValue, noticeUnit: x.noticeUnit } : {}), ...(x.termEnd ? { termEnd: x.termEnd } : {}), ...(x.parts && x.nextPayment && !INTERVALS[x.interval].once ? { lastOn: lastPart(x.nextPayment, x.interval, x.parts, x.day) } : {}) }, text = x.src === 'img' ? 'Aus einem Screenshot übernommen' : 'Vertrag angelegt';
        const c = old ? { ...old, ...o, ...extra, updatedAt: Date.now(), history: [...(old.history || []), { date: today, text: old.amount !== x.amount ? `Betrag geändert: ${E(old.amount)} auf ${E(x.amount)}` : 'Angaben aktualisiert' }] }
          : record({ payMethod: '', accountId: cash().id, categoryId: guessCategory(name, 'expense', S.categories, hist) || 'abos', noticeValue: null, noticeUnit: 'months', termEnd: null, cancelBy: null, cancelledOn: null, endsOn: null, lastOn: null, status: 'aktiv', usage: null, autoBook: false, note: '', ...o, ...extra, history: [{ date: today, text }] });
        ops.push(put('contracts', c)); undo.push(old ? put('contracts', old) : del('contracts', c.id));
      }
      const first = !S.contracts.length; await commit(ops);
      const open = ops.filter((o) => !o.put.nextPayment).length, m = sum(S.contracts.filter((c) => contractRuns(c, today)), (c) => monthlyOf(c.amount, c.interval));
      if (first) setTimeout(() => burst(innerWidth / 2, 240, 60), 260);
      island({ title: l.length === 1 ? `${ops[0].put.provider} ist drin` : `${l.length} Verträge sind drin`, text: open ? `Bei ${plural(open, 'Vertrag', 'Verträgen')} fehlt noch der Zahltag` : `Zusammen ${E(m)} im Monat. Ich erinnere dich vorher.`, icon: 'bell-ring', level: open ? 'warn' : 'good', ms: 5600, action: { label: 'Rückgängig', run: () => commit(undo).then(() => toast('Zurückgenommen')).catch((e) => toast(e.message)) } });
    },
  });
}
