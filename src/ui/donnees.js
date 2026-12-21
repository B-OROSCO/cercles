// Onglet Données : rappels, sauvegardes, historique, export et import JSON.
import { today, norm, sample, roleOf, fileIds } from '../model.js';
import { clearFiles, deleteFiles, exportFiles, forgetURL, importFiles, missingFiles, fmtSize } from '../files.js';
import { makeZip, readZip } from '../zip.js';
import { S, COLLS, api, flush } from '../server.js';
import { dataTable } from '../table.js';
import { sortPeople, personLabel } from '../psort.js';
import { icsCalendar } from '../ics.js';
import { commit, view } from '../main.js';
import { $, D, F, ask, emptyData, esc, fm, modal, pById, pairs, plural, setD } from './core.js';
import { pos, setSel } from './graphe.js';
import { renderQuality } from './qualite.js';

/* ---------- rappels, sauvegardes automatiques et historique (onglet Données) ---------- */
function download(name, text, type) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const fdt = s => { if (!s) return ''; const d = new Date(s.replace(' ', 'T')); return d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) + ' à ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }); };
let RAP = null;
async function renderSuivi() {
  const el = $('#suivi'); if (!el) return;
  const local = !S.remote;
  const off = what => `<p class="note">${what} fonctionne avec un compte sur le serveur. Dans ce navigateur, téléchargez les données et les fichiers ci-dessous.</p>`;
  el.innerHTML = `<div class="grid2" style="margin-top:20px">
    <div class="box" id="s-rap"><h3>Rappels d'anniversaires</h3>
      <p class="note" style="margin:0 0 10px">Anniversaires de naissance, de mariage et de PACS (sans divorce enregistré), pour ne plus en oublier.</p>
      <div class="btns"><button type="button" data-act="icsdl">Télécharger le calendrier (.ics)</button></div>
      <p class="note">À importer une fois dans Google Agenda, Apple Calendrier ou Outlook ; chaque anniversaire revient tous les ans, avec un rappel la veille.</p>
      <div id="s-rap2">${local ? '<p class="note">L\'abonnement d\'agenda (mis à jour tout seul) et les e-mails hebdomadaires fonctionnent avec un compte sur le serveur.</p>' : '<p class="note">Chargement…</p>'}</div></div>
    <div class="box" id="s-sauv"><h3>Sauvegardes automatiques</h3>${local ? off('La sauvegarde automatique') : '<p class="note">Chargement…</p>'}</div>
  </div>
  <div class="box" style="margin-top:20px"><h3>Historique des modifications</h3>
    ${local ? off('L\'historique') : `<p class="note" style="margin:0 0 10px">Qui a changé quoi et quand (vous, ou les personnes à qui vous avez partagé un cercle), sur les 90 derniers jours. Chaque modification peut être annulée.</p><div class="btns"><button type="button" data-act="hist">Voir l'historique</button></div>`}</div>`;
  if (local) return;
  try {
    const [r, b] = await Promise.all([api('reminders'), api('backups')]);
    RAP = r; rapBox(); sauvBox(b.liste);
  } catch (e) { $('#s-rap2').innerHTML = $('#s-sauv').innerHTML = `<p class="msg">${esc(e.message)}</p>`; }
}
function rapBox() {
  const r = RAP, el = $('#s-rap2'); if (!el || !r) return;
  el.innerHTML = `<fieldset><legend>Abonnement d'agenda</legend>${r.ics
    ? `<p class="note" style="margin:0 0 6px">Ajoutez cette adresse dans votre agenda (« S'abonner à un agenda » ou « À partir de l'URL ») : il se met à jour tout seul. Gardez-la pour vous : elle donne accès aux noms et dates d'anniversaire.</p>
       <input readonly value="${esc(r.ics)}" id="s-ics" aria-label="Adresse d'abonnement"><div class="btns"><button type="button" class="sm" data-act="icscopy">Copier</button><button type="button" class="sm ghost danger" data-act="icsdel">Supprimer ce lien</button></div>`
    : `<p class="note" style="margin:0 0 6px">Un lien privé que votre agenda relit régulièrement : les nouveaux anniversaires y apparaissent d'eux-mêmes.</p><button type="button" class="sm" data-act="icsnew">Créer le lien d'abonnement</button>`}</fieldset>
    <label class="ck" style="margin-top:10px"><input type="checkbox" id="s-mail" ${r.mail ? 'checked' : ''}>Recevoir chaque semaine, par e-mail à ${esc(S.user.email)}, les anniversaires des 7 jours à venir</label>
    ${r.cron ? `<details class="note" style="margin-top:8px"><summary>Administrateur : envoi garanti chaque lundi</summary><p>Les e-mails partent à la première ouverture de l'application dans la semaine. Pour qu'ils partent même si personne ne l'ouvre, créez dans l'espace client LWS une tâche planifiée (« Tâches Cron ») hebdomadaire, le lundi à 7 h, qui appelle cette adresse :</p><input readonly value="${esc(r.cron)}" aria-label="Adresse de la tâche planifiée"></details>` : ''}`;
  for (const i of el.querySelectorAll('input[readonly]')) i.addEventListener('focus', () => i.select());
  $('#s-mail').onchange = async e => { try { RAP = await api('reminders_set', { mail: e.target.checked }); rapBox(); } catch (err) { alertMsg(err.message); } };
}
function sauvBox(list) {
  const el = $('#s-sauv'); if (!el) return;
  const n = x => [x.n.personnes && plural(x.n.personnes, 'personne', 'personnes'), x.n.cercles && plural(x.n.cercles, 'cercle', 'cercles'), x.n.evenements && plural(x.n.evenements, 'évènement', 'évènements'), x.n.liens && plural(x.n.liens, 'lien', 'liens')].filter(Boolean).join(', ');
  el.innerHTML = `<h3>Sauvegardes automatiques</h3><p class="note" style="margin:0 0 10px">Une copie de vos données est faite sur le serveur chaque jour où vous ouvrez l'application, si quelque chose a changé. Les 30 dernières sont gardées. Les images et documents joints n'en font pas partie.</p>
    ${list.length ? `<ul class="list sauv">${list.map(x => `<li><span><b>${esc(fdt(x.quand))}</b>${x.tag ? ' <span class="note">(avant une restauration)</span>' : ''}<br><span class="note">${esc(n(x))} · ${fmtSize(x.taille)}</span></span><span class="ltools"><a class="sm btnlink" href="api/index.php?a=backup_get&amp;cle=${encodeURIComponent(x.cle)}" download>Télécharger</a><button type="button" class="sm" data-act="restore" data-id="${esc(x.cle)}">Restaurer</button></span></li>`).join('')}</ul>`
      : '<p class="empty">Pas encore de sauvegarde : la première sera faite au prochain chargement de l\'application.</p>'}`;
}
const alertMsg = m => modal(`<h3>Erreur</h3><p>${esc(m)}</p>`, null, 'Fermer');
async function icsAct(kind) {
  if (kind === 'icsdl') { download('anniversaires-cercles.ics', icsCalendar(D.personnes), 'text/calendar;charset=utf-8'); return; }
  if (kind === 'icscopy') { const i = $('#s-ics'); i.select(); try { await navigator.clipboard.writeText(i.value); } catch { document.execCommand('copy'); } const b = document.querySelector('[data-act=icscopy]'); b.textContent = '✓ Copié'; setTimeout(() => { b.textContent = 'Copier'; }, 1500); return; }
  try { RAP = await api('reminders_set', { ics: kind === 'icsnew' ? 'creer' : 'supprimer' }); rapBox(); } catch (e) { alertMsg(e.message); }
}
function doRestore(cle) {
  ask(`Remettre vos données dans l'état de cette sauvegarde ? Vos données actuelles seront d'abord sauvegardées, vous pourrez donc revenir en arrière.`, async () => {
    try { await flush(); await api('restore', { cle }); location.reload(); } catch (e) { alertMsg(e.message); }
  }, 'Restaurer');
}
/* Historique */
const HCOLL = { personnes: 'de la fiche', cercles: 'du cercle', evenements: 'de l\'évènement', liens: 'du lien' };
const HACT = { ajout: 'Ajout', modification: 'Modification', suppression: 'Suppression', annulation: 'Annulation', restauration: 'Restauration' };
const HFIELD = { visibilite: 'visibilité', nom: 'nom', prenoms: 'prénoms', nomFamille: 'nom de famille', nomNaissance: 'nom de naissance', surnom: 'surnom', naissance: 'naissance', deces: 'décès', dates: 'dates', cercles: 'cercles', email: 'e-mail', tel: 'téléphone', voie: 'adresse', cp: 'code postal', ville: 'ville', departement: 'département', region: 'région', pays: 'pays', adresse: 'adresse', photo: 'photo', portraits: 'portraits', note: 'note', genre: 'genre', reseaux: 'réseaux sociaux', titre: 'titre', date: 'date', lieu: 'lieu', type: 'type', participants: 'participants', fichiers: 'pièces jointes', couleur: 'couleur', parent: 'cercle parent', libelle: 'précision', a: 'personne', b: 'personne', cercle: 'cercle' };
async function openHist(page = 0) {
  let r; try { await flush(); r = await api(`hist&page=${page}`); } catch (e) { alertMsg(e.message); return; }
  const Pm = pById(), who = x => (x.par ? esc(x.par) : 'vous');
  const label = x => {
    if (x.action === 'restauration') return 'd\'une sauvegarde';
    const o = x.apres?.nom !== undefined || x.apres?.a ? x.apres : x.avant;
    if (x.coll === 'liens') { const l = { a: o.a, b: o.b, type: o.type }; return `${HCOLL.liens} ${esc(Pm.get(o.a)?.nom || '?')} ${esc(roleOf(l, o.a))} ${esc(Pm.get(o.b)?.nom || '?')}`; }
    const nom = x.coll === 'personnes' && Pm.get(x.item) ? Pm.get(x.item).nom : o?.nom;
    return `${HCOLL[x.coll] || ''} <b>${esc(nom || '?')}</b>${x.avant?.nom && x.apres?.nom && x.avant.nom !== x.apres.nom ? ` <span class="note">(${esc(x.avant.nom)} → ${esc(x.apres.nom)})</span>` : ''}`;
  };
  const fields = x => (x.champs.length ? `<br><span class="note">${esc([...new Set(x.champs.map(k => HFIELD[k] || k))].join(', '))}</span>` : '');
  modal(`<h3>Historique des modifications</h3><p class="note" style="margin:-6px 0 10px">Les 90 derniers jours, de la plus récente à la plus ancienne. « Annuler » remet l'élément tel qu'il était avant cette modification (un ajout annulé est supprimé).</p>
    ${r.liste.length ? `<div id="histt" class="hist"></div>
      <div class="btns" style="margin-top:8px">${page ? `<button type="button" class="sm" data-act="histp" data-id="${page - 1}">← Plus récentes</button>` : ''}${r.suite ? `<button type="button" class="sm" data-act="histp" data-id="${page + 1}">Plus anciennes →</button>` : ''}</div>`
      : '<p class="empty">Aucune modification enregistrée pour l\'instant.</p>'}`, null, 'Fermer', true);
  const ht = fm.querySelector('#histt'); if (!ht) return;
  const plain = h => h.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  dataTable(ht, [
    { label: 'Quand', range: 'date', get: x => x.quand, text: x => fdt(x.quand), html: x => `<span class="nw note">${esc(fdt(x.quand))}</span>` },
    { label: 'Qui', get: x => plain(who(x)), html: x => `<span class="note">${who(x)}</span>` },
    { label: 'Quoi', get: x => `${HACT[x.action] || x.action} ${plain(label(x))}`, html: x => `<b class="h-${esc(x.action)}">${HACT[x.action] || esc(x.action)}</b> ${label(x)}${fields(x)}` },
  ], r.liste, { key: 'historique', sort: { i: 0, dir: -1 }, empty: '', actions: x => (x.coll ? `<button type="button" class="sm ghost" data-act="undo" data-id="${x.id}">Annuler</button>` : '') });
}
function doUndo(id) {
  ask('Annuler cette modification ? L\'élément reprend la version d\'avant ; cette annulation apparaîtra elle-même dans l\'historique.', async () => {
    try { await flush(); await api('undo', { id: +id }); location.reload(); } catch (e) { alertMsg(e.message); }
  }, 'Annuler la modification');
}

const exportJSON = () => JSON.stringify({ cercles: D.cercles, personnes: D.personnes, evenements: D.evenements, liens: D.liens, masques: D.masques, rejets: D.rejets, ignores: D.ignores }, null, 1);
function renderStats() {
  const n = pairs(D.evenements, () => true).size;
  $('#stats').innerHTML = [[D.personnes.length, 'personnes'], [D.cercles.length, 'cercles'], [D.evenements.length, 'évènements'], [n + D.liens.length, 'liens']].map(([v, l]) => `<div><b>${v}</b><span>${l}</span></div>`).join('');
  $('#names').innerHTML = sortPeople(D.personnes).map(p => `<option value="${esc(personLabel(p))}">`).join('');
  $('#sample').hidden = !D.exemple;
  // Le texte d'export (souvent plusieurs Mo avec les photos) n'est préparé que sur l'onglet Données.
  if (view === 'donnees') { showJSON(); renderQuality(); }
}

// Au-delà de quelques centaines de Ko (photos), le texte n'est pas mis dans la zone : l'afficher figeait l'onglet une seconde.
const SHOW_MAX = 300_000;
function showJSON() {
  const t = exportJSON(), o = $('#out');
  if (t.length <= SHOW_MAX) { o.value = t; o.placeholder = ''; return; }
  o.value = ''; o.placeholder = `Export de ${fmtSize(new Blob([t]).size)}, trop long pour être affiché ici : utilisez « Copier le JSON » ou « Télécharger les données (texte) ».`;
}
/* ---------- données ---------- */
$('#copy').addEventListener('click', async () => { const t = exportJSON(); try { await navigator.clipboard.writeText(t); $('#m1').textContent = 'JSON copié dans le presse-papiers.'; } catch { $('#out').value = t; $('#out').select(); $('#m1').textContent = 'Copie bloquée : le texte est sélectionné, utilisez Ctrl+C.'; } });
const dataOnly = () => ({ cercles: D.cercles, personnes: D.personnes, evenements: D.evenements, liens: D.liens, masques: D.masques, rejets: D.rejets, ignores: D.ignores });
const save = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
/** Nom et type de chaque fichier cité (portraits des personnes, pièces jointes des évènements). */
const fileMeta = d => new Map([...d.personnes.flatMap(p => p.portraits || []), ...d.evenements.flatMap(e => e.fichiers || [])].map(f => [f.id, { nom: f.nom || 'fichier', type: f.type || '' }]));
// Nom dans l'archive : l'identifiant d'abord (pour réassocier), puis le nom d'origine, lisible.
const zipName = (id, nom) => `fichiers/${id}__${String(nom).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').slice(0, 120)}`;
// Sauvegarde en deux parties : le texte (données) et les fichiers (archive ZIP).
$('#dljson').addEventListener('click', () => {
  save(new Blob([JSON.stringify(dataOnly())], { type: 'application/json' }), `cercles-${today()}.json`);
  $('#m1').textContent = 'Données téléchargées (texte seul). Les portraits et pièces jointes sont dans l\'archive des fichiers.';
});
$('#dlzip').addEventListener('click', async () => {
  const meta = fileMeta(D), ids = [...meta.keys()];
  if (!ids.length) { $('#m1').textContent = 'Aucun portrait ni pièce jointe à télécharger.'; return; }
  $('#m1').textContent = 'Préparation de l\'archive des fichiers…';
  const blobs = await exportFiles(ids, true).catch(() => ({}));
  const zip = await makeZip(Object.entries(blobs).map(([id, b]) => ({ name: zipName(id, meta.get(id).nom), data: b })));
  save(zip, `cercles-fichiers-${today()}.zip`);
  const n = Object.keys(blobs).length, lost = ids.length - n;
  $('#m1').textContent = `Archive téléchargée : ${plural(n, 'fichier', 'fichiers')}${lost ? ` (${plural(lost, 'introuvable', 'introuvables')})` : ''}.`;
});
// Sauvegarde en un seul fichier : les données et le contenu de tous les fichiers.
$('#dl').addEventListener('click', async () => {
  $('#m1').textContent = 'Préparation de la sauvegarde…';
  const ids = fileIds(D);
  const fichiers = await exportFiles(ids).catch(() => ({}));
  save(new Blob([JSON.stringify({ ...dataOnly(), fichiers })], { type: 'application/json' }), `cercles-${today()}.json`);
  $('#m1').textContent = ids.length ? `Sauvegarde téléchargée, avec ${plural(Object.keys(fichiers).length, 'fichier', 'fichiers')}.` : 'Sauvegarde téléchargée.';
});
/** Fichiers d'archives ZIP rattachés aux identifiants cités par d : par l'identifiant en tête du nom, sinon par le nom d'origine s'il est unique. */
function matchZip(entries, d) {
  const meta = fileMeta(d), byName = new Map(), out = {};
  for (const [id, m] of meta) { const k = m.nom.toLowerCase(); byName.set(k, byName.has(k) ? null : id); }
  for (const e of entries) {
    const base = e.name.split('/').pop(), i = base.indexOf('__');
    const id = i > 0 && meta.has(base.slice(0, i)) ? base.slice(0, i) : byName.get(base.toLowerCase());
    if (id && !(id in out)) out[id] = new Blob([e.data], { type: meta.get(id).type || '' });
  }
  return out;
}
const filesMsg = (r, miss) => [
  r.deja ? `${plural(r.deja, 'fichier déjà présent gardé', 'fichiers déjà présents gardés')} sans le renvoyer.` : '',
  r.echecs ? (r.echecs > 1 ? `${r.echecs} images ou documents n'ont pas pu être enregistrés.` : 'Une image ou un document n\'a pas pu être enregistré.') : '',
  miss.length ? `${plural(miss.length, 'image ou document', 'images ou documents')} (portraits, pièces jointes) ${miss.length > 1 ? 'manquent' : 'manque'} : choisissez aussi l'archive des fichiers (.zip).` : '',
].filter(Boolean).join(' ');
function reset(d, keepFiles = false) {
  if (!keepFiles) clearFiles().catch(() => {});
  // Les données partagées par d'autres ne font pas partie de « vos » données : elles restent.
  if (S.remote) for (const c of COLLS) { const sh = D[c].filter(x => x._o), ids = new Set(sh.map(x => x.id)); d[c] = [...d[c].filter(x => !ids.has(x.id)), ...sh]; }
  setD(d); F.cer = new Set([...D.cercles.map(c => c.id), '_']); F.ev = null; pos.clear(); setSel(null); commit(); }
async function importText(t, m, zip = []) {
  let o, d;
  try { o = JSON.parse(t); d = norm(o); } catch { m.textContent = 'Ce texte n\'est pas un export valide.'; return; }
  d.exemple = false;
  // Fichiers (portraits, pièces jointes) : ceux déjà là sont gardés et réassociés sans être renvoyés ; ceux de la
  // sauvegarde ou de l'archive ZIP complètent les manquants. Seuls les fichiers que les nouvelles données ne citent plus sont effacés.
  const want = new Set(fileIds(d)), given = { ...matchZip(zip, d), ...(o.fichiers && typeof o.fichiers === 'object' ? o.fichiers : {}) };
  const drop = fileIds(D).filter(id => !want.has(id));
  if (!want.size) await clearFiles().catch(() => {});
  else if (drop.length) await deleteFiles(drop).catch(() => {});
  drop.forEach(forgetURL);
  const n = Object.keys(given).length;
  const r = await importFiles(given, (k, tot) => { if (tot > 5) m.textContent = `Import des images et documents : ${k} sur ${tot}…`; }).catch(() => ({ ok: 0, deja: 0, echecs: n }));
  const miss = await missingFiles([...want]).catch(() => []);
  reset(d, true);
  const nf = want.size - miss.length, warn = filesMsg(r, miss);
  m.textContent = `Importé : ${plural(D.personnes.length, 'personne', 'personnes')}, ${plural(D.evenements.length, 'évènement', 'évènements')}${nf > 0 ? `, ${plural(nf, 'image ou document', 'images ou documents')}` : ''}.${warn ? ' ' + warn : ''}`;
}
/** Archive ZIP seule : rend aux données actuelles les portraits et pièces jointes qui leur manquent. */
async function relink(zip, m) {
  const want = fileIds(D), given = matchZip(zip, D);
  if (!Object.keys(given).length) { m.textContent = 'Aucun fichier de cette archive ne correspond à vos portraits ou pièces jointes.'; return; }
  const r = await importFiles(given, (k, tot) => { if (tot > 5) m.textContent = `Import des images et documents : ${k} sur ${tot}…`; });
  const miss = await missingFiles(want).catch(() => []);
  commit();
  m.textContent = `${plural(r.ok, 'fichier réassocié', 'fichiers réassociés')}.${filesMsg(r, miss) ? ' ' + filesMsg(r, miss) : ''}`;
}
$('#imp').addEventListener('click', () => importText($('#inp').value, $('#m2')));
// Fichiers choisis : un JSON (données, avec ou sans fichiers) et/ou une ou plusieurs archives ZIP de fichiers.
$('#file').addEventListener('change', async e => {
  const fs = [...e.target.files], m = $('#m2'); e.target.value = '';
  const zips = fs.filter(f => /\.zip$/i.test(f.name) || /zip/.test(f.type)), json = fs.find(f => !zips.includes(f));
  let zip = [];
  try { for (const z of zips) { m.textContent = `Lecture de ${z.name}…`; zip = zip.concat(await readZip(z)); } }
  catch (err) { m.textContent = err.message || 'Archive illisible.'; return; }
  if (json) importText(await json.text(), m, zip);
  else if (zip.length) relink(zip, m);
});
$('#demo').addEventListener('click', () => ask('Remplacer toutes vos données par l\'exemple ?', () => reset(sample())));
$('#wipe').addEventListener('click', () => ask('Effacer toutes les personnes, cercles, évènements et liens ? Pensez à exporter avant.', () => reset(emptyData())));

export { alertMsg, doRestore, doUndo, download, fdt, icsAct, openHist, renderStats, renderSuivi, reset };
