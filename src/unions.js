// Dates de couple (mariage, PACS, fiançailles, divorce) : la même date figure sur les deux fiches.
// Fonctions pures, sans DOM.
import { DT, normDates } from './model.js';

const isCouple = t => !!DT.get(t)?.couple;
/** Dates (triées) de « p » du type donné, avec la personne « o ». */
const datesWith = (p, type, o) => (p?.dates || []).filter(d => d.type === type && d.avec === o).map(d => d.date).sort();
const same = (x, y) => x.length === y.length && x.every((v, i) => v === y[i]);
const keyOf = d => `${d.type}|${d.avec}`;

/** Remplace, sur la fiche « o », les dates de ce type avec « p » par la liste donnée. */
export function setUnionDates(D, pid, oid, type, dates) {
  const o = D.personnes.find(x => x.id === oid); if (!o) return false;
  const keep = (o.dates || []).filter(d => !(d.type === type && d.avec === pid));
  o.dates = normDates([...keep, ...dates.map(date => ({ type, date, avec: pid }))]);
  return true;
}

/**
 * Après la modification de la fiche « p » (dates « avant » → p.dates) : chaque date de couple
 * ajoutée, changée ou retirée est reportée sur la fiche du conjoint concerné.
 * Un divorce saisi sans conjoint est rattaché au seul conjoint connu (mariage ou PACS), s'il n'y en a qu'un.
 * Avec before = null (import), seules les dates absentes de la fiche du conjoint y sont ajoutées.
 * Renvoie le nombre de fiches modifiées.
 */
export function syncUnions(D, p, before = []) {
  const fillOnly = before === null; before = before || [];
  const partners = [...new Set((p.dates || []).filter(d => (d.type === 'mariage' || d.type === 'pacs') && d.avec).map(d => d.avec))];
  if (partners.length === 1) for (const d of p.dates || []) if (d.type === 'divorce' && !d.avec) d.avec = partners[0];
  const pairs = new Set([...before, ...(p.dates || [])].filter(d => isCouple(d.type) && d.avec && d.avec !== p.id).map(keyOf));
  let n = 0;
  for (const k of pairs) {
    const [type, oid] = k.split('|');
    const now = datesWith(p, type, oid), was = (before || []).filter(d => d.type === type && d.avec === oid).map(d => d.date).sort();
    if (same(now, was) && !fillOnly) continue;
    const o = D.personnes.find(x => x.id === oid), theirs = datesWith(o, type, p.id);
    if (fillOnly && (theirs.length || !now.length)) continue;
    if (o && !same(theirs, now)) { setUnionDates(D, p.id, oid, type, now); n++; }
  }
  return n;
}

/**
 * Dates de couple qui ne correspondent pas d'une fiche à l'autre :
 * { a, b, type, da, db } avec da (dates de a avec b) et db (dates de b avec a) ; l'une des deux peut être vide.
 */
export function unionMismatches(D) {
  const P = new Map(D.personnes.map(p => [p.id, p])), out = [], seen = new Set();
  for (const p of D.personnes) for (const d of p.dates || []) {
    if (!isCouple(d.type) || !d.avec || d.avec === p.id || !P.has(d.avec)) continue;
    const [a, b] = [p.id, d.avec].sort(), k = `${d.type}|${a}|${b}`;
    if (seen.has(k)) continue; seen.add(k);
    const da = datesWith(P.get(a), d.type, b), db = datesWith(P.get(b), d.type, a);
    if (!same(da, db)) out.push({ key: k, a, b, type: d.type, da, db });
  }
  return out;
}

/** Reporte les dates présentes sur une seule des deux fiches (sans toucher aux dates en désaccord). */
export function fillMissingUnions(D) {
  let n = 0;
  for (const m of unionMismatches(D)) {
    if (!m.da.length) { setUnionDates(D, m.b, m.a, m.type, m.db); n++; } else if (!m.db.length) { setUnionDates(D, m.a, m.b, m.type, m.da); n++; }
  }
  return n;
}

/** Texte lisible d'une liste de dates : 12/06/1990, ou 12/06 si l'année est inconnue. */
export const datesText = l => l.map(b => (b.startsWith('--') ? `${b.slice(5)}/${b.slice(2, 4)}` : `${b.slice(8)}/${b.slice(5, 7)}/${b.slice(0, 4)}`)).join(', ');
