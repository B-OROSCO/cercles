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

/** Regroupe une liste d'objets { date } par jour. */
export function byDay(items) {
  const m = new Map();
  for (const x of items) { if (!x.date) continue; if (!m.has(x.date)) m.set(x.date, []); m.get(x.date).push(x); }
  return m;
}
