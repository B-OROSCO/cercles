// Onglet « Relations » : réseau des liens directs et arbre familial.
import { personOptions, psortToggle } from './psort.js';
import { visFilter, visVisible, visBadge } from './visibility.js';
import * as d3 from 'd3';
import { LINK_TYPES, LT, LINK_CATS, byLinkCat, lifeYears } from './model.js';
import { buildFamily, kin, relatives } from './kinship.js';
import { familyLayout, familyEdges, familyDegree } from './familytree.js';

export const LINK_COLORS = { conjoint: '#d9466f', parent: '#e0533c', fratrie: '#ef8a3a', grandparent: '#b5487a', arrieregp: '#8e3f87', famille: '#c4891a', ami: '#1c9a85', collegue: '#3a6bd4', manager: '#6a4fc9', autre: '#8a90a0' };
const FAMILY = new Set(['conjoint', 'parent', 'fratrie', 'grandparent', 'arrieregp', 'famille']);

/**
 * ctx : { getD, esc, avatar(p, size), pColor(p), initials(nom), onShow(id), onChange() (enregistre et redessine) }
 */
export function initRelations(ctx) {
  const $ = s => document.querySelector(s);
  const { esc } = ctx;
  const R = { asc: true, desc: true, lat: true, morts: false, allies: true, vue: 'reseau', types: new Set(LINK_TYPES.map(t => t.id)), deduit: false, tous: false, sel: null, root: null, up: 3, down: 3 };
  let svg, root, zoom, sim; const pos = new Map();

  function setup() {
    if (svg) return;
    svg = d3.select('#rg'); svg.append('defs'); root = svg.append('g');
    zoom = d3.zoom().scaleExtent([.2, 3]).on('zoom', e => root.attr('transform', e.transform));
    svg.call(zoom).on('dblclick.zoom', null);
    svg.on('click', e => { if (e.target === svg.node() && R.vue === 'reseau') { R.sel = null; highlight(); panel(); } });
    // Flèches des liens orientés (parent → enfant, manager → collaborateur).
    const defs = svg.select('defs');
    for (const [t, c] of Object.entries(LINK_COLORS)) defs.append('marker').attr('id', 'arr-' + t).attr('viewBox', '0 -5 10 10').attr('refX', 10).attr('refY', 0).attr('markerUnits', 'userSpaceOnUse').attr('markerWidth', 11).attr('markerHeight', 11).attr('orient', 'auto').append('path').attr('d', 'M0,-5L10,0L0,5').attr('fill', c);
  }
  const P = () => new Map(ctx.getD().personnes.map(p => [p.id, p]));
  const first = nom => nom.split(' ')[0];

  /* ---------- barre d'outils ---------- */
  function toolbar() {
    const D = ctx.getD(), E = familyEdges(D);
    const fam = D.personnes.filter(p => familyDegree(E, p.id)).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
    if (!R.root || !fam.some(p => p.id === R.root)) R.root = fam.sort((a, b) => familyDegree(E, b.id) - familyDegree(E, a.id))[0]?.id || null;
    const gopt = (v, cur) => [1, 2, 3, 4, 5].map(n => `<option value="${n}" ${n === cur ? 'selected' : ''}>${n}</option>`).join('');
    $('#rtools').innerHTML = `<div class="seg" role="group" aria-label="Vue"><button data-rvue="reseau" aria-pressed="${R.vue === 'reseau'}">Réseau des liens</button><button data-rvue="arbre" aria-pressed="${R.vue === 'arbre'}">Arbre familial</button></div>
      ${R.vue === 'arbre' ? `<label class="rt">Personne <select id="rroot" class="psel">${personOptions(fam, R.root)}</select></label>${psortToggle()}
        <span class="rt tri" role="group" aria-label="Branches de l'arbre"><label class="ck"><input type="checkbox" id="r-asc" ${R.asc ? 'checked' : ''}>Ascendants</label><label class="ck"><input type="checkbox" id="r-desc" ${R.desc ? 'checked' : ''}>Descendants</label><label class="ck" title="Frères et sœurs, oncles et tantes, cousins, neveux…"><input type="checkbox" id="r-lat" ${R.lat ? 'checked' : ''}>Collatéraux</label></span>
        ${R.asc || R.lat ? `<label class="rt">Générations au-dessus <select id="rup">${gopt(0, R.up)}</select></label>` : ''}${R.desc || R.lat ? `<label class="rt">en dessous <select id="rdown">${gopt(0, R.down)}</select></label>` : ''}`
      : `<label class="ck rt"><input type="checkbox" id="rded" ${R.deduit ? 'checked' : ''}>Ajouter la parenté déduite</label><label class="ck rt"><input type="checkbox" id="rall" ${R.tous ? 'checked' : ''}>Montrer aussi les personnes sans lien</label>`}
      <button class="sm" id="rfit">Recentrer</button><button type="button" class="sm" data-act="path">Chemin entre deux personnes</button>${R.vue === 'arbre' ? '<button type="button" class="sm" data-act="tprint">Imprimer l\'arbre / PDF</button>' : ''}`;
    setTimeout(() => document.querySelectorAll('#rlegend [data-mixed]').forEach(x => { x.indeterminate = true; }));
    $('#rlegend').innerHTML = R.vue === 'reseau' ? `<div class="rcats">${LINK_CATS.map(c => { const ts = LINK_TYPES.filter(t => t.cat === c.id), on = ts.filter(t => R.types.has(t.id)).length; return `<div class="rcat"><label class="ck rcat-h"><input type="checkbox" data-rcat="${c.id}" ${on === ts.length ? 'checked' : ''} ${on && on < ts.length ? 'data-mixed' : ''}><b>${esc(c.nom)}</b></label><div class="chips">${ts.map(t => `<label class="chip rleg"><input type="checkbox" data-rt="${t.id}" ${R.types.has(t.id) ? 'checked' : ''}><i class="dot" style="background:${LINK_COLORS[t.id]}"></i>${esc(t.nom)}</label>`).join('')}</div></div>`; }).join('')}<div class="rcat-all"><button class="sm" data-rtall="1">Tous</button><button class="sm" data-rtall="0">Aucun</button></div><div class="rcat"><b class="rcat-h">Visibilité</b>${visFilter()}</div></div>`
      : (() => {
        const masques = (D.masques || []).map(id => P().get(id)).filter(Boolean);
        return `<div class="rmask">${visFilter()}<label class="ck rt"><input type="checkbox" id="rmorts" ${R.morts ? 'checked' : ''}>Masquer les personnes décédées</label>
          <label class="ck rt"><input type="checkbox" id="rallies" ${R.allies ? '' : 'checked'}>Masquer les conjoints par alliance</label>
          ${masques.length ? `<span class="rt note">Masqués :</span>${masques.map(p => `<button type="button" class="chip" data-runhide="${esc(p.id)}" title="Réafficher ${esc(p.nom)}">${esc(p.nom)} ✕</button>`).join('')}<button type="button" class="sm ghost" data-runhide="*">Tout réafficher</button>` : ''}</div>
          <p class="note">Cliquez une personne pour centrer l'arbre sur elle, ou sur ⊘ pour la masquer. Masquer une personne cache aussi la branche qu'on ne rejoint qu'en passant par elle.</p>`;
      })();
  }

  /* ---------- réseau ---------- */
  let V = null;
  function drawNetwork(W, H) {
    const D = ctx.getD(), Pm = new Map([...P()].filter(([, p]) => visVisible(p)));
    const links = D.liens.filter(l => R.types.has(l.type) && Pm.has(l.a) && Pm.has(l.b) && l.a !== l.b).map(l => ({ source: l.a, target: l.b, t: l.type, ref: l }));
    if (R.deduit) {
      const K = buildFamily(D), direct = new Set(D.liens.map(l => [l.a, l.b].sort().join('|')));
      const famIds = [...new Set(D.liens.filter(l => FAMILY.has(l.type)).flatMap(l => [l.a, l.b]))].filter(id => Pm.has(id));
      if (famIds.length <= 300) for (let i = 0; i < famIds.length; i++) for (let j = i + 1; j < famIds.length; j++) {
        const a = famIds[i], b = famIds[j], k = [a, b].sort().join('|'); if (direct.has(k) || ctx.rejets().has(k)) continue;
        const lab = kin(K, a, b); if (lab) links.push({ source: a, target: b, t: 'deduit', lab: `${Pm.get(b).nom} est ${lab} de ${Pm.get(a).nom}` });
      }
    }
    const used = new Set(links.flatMap(l => [l.source, l.target]));
    const nodes = D.personnes.filter(p => Pm.has(p.id) && (R.tous || used.has(p.id))).map(p => ({ id: p.id, ref: p, r: p.photo ? 16 : 12 }));
    for (const n of nodes) { const o = pos.get(n.id); if (o) { n.x = o.x; n.y = o.y; } }
    V = { nodes, links };
    if (!nodes.length) { emptyMsg(D.liens.length ? 'Aucun lien de ces types. Cochez d\'autres types de relation.' : 'Aucun lien direct pour l\'instant. Ajoutez-en depuis l\'onglet Personnes ou la fiche d\'une personne.'); return; }
    const link = root.append('g').selectAll('line').data(links).join('line').attr('class', d => 'rl ' + (d.t === 'deduit' ? 'ded' : ''))
      .attr('stroke', d => LINK_COLORS[d.t] || 'currentColor').attr('stroke-width', d => (d.t === 'deduit' ? 1.2 : FAMILY.has(d.t) ? 2.6 : 2))
      .attr('marker-end', d => (d.t !== 'deduit' && !LT.get(d.t)?.sym ? `url(#arr-${d.t})` : null));
    link.append('title').text(d => (d.t === 'deduit' ? d.lab : `${Pm.get(d.ref.a).nom} est ${LT.get(d.t).ab} ${Pm.get(d.ref.b).nom}${d.ref.libelle ? ` (${d.ref.libelle})` : ''}`));
    const node = root.append('g').selectAll('g').data(nodes).join('g').attr('class', 'nd p').on('click', (e, d) => { e.stopPropagation(); R.sel = d.id; highlight(); panel(); });
    drawPerson(node, d => d.r);
    node.append('text').attr('dy', d => d.r + 15).text(d => d.ref.nom);
    node.call(d3.drag().on('start', (e, d) => { if (!e.active) sim.alphaTarget(.25).restart(); d.fx = d.x; d.fy = d.y; }).on('drag', (e, d) => { d.fx = e.x; d.fy = e.y; }).on('end', (e, d) => { if (!e.active) sim.alphaTarget(0); d.fx = null; d.fy = null; }));
    sim = d3.forceSimulation(nodes)
      .force('link', d3.forceLink(links).id(d => d.id).distance(d => (d.t === 'conjoint' ? 55 : d.t === 'deduit' ? 160 : FAMILY.has(d.t) ? 90 : 120)).strength(d => (d.t === 'deduit' ? .05 : .7)))
      .force('charge', d3.forceManyBody().strength(-320)).force('collide', d3.forceCollide(d => d.r + 18))
      .force('x', d3.forceX(0).strength(.05)).force('y', d3.forceY(0).strength(.05))
      .on('tick', () => {
        link.each(function (d) { // la flèche s'arrête au bord du cercle
          const dx = d.target.x - d.source.x, dy = d.target.y - d.source.y, L = Math.hypot(dx, dy) || 1, r = d.target.r + 3;
          d3.select(this).attr('x1', d.source.x).attr('y1', d.source.y).attr('x2', d.target.x - dx / L * r).attr('y2', d.target.y - dy / L * r);
        });
        node.attr('transform', d => `translate(${d.x},${d.y})`); for (const n of nodes) pos.set(n.id, { x: n.x, y: n.y });
      });
    highlight();
  }
  function highlight() {
    if (!V || R.vue !== 'reseau') return;
    const near = new Set();
    if (R.sel) { near.add(R.sel); for (const l of V.links) { if (l.source.id === R.sel) near.add(l.target.id); if (l.target.id === R.sel) near.add(l.source.id); } }
    root.selectAll('.nd').classed('dim', d => R.sel && !near.has(d.id)).classed('on', d => d.id === R.sel);
    root.selectAll('.rl').classed('dim', d => R.sel && d.source.id !== R.sel && d.target.id !== R.sel);
  }

  /* ---------- arbre ---------- */
  const CW = 176, CH = 66, GX = 22, GY = 90;
  function drawTree() {
    const D = ctx.getD(), Pm = P();
    if (!R.root) { emptyMsg('Aucun lien familial pour l\'instant. Ajoutez des liens parent / enfant, conjoints ou frère / sœur.'); return; }
    const hidden = new Set(D.masques || []);
    if (R.morts) for (const p of D.personnes) if (p.deces) hidden.add(p.id);
    for (const p of D.personnes) if (!visVisible(p)) hidden.add(p.id);
    hidden.delete(R.root);
    const T = familyLayout(D, R.root, R.up, R.down, { mode: 'choix', asc: R.asc, desc: R.desc, lat: R.lat, hidden, allies: R.allies }), K = buildFamily(D);
    const at = new Map(T.nodes.map(n => [n.id, { ...n, X: n.x * (CW + GX), Y: n.gen * (CH + GY) }]));
    const g = root.append('g').attr('class', 'tree');
    // Filiations : un trait coudé depuis le couple (ou le parent) jusqu'à l'enfant.
    g.append('g').selectAll('path').data(T.filiations).join('path').attr('class', 'tl')
      .attr('d', f => { const ps = f.parents.map(p => at.get(p)), c = at.get(f.child); const x0 = ps.reduce((s, p) => s + p.X, 0) / ps.length, y0 = ps[0].Y + (ps.length === 2 ? 0 : CH / 2), ym = c.Y - CH / 2 - GY / 2; return `M${x0},${y0}V${ym}H${c.X}V${c.Y - CH / 2}`; });
    g.append('g').selectAll('line').data(T.couples).join('line').attr('class', 'tc')
      .attr('x1', ([a, b]) => Math.min(at.get(a).X, at.get(b).X) + CW / 2).attr('x2', ([a, b]) => Math.max(at.get(a).X, at.get(b).X) - CW / 2).attr('y1', ([a]) => at.get(a).Y).attr('y2', ([a]) => at.get(a).Y);
    g.append('g').selectAll('path').data(T.fratries).join('path').attr('class', 'tf')
      .attr('d', ([a, b]) => { const A = at.get(a), B = at.get(b); return `M${A.X},${A.Y - CH / 2}V${A.Y - CH / 2 - 18}H${B.X}V${B.Y - CH / 2}`; });
    const cards = g.append('g').selectAll('g').data([...at.values()]).join('g').attr('class', d => 'card' + (d.id === R.root ? ' root' : '')).attr('transform', d => `translate(${d.X},${d.Y})`)
      .on('click', (e, d) => { e.stopPropagation(); if (d.id === R.root) return; R.root = d.id; render(true); });
    cards.append('title').text(d => (d.id === R.root ? Pm.get(d.id).nom : `${Pm.get(d.id).nom} — cliquez pour centrer l'arbre`));
    cards.append('rect').attr('x', -CW / 2).attr('y', -CH / 2).attr('width', CW).attr('height', CH).attr('rx', 12).attr('stroke', d => ctx.pColor(Pm.get(d.id)));
    const av = cards.append('g').attr('transform', `translate(${-CW / 2 + 26},0)`).datum(d => ({ id: d.id, ref: Pm.get(d.id), r: 17 }));
    drawPerson(av, () => 17);
    cards.append('text').attr('class', 'cn').attr('x', -CW / 2 + 50).attr('y', -10).text(d => clip(Pm.get(d.id).nom, 15) + (Pm.get(d.id).deces ? ' †' : ''));
    cards.append('text').attr('class', 'ck2').attr('x', -CW / 2 + 50).attr('y', 6).text(d => (d.id === R.root ? 'personne centrale' : clip(kin(K, R.root, d.id) || '', 20)));
    cards.append('text').attr('class', 'ck3').attr('x', -CW / 2 + 50).attr('y', 22).text(d => lifeYears(Pm.get(d.id)));
    cards.classed('dead', d => !!Pm.get(d.id).deces);
    // Bouton ⊘ pour masquer la personne (pas la personne centrale).
    const hb = cards.filter(d => d.id !== R.root).append('g').attr('class', 'hide').attr('transform', `translate(${CW / 2 - 12},${-CH / 2 + 12})`)
      .on('click', (e, d) => { e.stopPropagation(); const D2 = ctx.getD(); D2.masques = [...new Set([...(D2.masques || []), d.id])]; ctx.onChange(); });
    hb.append('title').text(d => `Masquer ${Pm.get(d.id).nom} de l'arbre`);
    hb.append('circle').attr('r', 9);
    hb.append('text').attr('dy', '.35em').text('⊘');
  }
  const clip = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

  /** Disque coloré, avec la photo ou les initiales. */
  let clipN = 0;
  function drawPerson(sel, r) {
    const defs = svg.select('defs');
    sel.append('circle').attr('r', r).attr('fill', d => ctx.pColor(d.ref)).attr('stroke', 'var(--bg)').attr('stroke-width', 2);
    sel.filter(d => d.ref.photo).each(function (d) {
      const id = 'rclip' + clipN++, rr = r(d) - 1.5;
      defs.append('clipPath').attr('id', id).attr('class', 'tmp').append('circle').attr('r', rr);
      d3.select(this).append('image').attr('href', d.ref.photo).attr('x', -rr).attr('y', -rr).attr('width', rr * 2).attr('height', rr * 2).attr('preserveAspectRatio', 'xMidYMid slice').attr('clip-path', `url(#${id})`);
    });
    sel.filter(d => !d.ref.photo).append('text').attr('class', 'ini').attr('dy', '.35em').text(d => ctx.initials(d.ref.nom)).style('font-size', d => `${Math.round(r(d) * .75)}px`);
  }
  function emptyMsg(t) { root.append('text').attr('text-anchor', 'middle').attr('fill', 'currentColor').attr('opacity', .6).text(t); }

  /* ---------- panneau ---------- */
  function panel() {
    const D = ctx.getD(), Pm = P(), id = R.vue === 'arbre' ? R.root : R.sel, p = id && Pm.get(id);
    if (!p) {
      const counts = LINK_TYPES.map(t => [t, D.liens.filter(l => l.type === t.id).length]).filter(([, n]) => n);
      $('#rpanel').innerHTML = `<div class="box"><h3>Relations</h3><p style="margin:0 0 8px">${D.liens.length} lien${D.liens.length > 1 ? 's' : ''} direct${D.liens.length > 1 ? 's' : ''}</p><p style="margin:0 0 10px"><button class="sm" data-act="nl">Ajouter un lien</button></p>${byLinkCat(counts, ([t]) => t.id).map(([c, l]) => `<h4 class="rch">${esc(c.nom)} <small style="display:inline">· ${l.reduce((s, [, n]) => s + n, 0)}</small></h4><ul class="list">${l.map(([t, n]) => `<li><i class="dot" style="background:${LINK_COLORS[t.id]}"></i> ${esc(t.nom)} <small style="display:inline">· ${n}</small></li>`).join('')}</ul>`).join('')}</div>${(() => { const n = ctx.countDeduced(); return n ? `<div class="box"><h3>Parentés déduites</h3><p style="margin:0 0 8px">${n} à vérifier</p><button class="sm pri" data-rreview>Vérifier les parentés</button></div>` : ''; })()}<p class="note">Cliquez une personne pour voir ses relations. Les flèches vont du parent vers l'enfant, du manager vers le collaborateur.</p>`;
      return;
    }
    const direct = D.liens.filter(l => l.a === id || l.b === id).map(l => ({ l, o: Pm.get(l.a === id ? l.b : l.a) })).filter(x => x.o);
    const rej = ctx.rejets(), fam = relatives(buildFamily(D), id).filter(r => !direct.some(x => x.o.id === r.id) && !rej.has([id, r.id].sort().join('|')));
    const role = (l) => { const t = LT.get(l.type); return t.sym || l.a === id ? t.ab : t.ba; };
    $('#rpanel').innerHTML = `<div class="box"><div class="who">${ctx.avatar(p, 56)}<div><h2>${esc(p.nom)} ${visBadge(p.visibilite, false, !p._o || p._w ? p.id : null)}</h2></div></div>
      <div class="btns"><button class="sm" data-rshow="${esc(id)}">Voir la fiche</button><button class="sm" data-act="nl" data-id="${esc(id)}">Ajouter un lien</button><button class="sm" data-act="path" data-id="${esc(id)}">Chemin vers…</button><button class="sm" data-act="pprint" data-id="${esc(id)}">Imprimer / PDF</button><button class="sm ghost danger" data-act="dp" data-id="${esc(id)}">Supprimer</button>${R.vue === 'reseau' && familyDegree(familyEdges(D), id) ? `<button class="sm" data-rtree="${esc(id)}">Voir son arbre</button>` : ''}</div>${p.deces || p.naissance ? `<p class="note" style="margin-top:8px">${esc(lifeYears(p))}${p.deces ? ' · décédé·e' : ''}</p>` : ''}</div>
      ${byLinkCat(direct, x => x.l.type).map(([c, l]) => `<div class="box"><h3>${c.nom}</h3><ul class="list">${l.map(x => `<li><button class="link" data-rsel="${esc(x.o.id)}">${esc(x.o.nom)}</button><small><i class="dot" style="background:${LINK_COLORS[x.l.type]}"></i> ${esc(first(p.nom))} est ${esc(role(x.l))} ${esc(first(x.o.nom))}${x.l.libelle ? ` · ${esc(x.l.libelle)}` : ''}</small><span class="ltools"><button type="button" class="sm ghost" data-act="el" data-id="${esc(x.l.id)}">Modifier</button><button type="button" class="sm ghost danger" data-act="dl" data-id="${esc(x.l.id)}">Supprimer</button></span></li>`).join('')}</ul></div>`).join('')}
      ${fam.length ? `<div class="box"><h3>Parenté déduite</h3><ul class="list">${fam.map(r => `<li><button class="link" data-rsel="${esc(r.id)}">${esc(Pm.get(r.id).nom)}</button><small>${esc(r.label)} · <i>déduit</i></small>${ctx.kinTools(id, r.id, r.label)}</li>`).join('')}</ul></div>` : ''}`;
  }

  /* ---------- rendu ---------- */
  function render(fit = false) {
    setup(); toolbar();
    const fig = $('#rfig'), W = fig.clientWidth, H = fig.clientHeight; if (!W) return;
    svg.attr('viewBox', [-W / 2, -H / 2, W, H]);
    if (sim) sim.stop(); root.selectAll('*').remove(); svg.selectAll('defs .tmp').remove(); V = null;
    if (R.vue === 'reseau') drawNetwork(W, H); else drawTree();
    panel();
    if (R.vue === 'arbre' || fit) fitView(R.vue === 'arbre' ? 0 : 900);
  }
  function fitView(delay) {
    setTimeout(() => {
      const fig = $('#rfig'), W = fig.clientWidth, H = fig.clientHeight, b = root.node().getBBox();
      if (!b.width) return;
      const k = Math.min(1.2, .9 * Math.min(W / b.width, H / b.height));
      svg.transition().duration(400).call(zoom.transform, d3.zoomIdentity.scale(k).translate(-(b.x + b.width / 2), -(b.y + b.height / 2)));
    }, delay);
  }

  /* ---------- évènements ---------- */
  document.addEventListener('click', e => {
    const t = e.target;
    const v = t.closest('[data-rvue]'); if (v) { R.vue = v.dataset.rvue; render(true); return; }
    const a = t.closest('[data-rtall]'); if (a) { const m = a.dataset.rtall; R.types = new Set(m === '1' ? LINK_TYPES.map(x => x.id) : []); render(); return; }
    const s = t.closest('[data-rsel]'); if (s) { const id = s.dataset.rsel; if (R.vue === 'arbre') { R.root = id; render(true); } else { R.sel = id; highlight(); panel(); } return; }
    const tr = t.closest('[data-rtree]'); if (tr) { R.vue = 'arbre'; R.root = tr.dataset.rtree; render(true); return; }
    const uh = t.closest('[data-runhide]'); if (uh) { const D2 = ctx.getD(), id = uh.dataset.runhide; D2.masques = id === '*' ? [] : (D2.masques || []).filter(x => x !== id); ctx.onChange(); return; }
    const sh = t.closest('[data-rshow]'); if (sh) { ctx.onShow(sh.dataset.rshow); return; }
    if (t.id === 'rfit') fitView(0);
    if (t.closest('[data-rreview]')) ctx.openReview();
  });
  document.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.rt) { t.checked ? R.types.add(t.dataset.rt) : R.types.delete(t.dataset.rt); render(); }
    if (t.dataset.rcat) { for (const x of LINK_TYPES.filter(x => x.cat === t.dataset.rcat)) t.checked ? R.types.add(x.id) : R.types.delete(x.id); render(); }
    else if (t.id === 'rded') { R.deduit = t.checked; render(); }
    else if (t.id === 'rall') { R.tous = t.checked; render(); }
    else if (t.id === 'rroot') { R.root = t.value; render(true); }
    else if (t.id === 'rup') { R.up = +t.value; render(true); }
    else if (t.id === 'r-asc' || t.id === 'r-desc' || t.id === 'r-lat') { R[t.id.slice(2)] = t.checked; render(true); }
    else if (t.id === 'rmorts') { R.morts = t.checked; render(true); }
    else if (t.id === 'rallies') { R.allies = !t.checked; render(true); }
    else if (t.id === 'rdown') { R.down = +t.value; render(true); }
  });
  /** Arbre affiché, en SVG autonome cadré sur son contenu, pour l'impression. */
  function treeSVG() {
    if (!root || R.vue !== 'arbre') return '';
    const b = root.node().getBBox(), pad = 20, c = svg.node().cloneNode(true);
    c.querySelector(':scope > g')?.removeAttribute('transform');
    c.setAttribute('viewBox', `${b.x - pad} ${b.y - pad} ${b.width + 2 * pad} ${b.height + 2 * pad}`);
    c.removeAttribute('width'); c.removeAttribute('height'); c.removeAttribute('id'); c.setAttribute('class', 'ptree');
    c.querySelectorAll('g.hide').forEach(x => x.remove());
    if (b.width <= b.height) c.classList.add('haut');
    return { svg: c.outerHTML, large: b.width > b.height };
  }
  function printTree() {
    const t = treeSVG(); if (!t) return;
    const p = ctx.getD().personnes.find(x => x.id === R.root);
    ctx.printPage(`<article class="parbre"><h1>Arbre familial${p ? ` · ${esc(p.nom)}` : ''}</h1>${t.svg}</article>`, { title: `Arbre ${p?.nom || ''}`, paysage: t.large });
  }
  return { printTree, render, state: R };
}
