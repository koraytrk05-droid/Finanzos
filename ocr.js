/* Finanzos – liest Text aus Screenshots. Läuft vollständig auf dem Gerät (Tesseract, Ordner „ocr“), das Bild wird nirgends hingeschickt.
   Die Texterkennung ist etwa 5 MB groß und wird erst geladen, wenn du den ersten Screenshot auswählst. Danach geht es offline. */

const at = (f) => new URL('ocr/' + f, import.meta.url).href;
let worker = null, starting = null, idle, report = () => {};

async function engine() {
  if (worker) return worker;
  starting ||= (async () => {
    const { default: T } = await import('./ocr/tesseract.js');
    const w = await T.createWorker('deu', 1, { workerPath: at('worker.js'), corePath: at('core.js'), langPath: at('').replace(/\/$/, ''), gzip: true, cacheMethod: 'none', workerBlobURL: false, logger: (m) => report(m), errorHandler: () => {} });
    /* 11 = Text überall suchen: Namen links und Beträge rechts gehen so nicht verloren */
    await w.setParameters({ tessedit_pageseg_mode: '11', preserve_interword_spaces: '1', user_defined_dpi: '220' });
    return (worker = w);
  })().finally(() => { starting = null; });
  return starting;
}
/* Speicher wieder freigeben, wenn eine Weile nichts gelesen wurde */
const rest = () => { clearTimeout(idle); idle = setTimeout(() => { worker?.terminate(); worker = null; }, 60000); };

/* Bild auf brauchbare Größe bringen, in Graustufen wandeln, dunkle Bilder umkehren */
async function prepare(file) {
  const url = URL.createObjectURL(file), img = new Image();
  try {
    await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error('Dieses Bild kann ich nicht öffnen. Mach einen Screenshot und wähle ihn aus.')); img.src = url; });
    const w = img.naturalWidth, h = img.naturalHeight, k = Math.min(w < 800 ? 2 : 1, 1500 / w, Math.sqrt(9e6 / (w * h))), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height);
    const d = x.getImageData(0, 0, c.width, c.height), p = d.data; let sum = 0;
    for (let i = 0; i < p.length; i += 4) { const g = (p[i] * 77 + p[i + 1] * 151 + p[i + 2] * 28) >> 8; p[i] = p[i + 1] = p[i + 2] = g; sum += g; }
    if (sum / (p.length / 4) < 110) for (let i = 0; i < p.length; i += 4) p[i] = p[i + 1] = p[i + 2] = 255 - p[i];
    x.putImageData(d, 0, 0);
    return c;
  } finally { URL.revokeObjectURL(url); }
}

/* Wörter nach ihrer Höhe im Bild wieder zu Zeilen zusammensetzen */
export function toLines(all) {
  const hs = all.map((w) => w.h).sort((a, b) => a - b), mid = hs[hs.length >> 1] || 1, rows = [];
  /* Große Einzelbuchstaben sind meist App-Symbole */
  const words = all.filter((w) => !(w.t.length <= 2 && w.h > mid * 1.7) && w.h > mid * 0.3);
  for (const w of [...words].sort((a, b) => a.y - b.y)) {
    const r = rows.find((q) => Math.abs(q.y - w.y) < Math.min(q.h, Math.max(w.h, mid * 0.8)) * 0.5);
    if (r) { r.w.push(w); r.y += (w.y - r.y) / r.w.length; r.h += (w.h - r.h) / r.w.length; } else rows.push({ y: w.y, h: w.h, w: [w] });
  }
  return rows.sort((a, b) => a.y - b.y).map((r) => r.w.sort((a, b) => a.x - b.x).map((w) => w.t).join(' ')).join('\n');
}

export async function readImage(file, onProgress = () => {}) {
  if (typeof WebAssembly !== 'object') throw new Error('Dein iOS ist dafür zu alt. Schreib den Vertrag einfach hin.');
  const canvas = await prepare(file); let w;
  report = (m) => onProgress(m.status === 'recognizing text' ? 0.3 + m.progress * 0.7 : m.status?.startsWith('load') ? m.progress * 0.25 : 0.28);
  try { w = await engine(); } catch (e) { console.error(e); throw new Error(navigator.onLine ? 'Die Texterkennung konnte nicht geladen werden. Versuch es noch einmal oder schreib den Vertrag hin.' : 'Beim ersten Screenshot braucht Finanzos kurz Internet, um die Texterkennung zu laden. Danach geht es auch offline.'); }
  const { data } = await w.recognize(canvas, {}, { text: true, blocks: true }); canvas.width = canvas.height = 0; rest();
  const words = []; for (const b of data.blocks || []) for (const p of b.paragraphs) for (const l of p.lines) for (const o of l.words) if (o.confidence > 30 && o.text.trim()) words.push({ t: o.text.trim(), x: o.bbox.x0, y: (o.bbox.y0 + o.bbox.y1) / 2, h: o.bbox.y1 - o.bbox.y0 });
  onProgress(1);
  return words.length ? toLines(words) : data.text || '';
}
