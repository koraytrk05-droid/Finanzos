/* Finanzos – Schutz. Verschlüsselt alle Daten auf diesem Gerät mit einem Code oder Face ID.
   So funktioniert es: Ein zufälliger Hauptschlüssel verschlüsselt jeden Datensatz (AES-GCM, 256 Bit).
   Der Hauptschlüssel selbst liegt nur verpackt auf dem Gerät und lässt sich nur mit dem Code
   (PBKDF2, 600.000 Runden) oder über Face ID (WebAuthn PRF) auspacken. Der Code wird nirgends gespeichert. */

const te = new TextEncoder(), td = new TextDecoder(), sub = () => {
  if (!globalThis.crypto?.subtle) throw new Error('Der Schutz funktioniert nur über eine sichere Verbindung (https).');
  return crypto.subtle;
};
const rnd = (n) => crypto.getRandomValues(new Uint8Array(n));
const ROUNDS = 600000;

const aes = (raw) => sub().importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
async function fromSecret(secret, salt, rounds) {
  const base = await sub().importKey('raw', te.encode(secret.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return sub().deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function fromFace(prf, salt) {
  const base = await sub().importKey('raw', prf, 'HKDF', false, ['deriveKey']);
  return sub().deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info: te.encode('finanzos-face') }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function wrap(kek, raw) { const iv = rnd(12); return { iv, c: new Uint8Array(await sub().encrypt({ name: 'AES-GCM', iv }, kek, raw)) }; }
const unwrap = async (kek, w) => new Uint8Array(await sub().decrypt({ name: 'AES-GCM', iv: w.iv }, kek, w.c));

/* ---------- Code ---------- */

export async function createLock(secret, kind = 'pin', old = null) {
  const raw = rnd(32), salt = rnd(16), kek = await fromSecret(secret, salt, ROUNDS);
  return { meta: { v: 1, kind, salt, rounds: ROUNDS, code: await wrap(kek, raw), face: null, auto: old?.auto ?? 60 }, key: await aes(raw) };
}
async function rawBySecret(meta, secret) {
  try { return await unwrap(await fromSecret(secret, meta.salt, meta.rounds), meta.code); } catch { throw new WrongCode(); }
}
export class WrongCode extends Error { constructor() { super('Der Code stimmt nicht.'); } }
export const openWithCode = async (meta, secret) => aes(await rawBySecret(meta, secret));

/* Neuer Code, gleicher Hauptschlüssel: Die Daten müssen nicht neu verschlüsselt werden */
export async function changeCode(meta, oldSecret, secret, kind) {
  const raw = await rawBySecret(meta, oldSecret), salt = rnd(16);
  return { ...meta, kind, salt, rounds: ROUNDS, code: await wrap(await fromSecret(secret, salt, ROUNDS), raw) };
}

/* ---------- Face ID ---------- */

export async function faceAvailable() {
  try { return !!globalThis.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); } catch { return false; }
}
const NOFACE = 'Face ID kann auf diesem iPhone keinen Schlüssel liefern. Dafür ist iOS 18 oder neuer nötig. Dein Code funktioniert weiter.';
async function askFace(id, input) {
  const r = await navigator.credentials.get({ publicKey: { challenge: rnd(32), rpId: location.hostname, timeout: 60000, userVerification: 'required', allowCredentials: [{ type: 'public-key', id, transports: ['internal'] }], extensions: { prf: { eval: { first: input } } } } });
  const out = r?.getClientExtensionResults?.().prf?.results?.first;
  if (!out) throw new Error(NOFACE);
  return new Uint8Array(out);
}
export async function addFace(meta, secret) {
  const raw = await rawBySecret(meta, secret), input = rnd(32), salt = rnd(16);
  const cred = await navigator.credentials.create({ publicKey: {
    challenge: rnd(32), rp: { name: 'Finanzos', id: location.hostname }, user: { id: rnd(16), name: 'Finanzos', displayName: 'Finanzos' },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], timeout: 60000, attestation: 'none',
    authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' }, extensions: { prf: { eval: { first: input } } },
  } });
  const ext = cred.getClientExtensionResults().prf, id = new Uint8Array(cred.rawId);
  if (!ext || (ext.enabled === false && !ext.results)) throw new Error(NOFACE);
  const prf = ext.results?.first ? new Uint8Array(ext.results.first) : await askFace(id, input);
  return { ...meta, face: { id, input, salt, ...(await wrap(await fromFace(prf, salt), raw)) } };
}
export async function openWithFace(meta) {
  const f = meta.face, prf = await askFace(f.id, f.input);
  try { return await aes(await unwrap(await fromFace(prf, f.salt), f)); } catch { throw new Error('Face ID passt nicht mehr zu deinen Daten. Entsperre mit dem Code und richte Face ID neu ein.'); }
}

/* ---------- Datensätze ---------- */

const aad = (store, id) => te.encode(store + ':' + id);
export async function seal(key, store, rec) {
  const k = store === 'settings' ? 'key' : 'id', iv = rnd(12);
  return { [k]: rec[k], _e: 1, iv, c: new Uint8Array(await sub().encrypt({ name: 'AES-GCM', iv, additionalData: aad(store, rec[k]) }, key, te.encode(JSON.stringify(rec)))) };
}
export async function unseal(key, store, rec) {
  if (!rec?._e) return rec;
  if (!key) throw new Error('Die Daten sind gesperrt.');
  const id = rec[store === 'settings' ? 'key' : 'id'];
  try { return JSON.parse(td.decode(await sub().decrypt({ name: 'AES-GCM', iv: rec.iv, additionalData: aad(store, id) }, key, rec.c))); }
  catch { throw new Error('Ein Datensatz lässt sich nicht entschlüsseln. Es wurde nichts verändert.'); }
}

/* ---------- Bremse gegen Durchprobieren ---------- */

const T = 'finanzos-versuche', WAIT = [0, 0, 0, 0, 30, 60, 300, 900, 1800, 3600];
const tries = () => { try { return JSON.parse(localStorage.getItem(T)) || { n: 0, until: 0 }; } catch { return { n: 0, until: 0 }; } };
export const waitLeft = (now = Date.now()) => Math.max(0, Math.ceil((tries().until - now) / 1000));
export function noteFail(now = Date.now()) {
  const n = tries().n + 1, w = WAIT[Math.min(n, WAIT.length) - 1];
  try { localStorage.setItem(T, JSON.stringify({ n, until: now + w * 1000 })); } catch { /* ohne Speicher keine Bremse */ }
  return w;
}
export const noteOk = () => { try { localStorage.removeItem(T); } catch { /* unwichtig */ } };

/* Zu einfache Codes */
export function weakPin(p) {
  if (/^(\d)\1+$/.test(p) || /^(\d\d)\1+$/.test(p) || /^(\d\d\d)\1+$/.test(p)) return true;
  const d = [...p].map(Number), s = d.slice(1).map((x, i) => x - d[i]);
  return s.every((x) => x === 1) || s.every((x) => x === -1);
}
