// Ordre des personnes dans les listes déroulantes : par prénom (« Jean-Marie VAROQUIER ») ou par nom (« VAROQUIER Jean-Marie »).
// Le choix est gardé dans le navigateur et vaut pour toutes les listes.
import { firstName } from './model.js';

const KEY = 'cercles-tri-personnes';
export const psort = () => { try { return localStorage.getItem(KEY) === 'nom' ? 'nom' : 'prenom'; } catch { return 'prenom'; } };
export const setPsort = m => { try { localStorage.setItem(KEY, m); } catch { /* ignoré */ } };

const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const parts = p => ({ pre: firstName(p.prenoms) || p.surnom || '', nom: (p.nomFamille || '').toLocaleUpperCase('fr') });
/** Libellé d'une personne dans une liste, selon le tri. */
export function personLabel(p, mode = psort()) {
  const { pre, nom } = parts(p);
  if (!pre && !nom) return p.nom || '?';
  return (mode === 'nom' ? [nom, pre] : [pre, nom]).filter(Boolean).join(' ');
}
/** Personnes triées par prénom puis nom, ou par nom puis prénom. */
export function sortPeople(list, mode = psort()) {
  const k = p => { const { pre, nom } = parts(p); return mode === 'nom' ? [fold(nom || pre), fold(pre)] : [fold(pre || nom), fold(nom)]; };
  return [...list].map(p => [p, k(p)]).sort((x, y) => x[1][0].localeCompare(y[1][0], 'fr') || x[1][1].localeCompare(y[1][1], 'fr') || fold(x[0].nom).localeCompare(fold(y[0].nom), 'fr')).map(x => x[0]);
}
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** Options d'une liste de personnes (marquées data-p pour pouvoir les retrier sur place). */
export const personOptions = (list, selected, mode = psort()) => sortPeople(list, mode).map(p => `<option value="${esc(p.id)}" data-p ${p.id === selected ? 'selected' : ''}>${esc(personLabel(p, mode))}</option>`).join('');
/** Petit bouton qui bascule le tri de toutes les listes de personnes. */
export const psortToggle = () => `<button type="button" class="sm ghost ptog" data-ptri title="${psort() === 'nom' ? 'Listes triées par nom : cliquer pour trier par prénom' : 'Listes triées par prénom : cliquer pour trier par nom'}">⇅ ${psort() === 'nom' ? 'NOM Prénom' : 'Prénom NOM'}</button>`;
/** Retrie sur place toutes les listes de personnes de `root` (valeur choisie conservée). */
export function resortSelects(root, byId, mode = psort()) {
  for (const s of root.querySelectorAll('select.psel')) {
    const v = s.value, ps = [...s.querySelectorAll('option[data-p]')].map(o => byId.get(o.value)).filter(Boolean);
    s.querySelectorAll('option[data-p]').forEach(o => o.remove());
    s.insertAdjacentHTML('beforeend', personOptions(ps, v, mode)); s.value = v;
  }
  for (const b of root.querySelectorAll('[data-ptri]')) b.outerHTML = psortToggle();
}
