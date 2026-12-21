// Fiche latérale : personne ou évènement choisi, pièces jointes, photos, parentés déduites à vérifier.
import { uid, col, dateLabel, byLinkCat, ET, roleOf, firstName, ageOf, birthNameText } from '../model.js';
import { fileURL, isImage, isViewable, fmtSize } from '../files.js';
import { buildFamily, relatives } from '../kinship.js';
import { deducedPairs, confirmLink, pairKey } from '../review.js';
import { RS, reseauURL, reseauText } from '../social.js';
import { visBadge, nextVis } from '../visibility.js';
import { commit } from '../main.js';
import { $, CT, D, F, avatar, birthText, cById, dayText, esc, fdate, fm, modal, ov, pById, plural } from './core.js';
import { HLPATH, V, linkPanel, sel, selL } from './graphe.js';
import { evIcon } from './evenements.js';
import { formLink } from './formulaires.js';
import { acctBtn, moiId, sharedBy } from './compte.js';
import { portraitsBox } from './portraits.js';

/* ---------- pièces jointes : affichage ---------- */
/* ---------- parentés déduites : confirmer, ajuster, rejeter ---------- */
/** Libellé saisi sur une relation « autre famille » enregistrée entre a et b (prioritaire sur la déduction). */
const savedLabel = (a, b) => D.liens.find(l => l.type === 'famille' && l.libelle && ((l.a === a && l.b === b) || (l.a === b && l.b === a)))?.libelle || '';
const isDirect = (a, b) => D.liens.some(l => (l.a === a && l.b === b) || (l.a === b && l.b === a));
/** Boutons pour « b est <label> de a ». */
const kinTools = (a, b, label) => `<span class="ltools"><button type="button" class="sm ghost ok" data-kin="conf" data-a="${esc(a)}" data-b="${esc(b)}" data-l="${esc(label)}" title="Enregistrer cette parenté comme relation">Confirmer</button><button type="button" class="sm ghost" data-kin="adj" data-a="${esc(a)}" data-b="${esc(b)}" data-l="${esc(label)}" title="Corriger le type ou le libellé avant d'enregistrer">Ajuster</button><button type="button" class="sm ghost danger" data-kin="rej" data-a="${esc(a)}" data-b="${esc(b)}" title="Cette déduction est fausse : ne plus la proposer">Rejeter</button></span>`;
function addLink(x) { D.liens.push({ id: uid(), a: x.a, b: x.b, type: x.type, libelle: x.libelle || '' }); }
document.addEventListener('click', e => {
  const k = e.target.closest('[data-kin]'); if (!k) return;
  const { a, b, l } = k.dataset, review = fm.dataset.review === '1' && !ov.hidden;
  if (k.dataset.kin === 'conf') { addLink(confirmLink(a, b, l)); commit(); }
  else if (k.dataset.kin === 'rej') { D.rejets = [...new Set([...D.rejets, pairKey(a, b)])]; commit(); }
  else if (k.dataset.kin === 'adj') { fm.dataset.review = ''; formLink(null, null, confirmLink(a, b, l)); return; }
  else if (k.dataset.kin === 'all') { for (const x of deducedPairs(D)) addLink(confirmLink(x.a, x.b, x.label)); commit(); }
  else if (k.dataset.kin === 'unrej') { D.rejets = []; commit(); }
  if (review) openReview();
});
/** Revue de toutes les parentés déduites. */
function openReview() {
  const Pm = pById(), list = deducedPairs(D), nm = id => esc(Pm.get(id)?.nom || '?');
  modal(`<h3>Parentés déduites à vérifier</h3>
    <p class="note" style="margin:-6px 0 12px">Confirmer enregistre la parenté comme relation. Ajuster permet d'en corriger le type ou le libellé. Rejeter la retire si la déduction est fausse. Sont proposés la ligne directe (parents, enfants, grands-parents…) et, en latéral, deux rangs au plus : frères et sœurs, oncles et tantes, neveux et nièces, cousins germains, conjoints, beaux-parents, beaux-frères et belles-sœurs. Grands-oncles, petits-neveux et cousins plus éloignés ne sont pas proposés.</p>
    ${list.length ? `<div class="btns" style="margin:0 0 10px"><button type="button" class="sm" data-kin="all">Tout confirmer (${list.length})</button></div>
    <ul class="list review">${list.map(x => `<li><span><b>${nm(x.b)}</b> est <b>${esc(x.label)}</b> de <b>${nm(x.a)}</b></span>${kinTools(x.a, x.b, x.label)}</li>`).join('')}</ul>`
    : '<p class="empty">Aucune parenté déduite à vérifier.</p>'}
    ${D.rejets.length ? `<p class="note" style="margin-top:12px">${plural(D.rejets.length, 'parenté rejetée', 'parentés rejetées')}. <button type="button" class="sm ghost" data-kin="unrej">Les proposer à nouveau</button></p>` : ''}`, null, 'Enregistrer', true);
  fm.dataset.review = '1';
}

/** Petits boutons Modifier / Supprimer d'une relation, dans une fiche. */
const linkTools = l => `<span class="ltools"><button type="button" class="sm ghost" data-act="el" data-id="${esc(l.id)}">Modifier</button><button type="button" class="sm ghost danger" data-act="dl" data-id="${esc(l.id)}" aria-label="Supprimer cette relation">Supprimer</button></span>`;
/** Famille déduite des liens de parenté (père, cousine, beau-frère…). */
function famBox(p) {
  const Pm = pById(), rej = new Set(D.rejets), fam = relatives(buildFamily(D), p.id).filter(r => !rej.has(pairKey(p.id, r.id)));
  if (!fam.length) return '';
  return `<div class="box"><h3>Famille</h3><ul class="list">${fam.map(r => { const o = Pm.get(r.id); return `<li><button class="link" data-act="show" data-id="${esc(o.id)}">${esc(o.nom)}</button><small>${esc(savedLabel(p.id, o.id) || r.label)}${isDirect(p.id, o.id) ? ' · <span class="ok">✓ enregistré</span>' : ' · <i>déduit</i>'}</small>${isDirect(p.id, o.id) ? '' : kinTools(p.id, o.id, r.label)}</li>`; }).join('')}</ul>
    <p class="note" style="margin-top:8px">Déduit des liens parent / enfant, frère / sœur et conjoints. Précisez le genre de chacun pour lire « père » ou « mère ».</p></div>`;
}
/** Photos des évènements auxquels la personne a participé, en diaporama. */
function photosBox(p) {
  const evs = D.evenements.filter(e => e.participants.includes(p.id)).sort((a, b) => b.date.localeCompare(a.date));
  const ph = evs.flatMap(e => e.fichiers.filter(isImage).map(f => ({ f, e })));
  if (!ph.length) return '';
  return `<div class="box"><h3>Photos (${ph.length})</h3><div class="gallery">${ph.slice(0, 12).map((x, i) => `<a data-fid="${esc(x.f.id)}" data-slide="${i}" data-cap="${esc(`${x.e.titre} · ${fdate(x.e.date)}`)}" title="${esc(x.e.titre)}"><img alt="${esc(x.f.nom)}"></a>`).join('')}</div>
    ${ph.length > 12 ? `<p class="note">et ${ph.length - 12} autres dans le diaporama</p>` : ''}<button type="button" class="sm" data-slide="0">▶ Diaporama</button>
    <div hidden class="slide-src">${ph.slice(12).map((x, i) => `<a data-fid="${esc(x.f.id)}" data-slide="${i + 12}" data-cap="${esc(`${x.e.titre} · ${fdate(x.e.date)}`)}"><img alt=""></a>`).join('')}</div></div>`;
}
/** Diaporama plein écran : ‹ › ou flèches du clavier, Échap pour fermer. */
function openSlides(box, start) {
  const items = [...box.querySelectorAll('a[data-slide]')].sort((a, b) => a.dataset.slide - b.dataset.slide).filter(a => a.href);
  if (!items.length) return;
  let i = Math.max(0, Math.min(items.length - 1, start));
  const ov2 = document.createElement('div'); ov2.className = 'slides'; ov2.setAttribute('role', 'dialog'); ov2.setAttribute('aria-label', 'Diaporama');
  ov2.innerHTML = '<button type="button" class="sl-x" aria-label="Fermer">✕</button><button type="button" class="sl-p" aria-label="Photo précédente">‹</button><figure><img alt=""><figcaption></figcaption></figure><button type="button" class="sl-n" aria-label="Photo suivante">›</button>';
  document.body.append(ov2);
  const show = () => { const a = items[i]; ov2.querySelector('img').src = a.href; ov2.querySelector('figcaption').textContent = `${a.dataset.cap} · ${i + 1} / ${items.length}`; };
  const close = () => { ov2.remove(); removeEventListener('keydown', key, true); };
  const key = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } else if (e.key === 'ArrowRight') { i = (i + 1) % items.length; show(); } else if (e.key === 'ArrowLeft') { i = (i - 1 + items.length) % items.length; show(); } };
  ov2.addEventListener('click', e => {
    if (e.target.closest('.sl-x') || e.target === ov2) close();
    else if (e.target.closest('.sl-n')) { i = (i + 1) % items.length; show(); }
    else if (e.target.closest('.sl-p')) { i = (i - 1 + items.length) % items.length; show(); }
  });
  addEventListener('keydown', key, true); show(); ov2.querySelector('.sl-n').focus();
}
document.addEventListener('click', e => { const s = e.target.closest('[data-slide]'); if (!s) return; e.preventDefault(); openSlides(s.closest('.box'), +s.dataset.slide); });
function filesBox(e) {
  if (!e.fichiers.length) return '';
  const imgs = e.fichiers.filter(isImage), docs = e.fichiers.filter(f => !isImage(f));
  return `<div class="box"><h3>Images et documents</h3>
    ${imgs.length ? `<div class="gallery">${imgs.map(f => `<a data-fid="${esc(f.id)}" data-view title="${esc(f.nom)}" target="_blank" rel="noopener"><img alt="${esc(f.nom)}"></a>`).join('')}</div>` : ''}
    ${docs.length ? `<ul class="list">${docs.map(f => `<li><a class="link" data-fid="${esc(f.id)}" ${isViewable(f) ? 'data-view target="_blank" rel="noopener"' : `download="${esc(f.nom)}"`}>${esc(f.nom)}</a><small>${fmtSize(f.taille)}${isViewable(f) ? '' : ' · téléchargement'}</small></li>`).join('')}</ul>` : ''}</div>`;
}
/** Remplit les liens et vignettes une fois les fichiers lus dans IndexedDB. */
async function hydrateFiles(rootEl) {
  for (const a of rootEl.querySelectorAll('[data-fid]')) {
    const u = await fileURL(a.dataset.fid).catch(() => '');
    if (!u) { a.replaceWith(Object.assign(document.createElement('span'), { className: 'note', textContent: 'Fichier absent de ce navigateur' })); continue; }
    a.href = u; const img = a.querySelector('img'); if (img) img.src = u;
  }
}

// Voisins dans le graphe affiché : index fait une fois par dessin (la fiche « ponts » le demande pour chaque personne).
function neigh(id) {
  if (!V.adj) { V.adj = new Map(); const add = (a, n, l) => { if (!V.adj.has(a)) V.adj.set(a, []); V.adj.get(a).push({ n, l }); }; for (const l of V.links) { add(l.source.id, l.target, l); if (l.target.id !== l.source.id) add(l.target.id, l.source, l); } }
  return V.adj.get(id) || [];
}
function factsHTML(p) {
  const rows = [];
  const b = birthText(p.naissance, p.deces); if (b) rows.push(['Naissance', esc(b)]);
  if (p.deces) { const a = ageOf(p); rows.push(['Décès', esc(`${dayText(p.deces)}${a != null ? ` (à ${a} ans)` : ''}`)]); }
  const Pm = pById();
  for (const d of p.dates || []) { const o = d.avec && Pm.get(d.avec); rows.push([esc(dateLabel(d)), `${esc(dayText(d.date))}${o ? ` · avec <button class="link" data-act="show" data-id="${esc(o.id)}">${esc(o.nom)}</button>` : ''}`]); }
  if (p.email) rows.push(['E-mail', `<a href="mailto:${esc(p.email)}">${esc(p.email)}</a>`]);
  if (p.tel) rows.push(['Téléphone', `<a href="tel:${esc(p.tel.replace(/[^\d+]/g, ''))}">${esc(p.tel)}</a>`]);
  for (const x of p.reseaux || []) { const u = reseauURL(x); rows.push([esc(RS.get(x.type)?.nom || 'Site'), u ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(reseauText(x))}</a>` : esc(x.v)]); }
  if (p.adresse) rows.push(['Adresse', esc(p.adresse)]);
  return rows.length ? `<dl class="facts">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>` : '';
}
/**
 * Cercles d'une fiche, regroupés sous leur cercle de plus haut niveau : les sous-cercles sont repliés
 * derrière le cercle parent (« Famille ▸ 2 ») et se déplient d'un clic.
 */
function nestedChips(p, chip) {
  const T = CT(), C = cById(), groups = new Map();
  for (const c of p.cercles.filter(x => C.has(x))) { const r = [c, ...T.anc(c)].pop(); if (!groups.has(r)) groups.set(r, new Set()); groups.get(r).add(c); }
  const rank = new Map(T.order.map((c, i) => [c.id, i]));
  return [...groups].sort(([a], [b]) => rank.get(a) - rank.get(b)).map(([r, cs]) => {
    const sub = [...cs].filter(c => c !== r).sort((a, b) => rank.get(a) - rank.get(b));
    if (!sub.length) return chip(r);
    return `${chip(r)}<button type="button" class="cn-n" data-cnest="${sub.length}" aria-expanded="false" title="Afficher les sous-cercles de ${esc(C.get(r).nom)}">▸ ${sub.length}</button><span class="cn-sub" hidden>${sub.map(c => `<span class="cn-item">${T.anc(c).slice(0, -1).reverse().map(a => `<span class="cn-path">${esc(C.get(a).nom)} ›</span>`).join('')}${chip(c)}</span>`).join('')}</span>`;
  }).join('');
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-cnest]'); if (!b) return;
  const sub = b.nextElementSibling, open = sub.hidden; sub.hidden = !open;
  b.setAttribute('aria-expanded', String(open)); b.textContent = `${open ? '▾' : '▸'} ${b.dataset.cnest}`;
});
let panelKey = '';
function panel() {
  panelInner();
  // Nouvelle fiche : elle s'affiche depuis le haut.
  const key = selL ? 'lien' : sel || ''; if (key !== panelKey) { panelKey = key; $('#panel').scrollTop = 0; }
  if (V && sel && V.byId.get(sel)?.ghost) $('#panel').querySelector('.who')?.insertAdjacentHTML('afterend', '<p class="note ghostnote">Hors des critères d\'affichage (cercles, liens ou visibilité) : cette personne est montrée en grisé dans le graphe.</p>');
  if (HLPATH && V) {
    const Pm = pById();
    $('#panel').insertAdjacentHTML('afterbegin', `<div class="box pathbox"><h3>Chemin affiché</h3><p class="note" style="margin:0 0 8px">${HLPATH.ids.map(id => esc(Pm.get(id)?.nom || '?')).join(' → ')}</p><button type="button" class="sm" data-act="pathx">Effacer le chemin</button></div>`);
  }
}
function panelInner() {
  const P = $('#panel'); if (!V) { P.innerHTML = ''; return; }
  if (selL) { P.innerHTML = linkPanel(selL); return; }
  const C = V.C, chip = id => (C.has(id) ? `<span class="chip"><i class="dot" style="background:${col(C.get(id).couleur)}"></i>${esc(C.get(id).nom)}</span>` : '');
  const n = sel && V.byId.get(sel);
  if (n && n.k === 'p') {
    const p = n.ref, nb = neigh(n.id);
    const co = nb.filter(x => x.l.t === 'co').sort((a, b) => b.l.w - a.l.w), pe = nb.filter(x => x.l.t === 'pe');
    // Les liens directs viennent des données (et pas du graphe filtré) : la fiche les montre tous.
    const Pm = pById();
    const rel = D.liens.filter(l => l.a === p.id || l.b === p.id).map(l => ({ l, o: Pm.get(l.a === p.id ? l.b : l.a) })).filter(x => x.o);
    const evs = V.evs.filter(e => e.participants.includes(p.id));
    P.innerHTML = `<div class="box"><div class="who">${avatar(p, 64, C)}<div><h2>${esc(p.nom)}${p.deces ? ' <span class="note">†</span>' : ''}${p.id === moiId() ? ' <span class="moi">vous</span>' : ''} ${visBadge(p.visibilite, false, !p._o || p._w ? p.id : null)}</h2>${p._o ? `<p class="note" style="margin:-2px 0 6px">${esc(sharedBy(p))}</p>` : ''}${p.surnom || p.prenoms !== firstName(p.prenoms) || p.nomNaissance ? `<p class="note" style="margin:-2px 0 6px">${[p.surnom && `« ${esc(p.surnom)} »`, p.prenoms !== firstName(p.prenoms) && `${esc(p.prenoms)} ${esc(p.nomFamille.toUpperCase())}`, p.nomNaissance && esc(birthNameText(p))].filter(Boolean).join(' · ')}</p>` : ''}<div class="chips">${nestedChips(p, chip) || '<span class="note">Aucun cercle</span>'}</div></div></div>
      ${factsHTML(p)}${p.note ? `<p class="note" style="margin-top:10px;white-space:pre-line">${esc(p.note)}</p>` : ''}
      <p class="note" style="margin-top:10px">${plural(evs.length, 'évènement', 'évènements')} sur la période · ${plural(co.length, 'personne croisée', 'personnes croisées')}</p>
      <div class="btns"><button class="sm" data-act="ep" data-id="${esc(p.id)}">Modifier</button><button class="sm" data-act="nl" data-id="${esc(p.id)}">Ajouter un lien</button><button class="sm" data-act="path" data-id="${esc(p.id)}">Chemin vers…</button><button class="sm" data-act="pprint" data-id="${esc(p.id)}">Imprimer / PDF</button><button class="sm" data-chp="${esc(p.id)}">Chronologie</button><button class="sm" data-rtree="${esc(p.id)}">Arbre</button>${acctBtn(p)}<button class="sm ghost danger" data-act="dp" data-id="${esc(p.id)}">Supprimer</button><button class="sm ghost" data-act="unsel">Fermer</button></div></div>
      ${portraitsBox(p)}${photosBox(p)}${famBox(p)}
      ${byLinkCat(rel, x => x.l.type).map(([c, l]) => `<div class="box"><h3>${c.nom}</h3><ul class="list">${l.map(x => `<li><button class="link" data-act="show" data-id="${esc(x.o.id)}">${esc(x.o.nom)}</button><small>${esc(p.nom.split(' ')[0])} est ${esc(roleOf(x.l, p.id))} ${esc(x.o.nom.split(' ')[0])}${x.l.libelle ? ` · ${esc(x.l.libelle)}` : ''}</small>${linkTools(x.l)}</li>`).join('')}</ul></div>`).join('')}
      ${co.length ? `<div class="box"><h3>Connexions par évènements</h3><ul class="list">${co.map(x => `<li><button class="link" data-act="sel" data-id="${esc(x.n.id)}">${esc(x.n.label)}</button><small>${plural(x.l.w, 'évènement', 'évènements')} : ${x.l.evs.map(e => esc(e.titre)).join(', ')}</small></li>`).join('')}</ul></div>` : ''}
      ${pe.length ? `<div class="box"><h3>Évènements</h3><ul class="list">${pe.map(x => `<li><button class="link" data-act="sel" data-id="${esc(x.n.id)}">${esc(x.n.label)}</button><small>${fdate(x.n.ref.date)}</small></li>`).join('')}</ul></div>` : ''}`;
    hydrateFiles(P);
    return;
  }
  if (n && n.k === 'e') {
    const e = n.ref, pp = neigh(n.id).filter(x => x.l.t === 'pe');
    P.innerHTML = `<div class="box"><h2>${esc(e.titre)}</h2><p class="note">${evIcon(e)} ${esc(ET.get(e.type)?.nom || '')} · ${fdate(e.date)}${e.lieu ? ' · ' + esc(e.lieu) : ''}</p><div class="chips" style="margin-top:8px">${chip(e.cercle)}</div>
      <div class="btns"><button class="sm" data-act="ee" data-id="${esc(e.id)}">Modifier</button><button class="sm ghost danger" data-act="de" data-id="${esc(e.id)}">Supprimer</button><button class="sm ghost" data-act="unsel">Fermer</button></div></div>
      ${filesBox(e)}
      <div class="box"><h3>${plural(pp.length, 'participant', 'participants')}</h3><ul class="list">${pp.map(x => `<li><button class="link" data-act="sel" data-id="${esc(x.n.id)}">${esc(x.n.label)}</button></li>`).join('')}</ul></div>`;
    hydrateFiles(P);
    return;
  }
  const ppl = V.nodes.filter(x => x.k === 'p');
  const top = [...ppl].sort((a, b) => b.score - a.score).slice(0, 5).filter(x => x.score > 0), mx = top[0]?.score || 1;
  const pid = new Map(ppl.map(x => [x.id, x.ref]));
  const bridges = ppl.map(x => { const s = new Set(); for (const o of neigh(x.id)) if (o.n.k === 'p') for (const c of pid.get(o.n.id).cercles) if (C.has(c) && F.cer.has(c)) s.add(c); for (const c of x.ref.cercles) if (C.has(c) && F.cer.has(c)) s.add(c); return { x, s }; }).filter(b => b.s.size >= 3).sort((a, b) => b.s.size - a.s.size || b.x.score - a.x.score).slice(0, 4);
  const nco = V.links.filter(l => l.t === 'co').length;
  P.innerHTML = `<div class="box"><h3>Vue actuelle</h3><p style="margin:0">${plural(ppl.length, 'personne', 'personnes')} · ${plural(V.evs.length, 'évènement', 'évènements')}${F.mode === 'p' ? ` · ${plural(nco, 'connexion', 'connexions')}` : ''}</p>
      <div class="chips" style="margin-top:10px">${D.cercles.filter(c => F.cer.has(c.id)).map(c => chip(c.id)).join('')}</div></div>
    ${top.length ? `<div class="box"><h3>Les plus connectés</h3><ul class="list">${top.map(t => `<li><button class="link" data-act="sel" data-id="${esc(t.id)}">${esc(t.label)}</button><div class="meter"><i style="width:${Math.round(t.score / mx * 100)}%"></i></div></li>`).join('')}</ul><p class="note" style="margin-top:8px">Score = évènements partagés cumulés + liens directs.</p></div>` : ''}
    ${bridges.length ? `<div class="box"><h3>Passerelles entre cercles</h3><ul class="list">${bridges.map(b => `<li><button class="link" data-act="sel" data-id="${esc(b.x.id)}">${esc(b.x.label)}</button><small>relie ${b.s.size} cercles</small></li>`).join('')}</ul></div>` : ''}
    <p class="note">Cliquez une personne ou un évènement dans le graphe pour afficher sa fiche.</p>`;
}

// Pastille de visibilité de la fiche : un clic fait standard → haute → basse → standard.
document.addEventListener('click', e => {
  const b = e.target.closest('[data-viscyc]'); if (!b) return;
  const p = D.personnes.find(x => x.id === b.dataset.viscyc); if (!p || (p._o && !p._w)) return;
  p.visibilite = nextVis(p.visibilite); commit();
  document.querySelector(`[data-viscyc="${CSS.escape(p.id)}"]`)?.focus();
});

export { addLink, filesBox, hydrateFiles, isDirect, kinTools, linkTools, openReview, panel };
