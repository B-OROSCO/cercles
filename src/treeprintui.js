// Fenêtre « Imprimer l'arbre en A4 » : réglages, aperçu cliquable et zoomable, annulation.
import { FRAMES, LINKS, PAGES, PALETTES, DIVORCES, FONDS, COLORS, NOMS, pageSVG, frameThumb, linkThumb, colorValue } from './treeprint.js';

const $ = s => document.querySelector(s);
let UI = null; // fenêtre ouverte (gestionnaires d'évènements branchés une seule fois ci-dessous)

/** Réglages qui ne s'annulent pas (affichage de la fenêtre). */
const NOUNDO = ['disp', 'fold'];

/**
 * Ouvre la fenêtre. T : arbre affiché (voir treeBody) ; TP : réglages gardés (keep) ;
 * ctx : { esc, modal, printPage } ; titre : titre proposé.
 */
export function openTreePrint(ctx, T, TP, titre) {
  const { esc } = ctx;
  const date = `Imprimé le ${new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })} depuis Cercles`;
  let SEL = null, Z = 1, TITLE = titre, HIST = [], FUT = [], lastText = { id: '', t: 0 }, colorPushed = '';
  if (!TP.fold || typeof TP.fold !== 'object') TP.fold = {};

  /* ---------- annulation ---------- */
  const snap = () => JSON.stringify({ tp: Object.fromEntries(Object.entries(TP).filter(([k]) => !NOUNDO.includes(k))), title: TITLE });
  function push() { HIST.push(snap()); if (HIST.length > 150) HIST.shift(); FUT = []; undoBtns(); }
  function restore(s) {
    const o = JSON.parse(s);
    for (const [k, v] of Object.entries(o.tp)) TP[k] = v;
    TITLE = o.title;
    if (SEL && !SEL.includes(':') && !T.people[SEL]) SEL = null;
    renderOpts(); preview(); undoBtns();
  }
  function undo() { if (!HIST.length) return; FUT.push(snap()); restore(HIST.pop()); }
  function redo() { if (!FUT.length) return; HIST.push(snap()); restore(FUT.pop()); }
  function undoBtns() {
    const u = $('#fm [data-tpundo]'), r = $('#fm [data-tpredo]');
    if (u) { u.disabled = !HIST.length; u.title = `Annuler la dernière modification (Ctrl+Z)${HIST.length ? ` · ${HIST.length} possible${HIST.length > 1 ? 's' : ''}` : ''}`; }
    if (r) r.disabled = !FUT.length;
  }

  /* ---------- sélection ---------- */
  const nm = id => esc(T.people[id]?.nom || '?');
  const isCase = () => SEL && !SEL.includes(':') && T.people[SEL];
  const isLink = () => SEL && SEL.includes(':');
  function linkName(k) {
    const [t, rest] = [k[0], k.slice(2)];
    if (t === 'f') { const [c, ps] = rest.split('<'); return `${ps.split('+').map(nm).join(' et ')} → ${nm(c)}`; }
    const [a, b] = rest.split('|');
    return `${t === 'c' ? (T.divorces?.has(rest) ? 'couple divorcé ' : 'couple ') : 'frères et sœurs '}${nm(a)} et ${nm(b)}`;
  }

  /* ---------- réglages ---------- */
  const FG = () => (FRAMES.find(x => x.id === TP.frame) || FRAMES[0]).genre;
  const sel = (id, list, cur) => `<select id="${id}">${list.map(x => `<option value="${x.id}" ${x.id === cur ? 'selected' : ''}>${esc(x.nom)}</option>`).join('')}</select>`;
  const colorRows = () => COLORS.map(c => `<label class="tp-col" title="${esc(c.nom)}"><input type="color" id="tpc-${c.id}" value="${colorValue(TP, c.id, FG())}"><span>${esc(c.nom)}</span>${TP.colors[c.id] ? `<button type="button" class="sm ghost" data-tpcr="${c.id}" title="Revenir à la couleur de la palette">Auto</button>` : '<small>auto</small>'}</label>`).join('');
  const tile = (name, x, thumb, cur) => `<label class="tp-tile" title="${esc(x.nom)}"><input type="radio" name="${name}" value="${x.id}" ${x.id === cur ? 'checked' : ''}>${thumb}<span>${esc(x.nom)}</span></label>`;
  function group(name, list, thumb, cur, same) {
    const pre = same ? tile(name, { id: '', nom: same.nom }, `<span class="tp-same">${same.icon}</span>`, cur) : '';
    return ['moderne', 'ancien'].map((g, i) => {
      const key = `${name}-${g}`, items = list.filter(x => x.genre === g);
      return `<details class="tp-g" data-fold="${key}" ${TP.fold[key] ? '' : 'open'}><summary>${g === 'moderne' ? 'Modernes' : 'Anciens'} <small>· ${items.length}</small></summary><div class="tp-tiles">${i === 0 ? pre : ''}${items.map(x => tile(name, x, thumb(x.id), cur)).join('')}</div></details>`;
    }).join('');
  }
  function framesSet() {
    const c = isCase() ? TP.cases[SEL] || {} : null;
    const head = c ? `<p class="tp-target">Cadre de <b>${nm(SEL)}</b> seulement <button type="button" class="sm ghost" data-tpdesel>Revenir à tout l'arbre</button></p>` : '<p class="tp-target note">Pour toutes les cases. Cliquez une case de l\'aperçu pour lui donner son propre cadre.</p>';
    return `<fieldset class="tp-wide${c ? ' tp-one' : ''}"><legend>Cadre des cases</legend>${head}${group('tpf', FRAMES, id => frameThumb(id, TP.palette, TP.colors), c ? c.frame || '' : TP.frame, c && { nom: 'Comme les autres', icon: '=' })}</fieldset>`;
  }
  function linksSet() {
    const l = isLink();
    const head = l ? `<p class="tp-target">Style du lien <b>${linkName(SEL)}</b> seulement <button type="button" class="sm ghost" data-tpdesel>Revenir à tout l'arbre</button></p>` : '<p class="tp-target note">Pour tous les liens. Cliquez un lien de l\'aperçu pour lui donner son propre style.</p>';
    return `<fieldset class="tp-wide${l ? ' tp-one' : ''}"><legend>Liens entre les cases</legend>${head}${group('tpl', LINKS, id => linkThumb(id, TP.palette, TP.colors), l ? TP.liens[SEL] || '' : TP.link, l && { nom: 'Comme les autres', icon: '=' })}</fieldset>`;
  }
  function optsHTML() {
    const foot = TP.foot ?? date;
    return `${isLink() ? linksSet() + framesSet() : framesSet() + linksSet()}
      <fieldset><legend>Couleurs</legend><label class="f">Palette${sel('tpk', PALETTES, TP.palette)}</label><div class="tp-cols" id="tpcols">${colorRows()}</div></fieldset>
      <fieldset><legend>Page</legend>
        <div class="two"><label class="f">Fond${sel('tpfo', FONDS, TP.fond)}</label><label class="f">Cadre de la page${sel('tpp', PAGES, TP.page)}</label></div>
        <div class="two"><label class="f">Orientation${sel('tpo', [{ id: 'auto', nom: 'Automatique' }, { id: 'portrait', nom: 'Portrait' }, { id: 'paysage', nom: 'Paysage' }], TP.orient)}</label><label class="f">Couples divorcés${sel('tpd', DIVORCES, TP.divorce)}</label></div>
      </fieldset>
      <fieldset><legend>Texte</legend>
        <label class="f">Titre<input id="tpt" value="${esc(TITLE)}"></label>
        <label class="f">Sous-titre (facultatif)<input id="tps" value="${esc(TP.sub)}" placeholder="Par exemple : Famille DURAND, 1850 – 2026"></label>
        <label class="f">Pied de page${TP.foot != null ? ' <button type="button" class="sm ghost tp-inl" data-tpfootr title="Revenir au pied de page proposé">Par défaut</button>' : ''}<input id="tpfoot" value="${esc(foot)}" placeholder="Vide : pas de pied de page"></label>
        <label class="f">Noms trop longs pour la case${sel('tpnm', NOMS, TP.noms)}</label>
        <p class="tp-cks"><label class="ck"><input type="checkbox" id="tpph" ${TP.photos ? 'checked' : ''}>Photos et initiales</label><label class="ck"><input type="checkbox" id="tpki" ${TP.kin ? 'checked' : ''}>Lien de parenté</label><label class="ck"><input type="checkbox" id="tpye" ${TP.years ? 'checked' : ''}>Années</label></p>
      </fieldset>`;
  }
  function renderOpts() {
    const el = $('#fm .tp-opts'), top = el.scrollTop;
    el.innerHTML = optsHTML(); el.scrollTop = top;
  }
  let thT = 0;
  function thumbsSoon() {
    clearTimeout(thT);
    thT = setTimeout(() => {
      document.querySelectorAll('#fm [name=tpf]').forEach(i => { if (i.value) i.nextElementSibling.outerHTML = frameThumb(i.value, TP.palette, TP.colors); });
      document.querySelectorAll('#fm [name=tpl]').forEach(i => { if (i.value) i.nextElementSibling.outerHTML = linkThumb(i.value, TP.palette, TP.colors); });
    }, 250);
  }

  /* ---------- aperçu ---------- */
  const opts = (edit) => ({ ...TP, title: TITLE.trim(), date: TP.foot ?? date, edit, sel: edit ? SEL : null });
  const colorIn = (id, val, set, title) => `<label class="tp-col tp-ecol" title="${esc(title)}"><input type="color" id="${id}" value="${val}"><span>${esc(title)}</span>${set ? `<button type="button" class="sm ghost" data-tpecr="${id}" title="Revenir à la couleur commune">Auto</button>` : '<small>auto</small>'}</label>`;
  function selPanel() {
    const ids = new Set(T.nodes.map(n => n.id)), masked = Object.keys(TP.cases).filter(id => TP.cases[id].hide && ids.has(id) && id !== T.rootId);
    const custom = Object.keys(TP.cases).filter(id => ids.has(id) && (TP.cases[id].frame || TP.cases[id].fond || TP.cases[id].bord || TP.cases[id].noms)).length + Object.keys(TP.liens).length + Object.keys(TP.lcol || {}).length;
    let h = '';
    if (isCase()) {
      const c = TP.cases[SEL] || {}, root = SEL === T.rootId, g = (FRAMES.find(x => x.id === (c.frame || TP.frame)) || FRAMES[0]).genre;
      h = `<b>${nm(SEL)}</b> <label class="ck"><input type="checkbox" id="tpshow" ${c.hide && !root ? '' : 'checked'} ${root ? 'disabled' : ''}>Imprimer cette case${root ? ' (personne centrale)' : ''}</label>
        ${colorIn('tpec-fond', c.fond || colorValue(TP, 'caseFond', g), !!c.fond, 'Fond de la case')}${colorIn('tpec-bord', c.bord || (TP.colors.caseBord || (TP.palette === 'couleurs' ? T.people[SEL].color : colorValue(TP, 'caseBord', g))), !!c.bord, 'Bord')}
        <label class="tp-inlsel">Nom ${`<select id="tpcn"><option value="">comme les autres</option>${NOMS.map(x => `<option value="${x.id}" ${x.id === c.noms ? 'selected' : ''}>${esc(x.nom.toLowerCase())}</option>`).join('')}</select>`}</label>
        <button type="button" class="sm ghost" data-tpdesel>Désélectionner</button>`;
    } else if (isLink()) {
      const col = TP.lcol?.[SEL];
      h = `<b>Lien ${linkName(SEL)}</b>${colorIn('tpel-col', col || colorValue(TP, SEL[0] === 'c' ? 'couple' : 'lien', FG()), !!col, 'Couleur du lien')}<span class="note">Son style se choisit dans « Liens entre les cases ».</span><button type="button" class="sm ghost" data-tpdesel>Désélectionner</button>`;
    } else h = '<span class="note">Cliquez une case ou un lien de l\'aperçu pour le régler seul. Ctrl + molette pour zoomer.</span>';
    if (masked.length || custom) h += `<span class="tp-reset">${masked.length ? `<span class="note">Non imprimées :</span>${masked.map(id => `<button type="button" class="chip" data-tpunhide="${esc(id)}" title="Imprimer de nouveau ${nm(id)}">${nm(id)} ↺</button>`).join('')}<button type="button" class="sm ghost" data-tpreset="hide">Tout réimprimer</button>` : ''}${custom ? `<button type="button" class="sm ghost" data-tpreset="style">Cases et liens identiques partout</button>` : ''}</span>`;
    $('#tpsel').innerHTML = h;
  }
  function preview(keepPanel = false) {
    const r = pageSVG(T, { ...opts(true), uid: 'v' });
    $('#tpv').innerHTML = r.svg; $('#tpv').className = r.orient; fit();
    $('#tpn').innerHTML = `A4 ${r.orient} · noms imprimés à environ ${String(r.pt).replace('.', ',')} pt${r.pt < 6 ? ' : <b>petit</b>, réduisez le nombre de générations ou passez en paysage' : ''}`;
    if (!keepPanel) selPanel();
  }
  /** Taille de la page dans l'aperçu : ajustée à la place disponible, multipliée par le zoom. */
  function fit(anchor) {
    const box = $('#tpv'), svg = box?.querySelector('svg'); if (!svg) return;
    const [vw, vh] = svg.getAttribute('viewBox').split(' ').slice(2).map(Number);
    const k0 = Math.min((box.clientWidth - 20) / vw, (box.clientHeight - 20) / vh); if (!(k0 > 0)) return;
    const before = svg.getBoundingClientRect();
    svg.style.width = `${Math.floor(vw * k0 * Z)}px`; svg.style.height = `${Math.floor(vh * k0 * Z)}px`;
    if (anchor) {
      // Le point sous la souris reste en place.
      const after = svg.getBoundingClientRect(), q = after.width / (before.width || after.width);
      box.scrollLeft += (anchor.x - before.left) * q - (anchor.x - after.left);
      box.scrollTop += (anchor.y - before.top) * q - (anchor.y - after.top);
    }
    const l = $('#tpzl'); if (l) l.textContent = `${Math.round(Z * 100)} %`;
    box.classList.toggle('zoomed', Z > 1);
  }
  function zoomTo(z, anchor) {
    Z = Math.min(6, Math.max(.5, z));
    if (!anchor) { const r = $('#tpv').getBoundingClientRect(); anchor = { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
    fit(anchor);
  }

  /* ---------- fenêtre ---------- */
  ctx.modal(`<div class="tp-head"><h3>Imprimer l'arbre en A4</h3>
      <span class="tp-hbtns"><button type="button" class="sm" data-tpundo disabled>↶ Annuler la modification</button><button type="button" class="sm" data-tpredo disabled title="Rétablir (Ctrl+Y)">↷ Rétablir</button>
      <span class="seg" role="group" aria-label="Place des réglages"><button type="button" data-tpdisp="gauche" aria-pressed="${TP.disp !== 'dessous'}">Réglages à gauche</button><button type="button" data-tpdisp="dessous" aria-pressed="${TP.disp === 'dessous'}">Réglages en dessous</button></span></span></div>
    <div class="tp ${TP.disp === 'dessous' ? 'dessous' : 'gauche'}">
      <div class="tp-opts"></div>
      <div class="tp-prev">
        <div class="tp-zoom" role="group" aria-label="Zoom de l'aperçu"><button type="button" class="sm" data-tpz="-" title="Zoom arrière">−</button><span id="tpzl">100 %</span><button type="button" class="sm" data-tpz="+" title="Zoom avant">+</button><button type="button" class="sm ghost" data-tpz="fit">Page entière</button><span class="note" id="tpn"></span></div>
        <div id="tpv"></div>
        <div id="tpsel" class="tp-sel"></div>
      </div>
    </div>`, () => { const r = pageSVG(T, { ...opts(false), uid: 'p' }); ctx.printPage(`<article class="parbre-a4">${r.svg}</article>`, { title: TITLE || 'Arbre', paysage: r.orient === 'paysage', foot: false }); }, 'Imprimer / PDF', true);
  $('#fm').classList.add('tpfull');
  renderOpts(); preview(); undoBtns();
  requestAnimationFrame(() => fit());

  const set = (k, v) => { if (JSON.stringify(TP[k]) === JSON.stringify(v)) return; push(); TP[k] = v; };
  const caseSet = (patch) => {
    push();
    const c = { ...(TP.cases[SEL] || {}), ...patch };
    for (const k of Object.keys(c)) if (!c[k]) delete c[k];
    const all = { ...TP.cases }; if (Object.keys(c).length) all[SEL] = c; else delete all[SEL];
    TP.cases = all;
  };
  let pan = null;
  UI = {
    fit: () => fit(),
    click(e) {
      const t = e.target, b = t.closest('button, [data-n], [data-l]');
      if (pan?.moved) { pan = null; return; }
      if (!b) { if (t.closest('#tpv') && SEL) { SEL = null; renderOpts(); preview(); } return; }
      const d = b.dataset;
      if (d.n || d.l) { SEL = SEL === (d.n || d.l) ? null : (d.n || d.l); renderOpts(); preview(); return; }
      if ('tpdesel' in d) { SEL = null; renderOpts(); preview(); return; }
      if ('tpundo' in d) return undo();
      if ('tpredo' in d) return redo();
      if (d.tpz) return d.tpz === 'fit' ? zoomTo(1) : zoomTo(Z * (d.tpz === '+' ? 1.25 : .8));
      if (d.tpdisp) {
        TP.disp = d.tpdisp; $('#fm .tp').className = 'tp ' + TP.disp;
        document.querySelectorAll('#fm [data-tpdisp]').forEach(x => x.setAttribute('aria-pressed', x === b));
        return fit();
      }
      if (d.tpcr) { push(); const c = { ...TP.colors }; delete c[d.tpcr]; TP.colors = c; renderOpts(); return preview(); }
      if (d.tpunhide) { SEL = d.tpunhide; caseSet({ hide: false }); renderOpts(); return preview(); }
      if (d.tpecr) {
        if (d.tpecr === 'tpel-col') { push(); const l = { ...(TP.lcol || {}) }; delete l[SEL]; TP.lcol = l; } else caseSet({ [d.tpecr.slice(5)]: '' });
        return preview();
      }
      if ('tpfootr' in d) { set('foot', null); renderOpts(); return preview(); }
      if (d.tpreset) {
        push();
        const all = {};
        for (const [id, c] of Object.entries(TP.cases)) { const n = d.tpreset === 'hide' ? { ...c, hide: false } : { hide: c.hide }; for (const k of Object.keys(n)) if (!n[k]) delete n[k]; if (Object.keys(n).length) all[id] = n; }
        TP.cases = all; if (d.tpreset === 'style') { TP.liens = {}; TP.lcol = {}; }
        renderOpts(); return preview();
      }
    },
    change(e) {
      const t = e.target;
      if (t.name === 'tpf') { if (isCase()) caseSet({ frame: t.value }); else set('frame', t.value); return preview(); }
      if (t.name === 'tpl') {
        if (isLink()) { push(); const l = { ...TP.liens }; if (t.value) l[SEL] = t.value; else delete l[SEL]; TP.liens = l; } else set('link', t.value);
        return preview();
      }
      if (t.id === 'tpcn') { caseSet({ noms: t.value }); return preview(); }
      if (t.id?.startsWith('tpec-') || t.id === 'tpel-col') { colorPushed = ''; return selPanel(); }
      const keys = { tpnm: 'noms', tpk: 'palette', tpfo: 'fond', tpp: 'page', tpo: 'orient', tpd: 'divorce', tpph: 'photos', tpki: 'kin', tpye: 'years' };
      if (keys[t.id]) { set(keys[t.id], t.type === 'checkbox' ? t.checked : t.value); if (t.id === 'tpk') renderOpts(); return preview(); }
      if (t.id === 'tpshow') { caseSet({ hide: !t.checked }); return preview(); }
      if (t.id?.startsWith('tpc-')) { colorPushed = ''; renderOpts(); }
    },
    input(e) {
      const t = e.target;
      if (t.id?.startsWith('tpc-')) {
        const id = t.id.slice(4);
        if (colorPushed !== id) { push(); colorPushed = id; }
        TP.colors = { ...TP.colors, [id]: t.value };
        const sm = t.closest('.tp-col')?.querySelector('small'); if (sm) sm.outerHTML = `<button type="button" class="sm ghost" data-tpcr="${id}" title="Revenir à la couleur de la palette">Auto</button>`;
        preview(); thumbsSoon(); return;
      }
      if (t.id?.startsWith('tpec-') || t.id === 'tpel-col') {
        if (colorPushed !== t.id) { push(); colorPushed = t.id; }
        if (t.id === 'tpel-col') TP.lcol = { ...(TP.lcol || {}), [SEL]: t.value };
        else { const c = { ...(TP.cases[SEL] || {}), [t.id.slice(5)]: t.value }; TP.cases = { ...TP.cases, [SEL]: c }; }
        preview(true); return;
      }
      if (['tpt', 'tps', 'tpfoot'].includes(t.id)) {
        const now = Date.now(); if (lastText.id !== t.id || now - lastText.t > 1500) push(); lastText = { id: t.id, t: now };
        if (t.id === 'tpt') TITLE = t.value; else if (t.id === 'tps') TP.sub = t.value; else TP.foot = t.value;
        preview();
      }
    },
    key(e) {
      const k = e.key.toLowerCase(), typing = e.target.matches?.('input[type=text], input:not([type]), textarea');
      if (!(e.ctrlKey || e.metaKey) || typing) return;
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); } else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); redo(); }
    },
    toggle(e) { const k = e.target.dataset?.fold; if (k) { TP.fold = { ...TP.fold, [k]: !e.target.open }; } },
    wheel(e) {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault(); zoomTo(Z * (e.deltaY < 0 ? 1.15 : 1 / 1.15), { x: e.clientX, y: e.clientY });
    },
    down(e) { if (Z > 1 && e.button === 0) pan = { x: e.clientX, y: e.clientY, sl: $('#tpv').scrollLeft, st: $('#tpv').scrollTop, moved: false }; },
    move(e) {
      if (!pan) return;
      const dx = e.clientX - pan.x, dy = e.clientY - pan.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) pan.moved = true;
      if (pan.moved) { $('#tpv').scrollLeft = pan.sl - dx; $('#tpv').scrollTop = pan.st - dy; }
    },
    up() { if (pan && !pan.moved) pan = null; else if (pan) setTimeout(() => { pan = null; }, 0); },
  };
}

const open = () => !!UI && !!document.querySelector('#fm.tpfull') && !document.querySelector('#ov')?.hidden;
const inFm = e => open() && e.target.closest?.('#fm');
document.addEventListener('click', e => { if (inFm(e) && e.target.closest('.tp, .tp-head')) UI.click(e); });
document.addEventListener('change', e => { if (inFm(e) && e.target.closest('.tp')) UI.change(e); });
document.addEventListener('input', e => { if (inFm(e) && e.target.closest('.tp')) UI.input(e); });
document.addEventListener('keydown', e => { if (open()) UI.key(e); });
document.addEventListener('toggle', e => { if (inFm(e)) UI.toggle(e); }, true);
document.addEventListener('wheel', e => { if (inFm(e) && e.target.closest('#tpv')) UI.wheel(e); }, { passive: false });
document.addEventListener('pointerdown', e => { if (inFm(e) && e.target.closest('#tpv')) UI.down(e); });
document.addEventListener('pointermove', e => { if (open()) UI.move(e); });
document.addEventListener('pointerup', e => { if (open()) UI.up(e); });
addEventListener('resize', () => { if (open()) UI.fit(); });
