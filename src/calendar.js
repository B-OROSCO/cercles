// Outils de calendrier (sans DOM) : grilles de mois et anniversaires d'une année.
import { normBirth } from './model.js';

export const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
export const JOURS = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];
const pad = n => String(n).padStart(2, '0');
export const iso = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
const leap = y => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/**
 * Semaines (du lundi au dimanche) qui couvrent le mois `m` (0 = janvier) de l'année `y`.
 * Chaque jour : { date: 'AAAA-MM-JJ', jour, dansMois }.
 */
export function monthWeeks(y, m) {
  const first = new Date(y, m, 1), shift = (first.getDay() + 6) % 7; // lundi = 0
  const start = new Date(y, m, 1 - shift);
  const weeks = [];
  for (let w = 0; w < 6; w++) {
    const week = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + w * 7 + i);
      week.push({ date: iso(d.getFullYear(), d.getMonth(), d.getDate()), jour: d.getDate(), dansMois: d.getMonth() === m });
    }
    if (w > 3 && !week.some(x => x.dansMois)) break;
    weeks.push(week);
  }
  return weeks;
}

/** Anniversaires de l'année `y` : [{ date, id, age }] (le 29 février tombe le 28 les années non bissextiles). */
export function birthdaysIn(personnes, y) {
  const out = [];
  for (const p of personnes) {
    const b = normBirth(p.naissance); if (!b || p.deces) continue; // pas d'anniversaire pour les personnes décédées
    const known = !b.startsWith('--');
    let [mm, dd] = (known ? b.slice(5) : b.slice(2)).split('-').map(Number);
    if (mm === 2 && dd === 29 && !leap(y)) dd = 28;
    const by = known ? +b.slice(0, 4) : null;
    if (by && by > y) continue;
    out.push({ date: iso(y, mm - 1, dd), id: p.id, age: by ? y - by : null });
  }
  return out;
}

/**
 * Anniversaires de mariage et de PACS de l'année `y` : [{ date, id, d, ans, avec }].
 * Un couple n'apparaît qu'une fois ; rien après un divorce ou un décès.
 */
export function unionsIn(personnes, y) {
  const P = new Map(personnes.map(p => [p.id, p])), out = [], seen = new Set();
  for (const p of personnes) for (const d of p.dates || []) {
    if (d.type !== 'mariage' && d.type !== 'pacs') continue;
    const o = d.avec && P.get(d.avec);
    if (p.deces || o?.deces) continue;
    // Un divorce enregistré d'un côté ou de l'autre (avec ce conjoint, ou sans conjoint précisé) arrête les anniversaires.
    if ((p.dates || []).some(x => x.type === 'divorce' && (!d.avec || !x.avec || x.avec === d.avec))) continue;
    if (o && (o.dates || []).some(x => x.type === 'divorce' && (!x.avec || x.avec === p.id))) continue;
    const key = d.type + ':' + [p.id, d.avec || p.id].sort().join('|');
    if (seen.has(key)) continue; seen.add(key);
    const known = !d.date.startsWith('--');
    let [mm, dd] = (known ? d.date.slice(5) : d.date.slice(2)).split('-').map(Number);
    if (mm === 2 && dd === 29 && !leap(y)) dd = 28;
    const dy = known ? +d.date.slice(0, 4) : null;
    if (dy && dy >= y) continue;
    out.push({ date: iso(y, mm - 1, dd), id: p.id, d, ans: dy ? y - dy : null, avec: o ? o.id : '' });
  }
  return out;
}

/** Regroupe une liste d'objets { date } par jour. */
export function byDay(items) {
  const m = new Map();
  for (const x of items) { if (!x.date) continue; if (!m.has(x.date)) m.set(x.date, []); m.get(x.date).push(x); }
  return m;
}

/** Noms traditionnels des anniversaires de mariage les plus fêtés. */
export const NOCES = { 1: 'coton', 5: 'bois', 10: 'étain', 15: 'cristal', 20: 'porcelaine', 25: 'argent', 30: 'perle', 35: 'corail', 40: 'émeraude', 45: 'vermeil', 50: 'or', 55: 'orchidée', 60: 'diamant', 65: 'palissandre', 70: 'platine', 75: 'albâtre', 80: 'chêne' };

/**
 * Anniversaires (naissance, mariage, PACS) des `days` prochains jours à partir de `from` (aujourd'hui compris).
 * Renvoie [{ kind: 'naissance' | 'mariage' | 'pacs', date, jours, id, avec, n }] triés par date ;
 * n = âge atteint ou nombre d'années d'union (null si l'année est inconnue).
 */
export function upcoming(personnes, from = new Date(), days = 365) {
  const t0 = new Date(from.getFullYear(), from.getMonth(), from.getDate()), y = t0.getFullYear(), out = [];
  for (const yy of [y, y + 1]) {
    for (const b of birthdaysIn(personnes, yy)) out.push({ kind: 'naissance', date: b.date, id: b.id, avec: '', n: b.age });
    for (const u of unionsIn(personnes, yy)) out.push({ kind: u.d.type, date: u.date, id: u.id, avec: u.avec, n: u.ans });
  }
  return out.map(x => { const [a, m, d] = x.date.split('-').map(Number); return { ...x, jours: Math.round((new Date(a, m - 1, d) - t0) / 864e5) }; })
    .filter(x => x.jours >= 0 && x.jours < days && x.n !== 0)
    .sort((a, b) => a.jours - b.jours || (a.kind === 'naissance' ? -1 : 1));
}
