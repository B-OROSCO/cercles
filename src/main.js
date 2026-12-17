import * as d3 from 'd3';
import { KEY, uid, col, today, norm, normPerson, sample, DATE_TYPES, DT, dateLabel, normDates, circleTree, inCircle, LINK_TYPES, LT, LINK_CATS, linkCat, byLinkCat, linkTypeOptions, EVENT_TYPES, ET, guessEventType, linkLabel, roleOf, normBirth, birthInfo, nameKey, searchText, displayName, firstName, ageOf, birthNameText } from './model.js';
import { parseContacts } from './contacts.js';
import { putFile, deleteFiles, clearFiles, fileURL, forgetURL, exportFiles, importFiles, persist, isImage, isViewable, fmtSize, MAX_SIZE, setRemote, localGet, clearLocal } from './files.js';
import { S, COLLS, api, startSync, schedule, flush, pending, onSync, onRevert, sync, loginScreen, remoteFiles } from './server.js';
import { privacyHTML } from './privacy.js';
import { buildFamily, relatives, kin } from './kinship.js';
import { initRelations, LINK_COLORS } from './relations.js';
import { dataTable } from './table.js';
import { kpis } from './kpi.js';
import { deducedPairs, confirmLink, pairKey } from './review.js';
import { RESEAUX, RS, normReseaux, guessReseau, reseauURL, reseauText } from './social.js';
import { initMap } from './map.js';
import { normAddress, regionOfCP, isFrance, deptName, deptOfCP } from './geo.js';
import { casedNames, casingChanges, duplicates, mergePersons, inconsistencies, duplicateLinks, cleanLinks } from './quality.js';
import { psort, setPsort, personOptions, psortToggle, resortSelects, sortPeople, personLabel } from './psort.js';
import { timeline, KINDS, typeName } from './timeline.js';
import { shortestPath } from './path.js';
import { icsCalendar } from './ics.js';
import { initFold } from './fold.js';
import { initPrefs } from './prefs.js';
import { initBlocks, initTabs } from './blocks.js';
import { CAT_COLORS, circleRep, groupLinks } from './groups.js';
import { keep, snapshot, restoreInto, rekeep } from './keep.js';
import { initSearch } from './search.js';
import { toGedcom, parseGedcom } from './gedcom.js';
import { VIS, visOf, visBadge, nextVis, visFilter, visPicker, visVisible, toggleVis, setVisShown, VIS_IDS } from './visibility.js';
import { syncUnions, unionMismatches, fillMissingUnions, setUnionDates, datesText } from './unions.js';
import { monthWeeks, birthdaysIn, unionsIn, byDay, JOURS, upcoming, NOCES } from './calendar.js';

const $ = s => document.querySelector(s);
const fold = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fdate = s => { if (!s) return ''; const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }); };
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
const avatar = (p, size = 40, C) => `<span class="ava" style="--s:${size}px;--c:${pColor(p, C)}" aria-hidden="true">${p.photo ? `<img src="${esc(p.photo)}" alt="">` : esc(initials(p.nom))}</span>`;
const dayText = s => { const b = birthInfo(s); return b ? `${b.jour} ${MOIS[b.mois - 1]}${b.annee ? ' ' + b.annee : ''}` : ''; };
const birthText = (s, deces) => {
  const b = birthInfo(s); if (!b) return '';
  if (deces) return dayText(s);
  const date = `${b.jour} ${MOIS[b.mois - 1]}${b.annee ? ' ' + b.annee : ''}`;
  const quand = b.jours === 0 ? 'anniversaire aujourd\'hui' : b.jours === 1 ? 'anniversaire demain' : `anniversaire dans ${b.jours} jours`;
  return `${date}${b.age != null ? ` (${b.age} ans)` : ''}${b.jours <= 30 ? ` · ${quand}` : ''}`;
};

function pairs(evs, ok) { const m = new Map(); for (const e of evs) { const ps = [...new Set(e.participants)].filter(ok); for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) { const [a, b] = ps[i] < ps[j] ? [ps[i], ps[j]] : [ps[j], ps[i]]; const k = a + '|' + b; if (!m.has(k)) m.set(k, { a, b, evs: [] }); m.get(k).evs.push(e); } } return m; }

/* ---------- graphe ---------- */
let V = null, sim = null, sel = null, selL = null, zoom = null, svg = null, root = null; const pos = new Map();
function compute() {
  const C = cById(), rep = circleRep(CT(), F.cg);
  const first = p => p.cercles.find(c => F.cer.has(c) && C.has(c)) || p.cercles.find(c => C.has(c)) || '';
  const prim = p => (first(p) ? rep(first(p)) : '');
  const persons = D.personnes.filter(p => visVisible(p)).filter(p => { const cs = p.cercles.filter(c => C.has(c)); return cs.length ? cs.some(c => F.cer.has(c)) : F.cer.has('_'); });
  // La personne de la fiche reste dans le graphe, en grisé, même si elle sort des critères d'affichage.
  const ghost = sel && !sel.startsWith('ev:') && !persons.some(p => p.id === sel) ? D.personnes.find(p => p.id === sel) : null;
  if (ghost) persons.push(ghost);
  const pid = new Set(persons.map(p => p.id));
  const evs = D.evenements.filter(e => (!F.ev || F.ev.has(e.id)) && (!F.type || e.type === F.type) && (!F.from || e.date >= F.from) && (!F.to || e.date <= F.to));
  let nodes = persons.map(p => ({ id: p.id, k: 'p', label: p.nom, ref: p, c: prim(p), c2: p.cercles.filter(c => C.has(c)).map(rep).find(c => c !== prim(p)) || '', ghost: p === ghost }));
  let links = [];
  if (F.mode === 'p') { for (const v of pairs(evs, x => pid.has(x)).values()) if (v.evs.length >= F.minW) links.push({ source: v.a, target: v.b, t: 'co', w: v.evs.length, evs: v.evs }); }
  else { for (const e of evs) { const ps = [...new Set(e.participants)].filter(x => pid.has(x)); if (!ps.length) continue; nodes.push({ id: 'ev:' + e.id, k: 'e', label: `${evIcon(e)} ${e.titre}`, ref: e, c: C.has(e.cercle) ? rep(e.cercle) : '' }); for (const p of ps) links.push({ source: p, target: 'ev:' + e.id, t: 'pe', w: 1 }); } }
  // Liens directs, par type (couleur du type ; flèche du parent vers l'enfant, du manager vers le collaborateur).
  for (const l of D.liens) if (F.types.has(l.type) && pid.has(l.a) && pid.has(l.b) && l.a !== l.b) links.push({ source: l.a, target: l.b, t: 'rel', lt: l.type, w: 1, ref: l });
  // Parenté déduite (proposée, ni confirmée ni rejetée) : pointillés gris.
  if (F.ded) for (const x of deducedPairs(D)) if (pid.has(x.a) && pid.has(x.b)) links.push({ source: x.a, target: x.b, t: 'ded', w: 1, lab: x.label });
  // Seules les personnes reliées par les types de liens cochés (et la parenté déduite si elle est affichée).
  if (F.lk) {
    const keep = new Set(ghost ? [ghost.id] : []); for (const l of links) if (l.t === 'rel' || l.t === 'ded') { keep.add(l.source); keep.add(l.target); }
    nodes = nodes.filter(n => n.k === 'e' || keep.has(n.id));
    for (let i = links.length - 1; i >= 0; i--) { const l = links[i]; if (l.t === 'pe' ? !keep.has(l.source) : !(keep.has(l.source) && keep.has(l.target))) links.splice(i, 1); }
    const evUsed = new Set(links.filter(l => l.t === 'pe').map(l => l.target));
    nodes = nodes.filter(n => n.k !== 'e' || evUsed.has(n.id));
  }
  links = groupLinks(links, F.lg, linkCat);
  const deg = new Map(), score = new Map();
  for (const l of links) { for (const x of [l.source, l.target]) { deg.set(x, (deg.get(x) || 0) + 1); score.set(x, (score.get(x) || 0) + (l.t === 'co' ? l.w : l.t === 'rel' ? 1 : 0)); } }
  if (F.iso) nodes = nodes.filter(n => n.ghost || deg.get(n.id));
  for (const n of nodes) { n.deg = deg.get(n.id) || 0; n.score = score.get(n.id) || 0; n.r = n.k === 'e' ? 9 : (n.ref.photo ? 11 : 7) + Math.sqrt(n.score) * 2.6 + (visOf(n.ref) === 'haute' ? 4 : 0); const o = pos.get(n.id); if (o) { n.x = o.x; n.y = o.y; } }
  const ids = new Set(nodes.map(n => n.id));
  // Groupes du graphe : les cercles cochés, chacun représenté par son cercle regroupé.
  const groups = [...new Set(D.cercles.filter(c => F.cer.has(c.id)).map(c => rep(c.id)))];
  return { nodes, links: links.filter(l => ids.has(l.source) && ids.has(l.target)), byId: new Map(nodes.map(n => [n.id, n])), evs, C, groups };
}
function drawGraph() {
  const fig = $('#fig'); const W = fig.clientWidth, H = fig.clientHeight; if (!W) return;
  if (!svg) {
    svg = d3.select('#g'); svg.append('defs'); root = svg.append('g');
    zoom = d3.zoom().scaleExtent([.25, 4]).on('zoom', e => root.attr('transform', e.transform));
    svg.call(zoom).on('dblclick.zoom', null);
    svg.on('click', e => { if (e.target === svg.node()) clearSel(); });
  }
  svg.attr('viewBox', [-W / 2, -H / 2, W, H]);
  V = compute(); if (sim) sim.stop(); root.selectAll('*').remove();
  const defs = svg.select('defs'); defs.selectAll('*').remove();
  if (sel && !V.byId.has(sel)) sel = null;
  const gh = V.nodes.find(n => n.ghost);
  if (selL) { const k = linkKey(selL); selL = V.links.find(l => linkKey(l) === k) || null; }
  if (!V.nodes.length) { root.append('text').attr('text-anchor', 'middle').attr('fill', 'currentColor').attr('opacity', .6).text('Aucune personne ne correspond aux filtres.'); panel(); return; }
  const act = V.groups, R = Math.min(W, H) * .3, ctr = new Map(act.map((c, i) => [c, act.length < 2 ? [0, 0] : [Math.cos(i / act.length * 2 * Math.PI - Math.PI / 2) * R, Math.sin(i / act.length * 2 * Math.PI - Math.PI / 2) * R]]));
  const cx = d => (ctr.get(d.c) || [0, 0])[0], cy = d => (ctr.get(d.c) || [0, 0])[1];
  const color = id => (id && V.C.has(id) ? col(V.C.get(id).couleur) : '#8a90a0');
  for (const [t, c] of Object.entries(LINK_COLORS)) defs.append('marker').attr('id', 'garr-' + t).attr('viewBox', '0 -5 10 10').attr('refX', 10).attr('refY', 0).attr('markerUnits', 'userSpaceOnUse').attr('markerWidth', 10).attr('markerHeight', 10).attr('orient', 'auto').append('path').attr('d', 'M0,-5L10,0L0,5').attr('fill', c);
  const arrow = d => d.t === 'rel' && !d.grp && !LT.get(d.lt)?.sym;
  const lcol = d => (d.t !== 'rel' ? null : d.grp ? CAT_COLORS[d.cat] : LINK_COLORS[d.lt] || null);
  const isGh = d => d.source === gh?.id || d.target === gh?.id;
  const link = root.append('g').selectAll('line').data(V.links).join('line').attr('class', d => 'lk ' + d.t + (d.grp ? ' grp' : '') + (isGh(d) ? ' ghost' : '')).attr('stroke-width', d => (d.t === 'co' ? 1 + Math.min(d.w, 6) * 1.3 : d.grp ? 2.2 + Math.min(d.w - 1, 3) * 1.2 : d.t === 'rel' ? 2.2 : 1.4))
    .style('stroke', lcol).attr('marker-end', d => (arrow(d) ? `url(#garr-${d.lt})` : null));
  const P = pById();
  const ltitle = d => (d.t === 'co' ? `${plural(d.w, 'évènement partagé', 'évènements partagés')} : ${d.evs.map(e => e.titre).join(', ')}` : d.grp ? `${P.get(d.source)?.nom} — ${d.refs.map(r => linkLabel(r, r.a)).join(', ')} — ${P.get(d.target)?.nom}` : d.t === 'rel' ? `${P.get(d.ref.a)?.nom} — ${linkLabel(d.ref, d.ref.a)} — ${P.get(d.ref.b)?.nom}` : d.t === 'ded' ? `${P.get(d.target)?.nom ?? ''} est ${d.lab} de ${P.get(d.source)?.nom ?? ''} (déduit)` : '');
  link.append('title').text(ltitle);
  // Zone de clic plus large que le trait : cliquer un lien l'identifie dans la fiche.
  const hit = root.append('g').selectAll('line').data(V.links).join('line').attr('class', 'lkhit')
    .on('click', (e, d) => { e.stopPropagation(); selL = d; sel = null; hl(); panel(); });
  hit.append('title').text(d => ltitle(d) + ' (cliquer pour le détail)');
  const node = root.append('g').selectAll('g').data(V.nodes).join('g').attr('class', d => 'nd ' + d.k + (d.ghost ? ' ghost' : ''))
    .on('click', (e, d) => { e.stopPropagation(); sel = d.id; selL = null; hl(); panel(); });
  const pn = node.filter(d => d.k === 'p');
  pn.append('circle').attr('r', d => d.r).attr('fill', d => color(d.c)).attr('stroke', d => (d.c2 ? color(d.c2) : 'var(--bg)')).attr('stroke-width', d => (d.c2 ? 3.5 : 2));
  // Photo : un disque d'image découpé, posé sur le cercle coloré (qui reste visible en contour).
  pn.filter(d => d.ref.photo).each(function (d, i) {
    const id = 'clip' + i; const r = d.r - (d.c2 ? 2.5 : 1.5);
    defs.append('clipPath').attr('id', id).append('circle').attr('r', r);
    d3.select(this).append('image').attr('href', d.ref.photo).attr('x', -r).attr('y', -r).attr('width', r * 2).attr('height', r * 2).attr('preserveAspectRatio', 'xMidYMid slice').attr('clip-path', `url(#${id})`);
  });
  node.filter(d => d.k === 'e').append('rect').attr('x', -8).attr('y', -8).attr('width', 16).attr('height', 16).attr('rx', 3).attr('transform', 'rotate(45)').attr('fill', 'var(--bg)').attr('stroke', d => color(d.c)).attr('stroke-width', 2.5);
  node.append('text').attr('dy', d => d.r + 15).text(d => d.label + (d.k === 'p' && d.ref.deces ? ' †' : ''));
  node.filter(d => d.ghost).append('title').text('Hors des critères d\'affichage (cercles, liens ou visibilité) : affichée en grisé parce que c\'est la personne de la fiche.');
  node.call(d3.drag().on('start', (e, d) => { if (!e.active) sim.alphaTarget(.25).restart(); d.fx = d.x; d.fy = d.y; }).on('drag', (e, d) => { d.fx = e.x; d.fy = e.y; }).on('end', (e, d) => { if (!e.active) sim.alphaTarget(0); d.fx = null; d.fy = null; }));
  sim = d3.forceSimulation(V.nodes)
    .force('link', d3.forceLink(V.links).id(d => d.id).distance(d => (d.t === 'co' ? 120 / Math.sqrt(d.w) : d.t === 'rel' ? 70 : 85)).strength(d => (d.t === 'co' ? Math.min(1, .25 + d.w * .15) : .5)))
    .force('charge', d3.forceManyBody().strength(-280))
    .force('collide', d3.forceCollide(d => d.r + 16))
    .force('x', d3.forceX(cx).strength(F.grp ? .1 : .03)).force('y', d3.forceY(cy).strength(F.grp ? .1 : .03))
    .on('tick', () => {
      link.attr('x1', d => d.source.x).attr('y1', d => d.source.y)
        .attr('x2', d => { if (!arrow(d)) return d.target.x; const dx = d.target.x - d.source.x, L = Math.hypot(dx, d.target.y - d.source.y) || 1; return d.target.x - dx / L * (d.target.r + 3); })
        .attr('y2', d => { if (!arrow(d)) return d.target.y; const dy = d.target.y - d.source.y, L = Math.hypot(d.target.x - d.source.x, dy) || 1; return d.target.y - dy / L * (d.target.r + 3); });
      hit.attr('x1', d => d.source.x).attr('y1', d => d.source.y).attr('x2', d => d.target.x).attr('y2', d => d.target.y); node.attr('transform', d => `translate(${d.x},${d.y})`); for (const n of V.nodes) pos.set(n.id, { x: n.x, y: n.y }); });
  hl(); panel();
}
/** Distance (en liens du graphe affiché) de chaque nœud à `from` : Map(id → nombre d'étapes). */
function hops(from) {
  const adj = new Map(); for (const l of V.links) for (const [x, y] of [[l.source.id, l.target.id], [l.target.id, l.source.id]]) { if (!adj.has(x)) adj.set(x, []); adj.get(x).push(y); }
  const d = new Map([[from, 0]]), q = [from];
  while (q.length) { const u = q.shift(); for (const v of adj.get(u) || []) if (!d.has(v)) { d.set(v, d.get(u) + 1); q.push(v); } }
  return d;
}
// Chemin entre deux personnes mis en évidence dans le graphe : { ids: [personnes dans l'ordre] }.
let HLPATH = null;
function hl() {
  if (!root) return;
  root.selectAll('.dist').remove();
  if (HLPATH) {
    const on = new Set(HLPATH.ids), pair = new Set(HLPATH.ids.slice(1).map((x, i) => [x, HLPATH.ids[i]].sort().join('|')));
    root.selectAll('.nd').classed('dim', d => !on.has(d.id)).classed('on', d => d.id === HLPATH.ids[0] || d.id === HLPATH.ids.at(-1)).classed('onpath', d => on.has(d.id));
    root.selectAll('.lk').classed('dim', d => !pair.has([d.source.id, d.target.id].sort().join('|'))).classed('onpath', d => pair.has([d.source.id, d.target.id].sort().join('|')));
    return;
  }
  root.selectAll('.onpath').classed('onpath', false);
  root.selectAll('.lk').classed('lsel', d => d === selL);
  if (selL) {
    const ends = new Set([selL.source.id, selL.target.id]);
    root.selectAll('.nd, .lk').style('opacity', null);
    root.selectAll('.nd').classed('dim', d => !ends.has(d.id)).classed('on', d => ends.has(d.id));
    root.selectAll('.lk').classed('dim', d => d !== selL);
    return;
  }
  if (sel && F.dist) {
    // Distance à la personne choisie : nombre d'étapes affiché sur chaque personne, et estompage progressif.
    const d = hops(sel), op = n => (n == null ? .12 : [1, 1, .8, .55, .4][n] ?? .3);
    root.selectAll('.nd').classed('dim', false).classed('on', x => x.id === sel).style('opacity', x => op(d.get(x.id)));
    root.selectAll('.lk').classed('dim', false).style('opacity', l => Math.min(op(d.get(l.source.id)), op(d.get(l.target.id))));
    root.selectAll('.nd').filter(x => x.id !== sel && d.has(x.id)).append('text').attr('class', 'dist').attr('dy', '.35em').text(x => d.get(x.id));
    return;
  }
  root.selectAll('.nd, .lk').style('opacity', null);
  const near = new Set();
  if (sel) { near.add(sel); for (const l of V.links) { if (l.source.id === sel) near.add(l.target.id); if (l.target.id === sel) near.add(l.source.id); } }
  root.selectAll('.nd').classed('dim', d => sel && !near.has(d.id)).classed('on', d => d.id === sel);
  root.selectAll('.lk').classed('dim', d => sel && d.source.id !== sel && d.target.id !== sel);
}
const linkKey = l => [l.t, l.lt || l.cat || '', l.ref?.id || '', ...[l.source.id ?? l.source, l.target.id ?? l.target].sort()].join('|');
/** Fiche d'un lien cliqué dans le graphe : son type (avec sa couleur), les deux personnes et, pour un lien direct, ses outils. */
function linkPanel(l) {
  const Pm = pById();
  const who = n => (n.k === 'p' || !n.k ? `<button class="link" data-act="sel" data-id="${esc(n.id)}">${esc(n.label)}</button>` : esc(n.label));
  let title, color = 'var(--mute)', body = '';
  if (l.grp) {
    color = CAT_COLORS[l.cat]; title = `${LINK_CATS.find(c => c.id === l.cat)?.nom || 'Liens'} (${l.w})`;
    body = `<ul class="list">${l.refs.map(r => `<li><span><i class="dot" style="background:${LINK_COLORS[r.type]}"></i> ${esc(Pm.get(r.a)?.nom || '?')} est <b>${esc(roleOf(r, r.a))}</b> ${esc(Pm.get(r.b)?.nom || '?')}${r.libelle ? ` · ${esc(r.libelle)}` : ''}</span>${!Pm.get(r.a)?._o || Pm.get(r.a)._w ? linkTools(r) : ''}</li>`).join('')}</ul><p class="note" style="margin:6px 0 0">Liens regroupés : dégroupez la catégorie dans les filtres pour voir chaque type.</p>`;
  } else if (l.t === 'rel') {
    const t = LT.get(l.lt); color = LINK_COLORS[l.lt] || color; title = t?.nom || 'Lien direct';
    const x = Pm.get(l.ref.a), y = Pm.get(l.ref.b);
    body = `<p style="margin:0">${esc(x?.nom || '?')} est <b>${esc(roleOf(l.ref, l.ref.a))}</b> ${esc(y?.nom || '?')}${l.ref.libelle ? ` · ${esc(l.ref.libelle)}` : ''}</p>${!x?._o || x._w ? `<div class="btns">${linkTools(l.ref)}</div>` : ''}`;
  } else if (l.t === 'ded') { title = 'Parenté déduite'; body = `<p style="margin:0">${esc(l.target.label)} est <b>${esc(l.lab)}</b> de ${esc(l.source.label)}</p><p class="note" style="margin:4px 0 0">Déduite des liens enregistrés : à confirmer depuis la fiche.</p>`; }
  else if (l.t === 'co') { title = plural(l.w, 'évènement partagé', 'évènements partagés'); body = `<ul class="list">${l.evs.map(e => `<li>${esc(e.titre)}<small>${fdate(e.date)}</small></li>`).join('')}</ul>`; }
  else { title = 'Participation'; body = ''; }
  return `<div class="box lkbox" style="--lc:${color}"><h3><i class="dot" style="background:${color}"></i> ${esc(title)}</h3><p style="margin:0 0 8px">${who(l.source)} — ${who(l.target)}</p>${body}<div class="btns"><button type="button" class="sm ghost" data-act="lkx">Fermer</button></div></div>`;
}
/** Ferme la fiche ; la personne montrée en grisé (hors filtres) quitte alors le graphe. */
function clearSel() { sel = null; selL = null; if (V?.nodes.some(n => n.ghost)) drawGraph(); else { hl(); panel(); } }
function focusNode(id) { sel = id; selL = null; hl(); panel(); const n = V && V.byId.get(id); if (n && n.x != null) svg.transition().duration(500).call(zoom.translateTo, n.x, n.y); }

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

function neigh(id) { const out = []; for (const l of V.links) { const o = l.source.id === id ? l.target : l.target.id === id ? l.source : null; if (o) out.push({ n: o, l }); } return out; }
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
      ${photosBox(p)}${famBox(p)}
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
function filters() {
  const evs = [...D.evenements].sort((a, b) => b.date.localeCompare(a.date));
  const T = CT(), rep = circleRep(T, F.cg), hasTree = D.cercles.some(c => T.kids(c.id).length);
  $('#filters').innerHTML = `<div class="btns" style="margin:0 0 14px"><button class="sm" data-act="freset">Réinitialiser les filtres</button></div>
  <div class="box"><h3>Cercles</h3><div class="fbtns"><button class="sm" data-act="cerall">Tous</button><button class="sm" data-act="cernone">Aucun</button>${hasTree ? `<button class="sm" data-act="cgall" title="Fondre les sous-cercles dans leur cercle parent">Regrouper</button><button class="sm" data-act="cgnone" title="Afficher chaque sous-cercle séparément">Dégrouper</button>` : ''}</div>${T.order.filter(c => rep(c.id) === c.id).map(c => {
      const kids = T.kids(c.id).length, g = F.cg.has(c.id), d = [...T.desc(c.id)], on = d.filter(x => F.cer.has(x)).length;
      return `<div class="ckrow" style="margin-left:${T.depth(c.id) * 18}px">${kids ? `<button type="button" class="gtg" data-act="cgt" data-id="${esc(c.id)}" aria-expanded="${!g}" title="${g ? 'Dégrouper : afficher les sous-cercles séparément' : 'Regrouper les sous-cercles dans ce cercle'}">${g ? '▸' : '▾'}</button>` : hasTree ? '<span class="gtg-sp"></span>' : ''}<label class="ck"><input type="checkbox" data-f="cer" value="${esc(c.id)}" ${(g ? on === d.length : F.cer.has(c.id)) ? 'checked' : ''} ${g && on && on < d.length ? 'data-mixed' : ''}><i class="dot" style="background:${col(c.couleur)}"></i>${esc(c.nom)}${g ? ` <small class="note" title="${esc(plural(d.length - 1, 'sous-cercle regroupé', 'sous-cercles regroupés'))}">+${d.length - 1}</small>` : ''}</label></div>`;
    }).join('')}
    <div class="ckrow">${hasTree ? '<span class="gtg-sp"></span>' : ''}<label class="ck"><input type="checkbox" data-f="cer" value="_" ${F.cer.has('_') ? 'checked' : ''}><i class="dot" style="background:#8a90a0"></i>Sans cercle</label></div></div>
  <div class="box"><h3>Visibilité</h3>${visFilter()}<p class="note" style="margin:6px 0 0">Niveaux affichés : cliquez un œil pour montrer ou cacher ces personnes.</p></div>
  <div class="box"><h3>Affichage</h3>
    <label class="ck"><input type="radio" name="mode" data-f="mode" value="p" ${F.mode === 'p' ? 'checked' : ''}>Personnes reliées entre elles</label>
    <label class="ck"><input type="radio" name="mode" data-f="mode" value="b" ${F.mode === 'b' ? 'checked' : ''}>Personnes et évènements</label>
    <label class="ck" title="Affiche sur chaque personne le nombre d'étapes qui la séparent de la personne choisie"><input type="checkbox" data-f="dist" ${F.dist ? 'checked' : ''}>Distance à la personne choisie</label>
    <label class="ck"><input type="checkbox" data-f="grp" ${F.grp ? 'checked' : ''}>Regrouper par cercle</label>
    <label class="ck"><input type="checkbox" data-f="iso" ${F.iso ? 'checked' : ''}>Masquer les isolés</label>
    <label style="display:block;font-size:14px;margin-top:8px">Au moins <b id="mwv">${F.minW}</b> évènement(s) en commun<input type="range" min="1" max="5" value="${F.minW}" data-f="minW" style="width:100%;accent-color:var(--acc)"></label></div>
  <div class="box"><h3>Liens directs</h3><div class="fbtns"><button class="sm" data-act="ltall">Tous</button><button class="sm" data-act="ltnone">Aucun</button><button class="sm" data-act="lgall" title="Un seul trait par catégorie entre deux personnes">Regrouper</button><button class="sm" data-act="lgnone" title="Un trait par type de lien">Dégrouper</button></div>
    ${LINK_CATS.map(c => { const ts = LINK_TYPES.filter(t => t.cat === c.id), on = ts.filter(t => F.types.has(t.id)).length, g = F.lg.has(c.id); return `<div class="ckrow"><button type="button" class="gtg" data-act="lgt" data-id="${c.id}" aria-expanded="${!g}" title="${g ? 'Dégrouper : un trait par type de lien' : 'Regrouper : un seul trait par paire de personnes pour cette catégorie'}">${g ? '▸' : '▾'}</button><label class="ck"><input type="checkbox" data-f="lcat" value="${c.id}" ${on === ts.length ? 'checked' : ''} ${on && on < ts.length ? 'data-mixed' : ''}>${g ? `<i class="dot" style="background:${CAT_COLORS[c.id]}"></i>` : ''}<b>${esc(c.nom)}</b></label></div>${g ? '' : ts.map(t => `<label class="ck" style="margin-left:46px"><input type="checkbox" data-f="lt" value="${t.id}" ${F.types.has(t.id) ? 'checked' : ''}><i class="dot" style="background:${LINK_COLORS[t.id]}"></i>${esc(t.nom)}</label>`).join('')}`; }).join('')}
    <label class="ck" style="margin-top:6px"><input type="checkbox" data-f="ded" ${F.ded ? 'checked' : ''}>Parenté déduite <small class="note">(pointillés)</small></label>
    <label class="ck lk-only" style="margin-top:6px" title="Masque les personnes qui n'ont aucun lien des types cochés"><input type="checkbox" data-f="lk" ${F.lk ? 'checked' : ''}><b>Seulement les personnes reliées par ces liens</b></label>${F.lk && !F.types.size && !F.ded ? '<p class="note" style="margin:4px 0 0">Cochez au moins un type de lien.</p>' : ''}</div>
  <div class="box"><h3>Période</h3><div class="dates"><label style="font-size:13px">Du<input type="date" data-f="from" value="${esc(F.from)}"></label><label style="font-size:13px">Au<input type="date" data-f="to" value="${esc(F.to)}"></label></div></div>
  <div class="box"><h3>Évènements</h3><select data-f="type" aria-label="Type d'évènement" style="margin-bottom:8px">${typeOptions(F.type, 'Tous les types')}</select><div style="display:flex;gap:8px"><button class="sm" data-act="evall">Tous</button><button class="sm" data-act="evnone">Aucun</button></div>
    <div class="evlist">${evs.map(e => `<label class="ck"><input type="checkbox" data-f="ev" value="${esc(e.id)}" ${!F.ev || F.ev.has(e.id) ? 'checked' : ''}><span>${esc(e.titre)}<small>${fdate(e.date)}</small></span></label>`).join('') || '<p class="note">Aucun évènement.</p>'}</div></div>`;
  for (const x of $('#filters').querySelectorAll('[data-mixed]')) x.indeterminate = true;
}
$('#filters').addEventListener('input', e => {
  const t = e.target, f = t.dataset.f; if (!f) return;
  // Cocher ou décocher un sur-cercle fait de même pour tous ses sous-cercles.
  if (f === 'cer') { const ids = t.value === '_' ? ['_'] : [...CT().desc(t.value)]; for (const id of ids) t.checked ? F.cer.add(id) : F.cer.delete(id); if (ids.length > 1) { filters(); drawGraph(); return; } }
  else if (f === 'ev') { if (!F.ev) F.ev = new Set(D.evenements.map(x => x.id)); t.checked ? F.ev.add(t.value) : F.ev.delete(t.value); }
  else if (f === 'mode') F.mode = t.value;
  else if (f === 'lt') { t.checked ? F.types.add(t.value) : F.types.delete(t.value); filters(); drawGraph(); $(`#filters [data-f=lt][value="${t.value}"]`)?.focus(); return; }
  else if (f === 'lcat') { for (const x of LINK_TYPES.filter(x => x.cat === t.value)) t.checked ? F.types.add(x.id) : F.types.delete(x.id); filters(); drawGraph(); return; }
  else if (f === 'lk' || f === 'ded') { F[f] = t.checked; filters(); drawGraph(); $(`#filters [data-f=${f}]`)?.focus(); return; }
  else if (f === 'minW') { F.minW = +t.value; $('#mwv').textContent = t.value; }
  else if (f === 'from' || f === 'to' || f === 'type') F[f] = t.value;
  else F[f] = t.checked;
  drawGraph();
});

/* ---------- tables ---------- */
/* ---------- sélection multiple de personnes ---------- */
const GENRE = { h: 'Homme', f: 'Femme' };
const SELP = new Set();
const BULK = [
  ['cer+', 'Ajouter au cercle'], ['cer-', 'Retirer du cercle'], ['ev+', 'Ajouter à l\'évènement'], ['ev-', 'Retirer de l\'évènement'],
  ['cernew', 'Créer un cercle avec elles'], ['evnew', 'Créer un évènement avec elles'], ['genre', 'Définir le genre'], ['vis', 'Définir la visibilité'], ['del', 'Supprimer'],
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
    const s = new Set(ids); D.personnes = D.personnes.filter(p => !s.has(p.id)); D.evenements.forEach(e => { e.participants = e.participants.filter(x => !s.has(x)); }); D.liens = D.liens.filter(l => !s.has(l.a) && !s.has(l.b));
    SELP.clear(); bulkMsg = `${who} supprimée${n > 1 ? 's' : ''}.`; commit();
  });
  if (bulkAct === 'evnew') return formEvent(null, null, ids);
  if (bulkAct === 'cernew') return formCircle(null, ids);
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
    { label: 'Nom', get: p => p.nomFamille, text: p => `${p.nomFamille} ${p.nomNaissance}`, html: p => `<div class="namecell">${avatar(p, 36, C)}<div><button type="button" class="link pname" data-act="ep" data-id="${esc(p.id)}" title="Ouvrir la fiche"><b>${esc(p.nomFamille.toUpperCase() || p.nom)}</b></button>${p.deces ? ' <span class="note" title="décédé·e">†</span>' : ''}${p.nomNaissance ? `<br><span class="note" style="white-space:nowrap">${esc(birthNameText(p))}</span>` : ''}</div></div>` },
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
    { label: 'Croisées', hide: true, num: true, cls: 'n', get: p => cnt.get(p.id) || 0 },
  ], rows, { onEdit: () => commit(), key: D.personnes.some(p => p.deces) ? 'personnes' : 'personnes-sd', sort: { i: 0, dir: 1 }, columns: true, count: ['personne', 'personnes'], csv: peopleCSV, select: { set: SELP, id: p => p.id, onChange: renderBulk }, empty: q ? 'Aucun résultat.' : 'Aucune personne pour l\'instant. Ajoutez vos proches, ou importez vos contacts depuis l\'onglet <a href="#donnees">Données</a>.',
    actions: p => `<span class="pact"><button class="sm" data-act="ep" data-id="${esc(p.id)}">Modifier</button><button class="sm ghost" data-act="show" data-id="${esc(p.id)}" title="Voir dans le graphe">Graphe</button><button class="sm ghost danger" data-act="dp" data-id="${esc(p.id)}" title="Supprimer ${esc(p.nom)}" aria-label="Supprimer ${esc(p.nom)}">✕</button></span>` });
  renderBulk();
}
/* ---------- évènements : liste et calendriers ---------- */
const evIcon = e => ET.get(e.type)?.icone || '📌';
const typeOptions = (v, empty) => (empty ? `<option value="">${empty}</option>` : '') + EVENT_TYPES.map(t => `<option value="${t.id}" ${t.id === v ? 'selected' : ''}>${t.icone} ${esc(t.nom)}</option>`).join('');
const now0 = new Date();
const EV = keep('evenements', { vue: 'mois', y: now0.getFullYear(), m: now0.getMonth(), type: '', bday: true }, { skip: ['y', 'm'] });
const fdateLong = s => { if (!s) return ''; const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); };

function eventsShown() {
  const q = $('#qe').value.trim().toLowerCase();
  return D.evenements.filter(e => (!EV.type || e.type === EV.type) && (!q || (e.titre + ' ' + e.lieu).toLowerCase().includes(q)));
}
/* ---------- anniversaires : naissances, mariages et PACS (sans divorce) ---------- */
const AN = keep('anniversaires', { kind: '', days: 90 });
/* ---------- chronologie ---------- */
const CH = keep('chronologie', { cer: '', personne: '', kinds: new Set(KINDS.map(k => k.id)), recent: false, vue: 'liste' });
const KI = new Map(KINDS.map(k => [k.id, k]));
function chronoItems() { return timeline(D, { cer: CH.cer, personne: CH.personne, kinds: CH.kinds }); }
/** Texte d'une entrée de la chronologie ; `who` met en forme un nom. */
function chronoText(it, who, P) {
  const names = it.ids.filter(id => P.has(id)).map(who);
  const age = id => { const p = P.get(id), b = normBirth(p?.naissance); if (!b || b.startsWith('--')) return ''; const n = Math.floor((new Date(it.date) - new Date(b)) / (365.2425 * 864e5)); return n >= 0 && it.kind !== 'naissance' ? ` <span class="note">(${n} ans)</span>` : ''; };
  if (it.kind === 'naissance') return `Naissance de ${names[0]}`;
  if (it.kind === 'deces') return `Décès de ${names[0]}${age(it.ids[0])}`;
  if (it.kind === 'union') return `${typeName(it)} de ${names.join(' et ')}`;
  if (it.kind === 'vie') return `${esc(typeName(it))} · ${names[0]}${age(it.ids[0])}`;
  const e = it.ev, n = it.ids.length;
  return `<b>${esc(e.titre)}</b>${e.lieu ? ` <span class="note">· ${esc(e.lieu)}</span>` : ''}<br><span class="note">${n <= 6 ? names.join(', ') : `${names.slice(0, 5).join(', ')} et ${n - 5} autres`}</span>`;
}
function renderChrono() {
  const P = pById(), list = chronoItems(), ordered = CH.recent ? [...list].reverse() : list;
  const who = id => `<button type="button" class="link" data-chp="${esc(id)}" title="Voir la chronologie de ${esc(P.get(id).nom)}">${esc(P.get(id).nom)}</button>`;
  const years = new Map(); for (const it of ordered) { if (!years.has(it.annee)) years.set(it.annee, []); years.get(it.annee).push(it); }
  const sansAnnee = D.personnes.filter(p => normBirth(p.naissance).startsWith('--')).length;
  $('#chrono').innerHTML = `<div class="ch-bar">
      <label class="f inline">Cercle<select id="ch-cer"><option value="">Tous</option>${circleOptions(CH.cer)}<option value="_" ${CH.cer === '_' ? 'selected' : ''}>Sans cercle</option></select></label>
      <label class="f inline">Personne<select id="ch-p" class="psel"><option value="">Toutes</option>${personOptions(D.personnes, CH.personne)}</select></label>${psortToggle()}
      <div class="seg" role="group" aria-label="Affichage"><button type="button" data-chv="liste" aria-pressed="${CH.vue === 'liste'}">Liste</button><button type="button" data-chv="frise" aria-pressed="${CH.vue === 'frise'}">Frise</button></div>
      <button type="button" class="sm" id="ch-ord" ${CH.vue === 'frise' ? 'hidden' : ''}>${CH.recent ? 'Plus récents d\'abord' : 'Plus anciens d\'abord'} ⇅</button></div>
    <div class="chips ch-kinds">${KINDS.map(k => `<label class="chip"><input type="checkbox" data-chk="${k.id}" ${CH.kinds.has(k.id) ? 'checked' : ''}>${k.icon} ${k.nom}</label>`).join('')}</div>
    <p class="note">${plural(list.length, 'date', 'dates')}${CH.personne ? ` concernant ${esc(P.get(CH.personne)?.nom || '')} <button type="button" class="link" data-chp="">voir tout le monde</button>` : ''}. Cliquez sur un nom pour ne suivre que cette personne.${sansAnnee ? ` Les dates sans année (${plural(sansAnnee, 'naissance', 'naissances')}) ne peuvent pas être placées.` : ''}</p>
    ${list.length && CH.vue === 'frise' ? '<div class="frise" id="frise"></div>' : list.length ? `<div class="tl">${[...years].map(([y, its]) => `<section class="tl-y"><h3>${y}</h3><ul>${its.map(it => `<li class="tl-it k-${it.kind}"><span class="tl-d">${esc(dayText(it.date).replace(/ \d{4}$/, ''))}</span><span class="tl-i" title="${esc(KI.get(it.kind).nom)}">${it.kind === 'evenement' ? evIcon(it.ev) : it.kind === 'vie' || it.kind === 'union' ? DT.get(it.type)?.icon || KI.get(it.kind).icon : KI.get(it.kind).icon}</span><span class="tl-t">${chronoText(it, who, P)}${it.kind === 'evenement' ? ` <button type="button" class="sm ghost" data-act="ee" data-id="${esc(it.ev.id)}">Ouvrir</button>` : ''}</span></li>`).join('')}</ul></section>`).join('')}</div>`
      : '<p class="empty">Aucune date à afficher. Renseignez des dates de naissance (avec l\'année), de mariage ou des évènements.</p>'}`;
  if (CH.vue === 'frise' && list.length) drawFrise(list, P);
}
/** Frise chronologique : une ligne par famille d'entrées, les années en abscisse ; un clic ouvre l'évènement ou suit la personne. */
function drawFrise(list, P) {
  const box = $('#frise'), lanes = KINDS.filter(k => CH.kinds.has(k.id) && list.some(it => it.kind === k.id));
  const t0 = d3.min(list, it => new Date(it.date)), t1 = d3.max(list, it => new Date(it.date));
  const y0 = t0.getFullYear(), y1 = t1.getFullYear() + 1, span = Math.max(1, y1 - y0);
  const L = 150, W = Math.max(box.clientWidth || 900, L + span * 14 + 40), LH = 46, H = lanes.length * LH + 40;
  const x = d3.scaleTime().domain([new Date(y0, 0, 1), new Date(y1, 0, 1)]).range([L, W - 20]);
  const svg = d3.select(box).append('svg').attr('width', W).attr('height', H).attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', 'Frise chronologique');
  const step = span > 150 ? 25 : span > 60 ? 10 : span > 20 ? 5 : 1;
  svg.append('g').attr('class', 'fr-ax').attr('transform', `translate(0,${H - 24})`).call(d3.axisBottom(x).ticks(d3.timeYear.every(step)).tickFormat(d3.timeFormat('%Y')).tickSizeOuter(0));
  svg.append('g').selectAll('line').data(x.ticks(d3.timeYear.every(step))).join('line').attr('class', 'fr-grid').attr('x1', d => x(d)).attr('x2', d => x(d)).attr('y1', 6).attr('y2', H - 24);
  lanes.forEach((k, i) => {
    const y = 14 + i * LH + LH / 2;
    svg.append('text').attr('class', 'fr-lane').attr('x', 8).attr('y', y).attr('dy', '.35em').text(`${k.icon} ${k.nom}`);
    svg.append('line').attr('class', 'fr-track').attr('x1', L).attr('x2', W - 20).attr('y1', y).attr('y2', y);
    const its = list.filter(it => it.kind === k.id);
    const g = svg.append('g').selectAll('g').data(its).join('g').attr('class', `fr-it k-${k.id}`).attr('tabindex', 0).attr('role', 'button')
      .attr('transform', (it, j) => `translate(${x(new Date(it.date))},${y + ((j % 3) - 1) * 9})`)
      .on('click', (e, it) => (it.ev ? openEvent(it.ev.id) : (CH.personne = it.ids[0], renderChrono())))
      .on('keydown', (e, it) => { if (e.key === 'Enter') e.currentTarget.dispatchEvent(new MouseEvent('click')); });
    g.append('circle').attr('r', 6);
    g.append('title').text(it => `${dayText(it.date)} · ${chronoText(it, id => P.get(id)?.nom || '?', P).replace(/<[^>]+>/g, '').replace(/&#39;/g, "'").replace(/&amp;/g, '&')}`);
  });
  box.scrollLeft = box.scrollWidth;
}
document.addEventListener('click', e => { const b = e.target.closest('[data-chv]'); if (b) { CH.vue = b.dataset.chv; renderChrono(); } });
document.addEventListener('change', e => {
  const t = e.target; if (!t.closest('#chrono')) return;
  if (t.id === 'ch-cer') CH.cer = t.value; else if (t.id === 'ch-p') CH.personne = t.value; else if (t.dataset.chk) t.checked ? CH.kinds.add(t.dataset.chk) : CH.kinds.delete(t.dataset.chk); else return;
  renderChrono();
});
document.addEventListener('click', e => {
  const t = e.target;
  if (t.closest('#ch-ord')) { CH.recent = !CH.recent; renderChrono(); return; }
  const c = t.closest('[data-chp]'); if (c) { CH.personne = c.dataset.chp; if (view !== 'chronologie') location.hash = 'chronologie'; else renderChrono(); window.scrollTo({ top: 0 }); }
});

/* ---------- chemin entre deux personnes ---------- */
let LASTPATH = null;
function showPathInGraph() {
  if (!LASTPATH) return;
  HLPATH = { ids: LASTPATH }; closeM();
  // Toutes les personnes du chemin doivent être visibles : on rouvre les cercles et les évènements.
  F.cer = new Set([...D.cercles.map(c => c.id), '_']); F.ev = null; F.from = F.to = ''; F.type = '';
  setVisShown(VIS_IDS); sel = LASTPATH[0];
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
  const off = what => `<p class="note">${what} fonctionne avec un compte sur le serveur. Dans ce navigateur, utilisez « Télécharger la sauvegarde complète » ci-dessous.</p>`;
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
const HFIELD = { visibilite: 'visibilité', nom: 'nom', prenoms: 'prénoms', nomFamille: 'nom de famille', nomNaissance: 'nom de naissance', surnom: 'surnom', naissance: 'naissance', deces: 'décès', dates: 'dates', cercles: 'cercles', email: 'e-mail', tel: 'téléphone', voie: 'adresse', cp: 'code postal', ville: 'ville', departement: 'département', region: 'région', pays: 'pays', adresse: 'adresse', photo: 'photo', note: 'note', genre: 'genre', reseaux: 'réseaux sociaux', titre: 'titre', date: 'date', lieu: 'lieu', type: 'type', participants: 'participants', fichiers: 'pièces jointes', couleur: 'couleur', parent: 'cercle parent', libelle: 'précision', a: 'personne', b: 'personne', cercle: 'cercle' };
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

function renderAnniv() {
  const C = cById(), P = pById(), all = upcoming(D.personnes, new Date(), 366);
  const list = all.filter(x => x.jours < AN.days && (!AN.kind || (AN.kind === 'naissance' ? x.kind === 'naissance' : x.kind !== 'naissance')));
  const nb = all.filter(x => x.jours < AN.days), nN = nb.filter(x => x.kind === 'naissance').length;
  const quand = j => (j === 0 ? '<b class="today">aujourd\'hui</b>' : j === 1 ? 'demain' : `dans ${j} jours`);
  const who = id => { const p = P.get(id); return p ? `<button type="button" class="link" data-act="show" data-id="${esc(id)}">${esc(p.nom)}</button>` : '?'; };
  const what = x => {
    if (x.kind === 'naissance') return x.n != null ? `${x.jours === 0 ? 'fête ses' : 'aura'} ${x.n} ans` : 'anniversaire';
    const u = x.kind === 'pacs' ? 'de PACS' : 'de mariage';
    return x.n != null ? `${x.n} an${x.n > 1 ? 's' : ''} ${u}${x.kind === 'mariage' && NOCES[x.n] ? ` · noces ${/^[aeéiou]/.test(NOCES[x.n]) ? 'd\'' : 'de '}${NOCES[x.n]}` : ''}` : `anniversaire ${u}`;
  };
  let month = '';
  const rows = list.map(x => {
    const [y, m, d] = x.date.split('-').map(Number), dt = new Date(y, m - 1, d), p = P.get(x.id);
    const head = `${MOIS[m - 1]} ${y}` !== month ? (month = `${MOIS[m - 1]} ${y}`, `<li class="an-m">${month}</li>`) : '';
    const o = x.avec && P.get(x.avec);
    return head + `<li class="an-it ${x.jours === 0 ? 'now' : ''}"><span class="an-d"><b>${d}</b><small>${dt.toLocaleDateString('fr-FR', { weekday: 'short' })}</small></span>
      <span class="an-a">${p ? avatar(p, 34, C) : ''}${o ? avatar(o, 34, C) : ''}</span>
      <span class="an-t"><span aria-hidden="true">${x.kind === 'naissance' ? '🎈' : DT.get(x.kind).icon}</span> ${who(x.id)}${o ? ` et ${who(o.id)}` : ''}<br><span class="note">${what(x)} · ${quand(x.jours)}</span></span></li>`;
  }).join('');
  $('#anniv').innerHTML = `<div class="an-bar"><div class="seg" role="group" aria-label="Type d'anniversaire">${[['', `Tous (${nb.length})`], ['naissance', `🎈 Naissances (${nN})`], ['union', `💍 Mariages et PACS (${nb.length - nN})`]].map(([v, l]) => `<button type="button" data-an-k="${v}" aria-pressed="${AN.kind === v}">${l}</button>`).join('')}</div>
    <label class="f inline">Période<select id="an-days">${[[30, '30 prochains jours'], [90, '3 prochains mois'], [366, '12 prochains mois']].map(([v, l]) => `<option value="${v}" ${AN.days === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
    <p class="note" style="margin:0 0 12px">Les anniversaires de mariage et de PACS viennent des dates « Mariage » et « PACS » des fiches ; ils s'arrêtent si un divorce est enregistré ou si l'un des deux est décédé.</p>
    ${list.length ? `<ul class="an-list">${rows}</ul>` : '<div class="empty">Aucun anniversaire sur cette période. Ajoutez des dates de naissance ou de mariage dans les fiches.</div>'}`;
  for (const b of $('#anniv').querySelectorAll('[data-an-k]')) b.onclick = () => { AN.kind = b.dataset.anK; renderAnniv(); };
  $('#an-days').onchange = e => { AN.days = +e.target.value; renderAnniv(); };
}
function renderEvents() {
  const sel = $('#te-type'); if (!sel.options.length) sel.innerHTML = typeOptions(EV.type, 'Tous les types');
  sel.value = EV.type;
  for (const b of document.querySelectorAll('[data-vue]')) b.setAttribute('aria-pressed', b.dataset.vue === EV.vue);
  $('#te').hidden = EV.vue !== 'liste'; $('#cal').hidden = EV.vue === 'liste';
  if (EV.vue === 'liste') renderList(); else renderCal();
}
function renderList() {
  const C = cById(), P = pById(), q = $('#qe').value.trim();
  dataTable($('#te'), [
    { label: 'Date', edit: eEdit('date', 'date'), cls: 'd', range: 'date', get: e => e.date, html: e => esc(fdate(e.date)) },
    { label: 'Type', edit: eEdit('type', 'select', EVENT_TYPES.map(t => [t.id, t.nom])), get: e => ET.get(e.type)?.nom || '', html: e => `${evIcon(e)} ${esc(ET.get(e.type)?.nom || '')}` },
    { label: 'Évènement', get: e => e.titre, html: e => `<button class="link" data-act="oe" data-id="${esc(e.id)}">${esc(e.titre)}</button>${e.fichiers.length ? `<div class="note">${plural(e.fichiers.length, 'pièce jointe', 'pièces jointes')}</div>` : ''}` },
    { label: 'Lieu', edit: eEdit('lieu'), get: e => e.lieu },
    { label: 'Cercle', get: e => C.get(e.cercle)?.nom || '', html: e => (C.has(e.cercle) ? `<span class="chip"><i class="dot" style="background:${col(C.get(e.cercle).couleur)}"></i>${esc(C.get(e.cercle).nom)}</span>` : '') },
    { label: 'Nb', num: true, range: true, cls: 'n', w: 70, get: e => e.participants.length },
    { label: 'Participants', get: e => e.participants.map(id => P.get(id)?.nom || '?').join(', '), html: e => `<span class="note">${esc(e.participants.map(id => P.get(id)?.nom || '?').join(', '))}</span>` },
  ], eventsShown(), { onEdit: () => commit(), key: 'evenements', sort: { i: 0, dir: -1 }, empty: q || EV.type ? 'Aucun résultat.' : 'Aucun évènement. Ajoutez un repas, un mariage, une réunion…',
    actions: e => `<button class="sm" data-act="ee" data-id="${esc(e.id)}">Modifier</button> <button class="sm ghost" data-act="de" data-id="${esc(e.id)}">Supprimer</button>` });
}
/** Éléments du calendrier pour l'année y : évènements filtrés et anniversaires. */
function calItems(y) {
  const C = cById(), P = pById();
  const evs = eventsShown().filter(e => e.date.startsWith(y + '-')).sort((a, b) => a.titre.localeCompare(b.titre, 'fr'))
    .map(e => ({ date: e.date, k: 'e', id: e.id, label: e.titre, icon: evIcon(e), color: C.has(e.cercle) ? col(C.get(e.cercle).couleur) : '#8a90a0' }));
  const bd = EV.bday && (!EV.type || EV.type === 'anniversaire') ? birthdaysIn(D.personnes, y).map(b => { const p = P.get(b.id); return { date: b.date, k: 'b', id: b.id, label: `${p.nom}${b.age != null ? ` (${b.age} ans)` : ''}`, icon: '🎈', color: pColor(p, C) }; }) : [];
  const un = EV.bday && (!EV.type || EV.type === 'anniversaire' || EV.type === 'mariage') ? unionsIn(D.personnes, y).map(u => { const p = P.get(u.id), o = P.get(u.avec); return { date: u.date, k: 'b', id: u.id, label: `${o ? `${p.nom.split(' ')[0]} et ${o.nom.split(' ')[0]}` : p.nom}${u.ans != null ? ` (${u.ans} ans de ${u.d.type === 'pacs' ? 'PACS' : 'mariage'})` : ''}`, icon: DT.get(u.d.type).icon, color: pColor(p, C) }; }) : [];
  return byDay([...evs, ...bd, ...un]);
}
const calItem = x => `<button class="cal-it ${x.k === 'b' ? 'bd' : ''}" style="--c:${x.color}" data-act="${x.k === 'e' ? 'oe' : 'show'}" data-id="${esc(x.id)}" title="${esc(x.label)}"><span aria-hidden="true">${x.icon}</span> ${esc(x.label)}</button>`;
function renderCal() {
  const t = today(), y = EV.y, m = EV.m, items = calItems(y);
  const title = EV.vue === 'mois' ? `${MOIS[m][0].toUpperCase() + MOIS[m].slice(1)} ${y}` : String(y);
  let body;
  if (EV.vue === 'mois') {
    body = `<div class="cal-m" role="grid" aria-label="${esc(title)}"><div class="cal-h" role="row">${JOURS.map(j => `<div role="columnheader">${j}</div>`).join('')}</div>
      ${monthWeeks(y, m).map(w => `<div class="cal-w" role="row">${w.map(d => { const its = (d.date.startsWith(y + '-') ? items : calItems(+d.date.slice(0, 4))).get(d.date) || []; return `<div role="gridcell" class="cal-d ${d.dansMois ? '' : 'out'} ${d.date === t ? 'today' : ''}">
        <div class="cal-dn"><span>${d.jour}</span><button class="cal-add" data-act="nedate" data-id="${d.date}" aria-label="Ajouter un évènement le ${fdateLong(d.date)}" title="Ajouter un évènement">+</button></div>
        ${its.slice(0, 3).map(calItem).join('')}${its.length > 3 ? `<button class="cal-more" data-act="day" data-id="${d.date}">+ ${its.length - 3} autres</button>` : ''}</div>`; }).join('')}</div>`).join('')}</div>`;
  } else {
    body = `<div class="cal-y">${MOIS.map((nm, mi) => { const n = [...items].filter(([d, v]) => +d.slice(5, 7) === mi + 1).reduce((a, [, v]) => a + v.filter(x => x.k === 'e').length, 0);
      return `<div class="cal-ym"><button class="cal-ymt" data-act="gomonth" data-id="${mi}">${nm[0].toUpperCase() + nm.slice(1)}<small class="note">${n ? plural(n, 'évènement', 'évènements') : ''}</small></button>
      <div class="cal-mini">${JOURS.map(j => `<span class="cal-mh">${j[0].toUpperCase()}</span>`).join('')}${monthWeeks(y, mi).flat().map(d => { if (!d.dansMois) return '<span></span>'; const its = items.get(d.date) || []; const ev = its.filter(x => x.k === 'e');
        return its.length ? `<button class="cal-md ${ev.length ? 'has' : 'bdonly'} ${d.date === t ? 'today' : ''}" style="--c:${(ev[0] || its[0]).color}" data-act="${its.length === 1 && ev.length === 1 ? 'oe' : 'day'}" data-id="${its.length === 1 && ev.length === 1 ? esc(ev[0].id) : d.date}" title="${esc(its.map(x => x.icon + ' ' + x.label).join('\n'))}">${d.jour}</button>` : `<span class="cal-md ${d.date === t ? 'today' : ''}">${d.jour}</span>`; }).join('')}</div></div>`; }).join('')}</div>`;
  }
  $('#cal').innerHTML = `<div class="cal-bar"><div class="cal-nav"><button class="sm" data-act="calprev" aria-label="Précédent">‹</button><h3>${title}</h3><button class="sm" data-act="calnext" aria-label="Suivant">›</button><button class="sm" data-act="caltoday">Aujourd'hui</button></div>
    <label class="ck" style="font-size:14px"><input type="checkbox" id="calbd" ${EV.bday ? 'checked' : ''}>Afficher les anniversaires 🎈</label></div>${body}`;
  $('#calbd').addEventListener('change', ev => { EV.bday = ev.target.checked; renderCal(); });
}
/** Les évènements et anniversaires d'un jour. */
function openDay(date) {
  const its = calItems(+date.slice(0, 4)).get(date) || [];
  modal(`<h3>${esc(fdateLong(date))}</h3>${its.length ? `<div class="cal-day">${its.map(calItem).join('')}</div>` : '<p class="note">Rien ce jour-là.</p>'}
    <div class="btns"><button type="button" class="sm" data-act="nedate" data-id="${date}">Ajouter un évènement ce jour</button></div>`, null);
}
/** Fiche d'un évènement, ouverte depuis le calendrier ou la liste. */
function openEvent(id) {
  const e = D.evenements.find(x => x.id === id); if (!e) return;
  const C = cById(), P = pById(), ps = e.participants.map(x => P.get(x)).filter(Boolean).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  modal(`<h3>${evIcon(e)} ${esc(e.titre)}</h3>
    <p class="note" style="margin:-8px 0 10px">${esc(ET.get(e.type)?.nom || '')} · ${esc(fdateLong(e.date))}${e.lieu ? ' · ' + esc(e.lieu) : ''}</p>
    ${C.has(e.cercle) ? `<div class="chips" style="margin-bottom:12px"><span class="chip"><i class="dot" style="background:${col(C.get(e.cercle).couleur)}"></i>${esc(C.get(e.cercle).nom)}</span></div>` : ''}
    <div class="box"><h3>${plural(ps.length, 'participant', 'participants')}</h3><div class="soon" style="margin:0">${ps.map(p => `<button type="button" class="chip link" style="text-decoration:none" data-act="show" data-id="${esc(p.id)}">${avatar(p, 26, C)}${esc(p.nom)}</button>`).join('') || '<span class="note">Aucun participant.</span>'}</div></div>
    ${filesBox(e)}
    <div class="btns"><button type="button" class="pri" data-act="ee" data-id="${esc(e.id)}">Modifier</button><button type="button" data-act="evgraph" data-id="${esc(e.id)}">Voir dans le graphe</button><button type="button" class="ghost danger" data-act="de" data-id="${esc(e.id)}">Supprimer</button></div>`, null);
  hydrateFiles(fm);
}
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
const exportJSON = () => JSON.stringify({ cercles: D.cercles, personnes: D.personnes, evenements: D.evenements, liens: D.liens, masques: D.masques, rejets: D.rejets, ignores: D.ignores }, null, 1);
function renderStats() {
  const n = pairs(D.evenements, () => true).size;
  $('#stats').innerHTML = [[D.personnes.length, 'personnes'], [D.cercles.length, 'cercles'], [D.evenements.length, 'évènements'], [n + D.liens.length, 'liens']].map(([v, l]) => `<div><b>${v}</b><span>${l}</span></div>`).join('');
  $('#names').innerHTML = sortPeople(D.personnes).map(p => `<option value="${esc(personLabel(p))}">`).join('');
  $('#sample').hidden = !D.exemple;
  $('#out').value = exportJSON();
  if (view === 'donnees') renderQuality();
}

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
let backTo = null;
document.addEventListener('click', e => {
  const q = e.target.closest('[data-q]'); if (!q) return;
  const { k, a, b, i } = q.dataset, again = fm.dataset.review;
  if (q.dataset.q === 'ref') { reopenReview(again); renderQuality(); return; }
  D.ignores = D.ignores || [];
  if (q.dataset.q === 'merge') {
    const keep = fm.querySelector(`[name="keep${i}"]:checked`)?.value || a, drop = keep === a ? b : a;
    mergePersons(D, keep, drop); if (sel === drop) sel = keep;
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
function all() { renderStats(); filters(); renderPeople(); renderEvents(); renderCircles(); if (view === 'indicateurs') renderKpi(); if (view === 'graphe') drawGraph(); if (view === 'arbre') REL.render(); if (view === 'anniversaires') renderAnniv(); if (view === 'chronologie') renderChrono(); if (view === 'carte') MAP.render(); }
function commit() { save(); all(); }
// Pastille de visibilité de la fiche : un clic fait standard → haute → basse → standard.
document.addEventListener('click', e => {
  const b = e.target.closest('[data-viscyc]'); if (!b) return;
  const p = D.personnes.find(x => x.id === b.dataset.viscyc); if (!p || (p._o && !p._w)) return;
  p.visibilite = nextVis(p.visibilite); commit();
  document.querySelector(`[data-viscyc="${CSS.escape(p.id)}"]`)?.focus();
});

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

/* ---------- indicateurs ---------- */
const nf = (n, d = 0) => (n == null ? '—' : n.toLocaleString('fr-FR', { maximumFractionDigits: d }));
/** Barres horizontales : une seule série, la valeur écrite au bout de chaque barre. */
function bars(title, rows, { unit = '', empty = 'Rien à afficher.', act = '' } = {}) {
  const max = Math.max(1, ...rows.map(r => r.n));
  return `<div class="box kbox"><h3>${title}</h3>${rows.length ? `<table class="kbars"><tbody>${rows.map(r => `<tr title="${esc(r.label)} : ${nf(r.n)}${unit}">
    <th scope="row" style="padding-left:${(r.depth || 0) * 14}px">${r.couleur ? `<i class="dot" style="background:${col(r.couleur)}"></i>` : ''}${r.icon ? `<span aria-hidden="true">${r.icon}</span> ` : ''}${act && r.id ? `<button class="link" data-act="${act}" data-id="${esc(r.id)}">${esc(r.label)}</button>` : esc(r.label)}</th>
    <td>${r.n ? `<span class="kbar" style="width:${(r.n / max) * 100}%"></span>` : ''}</td><td class="n">${nf(r.n)}</td></tr>`).join('')}</tbody></table>` : `<p class="note">${empty}</p>`}</div>`;
}
const tile = (v, label, sub = '') => `<div class="ktile"><b>${v}</b><span>${label}</span>${sub ? `<small>${sub}</small>` : ''}</div>`;
function renderKpi() {
  const K = kpis(D), t = K.tuiles;
  $('#kpi').innerHTML = `<div class="ktiles">
    ${tile(nf(t.personnes), 'personnes', `${nf(t.femmes)} femmes · ${nf(t.hommes)} hommes${t.deces ? ` · ${plural(t.deces, 'personne décédée', 'personnes décédées')}` : ''}`)}
    ${tile(nf(t.ageMoyen), 'ans d\'âge moyen', t.ageMedian != null ? `âge médian ${nf(t.ageMedian, 1)} ans (personnes en vie)` : 'aucune année de naissance connue')}
    ${tile(nf(t.cercles), 'cercles', t.sousCercles ? `dont ${nf(t.sousCercles)} sous-cercles` : '')}
    ${tile(nf(t.evenements), 'évènements', `${nf(t.cetteAnnee)} cette année · ${nf(t.aVenir)} dans les 30 jours`)}
    ${tile(nf(t.partMoy, 1), 'participants par évènement', 'en moyenne')}
    ${tile(nf(t.liens), 'liens directs', `dont ${nf(t.liensFamille)} familiaux`)}
    ${tile(nf(t.pairesEv), 'paires de personnes', 'qui se sont croisées à un évènement')}
    ${tile(nf(t.aVerifier), 'parentés déduites', t.aVerifier ? '<button class="link" data-act="review">à vérifier</button>' : 'toutes vérifiées')}
    ${tile(nf(t.isoles), 'personnes isolées', 'sans évènement ni lien')}
  </div>
  <div class="kgrid">
    ${bars('Personnes par cercle', K.parCercle, { empty: 'Aucun cercle.' })}
    ${bars('Les plus connectées', K.connectes.map(x => ({ ...x, label: `${x.label}` })), { act: 'show', empty: 'Aucun évènement ni lien pour l\'instant.' })}
    ${bars('Évènements par année', K.parAnnee, { empty: 'Aucun évènement daté.' })}
    ${bars('Évènements par type', K.parType, { empty: 'Aucun évènement.' })}
    ${bars('Âges (personnes en vie)', K.ages)}
    ${bars('Fiches à compléter', K.aCompleter)}
  </div>
  <p class="note">Les sous-cercles comptent dans leur sur-cercle. « Les plus connectées » additionne évènements partagés et liens directs.</p>`;
}

/* ---------- fenêtres ---------- */
const ov = $('#ov'), fm = $('#fm'); let onOk = null;
function modal(html, ok, label = 'Enregistrer', wide = false, del = '') {
  fsExit();
  fm.dataset.review = '';
  fm.classList.toggle('wide', wide);
  fm.classList.remove('tpfull');
  fm.innerHTML = html + `<div class="acts">${del ? `<span class="del">${del}</span>` : ''}<button type="button" class="ghost" data-x>${ok ? 'Annuler' : 'Fermer'}</button>${ok ? `<button class="pri">${label}</button>` : ''}</div>`;
  onOk = ok; ov.hidden = false; fm.querySelector('input:not([type=checkbox]):not([type=file]),select,textarea,.pri')?.focus();
}
const delBtn = (act, id, label) => `<button type="button" class="ghost danger" data-act="${act}" data-id="${esc(id)}">${label}</button>`;
function closeM() {
  ov.hidden = true; onOk = null;
  const r = backTo; backTo = null;
  if (r && fm.dataset.review !== r) setTimeout(() => { if (ov.hidden) reopenReview(r); });
}
fm.addEventListener('submit', async e => { e.preventDefault(); if (onOk && (await onOk(fm.elements)) !== false) closeM(); });
fm.addEventListener('click', e => { if (e.target.closest('[data-x]')) closeM(); });
ov.addEventListener('click', e => { if (e.target === ov) closeM(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !ov.hidden) closeM(); });
const ask = (msg, fn, label = 'Supprimer') => modal(`<h3>Confirmer</h3><p>${msg}</p>`, () => { fn(); }, label);
function alertBox(msg) { modal(`<h3>Attention</h3><p>${esc(msg)}</p>`, null); }
const circleBoxes = sel => (T => T.order.map(c => `<label class="ck" style="margin-left:${T.depth(c.id) * 18}px"><input type="checkbox" name="c" value="${esc(c.id)}" ${sel.includes(c.id) ? 'checked' : ''}><i class="dot" style="background:${col(c.couleur)}"></i>${esc(c.nom)}</label>`).join(''))(CT()) || '<p class="note">Créez d\'abord un cercle.</p>';
const checked = name => [...fm.querySelectorAll(`[name=${name}]:checked`)].map(x => x.value);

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
    <fieldset><legend>Cercles</legend>${circleBoxes(p.cercles)}</fieldset>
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
    Object.assign(p, normPerson({ ...names, nomNaissance: f.nomNaissance.value, id: p.id }), { cercles: checked('c'), note: f.note.value.trim(), email: f.email.value.trim(), tel: f.tel.value.trim(), naissance: b, deces: dd, dates, ...normAddress({ voie: f.voie.value, cp: f.cp.value, ville: f.ville.value, departement: f.departement.value, region: f.region.value, pays: f.pays.value }), photo, genre: f.genre.value, visibilite: fm.querySelector('[name=visibilite]:checked')?.value || 'standard' });
    p.reseaux = normReseaux([...fm.querySelectorAll('#rlist .drow')].map(r => ({ type: r.querySelector('[data-k=rt]').value, v: r.querySelector('[data-k=rv]').value })));
    Object.assign(p, casedNames(p));
    if (isNew) D.personnes.push(p);
    linkMarriages(p, before); commit();
    // Ajoutée depuis le graphe : on la montre et on ouvre sa fiche.
    if (isNew && view === 'graphe') setTimeout(() => { if (V?.byId.has(p.id)) focusNode(p.id); else { sel = p.id; panel(); } });
  }, 'Enregistrer', false, isNew ? '' : delBtn('dp', p.id, 'Supprimer la personne'));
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
      if (!after) { SELP.clear(); bulkMsg = `Cercle « ${c.nom} » créé avec ${plural(k, 'personne', 'personnes')}.`; }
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

/* ---------- import de contacts ---------- */
async function readText(file) {
  const buf = await file.arrayBuffer();
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('windows-1252').decode(buf); }
}
/* ---------- import GEDCOM ---------- */
$('#gfile').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  let g; try { g = parseGedcom(await f.text()); } catch { alertMsg('Ce fichier n\'est pas un GEDCOM lisible.'); return; }
  if (!g.personnes.length) { alertMsg('Aucune personne trouvée dans ce fichier.'); return; }
  // Une personne déjà présente (mêmes prénoms et nom, même naissance ou naissance inconnue) n'est pas recréée.
  const key = p => nameKey(`${p.prenoms} ${p.nomFamille}`);
  const found = new Map(g.personnes.map(x => [x.ref, D.personnes.find(p => !p._o && key(p) === key(x) && (!x.naissance || !p.naissance || p.naissance === x.naissance))]));
  const nNew = [...found.values()].filter(x => !x).length;
  modal(`<h3>Importer un fichier GEDCOM</h3>
    <p>${plural(g.personnes.length, 'personne', 'personnes')} dans le fichier : <b>${plural(nNew, 'nouvelle', 'nouvelles')}</b>${g.personnes.length - nNew ? `, ${plural(g.personnes.length - nNew, 'déjà présente', 'déjà présentes')} (complétée${g.personnes.length - nNew > 1 ? 's' : ''} si besoin)` : ''}.</p>
    <p>${plural(g.couples.length, 'couple', 'couples')} et ${plural(g.parents.length, 'lien parent / enfant', 'liens parent / enfant')}.</p>
    <label class="f">Ajouter les nouvelles personnes au cercle<select name="gcer"><option value="">Aucun</option>${circleOptions()}</select></label>`,
  fm2 => {
    const cer = fm2.gcer.value, ids = new Map();
    for (const x of g.personnes) {
      let p = found.get(x.ref);
      if (p) { for (const k of ['genre', 'naissance', 'deces', 'nomNaissance', 'surnom']) if (!p[k] && x[k]) p[k] = x[k]; }
      else { p = normPerson({ ...x, id: uid(), cercles: cer ? [cer] : [] }); Object.assign(p, casedNames(p)); D.personnes.push(p); }
      ids.set(x.ref, p.id);
    }
    const has = (a, b, t) => D.liens.some(l => l.type === t && ((l.a === a && l.b === b) || (t === 'conjoint' && l.a === b && l.b === a)));
    for (const c of g.couples) {
      const a = ids.get(c.a), b = ids.get(c.b); if (!has(a, b, 'conjoint')) addLink({ a, b, type: 'conjoint' });
      if (c.mariage) for (const [x, y] of [[a, b], [b, a]]) { const p = D.personnes.find(q => q.id === x); if (!(p.dates || []).some(d => d.type === 'mariage' && d.avec === y)) p.dates = normDates([...(p.dates || []), { type: 'mariage', date: c.mariage, avec: y }]); }
    }
    for (const r of g.parents) { const a = ids.get(r.parent), b = ids.get(r.enfant); if (!has(a, b, 'parent')) addLink({ a, b, type: 'parent' }); }
    commit(); setTimeout(() => modal(`<h3>Import GEDCOM terminé</h3><p>${plural(nNew, 'personne ajoutée', 'personnes ajoutées')}. Retrouvez la famille dans l'onglet <a href="#arbre">Arbre</a>.</p>`, null, 'Fermer'));
  }, 'Importer');
});
$('#cfile').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  let list;
  try { list = parseContacts(await readText(f), f.name); } catch { list = []; }
  if (!list.length) return alertBox('Aucun contact trouvé dans ce fichier. Formats acceptés : CSV avec une ligne d\'en-têtes (Google Contacts, Outlook, tableur) ou vCard .vcf.');
  importPreview(list, f.name);
});

function importPreview(list, filename) {
  // Même nom = même personne, sauf si les dates de naissance connues diffèrent (deux « Brigitte Varoquier »).
  const sameBirth = (x, y) => !x || !y || normBirth(x) === normBirth(y);
  const seen = [];
  const rows = list.map((c, i) => {
    const k = nameKey(c.nom), dup = D.personnes.find(p => nameKey(p.nom) === k && sameBirth(p.naissance, c.naissance));
    const again = seen.some(x => x.k === k && sameBirth(x.n, c.naissance)); seen.push({ k, n: c.naissance });
    return { i, c, dup, act: dup ? 'merge' : again ? 'skip' : 'new' };
  });
  const cats = [...new Set(list.flatMap(c => c.categories))];
  const Cname = new Map(D.cercles.map(c => [nameKey(c.nom), c]));
  const known = cats.filter(x => Cname.has(nameKey(x))), unknown = cats.filter(x => !Cname.has(nameKey(x)));
  const nDup = rows.filter(r => r.dup).length;
  modal(`<h3>Importer ${plural(list.length, 'contact', 'contacts')}</h3>
    <p class="note" style="margin:-6px 0 12px">${esc(filename)}${nDup ? ` · ${plural(nDup, 'personne existe', 'personnes existent')} déjà : leurs fiches seront complétées sans rien écraser.` : ''}</p>
    <div class="two"><label class="f">Ajouter tous les contacts au cercle<select name="cer"><option value="">Aucun</option>${circleOptions()}</select></label>
    <div>${cats.length ? `<p class="note" style="margin:0 0 6px">Groupes du fichier : ${cats.map(esc).join(', ')}</p>${known.length ? `<p class="note" style="margin:0 0 6px">Rattachés automatiquement aux cercles du même nom : ${known.map(esc).join(', ')}.</p>` : ''}${unknown.length ? `<label class="ck" style="font-size:14px"><input type="checkbox" name="mkc">Créer les cercles manquants (${unknown.map(esc).join(', ')})</label>` : ''}` : ''}</div></div>
    <div class="btns" style="margin:0 0 8px"><button type="button" class="sm" data-all="1">Tout cocher</button><button type="button" class="sm" data-all="0">Tout décocher</button></div>
    <div class="preview"><table><thead><tr><th></th><th>Nom</th><th>Contact</th><th>Naissance</th><th>Groupes</th><th>Action</th></tr></thead><tbody>
    ${rows.map(r => `<tr class="${r.dup ? 'dup' : ''}"><td><input type="checkbox" name="row" value="${r.i}" ${r.act !== 'skip' ? 'checked' : ''} aria-label="Importer ${esc(r.c.nom)}"></td>
      <td><div class="namecell">${avatar({ nom: r.c.nom, photo: r.c.photo, cercles: [] }, 30)}<b>${esc(r.c.nom)}</b></div></td>
      <td class="note">${[r.c.email, r.c.tel].filter(Boolean).map(esc).join('<br>')}</td>
      <td class="note">${esc(birthField(r.c.naissance))}</td>
      <td class="note">${r.c.categories.map(esc).join(', ')}</td>
      <td>${r.dup ? `<select name="act${r.i}" aria-label="Que faire de ${esc(r.c.nom)}"><option value="merge">Compléter la fiche existante</option><option value="new">Créer une nouvelle fiche</option></select>` : '<span class="note">Nouvelle fiche</span>'}</td></tr>`).join('')}
    </tbody></table></div><p class="msg" id="err"></p>`,
  async f => {
    const pick = new Set(checked('row').map(Number));
    if (!pick.size) { $('#err').textContent = 'Cochez au moins un contact.'; return false; }
    fm.querySelector('.pri').disabled = true; fm.querySelector('.pri').textContent = 'Import en cours…';
    if (f.mkc?.checked) for (const name of unknown) { const c = { id: uid(), nom: name, couleur: PALETTE[D.cercles.length % PALETTE.length] }; D.cercles.push(c); F.cer.add(c.id); Cname.set(nameKey(name), c); }
    let nNew = 0, nMerge = 0, nLinks = 0;
    const made = new Map(); // ligne du fichier → personne créée ou complétée
    for (const r of rows) {
      if (!pick.has(r.i)) continue;
      const c = r.c, act = r.dup ? f['act' + r.i].value : 'new';
      let photo = '';
      if (c.photo) try { photo = await toPhoto(c.photo); } catch { /* photo illisible : ignorée */ }
      const cer = [f.cer.value, ...c.categories.map(x => Cname.get(nameKey(x))?.id)].filter(Boolean);
      if (act === 'merge') {
        const p = r.dup;
        for (const k of ['surnom', 'nomNaissance', 'genre', 'email', 'tel', 'naissance', 'deces']) if (!p[k] && c[k]) p[k] = k === 'naissance' || k === 'deces' ? normBirth(c[k]) : c[k];
        if (!p.adresse && (c.adresse || c.ville)) Object.assign(p, normAddress(c)); // adresse du fichier seulement si la fiche n'en a pas
        for (const d of c.dates || []) if (!(p.dates || []).some(x => x.type === d.type)) p.dates = normDates([...(p.dates || []), d]);
        if (!p.photo && photo) p.photo = photo;
        if (c.reseaux?.length) p.reseaux = normReseaux([...(p.reseaux || []), ...c.reseaux]);
        if (c.note && !p.note.includes(c.note)) p.note = [p.note, c.note].filter(Boolean).join('\n');
        p.cercles = [...new Set([...p.cercles, ...cer])];
        made.set(r.i, p); nMerge++;
      } else {
        const p = normPerson({ ...c, id: uid(), photo, cercles: [...new Set(cer)] }); Object.assign(p, casedNames(p));
        D.personnes.push(p); made.set(r.i, p); nNew++;
      }
    }
    // Couples et parents indiqués dans le fichier : on cherche d'abord parmi les contacts importés, puis dans vos fiches.
    const find = name => {
      const k = nameKey(name);
      const keys = p => [p.nom, `${p.prenoms} ${p.nomFamille}`, p.nomNaissance && `${firstName(p.prenoms)} ${p.nomNaissance}`].filter(Boolean).map(nameKey);
      const hits = [...new Set([...made.values()].filter(p => keys(p).includes(k)))];
      if (hits.length === 1) return hits[0];
      const old = D.personnes.filter(p => keys(p).includes(k));
      return !hits.length && old.length === 1 ? old[0] : null;
    };
    const linked = (a, b, type) => D.liens.some(l => l.type === type && ((l.a === a && l.b === b) || (type === 'conjoint' && l.a === b && l.b === a)));
    for (const r of rows) {
      const p = made.get(r.i); if (!p) continue;
      if (r.c.conjoint) { const o = find(r.c.conjoint); if (o && o !== p) { if (!linked(p.id, o.id, 'conjoint')) { D.liens.push({ id: uid(), a: p.id, b: o.id, type: 'conjoint', libelle: '' }); nLinks++; } for (const d of p.dates || []) if ((d.type === 'mariage' || d.type === 'pacs') && !d.avec) d.avec = o.id; linkMarriages(p, null); } }
      // Beau-parent : « Autre famille » avec le libellé beau-père / belle-mère (empêche d'en faire un parent par défaut).
      for (const n of r.c.beaux || []) { const o = find(n); if (o && o !== p && !D.liens.some(l => (l.a === p.id && l.b === o.id) || (l.a === o.id && l.b === p.id))) { D.liens.push({ id: uid(), a: p.id, b: o.id, type: 'famille', libelle: o.genre === 'h' ? 'beau-père' : o.genre === 'f' ? 'belle-mère' : 'beau-parent' }); nLinks++; } }
      for (const n of r.c.parents || []) { const o = find(n); if (o && o !== p && !linked(o.id, p.id, 'parent')) { D.liens.push({ id: uid(), a: o.id, b: p.id, type: 'parent', libelle: '' }); nLinks++; } }
    }
    D.exemple = false;
    commit();
    setTimeout(() => alertBoxOk(`${plural(nNew, 'personne ajoutée', 'personnes ajoutées')}${nMerge ? `, ${plural(nMerge, 'fiche complétée', 'fiches complétées')}` : ''}${nLinks ? `, ${plural(nLinks, 'lien familial créé', 'liens familiaux créés')}` : ''}.`));
  }, 'Importer', true);
  for (const b of fm.querySelectorAll('[data-all]')) b.addEventListener('click', () => { for (const x of fm.querySelectorAll('[name=row]')) x.checked = b.dataset.all === '1'; });
}
function alertBoxOk(msg) { modal(`<h3>Import terminé</h3><p>${esc(msg)}</p>`, null); }

/* ---------- actions ---------- */
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return; const id = b.dataset.id, a = b.dataset.act;
  if (!ov.hidden && ['dup', 'inc', 'lnk'].includes(fm.dataset.review) && ['ep', 'el'].includes(a)) backTo = fm.dataset.review;
  const P = () => D.personnes.find(x => x.id === id), E = () => D.evenements.find(x => x.id === id);
  ({
    np: () => formPerson(), ne: () => formEvent(), nc: () => formCircle(), nl: () => formLink(null, id),
    imc: () => $('#cfile').click(), gedimp: () => $('#gfile').click(), gedexp: () => download(`cercles-${today()}.ged`, toGedcom(D), 'text/plain;charset=utf-8'),
    ep: () => P() && formPerson(P()), ee: () => { const r = id.startsWith('ev:') ? D.evenements.find(x => 'ev:' + x.id === id) : E(); r && formEvent(r); },
    ec: () => { const c = D.cercles.find(x => x.id === id); c && formCircle(c); }, el: () => { const l = D.liens.find(x => x.id === id); l && formLink(l); },
    dp: () => ask(`Supprimer <b>${esc(P()?.nom)}</b> ? Cette personne sera retirée de tous les évènements et liens.`, () => { D.personnes = D.personnes.filter(x => x.id !== id); D.evenements.forEach(x => { x.participants = x.participants.filter(y => y !== id); }); D.liens = D.liens.filter(x => x.a !== id && x.b !== id); commit(); }),
    de: () => ask(`Supprimer l'évènement <b>${esc(E()?.titre)}</b> ?`, () => { const ids = E()?.fichiers.map(f => f.id) || []; D.evenements = D.evenements.filter(x => x.id !== id); F.ev?.delete(id); commit(); deleteFiles(ids).catch(() => {}); ids.forEach(forgetURL); }),
    dc: () => ask(`Supprimer le cercle <b>${esc(D.cercles.find(x => x.id === id)?.nom)}</b> ? Les personnes restent, seul le classement disparaît.${CT().kids(id).length ? ' Ses sous-cercles remontent d\'un niveau.' : ''}`, () => { const up = CT().parent(id); for (const x of D.cercles) if (x.parent === id) x.parent = up; D.cercles = D.cercles.filter(x => x.id !== id); D.personnes.forEach(p => { p.cercles = p.cercles.filter(c => c !== id); }); D.evenements.forEach(x => { if (x.cercle === id) x.cercle = ''; }); commit(); }),
    dl: () => ask((() => { const l = D.liens.find(x => x.id === id), Pm = pById(); return l ? `Supprimer la relation <b>${esc(Pm.get(l.a)?.nom)} est ${esc(roleOf(l, l.a))} ${esc(Pm.get(l.b)?.nom)}</b> ?` : 'Supprimer cette relation ?'; })(), () => { D.liens = D.liens.filter(x => x.id !== id); commit(); }),
    sel: () => focusNode(id), unsel: () => clearSel(),
    show: () => { if (!ov.hidden) closeM(); showPerson(id); },
    evall: () => { F.ev = null; filters(); drawGraph(); },
    lkx: () => { selL = null; hl(); panel(); },
    pathg: () => showPathInGraph(), pathx: () => { HLPATH = null; hl(); panel(); },
    review: () => openReview(), cmembers: () => openMembers(id), qdup: () => openDup(), qcase: () => openCase(), qinc: () => openIncoh(), icsdl: () => icsAct('icsdl'), icscopy: () => icsAct('icscopy'), icsnew: () => icsAct('icsnew'), icsdel: () => icsAct('icsdel'), restore: () => doRestore(id), hist: () => openHist(0), histp: () => openHist(+id), undo: () => doUndo(id), pprint: () => printPerson(id), path: () => openPath(id || ''), chprint: () => printChrono(), tprint: () => REL.printTree(), qlnk: () => openLinks(),
    oe: () => openEvent(id), day: () => openDay(id), nedate: () => formEvent(null, id),
    gomonth: () => { EV.vue = 'mois'; EV.m = +id; renderEvents(); },
    calprev: () => { if (EV.vue === 'mois') { EV.m--; if (EV.m < 0) { EV.m = 11; EV.y--; } } else EV.y--; renderCal(); },
    calnext: () => { if (EV.vue === 'mois') { EV.m++; if (EV.m > 11) { EV.m = 0; EV.y++; } } else EV.y++; renderCal(); },
    caltoday: () => { const d = new Date(); EV.y = d.getFullYear(); EV.m = d.getMonth(); renderCal(); },
    evgraph: () => { closeM(); Object.assign(F, { mode: 'b', ev: null, type: '', from: '', to: '' }); sel = 'ev:' + id; location.hash === '#graphe' ? (filters(), drawGraph()) : (location.hash = 'graphe', filters()); },
    cgt: () => { F.cg.has(id) ? F.cg.delete(id) : F.cg.add(id); filters(); drawGraph(); $(`#filters [data-act=cgt][data-id="${id}"]`)?.focus(); },
    lgt: () => { F.lg.has(id) ? F.lg.delete(id) : F.lg.add(id); filters(); drawGraph(); $(`#filters [data-act=lgt][data-id="${id}"]`)?.focus(); },
    cgall: () => { F.cg = new Set(D.cercles.filter(c => CT().kids(c.id).length).map(c => c.id)); filters(); drawGraph(); },
    cgnone: () => { F.cg = new Set(); filters(); drawGraph(); },
    lgall: () => { F.lg = new Set(LINK_CATS.map(c => c.id)); filters(); drawGraph(); }, lgnone: () => { F.lg = new Set(); filters(); drawGraph(); },
    cerall: () => { F.cer = new Set([...D.cercles.map(c => c.id), '_']); filters(); drawGraph(); },
    cernone: () => { F.cer = new Set(); filters(); drawGraph(); },
    ltall: () => { F.types = new Set(LINK_TYPES.map(t => t.id)); filters(); drawGraph(); }, ltnone: () => { F.types = new Set(); filters(); drawGraph(); },
    freset: () => { setVisShown(VIS_IDS); Object.assign(F, { cer: new Set([...D.cercles.map(c => c.id), '_']), ev: null, from: '', to: '', mode: 'p', minW: 1, types: new Set(LINK_TYPES.map(t => t.id)), ded: false, lk: false, grp: true, iso: false, type: '' }); sel = null; filters(); drawGraph(); }, evnone: () => { F.ev = new Set(); filters(); drawGraph(); },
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
  HLPATH = null; selL = null; sel = id; CUR = id;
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

/* ---------- données ---------- */
$('#copy').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('#out').value); $('#m1').textContent = 'JSON copié dans le presse-papiers.'; } catch { $('#out').select(); $('#m1').textContent = 'Copie bloquée : le texte est sélectionné, utilisez Ctrl+C.'; } });
// Sauvegarde complète : les données et le contenu de toutes les pièces jointes.
$('#dl').addEventListener('click', async () => {
  $('#m1').textContent = 'Préparation de la sauvegarde…';
  const ids = D.evenements.flatMap(e => e.fichiers.map(f => f.id));
  const fichiers = await exportFiles(ids).catch(() => ({}));
  const data = { cercles: D.cercles, personnes: D.personnes, evenements: D.evenements, liens: D.liens, masques: D.masques, rejets: D.rejets, ignores: D.ignores, fichiers };
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' })); a.download = `cercles-${today()}.json`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  $('#m1').textContent = ids.length ? `Sauvegarde téléchargée, avec ${plural(Object.keys(fichiers).length, 'pièce jointe', 'pièces jointes')}.` : 'Sauvegarde téléchargée.';
});
function reset(d, keepFiles = false) {
  if (!keepFiles) clearFiles().catch(() => {});
  // Les données partagées par d'autres ne font pas partie de « vos » données : elles restent.
  if (S.remote) for (const c of COLLS) { const sh = D[c].filter(x => x._o), ids = new Set(sh.map(x => x.id)); d[c] = [...d[c].filter(x => !ids.has(x.id)), ...sh]; }
  D = d; F.cer = new Set([...D.cercles.map(c => c.id), '_']); F.ev = null; pos.clear(); sel = null; commit(); }
async function importText(t, m) {
  let o, d;
  try { o = JSON.parse(t); d = norm(o); } catch { m.textContent = 'Ce texte n\'est pas un export valide.'; return; }
  d.exemple = false;
  await clearFiles().catch(() => {});
  let lost = 0;
  try { await importFiles(o.fichiers); } catch { lost = 1; }
  reset(d, true);
  const nf = d.evenements.reduce((n, e) => n + e.fichiers.length, 0);
  m.textContent = `Importé : ${plural(D.personnes.length, 'personne', 'personnes')}, ${plural(D.evenements.length, 'évènement', 'évènements')}${nf ? `, ${plural(nf, 'pièce jointe', 'pièces jointes')}` : ''}.${lost ? ' Certaines pièces jointes n\'ont pas pu être restaurées.' : ''}`;
}
$('#imp').addEventListener('click', () => importText($('#inp').value, $('#m2')));
$('#file').addEventListener('change', e => { const f = e.target.files[0]; if (f) f.text().then(t => importText(t, $('#m2'))); });
$('#demo').addEventListener('click', () => ask('Remplacer toutes vos données par l\'exemple ?', () => reset(sample())));
$('#wipe').addEventListener('click', () => ask('Effacer toutes les personnes, cercles, évènements et liens ? Pensez à exporter avant.', () => reset(emptyData())));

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
  for (const f of L.evenements.flatMap(e => e.fichiers)) {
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
  devicesBox();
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
    <p class="note">Pensez à télécharger d'abord la sauvegarde complète (onglet Données) si vous voulez en garder une copie.</p>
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
  $('#dnote').textContent = 'Vos données sont enregistrées sur le serveur, dans votre compte, images et documents compris. La sauvegarde complète vous en donne une copie sur votre ordinateur.';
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
function route() { const h = location.hash.slice(1) === 'relations' ? 'graphe' : location.hash.slice(1); keepPerson(view); view = VIEWS.includes(h) && (h !== 'utilisateurs' || isAdmin()) ? h : 'graphe';
  if (CUR && D.personnes.some(p => p.id === CUR)) { if (view === 'graphe') sel = CUR; else if (view === 'arbre') REL.state.root = CUR; else if (view === 'chronologie' && CH.personne) CH.personne = CUR; } for (const v of VIEWS) $('#v-' + v).hidden = v !== view; for (const a of document.querySelectorAll('#nav a')) a.toggleAttribute('aria-current', a.getAttribute('href') === '#' + view); $('#ncur').textContent = document.querySelector(`#nav a[href="#${view}"]`)?.textContent || ''; $('.nrow').classList.remove('open'); $('#nmenu').setAttribute('aria-expanded', 'false'); if (view === 'graphe') { drawGraph(); if (sel) setTimeout(() => centerGraph(400), 700); } if (view === 'arbre') REL.render(true); if (view === 'indicateurs') renderKpi(); if (view === 'donnees') { renderQuality(); renderSuivi(); } if (view === 'anniversaires') renderAnniv(); if (view === 'chronologie') renderChrono(); if (view === 'carte') MAP.render(); if (view === 'utilisateurs') renderUsers(); }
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
/* ---------- plein écran des graphes et cartes ---------- */
// API Fullscreen quand le navigateur la permet ; sinon (iPhone) la zone occupe toute la fenêtre.
var FS = null; // var : modal() peut être appelé avant cette ligne au démarrage
function fsRedraw() {
  for (const b of document.querySelectorAll('[data-fs]')) b.textContent = b.closest('.fsbox')?.classList.contains('fs-on') ? '✕ Quitter le plein écran' : '⛶ Plein écran';
  document.body.classList.toggle('fs-lock', !!FS);
  if (view === 'arbre') REL.render(); else if (view === 'carte') MAP.render(); else if (view === 'graphe' && svg) { const f = $('#fig'); svg.attr('viewBox', [-f.clientWidth / 2, -f.clientHeight / 2, f.clientWidth, f.clientHeight]); }
}
function fsExit() { if (!FS) return; if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); FS.classList.remove('fs-on'); FS = null; fsRedraw(); }
document.addEventListener('click', e => {
  const b = e.target.closest('[data-fs]'); if (!b) return;
  const box = b.closest('.fsbox'); if (!box) return;
  if (FS) { fsExit(); return; }
  FS = box; box.classList.add('fs-on');
  if (document.fullscreenEnabled && box.requestFullscreen) box.requestFullscreen().then(() => setTimeout(fsRedraw, 50)).catch(() => fsRedraw()); else fsRedraw();
});
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && FS) { FS.classList.remove('fs-on'); FS = null; fsRedraw(); } });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && FS && !document.fullscreenElement && ov.hidden) fsExit(); });
new ResizeObserver(() => { if (view !== 'graphe' || !svg) return; const f = $('#fig'); svg.attr('viewBox', [-f.clientWidth / 2, -f.clientHeight / 2, f.clientWidth, f.clientHeight]); }).observe($('#fig'));
initFold();
initPrefs();
initBlocks($('#filters'));
initTabs($('#filters'));
initSearch({ getD: () => D, esc, searchText, fdate, act: (a, id) => { const b = Object.assign(document.createElement('button'), { hidden: true }); b.dataset.act = a; b.dataset.id = id; document.body.append(b); b.click(); b.remove(); } });
{ let t; addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => { if (view === 'graphe') drawGraph(); if (view === 'arbre') REL.render(); }, 120); }); }
$('#nmenu').addEventListener('click', () => { const o = $('.nrow').classList.toggle('open'); $('#nmenu').setAttribute('aria-expanded', String(o)); });
renderStats(); filters(); renderPeople(); renderEvents(); renderCircles(); route();
