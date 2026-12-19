// Galerie de portraits d'une personne et chronologies comparées par âge.
// Chaque portrait est une image rangée avec les pièces jointes (IndexedDB ou serveur) ;
// la fiche ne garde que { id, date, legende, nom, type, taille }, plus la date EXIF de la photo (exif), la date du fichier d'origine (fdate)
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
      const ex = normPDate(x.exif), fd = normPDate(x.fdate), pts = normPts(x.pts);
      if (ex) o.exif = ex;
      if (fd) o.fdate = fd;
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

/* ---------- dates proposées : EXIF, nom du fichier, date du fichier ---------- */
const MOIS_N = { janv: 1, jan: 1, janvier: 1, fevr: 2, fev: 2, fevrier: 2, feb: 2, mars: 3, mar: 3, avr: 4, avril: 4, apr: 4, mai: 5, may: 5, juin: 6, jun: 6, juil: 7, juillet: 7, jul: 7, aout: 8, aug: 8, sept: 9, sep: 9, septembre: 9, oct: 10, octobre: 10, nov: 11, novembre: 11, dec: 12, decembre: 12 };
const okY = y => y >= 1826 && y <= 2100;
const ymd = (y, m, d) => {
  y = +y; m = +m; d = +d;
  if (!okY(y) || m < 1 || m > 12 || d < 1 || d > 31) return '';
  const t = new Date(Date.UTC(y, m - 1, d)); if (t.getUTCMonth() !== m - 1) return '';
  return `${y}-${pad(m)}-${pad(d)}`;
};
/**
 * Date écrite dans un nom de fichier : « IMG_20190612_143000 », « 2019-06-12 », « 12.06.1987 »,
 * « 1987-06 », « 06-1987 », « juin 1987 », « Noël 1987 »… Rend AAAA, AAAA-MM ou AAAA-MM-JJ, ou ''.
 */
export function nameDate(name) {
  const n = baseName(name).normalize('NFD').replace(/[\u0300-\u036f]/g, ''), D = '[-_.]'; // pas d'espace : « Été 1995 2 » n'est pas février 1995
  let m;
  if ((m = n.match(/(?:^|\D)((?:18|19|20)\d{2})(\d{2})(\d{2})(?!\d)/)) && ymd(m[1], m[2], m[3])) return ymd(m[1], m[2], m[3]);
  if ((m = n.match(new RegExp(`(?:^|\\D)(\\d{4})${D}(\\d{1,2})${D}(\\d{1,2})(?!\\d)`))) && ymd(m[1], m[2], m[3])) return ymd(m[1], m[2], m[3]);
  if ((m = n.match(new RegExp(`(?:^|\\D)(\\d{1,2})${D}(\\d{1,2})${D}(\\d{4})(?!\\d)`))) && ymd(m[3], m[2], m[1])) return ymd(m[3], m[2], m[1]);
  if ((m = n.match(new RegExp(`(?:^|\\D)(\\d{4})${D}(\\d{1,2})(?![\\d])`))) && okY(+m[1]) && +m[2] >= 1 && +m[2] <= 12) return `${m[1]}-${pad(m[2])}`;
  if ((m = n.match(new RegExp(`(?:^|\\D)(\\d{1,2})${D}(\\d{4})(?!\\d)`))) && okY(+m[2]) && +m[1] >= 1 && +m[1] <= 12) return `${m[2]}-${pad(m[1])}`;
  if ((m = n.match(/(?:^|\D)(\d{1,2})(?:er)?[-_. ]+([a-z]{3,9})\.?[-_. ]*((?:18|19|20)\d{2})(?!\d)/)) && MOIS_N[m[2]] && ymd(m[3], MOIS_N[m[2]], m[1])) return ymd(m[3], MOIS_N[m[2]], m[1]);
  if ((m = n.match(/(?:^|[^a-z])([a-z]{3,9})\.?[-_. ]*((?:18|19|20)\d{2})(?!\d)/)) && MOIS_N[m[1]] && okY(+m[2])) return `${m[2]}-${pad(MOIS_N[m[1]])}`;
  if ((m = n.match(/(?:^|[^a-z])(noel|reveillon)[-_. ]*((?:18|19|20)\d{2})(?!\d)/)) && okY(+m[2])) return `${m[2]}-12-${m[1] === 'noel' ? 25 : 24}`;
  if ((m = n.match(/(?:^|\D)((?:18|19|20)\d{2})(?!\d)/)) && okY(+m[1])) return m[1];
  return '';
}
/** Date de dernière modification d'un fichier (ms) → AAAA-MM-JJ, heure locale. */
export function fileDate(ms) {
  if (!ms || !Number.isFinite(+ms)) return '';
  const t = new Date(+ms);
  return ymd(t.getFullYear(), t.getMonth() + 1, t.getDate());
}
export const HINT_SRC = { exif: ['📷', 'Prise de vue'], nom: ['🏷️', 'Nom du fichier'], fichier: ['🗂️', 'Date du fichier'] };
/**
 * Dates proposées pour un portrait, par ordre de confiance (EXIF, nom du fichier, date du fichier),
 * sans doublon ; `before` = antérieure à la naissance (souvent la date d'une numérisation).
 * `best` = la première qui n'est pas avant la naissance (ou la première tout court).
 */
export function dateHints(x, naissance) {
  const b = normBirth(naissance), born = b && !b.startsWith('--') ? b : '';
  const out = [];
  for (const [src, d] of [['exif', normPDate(x.exif)], ['nom', nameDate(x.nom)], ['fichier', normPDate(x.fdate)]]) {
    if (!d || out.some(h => h.date === d)) continue;
    out.push({ src, date: d, before: !!born && d.slice(0, born.length >= d.length ? d.length : born.length) < born.slice(0, d.length) });
  }
  // Au jour près si possible : une date plus précise qui concorde avec la meilleure (même année, même mois) l'emporte,
  // par exemple « Noël 1987 » dans le nom et le 25/12/1987 dans l'EXIF ou la date du fichier.
  let best = out.find(h => !h.before) || out[0] || null;
  if (best && best.date.length < 10) best = out.filter(h => !h.before && h.date.startsWith(best.date)).sort((a, b) => b.date.length - a.date.length)[0] || best;
  return { hints: out, best };
}
