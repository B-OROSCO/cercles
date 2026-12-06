// Pièces jointes des évènements (images, documents), rangées dans IndexedDB.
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
const localDelete = ids => tx('readwrite', s => { for (const id of ids) s.delete(id); });
export const clearLocal = () => tx('readwrite', s => s.clear());

// En mode serveur, les fichiers passent par l'API (voir setRemote).
let R = null;
/** r = { put(id, blob, owner), get(id) → Blob|null, del(ids), clear() } */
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

/** Pour la sauvegarde complète : { id: dataURL } de tous les fichiers listés. */
export async function exportFiles(ids) {
  const out = {};
  for (const id of ids) { const b = await getFile(id).catch(() => null); if (b) out[id] = await toDataURL(b); }
  return out;
}
/** Restaure les fichiers d'une sauvegarde complète. */
export async function importFiles(map) {
  for (const [id, data] of Object.entries(map || {})) {
    if (typeof data !== 'string' || !data.startsWith('data:')) continue;
    const blob = await (await fetch(data)).blob();
    await putFile(id, blob);
  }
}

export const isImage = f => /^image\/(png|jpe?g|gif|webp|avif|bmp)$/i.test(f.type || '');
/** Ouvrable dans un onglet sans risque (le reste est téléchargé, jamais exécuté sur le site). */
export const isViewable = f => isImage(f) || /^application\/pdf$/i.test(f.type || '');
export const fmtSize = n => (n < 1024 ? `${n} o` : n < 1048576 ? `${Math.round(n / 1024)} Ko` : `${(n / 1048576).toFixed(1).replace('.', ',')} Mo`);
