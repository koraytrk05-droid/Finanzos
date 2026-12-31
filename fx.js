/* Finanzos – Bewegung: lebendiges Zifferblatt (WebGL), rollende Zahlen, Meldung am oberen Rand, Goldstaub.
   Alles hält an, sobald man es nicht sieht, und bleibt ruhig, wenn das iPhone oder die Einstellung es verlangt. */

import { esc, eur, eurBig, isHidden } from './util.js';
import { icon } from './icons.js';

const mq = matchMedia('(prefers-reduced-motion: reduce)');
export const still = () => mq.matches || document.documentElement.dataset.motion === 'ruhig';

/* ---------- Zifferblatt ---------- */

const VS = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
const FS = `precision highp float;
uniform vec2 uC;uniform float uR,uT,uL,uMood,uPulse,uDim;uniform vec3 uA,uB,uG,uW;
float h(vec2 q){return fract(sin(dot(q,vec2(12.9898,78.233)))*43758.5453);}
void main(){
  vec2 q=gl_FragCoord.xy-uC;float r=length(q)/uR,a=atan(q.y,q.x);
  float wave=uPulse<1.?exp(-pow((r-uPulse*2.6)*7.,2.))*(1.-uPulse):0.;
  float rr=r+wave*.02;
  float w=.9*sin(36.*a+uT*.05)+.35*sin(12.*a-uT*.07);
  float k=74.;
  float g1=sin(rr*k+w*1.35),g2=sin(rr*k-w*1.35);
  float grain=g1*g2;
  float line=smoothstep(.52,1.,abs(grain));
  float sun=pow(abs(cos(a-uL)),9.)*.85+pow(abs(cos(a-uL*.6-1.9)),26.)*.6;
  float inside=smoothstep(1.02,.985,r);
  vec3 base=mix(uA,uB,clamp(1.05-r*.62,0.,1.));
  vec3 warm=mix(uG,uW,uMood);
  vec3 col=base;
  col+=inside*(line*.055+grain*.02)*mix(vec3(1.),warm,.55);
  col+=inside*sun*(.075+.13*line)*warm*(.55+.45*smoothstep(0.,.4,r));
  float core=smoothstep(.70,.52,r);col=mix(col,uA*.82,core*.62);
  float rim=smoothstep(.012,.0,abs(r-1.))*.55;col+=rim*warm*(.35+.65*sun);
  float rings=smoothstep(.93,1.,sin((r+.012*sin(a*3.+.7)+.007*sin(a*5.-1.3))*24.));
  col+=(1.-inside)*rings*warm*.085*smoothstep(2.6,1.05,r);
  col+=wave*warm*.42;
  col=mix(col,mix(col,uW*.5,.5),uMood*.22*inside*(1.-core));
  col=mix(col,uA,uDim);
  col+=(h(gl_FragCoord.xy+uT)-.5)/170.;
  gl_FragColor=vec4(col,1.);
}`;

let gl = null; // { cv, ctx, ... } des aktuellen Zifferblatts
const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const rgb = (hex) => { const m = hex.replace('#', ''); return [0, 2, 4].map((i) => parseInt(m.slice(i, i + 2), 16) / 255); };

function compile(cv) {
  const c = cv.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' });
  if (!c) return null;
  const sh = (t, s) => { const o = c.createShader(t); c.shaderSource(o, s); c.compileShader(o); if (!c.getShaderParameter(o, c.COMPILE_STATUS)) throw new Error(c.getShaderInfoLog(o)); return o; };
  const p = c.createProgram(); c.attachShader(p, sh(c.VERTEX_SHADER, VS)); c.attachShader(p, sh(c.FRAGMENT_SHADER, FS)); c.linkProgram(p); c.useProgram(p);
  c.bindBuffer(c.ARRAY_BUFFER, c.createBuffer()); c.bufferData(c.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), c.STATIC_DRAW); c.enableVertexAttribArray(0); c.bindAttribLocation(p, 0, 'p'); c.vertexAttribPointer(0, 2, c.FLOAT, false, 0, 0);
  const u = {}; for (const n of ['uC', 'uR', 'uT', 'uL', 'uMood', 'uPulse', 'uDim', 'uA', 'uB', 'uG', 'uW']) u[n] = c.getUniformLocation(p, n);
  return { c, u };
}

let engine = null; // eine einzige WebGL-Fläche für die ganze App, sie wandert von Seite zu Seite
const light = { v: 0.9, to: 0.9 };
let mood = 0, pulse = 2, raf = 0, lastT = 0, seen = true;

export function mountDial(root) {
  const slot = root.querySelector('[data-dial]');
  if (!slot) { if (gl) { gl = null; cancelAnimationFrame(raf); raf = 0; } return; }
  if (!engine) {
    const cv = document.createElement('canvas'); cv.className = 'gl'; cv.setAttribute('aria-hidden', 'true');
    try { const e = compile(cv); if (e) engine = { cv, ...e }; } catch (err) { console.warn('Zifferblatt ohne WebGL:', err); }
    if (!engine) engine = { cv: null };
    engine.cv?.addEventListener('webglcontextlost', (e) => { e.preventDefault(); engine.lost = true; });
    engine.cv?.addEventListener('webglcontextrestored', () => { try { Object.assign(engine, compile(engine.cv), { lost: false }); colors(); kick(); } catch { engine.lost = true; } });
  }
  if (!engine.cv) { slot.classList.add('nogl'); return; }
  slot.prepend(engine.cv);
  gl = { slot, dial: slot.querySelector('.dial') || slot, moodTo: +(slot.dataset.mood || 0) };
  colors(); size(); io.disconnect(); io.observe(slot); kick();
}
const io = new IntersectionObserver((l) => { seen = l[l.length - 1].isIntersecting; if (seen) kick(); });
export function colors() {
  if (!engine?.c) return;
  const { c, u } = engine; c.uniform3fv(u.uA, rgb(css('--forest') || '#16382B')); c.uniform3fv(u.uB, rgb(css('--forest3') || css('--forest2') || '#1F4D3A')); c.uniform3fv(u.uG, rgb('#E3C98F')); c.uniform3fv(u.uW, rgb('#E07A52'));
}
function size() {
  const b = gl.slot.getBoundingClientRect(), D = gl.dial, k = Math.min(2, devicePixelRatio || 1), W = Math.round(b.width * k), H = Math.round(b.height * k);
  if (engine.cv.width !== W || engine.cv.height !== H) { engine.cv.width = W; engine.cv.height = H; engine.c.viewport(0, 0, W, H); }
  engine.c.uniform2f(engine.u.uC, (D.offsetLeft + D.offsetWidth / 2) * k, H - (D.offsetTop + D.offsetHeight / 2) * k);
  engine.c.uniform1f(engine.u.uR, (D.offsetWidth / 2) * k);
}
function draw(t) {
  const { c, u } = engine;
  c.uniform1f(u.uT, t / 1000); c.uniform1f(u.uL, light.v); c.uniform1f(u.uMood, mood); c.uniform1f(u.uPulse, pulse); c.uniform1f(u.uDim, 0);
  c.drawArrays(c.TRIANGLES, 0, 3);
}
function frame(t) {
  raf = 0;
  if (!gl || !gl.slot.isConnected || engine.lost) return;
  const dt = Math.min(60, t - lastT);
  if (dt >= 30 || pulse < 1) {
    lastT = t;
    light.to += dt * 0.00016; light.v += (light.to - light.v) * 0.09;
    mood += (gl.moodTo - mood) * 0.06; if (pulse < 1) pulse = Math.min(2, pulse + dt / 1100); else pulse = 2;
    draw(t);
  }
  if (!document.hidden && seen && !still()) raf = requestAnimationFrame(frame);
}
function kick() {
  if (!gl || engine?.lost) return;
  if (still()) { mood = gl.moodTo; pulse = 2; draw(4000); return; }
  if (!raf) { lastT = performance.now() - 40; raf = requestAnimationFrame(frame); }
}
export const ripple = () => { if (!still()) { pulse = 0; kick(); } };
document.addEventListener('visibilitychange', () => { if (!document.hidden) kick(); });
addEventListener('resize', () => { if (gl && engine?.c) { size(); kick(); } });
/* Karten glänzen beim Wischen */
addEventListener('scroll', (e) => { const c = e.target; if (c.classList?.contains('cards')) c.style.setProperty('--x', (c.scrollLeft / 2.2).toFixed(0) + 'px'); }, { passive: true, capture: true });
/* Licht folgt dem Finger */
addEventListener('pointermove', (e) => { if (!gl?.slot.isConnected || !gl.slot.contains(e.target)) return; const d = gl.dial.getBoundingClientRect(); light.to = Math.atan2(d.top + d.height / 2 - e.clientY, e.clientX - d.left - d.width / 2); }, { passive: true });
addEventListener('scroll', () => { if (gl && seen) light.to = light.to + 0.012; }, { passive: true });

/* Skala: 60 Striche wie eine Minuterie. --p ist der Anteil, der noch übrig ist. */
export function dialScale(ratio, over = false) {
  const N = 60, on = Math.round(Math.max(0, Math.min(1, ratio)) * N), t = [];
  for (let i = 0; i < N; i++) t.push(`<line class="${i < on ? 'on' : ''}" style="--i:${i}" x1="100" x2="100" y1="${i % 5 ? 7.5 : 4.5}" y2="13" transform="rotate(${i * 6 + 3} 100 100)"/>`);
  return `<svg class="scale${over ? ' over' : ''}" viewBox="0 0 200 200" aria-hidden="true">${t.join('')}<g class="hand" style="--a:${(Math.max(0, Math.min(1, ratio)) * 360).toFixed(1)}deg"><path d="M100 17.5l-4.2 8.6h8.4z"/></g></svg>`;
}
/* Von alt nach neu bewegen, nachdem die Seite neu gezeichnet wurde */
const lastDial = new Map();
export function sweep(root, first) {
  for (const s of root.querySelectorAll('[data-scale]')) {
    const k = s.dataset.scale, r = +s.dataset.ratio, old = first ? 0 : lastDial.get(k); lastDial.set(k, r);
    const lines = [...s.querySelectorAll('.scale line')], hand = s.querySelector('.hand'), N = lines.length;
    if (old == null || old === r || still()) continue;
    const a = Math.round(Math.max(0, old) * N), b = Math.round(Math.max(0, Math.min(1, r)) * N);
    lines.forEach((l, i) => l.classList.toggle('on', i < a)); hand.style.transition = 'none'; hand.style.setProperty('--a', Math.max(0, Math.min(1, old)) * 360 + 'deg'); void s.offsetWidth; hand.style.transition = '';
    requestAnimationFrame(() => {
      hand.style.setProperty('--a', Math.max(0, Math.min(1, r)) * 360 + 'deg');
      const step = (b > a ? 1 : -1), n = Math.abs(b - a), each = Math.min(22, 760 / Math.max(1, n));
      for (let j = 0; j < n; j++) setTimeout(() => { const i = step > 0 ? a + j : a - 1 - j; lines[i]?.classList.toggle('on', step > 0); }, j * each);
    });
  }
}

/* ---------- Rollende Zahlen ---------- */

const lastNum = new Map();
export const forgetNumbers = () => { lastNum.clear(); lastDial.clear(); };
const FMT = { big: (v) => eurBig(v), eur: (v) => eur(v), round: (v) => eur(v, { round: true }) };

export function rollNumbers(root, first = false) {
  for (const el of root.querySelectorAll('[data-roll]')) {
    const k = el.dataset.roll, v = +el.dataset.v, f = FMT[el.dataset.fmt || 'big'], old = lastNum.get(k);
    lastNum.set(k, v);
    if (isHidden() || still()) continue;
    if (first && el.dataset.up != null) { countUp(el, v, f); continue; }
    if (old == null || old === v) continue;
    roll(el, f(old), f(v), v > old);
  }
}
function countUp(el, v, f) {
  const t0 = performance.now(), D = 1100, end = el.innerHTML;
  const step = (t) => { if (!el.isConnected) return; const k = Math.min(1, (t - t0) / D); el.innerHTML = k < 1 ? f(Math.round(v * (1 - (1 - k) ** 4))) : end; if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
/* Jede geänderte Ziffer schiebt sich einzeln weiter */
export function roll(el, oldHtml, newHtml, up) {
  const o = document.createElement('div'), n = document.createElement('div'); o.innerHTML = oldHtml; n.innerHTML = newHtml;
  const parts = n.children.length ? [...n.children] : [n], olds = o.children.length ? [...o.children] : [o]; let k = 0;
  el.innerHTML = n.children.length ? newHtml : `<span>${newHtml}</span>`;
  [...el.children].forEach((span, i) => {
    const a = [...(olds[i]?.textContent || '')].reverse(), b = [...parts[i].textContent].reverse();
    span.replaceChildren(...b.map((ch, j) => {
      const s = document.createElement('span'); s.className = 'dg'; s.textContent = ch;
      if (a[j] !== ch && !still()) {
        const d = up ? 1 : -1, w = k++ * 26, t = { duration: 520, delay: w, easing: 'cubic-bezier(.2,.9,.2,1)', fill: 'backwards' };
        s.animate([{ transform: `translateY(${d * 70}%)`, opacity: 0, filter: 'blur(3px)' }, { transform: 'none', opacity: 1, filter: 'blur(0)' }], t);
      }
      return s;
    }).reverse());
  });
  clearTimeout(el._rt); el._rt = setTimeout(() => { if (el.isConnected) el.innerHTML = newHtml; }, 640 + k * 26);
}

/* ---------- Meldung am oberen Rand ---------- */

let islTimer;
export function island({ title, text = '', ratio = null, icon: ic = 'check', level = 'good', action = null, ms = 4200 }) {
  document.getElementById('island')?.remove();
  const el = document.createElement('div'); el.id = 'island'; el.className = level; el.setAttribute('role', 'status');
  const c = 2 * Math.PI * 15, p = ratio == null ? null : Math.max(0, Math.min(1, ratio));
  el.innerHTML = `<span class="isl-i">${p == null ? '' : `<svg viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="15"/><circle class="v" cx="18" cy="18" r="15" stroke-dasharray="${(c * p).toFixed(1)} ${c.toFixed(1)}"/></svg>`}${icon(ic)}</span><span class="isl-t"><b>${esc(title)}</b>${text ? `<small>${esc(text)}</small>` : ''}</span>`;
  if (action) { const b = document.createElement('button'); b.type = 'button'; b.textContent = action.label; b.onclick = (e) => { e.stopPropagation(); hide(); action.run(); }; el.append(b); }
  document.body.append(el);
  const hide = () => { el.classList.remove('on'); setTimeout(() => el.remove(), 380); };
  el.onclick = hide; void el.offsetWidth; el.classList.add('on');
  clearTimeout(islTimer); islTimer = setTimeout(hide, action ? ms + 1400 : ms);
}
export const hideIsland = () => document.getElementById('island')?.remove();

/* ---------- Goldstaub ---------- */

export function burst(x = innerWidth / 2, y = innerHeight * 0.36, n = 90) {
  if (still()) return;
  const cv = document.createElement('canvas'), k = Math.min(2, devicePixelRatio || 1), c = cv.getContext('2d'); cv.className = 'burst'; cv.width = innerWidth * k; cv.height = innerHeight * k; document.body.append(cv); c.scale(k, k);
  const P = Array.from({ length: n }, () => { const a = Math.random() * Math.PI * 2, v = 2 + Math.random() * 7; return { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 3, r: 1 + Math.random() * 2.6, g: Math.random(), l: 0.7 + Math.random() * 0.6 }; });
  const t0 = performance.now();
  const f = (t) => { const s = (t - t0) / 1000; c.clearRect(0, 0, innerWidth, innerHeight); let alive = false; for (const p of P) { const q = 1 - s / (p.l * 1.7); if (q <= 0) continue; alive = true; p.vx *= 0.965; p.vy = p.vy * 0.965 + 0.13; p.x += p.vx; p.y += p.vy; c.globalAlpha = Math.min(1, q * 1.6); c.fillStyle = p.g > 0.6 ? '#F4E3B8' : p.g > 0.3 ? '#DDC38C' : '#C6A15A'; c.beginPath(); c.ellipse(p.x, p.y, p.r, p.r * Math.abs(Math.cos(s * 7 + p.g * 9)) + 0.3, p.g * 3, 0, 7); c.fill(); } alive ? requestAnimationFrame(f) : cv.remove(); };
  requestAnimationFrame(f);
}

/* ---------- Eigenes Tastenfeld ---------- */

export const keypad = (corner = ',', cornerLabel = 'Komma') => `<div class="pad-k" role="group" aria-label="Tastenfeld">${['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => `<button type="button" data-k="${d}">${d}</button>`).join('')}${corner === '' ? '<span></span>' : `<button type="button" data-k="${corner === ',' ? ',' : 'x'}" class="alt" aria-label="${cornerLabel}">${corner}</button>`}<button type="button" data-k="0">0</button><button type="button" data-k="del" class="alt" aria-label="Letzte Ziffer löschen">${icon('delete')}</button></div>`;
export function bindKeypad(root, on) {
  const pad = root.querySelector('.pad-k');
  /* pointerdown statt click: reagiert sofort, auch bei schnellem Tippen */
  pad.addEventListener('pointerdown', (e) => { const b = e.target.closest('[data-k]'); if (!b || b.disabled) return; e.preventDefault(); b.classList.remove('hit'); void b.offsetWidth; b.classList.add('hit'); on(b.dataset.k); });
  pad.addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if (b && e.detail === 0) on(b.dataset.k); }); // Tastatur und VoiceOver
}
/* Betrag Ziffer für Ziffer: "12" , "," , "5" */
export function typeAmount(s, k) {
  if (k === 'del') return s.slice(0, -1);
  if (k === ',') return s.includes(',') ? s : (s || '0') + ',';
  if (/,\d\d$/.test(s) || s.replace(/\D/g, '').length >= 9) return s;
  return s === '0' ? k : s + k;
}

/* Guilloche-Muster für Karten, je Konto ein eigenes */
export function rosette(seed, n = 3) {
  let h = 0; for (const c of String(seed)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const out = [];
  for (let l = 0; l < n; l++) {
    const p = 5 + ((h >> (l * 3)) % 7), q = 0.18 + ((h >> (l * 4 + 2)) % 10) / 40, R = 62 - l * 15; let d = '';
    for (let w = 0; w < 6; w++) { for (let i = 0; i <= 120; i++) { const a = (i / 120) * Math.PI * 2, r = R * (1 + q * Math.sin(p * a + (w * Math.PI) / 3)); d += `${i ? 'L' : 'M'}${(100 + r * Math.cos(a)).toFixed(1)} ${(100 + r * Math.sin(a)).toFixed(1)}`; } }
    out.push(`<path d="${d}"/>`);
  }
  return `<svg class="ros" viewBox="0 0 200 200" aria-hidden="true">${out.join('')}</svg>`;
}
