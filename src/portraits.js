// Galerie de portraits d'une personne et chronologies comparées par âge.
// Chaque portrait est une image rangée avec les pièces jointes (IndexedDB ou serveur) ;
// la fiche ne garde que { id, date, legende, nom, type, taille }, plus la date EXIF de la photo (exif)
// et les repères du visage pour le morphing (pts), s'ils sont connus.
// La date peut être partielle : « 1987 », « 1987-06 » ou « 1987-06-12 ».
import { normBirth } from './model.js';
import { normPts } from './morph.js';

const S = v => String(v ?? '');
const pad = n => String(n).padStart(2, '0');

/** Date de portrait : AAAA, AAAA-MM ou AAAA-MM-JJ ; accepte aussi « 06/1987 », « 12/06/1987 », « vers 1987 ». */
export function normPDate(s) {
  s = S(s).trim().replace(/^(vers|env\.?|environ|~|ca\.?)\s*/i, '');
  if (!s) return '';
  let m;
  if ((m = s.match(/^(\d{4})$/))) return m[1];
  if ((m = s.match(/^(\d{4})-(\d{1,2})$/)) && +m[2] >= 1 && +m[2] <= 12) return `${m[1]}-${pad(m[2])}`;
  if ((m = s.match(/^(\d{1,2})[/.](\d{4})$/)) && +m[1] >= 1 && +m[1] <= 12) return `${m[2]}-${pad(m[1])}`;
  const b = normBirth(s);
  return b && !b.startsWith('--') ? b : '';
}
/** « 1987 », « juin 1987 » ou « 12/06/1987 ». */
const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
export function pdateText(d) {
  d = normPDate(d); if (!d) return '';
  const [y, m, j] = d.split('-');
  return j ? `${j}/${m}/${y}` : m ? `${MOIS[+m - 1]} ${y}` : y;
}
/** Valeur à afficher dans le champ de saisie. */
export const pdateField = d => { d = normPDate(d); if (!d) return ''; const [y, m, j] = d.split('-'); return j ? `${j}/${m}/${y}` : m ? `${m}/${y}` : y; };

export function normPortraits(a) {
  return (Array.isArray(a) ? a : []).filter(x => x && x.id)
    .map(x => {
      const o = { id: S(x.id), date: normPDate(x.date), legende: S(x.legende).trim(), nom: S(x.nom || 'portrait'), type: S(x.type || 'image/jpeg'), taille: +x.taille || 0 };
      const ex = normPDate(x.exif), pts = normPts(x.pts);
      if (ex) o.exif = ex;
      if (pts) o.pts = pts;
      return o;
    })
    .sort((x, y) => (x.date || '9999').localeCompare(y.date || '9999'));
}

/**
 * Âge à une date de portrait (ou d'évènement), d'après la naissance.
 * Renvoie { age, approx } ou null (naissance ou date inconnue, ou date avant la naissance).
 * approx : la date ou la naissance n'est connue qu'à l'année (ou au mois), l'âge peut avoir un an de trop.
 */
export function ageAt(naissance, date) {
  const b = normBirth(naissance); if (!b || b.startsWith('--')) return null;
  const d = normPDate(date); if (!d) return null;
  const [by, bm, bd] = b.split('-').map(Number);
  const [y, m, j] = d.split('-').map(Number);
  let age = y - by, approx = false;
  if (!m) approx = true;
  else if (m < bm) age--;
  else if (m === bm) { if (!j) approx = true; else if (j < bd) age--; }
  if (age < 0) return null;
  return { age, approx };
}
/** « 12 ans », « 1 an », « 6 mois » n'existe pas ici : l'âge est en années. */
export const ageText = a => (a == null ? '' : `${a.approx ? '≈ ' : ''}${a.age} an${a.age > 1 ? 's' : ''}`);

/** Tranche d'âge (pas en années) : « 10-14 ans » pour 12 avec un pas de 5, « 12 ans » avec un pas de 1. */
export const bucketOf = (age, step) => Math.floor(age / step) * step;
export const bucketText = (b, step) => (step === 1 ? `${b} an${b > 1 ? 's' : ''}` : `${b}–${b + step - 1} ans`);

/**
 * Grille des chronologies comparées : une ligne par personne, une colonne par tranche d'âge.
 * people : [{ id, naissance, deces, portraits, evts: [{ date, titre, icon }] }]
 * Renvoie { cols: [tranche…], rows: [{ p, cells: Map(tranche → { ph: [portrait + age], ev: [evt + age] }), noBirth, undated }] }.
 * Avec `all`, toutes les tranches entre la plus petite et la plus grande ; sinon seulement celles qui ont du contenu.
 */
export function ageGrid(people, { step = 5, events = true, all = true } = {}) {
  const used = new Set();
  const rows = people.map(p => {
    const cells = new Map(), cell = b => { if (!cells.has(b)) cells.set(b, { ph: [], ev: [] }); return cells.get(b); };
    const noBirth = !normBirth(p.naissance) || normBirth(p.naissance).startsWith('--');
    let undated = 0;
    for (const x of p.portraits || []) {
      const a = ageAt(p.naissance, x.date);
      if (!a) { undated++; continue; }
      const b = bucketOf(a.age, step); cell(b).ph.push({ ...x, a }); used.add(b);
    }
    if (events) for (const e of p.evts || []) {
      const a = ageAt(p.naissance, e.date); if (!a) continue;
      const b = bucketOf(a.age, step); cell(b).ev.push({ ...e, a }); used.add(b);
    }
    return { p, cells, noBirth, undated };
  });
  let cols = [...used].sort((a, b) => a - b);
  if (all && cols.length) { const out = []; for (let b = cols[0]; b <= cols[cols.length - 1]; b += step) out.push(b); cols = out; }
  return { cols, rows };
}

/* ---------- import depuis un dossier ---------- */
const IMG_EXT = /\.(jpe?g|png|gif|webp|avif|bmp)$/i;
/** Nom de fichier sans extension, en minuscules : sert à reconnaître une image déjà importée. */
export const baseName = n => S(n).split('/').pop().replace(/\.[^.]+$/, '').toLowerCase();
/**
 * Images d'un dossier choisi (input webkitdirectory) : `files` porte name, type et webkitRelativePath.
 * Rend [{ f, path, dir, name, known }] trié par sous-dossier puis nom (ordre « naturel » : 2 avant 10) ;
 * `known` vaut true quand un portrait de ce nom existe déjà. Les fichiers cachés (.xxx) sont ignorés.
 */
export function folderImages(files, existingNames = []) {
  const seen = new Set([...existingNames].map(baseName));
  const cmp = new Intl.Collator('fr', { numeric: true, sensitivity: 'base' }).compare;
  return [...files]
    .map(f => {
      const path = S(f.webkitRelativePath || f.name), parts = path.split('/');
      return { f, path, name: parts.pop(), dir: parts.slice(1).join('/'), hidden: parts.some(x => x.startsWith('.')) };
    })
    .filter(x => !x.hidden && !x.name.startsWith('.') && (/^image\//.test(S(x.f.type)) ? !/heic|heif|tiff/i.test(x.f.type) : IMG_EXT.test(x.name)))
    .map(({ hidden, ...x }) => ({ ...x, known: seen.has(baseName(x.name)) }))
    .sort((a, b) => cmp(a.dir, b.dir) || cmp(a.name, b.name));
}
