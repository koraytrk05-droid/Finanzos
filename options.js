/* Finanzos – Seiten: Anpassen, Schutz, Bank, Bargeld */

import { planImport, readFile } from './bank.js';
import { coach, REMINDERS, TONES } from './coach.js';
import { allowance, balanceAt, catOf } from './engine.js';
import { accItems, defaultAccount, needAccount, select, sheet, toggle, toast, val } from './forms.js';
import { island } from './fx.js';
import { SECTIONS, sectionList } from './hud.js';
import { icon } from './icons.js';
import { buildHistory, guessCategory } from './parser.js';
import { commit, del, newTx, put, S as live, setting } from './store.js';
import { act, btn, empty, head, panel, row, txList, ui } from './views.js';
import { amountInput, dateLong, dateShort, daysBetween, esc, eur, eurBig, plural, sum, todayISO } from './util.js';

export const DIALS = { gruen: ['Waldgrün', '#1F4D3A'], anthrazit: ['Anthrazit', '#3A4245'], blau: ['Mitternacht', '#1E3A5C'], bordeaux: ['Bordeaux', '#5A2330'] };
const seg = (items, cur, a) => `<div class="seg" role="group">${items.map(([v, l]) => `<button type="button" class="${v === cur ? 'on' : ''}" aria-pressed="${v === cur}" ${act(a, { v })}>${l}</button>`).join('')}</div>`;
const sw = (label, key, on, sub = '') => `<label class="line"><span>${label}${sub ? `<small>${sub}</small>` : ''}</span><input type="checkbox" class="switch" data-sw="${key}"${on ? ' checked' : ''}></label>`;

/* ---------- Anpassen ---------- */

export function customize(S, today) {
  const set = S.settings, a = allowance(S, today), off = new Set(set.remindOff || []), l = sectionList(S), mode = set.allowMode || 'auto', first = coach(S, today)[0];
  return {
    title: 'Anpassen', back: '#/profil', hero: '',
    body: `${head('Zifferblatt')}${panel(`<div class="swatches" role="group">${Object.entries(DIALS).map(([k, [n, c]]) => `<button type="button" class="sw${(set.look || 'gruen') === k ? ' on' : ''}" aria-pressed="${(set.look || 'gruen') === k}" ${act('look', { v: k })}><i style="background:radial-gradient(circle at 35% 25%, #ffffff33, transparent 45%), ${c}"></i>${n}</button>`).join('')}</div>
        <div class="line"><span>Darstellung</span>${seg([['auto', 'Auto'], ['light', 'Hell'], ['dark', 'Dunkel']], set.theme || 'auto', 'theme')}</div>
        <div class="line"><span>Bewegung</span>${seg([['voll', 'Voll'], ['ruhig', 'Ruhig']], set.motion || 'voll', 'motion')}</div>`, 'form-list')}

      ${head('Heute übrig')}${panel(`<div class="now"><b>${eur(Math.abs(a.rest))}${a.rest < 0 ? ' drüber' : ''}</b><small>${eur(a.per)} am Tag</small></div>
        <div class="pad0">${seg([['auto', 'Automatisch'], ['geld', 'Kontostand'], ['limit', 'Festes Limit']], mode === 'budget' ? 'auto' : mode, 'allowMode')}</div>
        <p class="fine pad">${{ auto: 'Dein Geld bis zum nächsten Geldeingang, ohne geplante Zahlungen. Hast du ein Monatsbudget, gilt der kleinere Wert.', geld: 'Dein Geld bis zum nächsten Geldeingang, ohne geplante Zahlungen. Budgets bleiben außen vor.', limit: 'Jeden Tag derselbe Betrag, den du selbst festlegst.' }[mode === 'budget' ? 'auto' : mode]}</p>
        ${mode === 'limit' ? `<label class="line"><span>Tageslimit</span><span class="mini-money"><input data-money="dailyLimit" inputmode="decimal" value="${set.dailyLimit ? amountInput(set.dailyLimit) : ''}" placeholder="30" autocomplete="off" enterkeyhint="done"> €</span></label>` : `<label class="line"><span>Puffer, der nie angetastet wird</span><span class="mini-money"><input data-money="buffer" inputmode="decimal" value="${set.buffer ? amountInput(set.buffer) : ''}" placeholder="0" autocomplete="off" enterkeyhint="done"> €</span></label>`}`, 'form-list')}

      ${head('Erinnerungen')}${panel(`<div class="line"><span>Ton</span>${seg(Object.entries(TONES), set.tone || 'locker', 'tone')}</div><p class="sample">„${esc(first ? `${first.title}. ${first.text}` : 'Alle Erinnerungen sind aus.')}“</p>
        ${sw('Beim Öffnen anzeigen', 'oeffnen', !off.has('oeffnen'))}${sw('Nach jedem Kauf', 'kauf', !off.has('kauf'), 'Was für heute noch übrig ist')}${Object.entries(REMINDERS).filter(([k]) => k !== 'rest').map(([k, n]) => sw(n, k, !off.has(k))).join('')}`, 'form-list')}
      <p class="fine pad">Finanzos erinnert dich, sobald du die App öffnest oder etwas einträgst. Mitteilungen auf dem Sperrbildschirm kann eine App ohne eigenen Server nicht senden.</p>

      ${head('Schnellkauf')}${panel(sw('Letztes Zahlungsmittel merken', '!payLast', !!set.payLast, `Sonst startet jeder Kauf mit ${esc(defaultAccount()?.name || 'deinem Standardkonto')}`), 'form-list')}

      ${head('Übersicht')}${panel(l.map((x, i) => `<div class="line sort"><span class="mv"><button type="button" class="tb" ${act('moveSec', { id: x.id, d: -1 })} aria-label="${SECTIONS[x.id]} nach oben" ${i ? '' : 'disabled'}>${icon('arrow-up')}</button><button type="button" class="tb" ${act('moveSec', { id: x.id, d: 1 })} aria-label="${SECTIONS[x.id]} nach unten" ${i < l.length - 1 ? '' : 'disabled'}>${icon('arrow-down')}</button></span><span>${SECTIONS[x.id]}</span><input type="checkbox" class="switch" data-sec="${x.id}" aria-label="${SECTIONS[x.id]} anzeigen"${x.on ? ' checked' : ''}></div>`).join(''), 'form-list')}`,
  };
}

/* ---------- Schutz ---------- */

export function security() {
  const m = ui.lockMeta;
  return {
    title: 'Schutz', back: '#/profil', hero: '',
    body: `${m ? panel(`<div class="shield on">${icon('shield-check')}<h2>Deine Daten sind verschlüsselt</h2><p>Wer dein iPhone in die Hand bekommt, sieht ohne ${m.kind === 'pass' ? 'Passwort' : 'Code'}${m.face ? ' oder Face ID' : ''} nichts.</p></div>`)
      + head('Entsperren') + panel(`${m.face ? row({ ic: 'scan-face', tone: 'good', title: 'Face ID ist aktiv', sub: 'Antippen zum Ausschalten', a: 'faceOff', chevron: true }) : ui.canFace ? row({ ic: 'scan-face', title: 'Face ID einrichten', a: 'faceOn', chevron: true }) : ''}${row({ ic: 'key-round', title: m.kind === 'pass' ? 'Passwort ändern' : 'Code ändern', a: 'codeNew', chevron: true })}${row({ ic: 'lock', title: 'Jetzt sperren', a: 'lockNow', chevron: true })}`, 'list')
      + head('Automatisch sperren') + `<div class="pad0">${seg([['0', 'Sofort'], ['60', '1 Min.'], ['300', '5 Min.'], ['-1', 'Neustart']], String(m.auto), 'autoLock')}</div><p class="fine pad">So lange bleibt Finanzos offen, nachdem du die App verlassen hast.</p><p class="center">${btn(icon('lock-open') + 'Schutz ausschalten', 'lockOff', {}, 'btn danger ghost')}</p>`
      : panel(`<div class="shield">${icon('lock-open')}<h2>Noch ohne Code</h2><p>Leg einen Code fest. Finanzos verschlüsselt dann jeden Eintrag auf diesem iPhone. Wer die App öffnet, sieht nur den Sperrbildschirm.</p>${btn(icon('shield') + 'Code festlegen', 'lockOn', {}, 'btn wide')}</div>`)}
      ${head('Wer sieht was?')}${panel(`<div class="who"><div>${icon('smartphone')}<b>Dein iPhone</b><p>Deine Konten, Käufe und Kontoauszüge. Nur hier gespeichert${m ? ' und verschlüsselt' : ''}.</p></div>
        <div>${icon('users')}<b>Deine Freunde</b><p>Öffnen sie denselben Link, starten sie mit einer leeren App. Jedes iPhone hat seinen eigenen Speicher. Sie sehen nichts von dir, und du nichts von ihnen.</p></div>
        <div>${icon('file-text')}<b>GitHub</b><p>Nur den Programmcode, also die leere Hülle. Deine Zahlen werden nie dorthin geschickt. Die App blockiert jede Verbindung zu fremden Servern.</p></div></div>${btn(icon('share') + 'Finanzos einem Freund schicken', 'shareApp', {}, 'btn ghost wide')}<p class="fine">Verschickt wird nur der Link zur leeren App.</p>`)}
      ${panel(`<h2>Gut zu wissen</h2><ul class="dots"><li>${m?.kind === 'pass' ? 'Das Passwort kennst' : 'Den Code kennst'} nur du. Vergisst du ${m?.kind === 'pass' ? 'es' : 'ihn'}, hilft nur ein Backup.</li><li>Backups kannst du ebenfalls mit einem Passwort verschlüsseln.</li><li>Lade niemals ein Backup oder einen Kontoauszug auf GitHub hoch.</li></ul><a class="link" href="#/datenschutz">Technischer Status</a>`)}`,
  };
}

/* ---------- Bargeld ---------- */

export function cashPage(S, today) {
  const a = S.accounts.find((x) => x.type === 'bar' && !x.archived);
  if (!a) return { title: 'Bargeld', back: '#/', hero: '', body: panel(empty('banknote', 'Was ist im Geldbeutel?', 'Zähl einmal durch oder gib die Summe ein. Danach zieht Finanzos jeden Barkauf automatisch ab.', btn('Bargeld eintragen', 'countCash'))) };
  const b = balanceAt(S, a, today), l = S.transactions.filter((t) => t.accountId === a.id || t.toAccountId === a.id).sort((x, y) => y.date.localeCompare(x.date) || (y.createdAt || 0) - (x.createdAt || 0));
  const week = sum(l.filter((t) => t.type === 'expense' && daysBetween(t.date, today) < 7 && t.date <= today), (t) => t.amount), per = week / 7;
  return {
    title: 'Bargeld', back: '#/', actions: `<button type="button" class="tb" ${act('editAccount', { id: a.id })} aria-label="Bargeldkonto bearbeiten">${icon('pencil')}</button>`,
    hero: `<div class="hero small"><div class="hero-l">Im Geldbeutel</div><div class="hero-n" data-roll="cash" data-v="${b}">${eurBig(b)}</div><div class="hero-s">${week ? `${eur(week)} in den letzten 7 Tagen ausgegeben${b > 0 && per > 0 && b / per <= 45 ? `, reicht so noch etwa ${plural(Math.floor(b / per), 'Tag', 'Tage')}` : ''}` : 'In den letzten 7 Tagen nichts bar bezahlt'}</div></div>`,
    body: `<div class="grid4">${[['buyCash', 'shopping-basket', 'Bar bezahlt'], ['cashIn', 'landmark', 'Abgehoben'], ['cashGot', 'hand-coins', 'Bar bekommen'], ['countCash', 'calculator', 'Zählen']].map(([x, i, t]) => `<button type="button" ${act(x, { id: a.id })}>${icon(i)}${t}</button>`).join('')}</div>
      ${l.length ? txList(S, l, today, ui.limit, a.id) : panel(empty('receipt-text', 'Noch keine Bewegung', 'Barkäufe und Abhebungen erscheinen hier.'))}`,
  };
}

/* ---------- Bank ---------- */

export function bankPage(S, today) {
  const im = (S.settings.imports || []).slice(0, 5);
  const how = [['Sparkasse', ['Öffne in Safari das Online-Banking deiner Sparkasse. In der App selbst gibt es den Export oft nicht.', 'Wähle das Konto und den Zeitraum.', 'Tippe auf „Exportieren & Drucken“ und wähle „Excel (CSV-CAMT)“.', 'Sichere die Datei in „Dateien“ und wähle sie hier aus.']], ['Revolut', ['Öffne in der Revolut-App dein Euro-Konto und dort den Kontoauszug.', 'Wähle den Zeitraum und als Format „Excel“, nicht PDF.', 'Sichere die Datei in „Dateien“ und wähle sie hier aus.']], ['Andere Bank', ['Fast jede Bank bietet im Online-Banking einen Export der Umsätze an.', 'Wähle „CSV“, „Excel“ oder „CAMT“, nicht PDF.', 'N26, ING, DKB, Volksbank, Commerzbank und PayPal erkennt Finanzos von selbst.']]];
  return {
    title: 'Bank', back: '#/profil', hero: '',
    body: `${panel(`<div class="shield bank">${icon('file-spreadsheet')}<h2>Umsätze einlesen</h2><p>Finanzos liest den Kontoauszug direkt auf deinem iPhone, sortiert alles ein und überspringt, was schon da ist.</p><label class="btn wide">${icon('upload')}Kontoauszug wählen<input type="file" id="bankFile" accept=".csv,.xlsx,.xml,.txt,text/csv,text/plain,application/xml,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden></label></div>`)}
      ${im.length ? head('Zuletzt eingelesen') + panel(im.map((x) => row({ ic: 'file-spreadsheet', title: `${x.bank}, ${S.accounts.find((a) => a.id === x.accountId)?.name || 'Konto'}`, sub: `${dateShort(x.from, today)} bis ${dateShort(x.to, today)}, ${plural(x.neu, 'neue Buchung', 'neue Buchungen')}` })).join(''), 'list') : ''}
      ${head('So bekommst du die Datei')}${panel(how.map(([n, l], i) => `<details class="opt how-to"${i ? '' : ' open'}><summary>${n}</summary><ol>${l.map((x) => `<li>${x}</li>`).join('')}</ol></details>`).join(''))}
      ${head('Automatische Verbindung')}${panel(`<div class="state">${icon('link-2')}<div><b>Nicht verbunden</b><p>Dieses Finanzos hat keinen Zugang zu einer Bank.</p></div></div><p class="fine">Für eine direkte Verbindung braucht es einen geheimen Schlüssel. Der darf nie in eine öffentliche Webseite, sonst könnte ihn jeder benutzen. Er gehört auf einen eigenen, privaten Server, für jede Person einzeln. Diese Version hat keinen solchen Server und tut auch nicht so.</p><p class="fine">Gib deine Bank-Zugangsdaten niemals in Finanzos ein. Die App fragt nie danach.</p>`)}`,
  };
}

export async function importStatement(file) {
  if (needAccount()) return;
  if (file.size > 15e6) throw new Error('Diese Datei ist zu groß für einen Kontoauszug.');
  const parsed = await readFile(await file.arrayBuffer()), today = todayISO();
  const wanted = live.accounts.filter((a) => !a.archived && a.type !== 'bar' && a.type !== 'sonstige');
  if (!wanted.length) throw new Error('Leg zuerst das Konto an, zu dem der Auszug gehört.');
  const last = (live.settings.imports || []).find((x) => x.bank === parsed.bank)?.accountId;
  const guess0 = wanted.find((a) => a.id === last) || wanted.find((a) => a.name.toLowerCase().includes(parsed.bank.toLowerCase())) || (parsed.bank === 'PayPal' && wanted.find((a) => a.type === 'paypal')) || wanted[0];
  const hist = buildHistory(live.transactions), guess = (n, t) => guessCategory(n, t, live.categories, hist);
  let plan = null;
  sheet({
    title: parsed.bank === 'Bank' ? 'Dein Kontoauszug' : `Kontoauszug ${parsed.bank}`, primary: 'Übernehmen', cls: 'imp',
    body: `${select('Zu welchem Konto gehört er?', 'acc', accItems(guess0.id).filter(([id]) => wanted.some((a) => a.id === id)), guess0.id)}<div data-sum></div>`,
    onMount: (form) => {
      const paint = () => {
        const id = val(form, 'acc'), acc = live.accounts.find((a) => a.id === id); plan = planImport(live, parsed, id, guess);
        const p = plan, n = p.neu.length, out = sum(p.neu.filter((i) => i.tx.type === 'expense'), (i) => i.tx.amount), inc = sum(p.neu.filter((i) => i.tx.type === 'income'), (i) => i.tx.amount), old = p.neu.filter((i) => i.tx.date < acc.openingDate).length;
        const sk = [parsed.skipped.pending && `${parsed.skipped.pending} noch nicht gebucht`, parsed.skipped.currency && `${parsed.skipped.currency} in anderer Währung`, parsed.skipped.unreadable && `${parsed.skipped.unreadable} nicht lesbar`].filter(Boolean);
        const bal = parsed.balance, now = bal ? balanceAt({ ...live, transactions: merged(p) }, acc, bal.date) : 0;
        form.querySelector('[data-sum]').innerHTML = `<div class="imp-n"><b>${n}</b><span>${n === 1 ? 'neue Buchung' : 'neue Buchungen'}<small>${dateLong(p.from)} bis ${dateLong(p.to)}</small></span></div>
          <dl class="calc"><div><dt>Ausgaben</dt><dd>${eur(-out)}</dd></div><div><dt>Einnahmen</dt><dd>${eur(inc, { sign: true })}</dd></div>${p.known.length ? `<div><dt>Schon eingelesen</dt><dd>${p.known.length}</dd></div>` : ''}${p.link.length ? `<div><dt>Von dir schon eingetragen, wird verknüpft</dt><dd>${p.link.length}</dd></div>` : ''}${p.cash.length ? `<div><dt>Abhebungen, landen im Bargeld</dt><dd>${p.cash.length}</dd></div>` : ''}${p.move.length ? `<div><dt>Umbuchungen zwischen deinen Konten</dt><dd>${p.move.length}</dd></div>` : ''}${sk.length ? `<div><dt>Übersprungen</dt><dd>${sk.join(', ')}</dd></div>` : ''}</dl>
          ${old ? `<p class="fine">${old === 1 ? 'Eine Buchung liegt' : `${old} Buchungen liegen`} vor deinem Startstand vom ${dateLong(acc.openingDate)}. ${old === 1 ? 'Sie zählt' : 'Sie zählen'} in Auswertungen, der Kontostand bleibt richtig.</p>` : ''}
          ${bal && bal.date >= acc.openingDate && now !== bal.amount ? toggle(`Kontostand auf ${eur(bal.amount)} setzen`, 'setbal', true, `So steht er im Auszug am ${dateLong(bal.date)}. Finanzos käme auf ${eur(now)}.`) : ''}
          ${n ? `<h3 class="imp-h">Vorschau</h3><div class="panel list">${p.neu.slice(0, 6).map((i) => row({ ic: catOf(live, i.tx.categoryId)?.icon || 'tag', tone: i.tx.type === 'income' ? 'in' : '', title: i.tx.merchant, sub: `${dateShort(i.tx.date, today)}, ${esc(catOf(live, i.tx.categoryId)?.name || '')}`, value: eur(i.tx.type === 'income' ? i.tx.amount : -i.tx.amount, { sign: true }), vtone: i.tx.type === 'income' ? 'in' : '' })).join('')}</div>${n > 6 ? `<p class="fine center">und ${n - 6} weitere</p>` : ''}` : ''}`;
      };
      const merged = (p) => { const m = new Map(live.transactions.map((t) => [t.id, t])); for (const i of p.items) if (i.tx) m.set(i.tx.id, i.tx); return [...m.values()]; };
      form._merged = merged; paint(); form.elements.acc.addEventListener('change', paint);
    },
    onSubmit: async (form) => {
      const id = val(form, 'acc'), acc = live.accounts.find((a) => a.id === id), txs = plan.items.filter((i) => i.tx).map((i) => i.tx), old = new Map(live.transactions.map((t) => [t.id, t])), before = live.settings.imports || [];
      const ops = txs.map((t) => put('transactions', t)); let adj = null;
      if (form.elements.setbal?.checked) { const d = parsed.balance.amount - balanceAt({ ...live, transactions: form._merged(plan) }, acc, parsed.balance.date); if (d) { adj = newTx({ type: 'adjust', amount: d, date: parsed.balance.date, accountId: id, note: `Kontostand laut ${parsed.bank}`, source: 'bank' }); ops.push(put('transactions', adj)); } }
      if (!ops.length) { toast('Alles aus diesem Auszug ist schon da.'); return; }
      ops.push(setting('imports', [{ bank: parsed.bank, accountId: id, from: plan.from, to: plan.to, neu: plan.neu.length, at: today }, ...before].slice(0, 10)));
      await commit(ops);
      const back = [...txs.map((t) => (old.has(t.id) ? put('transactions', old.get(t.id)) : del('transactions', t.id))), ...(adj ? [del('transactions', adj.id)] : []), setting('imports', before)];
      island({ title: `${plural(plan.neu.length + plan.cash.length, 'Buchung', 'Buchungen')} übernommen`, text: [plan.link.length && `${plan.link.length} verknüpft`, plan.move.length && `${plan.move.length} als Umbuchung erkannt`].filter(Boolean).join(', ') || `${parsed.bank} ist eingelesen`, icon: 'file-spreadsheet', ms: 6000, action: { label: 'Rückgängig', run: () => commit(back).then(() => toast('Import zurückgenommen')).catch((e) => toast(e.message)) } });
    },
  });
}
