// Visite guidée : quelques étapes qui montrent les parties de l'application, onglet par onglet.
// Lancée d'elle-même au premier passage d'un nouvel utilisateur, puis à la demande (bouton « ? » du bandeau, onglet Données).
// Aucune donnée n'est modifiée, sauf si l'on choisit de charger l'exemple à la première étape.

const SEEN = 'cercles-visite';

/** Étapes : view = onglet à ouvrir, target = élément à montrer (facultatif). */
export const STEPS = [
  { view: 'graphe', title: 'Bienvenue dans Cercles', text: 'Rangez vos proches en cercles (famille, amis, travail…), notez les évènements partagés, et Cercles dessine qui se connaît. Cette visite prend une minute ; vous pourrez la relancer avec le bouton « ? » en haut de la page.' },
  { view: 'graphe', target: '#fig', title: 'Le graphe', text: 'Chaque point est une personne. Deux personnes sont reliées dès qu\'elles ont partagé un évènement ; le trait s\'épaissit avec le nombre d\'évènements. Les traits de couleur sont les liens directs (parents, conjoints, collègues…). Cliquez une personne, ou utilisez Tab puis les flèches du clavier.' },
  { view: 'graphe', target: '.side-p', title: 'La fiche', text: 'La personne choisie s\'affiche ici : ses dates, sa famille déduite des liens, ses évènements, et les boutons pour la modifier, ajouter un lien ou tracer le chemin vers quelqu\'un.' },
  { view: 'graphe', target: '.side-f', title: 'Les filtres', text: 'Choisissez les cercles, les types de liens, la période ou les évènements à montrer. Ces réglages sont gardés d\'une visite à l\'autre.' },
  { view: 'graphe', target: '[data-act=np]', title: 'Ajouter une personne', text: 'Nom, prénoms, dates, adresse, photo et cercles. Les noms sont mis en forme tout seuls (NOM en majuscules, Prénoms avec une capitale).' },
  { view: 'arbre', target: '#rfig', title: 'L\'arbre familial', text: 'À partir des liens parent / enfant et conjoints, l\'arbre se construit autour de la personne choisie. Cliquez une carte pour la mettre au centre ; le bouton « Imprimer l\'arbre » prépare une page A4.' },
  { view: 'evenements', target: '#v-evenements .bar', title: 'Les évènements', text: 'Repas, mariages, sorties, réunions… En liste ou en calendrier, avec photos et documents joints. Ce sont eux qui tissent les liens du graphe.' },
  { view: 'graphe', target: '#k-open', title: 'Tout retrouver', text: 'Ctrl K (ou ce bouton) cherche partout : personnes, évènements, cercles. Les boutons à côté changent le thème clair / sombre et la densité de l\'affichage.' },
  { view: 'donnees', target: '#v-donnees .box', title: 'Vos données', text: 'Importez vos contacts (Google, iPhone, Outlook) ou un arbre GEDCOM, vérifiez les doublons, et téléchargez vos données et vos fichiers. C\'est aussi ici qu\'on efface l\'exemple pour repartir de zéro.' },
];

let st = null; // { i, box, ring, opener, ctx }

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const visible = el => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';

function place() {
  if (!st) return;
  const s = STEPS[st.i], { box, ring } = st;
  // Téléphone : la fiche et les filtres sont des tiroirs fermés, on montre le bouton qui les ouvre.
  const mob = { '.side-p': '[data-gsheet="p"]', '.side-f': '[data-gsheet="f"]' }[s.target], el = s.target ? document.querySelector(mob && matchMedia('(max-width: 900px)').matches ? mob : s.target) : null;
  const small = innerWidth < 700;
  if (!visible(el)) {
    ring.hidden = true;
    Object.assign(box.style, { left: '50%', top: small ? 'auto' : '50%', bottom: small ? '12px' : 'auto', transform: small ? 'translateX(-50%)' : 'translate(-50%,-50%)' });
    return;
  }
  el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  const r = el.getBoundingClientRect(), pad = 6;
  ring.hidden = false;
  Object.assign(ring.style, { left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + 2 * pad}px`, height: `${r.height + 2 * pad}px` });
  box.style.transform = 'none';
  if (small) { Object.assign(box.style, { left: '12px', right: '12px', top: 'auto', bottom: '12px' }); return; }
  box.style.right = 'auto'; box.style.bottom = 'auto';
  const bw = box.offsetWidth, bh = box.offsetHeight, m = 14;
  // À droite, à gauche, dessous ou dessus de l'élément : la première place où la bulle tient.
  const spots = [[r.right + m, r.top], [r.left - bw - m, r.top], [r.left, r.bottom + m], [r.left, r.top - bh - m]];
  let [x, y] = spots.find(([x, y]) => x >= 8 && y >= 8 && x + bw <= innerWidth - 8 && y + bh <= innerHeight - 8) || [(innerWidth - bw) / 2, innerHeight - bh - 12];
  x = Math.min(Math.max(8, x), innerWidth - bw - 8); y = Math.min(Math.max(8, y), innerHeight - bh - 8);
  Object.assign(box.style, { left: `${x}px`, top: `${y}px` });
}

function show(i) {
  st.i = i;
  const s = STEPS[i], n = STEPS.length, first = i === 0, last = i === n - 1;
  if (location.hash.slice(1) !== s.view) location.hash = s.view;
  const offer = first && st.ctx.canSample?.();
  st.box.innerHTML = `<p class="tour-n">${i + 1} / ${n}</p><h3 id="tour-t">${esc(s.title)}</h3><p id="tour-x">${esc(s.text)}</p>
    ${offer ? '<p class="note">Votre carnet est vide : chargez un petit exemple (une famille, des amis, des collègues) pour essayer. Vous l\'effacerez d\'un clic dans l\'onglet Données.</p>' : ''}
    <div class="tour-b">
      <button type="button" class="ghost sm" data-tour="stop">${last ? 'Fermer' : 'Passer la visite'}</button>
      <span>${first ? '' : '<button type="button" class="sm" data-tour="prev">Précédent</button> '}${offer ? '<button type="button" class="sm" data-tour="sample">Charger l\'exemple</button> ' : ''}<button type="button" class="sm pri" data-tour="${last ? 'stop' : 'next'}">${last ? 'Terminer' : 'Suivant'}</button></span>
    </div>`;
  // Laisser l'onglet s'afficher avant de mesurer.
  requestAnimationFrame(() => setTimeout(() => { place(); st?.box.querySelector('[data-tour=next],[data-tour=stop].pri')?.focus(); }, 60));
}

export function stopTour() {
  if (!st) return;
  try { localStorage.setItem(SEEN, '1'); } catch { /* ignoré */ }
  st.box.remove(); st.ring.remove();
  removeEventListener('resize', place); removeEventListener('scroll', place, true);
  const o = st.opener; st = null;
  if (o?.isConnected) o.focus();
}

/** ctx : { canSample() → bool, loadSample() } */
export function startTour(ctx = {}) {
  if (st) stopTour();
  const box = Object.assign(document.createElement('div'), { className: 'tour' });
  box.setAttribute('role', 'dialog'); box.setAttribute('aria-labelledby', 'tour-t'); box.setAttribute('aria-describedby', 'tour-x');
  const ring = Object.assign(document.createElement('div'), { className: 'tour-ring', hidden: true });
  ring.setAttribute('aria-hidden', 'true');
  document.body.append(ring, box);
  st = { i: 0, box, ring, ctx, opener: document.activeElement };
  box.addEventListener('click', e => {
    const a = e.target.closest('[data-tour]')?.dataset.tour; if (!a) return;
    if (a === 'stop') stopTour();
    else if (a === 'next') show(Math.min(st.i + 1, STEPS.length - 1));
    else if (a === 'prev') show(Math.max(st.i - 1, 0));
    else if (a === 'sample') { ctx.loadSample?.(); show(1); }
  });
  box.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); stopTour(); }
    else if (e.key === 'ArrowRight' && st.i < STEPS.length - 1 && !e.target.matches('input,textarea')) show(st.i + 1);
    else if (e.key === 'ArrowLeft' && st.i > 0 && !e.target.matches('input,textarea')) show(st.i - 1);
  });
  addEventListener('resize', place); addEventListener('scroll', place, true);
  show(0);
}

export const tourSeen = () => { try { return !!localStorage.getItem(SEEN); } catch { return true; } };
export const tourOpen = () => !!st;
