import * as d3 from 'd3';
import { today, inCircle, LINK_TYPES, LINK_CATS, roleOf, searchText, sample } from './model.js';
import { startTour, tourSeen } from './tour.js';
import { S } from './server.js';
import { deleteFiles, forgetURL } from './files.js';
import { initRelations } from './relations.js';
import { deducedPairs } from './review.js';
import { initMap } from './map.js';
import { psort, setPsort, resortSelects, personLabel } from './psort.js';
import { initFold } from './fold.js';
import { initPrefs } from './prefs.js';
import { initBlocks, initTabs } from './blocks.js';
import { keep } from './keep.js';
import { initSkip } from './a11y.js';
import { initSearch } from './search.js';
import { toGedcom } from './gedcom.js';
import { visFilter, toggleVis, setVisShown, VIS_IDS } from './visibility.js';
import { $, CT, D, F, ask, avatar, cById, closeM, esc, fdate, fm, hooks, initials, modal, ov, pById, pColor, plural, save, setBackTo } from './ui/core.js';
import { GV, V, clearSel, drawGraph, filters, focusNode, fsExit, hl, pos, sel, setHLPATH, setSel, setSelL, svg, zoom } from './ui/graphe.js';
import { isDirect, kinTools, openReview, panel } from './ui/fiche.js';
import { renderPeople } from './ui/personnes.js';
import { CH, EV, openDay, openEvent, renderAnniv, renderCal, renderChrono, renderEvents } from './ui/evenements.js';
import { openPath, printChrono, printPage, printPerson, showPathInGraph } from './ui/impression.js';
import { doRestore, doUndo, download, icsAct, openHist, renderStats, renderSuivi, reset } from './ui/donnees.js';
import { openMembers, renderCircles } from './ui/cercles.js';
import { openCase, openDup, openIncoh, openLinks, renderQuality, reopenReview } from './ui/qualite.js';
import { renderKpi } from './ui/indicateurs.js';
import { formCircle, formEvent, formLink, formPerson } from './ui/formulaires.js';
import { isAdmin, renderUsers } from './ui/compte.js';

Object.assign(hooks, { fsExit, reopenReview });

function all() { renderStats(); filters(); renderPeople(); renderEvents(); renderCircles(); if (view === 'indicateurs') renderKpi(); if (view === 'graphe') drawGraph(); if (view === 'arbre') REL.render(); if (view === 'anniversaires') renderAnniv(); if (view === 'chronologie') renderChrono(); if (view === 'carte') MAP.render(); }
function commit() { save(); all(); }

/* ---------- actions ---------- */
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return; const id = b.dataset.id, a = b.dataset.act;
  if (!ov.hidden && ['dup', 'inc', 'lnk'].includes(fm.dataset.review) && ['ep', 'el'].includes(a)) setBackTo(fm.dataset.review);
  const P = () => D.personnes.find(x => x.id === id), E = () => D.evenements.find(x => x.id === id);
  ({
    np: () => formPerson(), ne: () => formEvent(), nc: () => formCircle(), nl: () => formLink(null, id),
    imc: () => $('#cfile').click(), gedimp: () => $('#gfile').click(), gedexp: () => download(`cercles-${today()}.ged`, toGedcom(D), 'text/plain;charset=utf-8'),
    ep: () => P() && formPerson(P()), ee: () => { const r = id.startsWith('ev:') ? D.evenements.find(x => 'ev:' + x.id === id) : E(); r && formEvent(r); },
    ec: () => { const c = D.cercles.find(x => x.id === id); c && formCircle(c); }, el: () => { const l = D.liens.find(x => x.id === id); l && formLink(l); },
    dp: () => ask(`Supprimer <b>${esc(P()?.nom)}</b> ? Cette personne sera retirée de tous les évènements et liens.`, () => { const fids = (P()?.portraits || []).map(x => x.id); deleteFiles(fids).catch(() => {}); fids.forEach(forgetURL); D.personnes = D.personnes.filter(x => x.id !== id); D.evenements.forEach(x => { x.participants = x.participants.filter(y => y !== id); }); D.liens = D.liens.filter(x => x.a !== id && x.b !== id); commit(); }),
    de: () => ask(`Supprimer l'évènement <b>${esc(E()?.titre)}</b> ?`, () => { const ids = E()?.fichiers.map(f => f.id) || []; D.evenements = D.evenements.filter(x => x.id !== id); F.ev?.delete(id); commit(); deleteFiles(ids).catch(() => {}); ids.forEach(forgetURL); }),
    dc: () => ask(`Supprimer le cercle <b>${esc(D.cercles.find(x => x.id === id)?.nom)}</b> ? Les personnes restent, seul le classement disparaît.${CT().kids(id).length ? ' Ses sous-cercles remontent d\'un niveau.' : ''}`, () => { const up = CT().parent(id); for (const x of D.cercles) if (x.parent === id) x.parent = up; D.cercles = D.cercles.filter(x => x.id !== id); D.personnes.forEach(p => { p.cercles = p.cercles.filter(c => c !== id); }); D.evenements.forEach(x => { if (x.cercle === id) x.cercle = ''; }); commit(); }),
    dl: () => ask((() => { const l = D.liens.find(x => x.id === id), Pm = pById(); return l ? `Supprimer la relation <b>${esc(Pm.get(l.a)?.nom)} est ${esc(roleOf(l, l.a))} ${esc(Pm.get(l.b)?.nom)}</b> ?` : 'Supprimer cette relation ?'; })(), () => { D.liens = D.liens.filter(x => x.id !== id); commit(); }),
    sel: () => focusNode(id), unsel: () => clearSel(),
    show: () => { if (!ov.hidden) closeM(); showPerson(id); },
    evall: () => { F.ev = null; filters(); drawGraph(); },
    lkx: () => { setSelL(null); hl(); panel(); },
    pathg: () => showPathInGraph(), pathx: () => { setHLPATH(null); hl(); panel(); },
    review: () => openReview(), cmembers: () => openMembers(id), qdup: () => openDup(), qcase: () => openCase(), qinc: () => openIncoh(), icsdl: () => icsAct('icsdl'), icscopy: () => icsAct('icscopy'), icsnew: () => icsAct('icsnew'), icsdel: () => icsAct('icsdel'), restore: () => doRestore(id), hist: () => openHist(0), histp: () => openHist(+id), undo: () => doUndo(id), pprint: () => printPerson(id), path: () => openPath(id || ''), chprint: () => printChrono(), tprint: () => REL.printTree(), qlnk: () => openLinks(),
    oe: () => openEvent(id), day: () => openDay(id), nedate: () => formEvent(null, id),
    gomonth: () => { EV.vue = 'mois'; EV.m = +id; renderEvents(); },
    calprev: () => { if (EV.vue === 'mois') { EV.m--; if (EV.m < 0) { EV.m = 11; EV.y--; } } else EV.y--; renderCal(); },
    calnext: () => { if (EV.vue === 'mois') { EV.m++; if (EV.m > 11) { EV.m = 0; EV.y++; } } else EV.y++; renderCal(); },
    caltoday: () => { const d = new Date(); EV.y = d.getFullYear(); EV.m = d.getMonth(); renderCal(); },
    evgraph: () => { closeM(); Object.assign(F, { mode: 'b', ev: null, type: '', from: '', to: '' }); setSel('ev:' + id); location.hash === '#graphe' ? (filters(), drawGraph()) : (location.hash = 'graphe', filters()); },
    cgt: () => { F.cg.has(id) ? F.cg.delete(id) : F.cg.add(id); filters(); drawGraph(); $(`#filters [data-act=cgt][data-id="${id}"]`)?.focus(); },
    lgt: () => { F.lg.has(id) ? F.lg.delete(id) : F.lg.add(id); filters(); drawGraph(); $(`#filters [data-act=lgt][data-id="${id}"]`)?.focus(); },
    cgall: () => { F.cg = new Set(D.cercles.filter(c => CT().kids(c.id).length).map(c => c.id)); filters(); drawGraph(); },
    cgnone: () => { F.cg = new Set(); filters(); drawGraph(); },
    lgall: () => { F.lg = new Set(LINK_CATS.map(c => c.id)); filters(); drawGraph(); }, lgnone: () => { F.lg = new Set(); filters(); drawGraph(); },
    cerall: () => { F.cer = new Set([...D.cercles.map(c => c.id), '_']); filters(); drawGraph(); },
    cernone: () => { F.cer = new Set(); filters(); drawGraph(); },
    ltall: () => { F.types = new Set(LINK_TYPES.map(t => t.id)); filters(); drawGraph(); }, ltnone: () => { F.types = new Set(); filters(); drawGraph(); },
    freset: () => { setVisShown(VIS_IDS); Object.assign(F, { cer: new Set([...D.cercles.map(c => c.id), '_']), ev: null, from: '', to: '', mode: 'p', minW: 1, types: new Set(LINK_TYPES.map(t => t.id)), ded: false, lk: false, grp: true, iso: false, type: '' }); setSel(null); filters(); drawGraph(); }, evnone: () => { F.ev = new Set(); filters(); drawGraph(); },
  })[a]?.();
});
// Textes de recherche des listes Personnes et Évènements, gardés eux aussi.
keep('recherche', {}, { out: () => ({ qp: $('#qp').value, qe: $('#qe').value }), back: (o, x) => { $('#qp').value = x.qp || ''; $('#qe').value = x.qe || ''; } });
$('#qp').addEventListener('input', renderPeople); $('#qe').addEventListener('input', renderEvents);
$('#te-type').addEventListener('change', e => { EV.type = e.target.value; renderEvents(); });
for (const b of document.querySelectorAll('[data-vue]')) b.addEventListener('click', () => { EV.vue = b.dataset.vue; renderEvents(); });
$('#find').addEventListener('change', e => { const v = e.target.value.trim().toLowerCase(); if (!v) return; const p = D.personnes.find(x => x.nom.toLowerCase() === v || personLabel(x, 'nom').toLowerCase() === v || personLabel(x, 'prenom').toLowerCase() === v) || D.personnes.find(x => x.nom.toLowerCase().includes(v)); if (p) showPerson(p.id); });
/**
 * Afficher une personne (recherche, liens des fiches et des listes) : elle devient la personne de la fiche et le graphe
 * se recentre sur elle. Si elle sort des critères d'affichage, elle apparaît en grisé sans changer les filtres.
 */
let SHOWID = null;
function showPerson(id) {
  if (!D.personnes.some(p => p.id === id)) return;
  setHLPATH(null); setSelL(null); setSel(id); CUR = id;
  if (view !== 'graphe') { SHOWID = id; location.hash = 'graphe'; return; }
  if (V?.byId.has(id)) { focusNode(id); setTimeout(() => centerGraph(400), 600); return; }
  drawGraph(); centerGraph(300); setTimeout(() => centerGraph(400), 700);
}
/** Recentrer : la personne (ou l'évènement) de la fiche au milieu, sinon tout le graphe. */
function centerGraph(ms = 500) {
  if (!svg || view !== 'graphe') return;
  const n = sel && V?.byId.get(sel), k = d3.zoomTransform(svg.node()).k;
  svg.transition().duration(ms).call(zoom.transform, n && n.x != null ? d3.zoomIdentity.scale(Math.max(k, 1)).translate(-n.x, -n.y) : d3.zoomIdentity);
}
$('#fit').addEventListener('click', () => centerGraph());
$('#reheat').addEventListener('click', () => { pos.clear(); drawGraph(); });

/* ---------- navigation ---------- */
const MAP = initMap({ getD: () => D, tree: () => CT(), inCircle, esc, plural, avatar: (p, s, C) => avatar(p, s, C), cById });
const REL = initRelations({ printPage: (h, o) => printPage(h, o), modal: (...a) => modal(...a), kinTools, isDirect, openReview, rejets: () => new Set(D.rejets), countDeduced: () => deducedPairs(D).length, getD: () => D, esc, avatar: (p, s) => avatar(p, s), pColor: p => pColor(p), initials, onChange: () => commit(), onShow: id => showPerson(id) });
const VIEWS = ['graphe', 'arbre', 'personnes', 'evenements', 'anniversaires', 'chronologie', 'carte', 'indicateurs', 'cercles', 'donnees', 'utilisateurs']; let view = '';
// Personne sélectionnée, gardée d'un onglet à l'autre (fiche du graphe, personne centrale de l'arbre, chronologie).
let CUR = null;
function keepPerson(from) {
  if (SHOWID) { CUR = SHOWID; SHOWID = null; return; }
  if (from === 'graphe' && sel && !sel.startsWith('ev:')) CUR = sel;
  else if (from === 'arbre' && REL.state.root) CUR = REL.state.root;
  else if (from === 'chronologie' && CH.personne) CUR = CH.personne;
}
// Onglet ouvert et personne (ou évènement) de la fiche gardés : l'application se rouvre là où on l'avait laissée.
keep('session', {}, {
  out: () => {
    const p = view === 'graphe' && sel && !sel.startsWith('ev:') ? sel : view === 'arbre' && REL.state.root ? REL.state.root : view === 'chronologie' && CH.personne ? CH.personne : CUR;
    return { view, cur: p || null, ev: view === 'graphe' && sel?.startsWith('ev:') ? sel : null };
  },
  back: (o, x) => {
    if (typeof x.ev === 'string' && D.evenements.some(e => 'ev:' + e.id === x.ev)) setSel(x.ev);
    else if (typeof x.cur === 'string' && D.personnes.some(p => p.id === x.cur)) CUR = x.cur;
    // Sans adresse précise (#…), on rouvre le dernier onglet.
    if (!location.hash && VIEWS.includes(x.view)) history.replaceState(null, '', location.pathname + location.search + '#' + x.view);
  },
});
function route() { const h = location.hash.slice(1) === 'relations' ? 'graphe' : location.hash.slice(1); keepPerson(view); view = VIEWS.includes(h) && (h !== 'utilisateurs' || isAdmin()) ? h : 'graphe';
  if (CUR && D.personnes.some(p => p.id === CUR)) { if (view === 'graphe') setSel(CUR); else if (view === 'arbre') REL.state.root = CUR; else if (view === 'chronologie' && CH.personne) CH.personne = CUR; } for (const v of VIEWS) $('#v-' + v).hidden = v !== view; for (const a of document.querySelectorAll('#nav a')) a.toggleAttribute('aria-current', a.getAttribute('href') === '#' + view); $('#ncur').textContent = document.querySelector(`#nav a[href="#${view}"]`)?.textContent || ''; $('.nrow').classList.remove('open'); $('#nmenu').setAttribute('aria-expanded', 'false'); if (view === 'graphe') { drawGraph(); if (sel && !GV.fresh) setTimeout(() => centerGraph(400), 700); GV.fresh = false; } if (view === 'arbre') REL.render(true); if (view === 'indicateurs') renderKpi(); if (view === 'donnees') { renderQuality(); renderSuivi(); } if (view === 'anniversaires') renderAnniv(); if (view === 'chronologie') renderChrono(); if (view === 'carte') MAP.render(); if (view === 'utilisateurs') renderUsers(); }
addEventListener('hashchange', () => { fsExit(); route(); });
// Niveaux de visibilité affichés dans les graphes (communs au graphe et aux relations).
document.addEventListener('click', e => {
  const b = e.target.closest('[data-vis]'); if (!b) return;
  toggleVis(b.dataset.vis);
  for (const x of document.querySelectorAll('.visf')) x.outerHTML = visFilter();
  if (view === 'graphe') drawGraph(); if (view === 'arbre') REL.render();
});
// Tri des listes de personnes (prénom / nom), pour toutes les listes ouvertes et les suivantes.
document.addEventListener('click', e => {
  if (!e.target.closest('[data-ptri]')) return;
  e.preventDefault(); setPsort(psort() === 'nom' ? 'prenom' : 'nom');
  resortSelects(document, pById()); renderStats();
  if (view === 'arbre') REL.render();
});

new ResizeObserver(() => { if (view !== 'graphe' || !svg) return; const f = $('#fig'); svg.attr('viewBox', [-f.clientWidth / 2, -f.clientHeight / 2, f.clientWidth, f.clientHeight]); }).observe($('#fig'));
initFold();
initPrefs();
initBlocks($('#filters'));
initTabs($('#filters'));
initSkip();
initSearch({ getD: () => D, esc, searchText, fdate, act: (a, id) => { const b = Object.assign(document.createElement('button'), { hidden: true }); b.dataset.act = a; b.dataset.id = id; document.body.append(b); b.click(); b.remove(); } });
{ let t; addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => { if (view === 'graphe') drawGraph(); if (view === 'arbre') REL.render(); }, 120); }); }
$('#nmenu').addEventListener('click', () => { const o = $('.nrow').classList.toggle('open'); $('#nmenu').setAttribute('aria-expanded', String(o)); });
renderStats(); filters(); renderPeople(); renderEvents(); renderCircles(); route();

// Visite guidée : d'elle-même pour un nouvel utilisateur (compte neuf, ou carnet vide / exemple dans le navigateur), sinon à la demande.
const ownEmpty = () => !['personnes', 'evenements', 'liens'].some(c => D[c].some(x => !x._o));
const tourCtx = { canSample: ownEmpty, loadSample: () => { if (ownEmpty()) reset(sample(), true); } };
document.addEventListener('click', e => { if (e.target.closest('[data-tour-start]')) startTour(tourCtx); });
if (!tourSeen() && (S.remote ? S.data.vide : D.exemple || !D.personnes.length)) setTimeout(() => { if (ov.hidden && !document.getElementById('login')?.offsetParent) startTour(tourCtx); }, 900);

export { MAP, REL, all, commit, view };
