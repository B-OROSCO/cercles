// Regrouper / dégrouper les hiérarchies dans le graphe :
//  - cercles : un cercle regroupé absorbe ses sous-cercles (même couleur, même groupe dans le graphe) ;
//  - liens directs : une catégorie regroupée (famille, pro, autres) n'affiche qu'un trait par paire de personnes.

/** Couleur d'une catégorie de liens regroupée. */
export const CAT_COLORS = { famille: '#e0533c', pro: '#3a6bd4', autre: '#8a90a0' };

/** Fonction cercle → cercle qui le représente : son plus haut ancêtre regroupé, sinon lui-même. */
export function circleRep(T, grouped) {
  return c => { let r = c; for (const a of T.anc(c)) if (grouped.has(a)) r = a; return r; };
}

/**
 * Fusionne les liens directs (t: 'rel') dont la catégorie est regroupée : un lien par paire et par catégorie,
 * qui garde la liste des liens d'origine (refs) et leurs types (lts). Les autres liens sont rendus tels quels.
 */
export function groupLinks(links, grouped, catOf) {
  if (!grouped.size) return links;
  const out = [], by = new Map();
  for (const l of links) {
    const cat = l.t === 'rel' ? catOf(l.lt) : '';
    if (!cat || !grouped.has(cat)) { out.push(l); continue; }
    const [a, b] = [l.source, l.target].sort(), k = `${cat}|${a}|${b}`;
    let g = by.get(k);
    if (!g) { g = { source: l.source, target: l.target, t: 'rel', grp: true, cat, lt: '', w: 0, refs: [], lts: [] }; by.set(k, g); out.push(g); }
    g.w++; g.refs.push(l.ref); if (!g.lts.includes(l.lt)) g.lts.push(l.lt);
  }
  return out;
}
