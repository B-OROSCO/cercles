// Blocs réordonnables : dans un conteneur, les .box peuvent être déplacés par leur poignée (souris, doigt ou clavier).
// L'ordre est gardé dans le navigateur (clé cercles-ordre-<id>) et réappliqué chaque fois que le contenu est redessiné.
const KEY = id => `cercles-ordre-${id}`;
const load = id => { try { return JSON.parse(localStorage.getItem(KEY(id))) || []; } catch { return []; } };
const store = (id, v) => { try { localStorage.setItem(KEY(id), JSON.stringify(v)); } catch { /* ignoré */ } };

/** Nom d'un bloc : le texte de son titre (sans la poignée, dont le symbole est dessiné en CSS). */
export const blockName = b => b.querySelector(':scope > h3')?.textContent.trim() || '';

/** Trie les noms selon l'ordre gardé ; les blocs inconnus gardent leur place relative, après ceux qui sont connus. */
export function sortByOrder(names, order) {
  const pos = new Map(order.map((n, i) => [n, i]));
  return names.map((n, i) => ({ n, i, p: pos.has(n) ? pos.get(n) : Infinity }))
    .sort((a, b) => (a.p - b.p) || (a.i - b.i)).map(x => x.n);
}

export function initBlocks(root) {
  if (!root?.id) return;
  const boxes = () => [...root.children].filter(x => x.classList.contains('box') && blockName(x));
  const apply = () => {
    const bs = boxes(); if (bs.length < 2) return;
    for (const b of bs) {
      const h = b.querySelector(':scope > h3');
      if (h && !h.querySelector('.bgrip')) h.insertAdjacentHTML('afterbegin', `<span class="bgrip" tabindex="0" role="button" aria-label="Déplacer le bloc « ${h.textContent.trim().replace(/"/g, '')} » (flèches haut et bas)" title="Glisser pour déplacer ce bloc"></span>`);
    }
    const want = sortByOrder(bs.map(blockName), load(root.id));
    if (want.every((n, i) => blockName(bs[i]) === n)) return;
    const by = new Map(bs.map(b => [blockName(b), b])), anchor = bs[bs.length - 1].nextSibling;
    for (const n of want) root.insertBefore(by.get(n), anchor);
  };
  const save = () => store(root.id, boxes().map(blockName));
  apply();
  new MutationObserver(apply).observe(root, { childList: true });

  // La poignée ne replie pas le bloc (le clic sur le titre le fait).
  root.addEventListener('click', e => { if (e.target.closest('.bgrip')) e.stopPropagation(); }, true);
  root.addEventListener('keydown', e => {
    const g = e.target.closest('.bgrip'); if (!g) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); return; }
    if (!['ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault(); e.stopPropagation();
    const b = g.closest('.box'), bs = boxes(), i = bs.indexOf(b), j = i + (e.key === 'ArrowUp' ? -1 : 1);
    if (j < 0 || j >= bs.length) return;
    e.key === 'ArrowUp' ? root.insertBefore(b, bs[j]) : root.insertBefore(b, bs[j].nextSibling);
    save(); g.focus();
  });
  // Glisser-déposer par pointeur (souris et écran tactile).
  root.addEventListener('pointerdown', e => {
    const g = e.target.closest('.bgrip'); if (!g || e.button) return;
    e.preventDefault();
    const b = g.closest('.box'); b.classList.add('bdrag'); root.classList.add('bdragging');
    g.setPointerCapture?.(e.pointerId);
    let y = e.clientY, raf = 0;
    const place = () => {
      const others = boxes().filter(x => x !== b);
      const over = others.find(x => { const r = x.getBoundingClientRect(); return y < r.top + r.height / 2; });
      if (over) { if (b.nextElementSibling !== over) root.insertBefore(b, over); }
      else { const last = others[others.length - 1]; if (last && last.nextSibling !== b) root.insertBefore(b, last.nextSibling); }
    };
    // Près du haut ou du bas de l'écran, la page défile pour atteindre les blocs éloignés.
    const tick = () => {
      // La colonne défile elle-même quand elle a sa propre barre (graphe sur grand écran), sinon c'est la page.
      const own = /auto|scroll/.test(getComputedStyle(root).overflowY) && root.scrollHeight > root.clientHeight, rr = root.getBoundingClientRect();
      const top = own ? rr.top : parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--toph')) || 0, bot = own ? rr.bottom : innerHeight;
      const d = y < top + 50 ? -Math.ceil((top + 50 - y) / 4) : y > bot - 50 ? Math.ceil((y - bot + 50) / 4) : 0;
      if (d) { own ? root.scrollBy(0, d) : scrollBy(0, d); place(); }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const move = ev => { y = ev.clientY; place(); };
    const end = () => { cancelAnimationFrame(raf); b.classList.remove('bdrag'); root.classList.remove('bdragging'); g.removeEventListener('pointermove', move); g.removeEventListener('pointerup', end); g.removeEventListener('pointercancel', end); save(); };
    g.addEventListener('pointermove', move); g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
  });
}
