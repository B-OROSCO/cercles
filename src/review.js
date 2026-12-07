// Revue des parentés déduites : les confirmer (en relations enregistrées), les ajuster ou les rejeter.
import { buildFamily, relatives, degreeOf } from './kinship.js';

export const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
const FAMILY = new Set(['conjoint', 'parent', 'fratrie', 'grandparent', 'arrieregp', 'famille']);
const has = (label, ...words) => words.some(w => label === w);

/**
 * Parentés déduites qui ne sont ni enregistrées comme relation directe, ni rejetées.
 * Une seule entrée par paire : { a, b, label } se lit « b est <label> de a ».
 * Seules les parentés proches (2e degré au plus : parents, enfants, frères et sœurs, grands-parents, beaux-parents, beaux-frères…) sont proposées.
 */
export function deducedPairs(D) {
  const K = buildFamily(D), direct = new Set(D.liens.map(l => pairKey(l.a, l.b))), rejets = new Set(D.rejets || []);
  const ids = [...new Set(D.liens.filter(l => FAMILY.has(l.type)).flatMap(l => [l.a, l.b]))];
  const name = new Map(D.personnes.map(p => [p.id, p.nom]));
  const out = new Map();
  for (const a of ids) {
    if (!name.has(a)) continue;
    for (const r of relatives(K, a)) {
      const k = pairKey(a, r.id);
      if (direct.has(k) || rejets.has(k) || out.has(k) || degreeOf(r.label) > 2) continue;
      out.set(k, { a, b: r.id, label: r.label, key: k });
    }
  }
  // Lecture la plus naturelle : l'aîné (parent, grand-parent, oncle) est le sujet quand c'est possible.
  return [...out.values()].map(x => (isJunior(x.label) ? flip(x, K) : x)).sort((x, y) => (name.get(x.a) || '').localeCompare(name.get(y.a) || '', 'fr'));
}
const JUNIOR = ['fils', 'fille', 'enfant', 'petit-fils', 'petite-fille', 'petit-enfant', 'neveu', 'nièce', 'neveu ou nièce', 'gendre', 'belle-fille', 'gendre ou belle-fille', 'beau-fils', 'enfant du conjoint'];
const isJunior = label => JUNIOR.includes(label) || /^arrière-petit|^petit-neveu|^petite-nièce/.test(label);
function flip(x, K) {
  const rel = relatives(K, x.b).find(r => r.id === x.a);
  return rel ? { a: x.b, b: x.a, label: rel.label, key: x.key } : x;
}

/**
 * Relation à enregistrer pour confirmer « b est <label> de a ».
 * Renvoie { a, b, type, libelle } au format des liens directs.
 */
export function confirmLink(a, b, label) {
  if (has(label, 'époux', 'épouse', 'conjoint·e')) return { a, b, type: 'conjoint', libelle: '' };
  if (has(label, 'père', 'mère', 'parent')) return { a: b, b: a, type: 'parent', libelle: '' };
  if (has(label, 'fils', 'fille', 'enfant')) return { a, b, type: 'parent', libelle: '' };
  if (has(label, 'grand-père', 'grand-mère', 'grand-parent')) return { a: b, b: a, type: 'grandparent', libelle: '' };
  if (has(label, 'petit-fils', 'petite-fille', 'petit-enfant')) return { a, b, type: 'grandparent', libelle: '' };
  if (has(label, 'arrière-grand-père', 'arrière-grand-mère', 'arrière-grand-parent')) return { a: b, b: a, type: 'arrieregp', libelle: '' };
  if (has(label, 'arrière-petit-fils', 'arrière-petite-fille', 'arrière-petit-enfant')) return { a, b, type: 'arrieregp', libelle: '' };
  if (has(label, 'frère', 'sœur', 'frère ou sœur')) return { a, b, type: 'fratrie', libelle: '' };
  if (/^demi-/.test(label)) return { a, b, type: 'fratrie', libelle: label.split(' ou ')[0] };
  // Le reste (oncle, cousine, beau-frère…) : « b est <label> de a ».
  return { a: b, b: a, type: 'famille', libelle: label };
}
