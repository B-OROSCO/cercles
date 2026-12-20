// Déduction de la parenté à partir des liens directs (parent / enfant, frère / sœur,
// grand-parent, conjoints) et du genre des personnes. Fonctions pures, sans DOM.

/** Libellés [masculin, féminin, neutre]. */
const W = {
  conjoint: ['époux', 'épouse', 'conjoint·e'],
  parent: ['père', 'mère', 'parent'],
  enfant: ['fils', 'fille', 'enfant'],
  gp: ['grand-père', 'grand-mère', 'grand-parent'],
  pe: ['petit-fils', 'petite-fille', 'petit-enfant'],
  frere: ['frère', 'sœur', 'frère ou sœur'],
  demi: ['demi-frère', 'demi-sœur', 'demi-frère ou demi-sœur'],
  oncle: ['oncle', 'tante', 'oncle ou tante'],
  neveu: ['neveu', 'nièce', 'neveu ou nièce'],
  gOncle: ['grand-oncle', 'grand-tante', 'grand-oncle ou grand-tante'],
  pNeveu: ['petit-neveu', 'petite-nièce', 'petit-neveu ou petite-nièce'],
  cousin: ['cousin germain', 'cousine germaine', 'cousin·e germain·e'],
  cousin2: ['cousin issu de germain', 'cousine issue de germain', 'cousin·e issu·e de germain'],
  cousinX: ['cousin éloigné', 'cousine éloignée', 'cousin·e éloigné·e'],
  beauParent: ['beau-père', 'belle-mère', 'beau-parent'],
  beauFrere: ['beau-frère', 'belle-sœur', 'beau-frère ou belle-sœur'],
  beauEnfant: ['beau-fils', 'belle-fille', 'enfant du conjoint'],
  gendre: ['gendre', 'belle-fille', 'gendre ou belle-fille'],
  oncleAll: ['oncle par alliance', 'tante par alliance', 'oncle ou tante par alliance'],
};
const g = (k, genre) => W[k][genre === 'h' ? 0 : genre === 'f' ? 1 : 2];
const arriere = (n, base) => 'arrière-'.repeat(n) + base;

/**
 * Enfants du couple : par défaut, l'enfant dont un seul parent est connu est aussi l'enfant du conjoint de ce parent.
 * Ne s'applique pas si la parenté a été rejetée dans la revue. Renvoie [[parent, enfant]].
 */
export function impliedParents(D) {
  const ids = new Set(D.personnes.map(p => p.id)), rej = new Set(D.rejets || []);
  const pk = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const parents = new Map(), spouses = new Map(), direct = new Set(D.liens.map(l => pk(l.a, l.b)));
  const add = (m, k, v) => { if (!m.has(k)) m.set(k, new Set()); m.get(k).add(v); };
  for (const l of D.liens) {
    if (!ids.has(l.a) || !ids.has(l.b) || l.a === l.b) continue;
    if (l.type === 'parent') add(parents, l.b, l.a);
    else if (l.type === 'conjoint') { add(spouses, l.a, l.b); add(spouses, l.b, l.a); }
  }
  const out = [];
  for (const [c, ps] of parents) {
    if (ps.size !== 1) continue;
    const [p] = ps;
    const sp = [...(spouses.get(p) || [])].filter(s => s !== c && !rej.has(pk(s, c)) && !direct.has(pk(s, c))); // déjà une relation directe (beau-parent…) : pas de déduction
    if (sp.length === 1) out.push([sp[0], c]); // plusieurs conjoints connus : on ne devine pas
  }
  return out;
}

/**
 * Prépare les structures de parenté pour un jeu de données { personnes, liens }.
 * Renvoie un objet `K` à passer à `kin()` et `relatives()`.
 */
export function buildFamily(D) {
  const ids = new Set(D.personnes.map(p => p.id));
  const genre = new Map(D.personnes.map(p => [p.id, p.genre || '']));
  const parents = new Map(), spouses = new Map(), gps = new Map();
  const add = (m, k, v) => { if (!m.has(k)) m.set(k, new Set()); m.get(k).add(v); };
  // Ancêtres déclarés sans les générations intermédiaires : gps.get(enfant) = Map(ancêtre → nombre de générations).
  const addFar = (child, anc, d) => { if (!gps.has(child)) gps.set(child, new Map()); const m = gps.get(child); if (!m.has(anc) || m.get(anc) > d) m.set(anc, d); };
  // Fratries : union-find, pour que des frères et sœurs sans parents connus partagent un parent « virtuel ».
  const up = new Map(); const find = x => { while (up.has(x) && up.get(x) !== x) x = up.get(x); return x; };
  for (const l of D.liens) {
    if (!ids.has(l.a) || !ids.has(l.b) || l.a === l.b) continue;
    if (l.type === 'parent') add(parents, l.b, l.a);
    else if (l.type === 'grandparent') addFar(l.b, l.a, 2);
    else if (l.type === 'arrieregp') addFar(l.b, l.a, 3);
    else if (l.type === 'famille' && l.libelle) {
      // Libellés enregistrés à la main : « arrière-grand-mère », « arrière-arrière-petit-fils »…
      const t = l.libelle.trim().toLowerCase(), up = t.match(/^((?:arrière-)*)grand-(père|mère|parent)$/), down = t.match(/^((?:arrière-)*)petit[e]?-(fils|fille|enfant)$/);
      if (up) addFar(l.b, l.a, up[1].length / 8 + 2);
      else if (down) addFar(l.a, l.b, down[1].length / 8 + 2);
    }
    else if (l.type === 'conjoint') { add(spouses, l.a, l.b); add(spouses, l.b, l.a); }
    else if (l.type === 'fratrie') { const ra = find(l.a), rb = find(l.b); if (ra !== rb) up.set(ra, rb); if (!up.has(rb)) up.set(rb, rb); }
  }
  for (const [p, c] of impliedParents(D)) add(parents, c, p);
  const realParents = new Map([...parents].map(([k, v]) => [k, new Set(v)]));
  // Chaque groupe de fratrie partage l'union des parents connus de ses membres (ou un parent virtuel).
  const groups = new Map();
  for (const x of up.keys()) add(groups, find(x), x);
  for (const [root, members] of groups) {
    const ps = new Set([...members].flatMap(m => [...(realParents.get(m) || [])]));
    if (!ps.size) ps.add('~' + root);
    const gs = [...members].flatMap(m => [...(gps.get(m) || [])]);
    for (const m of members) { for (const p of ps) add(parents, m, p); for (const [x, d] of gs) addFar(m, x, d); }
  }
  return { ids, genre, parents, realParents, spouses, gps };
}

/** Ancêtres de x avec leur distance en générations (1 = parent), la plus courte connue. */
function ancestors(K, x) {
  // Gardés pour ce K : relatives() et deducedPairs() demandent les mêmes ancêtres des milliers de fois.
  const memo = (K.anc ??= new Map()), hit = memo.get(x); if (hit) return hit;
  const out = new Map([[x, 0]]); const todo = [x];
  while (todo.length) {
    const y = todo.shift(), d = out.get(y);
    if (d >= 12) continue;
    const step = (p, n) => { if (!out.has(p) || out.get(p) > d + n) { out.set(p, d + n); todo.push(p); } };
    for (const p of K.parents.get(y) || []) step(p, 1);
    for (const [p, n] of K.gps.get(y) || []) step(p, n);
  }
  memo.set(x, out);
  return out;
}

/** Lien de sang : ce que `b` est pour `a` (« père », « cousine germaine »…), ou null. */
function blood(K, a, b) {
  if (a === b) return null;
  const A = ancestors(K, a), B = ancestors(K, b);
  let best = null;
  for (const [x, da] of A) if (B.has(x)) { const db = B.get(x); if (!best || da + db < best.da + best.db) best = { da, db }; }
  if (!best) return null;
  const { da, db } = best, gb = K.genre.get(b);
  if (da === 0) return db === 1 ? g('enfant', gb) : db === 2 ? g('pe', gb) : arriere(db - 2, g('pe', gb));
  if (db === 0) return da === 1 ? g('parent', gb) : da === 2 ? g('gp', gb) : arriere(da - 2, g('gp', gb));
  if (da === 1 && db === 1) {
    const pa = K.realParents.get(a), pb = K.realParents.get(b);
    const half = pa && pb && pa.size >= 2 && pb.size >= 2 && [...pa].filter(x => pb.has(x)).length === 1;
    return g(half ? 'demi' : 'frere', gb);
  }
  if (db === 1) return da === 2 ? g('oncle', gb) : da === 3 ? g('gOncle', gb) : arriere(da - 3, g('gOncle', gb));
  if (da === 1) return db === 2 ? g('neveu', gb) : db === 3 ? g('pNeveu', gb) : arriere(db - 3, g('pNeveu', gb));
  if (da === 2 && db === 2) return g('cousin', gb);
  if (da === 3 && db === 3) return g('cousin2', gb);
  return g('cousinX', gb);
}
const isKind = (label, k) => W[k].includes(label);

/** Ce que `b` est pour `a`, liens d'alliance compris. Renvoie un libellé ou null. */
export function kin(K, a, b) {
  if (a === b || !K.ids.has(a) || !K.ids.has(b)) return null;
  const gb = K.genre.get(b);
  if (K.spouses.get(a)?.has(b)) return g('conjoint', gb);
  const r = blood(K, a, b); if (r) return r;
  // b est de la famille du conjoint de a.
  for (const s of K.spouses.get(a) || []) {
    const r2 = blood(K, s, b); if (!r2) continue;
    if (isKind(r2, 'parent')) return g('beauParent', gb);
    if (isKind(r2, 'frere') || isKind(r2, 'demi')) return g('beauFrere', gb);
    if (isKind(r2, 'enfant')) return g('beauEnfant', gb);
  }
  // b est le conjoint d'un membre de la famille de a.
  for (const s of K.spouses.get(b) || []) {
    const r3 = blood(K, a, s); if (!r3) continue;
    if (isKind(r3, 'enfant')) return g('gendre', gb);
    if (isKind(r3, 'frere') || isKind(r3, 'demi')) return g('beauFrere', gb);
    if (isKind(r3, 'parent')) return g('beauParent', gb);
    if (isKind(r3, 'oncle')) return g('oncleAll', gb);
  }
  return null;
}

/** Ordre d'affichage : les plus proches d'abord. */
const ORDER = ['conjoint', 'parent', 'enfant', 'frere', 'demi', 'gp', 'pe', 'oncle', 'neveu', 'cousin', 'beauParent', 'beauFrere', 'beauEnfant', 'gendre', 'gOncle', 'pNeveu', 'oncleAll', 'cousin2', 'cousinX'];
const rank = label => { const i = ORDER.findIndex(k => W[k].includes(label)); return i < 0 ? 99 + label.length : i; };

/** Degré de parenté (code civil, l'alliance prenant le degré du lien du conjoint) : 1 parent, 2 frère ou grand-parent, 3 oncle… */
const DEGRE = { conjoint: 1, parent: 1, enfant: 1, beauParent: 1, beauEnfant: 1, gendre: 1, frere: 2, demi: 2, gp: 2, pe: 2, beauFrere: 2, oncle: 3, neveu: 3, oncleAll: 3, gOncle: 4, pNeveu: 4, cousin: 4, cousin2: 6, cousinX: 6 };
export const degreeOf = label => { const k = Object.keys(W).find(x => W[x].includes(label)); return k ? DEGRE[k] ?? 9 : /^arrière/.test(label) ? 3 : 9; };

/**
 * Parentés proposées (fiche, revue, graphe) : la ligne directe sans limite, mais en latéral pas au-delà
 * de deux rangs (frère / sœur, oncle / tante et neveu / nièce, cousin / cousine germains,
 * beau-frère / belle-sœur, beau-père / belle-mère). Grand-oncle, petit-neveu, cousins issus de germain… ne sont pas proposés.
 */
const FAR = new Set([...W.gOncle, ...W.pNeveu, ...W.cousin2, ...W.cousinX]);
export const proposable = label => !!label && !FAR.has(label) && !/^arrière-.*(oncle|tante|neveu|nièce)/.test(label);

/**
 * Personnes reliées à `a` par des liens de famille (parents, enfants, conjoints, ancêtres déclarés), de proche en proche :
 * seules elles peuvent avoir une parenté avec `a`. Calculé une fois pour toutes les personnes de K.
 */
function family(K, a) {
  if (!K.comp) {
    const up = new Map(), find = x => { let r = x; while (up.has(r) && up.get(r) !== r) r = up.get(r); while (up.get(x) !== r && up.has(x)) { const n = up.get(x); up.set(x, r); x = n; } return r; };
    const join = (x, y) => { const rx = find(x), ry = find(y); if (rx !== ry) up.set(rx, ry); };
    for (const [c, ps] of K.parents) for (const p of ps) join(c, p);
    for (const [x, ss] of K.spouses) for (const y of ss) join(x, y);
    for (const [c, m] of K.gps) for (const g of m.keys()) join(c, g);
    K.comp = new Map();
    for (const id of K.ids) { const r = find(id); if (!K.comp.has(r)) K.comp.set(r, []); K.comp.get(r).push(id); }
    K.root = find;
  }
  return K.comp.get(K.root(a)) || [];
}

/** Famille proposée de `a` : [{ id, label }], du plus proche au plus éloigné. */
export function relatives(K, a) {
  const out = [];
  for (const b of family(K, a)) { const label = kin(K, a, b); if (proposable(label)) out.push({ id: b, label }); }
  return out.sort((x, y) => rank(x.label) - rank(y.label));
}
