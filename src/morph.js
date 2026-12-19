// Morphing de portraits : chaque portrait a 5 repères (yeux, nez, bouche, menton) en coordonnées 0..1 de l'image.
// Le visage est d'abord aligné (yeux et bouche) sur une position commune, puis un maillage de triangles
// déforme une image vers l'autre pendant le fondu.

/** Repères dans l'ordre de saisie. */
export const MARKS = ['Œil gauche', 'Œil droit', 'Nez', 'Bouche', 'Menton'];
/** Position commune des repères dans le cadre (0..1), cadre au format 4:5. */
export const CANON = [[0.37, 0.40], [0.63, 0.40], [0.5, 0.54], [0.5, 0.66], [0.5, 0.84]];
const BORDER = [[0, 0], [0.5, 0], [1, 0], [1, 0.5], [1, 1], [0.5, 1], [0, 1], [0, 0.5]];
// Indices : 0 œil g., 1 œil d., 2 nez, 3 bouche, 4 menton, puis 5..12 le bord (haut-gauche, haut, haut-droit, droite, bas-droit, bas, bas-gauche, gauche).
export const TRIS = [
  [5, 6, 0], [6, 1, 0], [6, 7, 1], [7, 8, 1], [5, 0, 12], [0, 1, 2], [0, 2, 12], [1, 8, 2],
  [12, 2, 3], [2, 8, 3], [12, 3, 4], [3, 8, 4], [12, 4, 11], [4, 8, 9], [11, 4, 10], [4, 9, 10],
];

/** Repères valides (5 couples dans 0..1) ou null. */
export function normPts(a) {
  if (!Array.isArray(a) || a.length !== MARKS.length) return null;
  const out = a.map(p => (Array.isArray(p) && p.length === 2 ? p.map(Number) : null));
  if (out.some(p => !p || p.some(v => !Number.isFinite(v) || v < 0 || v > 1))) return null;
  return out.map(p => p.map(v => Math.round(v * 10000) / 10000));
}

/** Transformation affine [a, b, c, d, e, f] (x' = a x + c y + e, y' = b x + d y + f) qui envoie s1..s3 sur d1..d3. */
export function affine(s, d) {
  const [[x1, y1], [x2, y2], [x3, y3]] = s;
  const det = x1 * (y2 - y3) - y1 * (x2 - x3) + (x2 * y3 - x3 * y2);
  if (Math.abs(det) < 1e-12) return null;
  const solve = (v1, v2, v3) => [
    (v1 * (y2 - y3) - y1 * (v2 - v3) + (v2 * y3 - v3 * y2)) / det,
    (x1 * (v2 - v3) - v1 * (x2 - x3) + (x2 * v3 - x3 * v2)) / det,
    (x1 * (y2 * v3 - y3 * v2) - y1 * (x2 * v3 - x3 * v2) + v1 * (x2 * y3 - x3 * y2)) / det,
  ];
  const [a, c, e] = solve(d[0][0], d[1][0], d[2][0]);
  const [b, dd, f] = solve(d[0][1], d[1][1], d[2][1]);
  return [a, b, c, dd, e, f];
}
export const apply = (m, [x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/** Repères par défaut d'une image w×h : ceux d'un recadrage centré au format du cadre (W×H). */
export function defaultPts(w, h, W = 4, H = 5) {
  const s = Math.max(W / w, H / h), ox = (W - w * s) / 2, oy = (H - h * s) / 2;
  return CANON.map(([x, y]) => [(x * W - ox) / s / w, (y * H - oy) / s / h]);
}

/**
 * Géométrie d'un portrait dans un cadre W×H :
 * src = 13 points en pixels de l'image (5 repères + 8 points du bord ramenés dans l'image),
 * dst = les mêmes points dans le cadre une fois le visage aligné (yeux et bouche sur CANON).
 */
export function layout(pts, w, h, W, H) {
  const P = (normPts(pts) || defaultPts(w, h, W, H)).map(([x, y]) => [x * w, y * h]);
  const C = CANON.map(([x, y]) => [x * W, y * H]);
  const toFrame = affine([P[0], P[1], P[3]], [C[0], C[1], C[3]]) || affine([[0, 0], [w, 0], [0, h]], [[0, 0], [W, 0], [0, H]]);
  const toImg = affine([C[0], C[1], C[3]], [P[0], P[1], P[3]]) || affine([[0, 0], [W, 0], [0, H]], [[0, 0], [w, 0], [0, h]]);
  const B = BORDER.map(([x, y]) => [x * W, y * H]);
  return { src: [...P, ...B.map(p => apply(toImg, p))], dst: [...P.map(p => apply(toFrame, p)), ...B] };
}

/** Points du cadre à l'instant t (0 = portrait A, 1 = portrait B). */
export const lerpPts = (a, b, t) => a.map((p, i) => [p[0] + (b[i][0] - p[0]) * t, p[1] + (b[i][1] - p[1]) * t]);

/** Dessine l'image déformée de `src` vers `dst` (triangle par triangle) dans le contexte 2D. */
export function warp(ctx, img, src, dst) {
  // Fond : l'image entière alignée sur les yeux et la bouche, pour que les coutures du maillage ne se voient pas.
  const g = affine([src[0], src[1], src[3]], [dst[0], dst[1], dst[3]]);
  if (g) { ctx.save(); ctx.setTransform(g[0], g[1], g[2], g[3], g[4], g[5]); ctx.drawImage(img, 0, 0); ctx.restore(); }
  for (const [i, j, k] of TRIS) {
    const d = [dst[i], dst[j], dst[k]], m = affine([src[i], src[j], src[k]], d); if (!m) continue;
    // Triangle légèrement agrandi pour cacher les coutures.
    const cx = (d[0][0] + d[1][0] + d[2][0]) / 3, cy = (d[0][1] + d[1][1] + d[2][1]) / 3;
    ctx.save(); ctx.beginPath();
    d.forEach(([x, y], n) => { const l = Math.hypot(x - cx, y - cy) || 1, X = x + (x - cx) / l * 1.2, Y = y + (y - cy) / l * 1.2; n ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); });
    ctx.closePath(); ctx.clip();
    ctx.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]);
    ctx.drawImage(img, 0, 0);
    ctx.restore();
  }
}

/**
 * Déroulé de l'animation : chaque portrait reste `hold` secondes, puis se transforme en `morph` secondes.
 * Renvoie { i, t } : portrait courant et avancement vers le suivant (0 pendant la pause).
 */
export function timeline(n, s, hold = 0.8, morph = 1.6) {
  if (n < 2) return { i: 0, t: 0, end: true };
  const seg = hold + morph, total = (n - 1) * seg + hold;
  s = Math.max(0, +s || 0);
  if (s >= total) return { i: n - 1, t: 0, end: true };
  const i = Math.floor(s / seg); if (i >= n - 1) return { i: n - 1, t: 0, end: false };
  const r = s - i * seg, t = r <= hold ? 0 : (r - hold) / morph;
  return { i, t: t * t * (3 - 2 * t), end: false }; // départ et arrivée en douceur
}
export const duration = (n, hold = 0.8, morph = 1.6) => (n < 2 ? 0 : (n - 1) * (hold + morph) + hold);
