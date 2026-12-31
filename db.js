/* Finanzos – lokale Datenbank (IndexedDB).
   Alles bleibt auf diesem Gerät. Mehrere Änderungen laufen in einer Transaktion: entweder alle oder keine. */

import { seal, unseal } from './lock.js';

const NAME = 'finanzos', VERSION = 1;
export const STORES = ['accounts', 'transactions', 'categories', 'contracts', 'recurring', 'budgets', 'goals'];
let conn = null;

/* Schlüssel der laufenden Sitzung. Ist ein Schutz eingerichtet, geht nichts unverschlüsselt in die Datenbank. */
let key = null;
export const setKey = (k) => { key = k; };
const LOCK = 'lock'; // liegt als einziger Eintrag offen, enthält nur den verpackten Schlüssel
const plainRow = (store, rec) => store === 'settings' && rec.key === LOCK;
const sealAll = (k, ops) => Promise.all(ops.map(async (o) => (o.put && k && !plainRow(o.store, o.put) ? { ...o, put: await seal(k, o.store, o.put) } : o)));
const openAll = (k, store, rows) => Promise.all(rows.map((r) => unseal(k, store, r)));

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

async function readRaw(names) {
  const out = {};
  await run(names, 'readonly', (tx) => { for (const s of names) { const r = tx.objectStore(s).getAll(); r.onsuccess = () => { out[s] = r.result; }; } });
  return out;
}

export async function readLock() {
  let v = null;
  await run(['settings'], 'readonly', (tx) => { const r = tx.objectStore('settings').get(LOCK); r.onsuccess = () => { v = r.result?.value || null; }; });
  return v;
}

export async function loadAll() {
  const out = await readRaw([...STORES, 'settings']), k = key;
  for (const s of Object.keys(out)) out[s] = await openAll(k, s, out[s]);
  out.settings = Object.fromEntries((out.settings || []).filter((r) => r.key !== LOCK).map((r) => [r.key, r.value]));
  return out;
}

/* ops: [{ store, put: Objekt } | { store, del: id } | { store, clear: true }] */
export async function batch(ops) {
  if (!ops.length) return;
  await write(await sealAll(key, ops));
}
function write(ops) {
  return run([...new Set(ops.map((o) => o.store))], 'readwrite', (tx) => {
    for (const o of ops) {
      const s = tx.objectStore(o.store);
      if (o.clear) s.clear(); else if ('del' in o) s.delete(o.del); else s.put(o.put);
    }
  });
}

/* Schutz ein- oder ausschalten: alles in einem Schritt umschreiben, entweder ganz oder gar nicht */
export async function rekey(newKey, lock) {
  const names = [...STORES, 'settings', 'snapshots'], raw = await readRaw(names), ops = [];
  for (const s of names) {
    ops.push({ store: s, clear: true });
    for (const r of await openAll(key, s, raw[s].filter((x) => !plainRow(s, x)))) ops.push({ store: s, put: r });
  }
  const sealed = await sealAll(newKey, ops);
  if (lock) sealed.push({ store: 'settings', put: { key: LOCK, value: lock } });
  await write(sealed);
  key = newKey;
}
export const saveLock = (value) => write([{ store: 'settings', put: { key: LOCK, value } }]);

export async function getSnapshots() {
  let list = [];
  await run(['snapshots'], 'readonly', (tx) => { const r = tx.objectStore('snapshots').getAll(); r.onsuccess = () => { list = r.result; }; });
  return (await openAll(key, 'snapshots', list)).sort((a, b) => b.id.localeCompare(a.id));
}
