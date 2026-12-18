// Qualité des données : doublons, casse des noms, incohérences, liens à nettoyer.
import { roleOf, firstName, birthNameText } from '../model.js';
import { casedNames, casingChanges, duplicates, mergePersons, inconsistencies, duplicateLinks, cleanLinks } from '../quality.js';
import { unionMismatches, fillMissingUnions, setUnionDates, datesText } from '../unions.js';
import { commit } from '../main.js';
import { $, D, checked, dayText, esc, fm, modal, pById, plural } from './core.js';
import { sel, setSel } from './graphe.js';

/* ---------- qualité des données : doublons, casse des noms, incohérences ---------- */
function renderQuality() {
  const n = [duplicates(D).length, casingChanges(D).length, inconsistencies(D)];
  const err = n[2].filter(x => x.niveau === 'erreur').length;
  $('#qdup').textContent = n[0] ? `Doublons possibles (${n[0]})` : 'Aucun doublon repéré';
  $('#qcase').textContent = n[1] ? `Mettre en forme les noms (${n[1]})` : 'Noms déjà en forme';
  const nl = duplicateLinks(D).reduce((t, g) => t + g.retirer.length, 0);
  $('#qlnk').textContent = nl ? `Liens en double (${nl})` : 'Aucun lien en double';
  $('#qinc').textContent = n[2].length ? `Incohérences (${err ? `${err} erreur${err > 1 ? 's' : ''}, ` : ''}${n[2].length - err} à vérifier)` : 'Aucune incohérence';
}
const pLine = (p, Pm) => {
  const C = new Map(D.cercles.map(c => [c.id, c.nom]));
  const nl = D.liens.filter(l => l.a === p.id || l.b === p.id).length, ne = D.evenements.filter(e => e.participants.includes(p.id)).length;
  return [[p.prenoms, p.nomFamille].filter(Boolean).join(' ') + (p.nomNaissance ? ` (${birthNameText(p)})` : ''),
    p.naissance && `naissance ${dayText(p.naissance)}`, p.deces && `décès ${dayText(p.deces)}`, p.email, p.tel,
    p.cercles.length && p.cercles.map(c => C.get(c)).filter(Boolean).join(', '), `${plural(nl, 'relation', 'relations')}, ${plural(ne, 'évènement', 'évènements')}`].filter(Boolean).map(esc).join('<br>');
};
const richness = p => ['naissance', 'deces', 'email', 'tel', 'adresse', 'photo', 'note', 'nomNaissance'].filter(k => p[k]).length + p.cercles.length + D.liens.filter(l => l.a === p.id || l.b === p.id).length;
function openDup() {
  const Pm = pById(), list = duplicates(D);
  modal(`<h3 class="qh">Doublons possibles<button type="button" class="sm ghost qref" data-q="ref" title="Relancer la vérification">↻ Actualiser</button></h3>
    <p class="note" style="margin:-6px 0 12px">Choisissez la fiche à garder : l'autre y est fusionnée (informations manquantes, cercles, dates, évènements et relations repris), puis supprimée. Les personnes nées à des dates différentes ne sont jamais proposées.</p>
    ${list.length ? `<ul class="list dups">${list.map((x, i) => { const A = Pm.get(x.a), B = Pm.get(x.b), keepA = richness(A) >= richness(B); return `<li><p class="note" style="margin:0 0 6px">${x.fort ? '<b>Probable</b> : ' : 'Possible : '}${esc(x.raisons.join(', '))}</p>
      <div class="dpair">${[[A, keepA], [B, !keepA]].map(([p, k]) => `<label class="dcard"><input type="radio" name="keep${i}" value="${esc(p.id)}" ${k ? 'checked' : ''}><span><b>Garder cette fiche</b><br>${pLine(p, Pm)}</span></label>`).join('')}</div>
      <div class="btns"><button type="button" class="sm pri" data-q="merge" data-i="${i}" data-a="${esc(x.a)}" data-b="${esc(x.b)}">Fusionner</button><button type="button" class="sm ghost" data-q="nd" data-k="${esc(x.key)}">Ce sont deux personnes différentes</button></div></li>`; }).join('')}</ul>`
    : '<p class="empty">Aucun doublon repéré.</p>'}
    ${(D.ignores || []).some(k => k.startsWith('doublon:')) ? `<p class="note" style="margin-top:12px"><button type="button" class="sm ghost" data-q="unnd">Proposer à nouveau les paires écartées</button></p>` : ''}`, null, 'Enregistrer', true);
  fm.dataset.review = 'dup'; qStamp();
}
function openCase() {
  const list = casingChanges(D);
  modal(`<h3 class="qh">Mettre en forme les noms<button type="button" class="sm ghost qref" data-q="ref" title="Relancer la vérification">↻ Actualiser</button></h3>
    <p class="note" style="margin:-6px 0 12px">Noms de famille et noms de naissance en majuscules, prénoms avec une majuscule au début de chaque prénom (Jean-Marie, Marie-Thérèse). Décochez les noms à laisser tels quels. Les nouvelles fiches et les imports sont mis en forme automatiquement.</p>
    ${list.length ? `<ul class="list case">${list.map(x => `<li><label class="ck"><input type="checkbox" name="cs" value="${esc(x.id)}" checked><span>${esc(x.avant)} <span aria-hidden="true">→</span> <b>${esc(x.apres)}</b></span></label></li>`).join('')}</ul>`
    : '<p class="empty">Tous les noms sont déjà en forme.</p>'}`,
  list.length ? () => {
    const ids = new Set(checked('cs')), Pm = pById(); let k = 0;
    for (const id of ids) { const p = Pm.get(id); if (p) { Object.assign(p, casedNames(p)); k++; } }
    commit(); modal(`<h3>Noms mis en forme</h3><p>${plural(k, 'fiche modifiée', 'fiches modifiées')}.</p>`, null); return false;
  } : null, list.length ? `Appliquer` : 'Enregistrer', true);
  fm.dataset.review = 'case'; qStamp();
}
/** Boutons pour aligner une date de couple sur les deux fiches. */
const uBtns = (x, Pm) => {
  const u = x.union; if (!u) return '';
  const short = id => esc(firstName(Pm.get(id)?.prenoms) || Pm.get(id)?.nom || '?');
  if (u.copy) return `<button type="button" class="sm" data-q="ucopy" data-k="${esc(u.key)}">Reporter sur la fiche de ${short(u.copy === u.a ? u.b : u.a)}</button>`;
  return ['a', 'b'].map(s => `<button type="button" class="sm" data-q="ukeep" data-k="${esc(u.key)}" data-a="${s}" title="Mettre cette date sur les deux fiches">Garder ${esc(datesText(u['d' + s]))} (${short(u[s])})</button>`).join('');
};
function openIncoh() {
  const Pm = pById(), list = inconsistencies(D), nCopy = list.filter(x => x.union?.copy).length;
  const txt = x => esc(x.texte).replace(/\{(\d)\}/g, (_, i) => { const p = Pm.get(x.ids[+i]); return p ? `<button type="button" class="link" data-act="ep" data-id="${esc(p.id)}">${esc(p.nom)}</button>` : '?'; });
  const sec = (niv, titre) => { const l = list.filter(x => x.niveau === niv); return l.length ? `<h4>${titre} (${l.length})</h4><ul class="list incoh">${l.map(x => `<li class="${niv}"><span>${txt(x)}</span><span class="ltools">${uBtns(x, Pm)}${x.lien ? `<button type="button" class="sm ghost" data-act="el" data-id="${esc(x.lien)}">Corriger la relation</button>` : ''}<button type="button" class="sm ghost" data-q="ign" data-k="${esc(x.key)}" title="C'est normal : ne plus le signaler">Ignorer</button></span></li>`).join('')}</ul>` : ''; };
  modal(`<h3 class="qh">Incohérences de relations<button type="button" class="sm ghost qref" data-q="ref" title="Relancer la vérification">↻ Actualiser</button></h3>
    <p class="note" style="margin:-6px 0 12px">Âges incompatibles entre parents et enfants, générations qui se contredisent (un parent placé au même niveau que son enfant, un frère d'un côté et un oncle de l'autre), dates impossibles, dates de mariage ou de divorce différentes d'un conjoint à l'autre. Cliquez sur un nom pour corriger la fiche.</p>
    ${nCopy > 1 ? `<p style="margin:0 0 10px"><button type="button" class="sm" data-q="ufill">Reporter les ${nCopy} dates de couple manquantes sur la fiche du conjoint</button></p>` : ''}
    ${list.length ? sec('erreur', 'Erreurs') + sec('verif', 'À vérifier') : '<p class="empty">Aucune incohérence repérée.</p>'}
    ${(D.ignores || []).some(k => k.startsWith('incoh:')) ? `<p class="note" style="margin-top:12px"><button type="button" class="sm ghost" data-q="unign">Signaler à nouveau les points ignorés</button></p>` : ''}`, null, 'Enregistrer', true);
  fm.dataset.review = 'inc'; qStamp();
}
$('#qref').addEventListener('click', e => { renderQuality(); const b = e.currentTarget; b.textContent = '✓ À jour'; setTimeout(() => { b.textContent = '↻ Actualiser'; }, 1500); });
/** Heure de la dernière vérification, affichée sous le titre de la revue. */
function qStamp() { fm.querySelector('h3.qh')?.insertAdjacentHTML('afterend', `<p class="note qstamp">Vérifié à ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}. Après une correction, vous revenez ici et la liste est recalculée.</p>`); }
const reopenReview = r => (r === 'dup' ? openDup() : r === 'inc' ? openIncoh() : r === 'case' ? openCase() : r === 'lnk' ? openLinks() : null);
/** Revue des liens en double : on montre ce qui est gardé et ce qui serait retiré, rien n'est supprimé sans clic. */
function openLinks() {
  const Pm = pById(), list = duplicateLinks(D), n = list.reduce((t, g) => t + g.retirer.length, 0);
  const nm = id => `<button type="button" class="link" data-act="ep" data-id="${esc(id)}">${esc(Pm.get(id)?.nom || '?')}</button>`;
  const line = l => `${nm(l.a)} ${esc(roleOf(l, l.a))} ${nm(l.b)}${l.libelle ? ` <span class="note">(${esc(l.libelle)})</span>` : ''}`;
  modal(`<h3 class="qh">Liens en double<button type="button" class="sm ghost qref" data-q="ref" title="Relancer la vérification">↻ Actualiser</button></h3>
    <p class="note" style="margin:-6px 0 12px">Même relation saisie deux fois entre deux personnes (dans un sens ou dans l'autre), ou lien vague (« Autre famille », « Autre ») à côté d'un lien plus précis. Le libellé d'un lien retiré est repris par celui qui est gardé. Les relations contradictoires (parent dans les deux sens…) sont dans la revue des incohérences.</p>
    ${n > 1 ? `<p style="margin:0 0 10px"><button type="button" class="sm pri" data-q="lclean">Retirer les ${n} liens en trop</button></p>` : ''}
    ${list.length ? `<ul class="list incoh">${list.map(g => `<li class="verif"><span><b>Gardé</b> : ${g.garder.map(line).join(' ; ')}<br>${g.retirer.map(x => `<b>Retiré</b> : ${line(x.lien)} <span class="note">— ${esc(x.raison)}</span>`).join('<br>')}</span>
      <span class="ltools"><button type="button" class="sm" data-q="lclean" data-k="${esc(g.key)}">Retirer ${g.retirer.length > 1 ? `ces ${g.retirer.length} liens` : 'ce lien'}</button><button type="button" class="sm ghost" data-q="lign" data-k="${esc(g.key)}" title="Ces liens sont voulus : ne plus les signaler">Garder tels quels</button></span></li>`).join('')}</ul>`
    : '<p class="empty">Aucun lien en double.</p>'}
    ${(D.ignores || []).some(k => k.startsWith('lien:')) ? `<p class="note" style="margin-top:12px"><button type="button" class="sm ghost" data-q="unlign">Signaler à nouveau les liens gardés tels quels</button></p>` : ''}`, null, 'Enregistrer', true);
  fm.dataset.review = 'lnk'; qStamp();
}
// Fiche ou relation ouverte depuis une revue : à la fermeture (enregistrée ou non), on revient à la revue, recalculée.

document.addEventListener('click', e => {
  const q = e.target.closest('[data-q]'); if (!q) return;
  const { k, a, b, i } = q.dataset, again = fm.dataset.review;
  if (q.dataset.q === 'ref') { reopenReview(again); renderQuality(); return; }
  D.ignores = D.ignores || [];
  if (q.dataset.q === 'merge') {
    const keep = fm.querySelector(`[name="keep${i}"]:checked`)?.value || a, drop = keep === a ? b : a;
    mergePersons(D, keep, drop); if (sel === drop) setSel(keep);
  } else if (q.dataset.q === 'nd') D.ignores = [...new Set([...D.ignores, 'doublon:' + k])];
  else if (q.dataset.q === 'unnd') D.ignores = D.ignores.filter(x => !x.startsWith('doublon:'));
  else if (q.dataset.q === 'ign') D.ignores = [...new Set([...D.ignores, 'incoh:' + k])];
  else if (q.dataset.q === 'unign') D.ignores = D.ignores.filter(x => !x.startsWith('incoh:'));
  else if (q.dataset.q === 'ufill') fillMissingUnions(D);
  else if (q.dataset.q === 'lclean') cleanLinks(D, k ? [k] : null);
  else if (q.dataset.q === 'lign') D.ignores = [...new Set([...D.ignores, 'lien:' + k])];
  else if (q.dataset.q === 'unlign') D.ignores = D.ignores.filter(x => !x.startsWith('lien:'));
  else if (q.dataset.q === 'ucopy' || q.dataset.q === 'ukeep') {
    const m = unionMismatches(D).find(x => x.key === k); if (!m) return reopenReview(again);
    const from = q.dataset.q === 'ukeep' ? a : (m.da.length ? 'a' : 'b'), to = from === 'a' ? 'b' : 'a';
    setUnionDates(D, m[from], m[to], m.type, m['d' + from]);
  }
  commit();
  reopenReview(again);
});
export { openCase, openDup, openIncoh, openLinks, renderQuality, reopenReview };
