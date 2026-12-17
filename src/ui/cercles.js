// Onglet Cercles : liste, sous-cercles repliés, membres.
import { col, inCircle, ageOf, birthNameText } from '../model.js';
import { S } from '../server.js';
import { dataTable } from '../table.js';
import { commit } from '../main.js';
import { $, CT, D, ask, avatar, cById, checked, esc, fm, indent, modal, pById, plural } from './core.js';
import { formCircle } from './formulaires.js';
import { shareHTML, shareText } from './compte.js';

/** Sous-cercles repliés (gardé dans le navigateur). */
const FOLD = new Set((() => { try { return JSON.parse(localStorage.getItem('cercles-plies')) || []; } catch { return []; } })());
const saveFold = () => localStorage.setItem('cercles-plies', JSON.stringify([...FOLD]));
document.addEventListener('click', e => {
  const b = e.target.closest('[data-fold]'); if (!b) return;
  const v = b.dataset.fold, T = CT();
  if (v === '_all') T.order.forEach(c => { if (T.kids(c.id).length) FOLD.add(c.id); });
  else if (v === '_none') FOLD.clear();
  else FOLD.has(v) ? FOLD.delete(v) : FOLD.add(v);
  saveFold(); renderCircles();
});
function renderCircles() {
  const T = CT(), C = cById();
  const parents = T.order.filter(c => T.kids(c.id).length);
  $('#cfold').innerHTML = parents.length ? `<button type="button" class="sm" data-fold="_none" ${FOLD.size ? '' : 'disabled'}>Tout déplier</button><button type="button" class="sm" data-fold="_all" ${parents.every(c => FOLD.has(c.id)) ? 'disabled' : ''}>Tout plier</button>` : '';
  const shownCircles = T.order.filter(c => !T.anc(c.id).some(a => FOLD.has(a)));
  // Les comptes incluent les sous-cercles : un sur-cercle réunit tous leurs membres.
  dataTable($('#tc'), [
    { label: 'Cercle', get: c => c.nom, html: c => `<span style="display:inline-block;margin-left:${T.depth(c.id) * 24}px">${T.kids(c.id).length ? `<button type="button" class="fold" data-fold="${esc(c.id)}" aria-expanded="${!FOLD.has(c.id)}" title="${FOLD.has(c.id) ? 'Déplier' : 'Plier'} les sous-cercles">${FOLD.has(c.id) ? '▸' : '▾'}</button>` : '<span class="fold-sp"></span>'}${T.depth(c.id) ? '<span class="note" aria-hidden="true">└ </span>' : ''}<span class="chip" style="font-size:15px"><i class="dot" style="background:${col(c.couleur)}"></i>${esc(c.nom)}</span></span>` },
    { label: 'Sur-cercle', get: c => C.get(T.parent(c.id))?.nom || '', html: c => { const p = C.get(T.parent(c.id)); return p ? `<span class="note">${esc(p.nom)}</span>` : ''; } },
    { label: 'Sous-cercles', num: true, cls: 'n', get: c => T.desc(c.id).size - 1 },
    { label: 'Personnes', num: true, cls: 'n', get: c => D.personnes.filter(p => inCircle(T, p, c.id)).length, html: c => { const n = D.personnes.filter(p => inCircle(T, p, c.id)).length; return n ? `<button type="button" class="link" data-act="cmembers" data-id="${esc(c.id)}" title="Voir les personnes de ce cercle">${n}</button>` : '0'; } },
    { label: 'Évènements', num: true, cls: 'n', get: c => { const d = T.desc(c.id); return D.evenements.filter(e => d.has(e.cercle)).length; } },
    ...(S.remote ? [{ label: 'Partage', get: c => shareText(c), html: c => shareHTML(c) }] : []),
  ], shownCircles, { key: 'cercles2', empty: 'Aucun cercle.', actions: c => `<button class="sm" data-act="cmembers" data-id="${esc(c.id)}">Personnes</button> ` + (c._o
    ? (c._w ? `<button class="sm" data-act="ec" data-id="${esc(c.id)}">Modifier</button>` : '')
    : `<button class="sm" data-act="ec" data-id="${esc(c.id)}">Modifier</button>${S.remote ? ` <button class="sm" data-act="share" data-id="${esc(c.id)}">Partager</button>` : ''} <button class="sm ghost" data-act="dc" data-id="${esc(c.id)}">Supprimer</button>`) });
}
/** Personnes d'un cercle, sous-cercles compris : sélection pour retirer ou créer un sous-cercle, ajout de personnes. */
function openMembers(cid, msg = '') {
  const T = CT(), C = cById(), c = C.get(cid); if (!c) return;
  const edit = !c._o || c._w, d = T.desc(cid);
  const list = D.personnes.filter(p => inCircle(T, p, cid)).sort((a, b) => (a.nomFamille || a.nom).localeCompare(b.nomFamille || b.nom, 'fr') || a.nom.localeCompare(b.nom, 'fr'));
  const others = D.personnes.filter(p => !inCircle(T, p, cid) && (!p._o || p._w) && (p._o || 0) === (c._o || 0)).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  const via = p => p.cercles.filter(x => d.has(x) && x !== cid).map(x => C.get(x)?.nom).filter(Boolean);
  modal(`<h3><i class="dot" style="background:${col(c.couleur)}"></i> ${esc(c.nom)}</h3>
    <p class="note" style="margin:-6px 0 12px">${plural(list.length, 'personne', 'personnes')}${d.size > 1 ? ', sous-cercles compris' : ''}.</p>
    ${edit ? `<div class="btns" style="margin:0 0 10px"><button type="button" class="sm pri" data-mq="add" ${others.length ? '' : 'disabled title="Tout le monde fait déjà partie de ce cercle."'}>+ Ajouter des personnes au cercle</button></div>` : ''}
    ${msg ? `<p class="ok" role="status">${esc(msg)}</p>` : ''}
    ${list.length ? `${edit ? `<div class="m-bar"><label class="ck"><input type="checkbox" id="mall">Tout sélectionner</label><span class="note" id="mn"></span><button type="button" class="sm" data-mq="sub" disabled>Créer un sous-cercle avec elles</button><span class="m-to"><select id="mto" aria-label="Cercle auquel affecter la sélection"><option value="">Affecter à un cercle…</option>${CT().order.filter(x => x.id !== cid && (!x._o || x._w) && (x._o || 0) === (c._o || 0)).map(x => `<option value="${esc(x.id)}">${indent(CT(), x)}${esc(x.nom)}</option>`).join('')}<option value="_new">+ Nouveau cercle…</option></select><button type="button" class="sm" data-mq="to" disabled>Affecter</button></span><button type="button" class="sm ghost danger" data-mq="rm" disabled>Retirer du cercle</button></div>` : ''}
    <ul class="list members">${list.map(p => { const a = ageOf(p), v = via(p); return `<li>${edit ? `<input type="checkbox" name="msel" value="${esc(p.id)}" aria-label="Sélectionner ${esc(p.nom)}">` : ''}${avatar(p, 32)}<span class="mname"><b>${esc(p.nom)}</b>${p.nomNaissance ? ` <span class="note">${esc(birthNameText(p))}</span>` : ''}<br><span class="note">${[a != null ? (p.deces ? `† à ${a} ans` : `${a} ans`) : '', v.length ? `via ${v.map(esc).join(', ')}` : ''].filter(Boolean).join(' · ')}</span></span><span class="ltools"><button type="button" class="sm ghost" data-act="show" data-id="${esc(p.id)}">Voir</button>${!p._o || p._w ? `<button type="button" class="sm ghost" data-act="ep" data-id="${esc(p.id)}">Modifier</button>` : ''}</span></li>`; }).join('')}</ul>`
    : '<p class="empty">Personne dans ce cercle pour l\'instant.</p>'}`, null, 'Enregistrer', true);
  if (!edit) return;
  const sel = () => checked('msel');
  const upd = () => { const n = sel().length; fm.querySelector('#mn') && (fm.querySelector('#mn').textContent = n ? plural(n, 'sélectionnée', 'sélectionnées') : ''); for (const b of fm.querySelectorAll('[data-mq=sub],[data-mq=rm],[data-mq=to]')) b.disabled = !n; const all = fm.querySelector('#mall'); if (all) { all.checked = n > 0 && n === list.length; all.indeterminate = n > 0 && n < list.length; } };
  fm.querySelector('#mall')?.addEventListener('change', e => { for (const x of fm.querySelectorAll('[name=msel]')) x.checked = e.target.checked; upd(); });
  fm.querySelectorAll('[name=msel]').forEach(x => x.addEventListener('change', upd));
  fm.querySelectorAll('[data-mq]').forEach(b => b.addEventListener('click', () => {
    const P = pById();
    if (b.dataset.mq === 'add') openAddMembers(cid);
    else if (b.dataset.mq === 'to') {
      const ids = sel(), to = fm.querySelector('#mto').value; if (!ids.length || !to) return;
      if (to === '_new') return formCircle(null, ids, '', () => openMembers(cid, `Nouveau cercle créé avec ${plural(ids.length, 'personne', 'personnes')}.`));
      let k = 0; for (const id of ids) { const p = P.get(id); if (p && !p.cercles.includes(to)) { p.cercles.push(to); k++; } }
      commit(); openMembers(cid, `${plural(k, 'personne affectée', 'personnes affectées')} au cercle ${C.get(to)?.nom}${k < ids.length ? ` (${ids.length - k} en faisaient déjà partie)` : ''}.`);
    } else if (b.dataset.mq === 'rm') {
      const ids = sel(), viaSub = ids.filter(id => P.get(id).cercles.some(x => d.has(x) && x !== cid));
      ask(`Retirer <b>${plural(ids.length, 'personne', 'personnes')}</b> du cercle ${esc(c.nom)} ?${viaSub.length ? ` ${plural(viaSub.length, 'personne est aussi retirée', 'personnes sont aussi retirées')} de ses sous-cercles.` : ''} Les fiches restent.`, () => {
        for (const id of ids) { const p = P.get(id); p.cercles = p.cercles.filter(x => !d.has(x)); }
        commit(); setTimeout(() => openMembers(cid, `${plural(ids.length, 'personne retirée', 'personnes retirées')} du cercle.`));
      }, 'Retirer');
    } else if (b.dataset.mq === 'sub') {
      const ids = sel(); formCircle(null, ids, cid, () => openMembers(cid, 'Sous-cercle créé.'));
    }
  }));
}
/** Choisir des personnes à ajouter au cercle : tableau triable et filtrable (prénoms, nom, cercles), cases à cocher. */
const ADDSEL = new Set();
function openAddMembers(cid) {
  const T = CT(), C = cById(), c = C.get(cid); if (!c) return;
  ADDSEL.clear();
  const others = D.personnes.filter(p => !inCircle(T, p, cid) && (!p._o || p._w) && (p._o || 0) === (c._o || 0));
  modal(`<h3>Ajouter au cercle <i class="dot" style="background:${col(c.couleur)}"></i> ${esc(c.nom)}</h3>
    <p class="note" style="margin:-6px 0 10px">Cliquez un en-tête pour trier, tapez sous l'en-tête pour filtrer, puis cochez les personnes à ajouter. La case du haut coche toutes les lignes affichées.</p>
    <div id="mpick"></div>
    <div class="btns m-addbar"><button type="button" class="ghost" data-ma="back">Retour à la liste</button><button type="button" class="pri" data-ma="go" disabled>Ajouter</button></div>`, null, 'Enregistrer', true);
  const go = fm.querySelector('[data-ma=go]');
  const upd = () => { go.disabled = !ADDSEL.size; go.textContent = ADDSEL.size ? `Ajouter ${plural(ADDSEL.size, 'personne', 'personnes')}` : 'Ajouter'; };
  dataTable(fm.querySelector('#mpick'), [
    { label: 'Prénoms', get: p => p.prenoms, html: p => `<div class="namecell">${avatar(p, 28, C)}<b>${esc(p.prenoms)}</b></div>` },
    { label: 'Nom', get: p => p.nomFamille, text: p => `${p.nomFamille} ${p.nomNaissance}`, html: p => `<b>${esc(p.nomFamille)}</b>${p.nomNaissance ? ` <span class="note">${esc(birthNameText(p))}</span>` : ''}` },
    { label: 'Cercles', get: p => p.cercles.map(x => C.get(x)?.nom).filter(Boolean).join(', '), html: p => `<span class="note">${esc(p.cercles.map(x => C.get(x)?.nom).filter(Boolean).join(', '))}</span>` },
  ], others, { key: 'membres-ajout', sort: { i: 1, dir: 1 }, count: ['personne', 'personnes'], empty: 'Tout le monde fait déjà partie de ce cercle.', select: { set: ADDSEL, id: p => p.id, onChange: upd } });
  fm.querySelector('[data-ma=back]').onclick = () => openMembers(cid);
  go.onclick = () => {
    const P = pById(), ids = [...ADDSEL];
    for (const id of ids) { const p = P.get(id); if (p && !p.cercles.includes(cid)) p.cercles.push(cid); }
    commit(); openMembers(cid, `${plural(ids.length, 'personne ajoutée', 'personnes ajoutées')}.`);
  };
}
export { openMembers, renderCircles };
