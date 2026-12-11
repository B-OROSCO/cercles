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
  let dragging = false;
  const apply = () => {
    const bs = boxes(); if (bs.length < 2) return;
    for (const b of bs) {
      const h = b.querySelector(':scope > h3');
      if (h && !h.querySelector('.bgrip')) h.insertAdjacentHTML('afterbegin', `<span class="bgrip" tabindex="0" role="button" aria-label="Déplacer le bloc « ${h.textContent.trim().replace(/"/g, '')} » (flèches haut et bas)" title="Glisser pour déplacer ce bloc"></span>`);
    }
    // Pendant un glisser-déposer, l'ordre en cours prime : sinon chaque déplacement serait aussitôt annulé.
    if (dragging) return;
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
    const b = g.closest('.box'); b.classList.add('bdrag'); root.classList.add('bdragging'); dragging = true;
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
    const end = () => { cancelAnimationFrame(raf); dragging = false; b.classList.remove('bdrag'); root.classList.remove('bdragging'); removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); save(); };
    // Écoute sur la fenêtre : déplacer le bloc dans la page fait perdre la capture du pointeur à la poignée.
    addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  });
}

/**
 * Affichage compact : les blocs d'un conteneur sont regroupés dans un seul menu à onglets (un bloc visible à la fois).
 * La barre d'onglets est posée juste avant le conteneur ; l'onglet choisi est gardé (clé cercles-onglet-<id>).
 */
export function initTabs(root) {
  if (!root?.id) return;
  const K = `cercles-onglet-${root.id}`;
  let cur = ''; try { cur = localStorage.getItem(K) || ''; } catch { /* ignoré */ }
  const bar = document.createElement('div');
  bar.className = 'ftabs'; bar.setAttribute('role', 'tablist'); bar.setAttribute('aria-label', 'Filtres');
  root.before(bar);
  const boxes = () => [...root.children].filter(x => x.classList.contains('box') && blockName(x));
  let last = '';
  const draw = () => {
    const bs = boxes(), names = bs.map(blockName);
    if (!names.includes(cur)) cur = names[0] || '';
    for (const b of bs) b.classList.toggle('ftab-on', blockName(b) === cur);
    const html = names.map(n => `<button type="button" role="tab" class="sm" data-ftab="${n.replace(/"/g, '&quot;')}" aria-selected="${n === cur}">${n.replace(/</g, '&lt;')}</button>`).join('');
    if (html !== last) { bar.innerHTML = html; last = html; }
  };
  draw();
  new MutationObserver(draw).observe(root, { childList: true });
  bar.addEventListener('click', e => {
    const t = e.target.closest('[data-ftab]'); if (!t) return;
    cur = t.dataset.ftab; try { localStorage.setItem(K, cur); } catch { /* ignoré */ }
    draw(); bar.querySelector(`[aria-selected="true"]`)?.focus(); root.scrollTop = 0;
  });
  bar.addEventListener('keydown', e => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    const ts = [...bar.querySelectorAll('[data-ftab]')], i = ts.indexOf(document.activeElement); if (i < 0) return;
    e.preventDefault(); ts[(i + (e.key === 'ArrowRight' ? 1 : ts.length - 1)) % ts.length].click();
  });
}
