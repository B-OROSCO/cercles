import { keep } from './keep.js';
// Tableaux triables et filtrables par colonne, à la manière d'AG Grid :
// un clic sur le titre trie (croissant, puis décroissant) ; l'entonnoir du titre ouvre le filtre de la colonne ;
// largeur ajustable en tirant le bord droit d'un titre (le tableau occupe toujours la largeur disponible) ;
// ordre par glisser-déposer (titres ou menu « Colonnes ») ; colonnes masquables. Tout est gardé dans le navigateur.
// Pour une colonne numérique, le filtre accepte aussi « >3 », « <=2 » ou « =0 », ou une tranche min–max.

const fold = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const STATE = new Map();

/** Vrai si la valeur `v` passe le filtre `f` (texte, ou comparaison pour un nombre). */
export function matchFilter(v, f, numeric = false) {
  f = String(f || '').trim(); if (!f) return true;
  // Tranche « min–max » (« 20-40 », « 20- », « -40 ») : bornes comprises, cases vides exclues.
  const r = numeric && f.match(/^(\d+(?:[.,]\d+)?)?\s*[-–]\s*(\d+(?:[.,]\d+)?)?$/);
  if (r && (r[1] || r[2])) { if (v === '' || v == null) return false; const x = +String(v).replace(',', '.'); return (!r[1] || x >= +r[1].replace(',', '.')) && (!r[2] || x <= +r[2].replace(',', '.')); }
  const m = numeric && f.match(/^(<=|>=|<|>|=)\s*(-?\d+(?:[.,]\d+)?)$/);
  if (m) { const x = +String(v).replace(',', '.'), n = +m[2].replace(',', '.'); return { '<': x < n, '>': x > n, '<=': x <= n, '>=': x >= n, '=': x === n }[m[1]]; }
  return fold(v).includes(fold(f));
}
/** Compare deux valeurs de tri : nombres, sinon texte à la française ; les vides en dernier. */
export function compare(a, b) {
  const ea = a === '' || a == null, eb = b === '' || b == null;
  if (ea || eb) return ea && eb ? 0 : ea ? 1 : -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), 'fr', { sensitivity: 'base', numeric: true });
}
/** Trie et filtre des lignes selon l'état { sort: { i, dir }, f: { i: texte } }. */
export const EMPTY = '\u2205';
/** Filtre d'une colonne à choix : valeur exacte, ou « ∅ » pour les cases vides. */
/** Tranche de dates « AAAA-MM-JJ..AAAA-MM-JJ » (bornes comprises, l'une ou l'autre peut manquer). */
export function matchDateRange(v, f) {
  f = String(f || ''); if (!f.replace('..', '').trim()) return true;
  const [a, b] = f.split('..'); v = String(v || '').slice(0, 10); if (!v) return false;
  return (!a || v >= a) && (!b || v <= b);
}
const matchChoice = (v, f) => !f || (f === EMPTY ? !String(v ?? '').trim() : fold(v) === fold(f));
export function applyTable(cols, rows, st) {
  const ok = (c, i, r) => c.nofilter || (c.choices ? matchChoice(c.get(r), st.f[i]) : c.range === 'date' ? matchDateRange(c.get(r), st.f[i]) : matchFilter((c.text || c.get)(r), st.f[i], c.num || !!c.range));
  let out = rows.filter(r => cols.every((c, i) => ok(c, i, r)));
  if (st.sort) { const c = cols[st.sort.i], d = st.sort.dir; out = out.map((r, k) => [r, k]).sort((x, y) => compare(c.get(x[0]), c.get(y[0])) * d || x[1] - y[1]).map(x => x[0]); }
  return out;
}

const FUNNEL = '<svg width="13" height="13" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h18l-7 8.5V19l-4 2v-8.5z" fill="currentColor"/></svg>';
const STEP = 150; // lignes ajoutées à chaque paquet
// À l'impression, toutes les lignes sont mises.
if (typeof addEventListener === 'function') addEventListener('beforeprint', () => { for (const t of document.querySelectorAll('.dt-more')) t.closest('.dt-scroll')?.parentElement?._all?.(); });
let OPEN = null; // menu ou filtre ouvert : { el, close }
// Un clic ailleurs ou Échap ferme le menu « Colonnes » ou le filtre ouvert.
if (typeof document !== 'undefined') {
  document.addEventListener('pointerdown', e => { if (OPEN && !e.target.closest('.dt-pop, .dt-dd, [data-dtfb]')) OPEN.close(); }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && OPEN) { const b = OPEN.back; OPEN.close(); b?.focus(); } });
}

/**
 * Affiche un tableau dans `el`.
 * cols : [{ label, get(row) (valeur de tri), text(row) (texte filtré, par défaut get), html(row), cls, num, nosort, nofilter,
 *          choices (filtre par liste des valeurs présentes ; emptyLabel pour les cases vides),
 *          range (true : nombres min–max ; 'date' : dates du… au…), hide (masquée par défaut), w (largeur de départ en px), before (libellé : place d'une colonne nouvelle dans un ordre déjà choisi),
 *          edit: { type: 'text'|'select'|'date', options: [[valeur, libellé]], can(row), value(row), set(row, valeur) } (double-clic pour modifier ; opts.onEdit(row) enregistre) }]
 * opts : { key, empty, actions(row) (html de la dernière colonne), sort: { i, dir } par défaut, count: [singulier, pluriel], csv(lignes affichées),
 *          columns (false pour retirer le menu « Colonnes »), select: { set (Set d'ids cochés), id(row), onChange() } pour une colonne de cases à cocher }
 */
export function dataTable(el, cols, rows, opts) {
  const useCols = opts.columns !== false;
  // Tri et filtres de colonnes gardés d'une visite à l'autre.
  if (!STATE.has(opts.key)) STATE.set(opts.key, keep('table-' + opts.key, { sort: opts.sort || null, f: {} }));
  const st = STATE.get(opts.key);
  if (OPEN?.el === el) OPEN.close(true);
  if (!rows.length) { el.innerHTML = `<div class="empty">${opts.empty}</div>`; return; }
  el.classList.add('dtw');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const arrow = i => (st.sort?.i === i ? (st.sort.dir > 0 ? ' ▲' : ' ▼') : '');
  const aria = i => (st.sort?.i === i ? (st.sort.dir > 0 ? 'ascending' : 'descending') : 'none');
  const sel = opts.select;
  const base = opts.key.replace(/-sd$/, '');
  const load = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const store = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignoré */ } };
  let shown = [], lim = STEP;
  // Colonnes masquées (par libellé, pour survivre à l'ajout d'une colonne).
  const hk = 'dt-hide-' + base;
  let hidden = new Set(load(hk) || []);
  if (!useCols) hidden = new Set(); else if (!localStorage.getItem(hk)) hidden = new Set(cols.filter(c => c.hide).map(c => c.label));
  // Ordre choisi (par libellé ; une colonne nouvelle se place à la fin).
  const ok = 'dt-order-' + base;
  const order = (useCols && load(ok)) || [];
  // Une colonne nouvelle avec `before` se place juste avant la colonne nommée.
  const pos = (c, i) => { const k = order.indexOf(c.label); if (k >= 0) return k; const b = c.before ? order.indexOf(c.before) : -1; return b >= 0 ? b - 0.5 : 1000 + i; };
  const ordered = cols.map((c, i) => [c, i]).sort((x, y) => pos(...x) - pos(...y));
  const vis = ordered.filter(([c]) => !hidden.has(c.label));
  for (const [i, f] of Object.entries(st.f)) if (f && hidden.has(cols[i]?.label)) delete st.f[i];
  if (st.sort && hidden.has(cols[st.sort.i]?.label)) st.sort = null;
  // Largeurs choisies (px, par libellé ; « \u0000cb » et « \u0000a » pour les cases à cocher et les actions).
  // Elles se lisent en proportions : le tableau occupe la largeur disponible, sans descendre sous leur total (il défile alors).
  const wk = 'dt-w-' + base, W = load(wk) || {};
  const colKeys = [...(sel ? ['\u0000cb'] : []), ...vis.map(([c]) => c.label), ...(opts.actions ? ['\u0000a'] : [])];
  const fixed = vis.some(([c]) => W[c.label]);
  const wOf = k => W[k] || (k === '\u0000cb' ? 44 : k === '\u0000a' ? 140 : cols.find(c => c.label === k)?.w || 150);
  const sumW = colKeys.reduce((n, k) => n + wOf(k), 0);
  const colgroup = `<colgroup>${colKeys.map(k => `<col${fixed ? ` style="width:${(wOf(k) / sumW * 100).toFixed(3)}%"` : ''}>`).join('')}</colgroup>`;
  // Taille du tableau (cadre réglable par la poignée en bas à droite) : { w, h } en px, ou rien (taille naturelle).
  const sk = 'dt-size-' + base, SZ = load(sk);
  const noun = n => (n > 1 ? opts.count[1] : opts.count[0]);
  const countText = () => opts.count ? (shown.length === rows.length ? `${rows.length} ${noun(rows.length)}` : `${shown.length} sur ${rows.length} ${noun(rows.length)}`) : '';
  const nf = () => Object.values(st.f).filter(Boolean).length;
  const clearBtn = () => (nf() ? '<button type="button" class="sm ghost" data-dtclear>Effacer les filtres</button>' : '');

  /* ---------- filtre d'une colonne (fenêtre sous l'entonnoir) ---------- */
  const filterHTML = i => {
    const c = cols[i], cur = st.f[i] || '';
    if (c.choices) {
      const vals = [...new Set(rows.map(r => String(c.get(r) ?? '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
      const hasEmpty = rows.some(r => !String(c.get(r) ?? '').trim());
      return `<select data-dtf="${i}" aria-label="Filtrer ${esc(c.label)}"><option value="">Tous</option>${vals.map(v => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(v)}</option>`).join('')}${hasEmpty ? `<option value="${EMPTY}" ${cur === EMPTY ? 'selected' : ''}>${esc(c.emptyLabel || '(vide)')}</option>` : ''}</select>`;
    }
    if (c.range === 'date') { const [a = '', b = ''] = cur.split('..'); return `<label class="dt-rl">Du<input type="date" data-dtr="${i}" data-side="0" value="${esc(a)}"></label><label class="dt-rl">au<input type="date" data-dtr="${i}" data-side="1" value="${esc(b)}"></label>`; }
    if (c.range || c.num) { const [a = '', b = ''] = cur.split('-'); return `<label class="dt-rl">Min<input data-dtr="${i}" data-side="0" value="${esc(a)}" inputmode="numeric"></label><label class="dt-rl">Max<input data-dtr="${i}" data-side="1" value="${esc(b)}" inputmode="numeric"></label>`; }
    return `<input data-dtf="${i}" value="${esc(cur)}" placeholder="Contient…${c.num ? ' (>2, =0…)' : ''}" aria-label="Filtrer ${esc(c.label)}">`;
  };
  const openFilter = btn => {
    const i = +btn.dataset.dtfb, was = OPEN?.i === i && OPEN.el === el;
    OPEN?.close(); if (was) return;
    const pop = document.createElement('div');
    pop.className = 'dt-pop'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', 'Filtre ' + cols[i].label);
    pop.innerHTML = `<div class="dt-pf">${filterHTML(i)}</div><div class="dt-pa"><button type="button" class="sm ghost" data-dtfx="${i}">Effacer</button></div>`;
    el.append(pop);
    const r = btn.closest('th').getBoundingClientRect(), o = el.getBoundingClientRect();
    pop.style.top = `${r.bottom - o.top + 4}px`;
    pop.style.left = `${Math.max(0, Math.min(r.left - o.left, el.clientWidth - pop.offsetWidth))}px`;
    btn.setAttribute('aria-expanded', 'true');
    OPEN = { el, i, back: btn, close: () => { pop.remove(); btn.setAttribute('aria-expanded', 'false'); OPEN = null; } };
    pop.querySelector('input, select')?.focus();
  };
  // Après une saisie : corps, compteur, entonnoirs et « Effacer les filtres », sans toucher au champ en cours.
  const refresh = () => {
    el.querySelector('tbody').innerHTML = body(); watchMore();
    const cn = el.querySelector('.dt-n'); if (cn) cn.textContent = countText();
    for (const b of el.querySelectorAll('[data-dtfb]')) b.classList.toggle('on', !!st.f[b.dataset.dtfb]);
    const cl = el.querySelector('.dt-clr'); if (cl) cl.innerHTML = clearBtn();
    if (sel) syncAll();
  };

  // Longues listes : les lignes arrivent par paquets de STEP, au fil du défilement (le navigateur mettait
  // plus d'une demi-seconde à placer 800 lignes avec photos à chaque modification).
  const rowHTML = (r, ri) => `<tr data-ri="${ri}"${sel && sel.set.has(sel.id(r)) ? ' class="picked"' : ''}>${sel ? `<td class="cb"><input type="checkbox" data-dtsel="${esc(sel.id(r))}" ${sel.set.has(sel.id(r)) ? 'checked' : ''} aria-label="Sélectionner"></td>` : ''}${vis.map(([c, ci]) => `<td class="${c.cls || ''}${c.edit && opts.onEdit && (!c.edit.can || c.edit.can(r)) ? ' dt-ed' : ''}" data-l="${esc(c.label)}"${c.edit && opts.onEdit && (!c.edit.can || c.edit.can(r)) ? ` data-ed="${ci}" title="Double-clic pour modifier"` : ''}>${c.html ? c.html(r) : esc(c.get(r))}</td>`).join('')}${opts.actions ? `<td class="a">${opts.actions(r)}</td>` : ''}</tr>`;
  const more = () => (shown.length > lim ? `<tr class="dt-more"><td colspan="${colKeys.length}"><button type="button" class="sm ghost" data-dtmore>Afficher la suite (${shown.length - lim} ${shown.length - lim > 1 ? 'lignes' : 'ligne'})</button></td></tr>` : '');
  const body = (keepLim = false) => {
    shown = applyTable(cols, rows, st);
    lim = keepLim ? Math.max(STEP, el._lim || 0) : STEP; el._lim = lim;
    return shown.length ? shown.slice(0, lim).map(rowHTML).join('') + more()
      : `<tr><td colspan="${colKeys.length}" class="note dt-none">Aucune ligne ne correspond aux filtres.</td></tr>`;
  };
  const showMore = () => {
    const tb = el.querySelector('tbody'), from = lim; if (!tb || from >= shown.length) return;
    tb.querySelector('.dt-more')?.remove();
    lim += STEP; el._lim = lim;
    tb.insertAdjacentHTML('beforeend', shown.slice(from, lim).map((r, i) => rowHTML(r, from + i)).join('') + more());
    watchMore();
  };
  el._all = () => { while (lim < shown.length) showMore(); };
  // Le paquet suivant se charge quand le bas de la liste approche de l'écran.
  const watchMore = () => {
    el._io?.disconnect();
    const m = el.querySelector('.dt-more'); if (!m || !('IntersectionObserver' in window)) return;
    el._io = new IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) showMore(); }, { rootMargin: '600px 0px' });
    el._io.observe(m);
  };
  const tbody = body(true);
  // Vues enregistrées : filtres, tri, colonnes affichées, ordre et largeurs, sous un nom.
  const vk = 'dt-views-' + base, VIEWS = load(vk) || [];
  const views = useCols ? `<details class="dt-dd dt-views"><summary>Vues${VIEWS.length ? ` (${VIEWS.length})` : ''}</summary><div class="dt-menu"><p class="note dt-mh">Enregistrez les filtres, le tri et les colonnes actuels pour les retrouver d'un clic.</p>${VIEWS.map((v, k) => `<div class="dt-vrow"><button type="button" class="link" data-dtv="${k}">${esc(v.nom)}</button><button type="button" class="sm ghost danger" data-dtvx="${k}" aria-label="Supprimer la vue ${esc(v.nom)}" title="Supprimer la vue">✕</button></div>`).join('') || '<p class="note">Aucune vue enregistrée.</p>'}<div class="dt-vnew"><input data-dtvn placeholder="Nom de la vue" aria-label="Nom de la nouvelle vue" maxlength="40"><button type="button" class="sm" data-dtvs>Enregistrer</button></div></div></details>` : '';
  const menu = useCols ? `<details class="dt-dd dt-cols"><summary>Colonnes</summary><div class="dt-menu"><p class="note dt-mh">Cochez les colonnes à afficher, glissez-les pour changer l'ordre.</p>${ordered.map(([c]) => `<div class="dt-mrow" draggable="true" data-dtml="${esc(c.label)}"><span class="dt-grip" aria-hidden="true">⠿</span><label><input type="checkbox" data-dtcol="${esc(c.label)}" ${hidden.has(c.label) ? '' : 'checked'}>${esc(c.label)}</label></div>`).join('')}<div class="dt-mfoot">${order.length ? '<button type="button" class="sm ghost" data-dtreset>Ordre par défaut</button>' : ''}</div></div></details>` : '';
  const bar = `<div class="dt-bar"><span class="note dt-n">${countText()}</span><span class="dt-clr">${clearBtn()}</span><button type="button" class="sm ghost" data-dtfit title="Largeur de chaque colonne d'après son contenu">↔ Ajuster les largeurs</button>${SZ ? '<button type="button" class="sm ghost" data-dtsz title="Rendre au tableau sa taille naturelle">Taille d\'origine</button>' : ''}${opts.csv ? '<button type="button" class="sm" data-dtcsv>Exporter en CSV</button>' : ''}${views}${menu}</div>`;
  const th = ([c, i]) => `<th class="${c.cls || ''}" aria-sort="${aria(i)}"${useCols ? ` draggable="true" data-dtl="${esc(c.label)}"` : ''}><span class="dt-th">${c.nosort ? `<span class="dt-lab">${esc(c.label)}</span>` : `<button type="button" class="dt-sort" data-dts="${i}" title="Trier ; glisser pour déplacer la colonne">${esc(c.label)}${arrow(i)}</button>`}${c.nofilter ? '' : `<button type="button" class="dt-fb${st.f[i] ? ' on' : ''}" data-dtfb="${i}" aria-expanded="false" aria-label="Filtrer ${esc(c.label)}" title="Filtrer la colonne ${esc(c.label)}">${FUNNEL}</button>`}</span><span class="dt-rz" title="Tirer pour ajuster la largeur ; double-clic : largeurs automatiques" aria-hidden="true"></span></th>`;
  el.innerHTML = bar + `<div class="dt-scroll${SZ ? ' dt-sized' : ''}"${SZ ? ` style="${SZ.w ? `width:${SZ.w}px;` : ''}${SZ.h ? `height:${SZ.h}px` : ''}"` : ''}><table class="stack dt${fixed ? ' dt-fixed' : ''}"${fixed ? ` style="min-width:${Math.round(sumW)}px"` : ''}>${colgroup}<thead><tr class="dt-h">${sel ? '<th class="cb"><input type="checkbox" data-dtall aria-label="Tout sélectionner (lignes affichées)" title="Tout sélectionner (lignes affichées)"></th>' : ''}${vis.map(th).join('')}${opts.actions ? '<th class="a"><span class="vh">Actions</span></th>' : ''}</tr></thead><tbody>${tbody}</tbody></table></div><div class="dt-szgrip" title="Tirer pour régler la taille du tableau ; double-clic : taille d'origine" aria-hidden="true"></div>`;
  const placeGrip = () => { const b = el.querySelector('.dt-scroll'), g = el.querySelector('.dt-szgrip'); if (b && g) g.style.marginLeft = Math.max(0, b.offsetWidth - g.offsetWidth) + 'px'; };
  watchMore();
  // Placée par l'observateur, après la mise en page (la mesure immédiate forçait le calcul de tout le tableau).
  if ('ResizeObserver' in window) { el._ro?.disconnect(); el._ro = new ResizeObserver(placeGrip); el._ro.observe(el); } else requestAnimationFrame(placeGrip);
  for (const det of el.querySelectorAll('details.dt-dd')) {
    if (det.classList.contains('dt-cols') && el.dataset.colsOpen) { det.open = true; delete el.dataset.colsOpen; }
    const sync = () => { if (det.open) { if (OPEN && OPEN.det !== det) OPEN.close(); OPEN = { el, det, back: det.querySelector('summary'), close: keep => { if (!keep) det.open = false; if (OPEN?.det === det) OPEN = null; } }; } else if (OPEN?.det === det) OPEN = null; };
    det.addEventListener('toggle', sync); sync();
  }
  const redraw = () => dataTable(el, cols, rows, opts);
  const keepMenu = () => { el.dataset.colsOpen = el.querySelector('.dt-cols')?.open ? '1' : ''; };
  const saveOrder = labels => { store(ok, labels); keepMenu(); redraw(); };
  function syncAll() {
    const all = el.querySelector('[data-dtall]'); if (!all) return;
    const n = shown.filter(r => sel.set.has(sel.id(r))).length;
    all.checked = n > 0 && n === shown.length; all.indeterminate = n > 0 && n < shown.length;
  }
  if (sel) syncAll();
  el.onchange = e => {
    const c = e.target;
    if (c.matches('[data-dtcol]')) {
      c.checked ? hidden.delete(c.dataset.dtcol) : hidden.add(c.dataset.dtcol);
      store(hk, [...hidden]); el.dataset.colsOpen = '1'; redraw(); return;
    }
    if (!sel) return;
    if (c.dataset.dtsel !== undefined) { c.checked ? sel.set.add(c.dataset.dtsel) : sel.set.delete(c.dataset.dtsel); c.closest('tr').classList.toggle('picked', c.checked); }
    else if (c.matches('[data-dtall]')) { for (const r of shown) c.checked ? sel.set.add(sel.id(r)) : sel.set.delete(sel.id(r)); el.querySelector('tbody').innerHTML = body(true); watchMore(); }
    else return;
    syncAll(); sel.onChange();
  };
  el.onclick = e => {
    if (el.dataset.rz) return;
    if (e.target.closest('[data-dtcsv]')) { opts.csv(shown); return; }
    if (e.target.closest('[data-dtmore]')) { showMore(); return; }
    const fb = e.target.closest('[data-dtfb]'); if (fb) { openFilter(fb); return; }
    const s = e.target.closest('[data-dts]');
    if (s) { const i = +s.dataset.dts; st.sort = st.sort?.i === i ? (st.sort.dir > 0 ? { i, dir: -1 } : null) : { i, dir: 1 }; redraw(); el.querySelector(`[data-dts="${i}"]`)?.focus(); return; }
    const fx = e.target.closest('[data-dtfx]'); if (fx) { delete st.f[fx.dataset.dtfx]; OPEN?.close(); refresh(); return; }
    if (e.target.closest('[data-dtclear]')) { st.f = {}; OPEN?.close(); refresh(); return; }
    if (e.target.closest('[data-dtreset]')) { store(ok, null); el.dataset.colsOpen = '1'; redraw(); }
    if (e.target.closest('[data-dtfit]')) { fitWidths(); return; }
    if (e.target.closest('[data-dtvs]')) saveView();
    const va = e.target.closest('[data-dtv]'); if (va) { applyView(VIEWS[+va.dataset.dtv]); return; }
    const vx = e.target.closest('[data-dtvx]'); if (vx) { VIEWS.splice(+vx.dataset.dtvx, 1); store(vk, VIEWS.length ? VIEWS : null); redraw(); el.querySelector('.dt-views').open = true; return; }
    if (e.target.closest('[data-dtsz]')) { store(sk, null); redraw(); }
  };
  function saveView() {
    const inp = el.querySelector('[data-dtvn]'), nom = inp.value.trim(); if (!nom) { inp.focus(); return; }
    const f = {}; for (const [i, v] of Object.entries(st.f)) if (v && cols[i]) f[cols[i].label] = v;
    const v = { nom, f, sort: st.sort ? { l: cols[st.sort.i].label, dir: st.sort.dir } : null, hidden: [...hidden], order: ordered.map(([c]) => c.label), w: load(wk) };
    const k = VIEWS.findIndex(x => x.nom === nom); k < 0 ? VIEWS.push(v) : (VIEWS[k] = v);
    store(vk, VIEWS); redraw(); el.querySelector('.dt-views').open = true;
  }
  function applyView(v) {
    if (!v) return;
    const idx = l => cols.findIndex(c => c.label === l);
    st.f = {}; for (const [l, x] of Object.entries(v.f || {})) if (idx(l) >= 0) st.f[idx(l)] = x;
    st.sort = v.sort && idx(v.sort.l) >= 0 ? { i: idx(v.sort.l), dir: v.sort.dir } : null;
    store(hk, v.hidden || []); store(ok, v.order || null); store(wk, v.w || null);
    redraw();
  }
  /** Largeurs naturelles (contenu sans retour à la ligne forcé) de chaque colonne, en px. */
  const natural = () => {
    const table = el.querySelector('table.dt'); table.classList.add('dt-measure');
    const ws = [...table.querySelectorAll('tr.dt-h > th')].map(t => Math.ceil(t.getBoundingClientRect().width));
    table.classList.remove('dt-measure'); return ws;
  };
  // Ajuster : chaque colonne prend la largeur de son contenu (en proportion de la place disponible).
  const fitWidths = () => { const ws = natural(), nw = {}; colKeys.forEach((k, j) => { nw[k] = Math.max(40, Math.min(ws[j], 480)); }); store(wk, nw); redraw(); };
  // Double-clic sur le bord d'un titre : cette colonne seule s'ajuste à son contenu.
  el.onkeydown = e => { if (e.key === 'Enter' && e.target.matches('[data-dtvn]')) { e.preventDefault(); saveView(); } };
  // Modification en ligne : double-clic sur une cellule modifiable, Entrée ou clic ailleurs enregistre, Échap annule.
  const editCell = td => {
    if (td.querySelector('.dt-edin')) return;
    const c = cols[+td.dataset.ed], row = shown[+td.closest('tr').dataset.ri]; if (!c || !row) return;
    const v = String(c.edit.value(row) ?? ''), old = td.innerHTML;
    td.innerHTML = c.edit.type === 'select'
      ? `<select class="dt-edin" aria-label="${esc(c.label)}">${c.edit.options.map(([k, l]) => `<option value="${esc(k)}" ${k === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`
      : `<input class="dt-edin" type="${c.edit.type === 'date' ? 'date' : 'text'}" value="${esc(v)}" aria-label="${esc(c.label)}">`;
    const inp = td.querySelector('.dt-edin'); inp.focus(); inp.select?.();
    let done = false;
    const finish = save => {
      if (done) return; done = true;
      if (save && inp.value !== v) { c.edit.set(row, inp.value); opts.onEdit(row); } else td.innerHTML = old;
    };
    inp.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); finish(true); } else if (ev.key === 'Escape') { ev.stopPropagation(); finish(false); } });
    inp.addEventListener('blur', () => finish(true));
    if (c.edit.type === 'select') inp.addEventListener('change', () => finish(true));
  };
  el.ondblclick = e => {
    const td = e.target.closest('td[data-ed]'); if (td && !e.target.closest('button, a, input, select')) { editCell(td); return; }
    if (e.target.closest('.dt-szgrip')) { store(sk, null); redraw(); return; }
    const h = e.target.closest('.dt-rz'); if (!h) return;
    const ths = [...el.querySelectorAll('tr.dt-h > th')], k = ths.indexOf(h.closest('th')), cur = ths.map(t => t.getBoundingClientRect().width), ws = natural();
    const nw = {}; colKeys.forEach((key, j) => { nw[key] = Math.round(j === k ? Math.max(40, Math.min(ws[j], 480)) : cur[j]); }); store(wk, nw); redraw();
  };
  // Largeur : on tire le bord droit d'un titre ; la colonne voisine cède (ou reprend) la place, le total ne change pas.
  el.onpointerdown = e => {
    const g = e.target.closest('.dt-szgrip');
    if (g && e.button === 0) {
      // Taille du tableau : la poignée règle la largeur et la hauteur du cadre (les lignes défilent dedans).
      e.preventDefault(); el.dataset.rz = '1';
      const box = el.querySelector('.dt-scroll'), r0 = box.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY, maxW = el.clientWidth;
      box.classList.add('dt-sized');
      const move = ev => { box.style.width = Math.min(maxW, Math.max(240, r0.width + ev.clientX - x0)) + 'px'; box.style.height = Math.max(140, r0.height + ev.clientY - y0) + 'px'; placeGrip(); };
      const up = () => {
        removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
        const w = parseFloat(box.style.width), h = parseFloat(box.style.height);
        store(sk, { w: w >= maxW - 2 ? 0 : Math.round(w), h: Math.round(h) }); setTimeout(() => { delete el.dataset.rz; redraw(); });
      };
      addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
      return;
    }
    const h = e.target.closest('.dt-rz'); if (!h || e.button > 0) return;
    e.preventDefault(); el.dataset.rz = '1';
    const table = h.closest('table'), ths = [...table.querySelectorAll('tr.dt-h > th')], cg = [...table.querySelectorAll('colgroup > col')];
    const ws = ths.map(t => t.getBoundingClientRect().width);
    cg.forEach((c, k) => { c.style.width = ws[k] + 'px'; });
    table.classList.add('dt-fixed');
    const k = ths.indexOf(h.closest('th')), n = k + 1 < ths.length ? k + 1 : k - 1, x0 = e.clientX;
    const move = ev => {
      const d = Math.max(40 - ws[k], Math.min(ws[n] - 40, ev.clientX - x0));
      cg[k].style.width = ws[k] + d + 'px'; cg[n].style.width = ws[n] - d + 'px';
    };
    const up = () => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      const nw = {}; colKeys.forEach((key, j) => { nw[key] = Math.round(parseFloat(cg[j].style.width)); });
      store(wk, nw);
      setTimeout(() => { delete el.dataset.rz; redraw(); });
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  };
  // Glisser-déposer d'un titre de colonne (ou d'une ligne du menu « Colonnes ») sur un autre.
  const DRAG = 'th[data-dtl], .dt-mrow[data-dtml]', lab = x => x.dataset.dtl ?? x.dataset.dtml;
  el.ondragstart = e => {
    const t = e.target.closest?.(DRAG); if (!t) return;
    if (el.dataset.rz || e.target.closest?.('input, .dt-rz')) { e.preventDefault(); return; }
    e.dataTransfer.setData('text/x-dt-col', lab(t)); e.dataTransfer.effectAllowed = 'move'; t.classList.add('dt-drag');
  };
  el.ondragover = e => {
    const t = e.target.closest?.(DRAG); if (!t || !e.dataTransfer.types.includes('text/x-dt-col')) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'move';
    el.querySelectorAll('.dt-over').forEach(x => x !== t && x.classList.remove('dt-over')); t.classList.add('dt-over');
  };
  el.ondragleave = e => { const t = e.target.closest?.(DRAG); if (t && !t.contains(e.relatedTarget)) t.classList.remove('dt-over'); };
  el.ondragend = () => el.querySelectorAll('.dt-drag, .dt-over').forEach(x => x.classList.remove('dt-drag', 'dt-over'));
  el.ondrop = e => {
    const t = e.target.closest?.(DRAG), from = e.dataTransfer.getData('text/x-dt-col'); if (!t || !from || from === lab(t)) return;
    e.preventDefault();
    const L = ordered.map(([c]) => c.label), at = L.indexOf(lab(t)), was = L.indexOf(from);
    L.splice(was, 1); L.splice(L.indexOf(lab(t)) + (was < at ? 1 : 0), 0, from); saveOrder(L);
  };
  el.oninput = e => {
    const r = e.target.closest('[data-dtr]');
    if (r) {
      const i = r.dataset.dtr, date = cols[i].range === 'date', [a, b] = [...el.querySelectorAll(`[data-dtr="${i}"]`)].map(x => (date ? x.value : x.value.replace(/[^\d.,]/g, '')));
      st.f[i] = a || b ? (date ? `${a}..${b}` : `${a}-${b}`) : '';
    } else {
      const f = e.target.closest('[data-dtf]'); if (!f) return;
      st.f[f.dataset.dtf] = f.value;
    }
    refresh();
  };
}
