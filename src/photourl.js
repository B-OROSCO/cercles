// Photos de profil : elles sont gardées en data URL dans les données (quelques Ko chacune).
// Pour l'affichage, chaque photo devient une seule fois une adresse blob: courte, que le navigateur
// garde décodée : les listes et le graphe ne recopient plus des centaines de Ko de texte à chaque dessin.
const cache = new Map();
const MAX = 3000;

/** Adresse d'affichage d'une photo (data URL) ; la data URL elle-même si la conversion échoue. */
export function photoSrc(data) {
  if (!data || !data.startsWith('data:') || typeof URL.createObjectURL !== 'function') return data || '';
  let u = cache.get(data);
  if (u) return u;
  try {
    const i = data.indexOf(','), type = data.slice(5, i).split(';')[0], bin = atob(data.slice(i + 1)), b = new Uint8Array(bin.length);
    for (let k = 0; k < bin.length; k++) b[k] = bin.charCodeAt(k);
    u = URL.createObjectURL(new Blob([b], { type }));
  } catch { return data; }
  // Photos remplacées ou retirées : on libère les plus anciennes au-delà de MAX.
  if (cache.size >= MAX) { const [k, v] = cache.entries().next().value; URL.revokeObjectURL(v); cache.delete(k); }
  cache.set(data, u);
  return u;
}
