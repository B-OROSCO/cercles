// Chemin entre deux personnes et impression (PDF) des fiches et de la chronologie.
import { dateLabel, byLinkCat, roleOf, firstName, ageOf, birthNameText } from '../model.js';
import { buildFamily, relatives, kin } from '../kinship.js';
import { pairKey } from '../review.js';
import { RS } from '../social.js';
import { personOptions, psortToggle } from '../psort.js';
import { shortestPath } from '../path.js';
import { setVisShown, VIS_IDS } from '../visibility.js';
import { view } from '../main.js';
import { $, CT, D, F, avatar, cById, closeM, dayText, esc, modal, pById, plural } from './core.js';
import { drawGraph, filters, setHLPATH, setSel } from './graphe.js';
import { CH, chronoItems, chronoText } from './evenements.js';

/* ---------- chemin entre deux personnes ---------- */
let LASTPATH = null;
function showPathInGraph() {
  if (!LASTPATH) return;
  setHLPATH({ ids: LASTPATH }); closeM();
  // Toutes les personnes du chemin doivent être visibles : on rouvre les cercles et les évènements.
  F.cer = new Set([...D.cercles.map(c => c.id), '_']); F.ev = null; F.from = F.to = ''; F.type = '';
  setVisShown(VIS_IDS); setSel(LASTPATH[0]);
  if (view !== 'graphe') location.hash = 'graphe'; else { filters(); drawGraph(); }
}
function openPath(a = '', b = '') {
  modal(`<h3>Chemin entre deux personnes</h3>
    <p class="note" style="margin:-6px 0 10px">Comment deux personnes sont reliées : par les liens enregistrés (famille, travail, amis) et, si vous le voulez, par les évènements partagés. Le chemin le plus court est proposé, en préférant les liens directs.</p>
    <p style="margin:0 0 8px">${psortToggle()}</p>
    <div class="two"><label class="f">De<select id="pa" class="psel"><option value="">Choisir…</option>${personOptions(D.personnes, a)}</select></label>
    <label class="f">À<select id="pb" class="psel"><option value="">Choisir…</option>${personOptions(D.personnes, b)}</select></label></div>
    <label class="ck"><input type="checkbox" id="pev" checked>Passer aussi par les évènements partagés</label>
    <div id="pres" style="margin-top:12px"></div>`, null, 'Fermer', true);
  const go = () => {
    const x = $('#pa').value, y = $('#pb').value, el = $('#pres'), Pm = pById();
    if (!x || !y) { el.innerHTML = '<p class="note">Choisissez deux personnes.</p>'; return; }
    if (x === y) { el.innerHTML = '<p class="note">C\'est la même personne.</p>'; return; }
    const steps = shortestPath(D, x, y, { evenements: $('#pev').checked }), nm = id => `<b>${esc(Pm.get(id)?.nom || '?')}</b>`;
    const k = kin(buildFamily(D), x, y);
    const head = k ? `<p class="path-kin">${nm(y)} est <b>${esc(k)}</b> de ${nm(x)}.</p>` : '';
    if (!steps) { el.innerHTML = head + `<p class="empty">Aucun chemin trouvé entre ${nm(x)} et ${nm(y)}${$('#pev').checked ? '' : ' par les seuls liens directs (essayez avec les évènements)'}.</p>`; return; }
    LASTPATH = [x, ...steps.map(s => s.to)];
    el.innerHTML = head + `<p><button type="button" class="sm" data-act="pathg">Voir le chemin dans le graphe</button></p><p class="note">${plural(steps.length, 'étape', 'étapes')}${steps.length > 1 ? ` · ${steps.length - 1} intermédiaire${steps.length > 2 ? 's' : ''}` : ''}</p><ol class="path">${steps.map(s => `<li>${s.lien
      ? `${nm(s.from)} <span class="path-r">est ${esc(roleOf(s.lien, s.from))}</span> ${nm(s.to)}${s.lien.libelle ? ` <span class="note">(${esc(s.lien.libelle)})</span>` : ''}`
      : `${nm(s.from)} <span class="path-r">a participé avec</span> ${nm(s.to)} à <button type="button" class="link" data-act="ee" data-id="${esc(s.ev.id)}">${esc(s.ev.titre)}</button>${s.ev.date ? ` <span class="note">(${esc(dayText(s.ev.date))})</span>` : ''}`}</li>`).join('')}</ol>`;
  };
  for (const id of ['pa', 'pb', 'pev']) $('#' + id).addEventListener('change', go);
  go();
}

/* ---------- impression (PDF) ---------- */
/** Imprime un contenu seul ; le navigateur propose « Enregistrer au format PDF ». */
function printPage(html, { title = 'Cercles', paysage = false, foot = true } = {}) {
  let el = $('#print'); if (!el) { el = document.createElement('div'); el.id = 'print'; document.body.append(el); }
  el.innerHTML = `<style>@page { size: A4 ${paysage ? 'landscape' : 'portrait'}; margin: 12mm; }</style>${html}${foot ? `<p class="print-foot">Imprimé le ${new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })} depuis Cercles</p>` : ''}`;
  document.body.classList.add('printing');
  const t = document.title; document.title = title;
  const done = () => { document.body.classList.remove('printing'); el.innerHTML = ''; document.title = t; removeEventListener('afterprint', done); };
  addEventListener('afterprint', done);
  setTimeout(() => window.print(), 50);
}
function printPerson(id) {
  const p = pById().get(id); if (!p) return;
  const Pm = pById(), C = cById(), K = buildFamily(D), rej = new Set(D.rejets);
  const fam = relatives(K, id).filter(r => !rej.has(pairKey(id, r.id)));
  const direct = D.liens.filter(l => l.a === id || l.b === id).map(l => ({ l, o: Pm.get(l.a === id ? l.b : l.a) })).filter(x => x.o);
  const evs = D.evenements.filter(e => e.participants.includes(id)).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const rows = [['Naissance', p.naissance && dayText(p.naissance) + (ageOf(p) != null && !p.deces ? ` (${ageOf(p)} ans)` : '')], ['Décès', p.deces && dayText(p.deces)],
    ...(p.dates || []).map(d => [dateLabel(d), dayText(d.date) + (d.avec && Pm.get(d.avec) ? ` avec ${Pm.get(d.avec).nom}` : '')]),
    ['Adresse', [p.voie, [p.cp, p.ville].filter(Boolean).join(' '), p.pays].filter(Boolean).join(', ')], ['Téléphone', p.tel], ['E-mail', p.email],
    ['Réseaux', (p.reseaux || []).map(x => `${RS.get(x.type)?.nom || ''} ${x.v}`).join(' · ')], ['Cercles', p.cercles.map(c => C.get(c)?.nom).filter(Boolean).join(', ')]].filter(([, v]) => v);
  const ul = items => `<ul>${items.join('')}</ul>`;
  printPage(`<article class="pfiche"><header>${avatar(p, 84, C)}<div><h1>${esc(p.nom)}</h1>${p.prenoms !== firstName(p.prenoms) || p.nomNaissance || p.surnom ? `<p>${[p.prenoms !== firstName(p.prenoms) && esc(p.prenoms), p.nomNaissance && esc(birthNameText(p)), p.surnom && `« ${esc(p.surnom)} »`].filter(Boolean).join(' · ')}</p>` : ''}</div></header>
    ${rows.length ? `<table>${rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table>` : ''}
    ${fam.length ? `<h2>Famille</h2>${ul(fam.map(r => `<li><b>${esc(Pm.get(r.id).nom)}</b> · ${esc(r.label)}</li>`))}` : ''}
    ${byLinkCat(direct.filter(x => !fam.some(r => r.id === x.o.id)), x => x.l.type).map(([c, l]) => `<h2>${esc(c.nom)}</h2>${ul(l.map(x => `<li><b>${esc(x.o.nom)}</b> · ${esc(firstName(p.prenoms) || p.nom)} est ${esc(roleOf(x.l, id))} ${esc(x.o.nom)}${x.l.libelle ? ` (${esc(x.l.libelle)})` : ''}</li>`))}`).join('')}
    ${evs.length ? `<h2>Évènements</h2>${ul(evs.map(e => `<li>${e.date ? `${esc(dayText(e.date))} · ` : ''}<b>${esc(e.titre)}</b>${e.lieu ? ` · ${esc(e.lieu)}` : ''}</li>`))}` : ''}
    ${p.note ? `<h2>Note</h2><p class="pnote">${esc(p.note)}</p>` : ''}</article>`, { title: `Fiche ${p.nom}` });
}
function printChrono() {
  const P = pById(), list = chronoItems(), who = id => `<b>${esc(P.get(id).nom)}</b>`;
  const years = new Map(); for (const it of CH.recent ? [...list].reverse() : list) { if (!years.has(it.annee)) years.set(it.annee, []); years.get(it.annee).push(it); }
  const quoi = [CH.cer && `cercle ${CT().order.find(c => c.id === CH.cer)?.nom || 'sans cercle'}`, CH.personne && P.get(CH.personne)?.nom].filter(Boolean).join(' · ');
  printPage(`<article class="pchrono"><h1>Chronologie${quoi ? ` · ${esc(quoi)}` : ''}</h1>${[...years].map(([y, its]) => `<section><h2>${y}</h2><ul>${its.map(it => `<li><span class="tl-d">${esc(dayText(it.date).replace(/ \d{4}$/, ''))}</span> ${chronoText(it, who, P)}</li>`).join('')}</ul></section>`).join('')}</article>`, { title: 'Chronologie' });
}

export { openPath, printChrono, printPage, printPerson, showPathInGraph };
