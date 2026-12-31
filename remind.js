/* Finanzos – Erinnerungen außerhalb der App: Kalenderdatei (.ics) und Liste zum Kopieren.
   Eine Web-App ohne eigenen Server kann keine Mitteilungen senden, solange sie geschlossen ist. Der Kalender kann das. */

import { INTERVALS } from './data.js';
import { contractRuns, monthlyOf } from './engine.js';
import { addDays, dateLong, eur, sum } from './util.js';

const bills = (S, today) => S.contracts.filter((c) => c.nextPayment && contractRuns(c, c.nextPayment)).sort((a, b) => a.nextPayment.localeCompare(b.nextPayment));
const flat = (d) => d.replace(/-/g, ''), txt = (s) => String(s).replace(/([\\;,])/g, '\\$1').replace(/\n/g, '\\n');
/* Zeilen dürfen höchstens 75 Byte lang sein */
function fold(line) { const out = [], enc = new TextEncoder(); let cur = '', n = 0; for (const ch of line) { const b = enc.encode(ch).length; if (n + b > 73) { out.push(cur); cur = ' '; n = 1; } cur += ch; n += b; } out.push(cur); return out.join('\r\n'); }

export function rule(c) {
  const iv = INTERVALS[c.interval], day = c.anchorDay || +c.nextPayment.slice(8), end = c.lastOn || c.endsOn; if (iv.once) return null;
  let r = iv.days ? `FREQ=WEEKLY;INTERVAL=${iv.days / 7}` : iv.months === 12 ? 'FREQ=YEARLY' : `FREQ=MONTHLY;INTERVAL=${iv.months}`;
  /* 31. gibt es nicht jeden Monat: dann gilt der letzte Tag */
  if (iv.months && iv.months < 12) r += day <= 28 ? `;BYMONTHDAY=${day}` : `;BYMONTHDAY=${[28, 29, 30, 31].filter((x) => x <= day).join(',')};BYSETPOS=-1`;
  return r + (end ? `;UNTIL=${flat(end)}` : '');
}

export function calendarFile(S, today, days = 3, now = new Date()) {
  const stamp = now.toISOString().replace(/[-:]|\.\d+/g, ''), L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Finanzos//DE', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  for (const c of bills(S, today)) {
    const r = rule(c), title = `${c.provider} bezahlen: ${eur(c.amount, { show: true }).replace(/\u00a0/g, ' ')}`;
    L.push('BEGIN:VEVENT', `UID:${c.id}@finanzos`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${flat(c.nextPayment)}`, `DTEND;VALUE=DATE:${flat(addDays(c.nextPayment, 1))}`, `SUMMARY:${txt(title)}`, ...(r ? ['RRULE:' + r] : []), 'TRANSP:TRANSPARENT');
    /* Ganztägige Termine beginnen um 0 Uhr, erinnert wird um 9 Uhr */
    for (const n of [...new Set([days, 1])]) L.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${txt(title)}`, `TRIGGER:-P${n > 1 ? n - 1 + 'D' : ''}T15H`, 'END:VALARM');
    L.push('END:VEVENT');
  }
  L.push('END:VCALENDAR');
  return L.map(fold).join('\r\n') + '\r\n';
}

export function billText(S, today, days = 3) {
  const l = bills(S, today), nb = (s) => s.replace(/\u00a0/g, ' ');
  return nb(`Erinnere mich bitte jeweils ${days > 1 ? `${days} Tage und 1 Tag` : '1 Tag'} vorher an diese Rechnungen:\n${l.map((c) => `- ${c.provider}: ${eur(c.amount, { show: true })} am ${dateLong(c.nextPayment)}${INTERVALS[c.interval].once ? ' (einmalig)' : `, ${INTERVALS[c.interval].name.replace(/^./, (x) => x.toLowerCase())}`}`).join('\n')}\nZusammen ${eur(sum(l, (c) => monthlyOf(c.amount, c.interval)), { show: true })} im Monat.`);
}
export const hasBills = (S, today) => bills(S, today).length;
