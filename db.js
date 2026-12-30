/* Finanzos – lokale Datenbank (IndexedDB).
   Alles bleibt auf diesem Gerät. Mehrere Änderungen laufen in einer Transaktion: entweder alle oder keine. */

const NAME = 'finanzos', VERSION = 1;
export const STORES = ['accounts', 'transactions', 'categories', 'contracts', 'recurring', 'budgets', 'goals'];
let conn = null;

function open() {
  if (conn) return Promise.resolve(conn);
  return new Promise((ok, no) => {
    if (!globalThis.indexedDB) return no(new Error('Dieser Browser erlaubt keinen lokalen Speicher. Öffne Finanzos in Safari und nicht im privaten Modus.'));
    const rq = indexedDB.open(NAME, VERSION);
    rq.onupgradeneeded = () => {
      const db = rq.result;
      for (const s of STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: 'id' });
      if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings', { keyPath: 'key' });
      if (!db.objectStoreNames.contains('snapshots')) db.createObjectStore('snapshots', { keyPath: 'id' });
    };
    rq.onsuccess = () => {
      conn = rq.result;
      conn.onversionchange = () => { conn?.close(); conn = null; };
      conn.onclose = () => { conn = null; };
      ok(conn);
    };
    rq.onerror = () => no(friendly(rq.error));
    rq.onblocked = () => no(new Error('Finanzos ist noch in einem anderen Tab geöffnet. Schließe ihn und starte neu.'));
  });
}

function friendly(e) {
  if (e?.name === 'QuotaExceededError') return new Error('Der Speicher ist voll. Gib auf dem iPhone Speicherplatz frei und versuche es noch einmal.');
  return new Error('Die lokale Datenbank ist gerade nicht erreichbar' + (e?.message ? ` (${e.message})` : '') + '. Schließe die App und öffne sie neu.');
}

/* iOS trennt die Verbindung manchmal im Hintergrund. Dann einmal neu verbinden und wiederholen. */
async function run(stores, mode, work) {
  for (let attempt = 0; ; attempt++) {
    try {
      const db = await open();
      return await new Promise((ok, no) => {
        const tx = db.transaction(stores, mode);
        let result;
        tx.oncomplete = () => ok(result);
        tx.onerror = () => no(tx.error);
        tx.onabort = () => no(tx.error || new Error('abgebrochen'));
        result = work(tx);
      });
    } catch (e) {
      if (attempt === 0 && e?.name !== 'QuotaExceededError') { try { conn?.close(); } catch {} conn = null; continue; }
      throw e instanceof Error && !(e instanceof DOMException) ? e : friendly(e);
    }
  }
}

export async function loadAll() {
  const names = [...STORES, 'settings'], out = {};
  await run(names, 'readonly', (tx) => { for (const s of names) { const r = tx.objectStore(s).getAll(); r.onsuccess = () => { out[s] = r.result; }; } });
  out.settings = Object.fromEntries((out.settings || []).map((r) => [r.key, r.value]));
  return out;
}

/* ops: [{ store, put: Objekt } | { store, del: id } | { store, clear: true }] */
export function batch(ops) {
  if (!ops.length) return Promise.resolve();
  return run([...new Set(ops.map((o) => o.store))], 'readwrite', (tx) => {
    for (const o of ops) {
      const s = tx.objectStore(o.store);
      if (o.clear) s.clear(); else if ('del' in o) s.delete(o.del); else s.put(o.put);
    }
  });
}

export async function getSnapshots() {
  let list = [];
  await run(['snapshots'], 'readonly', (tx) => { const r = tx.objectStore('snapshots').getAll(); r.onsuccess = () => { list = r.result; }; });
  return list.sort((a, b) => b.id.localeCompare(a.id));
}
