// Onglet Personnes : tableau, sélection multiple et actions en lot.
import { col, today, normPerson, normBirth, searchText, ageOf, birthNameText } from '../model.js';
import { dataTable } from '../table.js';
import { RESEAUX, RS, reseauURL, reseauText } from '../social.js';
import { casedNames } from '../quality.js';
import { VIS, visOf, visBadge } from '../visibility.js';
import { upcoming } from '../calendar.js';
import { deleteFiles } from '../files.js';
import { commit } from '../main.js';
import { $, CT, D, ask, avatar, birthText, cById, esc, fdate, fold, indent, pById, pairs, plural } from './core.js';
import { birthField, formCircle, formEvent } from './formulaires.js';
import { openAges } from './portraits.js';

/* ---------- tables ---------- */
/* ---------- sélection multiple de personnes ---------- */
const GENRE = { h: 'Homme', f: 'Femme' };
const SELP = new Set();
const BULK = [
  ['cer+', 'Ajouter au cercle'], ['cer-', 'Retirer du cercle'], ['ev+', 'Ajouter à l\'évènement'], ['ev-', 'Retirer de l\'évènement'],
  ['cernew', 'Créer un cercle avec elles'], ['evnew', 'Créer un évènement avec elles'], ['ages', 'Comparer par âge (portraits)'], ['genre', 'Définir le genre'], ['vis', 'Définir la visibilité'], ['del', 'Supprimer'],
];
let bulkAct = 'cer+', bulkMsg = '';
function renderBulk() {
  for (const id of [...SELP]) if (!D.personnes.some(p => p.id === id)) SELP.delete(id);
  const el = $('#pbulk'), n = SELP.size;
  el.hidden = !n && !bulkMsg;
  if (!n) { el.innerHTML = bulkMsg ? `<span class="ok">${esc(bulkMsg)}</span>` : ''; bulkMsg = ''; return; }
  const evs = [...D.evenements].sort((a, b) => b.date.localeCompare(a.date));
  const targets = bulkAct === 'cer+' || bulkAct === 'cer-' ? (T => T.order.map(c => [c.id, indent(T, c) + c.nom]))(CT()) : bulkAct.startsWith('ev') && bulkAct !== 'evnew' ? evs.map(e => [e.id, `${fdate(e.date)} · ${e.titre}`]) : bulkAct === 'genre' ? [['h', 'Homme'], ['f', 'Femme'], ['', 'Non précisé']] : bulkAct === 'vis' ? VIS.map(v => [v.id, v.nom]) : [];
  el.innerHTML = `<b>${plural(n, 'personne sélectionnée', 'personnes sélectionnées')}</b>
    <select id="bact" aria-label="Action">${BULK.map(([v, l]) => `<option value="${v}" ${v === bulkAct ? 'selected' : ''}>${l}</option>`).join('')}</select>
    ${targets.length ? `<select id="btarget" aria-label="Cible">${targets.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('')}</select>` : bulkAct === 'cer+' || bulkAct === 'cer-' || (bulkAct.startsWith('ev') && bulkAct !== 'evnew') ? '<span class="note">rien à choisir</span>' : ''}
    <button class="sm ${bulkAct === 'del' ? 'danger' : 'pri'}" id="bgo">Appliquer</button><button class="sm ghost" id="bnone">Tout désélectionner</button>
    ${bulkMsg ? `<span class="ok">${esc(bulkMsg)}</span>` : ''}`;
  bulkMsg = '';
  $('#bact').onchange = e => { bulkAct = e.target.value; renderBulk(); };
  $('#bnone').onclick = () => { SELP.clear(); renderPeople(); };
  $('#bgo').onclick = applyBulk;
}
function applyBulk() {
  const ids = [...SELP], t = $('#btarget')?.value, n = ids.length, who = plural(n, 'personne', 'personnes');
  if (bulkAct === 'del') return ask(`Supprimer <b>${who}</b> ? Elles seront retirées de tous les évènements et liens.`, () => {
    const s = new Set(ids), fids = D.personnes.filter(p => s.has(p.id)).flatMap(p => (p.portraits || []).map(x => x.id)); if (fids.length) deleteFiles(fids).catch(() => {}); D.personnes = D.personnes.filter(p => !s.has(p.id)); D.evenements.forEach(e => { e.participants = e.participants.filter(x => !s.has(x)); }); D.liens = D.liens.filter(l => !s.has(l.a) && !s.has(l.b));
    SELP.clear(); bulkMsg = `${who} supprimée${n > 1 ? 's' : ''}.`; commit();
  });
  if (bulkAct === 'evnew') return formEvent(null, null, ids);
  if (bulkAct === 'cernew') return formCircle(null, ids);
  if (bulkAct === 'ages') return openAges(ids, true);
  if (t === undefined) return;
  const P = pById(), C = cById(), E = D.evenements.find(e => e.id === t);
  let k = 0;
  if (bulkAct === 'cer+') { for (const id of ids) { const p = P.get(id); if (!p.cercles.includes(t)) { p.cercles.push(t); k++; } } bulkMsg = `${plural(k, 'personne ajoutée', 'personnes ajoutées')} au cercle ${C.get(t)?.nom}.`; }
  if (bulkAct === 'cer-') { for (const id of ids) { const p = P.get(id); if (p.cercles.includes(t)) { p.cercles = p.cercles.filter(c => c !== t); k++; } } bulkMsg = `${plural(k, 'personne retirée', 'personnes retirées')} du cercle ${C.get(t)?.nom}.`; }
  if (bulkAct === 'ev+' && E) { for (const id of ids) if (!E.participants.includes(id)) { E.participants.push(id); k++; } bulkMsg = `${plural(k, 'participant ajouté', 'participants ajoutés')} à « ${E.titre} ».`; }
  if (bulkAct === 'ev-' && E) { const s = new Set(ids); k = E.participants.filter(x => s.has(x)).length; E.participants = E.participants.filter(x => !s.has(x)); bulkMsg = `${plural(k, 'participant retiré', 'participants retirés')} de « ${E.titre} ».`; }
  if (bulkAct === 'genre') { for (const id of ids) { P.get(id).genre = t; k++; } bulkMsg = `Genre défini pour ${plural(k, 'personne', 'personnes')}.`; }
  if (bulkAct === 'vis') { for (const id of ids) { P.get(id).visibilite = t; k++; } bulkMsg = `Visibilité « ${VIS.find(v => v.id === t)?.nom} » pour ${plural(k, 'personne', 'personnes')}.`; }
  commit();
}

const rsBadges = p => (p.reseaux || []).length ? `<span class="rs">${p.reseaux.map(x => { const u = reseauURL(x), r = RS.get(x.type); return u ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer" title="${esc(r?.nom || '')} : ${esc(reseauText(x))}">${esc(r?.court || 'www')}</a>` : ''; }).join('')}</span>` : '';
/** Export CSV des personnes affichées, avec les mêmes colonnes que l'import (on peut le réimporter). */
function peopleCSV(list) {
  const P = pById(), C = cById(), nets = RESEAUX.filter(r => list.some(p => (p.reseaux || []).some(x => x.type === r.id)));
  const conj = id => D.liens.filter(l => l.type === 'conjoint' && (l.a === id || l.b === id)).map(l => P.get(l.a === id ? l.b : l.a)?.nom).filter(Boolean).join(' et ');
  const par = id => D.liens.filter(l => l.type === 'parent' && l.b === id).map(l => P.get(l.a)?.nom).filter(Boolean).join(' et ');
  const head = ['Genre', 'Prénom', 'Nom', 'Nom de naissance', 'Surnom', 'Date de naissance', 'Décès', 'Date de mariage', 'Conjoint', 'Parents', 'Voie', 'Code postal', 'Ville', 'Département', 'Région', 'Pays', 'Téléphone', 'E-mail', ...nets.map(r => r.nom), 'Groupes', 'Note'];
  const rows = list.map(p => [GENRE[p.genre] || '', p.prenoms, p.nomFamille, p.nomNaissance, p.surnom, birthField(p.naissance), birthField(p.deces), birthField((p.dates || []).find(d => d.type === 'mariage')?.date || ''), conj(p.id), par(p.id), p.voie, p.cp, p.ville, p.departement, p.region, p.pays, p.tel, p.email,
    ...nets.map(r => (p.reseaux || []).filter(x => x.type === r.id).map(reseauURL).join(' ')), p.cercles.map(c => C.get(c)?.nom).filter(Boolean).join(', '), p.note]);
  const q = v => { v = String(v ?? ''); return /[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; };
  const blob = new Blob(['\ufeff' + [head, ...rows].map(r => r.map(q).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `personnes-${today()}.csv` });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
/** Modification en ligne d'un champ de fiche depuis un tableau (double-clic sur la cellule). */
const canEdit = x => !x._o || x._w;
const pEdit = (k, type = 'text', options) => ({ type, options, can: canEdit, value: p => p[k] || '', set: (p, v) => {
  const q = normPerson({ ...p, [k]: v, ...(['ville', 'cp', 'pays'].includes(k) ? { departement: '', region: '' } : {}) });
  Object.assign(p, q, casedNames(q));
} });
const eEdit = (k, type = 'text', options) => ({ type, options, can: canEdit, value: e => e[k] || '', set: (e, v) => { if (k === 'date' && !v) return; e[k] = String(v).trim(); } });
function renderPeople() {
  const C = cById(), q = $('#qp').value.trim().toLowerCase(), pm = pairs(D.evenements, () => true), cnt = new Map(), ev = new Map();
  for (const v of pm.values()) { cnt.set(v.a, (cnt.get(v.a) || 0) + 1); cnt.set(v.b, (cnt.get(v.b) || 0) + 1); }
  for (const e of D.evenements) for (const p of new Set(e.participants)) ev.set(p, (ev.get(p) || 0) + 1);
  // Anniversaires des 30 prochains jours.
  const soon = upcoming(D.personnes, new Date(), 30);
  $('#bday').innerHTML = soon.length ? `<p class="note bday-hint">🎈 ${plural(soon.length, 'anniversaire', 'anniversaires')} dans les 30 prochains jours${soon[0].jours === 0 ? ', dont aujourd\'hui' : ''}. <a href="#anniversaires">Voir les anniversaires</a></p>` : '';
  const rows = D.personnes.filter(p => !q || fold(searchText(p) + ' ' + [p.email, p.tel, p.adresse, p.note].join(' ')).includes(fold(q)));
  const cerNames = p => p.cercles.filter(c => C.has(c)).map(c => C.get(c).nom);
  const bAge = p => ageOf(p);
  dataTable($('#tp'), [
    { label: 'Photo', before: 'Nom', nosort: true, nofilter: true, w: 64, cls: 'ph', get: p => (p.photo ? 1 : 0), html: p => avatar(p, 40, C) },
    { label: 'Nom', get: p => p.nomFamille, text: p => `${p.nomFamille} ${p.nomNaissance}`, html: p => `<div class="namecell"><div><button type="button" class="link pname" data-act="ep" data-id="${esc(p.id)}" title="Ouvrir la fiche"><b>${esc(p.nomFamille.toUpperCase() || p.nom)}</b></button>${p.deces ? ' <span class="note" title="décédé·e">†</span>' : ''}${p.nomNaissance ? `<br><span class="note" style="white-space:nowrap">${esc(birthNameText(p))}</span>` : ''}</div></div>` },
    { label: 'Prénoms', edit: pEdit('prenoms'), get: p => p.prenoms, html: p => `<b>${esc(p.prenoms)}</b>` },
    { label: 'Genre', edit: pEdit('genre', 'select', [['', 'Non précisé'], ['h', 'Homme'], ['f', 'Femme']]), choices: true, emptyLabel: 'Non précisé', get: p => GENRE[p.genre] || '', html: p => (p.genre ? `<span class="note">${GENRE[p.genre]}</span>` : '') },
    { label: 'Visibilité', choices: true, w: 70, get: p => VIS.find(v => v.id === visOf(p)).nom, html: p => visBadge(p.visibilite, false, !p._o || p._w ? p.id : null) },
    { label: 'Surnom', edit: pEdit('surnom'), hide: true, get: p => p.surnom, cls: 'nw', html: p => (p.surnom ? `« ${esc(p.surnom)} »` : '') },
    { label: 'Cercles', get: p => cerNames(p).join(', '), html: p => `<div class="chips">${p.cercles.filter(c => C.has(c)).map(c => `<span class="chip"><i class="dot" style="background:${col(C.get(c).couleur)}"></i>${esc(C.get(c).nom)}</span>`).join('')}</div>` },
    { label: 'Naissance', range: 'date', get: p => { const b = normBirth(p.naissance); return b.startsWith('--') ? '9999' + b.slice(1) : b; }, cls: 'd', text: p => `${birthField(p.naissance)} ${birthText(p.naissance)}`, html: p => `<span class="note">${esc(birthField(p.naissance))}</span>` },
    ...(D.personnes.some(p => p.deces) ? [{ label: 'Décès', range: 'date', get: p => normBirth(p.deces), cls: 'd', text: p => `${birthField(p.deces)} ${p.deces ? 'décédé décédée †' : ''}`, html: p => (p.deces ? `<span class="note">† ${esc(birthField(p.deces))}</span>` : '') }] : []),
    { label: 'Âge', num: true, range: true, cls: 'n', get: p => bAge(p) ?? '', html: p => { const a = bAge(p); return a == null ? '' : p.deces ? `<span class="note" title="âge au décès">${a}</span>` : String(a); } },
    { label: 'Ville', edit: pEdit('ville'), get: p => p.ville, html: p => `<span class="note">${esc(p.ville)}</span>` },
    { label: 'Code postal', edit: pEdit('cp'), hide: true, cls: 'nw', get: p => p.cp, html: p => `<span class="note">${esc(p.cp)}</span>` },
    { label: 'Département', hide: true, choices: true, emptyLabel: 'Non renseigné', get: p => p.departement, html: p => `<span class="note">${esc(p.departement)}</span>` },
    { label: 'Région', hide: true, choices: true, emptyLabel: 'Non renseignée', get: p => p.region, html: p => `<span class="note">${esc(p.region)}</span>` },
    { label: 'Pays', edit: pEdit('pays'), hide: true, choices: true, emptyLabel: 'Non renseigné', get: p => p.pays, html: p => `<span class="note">${esc(p.pays)}</span>` },
    { label: 'Contact', get: p => [p.email, p.tel, ...(p.reseaux || []).map(x => `${RS.get(x.type)?.nom} ${x.v}`)].filter(Boolean).join(' '), html: p => `<span class="note">${[p.email && `<a href="mailto:${esc(p.email)}">${esc(p.email)}</a>`, p.tel && `<a href="tel:${esc(p.tel.replace(/[^\d+]/g, ''))}" style="white-space:nowrap">${esc(p.tel)}</a>`].filter(Boolean).join('<br>')}</span>${rsBadges(p)}` },
    { label: 'Réseaux', hide: true, choices: true, emptyLabel: 'Aucun', get: p => (p.reseaux || []).map(x => RS.get(x.type)?.nom).filter(Boolean).join(', '), html: p => rsBadges(p) },
    { label: 'Voie', edit: pEdit('voie'), hide: true, get: p => p.voie, html: p => `<span class="note">${esc(p.voie)}</span>` },
    { label: 'Évènements', num: true, cls: 'n', get: p => ev.get(p.id) || 0 },
    { label: 'Portraits', num: true, range: true, cls: 'n', w: 90, get: p => (p.portraits || []).length, html: p => { const n = (p.portraits || []).length; return n ? `<button type="button" class="link" data-por="ages" data-id="${esc(p.id)}" title="Comparer par âge">${n}</button>` : !p._o || p._w ? `<button type="button" class="sm ghost" data-por="edit" data-id="${esc(p.id)}" title="Ajouter des portraits" aria-label="Ajouter des portraits de ${esc(p.nom)}">＋</button>` : ''; } },
    { label: 'Croisées', hide: true, num: true, cls: 'n', get: p => cnt.get(p.id) || 0 },
  ], rows, { onEdit: () => commit(), key: D.personnes.some(p => p.deces) ? 'personnes' : 'personnes-sd', sort: { i: 0, dir: 1 }, columns: true, count: ['personne', 'personnes'], csv: peopleCSV, select: { set: SELP, id: p => p.id, onChange: renderBulk }, empty: q ? 'Aucun résultat.' : 'Aucune personne pour l\'instant. Ajoutez vos proches, ou importez vos contacts depuis l\'onglet <a href="#donnees">Données</a>.',
    actions: p => `<span class="pact"><button class="sm" data-act="ep" data-id="${esc(p.id)}">Modifier</button><button class="sm ghost" data-act="show" data-id="${esc(p.id)}" title="Voir dans le graphe">Graphe</button><button class="sm ghost danger" data-act="dp" data-id="${esc(p.id)}" title="Supprimer ${esc(p.nom)}" aria-label="Supprimer ${esc(p.nom)}">✕</button></span>` });
  renderBulk();
}
function setBulkMsg(v) { bulkMsg = v; }
export { SELP, eEdit, renderPeople, setBulkMsg };
