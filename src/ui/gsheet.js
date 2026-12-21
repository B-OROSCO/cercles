// Graphe sur téléphone et tablette (≤ 900 px) : le graphe occupe l'écran, la fiche et les filtres
// deviennent des panneaux qui montent du bas (« tiroirs »). Un seul est ouvert à la fois.
import { $ } from './core.js';

export const MOB = matchMedia('(max-width: 900px)');
const wrap = () => $('#gwrap');
const SIDE = { p: '.side-p', f: '.side-f' };

/** Tiroir ouvert : 'p' (fiche), 'f' (filtres) ou ''. */
export const sheetOpen = () => (MOB.matches ? (wrap().classList.contains('sh-p') ? 'p' : wrap().classList.contains('sh-f') ? 'f' : '') : '');

function sync() {
  for (const k of ['p', 'f']) for (const b of document.querySelectorAll(`[data-gsheet="${k}"]`)) b.setAttribute('aria-expanded', String(sheetOpen() === k));
}
export function openSheet(k) {
  if (!MOB.matches) return;
  const w = wrap(), was = sheetOpen();
  w.classList.remove('sh-p', 'sh-f'); w.classList.add('sh-' + k);
  if (was !== k) { w.classList.remove('sh-max'); const a = w.querySelector(SIDE[k] + ' > aside'); if (a) a.scrollTop = 0; }
  sync();
}
export function closeSheet(k) {
  const w = wrap(); if (k && !w.classList.contains('sh-' + k)) return;
  w.classList.remove('sh-p', 'sh-f', 'sh-max'); sync();
}
// Fermer la fiche à la main (✕, glisser vers le bas) désélectionne aussi la personne, comme « Fermer » dans la fiche.
let onUserClose = () => {};
function userClose() { const k = sheetOpen(); closeSheet(); if (k === 'p') onUserClose(); return k; }

/**
 * Décalage vertical (en pixels du dessin) du centre de la partie du graphe que le tiroir ne cache pas,
 * par rapport au centre du graphe : sert à recentrer une personne au-dessus du tiroir ouvert.
 */
export function visibleDy() {
  const k = sheetOpen(); if (!k) return 0;
  const f = $('#fig').getBoundingClientRect(), s = wrap().querySelector(SIDE[k]);
  const top = Math.min(f.bottom, innerHeight - s.offsetHeight);
  return top <= f.top + 60 ? 0 : (f.top + top) / 2 - (f.top + f.bottom) / 2;
}

export function initSheets({ onClosePanel } = {}) {
  if (onClosePanel) onUserClose = onClosePanel;
  document.addEventListener('click', e => {
    const o = e.target.closest('[data-gsheet]');
    if (o) { const k = o.dataset.gsheet; sheetOpen() === k ? closeSheet(k) : openSheet(k); return; }
    if (e.target.closest('[data-gsheet-x]')) { userClose(); return; }
    if (e.target.closest('[data-gsheet-max]')) wrap().classList.toggle('sh-max');
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && sheetOpen() && !e.defaultPrevented && $('#ov').hidden && e.target.closest?.('.side')) { const k = userClose(); $(`[data-gsheet="${k}"]`)?.focus(); } });
  // Glisser l'en-tête du tiroir : vers le bas il se ferme (ou se réduit), vers le haut il s'agrandit.
  let y0 = null, sh = null;
  document.addEventListener('pointerdown', e => { const h = e.target.closest('.gwrap .shd'); if (!h || e.target.closest('button') || !sheetOpen()) return; y0 = e.clientY; sh = h.parentElement; sh.classList.add('shdrag'); h.setPointerCapture?.(e.pointerId); });
  document.addEventListener('pointermove', e => { if (y0 == null) return; sh.style.transform = `translateY(${Math.max(0, e.clientY - y0)}px)`; });
  const end = e => {
    if (y0 == null) return; const dy = e.clientY - y0, w = wrap(); y0 = null; sh.classList.remove('shdrag'); sh.style.transform = ''; sh = null;
    if (dy > 70) { if (w.classList.contains('sh-max')) w.classList.remove('sh-max'); else userClose(); }
    else if (dy < -40) w.classList.add('sh-max');
    else if (Math.abs(dy) < 6) w.classList.toggle('sh-max');
  };
  document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end);
  MOB.addEventListener('change', () => { if (!MOB.matches) closeSheet(); });
  sync();
}
