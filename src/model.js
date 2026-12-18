// Modèle de données, données d'exemple et migration des anciens exports.
import { normVis } from './visibility.js';
import { normReseaux } from './social.js';
import { normAddress } from './geo.js';
import { normPortraits } from './portraits.js';

export const KEY = 'cercles-relations-v1';

export const uid = () => Math.random().toString(36).slice(2, 10);
export const col = c => (/^#[0-9a-f]{3,8}$/i.test(c || '') ? c : '#8a90a0');
const pad = n => String(n).padStart(2, '0');
export const today = () => { const t = new Date(); return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`; };

/* ---------- types de liens directs ----------
   sym : le lien se lit pareil dans les deux sens.
   Sinon « a » porte le rôle `ab` vis-à-vis de « b », et « b » le rôle `ba`. */
export const LINK_TYPES = [
  { id: 'conjoint', cat: 'famille', nom: 'Conjoints', sym: true, ab: 'conjoint·e de' },
  { id: 'parent', cat: 'famille', nom: 'Parent / enfant', sym: false, ab: 'parent de', ba: 'enfant de' },
  { id: 'fratrie', cat: 'famille', nom: 'Frère / sœur', sym: true, ab: 'frère ou sœur de' },
  { id: 'grandparent', cat: 'famille', nom: 'Grand-parent / petit-enfant', sym: false, ab: 'grand-parent de', ba: 'petit-enfant de' },
  { id: 'arrieregp', cat: 'famille', nom: 'Arrière-grand-parent / arrière-petit-enfant', sym: false, ab: 'arrière-grand-parent de', ba: 'arrière-petit-enfant de' },
  { id: 'famille', cat: 'famille', nom: 'Autre famille', sym: true, ab: 'de la famille de' },
  { id: 'ami', cat: 'autre', nom: 'Amis', sym: true, ab: 'ami·e de' },
  { id: 'collegue', cat: 'pro', nom: 'Collègues', sym: true, ab: 'collègue de' },
  { id: 'manager', cat: 'pro', nom: 'Manager / collaborateur', sym: false, ab: 'manager de', ba: 'collaborateur·rice de' },
  { id: 'autre', cat: 'autre', nom: 'Autre', sym: true, ab: 'lié·e à' },
];
export const LT = new Map(LINK_TYPES.map(t => [t.id, t]));
/** Catégories de liens : familiaux, professionnels, autres (amis…). */
export const LINK_CATS = [{ id: 'famille', nom: 'Liens familiaux' }, { id: 'pro', nom: 'Liens professionnels' }, { id: 'autre', nom: 'Autres liens' }];
export const linkCat = type => LT.get(type)?.cat || 'autre';
/** Regroupe des éléments par catégorie de lien, dans l'ordre famille, pro, autres : [[catégorie, éléments]]. */
export const byLinkCat = (items, typeOf) => LINK_CATS.map(c => [c, items.filter(x => linkCat(typeOf(x)) === c.id)]).filter(([, l]) => l.length);
/** Options d'un choix de type de lien, rangées par catégorie. */
export const linkTypeOptions = (cur, text = t => t.ab) => LINK_CATS.map(c => `<optgroup label="${c.nom}">${LINK_TYPES.filter(t => t.cat === c.id).map(t => `<option value="${t.id}" ${t.id === cur ? 'selected' : ''}>${text(t)}</option>`).join('')}</optgroup>`).join('');

/** Devine un type à partir d'un ancien libellé libre (exports antérieurs). */
export function guessType(libelle) {
  const s = String(libelle || '').toLowerCase();
  if (/conjoint|époux|épouse|epoux|epouse|mari|femme|couple|compagn|pacs/.test(s)) return 'conjoint';
  if (/arri[eè]re/.test(s)) return 'arrieregp';
  if (/grand/.test(s)) return 'grandparent';
  if (/m[èe]re|p[èe]re|parent|fils|fille|enfant/.test(s)) return 'parent';
  if (/fr[èe]re|s(œ|oe)ur/.test(s)) return 'fratrie';
  if (/oncle|tante|cousin|neveu|nièce|niece|beau|belle/.test(s)) return 'famille';
  if (/manager|chef|responsable|n\+1/.test(s)) return 'manager';
  if (/coll[èe]gue|bin[ôo]me|associ/.test(s)) return 'collegue';
  if (/ami|copain|copine/.test(s)) return 'ami';
  return 'autre';
}

/** Comment `id` voit le lien `l` : « parent de », « enfant de »… */
export function roleOf(l, id) {
  const t = LT.get(l.type) || LT.get('autre');
  return t.sym || l.a === id ? t.ab : t.ba;
}
/** Libellé complet d'un lien, ex. « parent de (mère / fille) ». */
export function linkLabel(l, id) {
  const t = LT.get(l.type) || LT.get('autre');
  const base = id ? roleOf(l, id) : t.nom;
  return l.libelle && l.libelle.toLowerCase() !== base.toLowerCase() ? `${base} · ${l.libelle}` : base;
}

/* ---------- types d'évènements ---------- */
export const EVENT_TYPES = [
  { id: 'mariage', nom: 'Mariage', icone: '💍' },
  { id: 'anniversaire', nom: 'Anniversaire', icone: '🎂' },
  { id: 'fete', nom: 'Fête', icone: '🎉' },
  { id: 'repas', nom: 'Repas', icone: '🍽️' },
  { id: 'naissance', nom: 'Naissance', icone: '👶' },
  { id: 'ceremonie', nom: 'Baptême, communion', icone: '🕊️' },
  { id: 'obseques', nom: 'Obsèques', icone: '🕯️' },
  { id: 'vacances', nom: 'Vacances, voyage', icone: '🧳' },
  { id: 'sortie', nom: 'Sortie, sport', icone: '🥾' },
  { id: 'reunion', nom: 'Réunion, travail', icone: '💼' },
  { id: 'association', nom: 'Vie associative', icone: '🤝' },
  { id: 'autre', nom: 'Autre', icone: '📌' },
];
export const ET = new Map(EVENT_TYPES.map(t => [t.id, t]));

/** Devine le type d'un évènement d'après son titre (évènements créés avant les types). */
export function guessEventType(titre) {
  const s = String(titre || '').toLowerCase();
  const R = [
    ['mariage', /mariage|noces|pacs/], ['anniversaire', /anniversaire|anniv\b/], ['naissance', /naissance|bébé|bebe/],
    ['ceremonie', /baptême|bapteme|communion|bar mitzvah|confirmation/], ['obseques', /obsèques|obseques|enterrement|funérailles|funerailles|décès|deces/],
    ['repas', /repas|dîner|diner|déjeuner|dejeuner|brunch|barbecue|pique-nique|restaurant|apéro|apero/],
    ['fete', /fête|fete|soirée|soiree|noël|noel|réveillon|reveillon|crémaillère|cremaillere|pot\b|nouvel an|party/],
    ['vacances', /vacances|voyage|séjour|sejour|week-end à|vacance/], ['sortie', /randonnée|randonnee|rando|sortie|match|ski|vélo|velo|concert|cinéma|cinema|balade|course/],
    ['reunion', /séminaire|seminaire|réunion|reunion|conférence|conference|salon|formation|bureau|équipe|equipe/],
    ['association', /assemblée|assemblee|association|bénévol|benevol|club/],
  ];
  for (const [id, re] of R) if (re.test(s)) return id;
  return 'autre';
}

/* ---------- dates de naissance ----------
   Stockées en « AAAA-MM-JJ », ou « --MM-JJ » quand l'année est inconnue. */
export function normBirth(s) {
  s = String(s || '').trim();
  let m;
  if ((m = s.match(/^(\d{4})-?(\d{2})-?(\d{2})/))) return valid(m[1], m[2], m[3]);
  if ((m = s.match(/^--(\d{2})-?(\d{2})$/))) return valid('', m[1], m[2]);
  if ((m = s.match(/^(\d{1,2})[/.](\d{1,2})(?:[/.](\d{4}))?$/))) return valid(m[3] || '', pad(m[2]), pad(m[1]));
  return '';
  function valid(y, mo, d) {
    if (+mo < 1 || +mo > 12 || +d < 1 || +d > 31) return '';
    return y && y !== '0000' && y !== '1604' ? `${y}-${pad(mo)}-${pad(d)}` : `--${pad(mo)}-${pad(d)}`;
  }
}
/** { age, jours } : âge actuel (si l'année est connue) et jours avant le prochain anniversaire. */
export function birthInfo(s, now = new Date()) {
  const b = normBirth(s); if (!b) return null;
  const known = !b.startsWith('--');
  const [y, mo, d] = known ? b.split('-').map(Number) : [0, ...b.slice(2).split('-').map(Number)];
  const t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let next = new Date(t0.getFullYear(), mo - 1, d);
  if (next < t0) next = new Date(t0.getFullYear() + 1, mo - 1, d);
  const jours = Math.round((next - t0) / 864e5);
  let age = null;
  if (known) { age = t0.getFullYear() - y; if (t0 < new Date(t0.getFullYear(), mo - 1, d)) age--; }
  return { age, jours, mois: mo, jour: d, annee: known ? y : null };
}

/** Âge actuel, ou âge au décès ; null si une année manque. */
export function ageOf(p, now = new Date()) {
  const b = normBirth(p.naissance); if (!b || b.startsWith('--')) return null;
  const d = normBirth(p.deces);
  if (d && d.startsWith('--')) return null;
  const [y, m, j] = b.split('-').map(Number);
  const end = d ? (() => { const [a, b2, c] = d.split('-').map(Number); return new Date(a, b2 - 1, c); })() : now;
  let age = end.getFullYear() - y;
  if (end < new Date(end.getFullYear(), m - 1, j)) age--;
  return age;
}
/** Années de vie pour un arbre : « 1932 – 2020 », « né en 1990 », « † 2020 ». */
export function lifeYears(p) {
  const b = normBirth(p.naissance), d = normBirth(p.deces);
  const yb = b && !b.startsWith('--') ? b.slice(0, 4) : '', yd = d && !d.startsWith('--') ? d.slice(0, 4) : d ? '?' : '';
  if (yb && yd) return `${yb} – ${yd}`;
  if (yd) return `† ${yd}`;
  return yb ? `${yb}` : '';
}

/* ---------- normalisation et migration ---------- */
const S = v => String(v ?? '');
const photoOk = p => (/^data:image\/(png|jpe?g|webp|gif);base64,[a-z0-9+/=]+$/i.test(p || '') ? p : '');

/** 'h', 'f' ou '' (non précisé). Accepte aussi M/F, homme/femme, male/female. */
export function normGenre(v) {
  const s = String(v || '').trim().toLowerCase().replace(/[.;].*$/, '');
  if (/^(h|m|homme|male|masculin|man|mr|monsieur)$/.test(s)) return 'h';
  if (/^(f|w|femme|female|féminin|feminin|woman|mme|mlle|madame|mademoiselle|mrs|ms|miss)$/.test(s)) return 'f';
  return '';
}

/* ---------- noms ----------
   prenoms : tous les prénoms (« Claire Marie ») ; nomFamille : « Martin » ; surnom : « Clacla ».
   nom : nom d'usage affiché partout, dérivé (premier prénom + nom de famille). */
const clean = v => S(v).replace(/\s+/g, ' ').trim();
/** Prénom d'usage : le premier de la liste (« Jean-Marie, Pierre » → Jean-Marie ; sans virgule, le premier mot). */
export const firstName = s => { s = clean(s); return (s.includes(',') ? s.split(',')[0] : s.split(' ')[0]).trim(); };
/** Liste de prénoms nettoyée : « Claire ,Marie,  Louise, » → « Claire, Marie, Louise ». */
export const cleanPrenoms = s => clean(s).replace(/\s*,\s*/g, ', ').replace(/^,\s*|,\s*$/g, '').replace(/(, )+/g, ', ');
export function displayName(p) {
  const first = firstName(p.prenoms) || '';
  return [first, clean(p.nomFamille)].filter(Boolean).join(' ') || clean(p.surnom) || 'Sans nom';
}
/** Découpe un nom complet : premier mot = prénom, le reste = nom de famille. */
export function splitFullName(full) {
  const w = clean(full).split(' ').filter(Boolean);
  if (w.length < 2) return { prenoms: w[0] || '', nomFamille: '' };
  return { prenoms: w[0], nomFamille: w.slice(1).join(' ') };
}
/** Texte sur lequel chercher une personne : tous ses noms. */
export const searchText = p => [p.prenoms, p.nomFamille, p.nomNaissance, p.surnom, p.nom].join(' ');
/** « née Dupont » (ou « né », « né·e » selon le genre) quand le nom de naissance diffère. */
export const birthNameText = p => (p.nomNaissance ? `${p.genre === 'f' ? 'née' : p.genre === 'h' ? 'né' : 'né·e'} ${p.nomNaissance}` : '');

export function normPerson(p) {
  let prenoms = cleanPrenoms(p.prenoms), nomFamille = clean(p.nomFamille);
  if (!prenoms && !nomFamille) ({ prenoms, nomFamille } = splitFullName(p.nom));
  const q = { prenoms, nomFamille, surnom: clean(p.surnom) };
  const nn = clean(p.nomNaissance);
  return {
    id: S(p.id || uid()), nom: displayName(q), ...q,
    nomNaissance: nn.toLowerCase() === nomFamille.toLowerCase() ? '' : nn,
    cercles: (Array.isArray(p.cercles) ? p.cercles : []).map(String),
    note: S(p.note), photo: photoOk(p.photo),
    email: S(p.email).trim(), tel: S(p.tel).trim(),
    naissance: normBirth(p.naissance), deces: normBirth(p.deces), ...normAddress(p),
    genre: normGenre(p.genre),
    dates: normDates(p.dates),
    reseaux: normReseaux(p.reseaux),
    visibilite: normVis(p.visibilite),
    portraits: normPortraits(p.portraits),
  };
}

/* ---------- autres dates d'une personne (le décès reste à part, dans « deces ») ---------- */
export const DATE_TYPES = [
  { id: 'mariage', nom: 'Mariage', icon: '💍', couple: true, fete: true },
  { id: 'pacs', nom: 'PACS', icon: '🤝', couple: true, fete: true },
  { id: 'fiancailles', nom: 'Fiançailles', icon: '💐', couple: true },
  { id: 'divorce', nom: 'Divorce', icon: '📄', couple: true },
  { id: 'bapteme', nom: 'Baptême', icon: '🕊️' },
  { id: 'diplome', nom: 'Diplôme', icon: '🎓' },
  { id: 'emmenagement', nom: 'Emménagement', icon: '🏠' },
  { id: 'retraite', nom: 'Retraite', icon: '🌅' },
  { id: 'autre', nom: 'Autre date', icon: '📌' },
];
export const DT = new Map(DATE_TYPES.map(t => [t.id, t]));
export function normDates(a) {
  return (Array.isArray(a) ? a : []).filter(d => d && DT.has(d.type) && normBirth(d.date))
    .map(d => ({ id: S(d.id || uid()), type: d.type, date: normBirth(d.date), avec: DT.get(d.type).couple ? S(d.avec) : '', libelle: clean(d.libelle) }))
    .sort((x, y) => (x.date.startsWith('--') ? '9' : x.date).localeCompare(y.date.startsWith('--') ? '9' : y.date));
}
/** Libellé d'une date : « Mariage », ou le libellé libre pour « Autre date ». */
export const dateLabel = d => (d.type === 'autre' && d.libelle ? d.libelle : DT.get(d.type)?.nom || 'Date');

/* ---------- cercles imbriqués : un cercle peut avoir un sur-cercle (parent) ---------- */
/** Arbre des cercles : enfants, descendants, profondeur et ordre d'affichage (parents puis enfants). */
export function circleTree(cercles) {
  const by = new Map(cercles.map(c => [c.id, c]));
  const parentOf = id => { const p = by.get(id)?.parent; return p && by.has(p) && p !== id ? p : ''; };
  // Un parent qui créerait une boucle est ignoré.
  const ok = new Map();
  for (const c of cercles) { const seen = new Set([c.id]); let p = parentOf(c.id); while (p && !seen.has(p)) { seen.add(p); p = parentOf(p); } ok.set(c.id, p ? '' : parentOf(c.id)); }
  const kids = new Map(cercles.map(c => [c.id, []]));
  for (const c of cercles) { const p = ok.get(c.id); if (p) kids.get(p).push(c.id); }
  const desc = id => { const out = new Set([id]); const st = [id]; while (st.length) for (const k of kids.get(st.pop()) || []) if (!out.has(k)) { out.add(k); st.push(k); } return out; };
  const depth = new Map(), order = [];
  const walk = (id, d) => { depth.set(id, d); order.push(by.get(id)); for (const k of kids.get(id)) walk(k, d + 1); };
  for (const c of cercles) if (!ok.get(c.id)) walk(c.id, 0);
  const anc = id => { const out = []; let p = ok.get(id); while (p) { out.push(p); p = ok.get(p); } return out; };
  return { parent: id => ok.get(id) || '', kids: id => kids.get(id) || [], desc, anc, depth: id => depth.get(id) || 0, order };
}
/** La personne est-elle dans ce cercle, directement ou par un de ses sous-cercles ? */
export const inCircle = (T, p, cid) => { const d = T.desc(cid); return p.cercles.some(c => d.has(c)); };

export function norm(o) {
  if (!o || typeof o !== 'object') throw new Error('format');
  const A = x => (Array.isArray(x) ? x : []);
  return {
    cercles: A(o.cercles).map(c => ({ id: S(c.id || uid()), nom: S(c.nom || 'Cercle'), couleur: col(c.couleur), parent: S(c.parent) })),
    personnes: A(o.personnes).map(normPerson),
    evenements: A(o.evenements).map(e => ({ id: S(e.id || uid()), titre: S(e.titre || 'Évènement'), type: ET.has(e.type) ? e.type : guessEventType(e.titre), date: S(e.date), lieu: S(e.lieu), cercle: S(e.cercle), participants: A(e.participants).map(String), fichiers: A(e.fichiers).filter(f => f && f.id).map(f => ({ id: S(f.id), nom: S(f.nom || 'fichier'), type: S(f.type), taille: +f.taille || 0 })) })),
    liens: A(o.liens).map(l => ({ id: S(l.id || uid()), a: S(l.a), b: S(l.b), type: LT.has(l.type) ? l.type : guessType(l.libelle), libelle: S(l.libelle) })),
    masques: A(o.masques).map(String),
    rejets: A(o.rejets).map(String),
    ignores: A(o.ignores).map(String),
    exemple: !!o.exemple,
  };
}

const GENRES = { he: 'f', ja: 'h', cl: 'f', th: 'h', lu: 'f', sa: 'h', ju: 'f', an: 'h', na: 'f', ma: 'h', so: 'f', ka: 'h', el: 'f', ga: 'h', mr: 'h', od: 'f' };

export function sample() {
  const C = [['fam', 'Famille', '#e0533c'], ['ami', 'Amis', '#1c9a85'], ['pro', 'Professionnel', '#3a6bd4'], ['asso', 'Association', '#c4891a']].map(([id, nom, couleur]) => ({ id, nom, couleur }));
  const P = [['he', 'Hélène Martin', ['fam'], '1961-02-11'], ['ja', 'Jacques Martin', ['fam'], '1958-08-30'], ['cl', 'Claire Martin', ['fam'], '1990-03-14'], ['th', 'Thomas Martin', ['fam'], '1993-12-02'], ['lu', 'Lucie Bernard', ['fam', 'ami'], '--06-19'],
    ['sa', 'Sami Haddad', ['ami']], ['ju', 'Julie Moreau', ['ami', 'pro']], ['an', 'Antoine Roux', ['ami', 'asso']], ['na', 'Nadia Benali', ['ami']],
    ['ma', 'Marc Lefèvre', ['pro']], ['mr', 'Marcel Martin', ['fam'], '1930-06-01', '2015-11-20'], ['od', 'Odette Martin', ['fam'], '1933-09-12'], ['so', 'Sophie Garnier', ['pro']], ['ka', 'Karim Diallo', ['pro', 'asso']], ['el', 'Élodie Petit', ['pro']], ['ga', 'Gérard Fontaine', ['asso']]]
    .map(([id, nom, cercles, naissance, deces]) => normPerson({ id, nom, cercles, naissance, deces, genre: GENRES[id] }));
  const E = [['Noël en famille', '2025-12-25', 'Chez Hélène', 'fam', ['he', 'ja', 'cl', 'th', 'lu']],
    ['Anniversaire de Claire', '2026-03-14', 'Lyon', '', ['cl', 'th', 'ju', 'sa', 'lu', 'he']],
    ['Séminaire d\'équipe', '2026-04-09', 'Annecy', 'pro', ['ma', 'so', 'ka', 'el', 'ju']],
    ['Week-end randonnée', '2026-05-23', 'Vercors', 'ami', ['sa', 'ju', 'an', 'na', 'th']],
    ['Mariage de Lucie', '2026-07-04', 'Mâcon', 'fam', ['lu', 'he', 'ja', 'cl', 'th', 'na', 'sa']],
    ['Pot de départ de Marc', '2026-09-26', 'Bureau', 'pro', ['ma', 'so', 'ka', 'el', 'ju', 'an']],
    ['Assemblée de l\'association', '2026-10-17', 'Salle des fêtes', 'asso', ['an', 'ka', 'na', 'ga']],
    ['Crémaillère de Sami', '2026-11-21', 'Villeurbanne', 'ami', ['sa', 'ju', 'an', 'na', 'cl', 'el']]]
    .map(([titre, date, lieu, cercle, participants]) => ({ id: uid(), titre, type: guessEventType(titre), date, lieu, cercle, participants, fichiers: [] }));
  const L = [['he', 'ja', 'conjoint', ''], ['he', 'cl', 'parent', 'mère / fille'], ['he', 'th', 'parent', 'mère / fils'], ['ja', 'cl', 'parent', ''], ['ja', 'th', 'parent', ''], ['th', 'lu', 'conjoint', ''], ['mr', 'od', 'conjoint', ''], ['mr', 'ja', 'parent', ''], ['od', 'ja', 'parent', ''], ['ma', 'ju', 'manager', ''], ['ju', 'so', 'collegue', 'même équipe']]
    .map(([a, b, type, libelle]) => ({ id: uid(), a, b, type, libelle }));
  return { cercles: C, personnes: P, evenements: E, liens: L, masques: [], rejets: [], ignores: [], exemple: true };
}

/** Clé de comparaison des noms pour repérer les doublons (casse, accents, ordre des mots). */
export const nameKey = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').sort().join(' ');

/** Identifiants de tous les fichiers rangés à part : pièces jointes des évènements et portraits des personnes. */
export const fileIds = d => [...d.evenements.flatMap(e => e.fichiers.map(f => f.id)), ...d.personnes.flatMap(p => (p.portraits || []).map(x => x.id))];
