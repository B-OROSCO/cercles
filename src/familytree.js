import { impliedParents } from './kinship.js';

// Mise en page d'un arbre familial par générations (sans DOM).
// Entrée : { personnes, liens }. Sortie : positions { id, gen, x } et arêtes à tracer.

/** Relations familiales directes, sans les liens professionnels ou amicaux. */
export function familyEdges(D) {
  const ids = new Set(D.personnes.map(p => p.id));
  const parentsOf = new Map(), childrenOf = new Map(), spouses = new Map(), sibs = new Map();
  const add = (m, k, v) => { if (!m.has(k)) m.set(k, new Set()); m.get(k).add(v); };
  for (const l of D.liens) {
    if (!ids.has(l.a) || !ids.has(l.b) || l.a === l.b) continue;
    if (l.type === 'parent') { add(parentsOf, l.b, l.a); add(childrenOf, l.a, l.b); }
    else if (l.type === 'conjoint') { add(spouses, l.a, l.b); add(spouses, l.b, l.a); }
    else if (l.type === 'fratrie') { add(sibs, l.a, l.b); add(sibs, l.b, l.a); }
  }
  for (const [p, c] of impliedParents(D)) { add(parentsOf, c, p); add(childrenOf, p, c); }
  return { parentsOf, childrenOf, spouses, sibs };
}

/** Nombre de liens familiaux d'une personne (pour choisir la racine par défaut). */
export function familyDegree(E, id) {
  return ['parentsOf', 'childrenOf', 'spouses', 'sibs'].reduce((n, k) => n + (E[k].get(id)?.size || 0), 0);
}

/**
 * Place la famille de `rootId` sur `up` générations au-dessus et `down` en dessous.
 * opts.mode : 'famille' (tous les liens), 'asc' (ascendance seule), 'desc' (descendance et conjoints),
 *   'lignee' (ascendants et descendants propres de la personne : ni frères et sœurs, ni oncles, ni cousins),
 *   'choix' (opts.asc, opts.desc, opts.lat : ascendants, descendants, collatéraux).
 * opts.hidden : personnes masquées (et ce qui n'est joignable qu'à travers elles) ; opts.allies : false pour masquer les conjoints par alliance.
 * Renvoie { nodes: [{ id, gen, x }], couples: [[a, b]], filiations: [{ parents: [ids], child }], fratries: [[a, b]] }.
 * x est un rang (0, 1, 2…) centré sur 0 ; à multiplier par l'écart voulu.
 */
export function familyLayout(D, rootId, up = 3, down = 3, opts = {}) {
  const E = familyEdges(D);
  const mode = opts.mode || 'famille', hidden = opts.hidden || new Set(), allies = opts.allies !== false;
  const gen = new Map([[rootId, 0]]), q = [rootId], terminal = new Set(), kind = new Map([[rootId, 'line']]);
  while (q.length) {
    const x = q.shift(), g = gen.get(x);
    if (terminal.has(x)) continue; // conjoint ajouté pour la lisibilité : on ne remonte pas sa propre famille
    const visit = (y, gy, stop = false, k = '') => {
      if (gen.has(y) || hidden.has(y) || gy < -up || gy > down) return;
      gen.set(y, gy); q.push(y); if (stop) terminal.add(y); if (k) kind.set(y, k);
    };
    if (mode === 'choix') {
      // Ligne directe (ascendants si opts.asc, descendants si opts.desc) ; avec opts.lat, les collatéraux :
      // frères et sœurs de chaque personne de la ligne, puis leur descendance (oncles, cousins, neveux…).
      const lat = kind.get(x) === 'lat';
      if (!lat && g <= 0 && opts.asc) for (const p of E.parentsOf.get(x) || []) visit(p, g - 1, false, 'line');
      if (!lat && g >= 0 && opts.desc) for (const c of E.childrenOf.get(x) || []) visit(c, g + 1, false, 'line');
      if (opts.lat) {
        if (!lat) {
          const sib = new Set(E.sibs.get(x) || []);
          for (const p of E.parentsOf.get(x) || []) for (const c of E.childrenOf.get(p) || []) sib.add(c);
          sib.delete(x);
          for (const y of sib) visit(y, g, false, 'lat');
        }
        if (lat) for (const c of E.childrenOf.get(x) || []) visit(c, g + 1, false, 'lat');
      }
      if (allies) for (const s of E.spouses.get(x) || []) visit(s, g, true);
      continue;
    }
    if (mode === 'lignee') {
      // On ne remonte que depuis la racine et ses ascendants, on ne descend que depuis la racine et ses descendants.
      if (g <= 0) for (const p of E.parentsOf.get(x) || []) visit(p, g - 1);
      if (g >= 0) for (const c of E.childrenOf.get(x) || []) visit(c, g + 1);
      if (allies && g >= 0) for (const s of E.spouses.get(x) || []) visit(s, g, true);
      continue;
    }
    if (mode !== 'desc') for (const p of E.parentsOf.get(x) || []) visit(p, g - 1);
    if (mode !== 'asc') for (const c of E.childrenOf.get(x) || []) visit(c, g + 1);
    if (mode === 'famille') {
      if (allies || x === rootId) for (const s of E.spouses.get(x) || []) visit(s, g);
      for (const s of E.sibs.get(x) || []) visit(s, g);
    } else if (mode === 'desc' && allies) for (const s of E.spouses.get(x) || []) visit(s, g, true);
  }
  const rows = new Map();
  for (const [id, g] of gen) { if (!rows.has(g)) rows.set(g, []); rows.get(g).push(id); }
  const gens = [...rows.keys()].sort((a, b) => a - b);
  const pos = new Map();
  const setPos = () => { for (const g of gens) rows.get(g).forEach((id, i) => pos.set(id, i - (rows.get(g).length - 1) / 2)); };
  setPos();
  const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
  // Ordonne une génération selon la position moyenne des voisins (parents ou enfants), en gardant les couples côte à côte.
  const order = (g, rel) => {
    const row = rows.get(g);
    const key = new Map(row.map(id => {
      const nb = [...(E[rel].get(id) || [])].filter(n => pos.has(n));
      const sp = [...(E.spouses.get(id) || [])].filter(s => gen.get(s) === g);
      const own = nb.length ? mean(nb.map(n => pos.get(n))) : sp.some(s => (E[rel].get(s) || new Set()).size) ? mean(sp.flatMap(s => [...(E[rel].get(s) || [])].filter(n => pos.has(n)).map(n => pos.get(n)))) : pos.get(id);
      return [id, Number.isFinite(own) ? own : pos.get(id)];
    }));
    const sorted = [...row].sort((a, b) => key.get(a) - key.get(b) || pos.get(a) - pos.get(b));
    const out = [], done = new Set();
    for (const id of sorted) {
      if (done.has(id)) continue;
      // Le conjoint se place à côté ; celui qui a le plus de famille au-dessus reste au centre du couple.
      const sp = [...(E.spouses.get(id) || [])].filter(s => gen.get(s) === g && !done.has(s));
      out.push(id); done.add(id);
      for (const s of sp) { out.push(s); done.add(s); }
    }
    rows.set(g, out); setPos();
  };
  for (let pass = 0; pass < 4; pass++) {
    for (const g of gens.slice(1)) order(g, 'parentsOf');
    for (const g of gens.slice(0, -1).reverse()) order(g, 'childrenOf');
  }
  // Recentre chaque génération sous ses parents quand c'est possible, sans chevauchement.
  for (const g of gens.slice(1)) {
    const row = rows.get(g); let last = -Infinity;
    const want = row.map(id => { const ps = [...(E.parentsOf.get(id) || [])].filter(p => pos.has(p)); return ps.length ? mean(ps.map(p => pos.get(p))) : pos.get(id); });
    const shift = mean(want) - mean(row.map(id => pos.get(id)));
    row.forEach((id, i) => { const x = Math.max(last + 1, pos.get(id) + shift); pos.set(id, x); last = x; });
  }
  const nodes = [...gen].map(([id, g]) => ({ id, gen: g, x: pos.get(id) }));
  const couples = [], filiations = [], fratries = [], seen = new Set();
  for (const [a, ss] of E.spouses) for (const b of ss) if (a < b && gen.has(a) && gen.has(b)) couples.push([a, b]);
  for (const [a, ss] of E.sibs) for (const b of ss) if (a < b && gen.has(a) && gen.has(b) && !shareParent(E, a, b, gen)) fratries.push([a, b]);
  for (const [child, ps] of E.parentsOf) {
    if (!gen.has(child)) continue;
    const pr = [...ps].filter(p => gen.has(p)).sort();
    if (!pr.length) continue;
    // Deux parents en couple : un seul trait qui part du milieu du couple.
    if (pr.length === 2 && E.spouses.get(pr[0])?.has(pr[1])) filiations.push({ parents: pr, child });
    else for (const p of pr) filiations.push({ parents: [p], child });
    seen.add(child);
  }
  return { nodes, couples, filiations, fratries };
}
function shareParent(E, a, b, gen) {
  const pa = E.parentsOf.get(a), pb = E.parentsOf.get(b);
  return !!pa && !!pb && [...pa].some(p => pb.has(p) && gen.has(p));
}
