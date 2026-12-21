// Graphe et arbre sur téléphone et tablette (≤ 900 px) : le dessin occupe l'écran, la fiche, les filtres
// et les options deviennent des panneaux qui montent du bas (« tiroirs »). Un seul est ouvert à la fois par vue.
import { $ } from './core.js';

export const MOB = matchMedia('(max-width: 900px)');
const KEYS = ['p', 'f', 'o'];
const SIDE = { p: '.side-p', f: '.side-f', o: '.side-o' };
const WRAPS = '.gwrap, .rwrap';
const gwrap = () => $('#gwrap');

/** Tiroir ouvert dans la vue `w` (graphe par défaut) : 'p' (fiche), 'f' (filtres), 'o' (options) ou ''. */
export const sheetOpen = (w = gwrap()) => (MOB.matches && w ? KEYS.find(k => w.classList.contains('sh-' + k)) || '' : '');

function sync(w) {
  for (const k of KEYS) for (const b of w.querySelectorAll(`[data-gsheet="${k}"]`)) b.setAttribute('aria-expanded', String(sheetOpen(w) === k));
}
export function openSheet(k, w = gwrap()) {
  if (!MOB.matches || !w) return;
  const was = sheetOpen(w);
  w.classList.remove(...KEYS.map(x => 'sh-' + x)); w.classList.add('sh-' + k);
  if (was !== k) { w.classList.remove('sh-max'); const s = w.querySelector(SIDE[k]), a = s?.querySelector(':scope > aside') || s; if (a) a.scrollTop = 0; }
  sync(w);
}
export function closeSheet(k, w = gwrap()) {
  if (!w || (k && !w.classList.contains('sh-' + k))) return;
  w.classList.remove(...KEYS.map(x => 'sh-' + x), 'sh-max'); sync(w);
}
// Fermer la fiche du graphe à la main (✕, glisser vers le bas) désélectionne aussi la personne, comme « Fermer » dans la fiche.
let onUserClose = () => {};
function userClose(w) { const k = sheetOpen(w); closeSheet('', w); if (k === 'p' && w === gwrap()) onUserClose(); return k; }

/**
 * Décalage vertical (en pixels du dessin) du centre de la partie du graphe que le tiroir ne cache pas,
 * par rapport au centre du graphe : sert à recentrer une personne au-dessus du tiroir ouvert.
 */
export function visibleDy(w = gwrap()) {
  const k = sheetOpen(w); if (!k) return 0;
  const f = w.querySelector('.fig').getBoundingClientRect(), s = w.querySelector(SIDE[k]);
  const top = Math.min(f.bottom, innerHeight - s.offsetHeight);
  return top <= f.top + 60 ? 0 : (f.top + top) / 2 - (f.top + f.bottom) / 2;
}

export function initSheets({ onClosePanel } = {}) {
  if (onClosePanel) onUserClose = onClosePanel;
  document.addEventListener('click', e => {
    const w = e.target.closest(WRAPS); if (!w) return;
    const o = e.target.closest('[data-gsheet]');
    if (o) { const k = o.dataset.gsheet; sheetOpen(w) === k ? closeSheet(k, w) : openSheet(k, w); return; }
    if (e.target.closest('[data-gsheet-x]')) { userClose(w); return; }
    if (e.target.closest('[data-gsheet-max]')) w.classList.toggle('sh-max');
  });
  document.addEventListener('keydown', e => {
    const w = e.target.closest?.(WRAPS);
    if (e.key !== 'Escape' || !w || !sheetOpen(w) || e.defaultPrevented || !$('#ov').hidden || !e.target.closest(Object.values(SIDE).join(','))) return;
    const k = userClose(w); w.querySelector(`[data-gsheet="${k}"]`)?.focus();
  });
  // Glisser l'en-tête du tiroir : vers le bas il se ferme (ou se réduit), vers le haut il s'agrandit.
  let y0 = null, sh = null, w = null;
  document.addEventListener('pointerdown', e => { const h = e.target.closest('.shd'); w = h?.closest(WRAPS); if (!h || !w || e.target.closest('button') || !sheetOpen(w)) return; y0 = e.clientY; sh = h.parentElement; sh.classList.add('shdrag'); h.setPointerCapture?.(e.pointerId); });
  document.addEventListener('pointermove', e => { if (y0 == null) return; sh.style.transform = `translateY(${Math.max(0, e.clientY - y0)}px)`; });
  const end = e => {
    if (y0 == null) return; const dy = e.clientY - y0; y0 = null; sh.classList.remove('shdrag'); sh.style.transform = ''; sh = null;
    if (dy > 70) { if (w.classList.contains('sh-max')) w.classList.remove('sh-max'); else userClose(w); }
    else if (dy < -40) w.classList.add('sh-max');
    else if (Math.abs(dy) < 6) w.classList.toggle('sh-max');
  };
  document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end);
  MOB.addEventListener('change', () => { if (!MOB.matches) for (const x of document.querySelectorAll(WRAPS)) closeSheet('', x); });
  for (const x of document.querySelectorAll(WRAPS)) sync(x);
}
