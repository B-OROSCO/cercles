// Chronologie : naissances, unions, décès, autres dates et évènements, dans l'ordre du temps.
// Fonctions pures, sans DOM.
import { DT, normBirth, circleTree, inCircle } from './model.js';

/** Familles d'entrées, pour les filtres. */
export const KINDS = [
  { id: 'naissance', nom: 'Naissances', icon: '👶' },
  { id: 'union', nom: 'Unions et séparations', icon: '💍' },
  { id: 'deces', nom: 'Décès', icon: '✝️' },
  { id: 'vie', nom: 'Autres dates de vie', icon: '📌' },
  { id: 'evenement', nom: 'Évènements', icon: '🎉' },
];
const UNION = new Set(['mariage', 'pacs', 'fiancailles', 'divorce']);

/**
 * Entrées datées (année connue) : { key, date 'AAAA-MM-JJ', annee, kind, type, ids, ev? }.
 * Une date de couple saisie sur les deux fiches n'apparaît qu'une fois.
 * opts : { cer (cercle, sous-cercles compris), personne (seules les entrées qui la concernent), kinds (Set) }.
 */
export function timeline(D, opts = {}) {
  const out = [], seen = new Set();
  const add = (date, kind, type, ids, ev) => {
    const d = normBirth(date); if (!d || d.startsWith('--')) return;
    const key = `${kind}|${type}|${d}|${[...ids].sort().join(',')}|${ev?.id || ''}`; if (seen.has(key)) return; seen.add(key);
    out.push({ key, date: d, annee: +d.slice(0, 4), kind, type, ids, ev });
  };
  for (const p of D.personnes) {
    add(p.naissance, 'naissance', 'naissance', [p.id]);
    add(p.deces, 'deces', 'deces', [p.id]);
    for (const x of p.dates || []) {
      if (UNION.has(x.type)) add(x.date, 'union', x.type, x.avec ? [p.id, x.avec] : [p.id]);
      else add(x.date, 'vie', x.type, [p.id], x.type === 'autre' ? { libelle: x.libelle } : undefined);
    }
  }
  for (const e of D.evenements) add(e.date, 'evenement', e.type, e.participants, e);
  // Filtres.
  const P = new Map(D.personnes.map(p => [p.id, p]));
  let T = null; if (opts.cer) T = circleTree(D.cercles);
  const inCer = it => {
    if (!opts.cer) return true;
    if (it.ev && it.ev.cercle && T.desc(opts.cer).has(it.ev.cercle)) return true;
    return it.ids.some(id => { const p = P.get(id); return p && (opts.cer === '_' ? !p.cercles.length : inCircle(T, p, opts.cer)); });
  };
  return out.filter(it => (!opts.kinds || opts.kinds.has(it.kind)) && (!opts.personne || it.ids.includes(opts.personne)) && inCer(it))
    .sort((x, y) => x.date.localeCompare(y.date) || KINDS.findIndex(k => k.id === x.kind) - KINDS.findIndex(k => k.id === y.kind));
}
/** Nom lisible du type d'une entrée. */
export const typeName = it => (it.kind === 'naissance' ? 'Naissance' : it.kind === 'deces' ? 'Décès' : it.kind === 'evenement' ? 'Évènement' : (it.type === 'autre' && it.ev?.libelle) || DT.get(it.type)?.nom || 'Date');
