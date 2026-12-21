// Onglet Graphe : calcul et dessin du graphe, sélection, chemin surligné, filtres, plein écran.
import * as d3 from 'd3';
import { photoSrc } from '../photourl.js';
import { keyNav } from '../a11y.js';
import { col, LINK_TYPES, LT, LINK_CATS, linkCat, linkLabel, roleOf } from '../model.js';
import { LINK_COLORS } from '../relations.js';
import { deducedPairs } from '../review.js';
import { CAT_COLORS, circleRep, groupLinks } from '../groups.js';
import { visOf, visFilter, visVisible } from '../visibility.js';
import { MAP, REL, view } from '../main.js';
import { $, CT, D, F, cById, esc, fdate, ov, pById, pairs, plural } from './core.js';
import { linkTools, panel } from './fiche.js';
import { evIcon, typeOptions } from './evenements.js';
import { MOB, closeSheet, openSheet, visibleDy } from './gsheet.js';

/* ---------- graphe ---------- */
let V = null, sim = null, sel = null, selL = null, zoom = null, svg = null, root = null; const pos = new Map(); let lastLay = '', figRO = null, figSize = null, drawnW = 0, moved = false;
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
  // Taille connue par l'observateur : la lire sur la page forcerait à recalculer toute la mise en page à chaque dessin.
  const fig = $('#fig'); if (!figRO) { figRO = new ResizeObserver(([e]) => { figSize = e.contentRect.width ? [fig.clientWidth, fig.clientHeight] : null; if (svg && figSize && figSize[0] === drawnW) svg.attr('viewBox', [-figSize[0] / 2, -figSize[1] / 2, ...figSize]); }); figRO.observe(fig); }
  const [W, H] = figSize || [fig.clientWidth, fig.clientHeight]; if (!W) return;
  if (!svg) {
    svg = d3.select('#g'); svg.append('defs'); root = svg.append('g');
    zoom = d3.zoom().scaleExtent([.25, 4]).on('zoom', e => { root.attr('transform', e.transform); if (e.sourceEvent) moved = true; });
    svg.call(zoom).on('dblclick.zoom', null);
    svg.on('click', e => { if (e.target === svg.node()) clearSel(); });
  }
  svg.attr('viewBox', [-W / 2, -H / 2, W, H]); drawnW = W;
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
    .on('click', (e, d) => { e.stopPropagation(); selL = d; sel = null; hl(); panel(); openSheet('p'); });
  hit.append('title').text(d => ltitle(d) + ' (cliquer pour le détail)');
  const node = root.append('g').selectAll('g').data(V.nodes).join('g').attr('class', d => 'nd ' + d.k + (d.ghost ? ' ghost' : ''))
    .on('click', (e, d) => { e.stopPropagation(); sel = d.id; selL = null; hl(); panel(); if (MOB.matches) { openSheet('p'); reveal(d); } });
  // Zone de toucher invisible autour de chaque nœud : au doigt, les petites personnes restent faciles à choisir.
  node.append('circle').attr('class', 'tap').attr('r', d => Math.max(d.r + 6, 20));
  const pn = node.filter(d => d.k === 'p');
  pn.append('circle').attr('r', d => d.r).attr('fill', d => color(d.c)).attr('stroke', d => (d.c2 ? color(d.c2) : 'var(--bg)')).attr('stroke-width', d => (d.c2 ? 3.5 : 2));
  // Photo : un disque d'image découpé, posé sur le cercle coloré (qui reste visible en contour).
  pn.filter(d => d.ref.photo).each(function (d, i) {
    const id = 'clip' + i; const r = d.r - (d.c2 ? 2.5 : 1.5);
    defs.append('clipPath').attr('id', id).append('circle').attr('r', r);
    d3.select(this).append('image').attr('href', photoSrc(d.ref.photo)).attr('x', -r).attr('y', -r).attr('width', r * 2).attr('height', r * 2).attr('preserveAspectRatio', 'xMidYMid slice').attr('clip-path', `url(#${id})`);
  });
  node.filter(d => d.k === 'e').append('rect').attr('x', -8).attr('y', -8).attr('width', 16).attr('height', 16).attr('rx', 3).attr('transform', 'rotate(45)').attr('fill', 'var(--bg)').attr('stroke', d => color(d.c)).attr('stroke-width', 2.5);
  node.append('text').attr('dy', d => d.r + 15).text(d => d.label + (d.k === 'p' && d.ref.deces ? ' †' : ''));
  keyNav(node, {
    label: d => (d.k === 'p' ? d.ref.nom + (d.ref.deces ? ', décédé' + (d.ref.genre === 'f' ? 'e' : '') : '') : 'Évènement : ' + d.label) + (d.ghost ? ' (hors des critères)' : ''),
    xy: d => ({ x: d.x, y: d.y }), current: d => d.id === sel, escape: () => clearSel(),
  });
  node.filter(d => d.ghost).append('title').text('Hors des critères d\'affichage (cercles, liens ou visibilité) : affichée en grisé parce que c\'est la personne de la fiche.');
  // La disposition ne repart qu'au premier vrai déplacement : toucher une personne ne fait pas bouger tout le graphe.
  node.call(d3.drag().on('start', (e, d) => { d.drag = false; }).on('drag', (e, d) => { if (!d.drag) { d.drag = true; if (!e.active) sim.alphaTarget(.25).restart(); } d.fx = e.x; d.fy = e.y; }).on('end', (e, d) => { if (d.drag && !e.active) sim.alphaTarget(0); d.drag = false; d.fx = null; d.fy = null; }));
  // Personnes déjà placées (redessin après une modification) : le graphe ne repart pas de zéro, il se réajuste
  // en quelques dizaines d'images au lieu de 300, sans tout rebrasser.
  // Regroupement ou mode changés : la disposition doit se refaire entièrement.
  const lay = [F.grp, F.mode, act.join()].join('|'), placed = lay === lastLay ? V.nodes.filter(n => pos.has(n.id)).length / V.nodes.length : 0; lastLay = lay;
  // Téléphone : une disposition toute neuve est ajustée à l'écran quand elle s'est posée (si l'on n'a pas zoomé entre-temps).
  if (!placed) moved = false;
  sim = d3.forceSimulation(V.nodes).alpha(placed > .9 ? .12 : placed > .6 ? .35 : 1)
    .force('link', d3.forceLink(V.links).id(d => d.id).distance(d => (d.t === 'co' ? 120 / Math.sqrt(d.w) : d.t === 'rel' ? 70 : 85)).strength(d => (d.t === 'co' ? Math.min(1, .25 + d.w * .15) : .5)))
    .force('charge', d3.forceManyBody().strength(-280))
    .force('collide', d3.forceCollide(d => d.r + 16))
    .force('x', d3.forceX(cx).strength(F.grp ? .1 : .03)).force('y', d3.forceY(cy).strength(F.grp ? .1 : .03))
    .on('tick', () => {
      link.attr('x1', d => d.source.x).attr('y1', d => d.source.y)
        .attr('x2', d => { if (!arrow(d)) return d.target.x; const dx = d.target.x - d.source.x, L = Math.hypot(dx, d.target.y - d.source.y) || 1; return d.target.x - dx / L * (d.target.r + 3); })
        .attr('y2', d => { if (!arrow(d)) return d.target.y; const dy = d.target.y - d.source.y, L = Math.hypot(d.target.x - d.source.x, dy) || 1; return d.target.y - dy / L * (d.target.r + 3); });
      hit.attr('x1', d => d.source.x).attr('y1', d => d.source.y).attr('x2', d => d.target.x).attr('y2', d => d.target.y); node.attr('transform', d => `translate(${d.x},${d.y})`); for (const n of V.nodes) pos.set(n.id, { x: n.x, y: n.y }); });
  if (!placed && MOB.matches) sim.on('end', () => { if (!moved && !sel) fitAll(600); });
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
function clearSel() { sel = null; selL = null; closeSheet('p'); if (V?.nodes.some(n => n.ghost)) drawGraph(); else { hl(); panel(); } }
function focusNode(id) { sel = id; selL = null; hl(); panel(); openSheet('p'); const n = V && V.byId.get(id); if (n && n.x != null) svg.transition().duration(500).call(zoom.translateTo, n.x, n.y, [0, visibleDy()]); }
/** Toucher une personne : si le tiroir de la fiche la cache (ou si elle sort de l'écran), le graphe glisse pour la montrer au-dessus. */
function reveal(n) {
  if (n.x == null) return;
  const t = d3.zoomTransform(svg.node()), f = $('#fig').getBoundingClientRect(), dy = visibleDy();
  const x = t.x + t.k * n.x, y = t.y + t.k * n.y, h = f.height / 2 + 2 * dy; // h : bas de la partie visible (repère centré)
  if (Math.abs(x) > f.width / 2 - 30 || y < -f.height / 2 + 30 || y > h - 40) svg.transition().duration(400).call(zoom.translateTo, n.x, n.y, [0, dy]);
}
/** Tout le graphe dans le cadre (sans agrandir au-delà de 100 %), au-dessus du tiroir s'il est ouvert. */
function fitAll(ms = 500) {
  if (!svg || !V?.nodes.length) return;
  const f = $('#fig'), W = f.clientWidth, H = f.clientHeight + 2 * visibleDy(), xs = V.nodes.map(n => n.x), ys = V.nodes.map(n => n.y);
  const x0 = Math.min(...xs) - 40, x1 = Math.max(...xs) + 40, y0 = Math.min(...ys) - 30, y1 = Math.max(...ys) + 45;
  const k = Math.max(.25, Math.min(1, W / (x1 - x0), H / (y1 - y0)));
  svg.transition().duration(ms).call(zoom.transform, d3.zoomIdentity.translate(0, visibleDy()).scale(k).translate(-(x0 + x1) / 2, -(y0 + y1) / 2));
}
/** Fenêtre redimensionnée : même largeur (barre d'adresse du téléphone, clavier), seul le cadre change, sans tout redessiner. */
function resizeGraph() {
  const f = $('#fig'); if (!svg || !f.clientWidth) return drawGraph();
  if (f.clientWidth !== drawnW) return drawGraph();
  svg.attr('viewBox', [-f.clientWidth / 2, -f.clientHeight / 2, f.clientWidth, f.clientHeight]);
}
document.addEventListener('click', e => { const b = e.target.closest('[data-gzoom]'); if (b && svg) svg.transition().duration(250).call(zoom.scaleBy, +b.dataset.gzoom > 0 ? 1.4 : 1 / 1.4); });

/** Case « Tous » en tête de liste : cochée si tout est coché, à moitié sinon ; un clic coche tout, ou décoche tout si tout l'était. */
const MASTERS = {
  cer: () => [F.cer, [...D.cercles.map(c => c.id), '_']],
  lt: () => [F.types, LINK_TYPES.map(t => t.id)],
  ev: () => { const ids = D.evenements.map(e => e.id); return [F.ev || new Set(ids), ids]; },
};
const masterState = k => { const [set, ids] = MASTERS[k](), on = ids.filter(x => set.has(x)).length; return { on, n: ids.length, full: on === ids.length }; };
function master(k, pad) {
  const { on, n, full } = masterState(k);
  return `<div class="ckrow fall">${pad ? '<span class="gtg-sp"></span>' : ''}<label class="ck" title="${full ? 'Tout décocher' : 'Tout cocher'}"><input type="checkbox" data-master="${k}" data-act="${k}${full ? 'none' : 'all'}" ${full ? 'checked' : ''} ${on && !full ? 'data-mixed' : ''}>Tous <small class="note">${on} / ${n}</small></label></div>`;
}
/** Met à jour les cases « Tous » sans redessiner les filtres (le focus reste sur la case cliquée). */
function refreshMasters() {
  for (const x of $('#filters').querySelectorAll('[data-master]')) {
    const k = x.dataset.master, { on, n, full } = masterState(k);
    x.checked = full; x.indeterminate = on > 0 && !full; x.dataset.act = k + (full ? 'none' : 'all');
    x.closest('label').title = full ? 'Tout décocher' : 'Tout cocher'; x.closest('label').querySelector('small').textContent = `${on} / ${n}`;
  }
}
/** Bascule à deux positions (détaillé / regroupé) ; aucune n'est enfoncée quand le choix varie d'une ligne à l'autre. */
function seg(label, set, ids, [a0, t0, h0], [a1, t1, h1]) {
  const n = ids.filter(x => set.has(x)).length, b = (a, t, h, p) => `<button type="button" data-act="${a}" aria-pressed="${p}" title="${h}">${t}</button>`;
  return `<div class="fseg" role="group" aria-label="${label}"><span class="note">${label}</span><span class="seg">${b(a0, t0, h0, n === 0)}${b(a1, t1, h1, n === ids.length)}</span></div>`;
}
function filters() {
  const evs = [...D.evenements].sort((a, b) => b.date.localeCompare(a.date));
  const T = CT(), rep = circleRep(T, F.cg), hasTree = D.cercles.some(c => T.kids(c.id).length);
  $('#filters').innerHTML = `<div class="btns" style="margin:0 0 14px"><button class="sm" data-act="freset">Réinitialiser les filtres</button></div>
  <div class="box"><h3>Cercles</h3>${hasTree ? seg('Sous-cercles', F.cg, D.cercles.filter(c => T.kids(c.id).length).map(c => c.id), ['cgnone', 'Séparés', 'Afficher chaque sous-cercle séparément'], ['cgall', 'Regroupés', 'Fondre les sous-cercles dans leur cercle parent']) : ''}${master('cer', hasTree)}${T.order.filter(c => rep(c.id) === c.id).map(c => {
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
  <div class="box"><h3>Liens directs</h3>${seg('Traits', F.lg, LINK_CATS.map(c => c.id), ['lgnone', 'Par type', 'Un trait par type de lien'], ['lgall', 'Par catégorie', 'Un seul trait par catégorie entre deux personnes'])}${master('lt', true)}
    ${LINK_CATS.map(c => { const ts = LINK_TYPES.filter(t => t.cat === c.id), on = ts.filter(t => F.types.has(t.id)).length, g = F.lg.has(c.id); return `<div class="ckrow"><button type="button" class="gtg" data-act="lgt" data-id="${c.id}" aria-expanded="${!g}" title="${g ? 'Dégrouper : un trait par type de lien' : 'Regrouper : un seul trait par paire de personnes pour cette catégorie'}">${g ? '▸' : '▾'}</button><label class="ck"><input type="checkbox" data-f="lcat" value="${c.id}" ${on === ts.length ? 'checked' : ''} ${on && on < ts.length ? 'data-mixed' : ''}>${g ? `<i class="dot" style="background:${CAT_COLORS[c.id]}"></i>` : ''}<b>${esc(c.nom)}</b></label></div>${g ? '' : ts.map(t => `<label class="ck" style="margin-left:46px"><input type="checkbox" data-f="lt" value="${t.id}" ${F.types.has(t.id) ? 'checked' : ''}><i class="dot" style="background:${LINK_COLORS[t.id]}"></i>${esc(t.nom)}</label>`).join('')}`; }).join('')}
    <label class="ck" style="margin-top:6px"><input type="checkbox" data-f="ded" ${F.ded ? 'checked' : ''}>Parenté déduite <small class="note">(pointillés)</small></label>
    <label class="ck lk-only" style="margin-top:6px" title="Masque les personnes qui n'ont aucun lien des types cochés"><input type="checkbox" data-f="lk" ${F.lk ? 'checked' : ''}><b>Seulement les personnes reliées par ces liens</b></label>${F.lk && !F.types.size && !F.ded ? '<p class="note" style="margin:4px 0 0">Cochez au moins un type de lien.</p>' : ''}</div>
  <div class="box"><h3>Période</h3><div class="dates"><label style="font-size:13px">Du<input type="date" data-f="from" value="${esc(F.from)}"></label><label style="font-size:13px">Au<input type="date" data-f="to" value="${esc(F.to)}"></label></div></div>
  <div class="box"><h3>Évènements</h3><select data-f="type" aria-label="Type d'évènement" style="margin-bottom:8px">${typeOptions(F.type, 'Tous les types')}</select>${evs.length ? master('ev', false) : ''}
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
  if (f === 'cer' || f === 'ev') refreshMasters();
  drawGraph();
});

/* ---------- plein écran des graphes et cartes ---------- */
// API Fullscreen quand le navigateur la permet ; sinon (iPhone) la zone occupe toute la fenêtre.
var FS = null; // var : modal() peut être appelé avant cette ligne au démarrage
function fsRedraw() {
  for (const b of document.querySelectorAll('[data-fs]')) { const on = b.closest('.fsbox')?.classList.contains('fs-on'); if ('fsShort' in b.dataset) { b.textContent = on ? '✕' : '⛶'; b.setAttribute('aria-label', on ? 'Quitter le plein écran' : 'Plein écran'); } else b.textContent = on ? '✕ Quitter le plein écran' : '⛶ Plein écran'; }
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
function setHLPATH(v) { HLPATH = v; }
function setSel(v) { sel = v; }
function setSelL(v) { selL = v; }
/** Onglet quitté : la disposition du graphe caché ne tourne plus pour rien. */
const pauseGraph = () => { if (!sim) return; if (sim.alpha() > .05) lastLay = ''; sim.stop(); }; // disposition pas finie : elle reprendra en entier
export { HLPATH, V, clearSel, drawGraph, fitAll, resizeGraph, pauseGraph, filters, focusNode, fsExit, hl, linkPanel, pos, sel, selL, setHLPATH, setSel, setSelL, svg, zoom };
