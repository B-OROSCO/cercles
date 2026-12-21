// Pièces jointes des évènements (images, documents) et portraits des personnes, rangés dans IndexedDB.
// localStorage est limité à quelques Mo ; IndexedDB accepte des centaines de Mo.
// L'évènement ne garde que la liste { id, nom, type, taille } ; le contenu est ici.

const DB = 'cercles-fichiers', STORE = 'fichiers';
export const MAX_SIZE = 25 * 1024 * 1024;

let dbp = null;
function db() {
  dbp ??= new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
async function tx(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(STORE, mode), s = t.objectStore(STORE);
    const out = fn(s);
    t.oncomplete = () => res(out && 'result' in out ? out.result : undefined);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error || new Error('abort'));
  });
}

/** Demande au navigateur de ne pas effacer ces données en cas de manque de place. */
export const persist = () => R ? Promise.resolve(true) : navigator.storage?.persist?.().catch(() => false);

// Copie locale (navigateur) : toujours accessible, pour reprendre ses fichiers sur le serveur.
export const localPut = (id, blob) => tx('readwrite', s => s.put({ id, blob }));
export const localGet = id => tx('readonly', s => s.get(id)).then(r => r?.blob || null);
/** Identifiants présents dans ce navigateur. */
const localIds = () => tx('readonly', s => s.getAllKeys()).then(k => new Set(k || []));
const localDelete = ids => tx('readwrite', s => { for (const id of ids) s.delete(id); });
export const clearLocal = () => tx('readwrite', s => s.clear());

// En mode serveur, les fichiers passent par l'API (voir setRemote).
let R = null;
/** r = { put(id, blob, owner), get(id) → Blob|null, has() → Set des ids, del(ids), clear() } */
export function setRemote(r) { R = r; }

export const putFile = (id, blob, owner) => (R ? R.put(id, blob, owner) : localPut(id, blob));
export const getFile = id => (R ? R.get(id) : localGet(id));
export const deleteFiles = ids => (R ? R.del(ids) : localDelete(ids));
export const clearFiles = () => (R ? R.clear() : clearLocal());

/** URL d'affichage, gardée en cache pour la session. */
const urls = new Map();
export async function fileURL(id) {
  if (urls.has(id)) return urls.get(id);
  const b = await getFile(id); if (!b) return '';
  const u = URL.createObjectURL(b); urls.set(id, u); return u;
}
export function forgetURL(id) { const u = urls.get(id); if (u) URL.revokeObjectURL(u); urls.delete(id); }

const toDataURL = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(b); });

/** Lance fn sur chaque élément, `n` à la fois (les envois au serveur vont plus vite en parallèle). */
async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) await fn(items[i++]); }));
}
/** Pour la sauvegarde : { id: dataURL } de tous les fichiers listés (ou { id: Blob } si raw, pour l'archive ZIP). */
export async function exportFiles(ids, raw = false) {
  const out = {};
  await pool([...new Set(ids)], R ? 4 : 1, async id => { const b = await getFile(id).catch(() => null); if (b) out[id] = raw ? b : await toDataURL(b); });
  return out;
}
/** Image ou document d'une sauvegarde (data URL) en Blob, sans passer par fetch. */
function fromDataURL(data) {
  const i = data.indexOf(','), head = data.slice(5, i), type = head.split(';')[0] || 'application/octet-stream';
  if (!/;base64$/i.test(head)) return new Blob([decodeURIComponent(data.slice(i + 1))], { type });
  const bin = atob(data.slice(i + 1)), u = new Uint8Array(bin.length);
  for (let k = 0; k < bin.length; k++) u[k] = bin.charCodeAt(k);
  return new Blob([u], { type });
}
/**
 * Restaure des fichiers : map { id: data URL (sauvegarde complète) ou Blob (archive ZIP) }.
 * Ceux qui sont déjà là (même identifiant) ne sont pas renvoyés. Un fichier qui échoue n'arrête pas les autres.
 * Renvoie { ok, deja, echecs } (nombres de fichiers).
 */
export async function importFiles(map, onProgress) {
  let list = Object.entries(map || {}).filter(([, d]) => d instanceof Blob || (typeof d === 'string' && d.startsWith('data:')));
  const miss = new Set(await missingFiles(list.map(([id]) => id)).catch(() => list.map(([id]) => id)));
  const deja = list.length - miss.size; list = list.filter(([id]) => miss.has(id));
  let ok = 0, echecs = 0;
  await pool(list, R ? 4 : 1, async ([id, data]) => {
    try { await putFile(id, data instanceof Blob ? data : fromDataURL(data)); forgetURL(id); ok++; } catch { echecs++; }
    onProgress?.(ok + echecs, list.length);
  });
  return { ok, deja, echecs };
}
/** Identifiants des fichiers listés qui sont absents de ce navigateur ou du serveur. */
export async function missingFiles(ids) {
  const have = R?.has ? await R.has() : await localIds();
  return ids.filter(id => !have.has(id));
}

export const isImage = f => /^image\/(png|jpe?g|gif|webp|avif|bmp)$/i.test(f.type || '');
/** Ouvrable dans un onglet sans risque (le reste est téléchargé, jamais exécuté sur le site). */
export const isViewable = f => isImage(f) || /^application\/pdf$/i.test(f.type || '');
export const fmtSize = n => (n < 1024 ? `${n} o` : n < 1048576 ? `${Math.round(n / 1024)} Ko` : `${(n / 1048576).toFixed(1).replace('.', ',')} Mo`);
