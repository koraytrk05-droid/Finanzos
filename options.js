/* Finanzos – Seiten: Anpassen, Schutz, Bargeld */

import { coach, remindDays, REMINDERS, TONES } from './coach.js';
import { balanceAt, cashAccount } from './engine.js';
import { SECTIONS, sectionList } from './hud.js';
import { icon } from './icons.js';
import { act, btn, empty, head, outside, panel, row, txList, ui } from './views.js';
import { daysBetween, esc, eur, eurBig, plural, sum } from './util.js';

export const DIALS = { gruen: ['Waldgrün', '#1F4D3A'], anthrazit: ['Anthrazit', '#3A4245'], blau: ['Mitternacht', '#1E3A5C'], bordeaux: ['Bordeaux', '#5A2330'] };
const seg = (items, cur, a) => `<div class="seg" role="group">${items.map(([v, l]) => `<button type="button" class="${v === cur ? 'on' : ''}" aria-pressed="${v === cur}" ${act(a, { v })}>${l}</button>`).join('')}</div>`;
const sw = (label, key, on, sub = '') => `<label class="line"><span>${label}${sub ? `<small>${sub}</small>` : ''}</span><input type="checkbox" class="switch" data-sw="${key}"${on ? ' checked' : ''}></label>`;

/* ---------- Anpassen ---------- */

export function customize(S, today) {
  const set = S.settings, off = new Set(set.remindOff || []), l = sectionList(S), first = coach(S, today)[0], days = remindDays(S);
  return {
    title: 'Anpassen', back: '#/profil', hero: '',
    body: `${head('Erinnerungen')}${panel(`<div class="line"><span>An Rechnungen erinnern</span></div><div class="seg" role="group">${[['1', '1 Tag vorher'], ['2', '2 Tage'], ['3', '3 Tage']].map(([v, t]) => `<button type="button" class="${+v === days ? 'on' : ''}" aria-pressed="${+v === days}" ${act('remindDays', { v })}>${t}</button>`).join('')}</div><p class="fine pad">Ab dann siehst du die Rechnung jeden Tag oben in der Übersicht und beim Öffnen, bis du „Bezahlt“ tippst.</p>
        <div class="line"><span>Ton</span>${seg(Object.entries(TONES), set.tone || 'locker', 'tone')}</div><p class="sample">„${esc(first ? `${first.title}. ${first.text}` : 'Gerade steht nichts an.')}“</p>
        ${sw('Beim Öffnen anzeigen', 'oeffnen', !off.has('oeffnen'))}${Object.entries(REMINDERS).map(([k, n]) => sw(n, k, !off.has(k))).join('')}`, 'form-list')}
      ${outside(S, today) || '<p class="fine pad">Sobald du Verträge mit Zahltag eingetragen hast, kannst du sie hier auch an den Kalender oder die App Erinnerungen weitergeben.</p>'}

      ${head('Zifferblatt')}${panel(`<div class="swatches" role="group">${Object.entries(DIALS).map(([k, [n, c]]) => `<button type="button" class="sw${(set.look || 'gruen') === k ? ' on' : ''}" aria-pressed="${(set.look || 'gruen') === k}" ${act('look', { v: k })}><i style="background:radial-gradient(circle at 35% 25%, #ffffff33, transparent 45%), ${c}"></i>${n}</button>`).join('')}</div>
        <div class="line"><span>Darstellung</span>${seg([['auto', 'Auto'], ['light', 'Hell'], ['dark', 'Dunkel']], set.theme || 'auto', 'theme')}</div>
        <div class="line"><span>Bewegung</span>${seg([['voll', 'Voll'], ['ruhig', 'Ruhig']], set.motion || 'voll', 'motion')}</div>`, 'form-list')}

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
      ${head('Wer sieht was?')}${panel(`<div class="who"><div>${icon('smartphone')}<b>Dein iPhone</b><p>Dein Bargeld, deine Käufe und Verträge. Nur hier gespeichert${m ? ' und verschlüsselt' : ''}.</p></div>
        <div>${icon('users')}<b>Deine Freunde</b><p>Öffnen sie denselben Link, starten sie mit einer leeren App. Jedes iPhone hat seinen eigenen Speicher. Sie sehen nichts von dir, und du nichts von ihnen.</p></div>
        <div>${icon('file-text')}<b>GitHub</b><p>Nur den Programmcode, also die leere Hülle. Deine Zahlen werden nie dorthin geschickt. Die App blockiert jede Verbindung zu fremden Servern.</p></div></div>${btn(icon('share') + 'Finanzos einem Freund schicken', 'shareApp', {}, 'btn ghost wide')}<p class="fine">Verschickt wird nur der Link zur leeren App.</p>`)}
      ${panel(`<h2>Gut zu wissen</h2><ul class="dots"><li>${m?.kind === 'pass' ? 'Das Passwort kennst' : 'Den Code kennst'} nur du. Vergisst du ${m?.kind === 'pass' ? 'es' : 'ihn'}, hilft nur ein Backup.</li><li>Backups kannst du ebenfalls mit einem Passwort verschlüsseln.</li><li>Lade niemals ein Backup auf GitHub hoch.</li></ul><a class="link" href="#/datenschutz">Technischer Status</a>`)}`,
  };
}

/* ---------- Bargeld ---------- */

export function cashPage(S, today) {
  const a = cashAccount(S);
  if (!a) return { title: 'Bargeld', back: '#/', hero: '', body: panel(empty('banknote', 'Was ist im Geldbeutel?', 'Zähl einmal durch oder gib die Summe ein. Danach zieht Finanzos jeden Kauf automatisch ab.', btn('Bargeld eintragen', 'countCash'))) };
  const b = balanceAt(S, a, today), l = S.transactions.filter((t) => t.accountId === a.id || t.toAccountId === a.id).sort((x, y) => y.date.localeCompare(x.date) || (y.createdAt || 0) - (x.createdAt || 0));
  const week = sum(l.filter((t) => t.type === 'expense' && !t.contractId && daysBetween(t.date, today) < 7 && t.date <= today), (t) => t.amount), per = week / 7;
  return {
    title: 'Bargeld', back: '#/',
    hero: `<div class="hero small"><div class="hero-l">Im Geldbeutel</div><div class="hero-n" data-roll="cash" data-v="${b}">${eurBig(b)}</div><div class="hero-s">${week ? `${eur(week)} in den letzten 7 Tagen ausgegeben${b > 0 && per > 0 && b / per <= 45 ? `, reicht so noch etwa ${plural(Math.floor(b / per), 'Tag', 'Tage')}` : ''}` : 'In den letzten 7 Tagen nichts ausgegeben'}</div></div>`,
    body: `<div class="grid4 g3">${[['newTx', 'shopping-basket', 'Gekauft', {}], ['newTx', 'hand-coins', 'Bekommen', { t: 'income' }], ['countCash', 'calculator', 'Zählen', {}]].map(([x, i, t, d]) => `<button type="button" ${act(x, d)}>${icon(i)}${t}</button>`).join('')}</div>
      ${l.length ? txList(S, l, today, ui.limit) : panel(empty('receipt-text', 'Noch keine Bewegung', 'Käufe und Geld, das du bekommst, erscheinen hier.'))}`,
  };
}
