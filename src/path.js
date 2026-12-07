// Chemin le plus court entre deux personnes : liens directs (famille, travail, amis) et évènements partagés.
// Fonctions pures, sans DOM.

/**
 * Renvoie [{ from, to, lien? , ev? }] (étapes de a vers b), [] si a === b, ou null s'il n'y a pas de chemin.
 * Un lien direct compte 1, un évènement partagé 1,5 (on préfère passer par un lien connu) ;
 * les évènements de plus de `maxEv` participants sont ignorés (ils relieraient tout le monde).
 */
export function shortestPath(D, a, b, { evenements = true, maxEv = 60 } = {}) {
  if (a === b) return [];
  const adj = new Map(), P = new Set(D.personnes.map(p => p.id));
  const edge = (x, y, w, info) => { if (!P.has(x) || !P.has(y) || x === y) return; if (!adj.has(x)) adj.set(x, []); adj.get(x).push({ to: y, w, ...info }); };
  for (const l of D.liens) { edge(l.a, l.b, 1, { lien: l }); edge(l.b, l.a, 1, { lien: l }); }
  if (evenements) for (const e of D.evenements) {
    const ps = [...new Set(e.participants)]; if (ps.length > maxEv) continue;
    for (const x of ps) for (const y of ps) if (x !== y) edge(x, y, 1.5, { ev: e });
  }
  // Dijkstra (quelques centaines de personnes : une file triée suffit).
  const dist = new Map([[a, 0]]), prev = new Map(), done = new Set(), q = [[0, a]];
  while (q.length) {
    q.sort((x, y) => x[0] - y[0]);
    const [d, u] = q.shift(); if (done.has(u)) continue; done.add(u);
    if (u === b) break;
    for (const e of adj.get(u) || []) {
      const nd = d + e.w;
      if (nd < (dist.get(e.to) ?? Infinity)) { dist.set(e.to, nd); prev.set(e.to, { from: u, ...e }); q.push([nd, e.to]); }
    }
  }
  if (!prev.has(b)) return null;
  const steps = []; let cur = b;
  while (cur !== a) { const s = prev.get(cur); steps.unshift({ from: s.from, to: cur, lien: s.lien, ev: s.ev }); cur = s.from; }
  return steps;
}
