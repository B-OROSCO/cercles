// Impression de l'arbre familial sur une page A4 : cadres des cases, style des liens et cadre de page au choix.
// Fonctions pures (sans DOM) : elles renvoient du SVG en texte, utilisé pour l'aperçu et pour l'impression.

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const r1 = n => Math.round(n * 10) / 10;

/** Cadres des cases. w, h : taille de la case ; pad : retrait du contenu à gauche ; centre : texte centré. */
export const FRAMES = [
  { id: 'moderne', nom: 'Arrondi', genre: 'moderne', w: 180, h: 66, pad: 0 },
  { id: 'epure', nom: 'Épuré', genre: 'moderne', w: 180, h: 62, pad: 6 },
  { id: 'ombre', nom: 'Carte ombrée', genre: 'moderne', w: 180, h: 66, pad: 0 },
  { id: 'pastille', nom: 'Pastille', genre: 'moderne', w: 186, h: 62, pad: 6 },
  { id: 'contour', nom: 'Double trait', genre: 'moderne', w: 180, h: 66, pad: 2 },
  { id: 'hexa', nom: 'Hexagone', genre: 'moderne', w: 196, h: 66, pad: 12 },
  { id: 'etiquette', nom: 'Étiquette', genre: 'moderne', w: 192, h: 64, pad: 2 },
  { id: 'bulle', nom: 'Bandeau', genre: 'moderne', w: 180, h: 72, pad: 0, dy: -5 },
  { id: 'parchemin', nom: 'Parchemin', genre: 'ancien', w: 196, h: 76, pad: 8, centre: true },
  { id: 'medaillon', nom: 'Médaillon', genre: 'ancien', w: 226, h: 86, pad: 18, centre: true },
  { id: 'cartouche', nom: 'Cartouche', genre: 'ancien', w: 196, h: 74, pad: 8, centre: true },
  { id: 'baroque', nom: 'Fleurons', genre: 'ancien', w: 200, h: 78, pad: 10, centre: true },
  { id: 'ogive', nom: 'Arche gothique', genre: 'ancien', w: 196, h: 90, pad: 8, centre: true, dy: 8 },
  { id: 'artdeco', nom: 'Art déco', genre: 'ancien', w: 198, h: 78, pad: 8, centre: true },
  { id: 'enluminure', nom: 'Enluminure', genre: 'ancien', w: 204, h: 80, pad: 14, centre: true },
  { id: 'blason', nom: 'Écu', genre: 'ancien', w: 200, h: 88, pad: 10, centre: true, dy: -4 },
];
/** Styles des liens entre les cases. */
export const LINKS = [
  { id: 'coude', nom: 'Équerre', genre: 'moderne' },
  { id: 'arrondi', nom: 'Équerre arrondie', genre: 'moderne' },
  { id: 'courbe', nom: 'Courbe', genre: 'moderne' },
  { id: 'droit', nom: 'Droit', genre: 'moderne' },
  { id: 'pointille', nom: 'Pointillé', genre: 'moderne' },
  { id: 'epais', nom: 'Trait épais', genre: 'moderne' },
  { id: 'fleche', nom: 'Flèche', genre: 'moderne' },
  { id: 'double', nom: 'Double filet', genre: 'ancien' },
  { id: 'plume', nom: 'Plume et losanges', genre: 'ancien' },
  { id: 'branche', nom: 'Branche', genre: 'ancien' },
  { id: 'perles', nom: 'Perles', genre: 'ancien' },
  { id: 'torsade', nom: 'Torsade', genre: 'ancien' },
];
/** Cadres de la page. */
export const PAGES = [
  { id: 'aucun', nom: 'Sans cadre' },
  { id: 'filet', nom: 'Filet moderne' },
  { id: 'double', nom: 'Double filet' },
  { id: 'orne', nom: 'Orné ancien' },
  { id: 'parchemin', nom: 'Parchemin' },
];
/** Fonds de page (motif discret dessiné sur la couleur du papier). */
export const FONDS = [
  { id: 'uni', nom: 'Uni' },
  { id: 'degrade', nom: 'Dégradé' },
  { id: 'quadrille', nom: 'Quadrillé' },
  { id: 'points', nom: 'Points' },
  { id: 'lignes', nom: 'Lignes' },
  { id: 'vieilli', nom: 'Papier vieilli' },
];
/** Couleurs réglables ; vide = couleur de la palette. */
export const COLORS = [
  { id: 'fond', nom: 'Fond de la page' },
  { id: 'caseFond', nom: 'Fond des cases' },
  { id: 'caseBord', nom: 'Bord des cases' },
  { id: 'texte', nom: 'Texte' },
  { id: 'lien', nom: 'Liens' },
  { id: 'couple', nom: 'Couples' },
];
export const PALETTES = [
  { id: 'couleurs', nom: 'Couleurs' },
  { id: 'sepia', nom: 'Sépia' },
  { id: 'nb', nom: 'Noir et blanc' },
];
export const DEFAULTS = { frame: 'moderne', link: 'coude', page: 'filet', palette: 'couleurs', orient: 'auto', photos: true, kin: true, years: true, sub: '', divorce: 'barre', fond: 'uni', noms: 'couper' };
/** Affichage des noms trop longs pour la case. */
export const NOMS = [
  { id: 'couper', nom: 'Tronqués (…)' },
  { id: 'elargir', nom: 'Complets, case élargie' },
  { id: 'ligne', nom: 'Complets, sur deux lignes' },
];

const FR = new Map(FRAMES.map(f => [f.id, f]));
const GX = 26, GY = 72;
/** Zone imprimable d'une page A4 avec 12 mm de marge (en mm), un peu réduite en hauteur pour ne jamais déborder sur une 2e page. */
export const PAGE_MM = { portrait: [186, 270], paysage: [273, 183] };
const U = 4; // unités SVG par mm

/** Couleurs du papier, de l'encre, des liens et des bords selon la palette et le genre du cadre. */
export function inks(palette, genre = 'moderne') {
  if (palette === 'nb') return { paper: '#fff', fill: '#fff', ink: '#111', mute: '#555', line: '#333', couple: '#333', edge: '#333', accent: '#000', avatar: '#6b6b6b' };
  if (palette === 'sepia') return { paper: '#fbf5e6', fill: '#fbf5e6', ink: '#3f2c17', mute: '#7a5a32', line: '#7a5a32', couple: '#7a5a32', edge: '#8b6b3d', accent: '#5b3a17', avatar: '#9a7444' };
  return genre === 'ancien'
    ? { paper: '#fff', fill: '#fbf6ea', ink: '#2b2116', mute: '#6b5a44', line: '#8b6b3d', couple: '#b23a5a', edge: null, accent: '#8b5a1d' }
    : { paper: '#fff', fill: '#fff', ink: '#1d2230', mute: '#5f6677', line: '#8a93a3', couple: '#d9466f', edge: null, accent: '#e0533c' };
}

/** Encres de la palette, avec les couleurs choisies à la main (o.colors). */
export function inksFor(o, genre) {
  const K = inks(o.palette, genre), c = o.colors || {};
  if (c.fond) K.paper = c.fond;
  if (c.caseFond) K.fill = c.caseFond;
  if (c.caseBord) { K.edge = c.caseBord; K.avatar = K.avatar || null; }
  if (c.texte) { K.ink = c.texte; K.mute = c.texte; }
  if (c.lien) K.line = c.lien;
  if (c.couple) K.couple = c.couple;
  return K;
}
/** Couleur effective (palette ou choix), pour pré-remplir les sélecteurs de couleur. */
export function colorValue(o, id, genre) {
  const K = inksFor(o, genre);
  return { fond: K.paper, caseFond: K.fill, caseBord: K.edge || '#e0533c', texte: K.ink, lien: K.line, couple: K.couple }[id];
}

/* ---------- cadres des cases ---------- */
function wavy(w, h, a = 2.2, step = 14) {
  // Bord légèrement ondulé, régulier (pas de hasard : même rendu à chaque fois).
  const pts = [], x0 = -w / 2, y0 = -h / 2;
  const edge = (ax, ay, bx, by, phase) => {
    const len = Math.hypot(bx - ax, by - ay), n = Math.max(2, Math.round(len / step)), nx = -(by - ay) / len, ny = (bx - ax) / len;
    for (let i = 0; i < n; i++) { const t = i / n, o = Math.sin(i * 2.1 + phase) * a; pts.push([ax + (bx - ax) * t + nx * o, ay + (by - ay) * t + ny * o]); }
  };
  edge(x0, y0, -x0, y0, 0); edge(-x0, y0, -x0, -y0, 1); edge(-x0, -y0, x0, -y0, 2); edge(x0, -y0, x0, y0, 3);
  return 'M' + pts.map(([x, y]) => `${r1(x)},${r1(y)}`).join('L') + 'Z';
}
function concave(w, h, r) {
  const a = w / 2, b = h / 2;
  return `M${-a + r},${-b}H${a - r}A${r},${r} 0 0 0 ${a},${-b + r}V${b - r}A${r},${r} 0 0 0 ${a - r},${b}H${-a + r}A${r},${r} 0 0 0 ${-a},${b - r}V${-b + r}A${r},${r} 0 0 0 ${-a + r},${-b}Z`;
}
/** Fleuron d'angle (volute), dessiné pour le coin haut gauche puis retourné. */
const CURL = 'M0,12C0,4 4,0 12,0M4,16C4,8 8,4 16,4M7,7c3,-1 5,1 4,3c-1,2 -4,1 -3,-1';
function corners(w, h, s, color, inset = 0, k = 1) {
  const a = w / 2 - inset, b = h / 2 - inset;
  return [[-a, -b, 1, 1], [a, -b, -1, 1], [a, b, -1, -1], [-a, b, 1, -1]]
    .map(([x, y, sx, sy]) => `<path d="${CURL}" transform="translate(${r1(x)},${r1(y)}) scale(${sx * k},${sy * k})" fill="none" stroke="${color}" stroke-width="${s}" stroke-linecap="round"/>`).join('');
}
const diamond = (x, y, s, c) => `<path d="M${r1(x)},${r1(y - s)}L${r1(x + s)},${r1(y)}L${r1(x)},${r1(y + s)}L${r1(x - s)},${r1(y)}Z" fill="${c}"/>`;

/**
 * Fond et bord d'une case centrée sur 0,0.
 * c : couleur de la personne ; root : personne centrale ; K : encres (inks()).
 */
export function frameSVG(id, c, K, root = false) {
  const f = typeof id === 'object' ? id : FR.get(id) || FRAMES[0], w = f.w, h = f.h, edge = K.edge || c, sw = root ? 1.6 : 1, acc = root ? K.accent : edge;
  switch (f.id) {
    case 'epure':
      return `<rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="3" fill="${K.fill}" stroke="${root ? acc : '#c9ced8'}" stroke-width="${root ? 2 : 1}"/><rect x="${-w / 2}" y="${-h / 2}" width="6" height="${h}" rx="2" fill="${edge}"/>`;
    case 'ombre':
      return `<rect x="${-w / 2 + 1.5}" y="${-h / 2 + 3}" width="${w}" height="${h}" rx="14" fill="#000" opacity=".12"/><rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="14" fill="${K.fill}" stroke="${root ? acc : '#e3e6ec'}" stroke-width="${root ? 2.5 : 1}"/><rect x="${-w / 2 + 14}" y="${-h / 2}" width="${w - 28}" height="3" fill="${edge}"/>`;
    case 'pastille':
      return `<rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="${h / 2}" fill="${edge}" fill-opacity="${root ? .26 : .13}" stroke="${root ? acc : 'none'}" stroke-width="2"/>`;
    case 'parchemin': {
      const p = wavy(w, h);
      return `<path d="${p}" fill="${K.fill === '#fff' ? '#f6ecd2' : K.fill}" stroke="${K.edge || '#8b6b3d'}" stroke-width="${1.2 * sw}" stroke-linejoin="round"/><path d="${wavy(w - 12, h - 12, 1.2, 12)}" fill="none" stroke="${root ? acc : K.edge || '#8b6b3d'}" stroke-width="${.6 * sw}" opacity=".7"/>`;
    }
    case 'medaillon':
      return `<ellipse rx="${w / 2}" ry="${h / 2}" fill="${K.fill}" stroke="${root ? acc : edge}" stroke-width="${2.2 * sw}"/><ellipse rx="${w / 2 - 5}" ry="${h / 2 - 5}" fill="none" stroke="${root ? acc : edge}" stroke-width=".8"/>${diamond(0, -h / 2, 4, root ? acc : edge)}${diamond(0, h / 2, 4, root ? acc : edge)}`;
    case 'cartouche':
      return `<path d="${concave(w, h, 12)}" fill="${K.fill}" stroke="${root ? acc : edge}" stroke-width="${1.8 * sw}"/><path d="${concave(w - 10, h - 10, 9)}" fill="none" stroke="${root ? acc : edge}" stroke-width=".8"/>`;
    case 'baroque':
      return `<rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" fill="${K.fill}" stroke="${root ? acc : edge}" stroke-width="${1.6 * sw}"/><rect x="${-w / 2 + 5}" y="${-h / 2 + 5}" width="${w - 10}" height="${h - 10}" fill="none" stroke="${root ? acc : edge}" stroke-width=".7"/>${corners(w, h, 1, root ? acc : edge, 5, .9)}${diamond(0, -h / 2, 3.5, root ? acc : edge)}${diamond(0, h / 2, 3.5, root ? acc : edge)}`;
    case 'contour':
      return `<rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="9" fill="${K.fill}" stroke="${root ? acc : edge}" stroke-width="${1.4 * sw}"/><rect x="${-w / 2 + 4}" y="${-h / 2 + 4}" width="${w - 8}" height="${h - 8}" rx="6" fill="none" stroke="${root ? acc : edge}" stroke-width=".8"/>`;
    case 'hexa': {
      const a = w / 2, b = h / 2, k = 16;
      return `<path d="M${-a + k},${-b}H${a - k}L${a},0L${a - k},${b}H${-a + k}L${-a},0Z" fill="${K.fill}" stroke="${root ? acc : edge}" stroke-width="${(root ? 2.6 : 1.8)}" stroke-linejoin="round"/>`;
    }
    case 'etiquette': {
      const a = w / 2, b = h / 2;
      return `<path d="M${-a + 6},${-b}H${a - 18}L${a},0L${a - 18},${b}H${-a + 6}Q${-a},${b} ${-a},${b - 6}V${-b + 6}Q${-a},${-b} ${-a + 6},${-b}Z" fill="${K.fill}" stroke="${root ? acc : edge}" stroke-width="${root ? 2.6 : 1.6}" stroke-linejoin="round"/><circle cx="${a - 14}" r="3" fill="none" stroke="${root ? acc : edge}" stroke-width="1"/>`;
    }
    case 'bulle': {
      const col = root ? acc : edge;
      return `<rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="10" fill="${col}"/><rect x="${-w / 2 + 1.5}" y="${-h / 2 + 1.5}" width="${w - 3}" height="${h - 14}" rx="9" fill="${K.fill}"/><rect x="${-w / 2 + 1.5}" y="${-h / 2 + 12}" width="${w - 3}" height="${h - 24.5}" fill="${K.fill}"/>`;
    }
    case 'ogive': {
      const a = w / 2, b = h / 2, arch = (a2, b2) => `M${-a2},${b2}V${-b2 + 24}C${-a2},${-b2 + 6} ${-a2 * .45},${-b2} 0,${-b2}C${a2 * .45},${-b2} ${a2},${-b2 + 6} ${a2},${-b2 + 24}V${b2}Z`;
      return `<path d="${arch(a, b)}" fill="${K.fill}" stroke="${root ? acc : edge}" stroke-width="${1.8 * sw}"/><path d="${arch(a - 5, b - 5)}" fill="none" stroke="${root ? acc : edge}" stroke-width=".8"/>${diamond(0, -b, 4, root ? acc : edge)}`;
    }
    case 'artdeco': {
      const st = (a, b, k) => `M${-a + k},${-b}H${a - k}V${-b + k}H${a}V${b - k}H${a - k}V${b}H${-a + k}V${b - k}H${-a}V${-b + k}H${-a + k}Z`;
      const a = w / 2, b = h / 2, col = root ? acc : edge;
      return `<path d="${st(a, b, 9)}" fill="${K.fill}" stroke="${col}" stroke-width="${1.6 * sw}"/><path d="${st(a - 5, b - 5, 7)}" fill="none" stroke="${col}" stroke-width=".7"/>${[-14, -7, 0, 7, 14].map(x => `<path d="M0,${-b + 1}L${x},${-b + 8}" stroke="${col}" stroke-width=".7"/>`).join('')}${[-14, -7, 0, 7, 14].map(x => `<path d="M0,${b - 1}L${x},${b - 8}" stroke="${col}" stroke-width=".7"/>`).join('')}`;
    }
    case 'enluminure': {
      const a = w / 2, b = h / 2, col = root ? acc : edge, sq = (x, y) => `<rect x="${x - 7}" y="${y - 7}" width="14" height="14" fill="${col}"/><rect x="${x - 3.5}" y="${y - 3.5}" width="7" height="7" fill="${K.fill}"/><circle cx="${x}" cy="${y}" r="1.6" fill="${col}"/>`;
      return `<rect x="${-a}" y="${-b}" width="${w}" height="${h}" fill="${K.fill}" stroke="${col}" stroke-width="${3 * sw}"/><rect x="${-a + 6}" y="${-b + 6}" width="${w - 12}" height="${h - 12}" fill="none" stroke="${col}" stroke-width=".8" stroke-dasharray="1 2.5"/>${sq(-a, -b)}${sq(a, -b)}${sq(a, b)}${sq(-a, b)}`;
    }
    case 'blason': {
      const a = w / 2, b = h / 2, sh = (a2, b2) => `M${-a2},${-b2}H${a2}V${b2 * .25}C${a2},${b2 * .7} ${a2 * .4},${b2 * .8} 0,${b2}C${-a2 * .4},${b2 * .8} ${-a2},${b2 * .7} ${-a2},${b2 * .25}Z`;
      return `<path d="${sh(a, b)}" fill="${K.fill}" stroke="${root ? acc : edge}" stroke-width="${1.8 * sw}"/><path d="${sh(a - 5, b - 5)}" fill="none" stroke="${root ? acc : edge}" stroke-width=".8"/>`;
    }
    default:
      return `<rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="12" fill="${root ? '#fff7f2' : K.fill}" stroke="${root ? acc : edge}" stroke-width="${root ? 3 : 2}"/>`;
  }
}

/** Contenu d'une case : photo ou initiales, nom, parenté, années. */
/** Largeur approximative d'un caractère, selon la police du cadre. */
const charW = (size, f) => size * (f.genre === 'ancien' ? .58 : .55);
/** Zone de texte d'une case : début, fin, largeur disponible. */
function textArea(f, photos) {
  const R = 17, ax = -f.w / 2 + f.pad + 8 + R;
  const tx0 = photos ? ax + R + 9 : -f.w / 2 + f.pad + 12, tx1 = f.w / 2 - f.pad - 10;
  return { ax, R, tx0, tx1, avail: tx1 - tx0 };
}
/** Coupe un nom en deux lignes, à l'espace (ou au trait d'union) le plus proche du milieu. */
export function splitName(t) {
  const cuts = [...t.matchAll(/[ -]/g)].map(m => m.index);
  if (!cuts.length) return [t];
  const c = cuts.reduce((b, i) => (Math.abs(i - t.length / 2) < Math.abs(b - t.length / 2) ? i : b));
  return [t.slice(0, t[c] === '-' ? c + 1 : c).trim(), t.slice(c + 1).trim()];
}
/** Cadre effectif d'une case : élargi ou rehaussé si le nom doit tenir en entier. */
function sizeFor(f, who, mode, o) {
  const name = who.nom + (who.dead ? ' †' : ''), { avail } = textArea(f, o.photos), cw = charW(13, f);
  if (name.length * cw <= avail || mode === 'couper') return { ...f, lines: [name] };
  if (mode === 'elargir') return { ...f, w: Math.ceil(f.w + name.length * cw - avail + 4), lines: [name] };
  const two = splitName(name);
  const longest = Math.max(...two.map(t => t.length)) * cw;
  return { ...f, w: longest > avail ? Math.ceil(f.w + longest - avail + 4) : f.w, h: two.length > 1 ? f.h + 15 : f.h, lines: two };
}
function cardContent(f, who, K, o, uid) {
  const font = f.genre === 'ancien' ? `Georgia,'Times New Roman',serif` : 'Inter,sans-serif';
  const photo = o.photos, { ax, R, tx0, tx1, avail } = textArea(f, photo);
  const names = (f.lines || [who.nom + (who.dead ? ' †' : '')]).map(t => [t, 600, 13, K.ink, '', 15]);
  names[names.length - 1][5] = 17;
  const lines = [...names, o.kin && who.kin && [who.kin, 400, 11.5, K.mute, f.genre === 'ancien' ? 'italic' : '', 17], o.years && who.years && [who.years, 400, 11, K.mute, '', 17]].filter(Boolean);
  const total = lines.slice(0, -1).reduce((h, l) => h + l[5], 0);
  const x = f.centre ? (tx0 + tx1) / 2 : tx0, anchor = f.centre ? 'middle' : 'start';
  let s = '';
  if (photo) {
    s += `<circle cx="${ax}" r="${R}" fill="${K.avatar || who.color}"/>`;
    if (who.photo) s += `<clipPath id="${uid}"><circle cx="${ax}" r="${R - 1}"/></clipPath><image href="${esc(who.photo)}" x="${ax - R}" y="${-R}" width="${2 * R}" height="${2 * R}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${uid})"/>`;
    else s += `<text x="${ax}" dy=".35em" text-anchor="middle" fill="#fff" style="font:600 12px Sora,sans-serif">${esc(who.ini)}</text>`;
    if (f.genre === 'ancien') s += `<circle cx="${ax}" r="${R + 2.5}" fill="none" stroke="${K.edge || K.line}" stroke-width=".8"/>`;
  }
  let y = -total / 2;
  for (const [t, wgt, size, fill, st, step] of lines) {
    s += `<text x="${r1(x)}" y="${r1(y)}" dy=".35em" text-anchor="${anchor}" fill="${fill}" style="font:${st} ${wgt} ${size}px ${font}">${esc(clip(t, Math.floor(avail / charW(size, f))))}</text>`;
    y += step;
  }
  return s;
}
const clip = (s, n) => (s.length > n ? s.slice(0, Math.max(1, n - 1)) + '…' : s);

/* ---------- liens ---------- */
/** Tracé d'une filiation entre (x0, y0) (milieu du couple ou bas du parent) et le haut de l'enfant (x1, y1). */
const SHAPE = { pointille: 'coude', fleche: 'coude', torsade: 'coude', epais: 'arrondi', branche: 'courbe', perles: 'courbe', plume: 'courbe' };
export function linkPath(style, x0, y0, x1, y1, gap = GY) {
  style = SHAPE[style] || style;
  const ym = y1 - gap / 2;
  if (style === 'droit') return `M${r1(x0)},${r1(y0)}L${r1(x1)},${r1(y1)}`;
  if (style === 'courbe' || style === 'plume') { const m = (y0 + y1) / 2; return `M${r1(x0)},${r1(y0)}C${r1(x0)},${r1(m)} ${r1(x1)},${r1(m)} ${r1(x1)},${r1(y1)}`; }
  const dx = x1 - x0;
  if (style === 'arrondi' && Math.abs(dx) > 1) {
    const r = Math.min(12, Math.abs(dx) / 2), s = Math.sign(dx);
    return `M${r1(x0)},${r1(y0)}V${r1(ym - r)}Q${r1(x0)},${r1(ym)} ${r1(x0 + s * r)},${r1(ym)}H${r1(x1 - s * r)}Q${r1(x1)},${r1(ym)} ${r1(x1)},${r1(ym + r)}V${r1(y1)}`;
  }
  return `M${r1(x0)},${r1(y0)}V${r1(ym)}H${r1(x1)}V${r1(y1)}`;
}
/** Pointe de flèche à l'arrivée d'un lien (vers le bas). */
const arrowHead = (x, y, c) => `<path d="M${r1(x - 5)},${r1(y - 8)}L${r1(x)},${r1(y)}L${r1(x + 5)},${r1(y - 8)}Z" fill="${c}"/>`;
function stroke(style, d, color, K, dash = '') {
  const da = dash ? ` stroke-dasharray="${dash}"` : '';
  if (style === 'double') return `<path d="${d}" fill="none" stroke="${color}" stroke-width="4.2"${da}/><path d="${d}" fill="none" stroke="${K.paper}" stroke-width="1.6"${da}/>`;
  if (style === 'plume') return `<path d="${d}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round"${da}/>`;
  if (style === 'pointille') return `<path d="${d}" fill="none" stroke="${color}" stroke-width="1.8" stroke-dasharray="${dash || '1 4.5'}" stroke-linecap="round"/>`;
  if (style === 'epais') return `<path d="${d}" fill="none" stroke="${color}" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"${da}/>`;
  if (style === 'perles') return `<path d="${d}" fill="none" stroke="${color}" stroke-width="4.2" stroke-dasharray="0 8" stroke-linecap="round"/>`;
  if (style === 'branche') return `<path d="${d}" fill="none" stroke="${color}" stroke-width="5" stroke-opacity=".35" stroke-linecap="round"${da}/><path d="${d}" fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round"${da}/>`;
  if (style === 'torsade') return `<path d="${d}" fill="none" stroke="${color}" stroke-width="3.4"${da}/><path d="${d}" fill="none" stroke="${K.paper}" stroke-width="1.3" stroke-dasharray="3 3"/>`;
  return `<path d="${d}" fill="none" stroke="${color}" stroke-width="1.6"${da}/>`;
}

/* ---------- arbre et page ---------- */
/** Styles du trait entre deux personnes divorcées. */
export const DIVORCES = [
  { id: 'barre', nom: 'Trait barré //' },
  { id: 'pointille', nom: 'Pointillé' },
  { id: 'rompu', nom: 'Trait interrompu' },
  { id: 'aucun', nom: 'Comme les autres couples' },
];

/**
 * Couples divorcés, en clés « a|b » triées : un divorce saisi sur l'une des deux fiches avec l'autre
 * (et pas de mariage ou de PACS plus récent entre eux), ou un lien de conjoints libellé « ex », « divorcé », « séparé ».
 */
export function divorcedPairs(D) {
  const out = new Set(), key = (a, b) => [a, b].sort().join('|');
  const last = (p, types, o) => (p.dates || []).filter(d => types.includes(d.type) && d.avec === o).map(d => d.date || '0').sort().pop();
  const byId = new Map(D.personnes.map(p => [p.id, p]));
  for (const p of D.personnes) for (const d of p.dates || []) {
    if (d.type !== 'divorce' || !d.avec || !byId.has(d.avec)) continue;
    const o = byId.get(d.avec), div = [last(p, ['divorce'], o.id), last(o, ['divorce'], p.id)].filter(Boolean).sort().pop();
    const uni = [last(p, ['mariage', 'pacs'], o.id), last(o, ['mariage', 'pacs'], p.id)].filter(Boolean).sort().pop();
    if (!uni || !div || div === '0' || uni <= div) out.add(key(p.id, o.id));
  }
  for (const l of D.liens) if (l.type === 'conjoint' && /\bex\b|ex-|divorc|s[ée]par/i.test(l.libelle || '')) out.add(key(l.a, l.b));
  return out;
}

/** Clés des liens, pour les réglages lien par lien. */
export const linkKey = {
  couple: (a, b) => 'c:' + [a, b].sort().join('|'),
  filiation: f => 'f:' + f.child + '<' + [...f.parents].sort().join('+'),
  fratrie: (a, b) => 's:' + [a, b].sort().join('|'),
};

/** Trait de couple, selon le style des liens et le divorce éventuel. */
function coupleStroke(style, div, xa, xb, y, C, K) {
  const d = `M${r1(xa)},${r1(y)}H${r1(xb)}`, xm = (xa + xb) / 2;
  const keepS = ['plume', 'double', 'perles', 'torsade', 'pointille', 'branche', 'epais'].includes(style) ;
  const base = (dash = '') => stroke(keepS && !dash ? style : (style === 'plume' || style === 'double') ? style : 'x', d, C, K, dash).replace('stroke-width="1.6"', 'stroke-width="2.5"');
  if (div === 'pointille') return base('2 5');
  if (div === 'rompu') return stroke('x', `M${r1(xa)},${r1(y)}H${r1(xm - 7)}M${r1(xm + 7)},${r1(y)}H${r1(xb)}`, C, K).replace('stroke-width="1.6"', 'stroke-width="2.5"');
  if (div === 'barre') return base() + `<path d="M${r1(xm - 6)},${r1(y + 7)}L${r1(xm - 1)},${r1(y - 7)}M${r1(xm + 1)},${r1(y + 7)}L${r1(xm + 6)},${r1(y - 7)}" stroke="${C}" stroke-width="2" fill="none"/>`;
  return base();
}

/**
 * Arbre en SVG (groupe), aux coordonnées des cadres choisis.
 * T : { nodes:[{id,gen,x}], couples, filiations, fratries, rootId, divorces: Set de « a|b »,
 *       people: { id: { nom, kin, years, photo, color, dead, ini } } }
 * opts.cases : { id: { frame, hide } } réglages case par case ; opts.liens : { clé: style } ; opts.divorce : style des couples divorcés ;
 * opts.edit : aperçu modifiable (cases masquées en transparence, zones cliquables data-n / data-l).
 * Renvoie { body, box: { x, y, w, h } }.
 */
export function treeBody(T, opts = {}) {
  const o = { ...DEFAULTS, ...opts }, f = FR.get(o.frame) || FRAMES[0], K = inksFor(o, f.genre);
  if (o.page === 'parchemin') K.paper = '#fbf4e0'; // le double filet se détache sur le papier de la page
  const cases = o.cases || {}, styles = o.liens || {}, lcol = o.lcol || {}, divs = T.divorces || new Set(), edit = !!o.edit;
  const hidden = new Set(T.nodes.filter(n => cases[n.id]?.hide && n.id !== T.rootId).map(n => n.id));
  const nodes = compactNodes(T, hidden);
  const frameOf = id => sizeFor(FR.get(cases[id]?.frame) || f, T.people[id] || { nom: '' }, cases[id]?.noms || o.noms, o);
  const fr = new Map(nodes.map(n => [n.id, frameOf(n.id)]));
  // Écart entre les cases : celui de la plus grande case.
  const CWm = Math.max(...nodes.map(n => (FR.get(cases[n.id]?.frame) || f).w), f.w), CHm = Math.max(...[...fr.values()].map(x => x.h), f.h);
  const at = new Map(nodes.map(n => [n.id, { X: n.x * (CWm + GX), Y: n.gen * (CHm + GY), f: fr.get(n.id) }]));
  // Cases élargies : on écarte leurs voisines dans la rangée, puis la rangée garde son centre.
  for (const g of new Set(nodes.map(n => n.gen))) {
    const row = nodes.filter(n => n.gen === g).map(n => at.get(n.id)).sort((a, b) => a.X - b.X);
    const m0 = row.reduce((t, p) => t + p.X, 0) / row.length;
    for (let i = 1; i < row.length; i++) row[i].X = Math.max(row[i].X, row[i - 1].X + (row[i - 1].f.w + row[i].f.w) / 2 + GX);
    const d = m0 - row.reduce((t, p) => t + p.X, 0) / row.length;
    if (row.some(p => p.f.w > CWm)) for (const p of row) p.X += d;
  }
  const shown = id => at.has(id);
  const wrap = (k, d, inner) => (edit ? `<g data-l="${esc(k)}"${o.sel === k ? ' class="sel"' : ''}><path d="${d}" fill="none" stroke="transparent" stroke-width="14"/>${inner}</g>` : inner);
  let links = '', deco = '';
  for (const fl of T.filiations) {
    const c = at.get(fl.child); if (!c) continue;
    const pids = fl.parents.filter(shown), ps = pids.map(p => at.get(p)); if (!ps.length) continue;
    const pair = pids.length === 2, x0 = ps.reduce((s2, p) => s2 + p.X, 0) / ps.length, y0 = ps[0].Y + (pair ? 0 : ps[0].f.h / 2);
    const k = linkKey.filiation(fl), st = styles[k] || o.link, col = lcol[k] || K.line, d = linkPath(st, x0, y0, c.X, c.Y - c.f.h / 2, GY + CHm - c.f.h);
    links += wrap(k, d, stroke(st, d, col, K) + (st === 'fleche' ? arrowHead(c.X, c.Y - c.f.h / 2, col) : ''));
  }
  for (const [a, b] of T.couples) {
    if (!shown(a) || !shown(b)) continue;
    const A = at.get(a), B = at.get(b), [L, R] = A.X <= B.X ? [A, B] : [B, A];
    const xa = L.X + L.f.w / 2, xb = R.X - R.f.w / 2, y = A.Y, k = linkKey.couple(a, b), st = styles[k] || o.link, col = lcol[k] || K.couple;
    const div = divs.has([a, b].sort().join('|')) ? (o.divorce || 'barre') : '';
    let s2 = coupleStroke(st, div === 'aucun' ? '' : div, xa, xb, y, col, K);
    if (!div || div === 'aucun') {
      if (st === 'plume' || st === 'double') s2 += diamond((xa + xb) / 2, y, 4.5, col);
      else if (st === 'courbe' || st === 'arrondi') s2 += `<circle cx="${r1((xa + xb) / 2)}" cy="${r1(y)}" r="3.2" fill="${col}"/>`;
    }
    deco += wrap(k, `M${r1(xa)},${r1(y)}H${r1(xb)}`, s2);
  }
  for (const [a, b] of T.fratries) {
    if (!shown(a) || !shown(b)) continue;
    const A = at.get(a), B = at.get(b), top = Math.min(A.Y - A.f.h / 2, B.Y - B.f.h / 2), k = linkKey.fratrie(a, b), st = styles[k] || o.link;
    const d = `M${r1(A.X)},${r1(A.Y - A.f.h / 2)}V${r1(top - 16)}H${r1(B.X)}V${r1(B.Y - B.f.h / 2)}`;
    links += wrap(k, d, stroke(st, d, lcol[k] || K.line, K, '4 4'));
  }
  let cards = '', i = 0;
  for (const n of nodes) {
    const who = T.people[n.id]; if (!who) continue;
    const p = at.get(n.id), root = n.id === T.rootId, c = cases[n.id] || {};
    let Kc = p.f.genre === f.genre ? K : { ...inksFor(o, p.f.genre), paper: K.paper };
    if (c.fond || c.bord) Kc = { ...Kc, ...(c.fond ? { fill: c.fond } : {}), ...(c.bord ? { edge: c.bord } : {}) };
    const attrs = edit ? ` data-n="${esc(n.id)}"${o.sel === n.id ? ' class="sel"' : ''}` : '';
    cards += `<g transform="translate(${r1(p.X)},${r1(p.Y)})"${attrs}>${frameSVG(p.f, who.color || '#8a90a0', Kc, root)}<g${p.f.dy ? ` transform="translate(0,${p.f.dy})"` : ''}>${cardContent(p.f, { ...who, kin: root ? '' : who.kin }, Kc, o, `tpc${o.uid || ''}${i++}`)}</g></g>`;
  }
  const pts = [...at.values()];
  const box = pts.length ? {
    x: Math.min(...pts.map(p => p.X - p.f.w / 2)) - 8, y: Math.min(...pts.map(p => p.Y - p.f.h / 2)) - 22,
    w: Math.max(...pts.map(p => p.X + p.f.w / 2)) - Math.min(...pts.map(p => p.X - p.f.w / 2)) + 16,
    h: Math.max(...pts.map(p => p.Y + p.f.h / 2)) - Math.min(...pts.map(p => p.Y - p.f.h / 2)) + 30,
  } : { x: 0, y: 0, w: 1, h: 1 };
  return { body: `<g>${links}${deco}</g><g>${cards}</g>`, box };
}

/**
 * Retire les cases non imprimées et resserre l'arbre : chaque génération referme les places libérées,
 * puis se recentre sous ses parents, sans chevauchement et dans le même ordre.
 */
export function compactNodes(T, hidden) {
  if (!hidden.size) return T.nodes;
  const gone = T.nodes.filter(n => hidden.has(n.id));
  const nodes = T.nodes.filter(n => !hidden.has(n.id)).map(n => ({ ...n, x: n.x - gone.filter(h => h.gen === n.gen && h.x < n.x).length }));
  const byId = new Map(nodes.map(n => [n.id, n])), parents = new Map();
  for (const f of T.filiations) for (const p of f.parents) if (byId.has(p) && byId.has(f.child)) parents.set(f.child, [...(parents.get(f.child) || []), p]);
  const gens = [...new Set(nodes.map(n => n.gen))].sort((a, b) => a - b), mean = a => a.reduce((s, v) => s + v, 0) / a.length;
  for (const g of gens.slice(1)) {
    const row = nodes.filter(n => n.gen === g).sort((a, b) => a.x - b.x);
    const want = row.map(n => (parents.get(n.id) ? mean(parents.get(n.id).map(p => byId.get(p).x)) : n.x));
    const shift = mean(want) - mean(row.map(n => n.x));
    let last = -Infinity;
    for (const n of row) { n.x = Math.max(last + 1, n.x + shift); last = n.x; }
  }
  // Les ascendants se recentrent au-dessus de leurs enfants.
  const kids = new Map();
  for (const [c, ps] of parents) for (const p of ps) kids.set(p, [...(kids.get(p) || []), c]);
  for (const g of gens.filter(x => x < 0).reverse()) {
    const row = nodes.filter(n => n.gen === g).sort((a, b) => a.x - b.x);
    const want = row.map(n => (kids.get(n.id) ? mean(kids.get(n.id).map(c => byId.get(c).x)) : n.x));
    const shift = mean(want) - mean(row.map(n => n.x));
    let last = -Infinity;
    for (const n of row) { n.x = Math.max(last + 1, n.x + shift); last = n.x; }
  }
  return nodes;
}

/** Orientation retenue : celle demandée, ou la mieux adaptée à la forme de l'arbre. */
export function pickOrient(orient, box) {
  if (orient === 'portrait' || orient === 'paysage') return orient;
  const [pw, ph] = PAGE_MM.portrait, [lw, lh] = PAGE_MM.paysage;
  const sP = Math.min(pw / box.w, (ph - 30) / box.h), sL = Math.min(lw / box.w, (lh - 30) / box.h);
  return sL > sP ? 'paysage' : 'portrait';
}

function pageFrame(id, W, H, K, genre) {
  const ink = K.edge || (genre === 'ancien' ? '#8b6b3d' : '#3b4252');
  const m = 10;
  switch (id) {
    case 'filet': return `<rect x="${m}" y="${m}" width="${W - 2 * m}" height="${H - 2 * m}" rx="18" fill="none" stroke="${ink}" stroke-width="2"/>`;
    case 'double': return `<rect x="${m}" y="${m}" width="${W - 2 * m}" height="${H - 2 * m}" fill="none" stroke="${ink}" stroke-width="5"/><rect x="${m + 10}" y="${m + 10}" width="${W - 2 * m - 20}" height="${H - 2 * m - 20}" fill="none" stroke="${ink}" stroke-width="1.4"/>`;
    case 'orne': return `<rect x="${m}" y="${m}" width="${W - 2 * m}" height="${H - 2 * m}" fill="none" stroke="${ink}" stroke-width="3.5"/><rect x="${m + 10}" y="${m + 10}" width="${W - 2 * m - 20}" height="${H - 2 * m - 20}" fill="none" stroke="${ink}" stroke-width="1.2"/><g transform="translate(${W / 2},${H / 2})">${corners(W - 2 * m - 20, H - 2 * m - 20, 1.6, ink, 6, 2.6)}</g>${diamond(W / 2, m, 7, ink)}${diamond(W / 2, H - m, 7, ink)}${diamond(m, H / 2, 7, ink)}${diamond(W - m, H / 2, 7, ink)}`;
    case 'parchemin': return `<rect width="${W}" height="${H}" fill="#f6ecd2"/><g transform="translate(${W / 2},${H / 2})"><path d="${wavy(W - 2 * m, H - 2 * m, 3.5, 22)}" fill="#fbf4e0" stroke="${ink}" stroke-width="2.2"/><path d="${wavy(W - 2 * m - 22, H - 2 * m - 22, 2, 20)}" fill="none" stroke="${ink}" stroke-width="1"/></g>`;
    default: return '';
  }
}

/** Motif du fond de page, discret, dans la couleur du texte. */
export function fondSVG(id, W, H, K, uid = 'p') {
  const c = K.ink, pid = 'tpfond' + uid;
  const pat = (size, inner) => `<defs><pattern id="${pid}" width="${size}" height="${size}" patternUnits="userSpaceOnUse">${inner}</pattern></defs><rect width="${W}" height="${H}" fill="url(#${pid})"/>`;
  switch (id) {
    case 'degrade': return `<defs><linearGradient id="${pid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity="0"/><stop offset="1" stop-color="${c}" stop-opacity=".12"/></linearGradient></defs><rect width="${W}" height="${H}" fill="url(#${pid})"/>`;
    case 'quadrille': return pat(24, `<path d="M24,0H0V24" fill="none" stroke="${c}" stroke-opacity=".1" stroke-width="1"/>`);
    case 'points': return pat(18, `<circle cx="9" cy="9" r="1.3" fill="${c}" fill-opacity=".18"/>`);
    case 'lignes': return pat(28, `<path d="M0,27.5H28" stroke="${c}" stroke-opacity=".12" stroke-width="1"/>`);
    case 'vieilli': return `<defs><radialGradient id="${pid}" cx=".5" cy=".5" r=".75"><stop offset=".55" stop-color="#8b6b3d" stop-opacity="0"/><stop offset="1" stop-color="#8b6b3d" stop-opacity=".32"/></radialGradient></defs><rect width="${W}" height="${H}" fill="#f3e6c4" fill-opacity=".55"/><rect width="${W}" height="${H}" fill="url(#${pid})"/>`;
    default: return '';
  }
}

/**
 * Page A4 complète (titre, cadre, arbre mis à l'échelle, pied de page), en SVG autonome.
 * Renvoie { svg, orient, pt } — pt : taille approximative des noms à l'impression, en points.
 */
export function pageSVG(T, opts = {}) {
  const o = { ...DEFAULTS, ...opts }, f = FR.get(o.frame) || FRAMES[0], K = inksFor(o, f.genre);
  const { body, box } = treeBody(T, o);
  // L'aperçu montre aussi les cases masquées (en transparence) : l'orientation suit la page imprimée.
  const orient = pickOrient(o.orient, o.edit ? treeBody(T, { ...o, edit: false }).box : box), [mw, mh] = PAGE_MM[orient], W = mw * U, H = mh * U;
  const framed = o.page !== 'aucun', inset = framed ? 46 : 8, head = o.title ? (o.sub ? 120 : 92) : 20, foot = 34;
  const aw = W - 2 * inset, ah = H - inset - head - foot - (framed ? 26 : 0);
  const s = Math.min(aw / box.w, ah / box.h, 2.2);
  const tx = W / 2 - (box.x + box.w / 2) * s, ty = head + (framed ? 16 : 0) + ah / 2 - (box.y + box.h / 2) * s;
  const ancien = f.genre === 'ancien' || ['orne', 'parchemin', 'double'].includes(o.page);
  const tfont = ancien ? `italic 600 46px Georgia,'Times New Roman',serif` : `600 40px Sora,Inter,sans-serif`;
  const ty0 = (framed ? 46 : 12) + 44;
  const title = o.title ? `<text x="${W / 2}" y="${ty0}" text-anchor="middle" fill="${K.ink}" style="font:${tfont}">${esc(o.title)}</text>${o.sub ? `<text x="${W / 2}" y="${ty0 + 34}" text-anchor="middle" fill="${K.mute}" style="font:${ancien ? `italic 22px Georgia,serif` : '20px Inter,sans-serif'}">${esc(o.sub)}</text>` : ''}${ancien ? `<path d="M${W / 2 - 110},${ty0 + (o.sub ? 52 : 22)}H${W / 2 - 12}M${W / 2 + 12},${ty0 + (o.sub ? 52 : 22)}H${W / 2 + 110}" stroke="${K.edge || '#8b6b3d'}" stroke-width="1.4"/>${diamond(W / 2, ty0 + (o.sub ? 52 : 22), 5, K.edge || '#8b6b3d')}` : ''}` : '';
  const date = o.date ? `<text x="${W / 2}" y="${H - (framed ? 38 : 8)}" text-anchor="middle" fill="${K.mute}" style="font:${ancien ? 'italic 15px Georgia,serif' : '14px Inter,sans-serif'}">${esc(o.date)}</text>` : '';
  const bg = o.page === 'parchemin' ? '' : `<rect width="${W}" height="${H}" fill="${K.paper}"/>${fondSVG(o.fond, W, H, K, o.uid || 'p')}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" class="pa4 ${orient}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">${bg}${pageFrame(o.page, W, H, K, f.genre)}${title}<g transform="translate(${r1(tx)},${r1(ty)}) scale(${Math.round(s * 1000) / 1000})">${body}</g>${date}</svg>`;
  return { svg, orient, pt: Math.round((13 * s / U) / 0.3528 * 10) / 10 };
}

/** Petite vignette d'un cadre de case, pour le choix. */
export function frameThumb(id, palette = 'couleurs', colors = {}) {
  const f = FR.get(id);
  const T = { nodes: [{ id: 'a', gen: 0, x: 0 }], couples: [], filiations: [], fratries: [], rootId: null, people: { a: { nom: 'Marie DURAND', kin: 'grand-mère', years: '1931 – 2019', color: '#3a6bd4', ini: 'MD' } } };
  const { body } = treeBody(T, { frame: id, palette, colors, uid: 'th' + id });
  return `<svg viewBox="${-f.w / 2 - 8} ${-f.h / 2 - 8} ${f.w + 16} ${f.h + 16}" aria-hidden="true">${body}</svg>`;
}
/** Petite vignette d'un style de lien : un couple et deux enfants. */
export function linkThumb(id, palette = 'couleurs', colors = {}) {
  const K = inksFor({ palette, colors }, LINKS.find(l => l.id === id)?.genre), w = 30, h = 16;
  const box = (x, y) => `<rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="3" fill="${K.fill}" stroke="${K.mute}" stroke-width="1"/>`;
  const T = { x0: 50, y0: 14, kids: [22, 78], y1: 56 };
  let s = coupleStroke(id, '', 37, 63, 14, K.couple, K);
  for (const k of T.kids) s += stroke(id, linkPath(id, T.x0, T.y0, k, T.y1 - h / 2, 26), K.line, K) + (id === 'fleche' ? arrowHead(k, T.y1 - h / 2, K.line) : '');
  if (id === 'plume' || id === 'double') s += diamond(50, 14, 3, K.couple);
  return `<svg viewBox="0 0 100 68" aria-hidden="true">${s}${box(22, 14)}${box(78, 14)}${box(22, 56)}${box(78, 56)}</svg>`;
}
