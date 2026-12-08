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
export function placeCase(s, { sigles = false } = {}) {
  const parts = S(s).replace(/’/g, "'").split(/([\s\-']+)/);
  let first = true;
  return parts.map(W => {
    if (!W || /^[\s\-']+$/.test(W)) return W;
    const w = W.toLocaleLowerCase('fr');
    // Pays : un sigle en capitales (USA, UK, RDC) reste tel quel.
    if (sigles && W.length <= 3 && W === W.toLocaleUpperCase('fr') && /\p{L}/u.test(W) && !PARTICULES.has(w)) { first = false; return W; }
    const out = !first && PARTICULES.has(w) ? w : w.charAt(0).toLocaleUpperCase('fr') + w.slice(1);
    first = false; return out;
  }).join('');
}

/** Normalise les champs d'adresse d'une fiche (reprise de l'ancien champ « adresse » si besoin). */
export function normAddress(p) {
  let a = { voie: S(p.voie), cp: S(p.cp), ville: S(p.ville), departement: S(p.departement), region: S(p.region), pays: S(p.pays) };
  if (![a.voie, a.cp, a.ville, a.region, a.pays].some(Boolean) && p.adresse) a = { ...splitAddress(p.adresse), departement: a.departement };
  // Code postal français écrit « 78 800 », ou sans son zéro initial par un tableur (« 1000 » pour 01000).
  if (/^\d{2}\s\d{3}$/.test(a.cp)) a.cp = a.cp.replace(' ', '');
  if (/^\d{4}$/.test(a.cp) && FRANCE.has(foldPlace(a.pays))) a.cp = '0' + a.cp;
  if (/^\d{5}$/.test(a.cp) && (!a.pays || FRANCE.has(foldPlace(a.pays)))) {
    if (!a.pays) a.pays = 'France';
    if (!a.departement) a.departement = deptName(deptOfCP(a.cp));
    if (!a.region) a.region = regionOfCP(a.cp);
  }
  for (const k of ['ville', 'departement', 'region']) a[k] = placeCase(a[k]);
  a.pays = placeCase(a.pays, { sigles: true });
  return { ...a, adresse: joinAddress(a) };
}
/** Adresse sur une ligne : « voie, CP ville, pays » (la région n'est pas répétée). */
export const joinAddress = a => [a.voie, [a.cp, a.ville].filter(Boolean).join(' '), a.pays && !(isFrance(a) && a.cp) ? a.pays : ''].map(S).filter(Boolean).join(', ');

/* ---------- localisation ---------- */

/** Distance d'édition (nombre de lettres à changer) entre deux noms courts. */
function lev(a, b) {
  if (a === b) return 0;
  let prev = Array.from({ length: b.length + 1 }, (_, k) => k);
  for (let x = 1; x <= a.length; x++) {
    const cur = [x];
    for (let y = 1; y <= b.length; y++) cur[y] = Math.min(prev[y] + 1, cur[y - 1] + 1, prev[y - 1] + (a[x - 1] === b[y - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

/**
 * Index de localisation à partir des données chargées :
 * villes : [[dept, nom, lat, lon, codesPostaux]] (toutes les communes, Admin Express IGN et Etalab, complétées par GeoNames) ;
 * pays : [[codeNum, alpha2, [noms]]] ; centres : Map(codeNum → [lon, lat]).
 */
export function geoIndex(villes, pays, centres) {
  const fr = new Map(), byName = new Map(), byCP = new Map(), dsum = new Map();
  for (const [d, nom, lat, lon, cps] of villes) {
    const n = foldPlace(nom), v = { ll: [lon, lat], nom, n, d };
    fr.set(`${d}|${n}`, v);
    if (!byName.has(n)) byName.set(n, v);
    for (const cp of String(cps || '').split(' ').filter(Boolean)) { if (!byCP.has(cp)) byCP.set(cp, []); byCP.get(cp).push(v); }
    const s = dsum.get(d) || [0, 0, 0]; s[0] += lon; s[1] += lat; s[2]++; dsum.set(d, s);
  }
  const dept = new Map([...dsum].map(([d, [x, y, n]]) => [d, [x / n, y / n]]));
  const country = new Map(), a2 = new Map();
  for (const [num, code, names] of pays) { a2.set(num, code); for (const n of [code, ...names]) country.set(foldPlace(n), num); }
  return { fr, byName, byCP, dept, country, a2, centres, eu: null };
}

/** Ajoute les villes d'Europe (hors France) à l'index : [[codePays, nom, lat, lon]], des plus peuplées aux moins peuplées. */
export function addEurope(G, villes) {
  const eu = new Map();
  for (const [c, nom, lat, lon] of villes) { const k = `${c}|${foldPlace(nom)}`; if (!eu.has(k)) eu.set(k, { ll: [lon, lat], nom, n: foldPlace(nom), c }); }
  G.eu = eu; return G;
}
/** Noms français de villes européennes, vers le nom GeoNames (plié). */
const EXONYMES = {
  londres: 'london', edimbourg: 'edinburgh', douvres: 'dover', cantorbery: 'canterbury', bruxelles: 'brussels', anvers: 'antwerpen', gand: 'gent', bruges: 'brugge',
  louvain: 'leuven', malines: 'mechelen', courtrai: 'kortrijk', ypres: 'ieper', ostende: 'oostende', 'la haye': 'the hague', bale: 'basel', berne: 'bern', lucerne: 'luzern',
  'saint gall': 'saint gallen', cologne: 'koln', 'aix la chapelle': 'aachen', mayence: 'mainz', treves: 'trier', francfort: 'frankfurt am main', 'francfort sur le main': 'frankfurt am main',
  hambourg: 'hamburg', nuremberg: 'nurnberg', sarrebruck: 'saarbrucken', 'fribourg en brisgau': 'freiburg', constance: 'konstanz', brunswick: 'braunschweig', vienne: 'vienna',
  varsovie: 'warsaw', cracovie: 'krakow', dantzig: 'gdansk', venise: 'venice', genes: 'genoa', livourne: 'livorno', padoue: 'padova', verone: 'verona', sienne: 'siena', pise: 'pisa',
  bologne: 'bologna', mantoue: 'mantova', barcelone: 'barcelona', saragosse: 'zaragoza', seville: 'sevilla', cordoue: 'cordoba', grenade: 'granada', tolede: 'toledo',
  lisbonne: 'lisbon', athenes: 'athens', salonique: 'thessaloniki', nicosie: 'nicosia', 'la valette': 'valletta', moscou: 'moscow', 'saint petersbourg': 'saint petersburg',
  kiev: 'kyiv', copenhague: 'copenhagen', bucarest: 'bucharest', 'saint jacques de compostelle': 'santiago de compostela',
};
const EX_PAYS = { es: { valence: 'valencia' }, it: { naples: 'naples', florence: 'florence', turin: 'turin', milan: 'milan', rome: 'rome' } };
/** Centre approximatif de la France métropolitaine (pour la vue Monde). */
const FR_CENTRE = [2.4, 46.6];

/**
 * Où placer une personne : { niveau, cle, nom, lonlat, pays, commune } ou null.
 * niveau : 'ville' (nom reconnu), 'cp' (nom absent ou mal écrit : commune trouvée par le code postal),
 * 'nomseul' (ni pays ni code postal : ville française du même nom), 'autredept' (ville reconnue mais dans un autre département que le code postal), 'departement' (centre du département),
 * 'pays' (centre du pays). commune : nom officiel de la commune retenue.
 */
export function locate(p, G) {
  const a = normAddress(p);
  if (isFrance(a) && (a.ville || a.cp)) {
    // « Lyon 3e », « Paris 15 », « Nanterre Cedex » : on ignore l'arrondissement et le cedex.
    const d = deptOfCP(a.cp), n = foldPlace(a.ville).replace(/\s+(cedex\b.*|\d+\s*(e|er|eme)?(\s+arrondissement)?)$/, '');
    const at = (v, niveau) => { const nom = /\p{Lu}/u.test(v.nom) ? v.nom : placeCase(v.nom); return { niveau, cle: `fr|${v.d}|${v.n}`, nom, lonlat: v.ll, pays: 'France', commune: nom }; };
    const hit = (d && n && G.fr.get(`${d}|${n}`)) || (!d && n && G.byName.get(n));
    if (hit) return at(hit, 'ville');
    const cands = (a.cp && G.byCP.get(a.cp)) || [];
    if (cands.length && n) {
      const best = cands.map(v => [v, lev(n, v.n)]).sort((x, y) => x[1] - y[1])[0];
      if (best[1] <= Math.max(2, Math.floor(n.length / 4))) return at(best[0], 'cp');
    }
    if (d && n && G.byName.has(n)) return at(G.byName.get(n), 'autredept');
    if (cands.length === 1 || (cands.length && !n)) return at(cands[0], 'cp');
    if (d && G.dept.has(d)) return { niveau: 'departement', cle: `fr|${d}`, nom: `${a.ville || ''}${a.ville ? ' · ' : ''}${deptName(d)}`, lonlat: G.dept.get(d), pays: 'France' };
  }
  // Ni pays ni code postal : une ville française de ce nom, s'il y en a une.
  if (!a.pays && !a.cp && a.ville) {
    const v = G.byName.get(foldPlace(a.ville).replace(/\s+(cedex\b.*|\d+\s*(e|er|eme)?(\s+arrondissement)?)$/, ''));
    if (v) { const nom = /\p{Lu}/u.test(v.nom) ? v.nom : placeCase(v.nom); return { niveau: 'nomseul', cle: `fr|${v.d}|${v.n}`, nom, lonlat: v.ll, pays: 'France', commune: nom }; }
  }
  const num = a.pays ? G.country.get(foldPlace(a.pays)) : (isFrance(a) ? '250' : '');
  // Ville d'Europe hors France (quand les villes européennes sont chargées).
  if (G.eu && num && num !== '250' && a.ville) {
    const c = G.a2.get(num), n = foldPlace(a.ville), alt = EX_PAYS[c?.toLowerCase()]?.[n] || EXONYMES[n];
    const v = G.eu.get(`${c}|${n}`) || (alt && G.eu.get(`${c}|${alt}`));
    if (v) return { niveau: 'ville', cle: `eu|${c}|${v.n}`, nom: a.ville, lonlat: v.ll, pays: a.pays, commune: v.nom }; // nom tel que saisi (« Bruxelles » plutôt que « Brussels »)
  }
  if (num === '250') return { niveau: 'pays', cle: 'pays|250', nom: 'France', lonlat: FR_CENTRE, pays: 'France' };
  if (num && G.centres.has(num)) return { niveau: 'pays', cle: `pays|${num}`, nom: a.pays, lonlat: G.centres.get(num), pays: a.pays };
  return null;
}
