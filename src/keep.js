// Réglages des vues gardés dans le navigateur : cases cochées, filtres, tris, choix d'affichage.
// keep(clé, objet, options) recharge l'objet tel qu'il était à la dernière visite, puis l'enregistre
// après chaque action (clic, saisie, changement) et quand on quitte la page.
//  - skip : champs à ne pas garder (ex. sélection en cours) ;
//  - out / back : conversion sur mesure à l'enregistrement et au rechargement (ex. ensembles d'identifiants).
const REG = [];
const PFX = 'cercles-vue-';
const enc = v => (v instanceof Set ? { $set: [...v] } : v);
const dec = v => (v && typeof v === 'object' && Array.isArray(v.$set) ? new Set(v.$set) : v);

/** Recopie dans `obj` les champs gardés qui existent dans `obj` et sont du même genre. */
export function restoreInto(obj, saved, skip = []) {
  if (!saved || typeof saved !== 'object') return obj;
  for (const [k, raw] of Object.entries(saved)) {
    if (!(k in obj) || skip.includes(k)) continue;
    const v = dec(raw), cur = obj[k];
    if (cur instanceof Set) { if (v instanceof Set) obj[k] = v; continue; }
    if (cur !== null && v !== null && cur !== undefined && typeof cur !== typeof v) continue;
    obj[k] = v;
  }
  return obj;
}
export function snapshot(obj, skip = []) {
  const o = {}; for (const [k, v] of Object.entries(obj)) if (!skip.includes(k) && typeof v !== 'function') o[k] = enc(v); return o;
}
function read(key) { try { return JSON.parse(localStorage.getItem(PFX + key)); } catch { return null; } }
function save(r) { try { localStorage.setItem(PFX + r.key, JSON.stringify(r.out ? r.out(r.obj) : snapshot(r.obj, r.skip))); } catch { /* ignoré */ } }

export function keep(key, obj, { skip = [], out, back } = {}) {
  const r = { key, obj, skip, out, back }; REG.push(r);
  reload(r);
  return obj;
}
function reload(r) { const s = read(r.key); if (!s) return; if (r.back) r.back(r.obj, s); else restoreInto(r.obj, s, r.skip); }
/** Réapplique les réglages gardés d'une clé (ex. après le chargement des données du compte). */
export function rekeep(key) { const r = REG.find(x => x.key === key); if (r) reload(r); }
export const saveKept = () => { for (const r of REG) save(r); };

let t = 0;
const later = () => { clearTimeout(t); t = setTimeout(saveKept, 250); };
if (typeof document !== 'undefined') {
  for (const ev of ['click', 'input', 'change', 'keyup', 'pointerup']) document.addEventListener(ev, later, true);
  addEventListener('pagehide', saveKept);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveKept(); });
}
