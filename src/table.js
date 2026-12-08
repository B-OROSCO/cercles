// Tableaux triables et filtrables par colonne, à la manière d'AG Grid :
// largeur des colonnes ajustable en tirant le bord droit des titres, ordre par glisser-déposer
// (titres du tableau ou menu « Colonnes »), colonnes masquables ; tout est gardé dans le navigateur.
// Un clic sur l'en-tête trie (croissant, puis décroissant) ; la ligne sous l'en-tête filtre chaque colonne.
// Pour une colonne numérique, le filtre accepte aussi « >3 », « <=2 » ou « =0 ».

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
const matchChoice = (v, f) => !f || (f === EMPTY ? !String(v ?? '').trim() : fold(v) === fold(f));
export function applyTable(cols, rows, st) {
  let out = rows.filter(r => cols.every((c, i) => c.nofilter || (c.choices ? matchChoice(c.get(r), st.f[i]) : matchFilter((c.text || c.get)(r), st.f[i], c.num))));
  if (st.sort) { const c = cols[st.sort.i], d = st.sort.dir; out = out.map((r, k) => [r, k]).sort((x, y) => compare(c.get(x[0]), c.get(y[0])) * d || x[1] - y[1]).map(x => x[0]); }
  return out;
}

/**
 * Affiche un tableau dans `el`.
 * cols : [{ label, get(row) (valeur de tri), text(row) (texte filtré, par défaut get), html(row), cls, num, nosort, nofilter,
 *          choices (filtre par liste des valeurs présentes ; emptyLabel pour les cases vides) }]
 * cols[].hide : colonne masquée par défaut (menu « Colonnes », choix gardé dans le navigateur).
 * opts.columns : false pour retirer le menu « Colonnes » (il est présent par défaut).
 * opts : { key, empty, actions(row) (html de la dernière colonne), sort: { i, dir } par défaut, columns, count: [singulier, pluriel], csv(lignes affichées),
 *          select: { set (Set d'ids cochés), id(row), onChange() } pour une colonne de cases à cocher }
 */
export function dataTable(el, cols, rows, opts) {
  const useCols = opts.columns !== false;
  if (!STATE.has(opts.key)) STATE.set(opts.key, { sort: opts.sort || null, f: {} });
  const st = STATE.get(opts.key);
  if (!rows.length) { el.innerHTML = `<div class="empty">${opts.empty}</div>`; return; }
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const arrow = i => (st.sort?.i === i ? (st.sort.dir > 0 ? ' ▲' : ' ▼') : '');
  const aria = i => (st.sort?.i === i ? (st.sort.dir > 0 ? 'ascending' : 'descending') : 'none');
  const sel = opts.select;
  let shown = [];
  // Colonnes masquées (par libellé, pour survivre à l'ajout d'une colonne).
  const hk = 'dt-hide-' + opts.key.replace(/-sd$/, '');
  let hidden;
  try { hidden = new Set(JSON.parse(localStorage.getItem(hk))); } catch { hidden = null; }
  if (!useCols) hidden = new Set(); else if (!localStorage.getItem(hk)) hidden = new Set(cols.filter(c => c.hide).map(c => c.label));
  // Ordre des colonnes choisi (par libellé ; une colonne nouvelle se place à la fin), menu « Colonnes » ou glisser-déposer des titres.
  const ok = 'dt-order-' + opts.key.replace(/-sd$/, '');
  let order = [];
  if (useCols) try { order = JSON.parse(localStorage.getItem(ok)) || []; } catch { order = []; }
  const pos = (c, i) => { const k = order.indexOf(c.label); return k < 0 ? 1000 + i : k; };
  const ordered = cols.map((c, i) => [c, i]).sort((x, y) => pos(...x) - pos(...y));
  const saveOrder = labels => { localStorage.setItem(ok, JSON.stringify(labels)); el.dataset.colsOpen = el.querySelector('.dt-cols')?.open ? '1' : ''; dataTable(el, cols, rows, opts); };
  const vis = ordered.filter(([c]) => !hidden.has(c.label));
  // Largeurs choisies (px, par libellé ; « \u0000cb » et « \u0000a » pour les cases à cocher et les actions).
  const wk = 'dt-w-' + opts.key.replace(/-sd$/, '');
  let W = {};
  try { W = JSON.parse(localStorage.getItem(wk)) || {}; } catch { W = {}; }
  const colKeys = [...(sel ? ['\u0000cb'] : []), ...vis.map(([c]) => c.label), ...(opts.actions ? ['\u0000a'] : [])];
  const fixed = vis.some(([c]) => W[c.label]);
  const wOf = k => W[k] || (k === '\u0000cb' ? 44 : k === '\u0000a' ? 140 : 150);
  const colgroup = `<colgroup>${colKeys.map(k => `<col${fixed ? ` style="width:${wOf(k)}px"` : ''}>`).join('')}</colgroup>`;
  const tableW = fixed ? colKeys.reduce((n, k) => n + wOf(k), 0) : 0;
  for (const [i, f] of Object.entries(st.f)) if (f && hidden.has(cols[i]?.label)) delete st.f[i];
  if (st.sort && hidden.has(cols[st.sort.i]?.label)) st.sort = null;
  const countText = () => opts.count ? (shown.length === rows.length ? `${rows.length} ${rows.length > 1 ? opts.count[1] : opts.count[0]}` : `${shown.length} sur ${rows.length} ${rows.length > 1 ? opts.count[1] : opts.count[0]}`) : '';
  const choiceSelect = (c, i) => {
    const vals = [...new Set(rows.map(r => String(c.get(r) ?? '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
    const hasEmpty = rows.some(r => !String(c.get(r) ?? '').trim()), cur = st.f[i] || '';
    return `<select data-dtf="${i}" aria-label="Filtrer ${esc(c.label)}" title="Filtrer la colonne ${esc(c.label)}"><option value="">${esc(c.label)} : tous</option>${vals.map(v => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(v)}</option>`).join('')}${hasEmpty ? `<option value="${EMPTY}" ${cur === EMPTY ? 'selected' : ''}>${esc(c.emptyLabel || '(vide)')}</option>` : ''}</select>`;
  };
  const rangeInputs = (c, i) => { const [a = '', b = ''] = String(st.f[i] || '').split('-'); return `<span class="dt-range"><input data-dtr="${i}" data-side="0" value="${esc(a)}" inputmode="numeric" placeholder="min" aria-label="${esc(c.label)} minimum" title="${esc(c.label)} minimum"><input data-dtr="${i}" data-side="1" value="${esc(b)}" inputmode="numeric" placeholder="max" aria-label="${esc(c.label)} maximum" title="${esc(c.label)} maximum"></span>`; };
  const body = () => {
    shown = applyTable(cols, rows, st);
    return shown.length ? shown.map(r => `<tr${sel && sel.set.has(sel.id(r)) ? ' class="picked"' : ''}>${sel ? `<td class="cb"><input type="checkbox" data-dtsel="${esc(sel.id(r))}" ${sel.set.has(sel.id(r)) ? 'checked' : ''} aria-label="Sélectionner"></td>` : ''}${vis.map(([c]) => `<td class="${c.cls || ''}" data-l="${esc(c.label)}">${c.html ? c.html(r) : esc(c.get(r))}</td>`).join('')}${opts.actions ? `<td class="a">${opts.actions(r)}</td>` : ''}</tr>`).join('')
      : `<tr><td colspan="${vis.length + (opts.actions ? 1 : 0) + (sel ? 1 : 0)}" class="note dt-none">Aucune ligne ne correspond aux filtres.</td></tr>`;
  };
  const nf = Object.values(st.f).filter(Boolean).length;
  const tbody = body();
  const tb = useCols || opts.count || opts.csv ? `<div class="dt-bar"><span class="note dt-n">${countText()}</span>${opts.csv ? '<button type="button" class="sm" data-dtcsv>Exporter en CSV</button>' : ''}${useCols ? `<details class="dt-cols"><summary>Colonnes</summary><div class="dt-menu"><p class="note dt-mh">Cochez les colonnes à afficher. Glissez une ligne (⠿) ou un titre du tableau pour changer l'ordre ; tirez le bord droit d'un titre pour la largeur.</p>${ordered.map(([c], k) => `<div class="dt-mrow" draggable="true" data-dtml="${esc(c.label)}"><span class="dt-grip" aria-hidden="true" title="Glisser pour déplacer">⠿</span><label><input type="checkbox" data-dtcol="${esc(c.label)}" ${hidden.has(c.label) ? '' : 'checked'}>${esc(c.label)}</label><span class="dt-mv"><button type="button" class="sm ghost" data-dtmv="${esc(c.label)}" data-d="-1" ${k ? '' : 'disabled'} aria-label="Monter ${esc(c.label)}" title="Plus à gauche">↑</button><button type="button" class="sm ghost" data-dtmv="${esc(c.label)}" data-d="1" ${k < ordered.length - 1 ? '' : 'disabled'} aria-label="Descendre ${esc(c.label)}" title="Plus à droite">↓</button></span></div>`).join('')}<div class="dt-mfoot">${order.length ? '<button type="button" class="sm ghost" data-dtreset>Ordre par défaut</button>' : ''}${fixed ? '<button type="button" class="sm ghost" data-dtwreset>Largeurs automatiques</button>' : ''}</div></div></details>` : ''}</div>` : '';
  el.innerHTML = tb + `<div class="dt-scroll"><table class="stack dt${fixed ? ' dt-fixed' : ''}"${fixed ? ` style="width:${tableW}px"` : ''}>${colgroup}<thead><tr class="dt-h">${sel ? '<th class="cb"><input type="checkbox" data-dtall aria-label="Tout sélectionner (lignes affichées)" title="Tout sélectionner (lignes affichées)"></th>' : ''}${vis.map(([c, i]) => `<th class="${c.cls || ''}" aria-sort="${aria(i)}"${useCols ? ` draggable="true" data-dtl="${esc(c.label)}" title="Glisser pour déplacer la colonne"` : ''}>${c.nosort ? esc(c.label) : `<button type="button" class="dt-sort" data-dts="${i}">${esc(c.label)}${arrow(i)}</button>`}<span class="dt-rz" title="Tirer pour ajuster la largeur ; double-clic : largeurs automatiques" aria-hidden="true"></span></th>`).join('')}${opts.actions ? '<th></th>' : ''}</tr>
    <tr class="dt-f">${sel ? '<td class="cb"></td>' : ''}${vis.map(([c, i]) => `<td class="${c.cls || ''}">${c.nofilter ? '' : c.choices ? choiceSelect(c, i) : c.range ? rangeInputs(c, i) : `<input data-dtf="${i}" value="${esc(st.f[i] || '')}" placeholder="${esc(c.label)}${c.num ? ' (>2, =0…)' : '…'}" aria-label="Filtrer ${esc(c.label)}" title="Filtrer la colonne ${esc(c.label)}">`}</td>`).join('')}${opts.actions ? `<td class="a">${nf ? '<button type="button" class="sm ghost" data-dtclear>Effacer les filtres</button>' : ''}</td>` : ''}</tr></thead><tbody>${tbody}</tbody></table></div>`;
  if (useCols && el.dataset.colsOpen) { el.querySelector('.dt-cols').open = true; delete el.dataset.colsOpen; }
  const redraw = () => dataTable(el, cols, rows, opts);
  const syncAll = () => {
    const all = el.querySelector('[data-dtall]'); if (!all) return;
    const n = shown.filter(r => sel.set.has(sel.id(r))).length;
    all.checked = n > 0 && n === shown.length; all.indeterminate = n > 0 && n < shown.length;
  };
  if (sel) syncAll();
  el.onchange = e => {
    const c = e.target;
    if (c.matches('[data-dtcol]')) {
      c.checked ? hidden.delete(c.dataset.dtcol) : hidden.add(c.dataset.dtcol);
      localStorage.setItem(hk, JSON.stringify([...hidden])); el.dataset.colsOpen = '1'; redraw(); return;
    }
    if (!sel) return;
    if (c.dataset.dtsel !== undefined) { c.checked ? sel.set.add(c.dataset.dtsel) : sel.set.delete(c.dataset.dtsel); c.closest('tr').classList.toggle('picked', c.checked); }
    else if (c.matches('[data-dtall]')) { for (const r of shown) c.checked ? sel.set.add(sel.id(r)) : sel.set.delete(sel.id(r)); el.querySelector('tbody').innerHTML = body(); }
    else return;
    syncAll(); sel.onChange();
  };
  el.onclick = e => {
    if (e.target.closest('[data-dtcsv]')) { opts.csv(shown); return; }
    const s = e.target.closest('[data-dts]');
    if (s) { const i = +s.dataset.dts; st.sort = st.sort?.i === i ? (st.sort.dir > 0 ? { i, dir: -1 } : null) : { i, dir: 1 }; redraw(); el.querySelector(`[data-dts="${i}"]`)?.focus(); }
    if (e.target.closest('[data-dtclear]')) { st.f = {}; redraw(); }
    const mv = e.target.closest('[data-dtmv]');
    if (mv) {
      const L = ordered.map(([c]) => c.label), k = L.indexOf(mv.dataset.dtmv), j = k + +mv.dataset.d;
      if (j < 0 || j >= L.length) return;
      [L[k], L[j]] = [L[j], L[k]]; saveOrder(L);
      el.querySelector(`[data-dtmv="${CSS.escape(mv.dataset.dtmv)}"][data-d="${mv.dataset.d}"]`)?.focus();
    }
    if (e.target.closest('[data-dtreset]')) { localStorage.removeItem(ok); el.dataset.colsOpen = '1'; redraw(); }
    if (e.target.closest('[data-dtwreset]')) { localStorage.removeItem(wk); el.dataset.colsOpen = '1'; redraw(); }
  };
  el.ondblclick = e => { if (e.target.closest('.dt-rz')) { localStorage.removeItem(wk); redraw(); } };
  // Largeur : on tire le bord droit d'un titre. Au premier ajustement, toutes les largeurs affichées sont figées.
  el.onpointerdown = e => {
    const h = e.target.closest('.dt-rz'); if (!h || e.button > 0) return;
    e.preventDefault(); el.dataset.rz = '1';
    const table = h.closest('table'), ths = [...table.querySelectorAll('tr.dt-h > th')], cg = [...table.querySelectorAll('colgroup > col')];
    if (!table.classList.contains('dt-fixed')) {
      const ws = ths.map(th => Math.round(th.getBoundingClientRect().width));
      cg.forEach((c, k) => { c.style.width = ws[k] + 'px'; });
      table.classList.add('dt-fixed');
    }
    const total = () => cg.reduce((n, c) => n + parseFloat(c.style.width), 0);
    table.style.width = total() + 'px';
    const k = ths.indexOf(h.closest('th')), w0 = parseFloat(cg[k].style.width), x0 = e.clientX;
    const move = ev => { cg[k].style.width = Math.max(48, Math.round(w0 + ev.clientX - x0)) + 'px'; table.style.width = total() + 'px'; };
    const up = () => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      const nw = {}; colKeys.forEach((key, j) => { nw[key] = Math.round(parseFloat(cg[j].style.width)); });
      try { localStorage.setItem(wk, JSON.stringify(nw)); } catch { /* ignoré */ }
      setTimeout(() => { delete el.dataset.rz; });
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
    if (t.matches('.dt-mrow')) el.dataset.colsOpen = '1';
    const L = ordered.map(([c]) => c.label), at = L.indexOf(lab(t)), was = L.indexOf(from);
    L.splice(was, 1); L.splice(L.indexOf(lab(t)) + (was < at ? 1 : 0), 0, from); saveOrder(L);
  };
  el.oninput = e => {
    const r = e.target.closest('[data-dtr]');
    if (r) { const i = r.dataset.dtr, [a, b] = [...el.querySelectorAll(`[data-dtr="${i}"]`)].map(x => x.value.replace(/[^\d.,]/g, '')); st.f[i] = a || b ? `${a}-${b}` : ''; }
    const f = r || e.target.closest('[data-dtf]'); if (!f) return;
    if (!r) st.f[f.dataset.dtf] = f.value;
    el.querySelector('tbody').innerHTML = body(); // on garde le champ et le curseur en place
    const cn = el.querySelector('.dt-n'); if (cn) cn.textContent = countText();
    if (sel) syncAll();
    const c = el.querySelector('.dt-f td.a'); const n = Object.values(st.f).filter(Boolean).length;
    if (c) c.innerHTML = n ? '<button type="button" class="sm ghost" data-dtclear>Effacer les filtres</button>' : '';
  };
}
