import { keep } from './keep.js';
// Onglet « Arbre » : arbre familial centré sur une personne (le réseau des liens est dans le graphe).
import { personOptions, psortToggle } from './psort.js';
import { visFilter, visVisible, visBadge } from './visibility.js';
import * as d3 from 'd3';
import { LINK_TYPES, LT, byLinkCat, lifeYears } from './model.js';
import { buildFamily, kin, relatives } from './kinship.js';
import { familyLayout, familyEdges, familyDegree } from './familytree.js';
import { FRAMES, LINKS, PAGES, PALETTES, DIVORCES, FONDS, COLORS, DEFAULTS, pageSVG, frameThumb, linkThumb, divorcedPairs, colorValue } from './treeprint.js';

export const LINK_COLORS = { conjoint: '#d9466f', parent: '#e0533c', fratrie: '#ef8a3a', grandparent: '#b5487a', arrieregp: '#8e3f87', famille: '#c4891a', ami: '#1c9a85', collegue: '#3a6bd4', manager: '#6a4fc9', autre: '#8a90a0' };
const FAMILY = new Set(['conjoint', 'parent', 'fratrie', 'grandparent', 'arrieregp', 'famille']);

/**
 * ctx : { getD, esc, avatar(p, size), pColor(p), initials(nom), onShow(id), onChange() (enregistre et redessine) }
 */
export function initRelations(ctx) {
  const $ = s => document.querySelector(s);
  const { esc } = ctx;
  const R = keep('arbre', { asc: true, desc: true, lat: true, morts: false, allies: true, vue: 'arbre', root: null, up: 3, down: 3 }, { skip: ['root'] });
  const TP = keep('impression-arbre', { ...DEFAULTS, cases: {}, liens: {}, colors: {}, disp: 'gauche' });
  let svg, root, zoom, LAST = null, tpLive = null, tpFit = null;
  addEventListener('resize', () => { if (document.querySelector('#fm.tpfull') && !document.querySelector('#ov').hidden) tpFit?.(); });

  function setup() {
    if (svg) return;
    svg = d3.select('#rg'); svg.append('defs'); root = svg.append('g');
    zoom = d3.zoom().scaleExtent([.2, 3]).on('zoom', e => root.attr('transform', e.transform));
    svg.call(zoom).on('dblclick.zoom', null);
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
    $('#rtools').innerHTML = `<label class="rt">Personne <select id="rroot" class="psel">${personOptions(fam, R.root)}</select></label>${psortToggle()}
        <span class="rt tri" role="group" aria-label="Branches de l'arbre"><label class="ck"><input type="checkbox" id="r-asc" ${R.asc ? 'checked' : ''}>Ascendants</label><label class="ck"><input type="checkbox" id="r-desc" ${R.desc ? 'checked' : ''}>Descendants</label><label class="ck" title="Frères et sœurs de la personne et de ses ascendants (oncles, grands-oncles…), sans leurs ascendants ni leurs descendants"><input type="checkbox" id="r-lat" ${R.lat ? 'checked' : ''}>Collatéraux</label></span>
        ${R.asc || R.lat ? `<label class="rt">Générations au-dessus <select id="rup">${gopt(0, R.up)}</select></label>` : ''}${R.desc || R.lat ? `<label class="rt">en dessous <select id="rdown">${gopt(0, R.down)}</select></label>` : ''}
      <button class="sm" id="rfit">Recentrer</button><button type="button" class="sm" data-act="path">Chemin entre deux personnes</button><button type="button" class="sm" data-act="tprint">Imprimer l'arbre / PDF</button>`;
    $('#rlegend').innerHTML = (() => {
        const masques = (D.masques || []).map(id => P().get(id)).filter(Boolean);
        return `<div class="rmask">${visFilter()}<label class="ck rt"><input type="checkbox" id="rmorts" ${R.morts ? 'checked' : ''}>Masquer les personnes décédées</label>
          <label class="ck rt"><input type="checkbox" id="rallies" ${R.allies ? '' : 'checked'}>Masquer les conjoints par alliance</label>
          ${masques.length ? `<span class="rt note">Masqués :</span>${masques.map(p => `<button type="button" class="chip" data-runhide="${esc(p.id)}" title="Réafficher ${esc(p.nom)}">${esc(p.nom)} ✕</button>`).join('')}<button type="button" class="sm ghost" data-runhide="*">Tout réafficher</button>` : ''}</div>
          <p class="note">Cliquez une personne pour centrer l'arbre sur elle, ou sur ⊘ pour la masquer. Masquer une personne cache aussi la branche qu'on ne rejoint qu'en passant par elle.</p>`;
      })();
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
    // Données de l'arbre affiché, pour l'impression A4 (cadres et liens au choix).
    LAST = { ...T, rootId: R.root, divorces: divorcedPairs(D), people: Object.fromEntries(T.nodes.map(n => { const p = Pm.get(n.id); return [n.id, { nom: p.nom, kin: kin(K, R.root, n.id) || '', years: lifeYears(p), photo: p.photo || '', color: ctx.pColor(p), dead: !!p.deces, ini: ctx.initials(p.nom) }]; })) };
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
    const D = ctx.getD(), Pm = P(), id = R.root, p = id && Pm.get(id);
    if (!p) {
      const counts = LINK_TYPES.map(t => [t, D.liens.filter(l => l.type === t.id).length]).filter(([, n]) => n);
      $('#rpanel').innerHTML = `<div class="box"><h3>Relations</h3><p style="margin:0 0 8px">${D.liens.length} lien${D.liens.length > 1 ? 's' : ''} direct${D.liens.length > 1 ? 's' : ''}</p><p style="margin:0 0 10px"><button class="sm" data-act="nl">Ajouter un lien</button></p>${byLinkCat(counts, ([t]) => t.id).map(([c, l]) => `<h4 class="rch">${esc(c.nom)} <small style="display:inline">· ${l.reduce((s, [, n]) => s + n, 0)}</small></h4><ul class="list">${l.map(([t, n]) => `<li><i class="dot" style="background:${LINK_COLORS[t.id]}"></i> ${esc(t.nom)} <small style="display:inline">· ${n}</small></li>`).join('')}</ul>`).join('')}</div>${(() => { const n = ctx.countDeduced(); return n ? `<div class="box"><h3>Parentés déduites</h3><p style="margin:0 0 8px">${n} à vérifier</p><button class="sm pri" data-rreview>Vérifier les parentés</button></div>` : ''; })()}<p class="note">Choisissez une personne pour afficher son arbre.</p>`;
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
    root.selectAll('*').remove(); svg.selectAll('defs .tmp').remove();
    drawTree();
    panel();
    fitView(0);
  }
  function fitView(delay) {
    setTimeout(() => {
      const fig = $('#rfig'), W = fig.clientWidth, H = fig.clientHeight, b = root.node().getBBox();
      if (!b.width) return;
      // La personne centrale est au milieu ; l'échelle laisse voir tout l'arbre autour d'elle.
      const r = root.select('.card.root').datum?.(), cx = r ? r.X : b.x + b.width / 2, cy = r ? r.Y : b.y + b.height / 2;
      const hw = Math.max(cx - b.x, b.x + b.width - cx, 1), hh = Math.max(cy - b.y, b.y + b.height - cy, 1);
      const k = Math.min(1.2, .92 * Math.min(W / (2 * hw), H / (2 * hh)));
      svg.transition().duration(400).call(zoom.transform, d3.zoomIdentity.scale(k).translate(-cx, -cy));
    }, delay);
  }

  /* ---------- évènements ---------- */
  document.addEventListener('click', e => {
    const t = e.target;
    const s = t.closest('[data-rsel]'); if (s) { R.root = s.dataset.rsel; render(true); return; }
    const tr = t.closest('[data-rtree]'); if (tr) { R.root = tr.dataset.rtree; if (location.hash !== '#arbre') location.hash = 'arbre'; else render(true); return; }
    const uh = t.closest('[data-runhide]'); if (uh) { const D2 = ctx.getD(), id = uh.dataset.runhide; D2.masques = id === '*' ? [] : (D2.masques || []).filter(x => x !== id); ctx.onChange(); return; }
    const sh = t.closest('[data-rshow]'); if (sh) { ctx.onShow(sh.dataset.rshow); return; }
    const tp = t.closest('#tpv [data-n], #tpv [data-l], [data-tpreset], [data-tpdisp], [data-tpcr]'); if (tp) { tpLive?.(tp); return; }
    if (t.id === 'rfit') fitView(0);
    if (t.closest('[data-rreview]')) ctx.openReview();
  });
  document.addEventListener('change', e => {
    const t = e.target;
    if (t.closest('#fm .tp')) { tpLive?.(t); return; }
    if (t.id === 'rroot') { R.root = t.value; render(true); }
    else if (t.id === 'rup') { R.up = +t.value; render(true); }
    else if (t.id === 'r-asc' || t.id === 'r-desc' || t.id === 'r-lat') { R[t.id.slice(2)] = t.checked; render(true); }
    else if (t.id === 'rmorts') { R.morts = t.checked; render(true); }
    else if (t.id === 'rallies') { R.allies = !t.checked; render(true); }
    else if (t.id === 'rdown') { R.down = +t.value; render(true); }
  });
  document.addEventListener('input', e => { if (e.target.id === 'tpt' || e.target.id === 'tps') tpLive?.(null); else if (e.target.id?.startsWith('tpc-')) tpLive?.(e.target); });
  /** Arbre affiché, en SVG autonome cadré sur son contenu, pour l'impression. */
  function treeSVG() {
    if (!root) return '';
    const b = root.node().getBBox(), pad = 20, c = svg.node().cloneNode(true);
    c.querySelector(':scope > g')?.removeAttribute('transform');
    c.setAttribute('viewBox', `${b.x - pad} ${b.y - pad} ${b.width + 2 * pad} ${b.height + 2 * pad}`);
    c.removeAttribute('width'); c.removeAttribute('height'); c.removeAttribute('id'); c.setAttribute('class', 'ptree');
    c.querySelectorAll('g.hide').forEach(x => x.remove());
    if (b.width <= b.height) c.classList.add('haut');
    return { svg: c.outerHTML, large: b.width > b.height };
  }
  /** Fenêtre « Imprimer l'arbre » : cadres des cases, liens, cadre de page, palette, avec aperçu de la page A4. */
  function printTree() {
    if (!LAST) { ctx.printPage(`<article class="parbre"><h1>Arbre familial</h1>${treeSVG().svg || ''}</article>`, { title: 'Arbre' }); return; }
    const T = LAST, p = ctx.getD().personnes.find(x => x.id === T.rootId);
    const titre = `Arbre familial${p ? ` de ${p.nom}` : ''}`;
    const tiles = (name, list, thumb, cur) => list.map(x => `<label class="tp-tile" title="${esc(x.nom)}"><input type="radio" name="${name}" value="${x.id}" ${x.id === cur ? 'checked' : ''}>${thumb(x.id)}<span>${esc(x.nom)}</span></label>`).join('');
    const group = (name, list, thumb, cur) => ['moderne', 'ancien'].map(g => `<div class="tp-g"><small>${g === 'moderne' ? 'Modernes' : 'Anciens'}</small><div class="tp-tiles">${tiles(name, list.filter(x => x.genre === g), thumb, cur)}</div></div>`).join('');
    const sel = (id, list, cur) => `<select id="${id}">${list.map(x => `<option value="${x.id}" ${x.id === cur ? 'selected' : ''}>${esc(x.nom)}</option>`).join('')}</select>`;
    const FG = () => (FRAMES.find(x => x.id === TP.frame) || FRAMES[0]).genre;
    const colorRows = () => COLORS.map(c => `<label class="tp-col" title="${esc(c.nom)}"><input type="color" id="tpc-${c.id}" value="${colorValue(TP, c.id, FG())}"><span>${esc(c.nom)}</span>${TP.colors[c.id] ? `<button type="button" class="sm ghost" data-tpcr="${c.id}" title="Revenir à la couleur de la palette">Auto</button>` : '<small>auto</small>'}</label>`).join('');
    ctx.modal(`<div class="tp-head"><h3>Imprimer l'arbre en A4</h3><span class="seg" role="group" aria-label="Place des réglages"><button type="button" data-tpdisp="gauche" aria-pressed="${TP.disp !== 'dessous'}">Réglages à gauche</button><button type="button" data-tpdisp="dessous" aria-pressed="${TP.disp === 'dessous'}">Réglages en dessous</button></span></div>
      <div class="tp ${TP.disp === 'dessous' ? 'dessous' : 'gauche'}">
        <div class="tp-opts">
          <fieldset class="tp-wide"><legend>Cadre des cases</legend>${group('tpf', FRAMES, id => frameThumb(id, TP.palette, TP.colors), TP.frame)}</fieldset>
          <fieldset class="tp-wide"><legend>Liens entre les cases</legend>${group('tpl', LINKS, id => linkThumb(id, TP.palette, TP.colors), TP.link)}</fieldset>
          <fieldset><legend>Couleurs</legend><label class="f">Palette${sel('tpk', PALETTES, TP.palette)}</label><div class="tp-cols" id="tpcols">${colorRows()}</div></fieldset>
          <fieldset><legend>Page</legend>
            <div class="two"><label class="f">Fond${sel('tpfo', FONDS, TP.fond)}</label><label class="f">Cadre de la page${sel('tpp', PAGES, TP.page)}</label></div>
            <div class="two"><label class="f">Orientation${sel('tpo', [{ id: 'auto', nom: 'Automatique' }, { id: 'portrait', nom: 'Portrait' }, { id: 'paysage', nom: 'Paysage' }], TP.orient)}</label><label class="f">Couples divorcés${sel('tpd', DIVORCES, TP.divorce)}</label></div>
          </fieldset>
          <fieldset><legend>Texte</legend>
            <label class="f">Titre<input id="tpt" value="${esc(titre)}"></label>
            <label class="f">Sous-titre (facultatif)<input id="tps" value="${esc(TP.sub)}" placeholder="Par exemple : Famille DURAND, 1850 – 2026"></label>
            <p class="tp-cks"><label class="ck"><input type="checkbox" id="tpph" ${TP.photos ? 'checked' : ''}>Photos et initiales</label><label class="ck"><input type="checkbox" id="tpki" ${TP.kin ? 'checked' : ''}>Lien de parenté</label><label class="ck"><input type="checkbox" id="tpye" ${TP.years ? 'checked' : ''}>Années</label></p>
          </fieldset>
        </div>
        <div class="tp-prev"><div id="tpv"></div><div class="tp-info"><p class="note" id="tpn"></p><div id="tpsel" class="tp-sel"></div></div></div>
      </div>`, () => { const r = build(); ctx.printPage(`<article class="parbre-a4">${r.svg}</article>`, { title: $('#tpt')?.value || 'Arbre', paysage: r.orient === 'paysage', foot: false }); }, 'Imprimer / PDF', true);
    document.querySelector('#fm').classList.add('tpfull');
    const date = `Imprimé le ${new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })} depuis Cercles`;
    function read() {
      const v = n => document.querySelector(`#fm [name=${n}]:checked`)?.value;
      Object.assign(TP, { frame: v('tpf') || TP.frame, link: v('tpl') || TP.link, page: $('#tpp').value, fond: $('#tpfo').value, palette: $('#tpk').value, divorce: $('#tpd').value, orient: $('#tpo').value, sub: $('#tps').value, photos: $('#tpph').checked, kin: $('#tpki').checked, years: $('#tpye').checked });
    }
    let SEL = null;
    function build(uid = 'p', edit = false) { read(); return pageSVG(T, { ...TP, title: $('#tpt').value.trim(), date, uid, edit, sel: edit ? SEL : null }); }
    const nm = id => esc(T.people[id]?.nom || '?');
    const opts = (list, cur, def) => `<option value="">${esc(def)}</option>` + ['moderne', 'ancien'].map(g => `<optgroup label="${g === 'moderne' ? 'Modernes' : 'Anciens'}">${list.filter(x => x.genre === g).map(x => `<option value="${x.id}" ${x.id === cur ? 'selected' : ''}>${esc(x.nom)}</option>`).join('')}</optgroup>`).join('');
    function linkName(k) {
      const [t, rest] = [k[0], k.slice(2)];
      if (t === 'f') { const [c, ps] = rest.split('<'); return `Filiation : ${ps.split('+').map(nm).join(' et ')} → ${nm(c)}`; }
      const [a, b] = rest.split('|');
      return `${t === 'c' ? (T.divorces.has(rest) ? 'Couple divorcé' : 'Couple') : 'Frères et sœurs'} : ${nm(a)} et ${nm(b)}`;
    }
    function selPanel() {
      const ids = new Set(T.nodes.map(n => n.id)), masked = Object.keys(TP.cases).filter(id => TP.cases[id].hide && ids.has(id) && id !== T.rootId);
      const custom = Object.keys(TP.cases).filter(id => TP.cases[id].frame && ids.has(id)).length + Object.keys(TP.liens).length;
      let h = '';
      if (SEL && !SEL.includes(':') && T.people[SEL]) {
        const c = TP.cases[SEL] || {}, root = SEL === T.rootId;
        h = `<h4>${nm(SEL)}</h4><label class="ck"><input type="checkbox" id="tpshow" ${c.hide && !root ? '' : 'checked'} ${root ? 'disabled' : ''}>Imprimer cette case${root ? ' (personne centrale)' : ''}</label>
          <label class="f">Cadre de cette case<select id="tpcf">${opts(FRAMES, c.frame, 'Comme les autres cases')}</select></label>`;
      } else if (SEL) {
        h = `<h4>${linkName(SEL)}</h4><label class="f">Style de ce lien<select id="tplf">${opts(LINKS, TP.liens[SEL], 'Comme les autres liens')}</select></label>`;
      } else h = '<p class="note">Cliquez une case de l\'aperçu pour la retirer de l\'impression ou lui donner son propre cadre, ou un lien pour changer son style.</p>';
      if (masked.length || custom) h += `<p class="tp-reset">${masked.length ? `<span class="note">${masked.length} case${masked.length > 1 ? 's' : ''} non imprimée${masked.length > 1 ? 's' : ''}</span> <button type="button" class="sm ghost" data-tpreset="hide">Tout réimprimer</button>` : ''}${custom ? `<button type="button" class="sm ghost" data-tpreset="style">Cadres et liens identiques partout</button>` : ''}</p>`;
      $('#tpsel').innerHTML = h;
    }
    function preview(thumbs) {
      const r = build('v', true);
      $('#tpv').innerHTML = r.svg; $('#tpv').className = r.orient; fitPreview();
      $('#tpn').innerHTML = `A4 ${r.orient} · noms imprimés à environ ${String(r.pt).replace('.', ',')} pt${r.pt < 6 ? ' : <b>petit</b>, réduisez le nombre de générations ou passez en paysage' : ''}.`;
      selPanel();
      if (thumbs) {
        document.querySelectorAll('#fm [name=tpf]').forEach(i => i.nextElementSibling.outerHTML = frameThumb(i.value, TP.palette, TP.colors));
        document.querySelectorAll('#fm [name=tpl]').forEach(i => i.nextElementSibling.outerHTML = linkThumb(i.value, TP.palette, TP.colors));
        $('#tpcols').innerHTML = colorRows();
      }
    }
    /** La page A4 occupe toute la place disponible dans l'aperçu, à ses proportions. */
    function fitPreview() {
      const box = $('#tpv'), svg = box?.querySelector('svg'); if (!svg) return;
      const [vw, vh] = svg.getAttribute('viewBox').split(' ').slice(2).map(Number);
      const W = box.clientWidth - 20, H = box.clientHeight - 20, k = Math.min(W / vw, H / vh);
      if (k > 0) { svg.style.width = `${Math.floor(vw * k)}px`; svg.style.height = `${Math.floor(vh * k)}px`; }
    }
    tpFit = fitPreview;
    tpLive = t => {
      if (t?.dataset?.tpdisp) {
        TP.disp = t.dataset.tpdisp;
        $('#fm .tp').className = 'tp ' + TP.disp;
        document.querySelectorAll('#fm [data-tpdisp]').forEach(b => b.setAttribute('aria-pressed', b === t));
        fitPreview(); return;
      }
      if (t?.id?.startsWith('tpc-') || t?.dataset?.tpcr) {
        const id = t.dataset.tpcr || t.id.slice(4);
        if (t.dataset.tpcr) delete TP.colors[id]; else TP.colors[id] = t.value;
        TP.colors = { ...TP.colors };
        if (t.type === 'color' && t.closest('.tp-col')?.querySelector('small')) t.closest('.tp-col').querySelector('small').outerHTML = `<button type="button" class="sm ghost" data-tpcr="${id}" title="Revenir à la couleur de la palette">Auto</button>`;
        preview(!!t.dataset.tpcr || t.type !== 'color'); if (t.type === 'color') thumbsSoon(); return;
      }
      if (t?.id === 'tpshow' || t?.id === 'tpcf') {
        const c = { ...(TP.cases[SEL] || {}) };
        if (t.id === 'tpshow') c.hide = !t.checked; else c.frame = t.value;
        if (!c.hide) delete c.hide; if (!c.frame) delete c.frame;
        if (Object.keys(c).length) TP.cases[SEL] = c; else delete TP.cases[SEL];
      } else if (t?.id === 'tplf') { if (t.value) TP.liens[SEL] = t.value; else delete TP.liens[SEL]; }
      else if (t?.dataset?.tpreset === 'hide') for (const id of Object.keys(TP.cases)) { delete TP.cases[id].hide; if (!Object.keys(TP.cases[id]).length) delete TP.cases[id]; }
      else if (t?.dataset?.tpreset === 'style') { TP.liens = {}; for (const id of Object.keys(TP.cases)) { delete TP.cases[id].frame; if (!Object.keys(TP.cases[id]).length) delete TP.cases[id]; } }
      else if (t?.dataset?.n || t?.dataset?.l) SEL = t.dataset.n || t.dataset.l;
      preview(t?.id === 'tpk');
    };
    let thT = 0;
    function thumbsSoon() { clearTimeout(thT); thT = setTimeout(() => { document.querySelectorAll('#fm [name=tpf]').forEach(i => i.nextElementSibling.outerHTML = frameThumb(i.value, TP.palette, TP.colors)); document.querySelectorAll('#fm [name=tpl]').forEach(i => i.nextElementSibling.outerHTML = linkThumb(i.value, TP.palette, TP.colors)); }, 250); }
    preview(false);
    requestAnimationFrame(fitPreview);
  }
  return { printTree, render, state: R };
}
