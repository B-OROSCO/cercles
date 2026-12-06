// Indicateurs chiffrés sur les données (fonctions pures, sans DOM).
import { ageOf, circleTree, inCircle, ET } from './model.js';
import { deducedPairs } from './review.js';

const FAMILY = new Set(['conjoint', 'parent', 'fratrie', 'grandparent', 'arrieregp', 'famille']);
const median = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/** Tous les indicateurs : { tuiles, parAnnee, parCercle, parType, ages, connectes, aCompleter }. */
export function kpis(D, now = new Date()) {
  const y = now.getFullYear(), todayIso = now.toISOString().slice(0, 10);
  const in30 = new Date(now.getTime() + 30 * 864e5).toISOString().slice(0, 10);
  const P = D.personnes, E = D.evenements, L = D.liens, T = circleTree(D.cercles);
  const vivants = P.filter(p => !p.deces);
  const ages = vivants.map(p => ageOf(p, now)).filter(a => a != null && a >= 0);

  // Participation et liens par personne.
  const nEv = new Map(), nLien = new Map(), pairsEv = new Set();
  for (const e of E) {
    const ps = [...new Set(e.participants)];
    for (const id of ps) nEv.set(id, (nEv.get(id) || 0) + 1);
    for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) pairsEv.add([ps[i], ps[j]].sort().join('|'));
  }
  for (const l of L) { nLien.set(l.a, (nLien.get(l.a) || 0) + 1); nLien.set(l.b, (nLien.get(l.b) || 0) + 1); }
  const isoles = P.filter(p => !nEv.get(p.id) && !nLien.get(p.id)).length;
  const partMoy = E.length ? E.reduce((n, e) => n + new Set(e.participants).size, 0) / E.length : null;

  const tuiles = {
    personnes: P.length, deces: P.length - vivants.length,
    femmes: P.filter(p => p.genre === 'f').length, hommes: P.filter(p => p.genre === 'h').length,
    cercles: D.cercles.length, sousCercles: D.cercles.filter(c => T.parent(c.id)).length,
    evenements: E.length, cetteAnnee: E.filter(e => e.date.startsWith(y + '-')).length,
    aVenir: E.filter(e => e.date >= todayIso && e.date <= in30).length,
    liens: L.length, liensFamille: L.filter(l => FAMILY.has(l.type)).length,
    aVerifier: deducedPairs(D).length, pairesEv: pairsEv.size,
    ageMoyen: ages.length ? Math.round(ages.reduce((a, b) => a + b, 0) / ages.length) : null, ageMedian: median(ages),
    partMoy, isoles,
  };

  // Évènements par année (années sans évènement comprises, entre la première et la dernière).
  const yrs = E.map(e => +e.date.slice(0, 4)).filter(Boolean);
  const parAnnee = [];
  if (yrs.length) for (let a = Math.min(...yrs); a <= Math.max(...yrs); a++) parAnnee.push({ label: String(a), n: E.filter(e => e.date.startsWith(a + '-')).length });

  const parCercle = T.order.map(c => ({ id: c.id, label: c.nom, depth: T.depth(c.id), couleur: c.couleur, n: P.filter(p => inCircle(T, p, c.id)).length }));
  const parType = [...E.reduce((m, e) => m.set(e.type, (m.get(e.type) || 0) + 1), new Map())]
    .map(([t, n]) => ({ label: ET.get(t)?.nom || t, icon: ET.get(t)?.icone || '', n })).sort((a, b) => b.n - a.n);
  const TR = [[0, 17, 'Moins de 18 ans'], [18, 29, '18 – 29 ans'], [30, 44, '30 – 44 ans'], [45, 59, '45 – 59 ans'], [60, 74, '60 – 74 ans'], [75, 200, '75 ans et plus']];
  const agesT = TR.map(([a, b, label]) => ({ label, n: ages.filter(x => x >= a && x <= b).length }));
  const connectes = P.map(p => ({ id: p.id, label: p.nom, n: (nEv.get(p.id) || 0) + (nLien.get(p.id) || 0), ev: nEv.get(p.id) || 0, li: nLien.get(p.id) || 0 }))
    .filter(x => x.n).sort((a, b) => b.n - a.n || a.label.localeCompare(b.label, 'fr')).slice(0, 8);
  const aCompleter = [
    { label: 'Sans date de naissance', n: P.filter(p => !p.naissance).length },
    { label: 'Sans genre', n: P.filter(p => !p.genre).length },
    { label: 'Sans cercle', n: P.filter(p => !p.cercles.some(c => D.cercles.some(x => x.id === c))).length },
    { label: 'Sans e-mail ni téléphone', n: P.filter(p => !p.email && !p.tel).length },
    { label: 'Sans photo', n: P.filter(p => !p.photo).length },
  ];
  return { tuiles, parAnnee, parCercle, parType, ages: agesT, connectes, aCompleter };
}
