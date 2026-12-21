// Socle commun : données (D), enregistrement, filtres du graphe, petites fonctions d'affichage et fenêtres.
import { KEY, uid, col, norm, sample, circleTree, LINK_TYPES, birthInfo } from '../model.js';
import { photoSrc } from '../photourl.js';
import { setRemote } from '../files.js';
import { S, COLLS, startSync, schedule, flush, loginScreen, remoteFiles } from '../server.js';
import { keep, snapshot, restoreInto } from '../keep.js';

// Fonctions d'autres modules appelées par les fenêtres ; branchées par main.js (évite les imports circulaires au chargement).
const hooks = { fsExit: () => {}, reopenReview: () => {} };

const $ = s => document.querySelector(s);
const fold = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Format réutilisé et dates déjà écrites gardées : toLocaleDateString refait tout son travail à chaque appel.
const DFMT = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }), FD = new Map();
const fdate = s => { if (!s) return ''; let t = FD.get(s); if (t === undefined) { const [y, m, d] = s.split('-').map(Number); t = DFMT.format(new Date(y, m - 1, d)); if (FD.size > 5000) FD.clear(); FD.set(s, t); } return t; };
const plural = (n, a, b) => `${n} ${n > 1 ? b : a}`;
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

const emptyData = () => ({ cercles: [{ id: uid(), nom: 'Famille', couleur: '#e0533c' }, { id: uid(), nom: 'Amis', couleur: '#1c9a85' }, { id: uid(), nom: 'Professionnel', couleur: '#3a6bd4' }], personnes: [], evenements: [], liens: [], masques: [], rejets: [], ignores: [], exemple: false });
const localData = () => { try { const s = localStorage.getItem(KEY); return s ? norm(JSON.parse(s)) : null; } catch { return null; } };
let D;
if (S.remote) {
  // Mode serveur : les données du compte. Rien n'est écrit dans le navigateur.
  const base = norm(S.data); base.exemple = false;
  // norm() ne garde que les champs connus : on remet les marques de partage (_o propriétaire, _w modifiable).
  for (const c of COLLS) (S.data[c] || []).forEach((o, i) => { if (o._o) Object.assign(base[c][i], { _o: o._o, _w: !!o._w }); });
  // Compte neuf : cercles de départ, sauf s'il reçoit déjà des cercles partagés.
  D = S.data.vide && !base.cercles.length ? emptyData() : structuredClone(base);
  setRemote(remoteFiles);
  startSync(() => D, base, async () => {
    const u = await loginScreen('Votre session a expiré. Reconnectez-vous pour enregistrer vos modifications.');
    if (u.id !== S.user?.id) location.reload(); else flush();
  });
} else D = localData() || sample();
let saveWarned = false;
const save = () => {
  if (S.remote) { schedule(); return; }
  try { localStorage.setItem(KEY, JSON.stringify(D)); saveWarned = false; }
  catch {
    if (!saveWarned) alertBox('Le navigateur refuse d\'enregistrer : l\'espace de stockage est plein (souvent à cause des photos). Exportez vos données, puis retirez quelques photos.');
    saveWarned = true;
  }
};

// cg : cercles regroupés (leurs sous-cercles fondus dedans) ; lg : catégories de liens regroupées (un trait par paire).
const F = { cer: new Set([...D.cercles.map(c => c.id), '_']), ev: null, from: '', to: '', mode: 'p', minW: 1, types: new Set(LINK_TYPES.map(t => t.id)), ded: false, lk: false, dist: false, grp: true, iso: false, type: '', cg: new Set(), lg: new Set() };
// Filtres du graphe gardés d'une visite à l'autre. Cercles et évènements sont gardés comme « décochés » : un cercle ou un évènement créé ensuite reste visible.
const allCer = () => [...D.cercles.map(c => c.id), '_'];
keep('graphe', F, {
  out: o => ({ ...snapshot(o, ['cer', 'ev']), cerOff: allCer().filter(id => !o.cer.has(id)), evOff: o.ev ? D.evenements.map(e => e.id).filter(id => !o.ev.has(id)) : null }),
  back: (o, x) => {
    restoreInto(o, x, ['cer', 'ev']);
    if (Array.isArray(x.cerOff)) { const off = new Set(x.cerOff); o.cer = new Set(allCer().filter(id => !off.has(id))); }
    if (Array.isArray(x.evOff)) { const off = new Set(x.evOff); o.ev = new Set(D.evenements.map(e => e.id).filter(id => !off.has(id))); }
  },
});
const pById = () => new Map(D.personnes.map(p => [p.id, p]));
const cById = () => new Map(D.cercles.map(c => [c.id, c]));
// Cercles imbriqués : ordre parents → enfants, avec retrait selon la profondeur.
const CT = () => circleTree(D.cercles);
const indent = (T, c) => '\u2003'.repeat(T.depth(c.id));
const circleOptions = (selected = '', T = CT()) => T.order.map(c => `<option value="${esc(c.id)}" ${c.id === selected ? 'selected' : ''}>${indent(T, c)}${esc(c.nom)}</option>`).join('');
const pColor = (p, C = cById()) => { const c = p.cercles.find(x => C.has(x)); return c ? col(C.get(c).couleur) : '#8a90a0'; };
const initials = nom => nom.split(/[\s-]+/).filter(Boolean).map(w => w[0]).slice(0, 2).join('').toUpperCase();
const avatar = (p, size = 40, C) => `<span class="ava" style="--s:${size}px;--c:${pColor(p, C)}" aria-hidden="true">${p.photo ? `<img src="${esc(photoSrc(p.photo))}" alt="">` : esc(initials(p.nom))}</span>`;
const dayText = s => { const b = birthInfo(s); return b ? `${b.jour} ${MOIS[b.mois - 1]}${b.annee ? ' ' + b.annee : ''}` : ''; };
const birthText = (s, deces) => {
  const b = birthInfo(s); if (!b) return '';
  if (deces) return dayText(s);
  const date = `${b.jour} ${MOIS[b.mois - 1]}${b.annee ? ' ' + b.annee : ''}`;
  const quand = b.jours === 0 ? 'anniversaire aujourd\'hui' : b.jours === 1 ? 'anniversaire demain' : `anniversaire dans ${b.jours} jours`;
  return `${date}${b.age != null ? ` (${b.age} ans)` : ''}${b.jours <= 30 ? ` · ${quand}` : ''}`;
};

function pairs(evs, ok) { const m = new Map(); for (const e of evs) { const ps = [...new Set(e.participants)].filter(ok); for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) { const [a, b] = ps[i] < ps[j] ? [ps[i], ps[j]] : [ps[j], ps[i]]; const k = a + '|' + b; if (!m.has(k)) m.set(k, { a, b, evs: [] }); m.get(k).evs.push(e); } } return m; }

let backTo = null;

/* ---------- fenêtres ---------- */
const ov = $('#ov'), fm = $('#fm'); let onOk = null;
// Élément qui avait le focus avant la fenêtre : il le retrouve à la fermeture.
let opener = null;
function modal(html, ok, label = 'Enregistrer', wide = false, del = '') {
  hooks.fsExit();
  if (ov.hidden) opener = document.activeElement;
  fm.dataset.review = '';
  fm.classList.toggle('wide', wide);
  fm.classList.remove('tpfull', 'agefull');
  fm.innerHTML = html + `<div class="acts">${del ? `<span class="del">${del}</span>` : ''}<button type="button" class="ghost" data-x>${ok ? 'Annuler' : 'Fermer'}</button>${ok ? `<button class="pri">${label}</button>` : ''}</div>`;
  fm.setAttribute('aria-label', fm.querySelector('h3')?.textContent.trim() || 'Fenêtre');
  onOk = ok; ov.hidden = false; fm.querySelector('input:not([type=checkbox]):not([type=file]),select,textarea,.pri')?.focus();
}
const delBtn = (act, id, label) => `<button type="button" class="ghost danger" data-act="${act}" data-id="${esc(id)}">${label}</button>`;
function closeM() {
  ov.hidden = true; onOk = null;
  const r = backTo; backTo = null;
  if (r && fm.dataset.review !== r) setTimeout(() => { if (ov.hidden) hooks.reopenReview(r); });
  setTimeout(() => { if (ov.hidden && opener?.isConnected && (document.activeElement === document.body || ov.contains(document.activeElement))) opener.focus(); if (ov.hidden) opener = null; });
}
// Tabulation gardée dans la fenêtre ouverte.
document.addEventListener('keydown', e => {
  if (e.key !== 'Tab' || ov.hidden) return;
  const f = [...fm.querySelectorAll('button,input,select,textarea,a[href],[tabindex="0"]')].filter(x => !x.disabled && !x.hidden && x.type !== 'hidden' && x.offsetParent !== null);
  if (!f.length) return;
  const [a, z] = [f[0], f[f.length - 1]];
  if (!fm.contains(document.activeElement)) { e.preventDefault(); a.focus(); }
  else if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
  else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
});
fm.addEventListener('submit', async e => { e.preventDefault(); if (onOk && (await onOk(fm.elements)) !== false) closeM(); });
fm.addEventListener('click', e => { if (e.target.closest('[data-x]')) closeM(); });
ov.addEventListener('click', e => { if (e.target === ov) closeM(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !ov.hidden) closeM(); });
const ask = (msg, fn, label = 'Supprimer') => modal(`<h3>Confirmer</h3><p>${msg}</p>`, () => { fn(); }, label);
function alertBox(msg) { modal(`<h3>Attention</h3><p>${esc(msg)}</p>`, null); }
const circleBoxes = sel => (T => T.order.map(c => `<label class="ck" style="margin-left:${T.depth(c.id) * 18}px"><input type="checkbox" name="c" value="${esc(c.id)}" ${sel.includes(c.id) ? 'checked' : ''}><i class="dot" style="background:${col(c.couleur)}"></i>${esc(c.nom)}</label>`).join(''))(CT()) || '<p class="note">Créez d\'abord un cercle.</p>';
const checked = name => [...fm.querySelectorAll(`[name=${name}]:checked`)].map(x => x.value);

function setBackTo(v) { backTo = v; }
function setD(v) { D = v; }
export { $, CT, D, F, MOIS, alertBox, ask, avatar, birthText, cById, checked, circleBoxes, circleOptions, closeM, dayText, delBtn, emptyData, esc, fdate, fm, fold, hooks, indent, initials, localData, modal, ov, pById, pColor, pairs, plural, save, setBackTo, setD };
