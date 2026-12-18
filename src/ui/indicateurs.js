// Onglet Indicateurs : chiffres clés et répartitions.
import { col } from '../model.js';
import { kpis } from '../kpi.js';
import { $, D, esc, plural } from './core.js';

/* ---------- indicateurs ---------- */
const nf = (n, d = 0) => (n == null ? '—' : n.toLocaleString('fr-FR', { maximumFractionDigits: d }));
/** Barres horizontales : une seule série, la valeur écrite au bout de chaque barre. */
function bars(title, rows, { unit = '', empty = 'Rien à afficher.', act = '' } = {}) {
  const max = Math.max(1, ...rows.map(r => r.n));
  return `<div class="box kbox"><h3>${title}</h3>${rows.length ? `<table class="kbars"><tbody>${rows.map(r => `<tr title="${esc(r.label)} : ${nf(r.n)}${unit}">
    <th scope="row" style="padding-left:${(r.depth || 0) * 14}px">${r.couleur ? `<i class="dot" style="background:${col(r.couleur)}"></i>` : ''}${r.icon ? `<span aria-hidden="true">${r.icon}</span> ` : ''}${act && r.id ? `<button class="link" data-act="${act}" data-id="${esc(r.id)}">${esc(r.label)}</button>` : esc(r.label)}</th>
    <td>${r.n ? `<span class="kbar" style="width:${(r.n / max) * 100}%"></span>` : ''}</td><td class="n">${nf(r.n)}</td></tr>`).join('')}</tbody></table>` : `<p class="note">${empty}</p>`}</div>`;
}
const tile = (v, label, sub = '') => `<div class="ktile"><b>${v}</b><span>${label}</span>${sub ? `<small>${sub}</small>` : ''}</div>`;
function renderKpi() {
  const K = kpis(D), t = K.tuiles;
  $('#kpi').innerHTML = `<div class="ktiles">
    ${tile(nf(t.personnes), 'personnes', `${nf(t.femmes)} femmes · ${nf(t.hommes)} hommes${t.deces ? ` · ${plural(t.deces, 'personne décédée', 'personnes décédées')}` : ''}`)}
    ${tile(nf(t.ageMoyen), 'ans d\'âge moyen', t.ageMedian != null ? `âge médian ${nf(t.ageMedian, 1)} ans (personnes en vie)` : 'aucune année de naissance connue')}
    ${tile(nf(t.cercles), 'cercles', t.sousCercles ? `dont ${nf(t.sousCercles)} sous-cercles` : '')}
    ${tile(nf(t.evenements), 'évènements', `${nf(t.cetteAnnee)} cette année · ${nf(t.aVenir)} dans les 30 jours`)}
    ${tile(nf(t.partMoy, 1), 'participants par évènement', 'en moyenne')}
    ${tile(nf(t.liens), 'liens directs', `dont ${nf(t.liensFamille)} familiaux`)}
    ${tile(nf(t.pairesEv), 'paires de personnes', 'qui se sont croisées à un évènement')}
    ${tile(nf(t.aVerifier), 'parentés déduites', t.aVerifier ? '<button class="link" data-act="review">à vérifier</button>' : 'toutes vérifiées')}
    ${tile(nf(t.isoles), 'personnes isolées', 'sans évènement ni lien')}
  </div>
  <div class="kgrid">
    ${bars('Personnes par cercle', K.parCercle, { empty: 'Aucun cercle.' })}
    ${bars('Les plus connectées', K.connectes.map(x => ({ ...x, label: `${x.label}` })), { act: 'show', empty: 'Aucun évènement ni lien pour l\'instant.' })}
    ${bars('Évènements par année', K.parAnnee, { empty: 'Aucun évènement daté.' })}
    ${bars('Évènements par type', K.parType, { empty: 'Aucun évènement.' })}
    ${bars('Âges (personnes en vie)', K.ages)}
    ${bars('Fiches à compléter', K.aCompleter)}
  </div>
  <p class="note">Les sous-cercles comptent dans leur sur-cercle. « Les plus connectées » additionne évènements partagés et liens directs.</p>`;
}

export { renderKpi };
