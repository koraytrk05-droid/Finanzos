/* Finanzos – Sperrbildschirm und Einrichtung des Schutzes */

import { sheet, toast } from './forms.js';
import { bindKeypad, burst, dialScale, island, keypad, mountDial, ripple, still } from './fx.js';
import { icon } from './icons.js';
import { addFace, changeCode, faceAvailable, noteFail, noteOk, openWithCode, openWithFace, waitLeft, weakPin, WrongCode } from './lock.js';
import * as st from './store.js';

const LEN = 6;
const dots = (n) => `<div class="pins" aria-hidden="true">${Array.from({ length: LEN }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</div>`;

/* ---------- Sperrbildschirm ---------- */

let host = null, timer = 0;
export const isShown = () => !!host;

export function showLock(meta, { onOpen, onWipe }) {
  if (host) return;
  document.querySelectorAll('dialog[open]').forEach((d) => { d.close(); d.remove(); });
  document.documentElement.classList.remove('locked');
  host = document.createElement('div'); host.id = 'lock'; host.setAttribute('role', 'dialog'); host.setAttribute('aria-label', 'Finanzos ist gesperrt');
  const pin = meta.kind !== 'pass';
  host.innerHTML = `<div class="lock-bg" data-dial data-mood="0"><div class="dial lock-dial">${dialScale(0)}<span class="dial-in">${icon('lock')}</span></div></div>
    <div class="lock-in"><h1>Finanzos</h1><p class="lock-msg" aria-live="polite">${pin ? 'Code eingeben' : 'Passwort eingeben'}</p>
    ${pin ? `${dots(0)}${keypad(meta.face ? icon('scan-face') : '', 'Mit Face ID entsperren')}` : `<form class="lock-pw"><input type="password" class="input" name="pw" autocomplete="current-password" aria-label="Passwort" enterkeyhint="go"><button class="btn">Entsperren</button></form>${meta.face ? `<button type="button" class="btn ghost face">${icon('scan-face')}Face ID</button>` : ''}`}
    <button type="button" class="link quiet forgot">Code vergessen?</button></div>`;
  document.body.append(host); document.body.classList.add('is-locked');
  mountDial(host);
  const msg = host.querySelector('.lock-msg'), lines = [...host.querySelectorAll('.scale line')], light = (n) => lines.forEach((l, i) => l.classList.toggle('on', i < (n / LEN) * lines.length));
  let code = '', busy = false;
  const say = (t, bad) => { msg.textContent = t; msg.classList.toggle('bad', !!bad); };
  const tick = () => { clearTimeout(timer); const w = waitLeft(); if (!host) return; const off = w > 0; host.querySelectorAll('.pad-k button, .lock-pw input, .lock-pw button').forEach((b) => { if (b.dataset.k !== 'x') b.disabled = off; }); if (off) { say(`Zu viele Versuche. Noch ${w >= 60 ? Math.ceil(w / 60) + ' Min.' : w + ' s'} warten`, true); timer = setTimeout(tick, 1000); } else if (/warten/.test(msg.textContent)) say(pin ? 'Code eingeben' : 'Passwort eingeben'); };
  const done = async (key) => {
    noteOk(); st.unlockWith(key); light(LEN); ripple(); host.classList.add('open'); clearTimeout(timer);
    const h = host; host = null;
    try { await onOpen(); } finally { document.body.classList.remove('is-locked'); setTimeout(() => h.remove(), still() ? 0 : 480); }
  };
  const tryCode = async (secret) => {
    if (busy || waitLeft()) return; busy = true; say('Wird geöffnet …');
    try { await done(await openWithCode(meta, secret)); }
    catch (e) {
      if (!(e instanceof WrongCode)) { say(e.message, true); busy = false; return; }
      noteFail(); code = ''; if (host) { const p = host.querySelector('.pins, .lock-pw'); p.classList.remove('shake'); void p.offsetWidth; p.classList.add('shake'); if (pin) paint(); say('Das war nicht richtig', true); tick(); }
    }
    busy = false;
  };
  const face = async () => { if (busy) return; busy = true; try { const k = await openWithFace(meta); busy = false; await done(k); } catch (e) { busy = false; if (!host) return; say(e.name === 'NotAllowedError' || e.name === 'AbortError' ? 'Face ID abgebrochen' : e.message, e.name !== 'NotAllowedError'); } };
  const paint = () => { host?.querySelectorAll('.pins i').forEach((n, i) => n.classList.toggle('on', i < code.length)); light(code.length); };
  if (pin) {
    bindKeypad(host, (k) => { if (busy) return; if (k === 'x') return void face(); if (waitLeft()) return tick(); if (/warten|richtig|abgebrochen/.test(msg.textContent)) say('Code eingeben'); code = k === 'del' ? code.slice(0, -1) : (code + k).slice(0, LEN); paint(); if (code.length === LEN) tryCode(code); });
    host._key = (e) => { if (!host) return removeEventListener('keydown', host?._key); if (/^\d$/.test(e.key)) { if (!busy && !waitLeft()) { code = (code + e.key).slice(0, LEN); paint(); if (code.length === LEN) tryCode(code); } } else if (e.key === 'Backspace') { code = code.slice(0, -1); paint(); } };
    const onKey = host._key; const wrap = (e) => { if (!host) return removeEventListener('keydown', wrap); onKey(e); }; addEventListener('keydown', wrap);
  } else { host.querySelector('.lock-pw').onsubmit = (e) => { e.preventDefault(); const v = e.target.elements.pw.value; if (v) tryCode(v); }; const b = host.querySelector('.face'); if (b) b.onclick = face; }
  host.querySelector('.forgot').onclick = () => sheet({
    title: 'Code vergessen?', primary: 'Alles löschen und neu starten', cls: 'ask-danger',
    body: `<p>Der Code ist nirgends gespeichert, auch nicht bei mir oder bei GitHub. Ohne ihn${meta.face ? ' oder Face ID' : ''} lassen sich die Daten auf diesem iPhone nicht mehr öffnen.</p><p>Hast du ein Backup, starte neu und spiele es danach wieder ein.</p><div class="f"><label class="f-l">Tippe zur Bestätigung LÖSCHEN</label><input class="input" name="w" autocomplete="off" autocapitalize="characters"></div>`,
    onSubmit: async (form) => { if (form.elements.w.value.trim().toUpperCase() !== 'LÖSCHEN') { toast('Zur Bestätigung bitte LÖSCHEN eintippen.'); return false; } await st.wipe(); noteOk(); const h = host; host = null; h?.remove(); document.body.classList.remove('is-locked'); await onWipe(); },
  });
  tick();
  if (meta.face && !waitLeft()) setTimeout(() => host && !document.hidden && face(), 350);
}

/* ---------- Code festlegen ---------- */

/* Fragt einen neuen Code zweimal ab. -> { secret, kind } oder null */
export function chooseCode(title = 'Code festlegen') {
  return new Promise((res) => {
    let first = null, code = '', kind = 'pin', got = null, closeIt = null;
    const { form } = sheet({
      title, cls: 'codes', body: `<div data-pin><p class="center codes-t" aria-live="polite">Wähle ${LEN} Ziffern, die nur du kennst</p>${dots(0)}${keypad('', '')}<p class="center"><button type="button" class="link" data-kind>Lieber ein Passwort</button></p></div>
        <div data-pass hidden><div class="f"><label class="f-l">Passwort, mindestens 8 Zeichen</label><input class="input" type="password" name="p1" autocomplete="new-password"></div><div class="f"><label class="f-l">Noch einmal</label><input class="input" type="password" name="p2" autocomplete="new-password"></div><button type="button" class="btn wide" data-okpass>Übernehmen</button><p class="center"><button type="button" class="link" data-kind>Lieber ${LEN} Ziffern</button></p></div>`,
      onMount: (_, close) => { closeIt = close; }, onClose: () => res(got),
    });
    const q = (s) => form.querySelector(s), t = q('.codes-t'), paint = () => form.querySelectorAll('.pins i').forEach((n, i) => n.classList.toggle('on', i < code.length));
    const nope = (m) => { t.textContent = m; t.classList.add('bad'); const p = q('.pins'); p.classList.remove('shake'); void p.offsetWidth; p.classList.add('shake'); };
    bindKeypad(form, (k) => {
      if (code.length >= LEN && k !== 'del') return;
      code = k === 'del' ? code.slice(0, -1) : code + k; t.classList.remove('bad'); paint();
      if (code.length < LEN) return;
      setTimeout(() => {
        const c = code; code = '';
        if (!first) { if (weakPin(c)) nope('Zu leicht zu erraten. Nimm einen anderen.'); else { first = c; t.textContent = 'Zur Sicherheit noch einmal'; } }
        else if (first !== c) { first = null; nope('Die Codes waren verschieden. Fang noch einmal an.'); }
        else { got = { secret: c, kind }; closeIt(); }
        paint();
      }, 140);
    });
    form.querySelectorAll('[data-kind]').forEach((b) => { b.onclick = () => { kind = kind === 'pin' ? 'pass' : 'pin'; q('[data-pin]').hidden = kind !== 'pin'; q('[data-pass]').hidden = kind === 'pin'; first = null; code = ''; paint(); }; });
    q('[data-okpass]').onclick = () => { const a = form.elements.p1.value, b = form.elements.p2.value; if (a.length < 8) return toast('Das Passwort braucht mindestens 8 Zeichen.'); if (a !== b) return toast('Die Passwörter sind verschieden.'); got = { secret: a, kind }; closeIt(); };
    form.addEventListener('submit', (e) => e.preventDefault());
  });
}

/* Aktuellen Code bestätigen. -> secret oder null */
export function confirmCode(meta, title) {
  return new Promise((res) => {
    let code = '', got = null, closeIt = null, busy = false; const pin = meta.kind !== 'pass';
    const { form } = sheet({
      title, cls: 'codes', body: pin ? `<p class="center codes-t" aria-live="polite">Gib deinen aktuellen Code ein</p>${dots(0)}${keypad('', '')}` : `<div class="f"><label class="f-l">Aktuelles Passwort</label><input class="input" type="password" name="p1" autocomplete="current-password"></div><button type="button" class="btn wide" data-okpass>Weiter</button><p class="center codes-t"></p>`,
      onMount: (_, close) => { closeIt = close; }, onClose: () => res(got),
    });
    const t = form.querySelector('.codes-t'), paint = () => form.querySelectorAll('.pins i').forEach((n, i) => n.classList.toggle('on', i < code.length));
    const check = async (s) => {
      if (busy) return; if (waitLeft()) { t.textContent = `Bitte ${waitLeft()} s warten`; code = ''; paint(); return; } busy = true;
      try { await openWithCode(meta, s); noteOk(); got = s; closeIt(); } catch (e) { if (e instanceof WrongCode) noteFail(); t.textContent = e.message; t.classList.add('bad'); code = ''; paint(); }
      busy = false;
    };
    if (pin) bindKeypad(form, (k) => { if (busy) return; code = k === 'del' ? code.slice(0, -1) : (code + k).slice(0, LEN); paint(); if (code.length === LEN) check(code); });
    else form.querySelector('[data-okpass]').onclick = () => check(form.elements.p1.value);
    form.addEventListener('submit', (e) => e.preventDefault());
  });
}

/* ---------- Abläufe ---------- */

export async function setupLock(after) {
  const c = await chooseCode(); if (!c) return null;
  const meta = await st.enableLock(c.secret, c.kind);
  after?.(meta); burst(innerWidth / 2, innerHeight * 0.3, 60);
  island({ title: 'Schutz ist aktiv', text: 'Deine Daten sind jetzt verschlüsselt.', icon: 'shield-check' });
  if (await faceAvailable()) {
    await new Promise((res) => sheet({
      title: 'Mit Face ID öffnen?', primary: 'Face ID einrichten', body: `<div class="empty"><span class="badge big">${icon('scan-face')}</span><p>Dann reicht ein Blick aufs iPhone. Dein Code funktioniert weiterhin.</p></div>`,
      onSubmit: async () => { const m = await enrol(meta, c.secret); if (m) after?.(m); }, onClose: res,
    }));
  }
  return meta;
}
async function enrol(meta, secret) {
  try { const m = await addFace(meta, secret); await st.saveLock(m); island({ title: 'Face ID ist eingerichtet', icon: 'scan-face' }); return m; }
  catch (e) { toast(e.name === 'NotAllowedError' ? 'Face ID wurde abgebrochen. Du kannst es später unter Schutz nachholen.' : e.message); return null; }
}
export async function enableFace(meta, after) { const s = await confirmCode(meta, 'Face ID einrichten'); if (!s) return; const m = await enrol(meta, s); if (m) after(m); }
export async function removeFace(meta, after) { const m = { ...meta, face: null }; await st.saveLock(m); after(m); toast('Face ID ist ausgeschaltet'); }
export async function newCode(meta, after) {
  const old = await confirmCode(meta, 'Code ändern'); if (!old) return;
  const c = await chooseCode('Neuer Code'); if (!c) return;
  const m = await changeCode(meta, old, c.secret, c.kind); await st.saveLock(m); after(m); island({ title: 'Code geändert', icon: 'key-round' });
}
export async function dropLock(meta, after) { const s = await confirmCode(meta, 'Schutz ausschalten'); if (!s) return; await st.disableLock(); after(null); toast('Schutz ausgeschaltet. Die Daten liegen wieder unverschlüsselt auf dem iPhone.'); }
export async function autoLock(meta, seconds, after) { const m = { ...meta, auto: seconds }; await st.saveLock(m); after(m); }
