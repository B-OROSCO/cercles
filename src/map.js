import { keep } from './keep.js';
// Carte des personnes par ville (France, Europe) et par pays (Monde).
// Fond et coordonnées servis par le site lui-même (public/geo) : aucun service extérieur, aucune clé.
import * as d3 from 'd3';
import { feature } from 'topojson-client';
import { syncFold } from './fold.js';
import { dataTable } from './table.js';
import { geoIndex, addEurope, locate, normAddress, isFrance, foldPlace } from './geo.js';

let DATA = null; // { world, G } une fois chargé
async function load() {
  if (DATA) return DATA;
  const get = f => fetch(`geo/${f}`).then(r => { if (!r.ok) throw new Error(f); return r.json(); });
  const [topo, villes, pays] = await Promise.all([get('countries-50m.json'), get('fr-villes.json'), get('pays.json')]);
  const world = feature(topo, topo.objects.countries);
  const centres = new Map(world.features.map(f => [f.id, d3.geoCentroid(f)]));
  DATA = { world, G: geoIndex(villes, pays, centres) };
  return DATA;
}
/** Villes d'Europe hors France : chargées à la première ouverture de la vue Europe. */
async function loadEurope() {
  if (DATA.G.eu) return;
  const r = await fetch('geo/europe-villes.json'); if (!r.ok) throw new Error('europe');
  addEurope(DATA.G, await r.json());
}
const inEurope = ([lon, lat]) => lon > -25 && lon < 45 && lat > 34 && lat < 72;
const EUROPE = { type: 'Feature', geometry: { type: 'Polygon', coordinates: [[[-11, 35], [-11, 60], [-11, 71], [32, 71], [32, 60], [32, 35], [-11, 35]]] } };
const METRO = { type: 'Feature', geometry: { type: 'Polygon', coordinates: [[[-5.3, 41.2], [-5.3, 51.2], [9.7, 51.2], [9.7, 41.2], [-5.3, 41.2]]] } };

/** Raison pour laquelle une adresse n'est pas (ou mal) placée, ou '' si elle l'est bien ou s'il n'y a pas d'adresse. */
function unplaced(a, l) {
  if (!a.voie && !a.cp && !a.ville && !a.pays) return '';
  if (!l) {
    if (a.pays && !isFrance(a)) return 'pays non reconnu';
    if (!a.ville && !a.cp) return 'ville et code postal manquants';
    if (a.cp && !/^\d{5}$/.test(a.cp)) return 'code postal non valable';
    if (!a.cp && !a.pays) return 'code postal ou pays manquant';
    return 'ville introuvable';
  }
  if (l.niveau === 'nomseul') return `code postal et pays manquants : placée à ${l.commune} (France), à confirmer`;
  if (l.niveau === 'cp') return a.ville ? `ville « ${a.ville} » non reconnue : placée à ${l.commune} d'après le code postal` : `ville manquante : placée à ${l.commune} d'après le code postal`;
  if (l.niveau === 'autredept') return `le code postal ${a.cp} ne correspond pas à ${l.commune} : placée d'après le nom de la ville`;
  if (l.niveau === 'departement') return (a.ville ? 'ville introuvable' : 'ville manquante') + ' : placée au centre du département';
  if (l.niveau === 'pays' && l.pays === 'France') return a.ville ? 'ville introuvable : placée au centre de la France' : 'ville manquante : placée au centre de la France';
  return '';
}

export function initMap(ctx) {
  const M = keep('carte', { vue: 'france', cer: '', sel: null, pays: '' }, { skip: ['sel'] });
  const $ = s => document.querySelector(s), esc = ctx.esc;

  async function render() {
    const box = $('#carte');
    if (!DATA) {
      box.innerHTML = '<p class="note">Chargement de la carte…</p>';
      try { await load(); } catch { box.innerHTML = '<p class="msg">La carte n\'a pas pu être chargée. Rechargez la page.</p>'; return; }
    }
    if (M.vue === 'europe' && !DATA.G.eu) {
      box.innerHTML = '<p class="note">Chargement des villes d\'Europe…</p>';
      try { await loadEurope(); } catch { M.vue = 'france'; }
    }
    const D = ctx.getD(), T = ctx.tree(), { world, G } = DATA;
    const people = D.personnes.filter(p => !M.cer || ctx.inCircle(T, p, M.cer));
    // Regroupement par lieu.
    const groups = new Map(), verif = [], paysN = new Map(); let sans = 0, ailleurs = 0;
    // Pays d'un lieu (code numérique du fond de carte, ou le nom saisi s'il n'est pas reconnu).
    const paysOf = l => { if (l.pays === 'France') return ['250', 'France']; const num = G.country.get(foldPlace(l.pays)); return [num || 'x|' + foldPlace(l.pays), l.pays]; };
    for (const p of people) {
      const l = locate(p, G), a = normAddress(p);
      const why = unplaced(a, l);
      if (why) verif.push({ p, a, why, approx: !!l });
      if (!l) { if (why) sans++; continue; }
      let key = l.cle, nom = l.nom, ll = l.lonlat;
      if (M.vue === 'monde') { key = l.pays === 'France' ? 'pays|250' : l.cle.startsWith('pays|') ? l.cle : `pays|${l.pays}`; nom = l.pays; if (l.pays === 'France') ll = [2.4, 46.6]; }
      let pk = '', pn = '';
      if (M.vue === 'europe') {
        if (!inEurope(l.lonlat)) { ailleurs++; continue; }
        [pk, pn] = paysOf(l);
        const c = paysN.get(pk) || paysN.set(pk, { k: pk, nom: pn, n: 0 }).get(pk); c.n++;
        if (M.pays && pk !== M.pays) continue;
      }
      else if (l.pays !== 'France') { ailleurs++; continue; }
      if (!groups.has(key)) groups.set(key, { key, nom, ll, niveau: l.niveau, pk, pn, ps: [] });
      groups.get(key).ps.push(p);
    }
    if (M.vue === 'europe' && M.pays && !paysN.has(M.pays)) { M.pays = ''; return render(); }
    const paysL = [...paysN.values()].sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
    const list = [...groups.values()].sort((a, b) => b.ps.length - a.ps.length || a.nom.localeCompare(b.nom, 'fr'));
    const placed = list.reduce((n, g) => n + g.ps.length, 0);
    if (M.sel && !groups.has(M.sel)) M.sel = null;

    box.innerHTML = `<div class="map-bar"><div class="seg" role="group" aria-label="Vue"><button data-mv="france" aria-pressed="${M.vue === 'france'}">France, par ville</button><button data-mv="europe" aria-pressed="${M.vue === 'europe'}">Europe, par ville</button><button data-mv="monde" aria-pressed="${M.vue === 'monde'}">Monde, par pays</button></div><button type="button" class="sm fsb" data-fs>${box.classList.contains('fs-on') ? '✕ Quitter le plein écran' : '⛶ Plein écran'}</button>
      <label class="f inline">Cercle<select id="mcer"><option value="">Tous</option>${T.order.map(c => `<option value="${esc(c.id)}" ${c.id === M.cer ? 'selected' : ''}>${'  '.repeat(T.depth(c.id))}${esc(c.nom)}</option>`).join('')}</select></label>${M.vue === 'europe' ? `
      <label class="f inline">Pays<select id="mpays"><option value="">Tous les pays (${paysL.length})</option>${paysL.map(c => `<option value="${esc(c.k)}" ${c.k === M.pays ? 'selected' : ''}>${esc(c.nom)} (${c.n})</option>`).join('')}</select></label>` : ''}</div>
      <p class="note" style="margin:0 0 10px">${ctx.plural(placed, 'personne placée', 'personnes placées')} sur la carte${M.vue === 'france' && ailleurs ? `, ${ctx.plural(ailleurs, 'à l\'étranger', 'à l\'étranger')} (vues Europe et Monde)` : M.vue === 'europe' && ailleurs ? `, ${ctx.plural(ailleurs, 'hors d\'Europe', 'hors d\'Europe')} (vue Monde)` : ''}${sans ? `, ${ctx.plural(sans, 'adresse non localisée', 'adresses non localisées')}` : ''}${verif.length ? ` · <button type="button" class="link" data-mverif>Voir les ${ctx.plural(verif.length, 'adresse à vérifier', 'adresses à vérifier')}</button>` : ''}. Molette ou pincement pour zoomer.</p>
      <div class="map-wrap"><div class="map-svg"><svg id="msvg" role="img" aria-label="Carte des personnes"></svg></div><div class="side sr map-sidebox"><button type="button" class="srail" data-fold="mside" data-on="›" data-off="‹ Lieux" data-t-on="Réduire « Lieux » sur le côté" data-t-off="Afficher « Lieux »" title="Réduire « Lieux » sur le côté" aria-controls="mside">›</button><aside class="map-side" id="mside"></aside></div></div>
      ${verifBox(verif)}
      <p class="note map-credit">Fond de carte : Natural Earth · Communes : IGN Admin Express et Etalab (Licence Ouverte), GeoNames (CC BY 4.0) · Villes d'Europe : GeoNames (CC BY 4.0).</p>`;

    syncFold(box);
    if (verif.length) dataTable(box.querySelector('#mvt'), [
      { label: 'Personne', get: v => v.p.nom, html: v => `<button type="button" class="link" data-act="ep" data-id="${esc(v.p.id)}">${esc(v.p.nom)}</button>` },
      { label: 'Adresse', cls: 'note', get: v => [v.a.voie, [v.a.cp, v.a.ville].filter(Boolean).join(' '), v.a.pays].filter(Boolean).join(', ') },
      { label: 'Problème', choices: true, get: v => v.why, html: v => `<span class="m-why ${v.approx ? 'approx' : ''}">${esc(v.why)}</span>` },
    ], verif, { key: 'carte-verif', empty: '' });
    box.querySelector('[data-mverif]')?.addEventListener('click', () => { const v = box.querySelector('#mverif'); v.open = true; v.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
    const wrap = box.querySelector('.map-svg'), W = wrap.clientWidth || 800, H = box.classList.contains('fs-on') ? Math.max(360, window.innerHeight - Math.round(wrap.getBoundingClientRect().top) - 24) : Math.max(400, Math.min(Math.round(W * (M.vue === 'france' ? 0.9 : M.vue === 'europe' ? 0.8 : 0.6)), window.innerHeight - 120));
    M.h = H;
    const svg = d3.select('#msvg').attr('viewBox', `0 0 ${W} ${H}`).attr('width', W).attr('height', H);
    const proj = M.vue === 'france'
      ? d3.geoConicConformal().parallels([44, 49]).rotate([-3, 0]).fitExtent([[10, 10], [W - 10, H - 10]], METRO)
      : M.vue === 'europe' ? d3.geoConicConformal().parallels([40, 62]).rotate([-10, 0]).fitExtent([[10, 10], [W - 10, H - 10]], focus(world, list))
      : d3.geoNaturalEarth1().fitExtent([[6, 6], [W - 6, H - 6]], { type: 'Sphere' });
    const path = d3.geoPath(proj), g = svg.append('g');
    if (M.vue === 'monde') g.append('path').attr('class', 'm-sphere').attr('d', path({ type: 'Sphere' }));
    g.append('g').selectAll('path').data(world.features).join('path').attr('class', d => `m-land${d.id === '250' ? ' fr' : ''}`).attr('d', path);
    const max = d3.max(list, d => d.ps.length) || 1, r = d3.scaleSqrt().domain([1, max]).range([M.vue === 'monde' ? 6 : 5, M.vue === 'monde' ? 30 : 26]);
    const pts = list.map(d => ({ ...d, xy: proj(d.ll) })).filter(d => d.xy && d.xy[0] > -50 && d.xy[0] < W + 50 && d.xy[1] > -50 && d.xy[1] < H + 50);
    const dots = g.append('g').selectAll('g').data(pts).join('g').attr('class', d => `m-dot${d.key === M.sel ? ' on' : ''}`).attr('transform', d => `translate(${d.xy})`).attr('tabindex', 0).attr('role', 'button')
      .attr('aria-label', d => `${d.nom} : ${ctx.plural(d.ps.length, 'personne', 'personnes')}`);
    dots.append('title').text(d => `${d.nom} : ${d.ps.map(p => p.nom).slice(0, 12).join(', ')}${d.ps.length > 12 ? '…' : ''}`);
    dots.append('circle').attr('r', d => r(d.ps.length)).attr('class', d => (d.niveau === 'departement' ? 'approx' : ''));
    dots.append('text').attr('class', 'm-n').attr('dy', '0.35em').text(d => (d.ps.length > 1 ? d.ps.length : ''));
    const lab = dots.append('text').attr('class', 'm-lab').attr('x', d => r(d.ps.length) + 4).attr('dy', '0.35em').text(d => d.nom.split(' · ')[0])
      .attr('opacity', (d, i) => (i < 10 || d.key === M.sel ? 1 : 0));
    const pick = d => { M.sel = M.sel === d.key ? null : d.key; dots.classed('on', x => x.key === M.sel); side(list, groups); };
    dots.on('click', (e, d) => pick(d)).on('keydown', (e, d) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(d); } });
    svg.call(d3.zoom().scaleExtent([1, 14]).on('zoom', e => {
      const k = e.transform.k; g.attr('transform', e.transform);
      g.selectAll('path').attr('stroke-width', 0.6 / k);
      dots.attr('transform', d => `translate(${d.xy}) scale(${1 / k})`);
      lab.attr('opacity', (d, i) => (i < 10 * k * k || d.key === M.sel ? 1 : 0));
    }));
    side(list, groups);
    box.querySelectorAll('[data-mv]').forEach(b => { b.onclick = () => { M.vue = b.dataset.mv; M.sel = null; render(); }; });
    $('#mcer').onchange = e => { M.cer = e.target.value; render(); };
    if ($('#mpays')) $('#mpays').onchange = e => { M.pays = e.target.value; M.sel = null; render(); };
  }

  /** Zone à cadrer en vue Europe : le pays choisi (France métropolitaine pour la France), sinon toute l'Europe. */
  function focus(world, list) {
    if (!M.pays) return EUROPE;
    if (M.pays === '250') return METRO;
    const f = world.features.find(x => x.id === M.pays);
    if (f) {
      // Seulement les parties du pays situées en Europe (sans territoires d'outre-mer).
      const polys = f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : [f.geometry.coordinates];
      const keep = polys.filter(pl => inEurope(d3.geoCentroid({ type: 'Polygon', coordinates: pl })));
      if (keep.length) return { type: 'Feature', geometry: { type: 'MultiPolygon', coordinates: keep } };
    }
    // Pays absent du fond de carte : on cadre sur ses villes.
    const pts = list.map(g => g.ll);
    return pts.length > 1 ? { type: 'Feature', geometry: { type: 'MultiPoint', coordinates: pts } } : EUROPE;
  }

  /** Adresses à vérifier : non localisées, ou placées seulement au centre du département ou du pays. */
  function verifBox(verif) {
    if (!verif.length) return '';
    const nb = verif.filter(v => !v.approx).length;
    verif.sort((x, y) => x.approx - y.approx || x.p.nom.localeCompare(y.p.nom, 'fr'));
    return `<details class="box m-verif" id="mverif" ${verif.length <= 12 ? 'open' : ''}><summary><h3>Adresses à vérifier (${verif.length})</h3></summary>
      <p class="note" style="margin:0 0 8px">${nb ? ctx.plural(nb, 'adresse n\'est pas placée', 'adresses ne sont pas placées') + ' sur la carte' : 'Toutes les adresses sont sur la carte'}${verif.length - nb ? `, ${ctx.plural(verif.length - nb, 'autre est placée approximativement', 'autres sont placées approximativement')}` : ''}. Cliquez sur un nom pour corriger la fiche : vérifiez l'orthographe de la ville et le code postal, ou indiquez le pays.</p>
      <div class="m-vt" id="mvt"></div></details>`;
  }

  /** Panneau : personnes du lieu choisi, sinon le classement des lieux. */
  function side(list, groups) {
    const el = $('#mside'), C = ctx.cById(), sel = M.sel && groups.get(M.sel);
    if (sel) {
      el.innerHTML = `<div class="box"><h3>${esc(sel.nom)}</h3><p class="note" style="margin:-4px 0 8px">${ctx.plural(sel.ps.length, 'personne', 'personnes')}${sel.niveau === 'departement' ? ' · placées au centre du département' : ''}</p>
        <ul class="list m-people">${sel.ps.sort((a, b) => a.nom.localeCompare(b.nom, 'fr')).map(p => `<li>${ctx.avatar(p, 28, C)}<button type="button" class="link" data-act="show" data-id="${esc(p.id)}">${esc(p.nom)}</button></li>`).join('')}</ul>
        <button type="button" class="sm ghost" data-mback>Tous les lieux</button></div>`;
      el.querySelector('[data-mback]').onclick = () => { M.sel = null; document.querySelectorAll('.m-dot.on').forEach(x => x.classList.remove('on')); side(list, groups); };
      return;
    }
    const bind = () => {
      el.querySelectorAll('[data-mk]').forEach(b => { b.onclick = () => { M.sel = b.dataset.mk; document.querySelectorAll('.m-dot').forEach(x => x.classList.toggle('on', d3.select(x).datum().key === M.sel)); side(list, groups); }; });
      el.querySelectorAll('[data-mp]').forEach(b => { b.onclick = () => { M.pays = b.dataset.mp; M.sel = null; render(); }; });
    };
    // Vue Europe, tous pays : les villes rangées sous leur pays.
    if (M.vue === 'europe' && !M.pays && list.length) {
      const byP = new Map(); for (const g of list) { if (!byP.has(g.pk)) byP.set(g.pk, { k: g.pk, nom: g.pn, n: 0, vs: [] }); const c = byP.get(g.pk); c.n += g.ps.length; c.vs.push(g); }
      const ps = [...byP.values()].sort((a, b) => b.n - a.n || a.nom.localeCompare(b.nom, 'fr'));
      el.innerHTML = `<div class="box"><h3>Villes par pays</h3><div class="m-bypays" style="max-height:${Math.max(240, (M.h || 560) - 70)}px">${ps.map(c => `<details ${ps.length <= 4 ? 'open' : ''}><summary><span>${esc(c.nom)}</span><span class="note">${c.n}</span></summary>
        <ol class="m-rank">${c.vs.slice(0, 100).map(g => `<li><button type="button" class="link" data-mk="${esc(g.key)}">${esc(g.nom)}</button><span class="note">${g.ps.length}</span></li>`).join('')}</ol>${c.vs.length > 100 ? `<p class="note">… et ${c.vs.length - 100} autres villes.</p>` : ''}
        <button type="button" class="sm ghost" data-mp="${esc(c.k)}">Voir seulement ce pays</button></details>`).join('')}</div></div>`;
      bind(); return;
    }
    const titre = M.vue === 'monde' ? 'Pays' : M.vue === 'europe' && M.pays ? `Villes · ${list[0]?.pn || ''}` : 'Villes';
    el.innerHTML = `<div class="box"><h3>${esc(titre)}</h3>${M.vue === 'europe' && M.pays ? '<button type="button" class="sm ghost" data-mp="" style="margin:-4px 0 8px">← Tous les pays</button>' : ''}${list.length ? `<ol class="m-rank" style="max-height:${Math.max(240, (M.h || 560) - 70)}px">${list.slice(0, 300).map(g => `<li><button type="button" class="link" data-mk="${esc(g.key)}">${esc(g.nom)}</button><span class="note">${g.ps.length}</span></li>`).join('')}</ol>${list.length > 300 ? `<p class="note">… et ${list.length - 300} autres lieux.</p>` : ''}` : '<p class="note">Aucune adresse à placer. Renseignez la ville (et le code postal en France) ou le pays dans les fiches.</p>'}</div>`;
    bind();
  }
  // La carte suit la largeur de la fenêtre.
  let rt = 0, lastW = window.innerWidth;
  window.addEventListener('resize', () => {
    if (Math.abs(window.innerWidth - lastW) < 40 || !document.querySelector('#carte')?.offsetParent) return;
    clearTimeout(rt); rt = setTimeout(() => { lastW = window.innerWidth; render(); }, 250);
  });
  return { render };
}
