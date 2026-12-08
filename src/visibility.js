// Visibilité d'une personne : basse, standard ou haute. Sert à alléger les graphes (on affiche ou non chaque niveau).
// Le choix des niveaux affichés est gardé dans le navigateur et vaut pour tous les graphes.

export const VIS = [
  { id: 'basse', nom: 'Basse', aide: 'personne secondaire, souvent masquée' },
  { id: 'standard', nom: 'Standard', aide: 'affichage normal' },
  { id: 'haute', nom: 'Haute', aide: 'personne importante, mise en avant' },
];
export const VIS_IDS = VIS.map(v => v.id);
export const normVis = v => (v === 'basse' || v === 'haute' ? v : 'standard');
export const visOf = p => normVis(p?.visibilite);
export const visName = v => VIS.find(x => x.id === normVis(v)).nom;

/** Icône d'œil : barré (basse), ouvert (standard), ouvert et rayonnant (haute). */
export function visIcon(v, size = 16) {
  v = normVis(v);
  const eye = '<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>';
  const pupil = v === 'haute' ? '<circle cx="12" cy="12" r="3.6" fill="currentColor"/>' : '<circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/>';
  const extra = v === 'basse' ? '<path d="M4 20L20 4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>'
    : v === 'haute' ? '<path d="M12 1.5v2.2M4.6 3.8l1.4 1.7M19.4 3.8L18 5.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>' : '';
  return `<svg class="visi vis-${v}" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">${eye}${pupil}${extra}</svg>`;
}
/** Cycle au clic sur la fiche : standard → haute → basse → standard. */
const CYCLE = { standard: 'haute', haute: 'basse', basse: 'standard' };
export const nextVis = v => CYCLE[normVis(v)];
/**
 * Pastille (icône + libellé) pour la fiche ou un tableau.
 * Avec `id`, c'est un bouton : un clic passe la personne au niveau suivant du cycle.
 */
export const visBadge = (v, label = true, id = null) => {
  const inner = `${visIcon(v)}${label ? ` ${visName(v)}` : ''}`, cur = visName(v).toLowerCase();
  return id ? `<button type="button" class="visbadge visbtn vis-${normVis(v)}" data-viscyc="${String(id).replace(/[&<>"']/g, '')}" title="Visibilité ${cur} : cliquer pour passer en ${visName(nextVis(v)).toLowerCase()}" aria-label="Visibilité ${cur}, changer">${inner}</button>`
    : `<span class="visbadge vis-${normVis(v)}" title="Visibilité ${cur}">${inner}</span>`;
};

const KEY = 'cercles-visibilites-affichees';
let shown = (() => { try { const a = JSON.parse(localStorage.getItem(KEY)); if (Array.isArray(a)) return new Set(a.filter(x => VIS_IDS.includes(x))); } catch { /* ignoré */ } return new Set(VIS_IDS); })();
export const visShown = () => shown;
export const visVisible = p => shown.has(visOf(p));
export function toggleVis(id) {
  if (!VIS_IDS.includes(id)) return;
  shown.has(id) ? shown.delete(id) : shown.add(id);
  try { localStorage.setItem(KEY, JSON.stringify([...shown])); } catch { /* ignoré */ }
}
export function setVisShown(ids) { shown = new Set(ids.filter(x => VIS_IDS.includes(x))); try { localStorage.setItem(KEY, JSON.stringify([...shown])); } catch { /* ignoré */ } }
/** Trois boutons à bascule pour choisir les niveaux affichés dans les graphes. */
export const visFilter = () => `<div class="visf" role="group" aria-label="Visibilité des personnes affichées">${VIS.map(v => `<button type="button" class="visb vis-${v.id}" data-vis="${v.id}" aria-pressed="${shown.has(v.id)}" title="${shown.has(v.id) ? 'Masquer' : 'Afficher'} les personnes de visibilité ${v.nom.toLowerCase()}">${visIcon(v.id, 18)}<span>${v.nom}</span></button>`).join('')}</div>`;
/** Choix de la visibilité dans le formulaire d'une fiche. */
export const visPicker = (cur, name = 'visibilite') => `<div class="vispick" role="radiogroup" aria-label="Visibilité">${VIS.map(v => `<label class="vis-${v.id}" title="${v.aide}"><input type="radio" name="${name}" value="${v.id}" ${normVis(cur) === v.id ? 'checked' : ''}>${visIcon(v.id, 20)}<span>${v.nom}</span></label>`).join('')}</div>`;
