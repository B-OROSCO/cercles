// Accessibilité : parcours au clavier des dessins SVG (graphe, arbre), lien d'évitement.
//  - Une seule étape de tabulation par dessin : l'élément courant (ou le premier) a tabindex=0, les autres -1.
//  - Flèches : passe à l'élément le plus proche dans cette direction. Entrée ou Espace : comme un clic.
//  - Après un nouveau dessin (ex. l'arbre recentré), le focus revient sur l'élément courant s'il était dans le dessin.

const DIRS = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] };

/**
 * Plus proche voisin dans une direction : on garde les points situés dans un cône de 60° de part et d'autre,
 * et l'on préfère ceux qui sont dans l'axe (distance pénalisée par l'écart d'angle). Fonction pure.
 * @param {{x:number,y:number}} from
 * @param {Array<{x:number,y:number}>} pts
 * @param {[number, number]} dir
 */
export function nearestInDirection(from, pts, [dx, dy]) {
  let best = null, score = Infinity;
  for (const p of pts) {
    if (p === from) continue;
    const vx = p.x - from.x, vy = p.y - from.y, d = Math.hypot(vx, vy);
    if (!d) continue;
    const cos = (vx * dx + vy * dy) / d;
    if (cos < 0.5) continue;
    const s = d * (1 + 2 * (1 - cos));
    if (s < score) { score = s; best = p; }
  }
  return best;
}

const wantFocus = new WeakMap(); // dessin → la sélection au clavier doit y ramener le focus

/**
 * Rend une sélection d3 parcourable au clavier.
 * @param sel sélection d3 des éléments (g) du dessin
 * @param o.label  d => texte lu par les lecteurs d'écran
 * @param o.xy     d => {x, y} position à l'écran (pour les flèches)
 * @param o.current d => vrai pour l'élément choisi
 * @param o.escape facultatif : appelé sur Échap
 * @param o.keys   facultatif : { touche: d => … } pour d'autres touches (ex. Suppr)
 */
export function keyNav(sel, { label, xy, current = () => false, escape, keys = {} } = {}) {
  const els = sel.nodes(); if (!els.length) return;
  const owner = els[0].ownerSVGElement || els[0].closest('svg');
  let cur = els.find(el => current(el.__data__)) || els[0];
  sel.attr('role', 'button').attr('aria-label', label).attr('tabindex', function () { return this === cur ? 0 : -1; });
  const move = el => { for (const x of els) x.setAttribute('tabindex', x === el ? 0 : -1); el.focus(); };
  sel.on('keydown.a11y', function (e) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault(); if (owner) wantFocus.set(owner, true);
      this.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      return;
    }
    if (e.key === 'Escape' && escape) { e.preventDefault(); escape(); return; }
    if (keys[e.key]) { e.preventDefault(); if (owner) wantFocus.set(owner, true); keys[e.key](this.__data__); return; }
    if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); move(e.key === 'Home' ? els[0] : els[els.length - 1]); return; }
    const dir = DIRS[e.key]; if (!dir) return;
    e.preventDefault();
    const pts = els.map(el => ({ el, ...xy(el.__data__) }));
    const next = nearestInDirection(pts.find(p => p.el === this), pts, dir);
    if (next) move(next.el);
  });
  if (owner && wantFocus.get(owner)) {
    wantFocus.delete(owner);
    if (document.activeElement === document.body || !document.activeElement || !document.contains(document.activeElement) || owner.contains(document.activeElement)) cur.focus();
  }
}

/** Lien « Aller au contenu » : l'application se sert du # pour les onglets, donc on déplace le focus sans changer d'adresse. */
export function initSkip() {
  document.addEventListener('click', e => {
    const a = e.target.closest('a.skip'); if (!a) return;
    e.preventDefault();
    const m = document.getElementById('contenu');
    const v = m?.querySelector('section.view:not([hidden])');
    const t = v?.querySelector('h2, [tabindex="0"], button, a[href], input, select, textarea') || m;
    if (t === m || t.tagName === 'H2') { t.tabIndex = -1; }
    t?.focus();
  });
}
