/* Finanzos – Diagramme als SVG, ohne fremde Bibliothek.
   Jedes Diagramm lässt sich mit dem Finger abfahren; die Werte stehen zusätzlich als Tabelle bereit. */

import { dateLong, esc, eur, eurAxis, monthName, monthShort, pct, sum } from './util.js';

let pending = new Map(), seq = 0, live = [];
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/* Platzhalter für die Seite; gezeichnet wird nach dem Einfügen */
export function chart(type, cfg) {
  const id = 'ch' + ++seq;
  pending.set(id, { type, cfg });
  return `<div class="chart chart-${type} ${cfg.cls || ''}" id="${id}" style="height:${cfg.height || 190}px" role="img" aria-label="${esc(cfg.label || 'Diagramm')}"></div>`;
}

const ro = new ResizeObserver((entries) => {
  for (const e of entries) {
    const l = live.find((x) => x.el === e.target);
    if (l && Math.abs(l.w - e.contentRect.width) > 1) { l.w = e.contentRect.width; draw(l, false); }
  }
});

export function mountCharts(root, animate = true) {
  live = live.filter((l) => { if (l.el.isConnected) return true; ro.unobserve(l.el); return false; });
  for (const [id, p] of pending) {
    const el = root.querySelector('#' + id) || document.getElementById(id);
    if (!el) continue;
    const l = { el, ...p, w: el.clientWidth };
    live.push(l);
    draw(l, animate && !still());
    ro.observe(el);
  }
  pending = new Map();
}

function draw(l, animate) {
  const { el, type, cfg } = l, W = el.clientWidth, H = cfg.height || 190;
  if (!W) return;
  el.innerHTML = '';
  ({ line, bars2, bars1, curve, rings })[type](el, cfg, W, H, animate);
}

/* ---------- Werkzeuge ---------- */

const f1 = (n) => n.toFixed(1);

function ticks(min, max, n = 3) {
  if (min === max) { max = min + 10000; }
  const raw = (max - min) / n, mag = 10 ** Math.floor(Math.log10(raw)), r = raw / mag;
  const step = (r <= 1 ? 1 : r <= 2 ? 2 : r <= 2.5 ? 2.5 : r <= 5 ? 5 : 10) * mag;
  const a = Math.floor(min / step) * step, out = [];
  for (let v = a; v < max + step * 0.999; v += step) out.push(Math.round(v));
  return out;
}

/* Weiche Linie ohne Überschwingen (monotone Interpolation) */
function smooth(p) {
  if (p.length < 3) return 'M' + p.map(([x, y]) => `${f1(x)} ${f1(y)}`).join('L');
  const n = p.length, dx = [], m = [], t = [];
  for (let i = 0; i < n - 1; i++) { dx[i] = p[i + 1][0] - p[i][0]; m[i] = (p[i + 1][1] - p[i][1]) / dx[i]; }
  t[0] = m[0]; t[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (3 * (dx[i - 1] + dx[i])) / ((2 * dx[i] + dx[i - 1]) / m[i - 1] + (dx[i] + 2 * dx[i - 1]) / m[i]);
  let d = `M${f1(p[0][0])} ${f1(p[0][1])}`;
  for (let i = 0; i < n - 1; i++) d += `C${f1(p[i][0] + dx[i] / 3)} ${f1(p[i][1] + (t[i] * dx[i]) / 3)} ${f1(p[i + 1][0] - dx[i] / 3)} ${f1(p[i + 1][1] - (t[i + 1] * dx[i]) / 3)} ${f1(p[i + 1][0])} ${f1(p[i + 1][1])}`;
  return d;
}
const straight = (p) => 'M' + p.map(([x, y]) => `${f1(x)} ${f1(y)}`).join('L');

/* Säule mit runder Oberkante und gerader Grundlinie, auch nach unten */
function col(x, w, y0, y1) {
  const h = Math.abs(y1 - y0), r = Math.min(4, w / 2, h), s = y1 < y0 ? 1 : -1;
  if (h < 0.5) return '';
  return `M${f1(x)} ${f1(y0)}V${f1(y1 + s * r)}Q${f1(x)} ${f1(y1)} ${f1(x + r)} ${f1(y1)}H${f1(x + w - r)}Q${f1(x + w)} ${f1(y1)} ${f1(x + w)} ${f1(y1 + s * r)}V${f1(y0)}Z`;
}

function grid(ts, y, W, L, fmt) {
  return ts.map((t) => `<line class="grid${t === 0 ? ' zero' : ''}" x1="${L}" x2="${W}" y1="${f1(y(t))}" y2="${f1(y(t))}"/><text class="ax" x="${L - 8}" y="${f1(y(t) + 3.5)}" text-anchor="end">${fmt(t)}</text>`).join('');
}

/* Hinweisfenster: Werte zuerst, Namen dahinter. Texte werden nie als HTML eingefügt. */
function tipFor(el) {
  const tip = document.createElement('div');
  tip.className = 'ctip'; tip.hidden = true; el.append(tip);
  return {
    show(x, title, rows) {
      tip.replaceChildren();
      const h = document.createElement('div'); h.className = 'ctip-h'; h.textContent = title; tip.append(h);
      for (const r of rows) {
        const d = document.createElement('div'); d.className = 'ctip-r';
        if (r.key) { const k = document.createElement('i'); k.className = 'key ' + r.key; d.append(k); }
        const b = document.createElement('b'); b.textContent = r.value; d.append(b);
        if (r.name) { const s = document.createElement('span'); s.textContent = r.name; d.append(s); }
        tip.append(d);
      }
      tip.hidden = false;
      const w = tip.offsetWidth, W = el.clientWidth;
      tip.style.transform = `translate(${Math.max(0, Math.min(W - w, x - w / 2))}px, 0)`;
    },
    hide() { tip.hidden = true; },
  };
}

/* Finger oder Maus waagerecht verfolgen; senkrechtes Scrollen bleibt möglich */
function scrub(el, n, xs, on, off) {
  const at = (e) => {
    const x = e.clientX - el.getBoundingClientRect().left;
    let best = 0;
    for (let i = 1; i < n; i++) if (Math.abs(xs(i) - x) < Math.abs(xs(best) - x)) best = i;
    on(best);
  };
  el.onpointerdown = at;
  el.onpointermove = (e) => { if (e.pointerType === 'mouse' || e.buttons || e.pressure) at(e); };
  el.onpointerup = (e) => { if (e.pointerType !== 'mouse') setTimeout(off, 1400); };
  el.onpointerleave = el.onpointercancel = () => off();
}

/* ---------- Linie (Vermögen) ---------- */

function line(el, c, W, H, anim) {
  const P = c.points, hero = c.hero, L = hero ? 0 : 46, R = hero ? 10 : 8, T = hero ? 10 : 12, B = hero ? 8 : 24;
  let lo = Math.min(...P.map((p) => p.value)), hi = Math.max(...P.map((p) => p.value));
  let ts = [];
  if (hero) { const pad = Math.max((hi - lo) * 0.08, 100); lo -= pad; hi += pad; } else { ts = ticks(lo, hi); lo = ts[0]; hi = ts[ts.length - 1]; }
  const x = (i) => L + (P.length < 2 ? (W - L - R) : (i / (P.length - 1)) * (W - L - R)), y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const pts = P.map((p, i) => [x(i), y(p.value)]), d = P.length > 1 ? smooth(pts) : `M${L} ${f1(pts[0][1])}H${f1(W - R)}`;
  const e = pts[pts.length - 1], base = H - B;
  let labels = '';
  if (!hero && P.length > 1) {
    const idx = [0, Math.floor((P.length - 1) / 2), P.length - 1];
    labels = idx.map((i, k) => `<text class="ax" x="${f1(x(i))}" y="${H - 5}" text-anchor="${['start', 'middle', 'end'][k]}">${esc(c.xLabel(P[i]))}</text>`).join('');
  }
  el.insertAdjacentHTML('beforeend', `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
    ${grid(ts, y, W, L, eurAxis)}${labels}
    <path class="area ${c.tone}" d="${d}L${f1(e[0])} ${base}L${L} ${base}Z"/>
    <path class="ln ${c.tone}${anim ? ' draw' : ''}" d="${d}" pathLength="1"/>
    <line class="cross" y1="${T}" y2="${base}" visibility="hidden"/>
    <circle class="dot ${c.tone}${anim ? ' pop' : ''}" cx="${f1(e[0])}" cy="${f1(e[1])}" r="4.5"/></svg>`);
  if (P.length < 2) return;
  const cross = el.querySelector('.cross'), dot = el.querySelector('.dot'), tip = hero ? null : tipFor(el);
  scrub(el, P.length, x, (i) => {
    cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); cross.setAttribute('visibility', 'visible');
    dot.setAttribute('cx', pts[i][0]); dot.setAttribute('cy', pts[i][1]);
    if (hero) c.onScrub?.(P[i]); else tip.show(x(i), dateLong(P[i].date), [{ value: eur(P[i].value) }]);
  }, () => {
    cross.setAttribute('visibility', 'hidden'); dot.setAttribute('cx', e[0]); dot.setAttribute('cy', e[1]);
    if (hero) c.onScrub?.(null); else tip.hide();
  });
}

/* ---------- Einnahmen und Ausgaben je Monat ---------- */

function bars2(el, c, W, H, anim) {
  const M = c.months, L = 46, T = 10, B = 24, hi = Math.max(1, ...M.map((m) => Math.max(m.income, m.expense)));
  const ts = ticks(0, hi), top = ts[ts.length - 1], y = (v) => T + (1 - v / top) * (H - T - B), band = (W - L) / M.length;
  const bw = Math.min(16, Math.max(3, (band - 8) / 2)), x = (i) => L + band * (i + 0.5);
  const every = band < 26 ? 2 : 1;
  el.insertAdjacentHTML('beforeend', `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${grid(ts, y, W, L, eurAxis)}
    ${M.map((m, i) => `<g class="band" data-i="${i}">
      <path class="bar green${anim ? ' grow' : ''}" style="--d:${i * 25}ms;transform-origin:0 ${H - B}px" d="${col(x(i) - bw - 1, bw, y(0), y(m.income))}"/>
      <path class="bar gold${anim ? ' grow' : ''}" style="--d:${i * 25 + 40}ms;transform-origin:0 ${H - B}px" d="${col(x(i) + 1, bw, y(0), y(m.expense))}"/>
      ${(M.length - 1 - i) % every === 0 ? `<text class="ax${m.ym === c.current ? ' cur' : ''}" x="${f1(x(i))}" y="${H - 5}" text-anchor="middle">${monthShort(m.ym)}</text>` : ''}</g>`).join('')}</svg>`);
  const tip = tipFor(el), g = [...el.querySelectorAll('.band')];
  scrub(el, M.length, x, (i) => {
    g.forEach((n, k) => n.classList.toggle('dim', k !== i));
    tip.show(x(i), monthName(M[i].ym), [{ key: 'green', value: eur(M[i].income), name: 'Einnahmen' }, { key: 'gold', value: eur(M[i].expense), name: 'Ausgaben' }, { key: 'none', value: eur(M[i].income - M[i].expense, { sign: true }), name: 'Ergebnis' }]);
  }, () => { g.forEach((n) => n.classList.remove('dim')); tip.hide(); });
}

/* ---------- Eine Größe je Monat (Fixkosten, Sparquote) ---------- */

function bars1(el, c, W, H, anim) {
  const M = c.months, L = 46, T = 14, B = 24, isPct = c.unit === 'pct';
  const vals = M.map((m) => m.value ?? 0);
  let hi = Math.max(isPct ? 0.1 : 1000, ...vals), lo = Math.min(0, ...vals);
  let ts;
  if (isPct) { hi = Math.min(1, hi); lo = Math.max(-1, lo); ts = ticks(lo * 100, hi * 100).map((v) => v / 100); } else ts = ticks(lo, hi);
  lo = ts[0]; hi = ts[ts.length - 1];
  const y = (v) => T + (1 - (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo)) * (H - T - B), band = (W - L) / M.length, bw = Math.min(22, band - 6), x = (i) => L + band * (i + 0.5);
  const fmt = isPct ? (v) => pct(v) : (v) => eur(v, { round: true }), every = band < 26 ? 2 : 1;
  el.insertAdjacentHTML('beforeend', `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${grid(ts, y, W, L, isPct ? (v) => pct(v) : eurAxis)}
    ${M.map((m, i) => `<g class="band">
      ${m.value == null ? '' : `<path class="bar ${m.value < 0 ? 'neg' : c.tone}${anim ? ' grow' : ''}" style="--d:${i * 25}ms;transform-origin:0 ${f1(y(0))}px" d="${col(x(i) - bw / 2, bw, y(0), y(m.value))}"/>`}
      ${i === M.length - 1 && m.value != null ? `<text class="val" x="${f1(Math.min(x(i), W - 18))}" y="${f1(Math.min(y(m.value), y(0)) - 5)}" text-anchor="middle">${isPct ? pct(m.value) : eurAxis(m.value)}</text>` : ''}
      ${(M.length - 1 - i) % every === 0 ? `<text class="ax${m.ym === c.current ? ' cur' : ''}" x="${f1(x(i))}" y="${H - 5}" text-anchor="middle">${monthShort(m.ym)}</text>` : ''}</g>`).join('')}</svg>`);
  const tip = tipFor(el), g = [...el.querySelectorAll('.band')];
  scrub(el, M.length, x, (i) => {
    g.forEach((n, k) => n.classList.toggle('dim', k !== i));
    tip.show(x(i), monthName(M[i].ym), [{ value: M[i].value == null ? 'keine Einnahmen' : fmt(M[i].value), name: M[i].note }]);
  }, () => { g.forEach((n) => n.classList.remove('dim')); tip.hide(); });
}

/* ---------- Ausgabenverlauf im Monat mit Prognose und Vormonat ---------- */

function curve(el, c, W, H, anim) {
  const { actual, forecast, prev } = c.data, n = Math.max(prev.length, forecast?.length || actual.length), L = 46, R = 8, T = 12, B = 24;
  const hi = Math.max(1000, ...actual, ...prev, ...(forecast || []).filter((v) => v != null), c.limit || 0);
  const ts = ticks(0, hi), top = ts[ts.length - 1], x = (i) => L + (i / (n - 1)) * (W - L - R), y = (v) => T + (1 - v / top) * (H - T - B);
  const A = actual.map((v, i) => [x(i), y(v)]), Pv = prev.map((v, i) => [x(i), y(v)]);
  const F = (forecast || []).map((v, i) => (v == null ? null : [x(i), y(v)])).filter(Boolean), end = F.length ? F[F.length - 1] : A[A.length - 1];
  const lim = c.limit ? `<line class="limit" x1="${L}" x2="${W}" y1="${f1(y(c.limit))}" y2="${f1(y(c.limit))}"/><text class="ax" x="${L + 4}" y="${f1(y(c.limit) - 5)}">Budget ${eurAxis(c.limit)}</text>` : '';
  el.insertAdjacentHTML('beforeend', `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${grid(ts, y, W, L, eurAxis)}
    ${[1, 10, 20, n].map((d) => `<text class="ax" x="${f1(x(d - 1))}" y="${H - 5}" text-anchor="${d === 1 ? 'start' : d === n ? 'end' : 'middle'}">${d}.</text>`).join('')}
    ${lim}<path class="ln mute" d="${straight(Pv)}"/>
    ${A.length > 1 ? `<path class="area gold" d="${straight(A)}L${f1(A[A.length - 1][0])} ${H - B}L${L} ${H - B}Z"/>` : ''}
    ${F.length > 1 ? `<path class="ln gold fc" d="${straight(F)}"/>` : ''}
    <path class="ln gold${anim ? ' draw' : ''}" pathLength="1" d="${straight(A)}"/>
    <line class="cross" y1="${T}" y2="${H - B}" visibility="hidden"/>
    <circle class="dot gold${F.length > 1 ? ' open' : ''}" cx="${f1(end[0])}" cy="${f1(end[1])}" r="4.5"/></svg>`);
  const cross = el.querySelector('.cross'), tip = tipFor(el);
  scrub(el, n, x, (i) => {
    cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); cross.setAttribute('visibility', 'visible');
    const rows = [];
    if (i < actual.length) rows.push({ key: 'gold', value: eur(actual[i]), name: 'bisher' });
    else if (forecast?.[i] != null) rows.push({ key: 'gold', value: eur(forecast[i], { round: true }), name: 'Prognose' });
    if (i < prev.length) rows.push({ key: 'mute', value: eur(prev[i]), name: 'Vormonat' });
    tip.show(x(i), `Bis zum ${i + 1}.`, rows);
  }, () => { cross.setAttribute('visibility', 'hidden'); tip.hide(); });
}

/* ---------- Jahresringe: ein Ring je Monat, breiter Ring = mehr gespart ---------- */

export function ringPaths(months, R) {
  const pos = months.map((m) => Math.max(0, m.result)), max = Math.max(1, ...pos), n = months.length;
  const core = R * 0.1, min = (R * 0.9 * 0.34) / n, free = R * 0.9 - min * n, tot = Math.max(1, sum(pos.map((v) => Math.sqrt(v / max))));
  let r = core;
  const out = [];
  months.forEach((m, i) => { const w = min + (free * Math.sqrt(pos[i] / max)) / tot; out.push({ inner: r, outer: r + w, m }); r += w; });
  return out;
}
export function wobble(cx, cy, r, i, amp = 0.018) {
  const N = 40, p = Array.from({ length: N }, (_, k) => { const a = (k / N) * Math.PI * 2, q = r * (1 + amp * Math.sin(a * 3 + 0.7) + amp * 0.55 * Math.sin(a * 5 - 1.3 + i * 0.05)); return [cx + q * Math.cos(a), cy + q * Math.sin(a)]; });
  let d = `M${f1(p[0][0])} ${f1(p[0][1])}`;
  for (let k = 0; k < N; k++) { const a = p[(k + N - 1) % N], b = p[k], c = p[(k + 1) % N], e = p[(k + 2) % N]; d += `C${f1(b[0] + (c[0] - a[0]) / 6)} ${f1(b[1] + (c[1] - a[1]) / 6)} ${f1(c[0] - (e[0] - b[0]) / 6)} ${f1(c[1] - (e[1] - b[1]) / 6)} ${f1(c[0])} ${f1(c[1])}`; }
  return d + 'Z';
}

function rings(el, c, W, H, anim) {
  const R = Math.min(W, H) / 2 / 1.035, cx = W / 2, cy = H / 2, P = ringPaths(c.months, R);
  el.insertAdjacentHTML('beforeend', `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
    ${[...P].reverse().map((p, k) => { const i = P.length - 1 - k; return `<path class="ring ${p.m.result < 0 ? 'neg' : i % 2 ? 'b' : 'a'}${p.m.ym === c.current ? ' cur' : ''}${anim ? ' bloom' : ''}" style="--d:${i * 45}ms;transform-origin:${f1(cx)}px ${f1(cy)}px" data-i="${i}" d="${wobble(cx, cy, p.outer, i)}"/>`; }).join('')}
    <circle class="core" cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(R * 0.1)}"/></svg>`);
  const nodes = [...el.querySelectorAll('.ring')], tip = tipFor(el);
  const on = (e) => {
    const b = el.getBoundingClientRect(), r = Math.hypot(e.clientX - b.left - cx, e.clientY - b.top - cy);
    const hit = P.findIndex((p) => r <= p.outer);
    if (hit < 0) return off();
    nodes.forEach((n) => n.classList.toggle('on', +n.dataset.i === hit));
    tip.show(cx, monthName(P[hit].m.ym), [{ value: eur(P[hit].m.result, { sign: true }), name: P[hit].m.result < 0 ? 'im Minus' : 'übrig' }]);
  };
  const off = () => { nodes.forEach((n) => n.classList.remove('on')); tip.hide(); };
  el.onpointerdown = on;
  el.onpointermove = (e) => { if (e.pointerType === 'mouse' || e.buttons) on(e); };
  el.onpointerleave = off;
}

/* Tabelle zu einem Diagramm */
export function dataTable(head, rows) {
  return `<details class="tbl"><summary>Als Tabelle</summary><table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((v) => `<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></details>`;
}
