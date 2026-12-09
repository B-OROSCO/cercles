// Menus et panneaux réductibles. L'état est gardé dans le navigateur.
//  - [data-fold="clé"] : bouton qui replie / déplie l'élément #clé (classe « folded »), ex. le bandeau ou une colonne.
//  - .side : colonne latérale ; repliée, elle devient une barre étroite avec son titre à la verticale.
//  - .foldable : dans ces conteneurs, cliquer le titre (h3) d'un .box le replie ; l'état survit aux rafraîchissements.
const KEY = 'cercles-replis';
let st; try { st = new Set(JSON.parse(localStorage.getItem(KEY)) || []); } catch { st = new Set(); }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify([...st])); } catch { /* ignoré */ } };
export const isFolded = k => st.has(k);
function setFold(k, on) { on ? st.add(k) : st.delete(k); save(); }

function applyPanel(el) {
  const on = st.has(el.id);
  el.classList.toggle('folded', on);
  for (const b of document.querySelectorAll(`[data-fold="${el.id}"]`)) { b.setAttribute('aria-expanded', String(!on)); if (b.dataset.on && b.dataset.off) b.textContent = on ? b.dataset.off : b.dataset.on; if (b.dataset.tOn) b.title = on ? b.dataset.tOff : b.dataset.tOn; }
}
const boxKey = (root, h) => `${root.id}:${h.textContent.trim()}`;
function applyBoxes(root) {
  for (const h of root.querySelectorAll('.box > h3:first-child')) {
    const k = boxKey(root, h), box = h.parentElement;
    if (!h.hasAttribute('tabindex')) { h.tabIndex = 0; h.setAttribute('role', 'button'); h.classList.add('fh'); }
    const shut = st.has(k);
    box.classList.toggle('shut', shut); h.setAttribute('aria-expanded', String(!shut));
  }
}
/** Applique l'état gardé aux boutons [data-fold] d'un morceau de page créé après coup (ex. la carte). */
export function syncFold(root = document) {
  for (const b of root.querySelectorAll('[data-fold]')) { const el = document.getElementById(b.dataset.fold); if (el) applyPanel(el); }
}
export function initFold() {
  syncFold();
  // Le bandeau reste visible en haut : sa hauteur sert aux éléments collants placés dessous.
  const top = document.getElementById('top');
  if (top && 'ResizeObserver' in window) new ResizeObserver(() => document.documentElement.style.setProperty('--toph', top.offsetHeight + 'px')).observe(top);
  // Le graphe reste collé à l'écran pendant le défilement, centré dans la place laissée sous le bandeau.
  const fb = document.querySelector('#v-graphe .figbox');
  const fig = fb?.querySelector('.fig');
  if (fb && fig && 'ResizeObserver' in window) new ResizeObserver(() => {
    const r = document.documentElement.style;
    r.setProperty('--figh', fb.offsetHeight + 'px'); r.setProperty('--figx', (fb.offsetHeight - fig.offsetHeight) + 'px');
  }).observe(fb);
  for (const root of document.querySelectorAll('.foldable')) {
    applyBoxes(root);
    new MutationObserver(() => applyBoxes(root)).observe(root, { childList: true, subtree: true });
  }
  const toggleBox = h => { const root = h.closest('.foldable'); const k = boxKey(root, h); setFold(k, !st.has(k)); applyBoxes(root); };
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-fold]');
    if (b) { const el = document.getElementById(b.dataset.fold); if (!el) return; setFold(el.id, !st.has(el.id)); applyPanel(el); dispatchEvent(new Event('resize')); return; }
    const h = e.target.closest('.foldable .box > h3.fh'); if (h) toggleBox(h);
  });
  document.addEventListener('keydown', e => { const h = e.target.closest?.('.foldable .box > h3.fh'); if (h && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggleBox(h); } });
}
