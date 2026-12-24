// Mode serveur : partage des cercles, administration des utilisateurs, Mon compte.
import { KEY, col } from '../model.js';
import { putFile, localGet, clearLocal } from '../files.js';
import { S, COLLS, api, flush, pending, onSync, onRevert, sync } from '../server.js';
import { privacyHTML } from '../privacy.js';
import { dataTable } from '../table.js';
import { personOptions, psortToggle } from '../psort.js';
import { lookBind, lookHTML } from './apparence.js';
import { rekeep } from '../keep.js';
import { all, commit, view } from '../main.js';
import { $, CT, D, F, alertBox, ask, checked, closeM, esc, fm, localData, modal, plural } from './core.js';
import { pos, sel } from './graphe.js';
import { panel } from './fiche.js';
import { fdt } from './donnees.js';
import { renderCircles } from './cercles.js';
import { formPerson } from './formulaires.js';
import { alertBoxOk } from './imports.js';

/* ---------- partage des cercles (mode serveur) ---------- */
const SH = { recus: S.data?.recus || [], donnes: S.data?.donnes || [] };
const ownerEmail = o => SH.recus.find(r => r.owner === o)?.email || 'un autre utilisateur';
const sharedBy = x => `Partagé par ${ownerEmail(x._o)} · ${x._w ? 'modifiable' : 'lecture seule'}`;
const shareText = c => (c._o ? sharedBy(c) : SH.donnes.filter(d => d.cercle === c.id).map(d => d.email).join(', '));
function shareHTML(c) {
  if (c._o) return `<span class="note">${esc(sharedBy(c))}</span>`;
  const l = SH.donnes.filter(d => d.cercle === c.id);
  return l.length ? `<span class="note">${l.map(d => `${esc(d.email)} (${d.droit === 'modifier' ? 'modification' : 'lecture'})`).join(', ')}</span>` : '<span class="note">—</span>';
}
async function openShare(cid) {
  const c = D.cercles.find(x => x.id === cid); if (!c || c._o) return;
  await flush();
  let users = [];
  try { users = (await api('users')).users; } catch (e) { alertBox(e.message); return; }
  const draw = () => {
    const l = SH.donnes.filter(d => d.cercle === cid), has = new Set(l.map(d => d.user));
    const free = users.filter(u => !has.has(u.id));
    return `<h3>Partager « ${esc(c.nom)} »</h3>
      <p class="note">Les utilisateurs avec qui vous partagez ce cercle (et ses sous-cercles) voient ses membres, ses évènements (avec leurs images et documents) et les liens entre ses membres. Avec le droit de modification, elles peuvent aussi les modifier et en ajouter.</p>
      <ul class="list" id="shl">${l.map(d => `<li><b>${esc(d.email)}</b><span style="display:flex;gap:8px;align-items:center"><select data-shd="${d.user}" aria-label="Droit de ${esc(d.email)}"><option value="lire" ${d.droit === 'lire' ? 'selected' : ''}>lecture</option><option value="modifier" ${d.droit === 'modifier' ? 'selected' : ''}>modification</option></select><button type="button" class="sm ghost danger" data-shx="${d.user}">Retirer</button></span></li>`).join('') || '<li class="note">Ce cercle n\'est partagé avec personne.</li>'}</ul>
      ${S.user.role !== 'admin' ? `<fieldset><legend>Ajouter</legend><div class="two"><label class="f">E-mail de son compte<input type="email" id="shm" autocomplete="off"></label><label class="f">Droit<select id="shmr"><option value="lire">lecture</option><option value="modifier">modification</option></select></label></div><button type="button" class="pri sm" id="shma">Partager</button></fieldset>` : ''}
      ${free.length ? `<fieldset><legend>${S.user.role === 'admin' ? 'Ajouter' : 'Ajouter une personne déjà connue'}</legend><div class="two"><label class="f">Utilisateur<select id="shu">${free.map(u => `<option value="${u.id}">${esc(u.email)}</option>`).join('')}</select></label><label class="f">Droit<select id="shr"><option value="lire">lecture</option><option value="modifier">modification</option></select></label></div><button type="button" class="pri sm" id="sha">Partager</button></fieldset>`
        : S.user.role !== 'admin' ? '' : `<p class="note">${users.length ? 'Tous les utilisateurs ont déjà accès à ce cercle.' : 'Il n\'y a pas encore d\'autre utilisateur.' + (S.user.role === 'admin' ? ' Créez-en depuis la fiche d\'une personne (bouton « Créer un compte »).' : '')}</p>`}
      <p class="msg" id="err"></p>`;
  };
  const refresh = () => { const box = fm.querySelector('.acts'); fm.innerHTML = draw(); fm.append(box); bind(); renderCircles(); };
  const send = async (user, droit, email) => {
    let r;
    try { r = await api('share', email ? { cercle: cid, email, droit } : { cercle: cid, user, droit }); } catch (e) { fm.querySelector('#err').textContent = e.message; return; }
    if (email) { user = r.user; if (!users.some(u => u.id === user)) users.push({ id: user, email: r.email }); }
    SH.donnes = SH.donnes.filter(d => !(d.cercle === cid && d.user === user));
    if (droit) SH.donnes.push({ cercle: cid, user, email: users.find(u => u.id === user)?.email || r?.email || '', droit });
    refresh();
  };
  const bind = () => {
    fm.querySelector('#sha')?.addEventListener('click', () => send(+fm.querySelector('#shu').value, fm.querySelector('#shr').value));
    fm.querySelector('#shma')?.addEventListener('click', () => { const m = fm.querySelector('#shm').value.trim(); if (m) send(0, fm.querySelector('#shmr').value, m); });
    for (const x of fm.querySelectorAll('[data-shd]')) x.addEventListener('change', () => send(+x.dataset.shd, x.value));
    for (const x of fm.querySelectorAll('[data-shx]')) x.addEventListener('click', () => send(+x.dataset.shx, null));
  };
  modal(draw(), null); bind();
}
if (S.remote) {
  onRevert(refus => {
    all(); if (sel) panel();
    alertBox(`${plural(refus.length, 'modification n\'a pas été enregistrée', 'modifications n\'ont pas été enregistrées')} : ces éléments sont partagés en lecture seule, ou ne sont plus partagés avec vous. Ils sont revenus à leur dernière version enregistrée.`);
  });
  document.addEventListener('click', e => { const b = e.target.closest('[data-act=share]'); if (b) openShare(b.dataset.id); });
}

/* ---------- administration (mode serveur, administrateur) ---------- */
const ADM = { users: [] };
const isAdmin = () => S.remote && S.user?.role === 'admin';
const userOf = pid => ADM.users.find(u => u.personne_id === pid);
function acctBtn(p) {
  if (!isAdmin()) return '';
  const u = userOf(p.id);
  if (u) return `<span class="note" style="align-self:center">Compte : ${esc(u.email)}${u.invite ? ' (invitation en attente)' : ''}</span>`;
  return `<button class="sm" data-act="invite" data-id="${esc(p.id)}">Créer un compte</button>`;
}
async function loadUsers() { if (!isAdmin()) return; try { const r = await api('admin_users'); ADM.users = r.users; ADM.now = r.now; } catch { /* ignoré */ } }
const inviteLink = t => `${location.origin}${location.pathname}#invitation=${t}`;
/** `kind` : 'cree' (compte créé), 'invit' (nouveau lien d'invitation), 'mdp' (nouveau mot de passe d'un compte actif). */
function showLink(email, token, kind) {
  const link = inviteLink(token), mdp = kind === 'mdp';
  const mail = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent('Votre accès à Cercles')}&body=${encodeURIComponent(`Bonjour,\n\nVoici votre lien pour ${mdp ? 'choisir un nouveau mot de passe' : 'activer votre compte'} sur Cercles (valable 7 jours) :\n${link}\n`)}`;
  modal(`<h3>${{ cree: 'Compte créé', invit: 'Nouveau lien d\'invitation', mdp: 'Lien de nouveau mot de passe' }[kind]}</h3>
    <p>Envoyez ce lien à <b>${esc(email)}</b>. Il permet de choisir ${mdp ? 'un nouveau' : 'son'} mot de passe et reste valable 7 jours.${kind === 'cree' ? '' : ' Le lien envoyé précédemment ne fonctionne plus.'}</p>
    <input id="ilink" readonly value="${esc(link)}" aria-label="Lien d'invitation" style="width:100%">
    <div class="btns" style="margin-top:10px"><button type="button" class="pri" id="icopy">Copier le lien</button><a class="btn" href="${esc(mail)}">Préparer un e-mail</a></div>
    <p class="note" id="imsg" style="margin-top:8px"></p>`, null);
  fm.querySelector('#icopy').addEventListener('click', async () => { try { await navigator.clipboard.writeText(link); fm.querySelector('#imsg').textContent = 'Lien copié.'; } catch { fm.querySelector('#ilink').select(); fm.querySelector('#imsg').textContent = 'Copie bloquée : le lien est sélectionné, utilisez Ctrl+C.'; } });
}
async function openInvite(pid) {
  const p = pid ? D.personnes.find(x => x.id === pid) : { id: null, nom: '', email: '', cercles: [] }; if (!p) return;
  await flush();
  const mine = D.cercles.filter(c => !c._o);
  modal(`<h3>${p.id ? `Créer un compte pour ${esc(p.nom)}` : 'Créer un compte'}</h3>
    <label class="f">E-mail (identifiant de connexion)<input name="email" type="email" value="${esc(p.email)}" required></label>
    <fieldset><legend>Partager avec ce compte</legend>
      ${mine.map(c => `<div class="two" style="align-items:center"><label class="ck"><input type="checkbox" name="ic" value="${esc(c.id)}" ${p.cercles.includes(c.id) ? 'checked' : ''}><i class="dot" style="background:${col(c.couleur)}"></i>${esc(c.nom)}</label><select name="id-${esc(c.id)}" aria-label="Droit sur ${esc(c.nom)}"><option value="lire">lecture</option><option value="modifier">modification</option></select></div>`).join('') || '<p class="note">Vous n\'avez pas encore de cercle.</p>'}
    </fieldset>
    <p class="note">${p.id ? 'Le compte est relié à cette fiche. ' : ''}Vous obtiendrez un lien d'invitation à lui envoyer.</p>
    <p class="msg" id="err"></p>`,
  async f => {
    const email = f.email.value.trim();
    const partages = checked('ic').map(cid => ({ cercle: cid, droit: fm.querySelector(`[name="id-${CSS.escape(cid)}"]`).value }));
    try {
      const r = await api('invite', { personne_id: p.id, email, partages });
      await loadUsers();
      SH.donnes.push(...partages.map(x => ({ ...x, user: r.id, email: email.toLowerCase() })));
      setTimeout(() => { showLink(email, r.token, 'cree'); panel(); renderCircles(); if (view === 'utilisateurs') renderUsers(false); });
    } catch (e) { fm.querySelector('#err').textContent = e.message; return false; }
  }, 'Créer le compte');
}
// État d'un compte : actif, invitation en attente, invitation expirée.
const userState = u => {
  const expired = u.invite && u.expires && u.expires < (ADM.now || '');
  if (u.active) return u.invite ? { k: 'ok', t: expired ? 'actif' : 'actif · lien de nouveau mot de passe envoyé' } : { k: 'ok', t: 'actif' };
  return expired ? { k: 'exp', t: 'invitation expirée' } : { k: 'wait', t: `invitation en attente${u.expires ? ` (jusqu'au ${new Date(u.expires.replace(' ', 'T')).toLocaleDateString('fr-FR')})` : ''}` };
};
async function openUsers() { if (isAdmin()) location.hash = '#utilisateurs'; }
/** Page pleine de gestion des utilisateurs (#utilisateurs). */
async function renderUsers(reload = true) {
  const box = $('#uview'); if (!box || !isAdmin()) return;
  if (reload) await loadUsers();
  const P = new Map(D.personnes.map(p => [p.id, p]));
  const C = new Map(D.cercles.filter(c => !c._o).map(c => [c.id, c]));
  const st = ADM.users.map(userState);
  const n = k => st.filter(x => x.k === k).length;
  const linked = new Set(ADM.users.map(u => u.personne_id).filter(Boolean));
  const free = D.personnes.filter(p => !p._o && !linked.has(p.id));
  const shares = u => SH.donnes.filter(d => d.user === u.id && C.has(d.cercle));
  box.innerHTML = `<div class="ukpi"><span><b>${n('ok')}</b> actif${n('ok') > 1 ? 's' : ''}</span><span class="u-wait"><b>${n('wait')}</b> invitation${n('wait') > 1 ? 's' : ''} en attente</span>${n('exp') ? `<span class="u-exp"><b>${n('exp')}</b> invitation${n('exp') > 1 ? 's' : ''} expirée${n('exp') > 1 ? 's' : ''}</span>` : ''}<span><b>${ADM.users.filter(u => u.role === 'admin').length}</b> administrateur${ADM.users.filter(u => u.role === 'admin').length > 1 ? 's' : ''}</span></div>
    <div class="unew"><label class="f inline">Nouveau compte pour <select id="unew" class="psel"><option value="">— quelqu'un sans fiche —</option>${personOptions(free, '')}</select></label>${psortToggle()}<button type="button" class="pri sm" data-uact="new">Créer le compte…</button></div>
    <p class="msg" id="uerr" role="status"></p><div id="admt"></div>`;
  dataTable(box.querySelector('#admt'), [
    { label: 'Utilisateur', get: u => u.email, html: u => `<b>${esc(u.email)}</b>${u.id === S.user.id ? ' <span class="moi">vous</span>' : ''}${P.get(u.personne_id) ? `<br><button type="button" class="link note" data-uact="fiche" data-uid="${u.id}">Fiche : ${esc(P.get(u.personne_id).nom)}</button>` : ''}<br><span class="note">${u.last ? `actif le ${esc(fdt(u.last))}` : 'aucune modification pour l\'instant'}</span>` },
    { label: 'Statut', choices: true, get: u => `${u.role === 'admin' ? 'administrateur' : 'utilisateur'} · ${userState(u).t.split(' (')[0]}`, html: u => { const x = userState(u); return `<div class="chips"><span class="ubadge ${u.role === 'admin' ? 'u-admin' : ''}">${u.role === 'admin' ? 'administrateur' : 'utilisateur'}</span><span class="ubadge u-${x.k}">${esc(x.t)}</span></div>`; } },
    { label: 'Cercles partagés', get: u => shares(u).map(d => C.get(d.cercle).nom).join(', '), html: u => u.id === S.user.id ? '' : `<div class="chips">${shares(u).map(d => `<span class="chip" title="${d.droit === 'modifier' ? 'modification' : 'lecture seule'}"><i class="dot" style="background:${col(C.get(d.cercle).couleur)}"></i>${esc(C.get(d.cercle).nom)}${d.droit === 'modifier' ? ' ✎' : ''}</span>`).join('') || '<span class="note">aucun</span>'}</div>` },
  ], ADM.users, { key: 'admin2', empty: 'Aucun utilisateur.', actions: u => u.id === S.user.id ? '' : `<span class="uacts"><button type="button" class="sm" data-uact="partages" data-uid="${u.id}">Partages</button><button type="button" class="sm" data-adm="lien" data-uid="${u.id}" title="${u.active ? 'Envoyer un lien pour choisir un nouveau mot de passe' : 'Créer un nouveau lien d\'invitation'}">${u.active ? 'Mot de passe' : 'Nouveau lien'}</button><button type="button" class="sm" data-adm="role" data-uid="${u.id}">${u.role === 'admin' ? 'Retirer admin' : 'Rendre admin'}</button><button type="button" class="sm ghost danger" data-adm="supprimer" data-uid="${u.id}" title="Supprimer le compte ${esc(u.email)}" aria-label="Supprimer le compte ${esc(u.email)}">✕</button></span>` });
}
/** Cercles partagés avec un utilisateur : un droit par cercle (aucun, lecture, modification). */
function openUserShares(u) {
  const T = CT(), mine = T.order.filter(c => !c._o), cur = new Map(SH.donnes.filter(d => d.user === u.id).map(d => [d.cercle, d.droit]));
  modal(`<h3>Partages avec ${esc(u.email)}</h3>
    <p class="note">Un cercle partagé l'est avec ses sous-cercles. L'utilisateur ne voit que les personnes, évènements et liens de ces cercles.</p>
    ${mine.length ? `<table class="ushare"><tbody>${mine.map(c => `<tr><td style="padding-left:${T.depth(c.id) * 18}px"><i class="dot" style="background:${col(c.couleur)}"></i> ${esc(c.nom)}</td><td><select name="us-${esc(c.id)}" aria-label="Droit sur ${esc(c.nom)}"><option value="">aucun accès</option><option value="lire" ${cur.get(c.id) === 'lire' ? 'selected' : ''}>lecture</option><option value="modifier" ${cur.get(c.id) === 'modifier' ? 'selected' : ''}>modification</option></select></td></tr>`).join('')}</tbody></table>` : '<p>Vous n\'avez pas encore de cercle.</p>'}
    <p class="msg" id="err"></p>`,
  async () => {
    try {
      for (const c of mine) {
        const v = fm.querySelector(`[name="us-${CSS.escape(c.id)}"]`).value || null, was = cur.get(c.id) || null;
        if (v === was) continue;
        await api('share', { cercle: c.id, user: u.id, droit: v });
        SH.donnes = SH.donnes.filter(d => !(d.cercle === c.id && d.user === u.id));
        if (v) SH.donnes.push({ cercle: c.id, user: u.id, email: u.email, droit: v });
      }
    } catch (e) { fm.querySelector('#err').textContent = e.message; return false; }
    renderCircles(); renderUsers();
  }, 'Enregistrer');
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-uact]'); if (!b || !isAdmin()) return;
  const u = ADM.users.find(x => x.id === +b.dataset.uid);
  if (b.dataset.uact === 'new') { const pid = $('#unew').value; openInvite(pid || null); }
  else if (b.dataset.uact === 'partages' && u) openUserShares(u);
  else if (b.dataset.uact === 'fiche' && u) { formPerson(D.personnes.find(p => p.id === u.personne_id)); }
});
// Actions sur un compte : nouveau lien (invitation ou nouveau mot de passe), rôle, suppression.
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-adm]'); if (!b || !isAdmin()) return;
  const u = ADM.users.find(x => x.id === +b.dataset.uid); if (!u) return;
  const err = $('#uerr'); if (err) err.textContent = '';
  try {
    if (b.dataset.adm === 'lien') {
      b.disabled = true;
      const r = await api('admin_user', { id: u.id, action: 'lien' });
      showLink(u.email, r.token, u.active ? 'mdp' : 'invit');
      renderUsers();
    } else if (b.dataset.adm === 'role') {
      await api('admin_user', { id: u.id, action: 'role', role: u.role === 'admin' ? 'user' : 'admin' }); renderUsers();
    } else if (b.dataset.adm === 'supprimer') {
      if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Confirmer la suppression'; if (err) err.textContent = `Le compte ${u.email}, ses données et ses partages seront supprimés définitivement. Cliquez sur « Confirmer la suppression » pour continuer.`; return; }
      await api('admin_user', { id: u.id, action: 'supprimer' }); SH.donnes = SH.donnes.filter(d => d.user !== u.id); renderUsers(); renderCircles();
    }
  } catch (x) { b.disabled = false; if (err) err.textContent = x.message; else alertBox(x.message); }
});
if (isAdmin()) {
  $('#navusers').hidden = false;
  document.addEventListener('click', e => { const b = e.target.closest('[data-act=invite]'); if (b) openInvite(b.dataset.id); else if (e.target.closest('[data-act=users]')) { closeM(); openUsers(); } });
  loadUsers().then(() => { if (sel) panel(); });
}

/* ---------- compte (mode serveur) ---------- */
const moiId = () => (S.user?.personne_id && D.personnes.some(p => p.id === S.user.personne_id) ? S.user.personne_id : '');
const SYNC_TXT = { ok: 'Enregistré', saving: 'Enregistrement…', error: 'Non enregistré', auth: 'Reconnexion nécessaire' };
function renderAcct() {
  const el = $('#acct'); if (!S.remote) return;
  el.hidden = false;
  el.innerHTML = `<span class="sync" data-s="${sync.state}" title="${esc(sync.msg)}" role="status">${SYNC_TXT[sync.state]}</span><button type="button" data-act="acct">${esc(S.user.email)}</button>`;
}
// Données encore présentes dans ce navigateur, d'avant les comptes.
const REPRIS = KEY + '-repris';
function localToImport() {
  if (!S.remote) return null;
  try { if ((localStorage.getItem(REPRIS) || '').split(',').includes(String(S.user.id))) return null; } catch { return null; }
  const L = localData();
  return L && !L.exemple && (L.personnes.length || L.evenements.length) ? L : null;
}
function renderBanner() {
  const b = $('#banner'); const L = localToImport(); let h = '';
  if (L) h = `<div class="bn"><p><b>Ce navigateur contient des données saisies avant la création des comptes</b> (${plural(L.personnes.length, 'personne', 'personnes')}, ${plural(L.evenements.length, 'évènement', 'évènements')}). Voulez-vous les enregistrer dans votre compte ?</p><div><button class="pri" data-act="reprise">Reprendre ces données</button><button data-act="noreprise">Non merci</button></div></div>`;
  else if (S.remote && !moiId() && D.personnes.length) h = `<div class="bn"><p>Reliez votre compte à votre fiche personnelle : c'est elle qui vous représentera quand vous partagerez vos cercles.</p><div><button class="pri" data-act="acct">Choisir ma fiche</button></div></div>`;
  b.innerHTML = h;
}
const markRepris = () => { try { const v = (localStorage.getItem(REPRIS) || '').split(',').filter(Boolean); v.push(String(S.user.id)); localStorage.setItem(REPRIS, v.join(',')); } catch { /* ignoré */ } };
async function reprise() {
  const L = localToImport(); if (!L) return;
  const b = $('#banner'); b.innerHTML = '<div class="bn"><p>Reprise des données en cours…</p></div>';
  const fresh = !D.personnes.length && !D.evenements.length && !D.liens.length;
  if (fresh) Object.assign(D, { cercles: L.cercles, personnes: L.personnes, evenements: L.evenements, liens: L.liens, masques: L.masques, rejets: L.rejets, ignores: L.ignores });
  else {
    for (const c of COLLS) { const have = new Set(D[c].map(x => x.id)); for (const o of L[c]) if (!have.has(o.id)) D[c].push(o); }
    D.masques = [...new Set([...D.masques, ...L.masques])]; D.rejets = [...new Set([...D.rejets, ...L.rejets])]; D.ignores = [...new Set([...(D.ignores || []), ...L.ignores])];
  }
  D.exemple = false;
  F.cer = new Set([...D.cercles.map(c => c.id), '_']); rekeep('graphe'); pos.clear();
  commit();
  let lost = 0;
  for (const f of [...L.evenements.flatMap(e => e.fichiers), ...L.personnes.flatMap(p => p.portraits || [])]) {
    try { const blob = await localGet(f.id); if (blob) await putFile(f.id, new File([blob], f.nom, { type: f.type || blob.type })); else lost++; } catch { lost++; }
  }
  await flush();
  markRepris(); renderBanner();
  alertBoxOk(`${plural(L.personnes.length, 'personne', 'personnes')} et ${plural(L.evenements.length, 'évènement', 'évènements')} enregistrés dans votre compte.${lost ? ` ${plural(lost, 'pièce jointe n\'a', 'pièces jointes n\'ont')} pas pu être reprises.` : ''} La copie de ce navigateur reste en place ; vous pourrez l'effacer depuis Mon compte.`);
}
function openAcct() {
  const ps = [...D.personnes].sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  const cur = moiId();
  let hasLocal = false; try { hasLocal = !!localStorage.getItem(KEY); } catch { /* ignoré */ }
  modal(`<h3>Mon compte</h3>
    <p>${esc(S.user.email)}${S.user.role === 'admin' ? ' · <b>administrateur</b> <button type="button" class="sm" data-act="users">Gérer les utilisateurs</button> <button type="button" class="sm" data-act="srvbackup" title="Toutes les tables et toutes les pièces jointes, dans un fichier .zip">Sauvegarde du serveur</button>' : ''}</p>
    <label>Ma fiche <select name="moi" class="psel"><option value="">— non reliée —</option>${personOptions(ps, cur)}</select></label> ${psortToggle()}
    <p class="note">La personne qui vous représente dans vos cercles.</p>
    ${lookHTML()}
    <fieldset><legend>Changer le mot de passe</legend>
      <label>Mot de passe actuel <input name="pa" type="password" autocomplete="current-password"></label>
      <label>Nouveau (10 caractères minimum) <input name="pn" type="password" autocomplete="new-password"></label>
      <label>Nouveau, à nouveau <input name="pn2" type="password" autocomplete="new-password"></label>
      <p class="note">Vos autres appareils mémorisés seront déconnectés.</p>
    </fieldset>
    <fieldset><legend>Appareils mémorisés</legend><div id="devs" class="note">Chargement…</div></fieldset>
    ${S.user.role === 'admin' ? '<fieldset><legend>E-mails de l\'application</legend><div id="mailcfg" class="note">Chargement…</div></fieldset>' : ''}
    <p class="note"><button type="button" class="sm ghost" data-act="privacy">Confidentialité et vos droits</button> <button type="button" class="sm ghost danger" data-act="delme">Supprimer mon compte</button></p>
    ${hasLocal ? '<p class="note">Une ancienne copie des données est conservée dans ce navigateur. <button type="button" class="sm" data-act="clearlocal">L\'effacer de ce navigateur</button></p>' : ''}
    <p class="msg" id="err"></p>`,
  async f => {
    const err = $('#err');
    try {
      if (f.moi.value !== cur) { const r = await api('profile', { personne_id: f.moi.value || null }); S.user = r.user; }
      if (f.pa.value || f.pn.value) {
        if (f.pn.value.length < 10) { err.textContent = 'Le nouveau mot de passe doit faire au moins 10 caractères.'; return false; }
        if (f.pn.value !== f.pn2.value) { err.textContent = 'Les deux nouveaux mots de passe ne sont pas identiques.'; return false; }
        await api('password', { actuel: f.pa.value, nouveau: f.pn.value });
      }
    } catch (e) { err.textContent = e.message; return false; }
    renderBanner(); all(); if (sel && !String(sel).startsWith('ev:')) panel();
  }, 'Enregistrer', false, '<button type="button" class="ghost danger" data-act="logout">Se déconnecter</button>');
  lookBind(); devicesBox();
  if (S.user.role === 'admin') mailBox();
}
/** Appareils où l'option « Se souvenir de moi » a été cochée : on peut les oublier un par un ou tous sauf celui-ci. */
async function devicesBox(r) {
  const box = fm.querySelector('#devs'); if (!box) return;
  try { r ??= await api('appareils'); } catch (e) { box.textContent = e.message; return; }
  const L = r.appareils, autres = L.filter(d => !d.ici).length;
  box.innerHTML = L.length ? `<ul class="devs">${L.map(d => `<li><b>${esc(d.nom)}</b>${d.ici ? ' <span class="moi">cet appareil</span>' : ''}<br><span>depuis le ${esc(fdt(d.depuis))} · dernière connexion le ${esc(fdt(d.vu))}</span> <button type="button" class="sm ghost" data-dev="${esc(d.id)}">Oublier</button></li>`).join('')}</ul>
    ${autres ? `<button type="button" class="sm" data-dev="autres">Déconnecter les ${autres > 1 ? `${autres} autres appareils` : 'autres appareils'}</button>` : ''}`
    : 'Aucun appareil mémorisé. Cochez « Se souvenir de moi » à la connexion pour ne plus avoir à saisir votre mot de passe sur un appareil.';
  box.querySelectorAll('[data-dev]').forEach(b => b.addEventListener('click', async () => {
    try { devicesBox(await api('appareils', { oublier: b.dataset.dev })); } catch (e) { box.textContent = e.message; }
  }));
}
/** Administrateur : adresse d'expédition des e-mails (mot de passe oublié, lien de connexion, rappels) et e-mail d'essai. */
async function mailBox(r, msg = '') {
  const box = fm.querySelector('#mailcfg'); if (!box) return;
  try { r ??= await api('mail_cfg'); } catch (e) { box.textContent = e.message; return; }
  box.innerHTML = `<label>Adresse d'expédition <input id="mfrom" type="email" value="${r.perso ? esc(r.from) : ''}" placeholder="${esc(r.from)}" autocomplete="off"></label>
    <p>Elle doit exister dans votre espace LWS (rubrique e-mails), sinon les messages risquent d'être refusés ou classés en indésirables. Laissez vide pour ${esc(r.from)}.</p>
    ${r.site ? `<p>Les liens envoyés mènent à ${esc(r.site)}.</p>` : ''}
    <p><button type="button" class="sm" id="msave">Enregistrer l'adresse</button> <button type="button" class="sm" id="mtest">M'envoyer un e-mail d'essai</button></p>
    <p class="msg" id="mmsg">${esc(msg)}</p>`;
  const go = async (body, ok) => {
    box.querySelector('#mmsg').textContent = 'Envoi…';
    try { mailBox(await api('mail_cfg', body), ok); } catch (e) { box.querySelector('#mmsg').textContent = e.message; }
  };
  box.querySelector('#msave').onclick = () => go({ from: box.querySelector('#mfrom').value.trim() }, 'Adresse enregistrée.');
  box.querySelector('#mtest').onclick = () => go({ from: box.querySelector('#mfrom').value.trim(), test: true }, `E-mail d'essai envoyé à ${S.user.email}. S'il n'arrive pas, regardez dans les indésirables.`);
}
function deleteMe() {
  modal(`<h3>Supprimer mon compte</h3>
    <p>Votre compte et <b>toutes les données qu'il contient</b> (personnes, cercles, évènements, liens, images et documents) seront effacés du serveur, ainsi que vos partages. C'est définitif.</p>
    <p class="note">Pensez à télécharger d'abord vos données et vos fichiers (onglet Données) si vous voulez en garder une copie.</p>
    <label>Votre mot de passe, pour confirmer <input name="pw" type="password" autocomplete="current-password" required></label>
    <p class="msg" id="err"></p>`,
  async f => {
    try { await api('delete_me', { password: f.pw.value }); } catch (e) { $('#err').textContent = e.message; return false; }
    try { localStorage.removeItem(KEY); } catch { /* ignoré */ }
    clearLocal().catch(() => {});
    location.reload();
  }, 'Supprimer définitivement');
}
async function logout() {
  await flush();
  if (pending() && !confirm('Des modifications ne sont pas encore enregistrées sur le serveur. Se déconnecter quand même ?')) return;
  try { await api('logout', {}); } catch { /* ignoré */ }
  try { await caches?.delete('cercles-api'); } catch { /* ignoré */ }
  location.reload();
}
if (S.remote) {
  onSync(renderAcct); renderAcct(); renderBanner();
  $('#dnote').textContent = 'Vos données sont enregistrées sur le serveur, dans votre compte, images et documents compris. Le téléchargement des données et des fichiers vous en donne une copie sur votre ordinateur.';
  addEventListener('beforeunload', e => { if (pending()) { flush(); e.preventDefault(); } });
  document.addEventListener('click', e => {
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'acct') openAcct();
    else if (a === 'logout') logout();
    else if (a === 'delme') deleteMe();
    else if (a === 'srvbackup') location.href = 'api/index.php?a=backup';
    else if (a === 'reprise') reprise();
    else if (a === 'noreprise') { markRepris(); renderBanner(); }
    else if (a === 'clearlocal') ask('Effacer la copie des données conservée dans ce navigateur ? Celles de votre compte ne changent pas.', () => { try { localStorage.removeItem(KEY); } catch { /* ignoré */ } clearLocal().catch(() => {}); });
  });
}

document.addEventListener('click', e => { if (e.target.closest('[data-act=privacy]')) modal(privacyHTML({ remote: S.remote, contact: S.contact }), null); });

export { acctBtn, isAdmin, moiId, renderUsers, shareHTML, shareText, sharedBy };
