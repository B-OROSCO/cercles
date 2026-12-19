// Formulaires : personne, évènement, cercle, lien ; photos et couples.
import { uid, col, today, normPerson, DATE_TYPES, DT, dateLabel, normDates, inCircle, LT, linkTypeOptions, guessEventType, normBirth, searchText, displayName } from '../model.js';
import { putFile, deleteFiles, fileURL, forgetURL, persist, isImage, fmtSize, MAX_SIZE } from '../files.js';
import { RESEAUX, normReseaux, guessReseau } from '../social.js';
import { normAddress, regionOfCP, isFrance, deptName, deptOfCP } from '../geo.js';
import { casedNames } from '../quality.js';
import { psort, setPsort, personOptions, psortToggle } from '../psort.js';
import { visPicker } from '../visibility.js';
import { syncUnions } from '../unions.js';
import { commit, view } from '../main.js';
import { $, CT, D, F, avatar, cById, checked, circleBoxes, circleOptions, delBtn, esc, fm, fold, indent, modal, pById, plural } from './core.js';
import { V, focusNode, sel, setSel } from './graphe.js';
import { addLink, panel } from './fiche.js';
import { SELP, setBulkMsg } from './personnes.js';
import { typeOptions } from './evenements.js';

/**
 * Une date de mariage ou de PACS « avec » quelqu'un crée la relation de conjoints,
 * et toute date de couple (mariage, PACS, fiançailles, divorce) ajoutée, changée ou retirée
 * est reportée sur la fiche du conjoint (unions.js).
 */
function linkMarriages(p, before = []) {
  syncUnions(D, p, before);
  for (const d of p.dates || []) {
    if ((d.type !== 'mariage' && d.type !== 'pacs') || !d.avec) continue;
    const o = D.personnes.find(x => x.id === d.avec); if (!o || o.id === p.id) continue;
    if (!D.liens.some(l => l.type === 'conjoint' && ((l.a === p.id && l.b === o.id) || (l.a === o.id && l.b === p.id)))) addLink({ id: uid(), a: p.id, b: o.id, type: 'conjoint', libelle: '' });
  }
}

/* ---------- photos ---------- */
/** Recadre en carré et réduit à 160 px (JPEG) pour ménager l'espace du navigateur. */
function toPhoto(src, size = 160) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const s = Math.min(img.naturalWidth, img.naturalHeight); if (!s) return rej(new Error('image'));
      const cv = document.createElement('canvas'); cv.width = cv.height = size;
      cv.getContext('2d').drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, size, size);
      res(cv.toDataURL('image/jpeg', .82));
    };
    img.onerror = () => rej(new Error('image'));
    img.src = src;
  });
}
const readAsDataURL = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });

const birthField = s => { const b = normBirth(s); if (!b) return ''; return b.startsWith('--') ? `${b.slice(5)}/${b.slice(2, 4)}` : `${b.slice(8)}/${b.slice(5, 7)}/${b.slice(0, 4)}`; };

function formPerson(p) {
  const isNew = !p; p = p || normPerson({ id: uid(), nom: '' });
  let photo = p.photo;
  const preview = () => { fm.querySelector('#pv').innerHTML = avatar({ ...p, nom: displayName({ prenoms: fm.elements.prenoms.value, nomFamille: fm.elements.nomFamille.value, surnom: fm.elements.surnom.value }), photo }, 72); fm.querySelector('#prm').hidden = !photo; };
  modal(`<h3>${isNew ? 'Nouvelle personne' : 'Modifier la personne'}</h3>
    <div class="photo-edit"><span id="pv"></span><div class="btns" style="margin:0"><label class="sm" style="display:inline-flex;align-items:center;border:1px solid var(--line);border-radius:10px;padding:0 10px;cursor:pointer;font-size:14px;min-height:36px">Choisir une photo<input type="file" id="ph" accept="image/*" hidden></label><button type="button" class="sm ghost" id="prm">Retirer</button></div></div>
    <div class="two"><label class="f">Nom de famille<input name="nomFamille" value="${esc(p.nomFamille)}" autocomplete="off"></label><label class="f">Prénoms<input name="prenoms" value="${esc(p.prenoms)}" autocomplete="off" placeholder="ex. Claire, Marie, Louise"></label></div>
    <div class="two"><label class="f">Nom de naissance<input name="nomNaissance" value="${esc(p.nomNaissance)}" autocomplete="off" placeholder="si différent, ex. nom de jeune fille"></label><label class="f">Surnom<input name="surnom" value="${esc(p.surnom)}" autocomplete="off" placeholder="facultatif"></label></div>
    <div class="two"><label class="f">Genre<select name="genre"><option value="">Non précisé</option><option value="h" ${p.genre === 'h' ? 'selected' : ''}>Homme</option><option value="f" ${p.genre === 'f' ? 'selected' : ''}>Femme</option></select></label><div class="f"><span>Visibilité dans les graphes</span>${visPicker(p.visibilite)}</div></div>
    <fieldset id="pcer"><legend>Cercles</legend><div id="pcbox">${circleBoxes(p.cercles)}</div>${p._o ? '' : `<div class="ncir" id="ncir" hidden><label class="f">Nom du nouveau cercle<input id="ncn" autocomplete="off" placeholder="ex. Club de badminton"></label><label class="f ncol">Couleur<input type="color" id="ncc" value="${PALETTE[D.cercles.length % PALETTE.length]}"></label><label class="f">Fait partie de<select id="ncp"><option value="">— aucun —</option>${CT().order.filter(x => !x._o).map(x => `<option value="${esc(x.id)}">${indent(CT(), x)}${esc(x.nom)}</option>`).join('')}</select></label><div class="btns"><button type="button" class="sm pri" id="ncok">Créer et cocher</button><button type="button" class="sm ghost" id="ncx">Annuler</button></div></div><button type="button" class="sm" id="ncadd">+ Nouveau cercle</button>`}</fieldset>
    <div class="two"><label class="f">E-mail<input name="email" type="email" value="${esc(p.email)}" autocomplete="off"></label><label class="f">Téléphone<input name="tel" type="tel" value="${esc(p.tel)}" autocomplete="off"></label></div>
    <div class="two"><label class="f">Date de naissance<input name="naissance" value="${esc(birthField(p.naissance))}" placeholder="JJ/MM/AAAA ou JJ/MM" inputmode="numeric"></label><div class="f"><span>Autres dates</span><span style="display:flex;gap:6px;flex-wrap:wrap"><button type="button" class="sm" id="dadd">+ Ajouter une date</button>${psortToggle()}</span></div></div>
    <div id="dlist" class="dlist"></div>
    <fieldset class="addr"><legend>Adresse</legend><label class="f">Voie<input name="voie" value="${esc(p.voie)}" placeholder="numéro et rue, lieu-dit…" autocomplete="off"></label>
      <div class="three adr"><label class="f">Code postal<input name="cp" value="${esc(p.cp)}" inputmode="numeric" autocomplete="off"></label><label class="f">Ville<input name="ville" value="${esc(p.ville)}" autocomplete="off"></label><label class="f">Département<input name="departement" value="${esc(p.departement)}" placeholder="déduit du code postal" autocomplete="off"></label></div>
      <div class="two"><label class="f">Région<input name="region" value="${esc(p.region)}" placeholder="déduite du code postal en France" autocomplete="off"></label><label class="f">Pays<input name="pays" value="${esc(p.pays)}" list="paysl" autocomplete="off"></label></div>
      <datalist id="paysl">${[...new Set(D.personnes.map(x => x.pays).filter(Boolean).concat(['France', 'Belgique', 'Suisse', 'Luxembourg', 'Canada', 'Espagne', 'Italie', 'Allemagne', 'Royaume-Uni', 'Portugal', 'États-Unis']))].map(x => `<option value="${esc(x)}">`).join('')}</datalist></fieldset>
    <div class="f"><span>Réseaux sociaux et sites</span><div id="rlist" class="dlist"></div><button type="button" class="sm" id="radd" style="justify-self:start">+ Ajouter un réseau</button></div>
    <label class="f">Note<textarea name="note" rows="2">${esc(p.note)}</textarea></label><p class="msg" id="err"></p>`,
  f => {
    const names = { prenoms: f.prenoms.value, nomFamille: f.nomFamille.value, surnom: f.surnom.value };
    if (!Object.values(names).some(v => v.trim())) { $('#err').textContent = 'Indiquez au moins un nom, un prénom ou un surnom.'; return false; }
    const nb = f.naissance.value.trim(), b = normBirth(nb);
    const rows = [...fm.querySelectorAll('#dlist .drow')].map(r => ({ id: r.dataset.id, type: r.querySelector('[data-k=type]').value, raw: r.querySelector('[data-k=date]').value.trim(), avec: r.querySelector('[data-k=avec]')?.value || '', libelle: r.querySelector('[data-k=lib]')?.value || '' }));
    const bad = rows.find(r => r.raw && !normBirth(r.raw));
    if (bad) { $('#err').textContent = `Date non reconnue (${bad.type === 'deces' ? 'décès' : dateLabel(bad)}) : écrivez par exemple 02/04/2020, ou 02/04 si l'année est inconnue.`; return false; }
    if (rows.filter(r => r.type === 'deces' && r.raw).length > 1) { $('#err').textContent = 'Une seule date de décès, s\'il vous plaît.'; return false; }
    const dd = normBirth(rows.find(r => r.type === 'deces')?.raw || '');
    const dates = normDates(rows.filter(r => r.type !== 'deces').map(r => ({ ...r, date: r.raw })));
    if (b && dd && !b.startsWith('--') && !dd.startsWith('--') && dd < b) { $('#err').textContent = 'La date de décès est avant la date de naissance.'; return false; }
    if (nb && !b) { $('#err').textContent = 'Date de naissance non reconnue : écrivez par exemple 14/03/1990, ou 14/03 si l\'année est inconnue.'; return false; }
    const before = p.dates || [];
    Object.assign(p, normPerson({ ...names, nomNaissance: f.nomNaissance.value, id: p.id }), { cercles: checked('c'), note: f.note.value.trim(), email: f.email.value.trim(), tel: f.tel.value.trim(), naissance: b, deces: dd, dates, ...normAddress({ voie: f.voie.value, cp: f.cp.value, ville: f.ville.value, departement: f.departement.value, region: f.region.value, pays: f.pays.value }), photo, portraits: p.portraits || [], genre: f.genre.value, visibilite: fm.querySelector('[name=visibilite]:checked')?.value || 'standard' });
    p.reseaux = normReseaux([...fm.querySelectorAll('#rlist .drow')].map(r => ({ type: r.querySelector('[data-k=rt]').value, v: r.querySelector('[data-k=rv]').value })));
    Object.assign(p, casedNames(p));
    // Cercles créés depuis cette fenêtre : ils n'existent qu'à l'enregistrement.
    for (const c of newCircles) { D.cercles.push(c); F.cer.add(c.id); }
    if (isNew) D.personnes.push(p);
    linkMarriages(p, before); commit();
    // Ajoutée depuis le graphe : on la montre et on ouvre sa fiche.
    if (isNew && view === 'graphe') setTimeout(() => { if (V?.byId.has(p.id)) focusNode(p.id); else { setSel(p.id); panel(); } });
  }, 'Enregistrer', false, isNew ? '' : delBtn('dp', p.id, 'Supprimer la personne'));
  // Nouveau cercle sans quitter la fiche : il apparaît coché dans la liste et n'est créé qu'à l'enregistrement.
  const newCircles = [];
  const nc = fm.querySelector('#ncir');
  if (nc) {
    const addBtn = fm.querySelector('#ncadd'), nm = fm.querySelector('#ncn');
    const close = () => { nc.hidden = true; addBtn.hidden = false; nm.value = ''; addBtn.focus(); };
    addBtn.addEventListener('click', () => { nc.hidden = false; addBtn.hidden = true; nm.focus(); });
    fm.querySelector('#ncx').addEventListener('click', close);
    const create = () => {
      const n = nm.value.trim(); $('#err').textContent = '';
      if (!n) { $('#err').textContent = 'Donnez un nom au nouveau cercle.'; nm.focus(); return; }
      const all = [...D.cercles, ...newCircles];
      if (all.some(x => x.nom.localeCompare(n, 'fr', { sensitivity: 'base' }) === 0)) { $('#err').textContent = `Le cercle « ${n} » existe déjà : cochez-le dans la liste.`; nm.focus(); return; }
      const c = { id: uid(), nom: n, couleur: col(fm.querySelector('#ncc').value), parent: fm.querySelector('#ncp').value };
      newCircles.push(c);
      const box = fm.querySelector('#pcbox');
      box.querySelector('p.note')?.remove();
      const parent = box.querySelector(`input[name=c][value="${CSS.escape(c.parent)}"]`)?.closest('label');
      const depth = parent ? (parseFloat(parent.style.marginLeft) || 0) + 18 : 0;
      const html = `<label class="ck" style="margin-left:${depth}px"><input type="checkbox" name="c" value="${esc(c.id)}" checked><i class="dot" style="background:${col(c.couleur)}"></i>${esc(c.nom)} <span class="note">(nouveau)</span></label>`;
      if (parent) parent.insertAdjacentHTML('afterend', html); else box.insertAdjacentHTML('beforeend', html);
      fm.querySelector('#ncp').insertAdjacentHTML('beforeend', `<option value="${esc(c.id)}">${esc(c.nom)}</option>`);
      fm.querySelector('#ncc').value = PALETTE[(D.cercles.length + newCircles.length) % PALETTE.length];
      close();
    };
    fm.querySelector('#ncok').addEventListener('click', create);
    nm.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); create(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } });
  }
  // Autres dates : décès, mariage, PACS… (une ligne par date)
  const others = D.personnes.filter(x => x.id !== p.id).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  const conjoint = D.liens.find(l => l.type === 'conjoint' && (l.a === p.id || l.b === p.id));
  const typeOpts = t => `<option value="deces" ${t === 'deces' ? 'selected' : ''}>✝️ Décès</option>${DATE_TYPES.map(x => `<option value="${x.id}" ${x.id === t ? 'selected' : ''}>${x.icon} ${x.nom}</option>`).join('')}`;
  const extra = d => (DT.get(d.type)?.couple
    ? `<select data-k="avec" class="psel" aria-label="Avec"><option value="">avec…</option>${personOptions(others, d.avec)}</select>`
    : d.type === 'autre' ? `<input data-k="lib" value="${esc(d.libelle || '')}" placeholder="Intitulé (ex. Arrivée en France)" aria-label="Intitulé">` : '');
  const rowHTML = d => `<div class="drow" data-id="${esc(d.id || uid())}"><select data-k="type" aria-label="Type de date">${typeOpts(d.type)}</select><input data-k="date" value="${esc(birthField(d.date))}" placeholder="JJ/MM/AAAA" inputmode="numeric" aria-label="Date"><span class="dx">${extra(d)}</span><button type="button" class="sm ghost" data-drm aria-label="Retirer cette date">✕</button></div>`;
  const dlist = fm.querySelector('#dlist');
  dlist.innerHTML = [...(p.deces ? [{ type: 'deces', date: p.deces }] : []), ...(p.dates || [])].map(rowHTML).join('');
  fm.querySelector('#dadd').addEventListener('click', () => {
    const avec = conjoint ? (conjoint.a === p.id ? conjoint.b : conjoint.a) : '';
    dlist.insertAdjacentHTML('beforeend', rowHTML({ type: 'mariage', date: '', avec }));
    dlist.lastElementChild.querySelector('[data-k=type]').focus();
  });
  dlist.addEventListener('click', ev => { const b = ev.target.closest('[data-drm]'); if (b) b.closest('.drow').remove(); });
  dlist.addEventListener('change', ev => {
    const t = ev.target; if (t.dataset.k !== 'type') return;
    const r = t.closest('.drow'), avec = r.querySelector('[data-k=avec]')?.value || (conjoint ? (conjoint.a === p.id ? conjoint.b : conjoint.a) : '');
    r.querySelector('.dx').innerHTML = extra({ type: t.value, avec });
  });
  // Réseaux sociaux : un réseau + une adresse ou un identifiant par ligne ; le réseau est deviné à partir d'une adresse collée.
  const rRow = x => `<div class="drow rrow"><select data-k="rt" aria-label="Réseau">${RESEAUX.map(r => `<option value="${r.id}" ${r.id === x.type ? 'selected' : ''}>${esc(r.nom)}</option>`).join('')}</select><input data-k="rv" value="${esc(x.v)}" placeholder="adresse du profil ou @pseudo" aria-label="Adresse ou identifiant"><button type="button" class="sm ghost" data-rrm aria-label="Retirer ce réseau">✕</button></div>`;
  const rlist = fm.querySelector('#rlist');
  rlist.innerHTML = (p.reseaux || []).map(rRow).join('');
  fm.querySelector('#radd').addEventListener('click', () => { rlist.insertAdjacentHTML('beforeend', rRow({ type: 'facebook', v: '' })); rlist.lastElementChild.querySelector('[data-k=rv]').focus(); });
  rlist.addEventListener('click', ev => { const b = ev.target.closest('[data-rrm]'); if (b) b.closest('.drow').remove(); });
  rlist.addEventListener('input', ev => { const t = ev.target; if (t.dataset.k !== 'rv') return; const g = guessReseau(t.value.trim()); if (g && g !== 'site') t.closest('.drow').querySelector('[data-k=rt]').value = g; });
  // Code postal français : région et pays proposés s'ils sont vides.
  fm.elements.cp.addEventListener('input', e => { const cp = e.target.value.trim(), f = fm.elements; if (/^\d{5}$/.test(cp) && (!f.pays.value || isFrance({ pays: f.pays.value }))) { if (!f.region.value) f.region.value = regionOfCP(cp); if (!f.departement.value) f.departement.value = deptName(deptOfCP(cp)); if (!f.pays.value) f.pays.value = 'France'; } });
  preview();
  for (const n of ['prenoms', 'nomFamille', 'surnom']) fm.elements[n].addEventListener('input', preview);
  fm.querySelector('#prm').addEventListener('click', () => { photo = ''; preview(); });
  fm.querySelector('#ph').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    try { photo = await toPhoto(await readAsDataURL(f)); preview(); $('#err').textContent = ''; } catch { $('#err').textContent = 'Cette image n\'a pas pu être lue.'; }
  });
}
/** Prénom = premier mot du nom ; nom de famille = le reste. */
const splitName = p => ({ prenom: p.prenoms, famille: p.nomFamille });
const cmpFr = (a, b) => a.localeCompare(b, 'fr', { sensitivity: 'base' });

function formEvent(e, date, preset) {
  const isNew = !e; e = e || { id: uid(), titre: '', type: '', date: date || today(), lieu: '', cercle: '', participants: preset ? [...preset] : [], fichiers: [] };
  const C = cById(), T = CT();
  const chosen = new Set(e.participants);
  // Pièces jointes : on n'écrit dans IndexedDB qu'à l'enregistrement.
  const files = e.fichiers.map(f => ({ ...f })), added = new Map(), removed = new Set();
  const st = { q: '', tri: psort() === 'nom' ? 'famille' : 'prenom', cer: '', vue: 'tous' };
  if (!e.type) e.type = guessEventType(e.titre);
  modal(`<h3>${isNew ? 'Nouvel évènement' : 'Modifier l\'évènement'}</h3><div class="two"><label class="f">Titre<input name="titre" required value="${esc(e.titre)}"></label><label class="f">Type<select name="type">${typeOptions(e.type)}</select></label></div>
    <div class="two"><label class="f">Date<input type="date" name="date" value="${esc(e.date)}"></label><label class="f">Lieu<input name="lieu" value="${esc(e.lieu)}"></label></div>
    <label class="f">Cercle principal<select name="cercle"><option value="">Mixte / aucun</option>${circleOptions(e.cercle)}</select></label>
    <fieldset><legend>Participants (<span id="pc"></span>)</legend>
      <div class="pick-tools">
        <input id="ps" type="search" placeholder="Rechercher par prénom ou nom…" aria-label="Rechercher une personne" autocomplete="off">
        <label>Ordre <select id="ptri"><option value="prenom">Prénom NOM</option><option value="famille" ${st.tri === 'famille' ? 'selected' : ''}>NOM Prénom</option></select></label>
        <label>Cercle <select id="pcer"><option value="">tous</option>${circleOptions()}<option value="_">sans cercle</option></select></label>
        <label>Afficher <select id="pvue"><option value="tous">tout le monde</option><option value="oui">les participants</option><option value="non">les non-participants</option></select></label>
      </div>
      <div class="chips" style="margin:8px 0">${T.order.map(c => `<button type="button" class="sm" data-addc="${esc(c.id)}">+ ${esc(c.nom)}</button>`).join('')}<button type="button" class="sm" id="pvis">Cocher la liste affichée</button><button type="button" class="sm ghost" id="pnone">Tout décocher</button></div>
      <div class="plist" id="plist"></div></fieldset>
    <fieldset><legend>Images et documents (<span id="fc"></span>)</legend>
      <div id="flist" class="flist"></div>
      <label class="dropzone" id="fdrop">Ajouter des images ou des documents<span class="note">ou glissez-les ici · 25 Mo maximum par fichier</span><input type="file" id="fin" multiple hidden></label>
    </fieldset><p class="msg" id="err"></p>`,
  async f => {
    const t = f.titre.value.trim(); if (!t) { $('#err').textContent = 'Le titre est obligatoire.'; return false; }
    try {
      const owner = e._o || D.cercles.find(c => c.id === f.cercle.value && c._o && c._w)?._o;
      for (const [id, blob] of added) await putFile(id, blob, owner);
      if (removed.size) await deleteFiles([...removed]);
    } catch { $('#err').textContent = 'Les fichiers n\'ont pas pu être enregistrés : l\'espace du navigateur est peut-être plein.'; return false; }
    for (const id of removed) forgetURL(id);
    if (added.size) persist();
    Object.assign(e, { titre: t, type: f.type.value, date: f.date.value, lieu: f.lieu.value.trim(), cercle: f.cercle.value, participants: [...chosen].filter(id => D.personnes.some(p => p.id === id)), fichiers: files });
    if (isNew) D.evenements.push(e); commit(); if (sel === 'ev:' + e.id) panel();
  }, 'Enregistrer', true, isNew ? '' : delBtn('de', e.id, 'Supprimer l\'évènement'));

  // Nouveau : le type suit le titre tant qu'on ne l'a pas choisi à la main.
  let typeTouched = !isNew;
  fm.elements.type.addEventListener('change', () => { typeTouched = true; });
  fm.elements.titre.addEventListener('input', ev => { if (!typeTouched) fm.elements.type.value = guessEventType(ev.target.value); });
  const plist = fm.querySelector('#plist');
  const renderList = () => {
    const q = fold(st.q.trim());
    const key = p => { const n = splitName(p); return st.tri === 'prenom' ? n.prenom + ' ' + n.famille : n.famille + ' ' + n.prenom; };
    const rows = D.personnes.filter(p => (!q || fold(searchText(p)).includes(q))
      && (!st.cer || (st.cer === '_' ? !p.cercles.some(c => C.has(c)) : inCircle(T, p, st.cer)))
      && (st.vue === 'tous' || (st.vue === 'oui') === chosen.has(p.id)))
      .sort((a, b) => cmpFr(key(a), key(b)));
    plist.innerHTML = rows.map(p => { const n = splitName(p); const label = (st.tri === 'famille' ? `<b>${esc(n.famille.toUpperCase())}</b> ${esc(n.prenom)}` : `${esc(n.prenom)} <b>${esc(n.famille)}</b>`) + (p.surnom ? ` <span class="note">« ${esc(p.surnom)} »</span>` : '');
      return `<label class="ck"><input type="checkbox" value="${esc(p.id)}" ${chosen.has(p.id) ? 'checked' : ''}>${avatar(p, 24, C)}<span>${label}</span></label>`; }).join('')
      || `<p class="note">${D.personnes.length ? 'Personne ne correspond à cette recherche.' : 'Ajoutez d\'abord des personnes.'}</p>`;
    fm.querySelector('#pc').textContent = chosen.size;
  };
  plist.addEventListener('change', ev => { const x = ev.target; x.checked ? chosen.add(x.value) : chosen.delete(x.value); fm.querySelector('#pc').textContent = chosen.size; if (st.vue !== 'tous') renderList(); });
  fm.querySelector('#ps').addEventListener('input', ev => { st.q = ev.target.value; renderList(); });
  fm.querySelector('#ps').addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); const x = plist.querySelector('input'); if (x && plist.querySelectorAll('input').length === 1) { x.click(); ev.target.select(); } } });
  fm.querySelector('#ptri').addEventListener('change', ev => { st.tri = ev.target.value; setPsort(st.tri === 'famille' ? 'nom' : 'prenom'); renderList(); });
  fm.querySelector('#pcer').addEventListener('change', ev => { st.cer = ev.target.value; renderList(); });
  fm.querySelector('#pvue').addEventListener('change', ev => { st.vue = ev.target.value; renderList(); });
  fm.querySelector('#pvis').addEventListener('click', () => { for (const x of plist.querySelectorAll('input')) chosen.add(x.value); renderList(); });
  fm.querySelector('#pnone').addEventListener('click', () => { chosen.clear(); renderList(); });
  for (const b of fm.querySelectorAll('[data-addc]')) b.addEventListener('click', () => { for (const p of D.personnes) if (inCircle(T, p, b.dataset.addc)) chosen.add(p.id); renderList(); });
  renderList();

  const flist = fm.querySelector('#flist');
  const renderFiles = async () => {
    fm.querySelector('#fc').textContent = files.length;
    flist.innerHTML = files.map(x => `<div class="fitem" data-fid="${esc(x.id)}">${isImage(x) ? '<img alt="">' : `<span class="ficon">${esc((x.nom.split('.').pop() || 'doc').slice(0, 4).toUpperCase())}</span>`}<span class="fname">${esc(x.nom)}<small class="note">${fmtSize(x.taille)}</small></span><button type="button" class="sm ghost" data-frm="${esc(x.id)}" aria-label="Retirer ${esc(x.nom)}">Retirer</button></div>`).join('');
    for (const x of files) if (isImage(x)) {
      const img = flist.querySelector(`[data-fid="${CSS.escape(x.id)}"] img`);
      img.src = added.has(x.id) ? (x._url ??= URL.createObjectURL(added.get(x.id))) : await fileURL(x.id);
    }
  };
  flist.addEventListener('click', ev => { const b = ev.target.closest('[data-frm]'); if (!b) return; const i = files.findIndex(x => x.id === b.dataset.frm); if (i < 0) return; const [x] = files.splice(i, 1); if (added.has(x.id)) added.delete(x.id); else removed.add(x.id); renderFiles(); });
  const addFiles = list => {
    const tooBig = [];
    for (const file of list) {
      if (file.size > MAX_SIZE) { tooBig.push(file.name); continue; }
      const id = uid() + uid(); added.set(id, file);
      files.push({ id, nom: file.name, type: file.type, taille: file.size });
    }
    $('#err').textContent = tooBig.length ? `Trop volumineux (plus de 25 Mo) : ${tooBig.join(', ')}.` : '';
    renderFiles();
  };
  fm.querySelector('#fin').addEventListener('change', ev => { addFiles([...ev.target.files]); ev.target.value = ''; });
  const drop = fm.querySelector('#fdrop');
  drop.addEventListener('dragover', ev => { ev.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', ev => { ev.preventDefault(); drop.classList.remove('over'); addFiles([...ev.dataTransfer.files]); });
  renderFiles();
}
const PALETTE = ['#7b5cd6', '#c4891a', '#2f8fbf', '#b5487a', '#5c8a2e', '#d0632a', '#4b7f8c'];
/** `members` : personnes à placer dans le nouveau cercle (sélection du tableau). */
/** `parent` : sur-cercle proposé pour un nouveau cercle ; `after` : à appeler après l'enregistrement (au lieu de fermer). */
function formCircle(c, members, parent = '', after = null) {
  const isNew = !c; c = c || { id: uid(), nom: '', couleur: PALETTE[D.cercles.length % PALETTE.length], parent };
  const T = CT(), mine = D.cercles.filter(x => !x._o || x._w);
  const below = T.desc(c.id), above = new Set(T.anc(c.id));
  // Sur-cercle possible : ni lui-même ni un de ses sous-cercles. Sous-cercles possibles : ni lui-même ni un de ses sur-cercles.
  const parents = T.order.filter(x => !below.has(x.id) && (x._o || 0) === (c._o || 0));
  const kids = T.order.filter(x => x.id !== c.id && !above.has(x.id) && mine.includes(x) && (x._o || 0) === (c._o || 0));
  modal(`<h3>${isNew ? 'Nouveau cercle' : 'Modifier le cercle'}</h3><div class="two"><label class="f">Nom<input name="nom" required value="${esc(c.nom)}"></label><label class="f">Couleur<input type="color" name="couleur" value="${col(c.couleur)}"></label></div>
    <label class="f">Fait partie du cercle<select name="parent"><option value="">— aucun (cercle principal) —</option>${parents.map(x => `<option value="${esc(x.id)}" ${x.id === (T.parent(c.id) || c.parent) ? 'selected' : ''}>${indent(T, x)}${esc(x.nom)}</option>`).join('')}</select></label>
    ${kids.length ? `<fieldset><legend>Sous-cercles</legend><p class="note" style="margin:0 0 6px">Cochez les cercles à regrouper dans celui-ci, par exemple les branches d'une famille ou les équipes d'une entreprise. Leurs membres comptent aussi dans ce cercle.</p>${kids.map(x => `<label class="ck" style="margin-left:${T.depth(x.id) * 18}px"><input type="checkbox" name="kid" value="${esc(x.id)}" ${T.parent(x.id) === c.id ? 'checked' : ''}><i class="dot" style="background:${col(x.couleur)}"></i>${esc(x.nom)}</label>`).join('')}</fieldset>` : ''}
    ${members?.length ? `<p class="note">${plural(members.length, 'personne sélectionnée sera ajoutée', 'personnes sélectionnées seront ajoutées')} à ce cercle.</p>` : ''}
    <p class="msg" id="err"></p>`,
  f => {
    const n = f.nom.value.trim(); if (!n) { $('#err').textContent = 'Le nom est obligatoire.'; return false; }
    const want = new Set(checked('kid'));
    if (want.has(f.parent.value)) { $('#err').textContent = 'Un cercle ne peut pas être à la fois le sur-cercle et un sous-cercle de celui-ci.'; return false; }
    c.nom = n; c.couleur = col(f.couleur.value); c.parent = f.parent.value;
    if (isNew) { D.cercles.push(c); F.cer.add(c.id); }
    for (const x of kids) {
      if (want.has(x.id)) x.parent = c.id;
      else if (T.parent(x.id) === c.id) x.parent = c.parent; // retiré : il remonte d'un cran
    }
    if (members?.length) {
      const P = pById(); let k = 0;
      for (const id of members) { const p = P.get(id); if (p && !p.cercles.includes(c.id)) { p.cercles.push(c.id); k++; } }
      if (!after) { SELP.clear(); setBulkMsg(`Cercle « ${c.nom} » créé avec ${plural(k, 'personne', 'personnes')}.`); }
    }
    commit(); if (after) { after(); return false; }
  });
}
/** `l` : lien à modifier ; `withId` : personne pré-remplie pour un nouveau lien. */
function formLink(l, withId, prefill) {
  const isNew = !l; l = l || { id: uid(), a: withId || '', b: '', type: 'conjoint', libelle: '', ...(prefill || {}) };
  const opts = v => `<option value="">Choisir…</option>` + personOptions(D.personnes, v);
  modal(`<h3>${isNew ? 'Nouveau lien direct' : 'Modifier le lien'}</h3>
    <p style="margin:-6px 0 8px">${psortToggle()}</p>
    <label class="f">Personne<select name="a" class="psel">${opts(l.a)}</select></label>
    <label class="f">est<select name="type">${linkTypeOptions(l.type, t => esc(t.ab))}</select></label>
    <label class="f">Personne<select name="b" class="psel">${opts(l.b)}</select></label>
    <p class="note" id="lsum" style="margin:-4px 0 12px"></p>
    <label class="f">Précision (facultatif)<input name="libelle" value="${esc(l.libelle)}" placeholder="mère / fille, cousins germains, même équipe…"></label>
    <div class="btns" style="margin:-4px 0 8px"><button type="button" class="sm" id="swap">Inverser les deux personnes</button></div><p class="msg" id="err"></p>`,
  f => { if (!f.a.value || !f.b.value || f.a.value === f.b.value) { $('#err').textContent = 'Choisissez deux personnes différentes.'; return false; } Object.assign(l, { a: f.a.value, b: f.b.value, type: f.type.value, libelle: f.libelle.value.trim() }); if (isNew) D.liens.push(l); commit(); }, 'Enregistrer', false, isNew ? '' : delBtn('dl', l.id, 'Supprimer la relation'));
  const P = pById();
  const sum = () => {
    const f = fm.elements, t = LT.get(f.type.value), A = P.get(f.a.value), B = P.get(f.b.value);
    fm.querySelector('#lsum').textContent = A && B && !t.sym ? `Et donc : ${B.nom} est ${t.ba} ${A.nom}.` : '';
  };
  for (const n of ['a', 'b', 'type']) fm.elements[n].addEventListener('change', sum);
  fm.querySelector('#swap').addEventListener('click', () => { const f = fm.elements, x = f.a.value; f.a.value = f.b.value; f.b.value = x; sum(); });
  sum();
}

export { readAsDataURL, PALETTE, birthField, formCircle, formEvent, formLink, formPerson, linkMarriages, toPhoto };
