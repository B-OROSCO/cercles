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
  { id: 'parchemin', nom: 'Parchemin', genre: 'ancien', w: 196, h: 76, pad: 8, centre: true },
  { id: 'medaillon', nom: 'Médaillon', genre: 'ancien', w: 226, h: 86, pad: 18, centre: true },
  { id: 'cartouche', nom: 'Cartouche', genre: 'ancien', w: 196, h: 74, pad: 8, centre: true },
  { id: 'baroque', nom: 'Fleurons', genre: 'ancien', w: 200, h: 78, pad: 10, centre: true },
];
/** Styles des liens entre les cases. */
export const LINKS = [
  { id: 'coude', nom: 'Équerre', genre: 'moderne' },
  { id: 'arrondi', nom: 'Équerre arrondie', genre: 'moderne' },
  { id: 'courbe', nom: 'Courbe', genre: 'moderne' },
  { id: 'droit', nom: 'Droit', genre: 'moderne' },
  { id: 'double', nom: 'Double filet', genre: 'ancien' },
  { id: 'plume', nom: 'Plume et losanges', genre: 'ancien' },
];
/** Cadres de la page. */
export const PAGES = [
  { id: 'aucun', nom: 'Sans cadre' },
  { id: 'filet', nom: 'Filet moderne' },
  { id: 'double', nom: 'Double filet' },
  { id: 'orne', nom: 'Orné ancien' },
  { id: 'parchemin', nom: 'Parchemin' },
];
export const PALETTES = [
  { id: 'couleurs', nom: 'Couleurs' },
  { id: 'sepia', nom: 'Sépia' },
  { id: 'nb', nom: 'Noir et blanc' },
];
export const DEFAULTS = { frame: 'moderne', link: 'coude', page: 'filet', palette: 'couleurs', orient: 'auto', photos: true, kin: true, years: true, sub: '', divorce: 'barre' };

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
export function frameSVG(id, c, K, root = false, uid = 'f') {
  const f = FR.get(id) || FRAMES[0], w = f.w, h = f.h, edge = K.edge || c, sw = root ? 1.6 : 1, acc = root ? K.accent : edge;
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
    default:
      return `<rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="12" fill="${root ? '#fff7f2' : K.fill}" stroke="${root ? acc : edge}" stroke-width="${root ? 3 : 2}"/>`;
  }
}

/** Contenu d'une case : photo ou initiales, nom, parenté, années. */
function cardContent(f, who, K, o, uid) {
  const font = f.genre === 'ancien' ? `Georgia,'Times New Roman',serif` : 'Inter,sans-serif';
  const photo = o.photos, R = 17, ax = -f.w / 2 + f.pad + 8 + R;
  const tx0 = photo ? ax + R + 9 : -f.w / 2 + f.pad + 12, tx1 = f.w / 2 - f.pad - 10, avail = tx1 - tx0;
  const lines = [[who.nom + (who.dead ? ' †' : ''), 600, 13, K.ink, ''], o.kin && who.kin && [who.kin, 400, 11.5, K.mute, f.genre === 'ancien' ? 'italic' : ''], o.years && who.years && [who.years, 400, 11, K.mute, '']].filter(Boolean);
  const y0 = -(lines.length - 1) * 8.5;
  const x = f.centre ? (tx0 + tx1) / 2 : tx0, anchor = f.centre ? 'middle' : 'start';
  let s = '';
  if (photo) {
    s += `<circle cx="${ax}" r="${R}" fill="${K.avatar || who.color}"/>`;
    if (who.photo) s += `<clipPath id="${uid}"><circle cx="${ax}" r="${R - 1}"/></clipPath><image href="${esc(who.photo)}" x="${ax - R}" y="${-R}" width="${2 * R}" height="${2 * R}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${uid})"/>`;
    else s += `<text x="${ax}" dy=".35em" text-anchor="middle" fill="#fff" style="font:600 12px Sora,sans-serif">${esc(who.ini)}</text>`;
    if (f.genre === 'ancien') s += `<circle cx="${ax}" r="${R + 2.5}" fill="none" stroke="${K.edge || K.line}" stroke-width=".8"/>`;
  }
  lines.forEach(([t, wgt, size, fill, st], i) => {
    s += `<text x="${r1(x)}" y="${r1(y0 + i * 17)}" dy=".35em" text-anchor="${anchor}" fill="${fill}" style="font:${st} ${wgt} ${size}px ${font}">${esc(clip(t, Math.floor(avail / (size * (f.genre === 'ancien' ? .58 : .55)))))}</text>`;
  });
  return s;
}
const clip = (s, n) => (s.length > n ? s.slice(0, Math.max(1, n - 1)) + '…' : s);

/* ---------- liens ---------- */
/** Tracé d'une filiation entre (x0, y0) (milieu du couple ou bas du parent) et le haut de l'enfant (x1, y1). */
export function linkPath(style, x0, y0, x1, y1, gap = GY) {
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
function stroke(style, d, color, K, dash = '') {
  const da = dash ? ` stroke-dasharray="${dash}"` : '';
  if (style === 'double') return `<path d="${d}" fill="none" stroke="${color}" stroke-width="4.2"${da}/><path d="${d}" fill="none" stroke="${K.paper}" stroke-width="1.6"${da}/>`;
  if (style === 'plume') return `<path d="${d}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round"${da}/>`;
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
  const base = (dash = '') => stroke(style === 'plume' || style === 'double' ? style : 'x', d, C, K, dash).replace('stroke-width="1.6"', 'stroke-width="2.5"');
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
  const o = { ...DEFAULTS, ...opts }, f = FR.get(o.frame) || FRAMES[0], K = inks(o.palette, f.genre);
  if (o.page === 'parchemin') K.paper = '#fbf4e0'; // le double filet se détache sur le papier de la page
  const cases = o.cases || {}, styles = o.liens || {}, divs = T.divorces || new Set(), edit = !!o.edit;
  const hidden = new Set(T.nodes.filter(n => cases[n.id]?.hide && n.id !== T.rootId).map(n => n.id));
  const frameOf = id => FR.get(cases[id]?.frame) || f;
  // Écart entre les cases : celui du plus grand cadre utilisé.
  const used = [...new Set(T.nodes.map(n => frameOf(n.id)))];
  const CWm = Math.max(...used.map(x => x.w), f.w), CHm = Math.max(...used.map(x => x.h), f.h);
  const at = new Map(T.nodes.map(n => [n.id, { X: n.x * (CWm + GX), Y: n.gen * (CHm + GY), f: frameOf(n.id) }]));
  const shown = id => at.has(id) && (edit || !hidden.has(id));
  const ghost = (...ids) => (edit && ids.some(id => hidden.has(id)) ? ' opacity=".22"' : '');
  const wrap = (k, d, inner, ids) => (edit ? `<g data-l="${esc(k)}"${ghost(...ids)}><path d="${d}" fill="none" stroke="transparent" stroke-width="14"/>${inner}</g>` : inner);
  let links = '', deco = '';
  for (const fl of T.filiations) {
    const c = at.get(fl.child); if (!c || !shown(fl.child)) continue;
    const pids = fl.parents.filter(p => shown(p) && (edit || !hidden.has(p))), ps = pids.map(p => at.get(p)); if (!ps.length) continue;
    const pair = pids.length === 2, x0 = ps.reduce((s2, p) => s2 + p.X, 0) / ps.length, y0 = ps[0].Y + (pair ? 0 : ps[0].f.h / 2);
    const k = linkKey.filiation(fl), st = styles[k] || o.link, d = linkPath(st, x0, y0, c.X, c.Y - c.f.h / 2, GY + CHm - c.f.h);
    links += wrap(k, d, stroke(st, d, K.line, K), [fl.child, ...fl.parents]);
  }
  for (const [a, b] of T.couples) {
    if (!shown(a) || !shown(b)) continue;
    const A = at.get(a), B = at.get(b), [L, R] = A.X <= B.X ? [A, B] : [B, A];
    const xa = L.X + L.f.w / 2, xb = R.X - R.f.w / 2, y = A.Y, k = linkKey.couple(a, b), st = styles[k] || o.link;
    const div = divs.has([a, b].sort().join('|')) ? (o.divorce || 'barre') : '';
    let s2 = coupleStroke(st, div === 'aucun' ? '' : div, xa, xb, y, K.couple, K);
    if (!div || div === 'aucun') {
      if (st === 'plume' || st === 'double') s2 += diamond((xa + xb) / 2, y, 4.5, K.couple);
      else if (st === 'courbe' || st === 'arrondi') s2 += `<circle cx="${r1((xa + xb) / 2)}" cy="${r1(y)}" r="3.2" fill="${K.couple}"/>`;
    }
    deco += wrap(k, `M${r1(xa)},${r1(y)}H${r1(xb)}`, s2, [a, b]);
  }
  for (const [a, b] of T.fratries) {
    if (!shown(a) || !shown(b)) continue;
    const A = at.get(a), B = at.get(b), top = Math.min(A.Y - A.f.h / 2, B.Y - B.f.h / 2), k = linkKey.fratrie(a, b), st = styles[k] || o.link;
    const d = `M${r1(A.X)},${r1(A.Y - A.f.h / 2)}V${r1(top - 16)}H${r1(B.X)}V${r1(B.Y - B.f.h / 2)}`;
    links += wrap(k, d, stroke(st, d, K.line, K, '4 4'), [a, b]);
  }
  let cards = '', i = 0;
  const vis = T.nodes.filter(n => shown(n.id));
  for (const n of vis) {
    const who = T.people[n.id]; if (!who) continue;
    const p = at.get(n.id), root = n.id === T.rootId, Kc = p.f.genre === f.genre ? K : { ...inks(o.palette, p.f.genre), paper: K.paper };
    const attrs = edit ? ` data-n="${esc(n.id)}"${hidden.has(n.id) ? ' opacity=".3"' : ''}${o.sel === n.id ? ' class="sel"' : ''}` : '';
    cards += `<g transform="translate(${r1(p.X)},${r1(p.Y)})"${attrs}>${frameSVG(p.f.id, who.color || '#8a90a0', Kc, root)}${cardContent(p.f, { ...who, kin: root ? '' : who.kin }, Kc, o, `tpc${o.uid || ''}${i++}`)}</g>`;
  }
  const pts = vis.map(n => at.get(n.id));
  const box = pts.length ? {
    x: Math.min(...pts.map(p => p.X - p.f.w / 2)) - 8, y: Math.min(...pts.map(p => p.Y - p.f.h / 2)) - 22,
    w: Math.max(...pts.map(p => p.X + p.f.w / 2)) - Math.min(...pts.map(p => p.X - p.f.w / 2)) + 16,
    h: Math.max(...pts.map(p => p.Y + p.f.h / 2)) - Math.min(...pts.map(p => p.Y - p.f.h / 2)) + 30,
  } : { x: 0, y: 0, w: 1, h: 1 };
  if (o.sel && o.sel.includes(':')) links = links.replace(`data-l="${esc(o.sel)}"`, `data-l="${esc(o.sel)}" class="sel"`), deco = deco.replace(`data-l="${esc(o.sel)}"`, `data-l="${esc(o.sel)}" class="sel"`);
  return { body: `<g>${links}${deco}</g><g>${cards}</g>`, box };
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

/**
 * Page A4 complète (titre, cadre, arbre mis à l'échelle, pied de page), en SVG autonome.
 * Renvoie { svg, orient, pt } — pt : taille approximative des noms à l'impression, en points.
 */
export function pageSVG(T, opts = {}) {
  const o = { ...DEFAULTS, ...opts }, f = FR.get(o.frame) || FRAMES[0], K = inks(o.palette, f.genre);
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
  const bg = o.page === 'parchemin' ? '' : `<rect width="${W}" height="${H}" fill="${K.paper}"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" class="pa4 ${orient}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">${bg}${pageFrame(o.page, W, H, K, f.genre)}${title}<g transform="translate(${r1(tx)},${r1(ty)}) scale(${Math.round(s * 1000) / 1000})">${body}</g>${date}</svg>`;
  return { svg, orient, pt: Math.round((13 * s / U) / 0.3528 * 10) / 10 };
}

/** Petite vignette d'un cadre de case, pour le choix. */
export function frameThumb(id, palette = 'couleurs') {
  const f = FR.get(id), K = inks(palette, f.genre);
  const T = { nodes: [{ id: 'a', gen: 0, x: 0 }], couples: [], filiations: [], fratries: [], rootId: null, people: { a: { nom: 'Marie DURAND', kin: 'grand-mère', years: '1931 – 2019', color: '#3a6bd4', ini: 'MD' } } };
  const { body } = treeBody(T, { frame: id, palette, uid: 'th' + id });
  return `<svg viewBox="${-f.w / 2 - 8} ${-f.h / 2 - 8} ${f.w + 16} ${f.h + 16}" aria-hidden="true">${body}</svg>`;
}
/** Petite vignette d'un style de lien : un couple et deux enfants. */
export function linkThumb(id, palette = 'couleurs') {
  const K = inks(palette, LINKS.find(l => l.id === id)?.genre), w = 30, h = 16;
  const box = (x, y) => `<rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="3" fill="${K.fill}" stroke="${K.mute}" stroke-width="1"/>`;
  const T = { x0: 50, y0: 14, kids: [22, 78], y1: 56 };
  let s = stroke(id === 'plume' || id === 'double' ? id : 'x', 'M37,14H63', K.couple, K);
  for (const k of T.kids) s += stroke(id, linkPath(id, T.x0, T.y0, k, T.y1 - h / 2, 26), K.line, K);
  if (id === 'plume' || id === 'double') s += diamond(50, 14, 3, K.couple);
  return `<svg viewBox="0 0 100 68" aria-hidden="true">${s}${box(22, 14)}${box(78, 14)}${box(22, 56)}${box(78, 56)}</svg>`;
}
