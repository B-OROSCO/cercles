// Adresses découpées (voie, code postal, ville, département, région, pays) et localisation sur la carte.
// Fonctions pures, sans DOM. Les données de coordonnées sont chargées à la demande (public/geo).
import { DEPTS, REGIONS } from './geo-data.js';

const S = v => String(v ?? '').replace(/\s+/g, ' ').trim();
/** Nom de lieu comparable : sans accents ni ponctuation, « St » = « Saint ». */
export const foldPlace = s => S(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  .split(' ').map(w => ({ st: 'saint', ste: 'sainte' }[w] || w)).join(' ');

const FRANCE = new Set(['france', 'fr', 'france metropolitaine']);
/** Vrai si le pays est la France (ou vide avec un code postal français). */
export const isFrance = a => (a.pays ? FRANCE.has(foldPlace(a.pays)) : /^\d{5}$/.test(S(a.cp)));

/** Département d'un code postal français (« 20000 » → 2A, « 97411 » → 974). */
export function deptOfCP(cp) {
  cp = S(cp); if (!/^\d{5}$/.test(cp)) return '';
  if (cp.startsWith('97') || cp.startsWith('98')) return DEPTS[cp.slice(0, 3)] ? cp.slice(0, 3) : '';
  if (cp.startsWith('20')) return +cp < 20200 ? '2A' : '2B';
  return DEPTS[cp.slice(0, 2)] ? cp.slice(0, 2) : '';
}
/** Région d'un code postal français, ou ''. */
export const regionOfCP = cp => { const d = deptOfCP(cp); return d ? REGIONS[DEPTS[d][1]] || '' : ''; };
export const deptName = d => DEPTS[d]?.[0] || '';

/**
 * Découpe une adresse écrite d'un bloc : « 56 rue F. Buisson, 78800 Houilles » ou « 2 rue X, 75001 Paris, France ».
 * Sans code postal, tout reste dans la voie (rien n'est deviné).
 */
export function splitAddress(s) {
  s = S(s).replace(/\s*\n\s*/g, ', ');
  const out = { voie: '', cp: '', ville: '', region: '', pays: '' };
  if (!s) return out;
  const m = s.match(/^(.*?)[,\s]*\b(\d{5})\s+([^,]+?)\s*(?:,\s*(.+))?$/);
  if (!m) { out.voie = s; return out; }
  out.voie = m[1].replace(/[,\s]+$/, ''); out.cp = m[2]; out.ville = m[3];
  const rest = S(m[4]).split(/\s*,\s*/).filter(Boolean);
  if (rest.length) out.pays = rest.pop();
  if (rest.length) out.region = rest.join(', ');
  return out;
}

/** Mots qui restent en minuscules dans un nom de lieu, sauf en tête : Issy-les-Moulineaux, Côte-d'Or. */
const PARTICULES = new Set(['de', 'du', 'des', 'd', 'la', 'le', 'les', 'l', 'lès', 'lez', 'sur', 'sous', 'en', 'et', 'au', 'aux', 'à', 'ès', 'français', 'française', 'françaises']);
/**
 * Nom de ville, de département ou de région en minuscules avec majuscule initiale :
 * « HOUILLES » → « Houilles », « PROVENCE-ALPES-CÔTE D'AZUR » → « Provence-Alpes-Côte d'Azur »,
 * « l'haÿ-les-roses » → « L'Haÿ-les-Roses ».
 */
export function placeCase(s) {
  const parts = S(s).toLocaleLowerCase('fr').replace(/’/g, "'").split(/([\s\-']+)/);
  let first = true;
  return parts.map(w => {
    if (!w || /^[\s\-']+$/.test(w)) return w;
    const out = !first && PARTICULES.has(w) ? w : w.charAt(0).toLocaleUpperCase('fr') + w.slice(1);
    first = false; return out;
  }).join('');
}

/** Normalise les champs d'adresse d'une fiche (reprise de l'ancien champ « adresse » si besoin). */
export function normAddress(p) {
  let a = { voie: S(p.voie), cp: S(p.cp), ville: S(p.ville), departement: S(p.departement), region: S(p.region), pays: S(p.pays) };
  if (![a.voie, a.cp, a.ville, a.region, a.pays].some(Boolean) && p.adresse) a = { ...splitAddress(p.adresse), departement: a.departement };
  if (/^\d{5}$/.test(a.cp) && (!a.pays || FRANCE.has(foldPlace(a.pays)))) {
    if (!a.pays) a.pays = 'France';
    if (!a.departement) a.departement = deptName(deptOfCP(a.cp));
    if (!a.region) a.region = regionOfCP(a.cp);
  }
  for (const k of ['ville', 'departement', 'region']) a[k] = placeCase(a[k]);
  return { ...a, adresse: joinAddress(a) };
}
/** Adresse sur une ligne : « voie, CP ville, pays » (la région n'est pas répétée). */
export const joinAddress = a => [a.voie, [a.cp, a.ville].filter(Boolean).join(' '), a.pays && !(isFrance(a) && a.cp) ? a.pays : ''].map(S).filter(Boolean).join(', ');

/* ---------- localisation ---------- */

/**
 * Index de localisation à partir des données chargées :
 * villes : [[dept, nomPlié, lat, lon]] (villes françaises de plus de 1 000 habitants, GeoNames CC-BY) ;
 * pays : [[codeNum, alpha2, [noms]]] ; centres : Map(codeNum → [lon, lat]).
 */
export function geoIndex(villes, pays, centres) {
  const fr = new Map(), byName = new Map(), dsum = new Map();
  for (const [d, n, lat, lon] of villes) {
    fr.set(`${d}|${n}`, [lon, lat]);
    if (!byName.has(n)) byName.set(n, [lon, lat]);
    const s = dsum.get(d) || [0, 0, 0]; s[0] += lon; s[1] += lat; s[2]++; dsum.set(d, s);
  }
  const dept = new Map([...dsum].map(([d, [x, y, n]]) => [d, [x / n, y / n]]));
  const country = new Map();
  for (const [num, a2, names] of pays) for (const n of [a2, ...names]) country.set(foldPlace(n), num);
  return { fr, byName, dept, country, centres };
}
/** Centre approximatif de la France métropolitaine (pour la vue Monde). */
const FR_CENTRE = [2.4, 46.6];

/**
 * Où placer une personne : { niveau: 'ville' | 'departement' | 'pays', cle, nom, lonlat, pays } ou null.
 * En France : la ville (par département et nom), sinon le centre du département ; ailleurs : le pays.
 */
export function locate(p, G) {
  const a = normAddress(p);
  if (isFrance(a) && (a.ville || a.cp)) {
    // « Lyon 3e », « Paris 15 », « Nanterre Cedex » : on ignore l'arrondissement et le cedex.
    const d = deptOfCP(a.cp), n = foldPlace(a.ville).replace(/\s+(cedex\b.*|\d+\s*(e|er|eme)?(\s+arrondissement)?)$/, '');
    const ll = (d && n && G.fr.get(`${d}|${n}`)) || (!d && n && G.byName.get(n));
    if (ll) return { niveau: 'ville', cle: `fr|${d}|${n}`, nom: a.ville, lonlat: ll, pays: 'France' };
    if (d && G.dept.has(d)) return { niveau: 'departement', cle: `fr|${d}`, nom: `${a.ville || ''}${a.ville ? ' · ' : ''}${deptName(d)}`, lonlat: G.dept.get(d), pays: 'France' };
  }
  const num = a.pays ? G.country.get(foldPlace(a.pays)) : (isFrance(a) ? '250' : '');
  if (num === '250') return { niveau: 'pays', cle: 'pays|250', nom: 'France', lonlat: FR_CENTRE, pays: 'France' };
  if (num && G.centres.has(num)) return { niveau: 'pays', cle: `pays|${num}`, nom: a.pays, lonlat: G.centres.get(num), pays: a.pays };
  return null;
}
