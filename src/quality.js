// Qualité des données : doublons, mise en forme des noms, incohérences de relations.
// Fonctions pures, sans DOM.
import { nameKey, normBirth, displayName, firstName, DT, LT } from './model.js';
import { unionMismatches, datesText } from './unions.js';

const pk = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const mine = p => !p._o;

/* ---------- casse des noms ---------- */

/** Nom de famille en majuscules : « de la Fontaine » → « DE LA FONTAINE ». */
export const upperName = s => String(s || '').replace(/\s+/g, ' ').trim().toLocaleUpperCase('fr');
/** Prénoms : première lettre de chaque partie en majuscule (« jean-MARIE » → « Jean-Marie »). */
export const capName = s => String(s || '').replace(/\s+/g, ' ').trim().toLocaleLowerCase('fr')
  .replace(/(^|[\s\-'’])(\p{L})/gu, (_, sep, c) => sep + c.toLocaleUpperCase('fr'));

/** Applique la mise en forme à une personne (renvoie les champs modifiés). */
export function casedNames(p) {
  const q = { prenoms: capName(p.prenoms), nomFamille: upperName(p.nomFamille), nomNaissance: upperName(p.nomNaissance) };
  q.nom = displayName({ ...q, surnom: p.surnom });
  return q;
}
/** Personnes dont les noms changeraient : [{ id, avant, apres }]. */
export function casingChanges(D) {
  const out = [];
  for (const p of D.personnes) {
    if (!mine(p) && !p._w) continue;
    const q = casedNames(p);
    if (q.prenoms !== (p.prenoms || '') || q.nomFamille !== (p.nomFamille || '') || q.nomNaissance !== (p.nomNaissance || '')) {
      out.push({ id: p.id, avant: fullName(p), apres: fullName(q) });
    }
  }
  return out;
}
const fullName = p => [p.prenoms, p.nomFamille].filter(Boolean).join(' ') + (p.nomNaissance ? ` (né·e ${p.nomNaissance})` : '');

/* ---------- doublons ---------- */

function lev(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length; let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
const first = p => fold(firstName(p.prenoms));
const fams = p => [p.nomFamille, p.nomNaissance].map(x => nameKey(x)).filter(Boolean);
const digits = s => String(s || '').replace(/\D/g, '').replace(/^33/, '0').slice(-9);

/**
 * Paires de personnes qui sont peut-être la même personne.
 * Deux dates de naissance connues et différentes, une relation directe entre elles ou un « pas un doublon » écartent la paire.
 * Renvoie [{ a, b, key, raisons: [texte], fort }], les plus sûres d'abord.
 */
export function duplicates(D) {
  const ign = new Set((D.ignores || []).filter(x => x.startsWith('doublon:')).map(x => x.slice(8)));
  const linked = new Set(D.liens.map(l => pk(l.a, l.b)));
  // Ce qui sert à comparer est préparé une fois par personne, pas à chacune des centaines de milliers de paires.
  const P = D.personnes.filter(mine).map(p => ({ p, b: normBirth(p.naissance), f: fams(p), n: first(p), k: nameKey(`${p.prenoms} ${p.nomFamille}`), m: p.email ? p.email.toLowerCase() : '', t: digits(p.tel) })), out = [];
  for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
    const X = P[i], Y = P[j], x = X.p, y = Y.p, bx = X.b, by = Y.b;
    if (bx && by && bx !== by) continue;
    const key = pk(x.id, y.id);
    if (ign.has(key) || linked.has(key)) continue;
    const raisons = []; let fort = false;
    const fx = X.f, fy = Y.f, sameFam = fx.some(f => fy.includes(f));
    const px = X.n, py = Y.n;
    if (X.k === Y.k && (x.prenoms || x.nomFamille)) { raisons.push('même nom'); fort = true; }
    else if (px && px === py && sameFam) { raisons.push(nameKey(x.nomFamille) === nameKey(y.nomFamille) ? 'même prénom et même nom' : 'même prénom, nom de naissance identique'); fort = true; }
    else if (px && py && sameFam && Math.min(px.length, py.length) >= 4 && lev(px, py) <= (Math.min(px.length, py.length) >= 7 ? 2 : 1)) raisons.push('prénoms très proches, même nom');
    else if (px && px === py && fx[0] && fy[0] && lev(fx[0], fy[0]) <= 1 && Math.min(fx[0].length, fy[0].length) >= 4) raisons.push('même prénom, noms très proches');
    if (X.m && X.m === Y.m) { raisons.push('même e-mail'); fort = true; }
    if (X.t.length >= 9 && X.t === Y.t) { raisons.push('même téléphone'); fort = true; }
    if (!raisons.length) continue;
    if (bx && bx === by) { raisons.push('même date de naissance'); fort = true; }
    out.push({ a: x.id, b: y.id, key, raisons, fort });
  }
  return out.sort((u, v) => v.fort - u.fort || v.raisons.length - u.raisons.length);
}

/**
 * Fusionne `drop` dans `keep` (modifie D) : champs vides complétés, cercles, dates, évènements et relations repris.
 * Renvoie le nombre de relations reprises.
 */
export function mergePersons(D, keepId, dropId) {
  const keep = D.personnes.find(p => p.id === keepId), drop = D.personnes.find(p => p.id === dropId);
  if (!keep || !drop || keepId === dropId) return 0;
  for (const k of ['nomFamille', 'nomNaissance', 'surnom', 'email', 'tel', 'naissance', 'deces', 'adresse', 'genre', 'photo']) if (!keep[k] && drop[k]) keep[k] = drop[k];
  // « Claire » et « Claire Marie » : on garde la liste la plus complète.
  if (fold(drop.prenoms).startsWith(fold(keep.prenoms)) && drop.prenoms.length > (keep.prenoms || '').length) keep.prenoms = drop.prenoms;
  if (drop.note && drop.note !== keep.note) keep.note = [keep.note, drop.note].filter(Boolean).join('\n\n');
  keep.cercles = [...new Set([...keep.cercles, ...drop.cercles])];
  const pk = new Set((keep.portraits || []).map(x => x.id));
  keep.portraits = [...(keep.portraits || []), ...(drop.portraits || []).filter(x => !pk.has(x.id))].sort((x, y) => (x.date || '9999').localeCompare(y.date || '9999'));
  const dk = d => `${d.type}|${d.date}|${d.avec || ''}`, have = new Set((keep.dates || []).map(dk));
  keep.dates = [...(keep.dates || []), ...(drop.dates || []).filter(d => d.avec !== keepId && !have.has(dk(d)))];
  keep.nom = displayName(keep);
  for (const p of D.personnes) for (const d of p.dates || []) if (d.avec === dropId) d.avec = keepId;
  for (const e of D.evenements) if (e.participants.includes(dropId)) e.participants = [...new Set(e.participants.map(x => (x === dropId ? keepId : x)))];
  const seen = new Set(), lk = l => (l.type === 'parent' || l.type === 'grandparent' || l.type === 'arrieregp' || l.type === 'manager') ? `${l.type}|${l.a}|${l.b}` : `${l.type}|${pk(l.a, l.b)}`;
  let n = 0;
  D.liens = D.liens.filter(l => {
    if (l.a === dropId || l.b === dropId) { n++; if (l.a === dropId) l.a = keepId; if (l.b === dropId) l.b = keepId; }
    if (l.a === l.b) return false;
    const k = lk(l); if (seen.has(k)) return false; seen.add(k); return true;
  });
  const swap = s => s.split(dropId).join(keepId);
  D.rejets = [...new Set((D.rejets || []).map(swap))];
  D.masques = [...new Set((D.masques || []).map(swap))];
  D.ignores = [...new Set((D.ignores || []).map(swap))];
  D.personnes = D.personnes.filter(p => p.id !== dropId);
  return n;
}

/* ---------- incohérences ---------- */

const toDate = s => { const b = normBirth(s); if (!b || b.startsWith('--')) return null; const [y, m, d] = b.split('-').map(Number); return new Date(y, m - 1, d); };
const years = (a, b) => (b - a) / (365.25 * 864e5);
const STEP = { parent: 1, grandparent: 2, arrieregp: 3, fratrie: 0 };
const ORDER = { parent: 0, fratrie: 1, grandparent: 2, arrieregp: 3 };
const GEN_WORD = { parent: 'parent', grandparent: 'grand-parent', arrieregp: 'arrière-grand-parent', fratrie: 'frère ou sœur' };

/**
 * Relations ou dates qui se contredisent.
 * Renvoie [{ key, niveau: 'erreur' | 'verif', texte, ids: [personnes], lien? }].
 * Dans `texte`, {0}, {1}… désignent les personnes de `ids`.
 */
export function inconsistencies(D) {
  const P = new Map(D.personnes.map(p => [p.id, p])), out = [], ign = new Set(D.ignores || []);
  const add = (key, niveau, texte, ids, lien, union) => { if (!ign.has('incoh:' + key)) out.push({ key, niveau, texte, ids, lien, ...(union ? { union } : {}) }); };
  const born = id => toDate(P.get(id)?.naissance), died = id => toDate(P.get(id)?.deces);
  const L = D.liens.filter(l => P.has(l.a) && P.has(l.b));

  // Dates de la personne elle-même.
  for (const p of D.personnes) {
    const b = born(p.id), d = died(p.id);
    if (b && d && d < b) add(`deces|${p.id}`, 'erreur', '{0} est décédé·e avant sa naissance.', [p.id]);
    if (b && b > new Date()) add(`futur|${p.id}`, 'erreur', '{0} a une date de naissance dans le futur.', [p.id]);
    if (b && d && years(b, d) > 115) add(`vieux|${p.id}`, 'verif', '{0} aurait vécu plus de 115 ans.', [p.id]);
    for (const x of p.dates || []) {
      const t = toDate(x.date); if (!t) continue;
      if (b && t < b) add(`date|${p.id}|${x.type}|${x.date}`, 'erreur', `{0} a une date (${x.type}) antérieure à sa naissance.`, [p.id]);
      else if (b && (x.type === 'mariage' || x.type === 'pacs') && years(b, t) < 16) add(`date|${p.id}|${x.type}|${x.date}`, 'verif', `{0} se serait marié·e avant 16 ans.`, [p.id]);
      if (d && t > d && x.type !== 'autre') add(`datep|${p.id}|${x.type}|${x.date}`, 'verif', `{0} a une date (${x.type}) postérieure à son décès.`, [p.id]);
    }
  }

  // Relations une à une.
  const parentsOf = new Map(), seenPair = new Map();
  for (const l of L) {
    if (l.a === l.b) { add(`self|${l.id}`, 'erreur', '{0} est en relation avec lui·elle-même.', [l.a], l.id); continue; }
    const step = STEP[l.type];
    if (step) {
      const pa = born(l.a), ch = born(l.b), min = 13 * step, warn = 16 * step, max = (P.get(l.a).genre === 'f' ? 50 : 65) + 30 * (step - 1);
      if (pa && ch) {
        const gap = years(pa, ch);
        if (gap <= 0) add(`age|${l.id}`, 'erreur', `{0} est né·e après {1} mais est enregistré·e comme son ${GEN_WORD[l.type]}.`, [l.a, l.b], l.id);
        else if (gap < min) add(`age|${l.id}`, 'erreur', `{0} n'a que ${Math.floor(gap)} ans de plus que {1}, ce qui est trop peu pour être son ${GEN_WORD[l.type]}.`, [l.a, l.b], l.id);
        else if (gap < warn || gap > max) add(`age|${l.id}`, 'verif', `{0} a ${Math.round(gap)} ans de plus que {1} : écart inhabituel pour un·e ${GEN_WORD[l.type]}.`, [l.a, l.b], l.id);
      }
      if (l.type === 'parent') {
        if (!parentsOf.has(l.b)) parentsOf.set(l.b, new Set()); parentsOf.get(l.b).add(l.a);
        const dp = died(l.a);
        if (dp && ch && years(dp, ch) > (P.get(l.a).genre === 'f' ? 0 : 0.8)) add(`posth|${l.id}`, 'erreur', '{1} est né·e après le décès de son parent {0}.', [l.a, l.b], l.id);
      }
    }
    if (l.type === 'fratrie' || l.type === 'conjoint') {
      const x = born(l.a), y = born(l.b);
      if (x && y && Math.abs(years(x, y)) > (l.type === 'fratrie' ? 25 : 30)) add(`ecart|${l.id}`, 'verif', `{0} et {1} ont ${Math.round(Math.abs(years(x, y)))} ans d'écart pour des ${l.type === 'fratrie' ? 'frères et sœurs' : 'conjoints'}.`, [l.a, l.b], l.id);
    }
    // Deux relations familiales contradictoires sur la même paire (parent et frère, parent dans les deux sens…).
    if (STEP[l.type] !== undefined || l.type === 'conjoint') {
      const k = pk(l.a, l.b), prev = seenPair.get(k);
      if (prev && (prev.type !== l.type || (prev.type !== 'fratrie' && prev.type !== 'conjoint' && prev.a !== l.a))) {
        add(`double|${k}`, 'erreur', `{0} et {1} ont deux relations familiales contradictoires (${GEN_WORD[prev.type] || 'conjoint'} et ${GEN_WORD[l.type] || 'conjoint'}).`, [l.a, l.b], l.id);
      } else seenPair.set(k, l);
    }
  }
  for (const [c, ps] of parentsOf) if (ps.size > 2) add(`nparents|${c}`, 'verif', `{0} a ${ps.size} parents enregistrés. S'il s'agit d'un beau-parent, utilisez plutôt « Autre famille ».`, [c]);

  // Frères et sœurs dont les deux parents sont connus mais différents.
  for (const l of L.filter(x => x.type === 'fratrie')) {
    const a = parentsOf.get(l.a), b = parentsOf.get(l.b);
    if (a?.size === 2 && b?.size === 2 && ![...a].some(x => b.has(x))) add(`fratp|${l.id}`, 'verif', '{0} et {1} sont frères et sœurs mais n\'ont aucun parent en commun.', [l.a, l.b], l.id);
  }

  // Générations : chaque personne reçoit un niveau (parent = enfant − 1) ; une relation qui contredit les autres est signalée.
  const up = new Map(), off = new Map(); // union-find pondéré : gen(x) = gen(racine) + off(x)
  const find = x => {
    if (!up.has(x)) { up.set(x, x); off.set(x, 0); }
    if (up.get(x) === x) return x;
    const r = find(up.get(x)); off.set(x, off.get(x) + off.get(up.get(x))); up.set(x, r); return r;
  };
  const famL = L.filter(l => STEP[l.type] !== undefined && l.a !== l.b).sort((x, y) => ORDER[x.type] - ORDER[y.type]);
  for (const l of famL) {
    const d = STEP[l.type]; // gen(b) = gen(a) + d
    const ra = find(l.a), rb = find(l.b);
    if (ra !== rb) { up.set(rb, ra); off.set(rb, off.get(l.a) + d - off.get(l.b)); continue; }
    const got = off.get(l.b) - off.get(l.a);
    if (got !== d) {
      const txt = got === 0 ? 'dans la même génération que {1}' : got > 0 ? `${got} génération${got > 1 ? 's' : ''} au-dessus de {1}` : `${-got} génération${got < -1 ? 's' : ''} en dessous de {1}`;
      add(`gen|${l.id}`, 'erreur', `Génération incohérente : {0} est enregistré·e comme ${GEN_WORD[l.type]} de {1}, mais ses autres relations placent {0} ${txt}.`, [l.a, l.b], l.id);
    }
  }
  for (const l of L.filter(x => x.type === 'conjoint')) {
    if (find(l.a) !== find(l.b)) continue;
    const g = off.get(l.b) - off.get(l.a);
    if (g !== 0) add(`genc|${l.id}`, 'verif', `{0} et {1} sont conjoints mais à ${Math.abs(g)} génération${Math.abs(g) > 1 ? 's' : ''} d'écart dans l'arbre.`, [l.a, l.b], l.id);
  }
  // Une paire déjà signalée comme contradictoire n'est pas signalée une deuxième fois sous un autre angle.
  // Dates de couple différentes d'une fiche à l'autre (mariage, PACS, fiançailles, divorce).
  for (const m of unionMismatches(D)) {
    const nom = (DT.get(m.type)?.nom || m.type).toLowerCase(), de = /^[aeiouy]/.test(nom) ? "d'" : 'de ';
    if (!m.da.length || !m.db.length) {
      const [has, lacks, l] = m.da.length ? [m.a, m.b, m.da] : [m.b, m.a, m.db];
      add(`union|${m.key}`, 'verif', `La date ${de}${nom} de {0} avec {1} (${datesText(l)}) n'apparaît pas sur la fiche de {1}.`, [has, lacks], null, { ...m, copy: has });
    } else add(`union|${m.key}`, 'erreur', `{0} et {1} n'ont pas la même date ${de}${nom} (${datesText(m.da)} sur la fiche de {0}, ${datesText(m.db)} sur celle de {1}).`, [m.a, m.b], null, m);
  }

  const doubled = new Set(out.filter(x => x.key.startsWith('double|')).map(x => pk(...x.ids)));
  return out.filter(x => x.key.startsWith('double|') || x.key.startsWith('union|') || x.ids.length < 2 || !doubled.has(pk(...x.ids))).sort((x, y) => (x.niveau === y.niveau ? 0 : x.niveau === 'erreur' ? -1 : 1));
}

/* ---------- liens en double ---------- */

const FAMILLE = new Set(['conjoint', 'parent', 'fratrie', 'grandparent', 'arrieregp']);
const canDrop = l => !l._o || l._w;
/**
 * Liens en trop entre deux mêmes personnes :
 * le même lien saisi deux fois (dans le même sens, ou dans l'autre sens pour un lien réciproque),
 * « Autre famille » à côté d'un lien familial précis, « Autre » à côté de n'importe quel autre lien.
 * Renvoie [{ key, a, b, garder: [liens], retirer: [{ lien, raison }] }].
 * Deux liens familiaux contradictoires (parent dans les deux sens…) restent dans la revue des incohérences.
 */
export function duplicateLinks(D) {
  const P = new Set(D.personnes.map(p => p.id)), ign = new Set(D.ignores || []), by = new Map();
  for (const l of D.liens) {
    if (!P.has(l.a) || !P.has(l.b) || l.a === l.b) continue;
    const k = pk(l.a, l.b); if (!by.has(k)) by.set(k, []); by.get(k).push(l);
  }
  const out = [];
  for (const [k, ls] of by) {
    if (ls.length < 2 || ign.has('lien:' + k)) continue;
    // Les liens qu'on garde de préférence : ceux qu'on ne peut pas modifier, puis ceux qui ont un libellé.
    const order = [...ls].sort((x, y) => canDrop(x) - canDrop(y) || !!y.libelle - !!x.libelle);
    const garder = [], retirer = [];
    for (const l of order) {
      const sym = LT.get(l.type)?.sym !== false;
      const twin = garder.find(g => g.type === l.type && (sym || g.a === l.a));
      if (twin && canDrop(l)) { retirer.push({ lien: l, raison: 'même lien en double', garde: twin }); continue; }
      garder.push(l);
    }
    for (const l of [...garder]) {
      const precis = l.type === 'famille' ? garder.find(g => FAMILLE.has(g.type)) : l.type === 'autre' ? garder.find(g => g !== l && g.type !== 'autre') : null;
      if (precis && canDrop(l)) { garder.splice(garder.indexOf(l), 1); retirer.push({ lien: l, raison: l.type === 'famille' ? 'déjà reliés par un lien familial précis' : 'déjà reliés par un autre lien', garde: precis }); }
    }
    if (retirer.length) { const [a, b] = k.split('|'); out.push({ key: k, a, b, garder, retirer }); }
  }
  return out;
}
/** Retire les liens en trop des paires données (toutes si keys est vide) ; un libellé retiré passe au lien gardé du même type. */
export function cleanLinks(D, keys) {
  const groups = duplicateLinks(D).filter(g => !keys || keys.includes(g.key)), drop = new Set();
  for (const g of groups) for (const r of g.retirer) {
    drop.add(r.lien.id);
    if (r.lien.libelle && !r.garde.libelle && r.garde.type === r.lien.type && canDrop(r.garde)) r.garde.libelle = r.lien.libelle;
  }
  D.liens = D.liens.filter(l => !drop.has(l.id));
  return drop.size;
}
