// Tableaux triables et filtrables par colonne.
// Un clic sur l'en-tête trie (croissant, puis décroissant) ; la ligne sous l'en-tête filtre chaque colonne.
// Pour une colonne numérique, le filtre accepte aussi « >3 », « <=2 » ou « =0 ».

const fold = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const STATE = new Map();

/** Vrai si la valeur `v` passe le filtre `f` (texte, ou comparaison pour un nombre). */
export function matchFilter(v, f, numeric = false) {
  f = String(f || '').trim(); if (!f) return true;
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
export function applyTable(cols, rows, st) {
  let out = rows.filter(r => cols.every((c, i) => c.nofilter || matchFilter((c.text || c.get)(r), st.f[i], c.num)));
  if (st.sort) { const c = cols[st.sort.i], d = st.sort.dir; out = out.map((r, k) => [r, k]).sort((x, y) => compare(c.get(x[0]), c.get(y[0])) * d || x[1] - y[1]).map(x => x[0]); }
  return out;
}

/**
 * Affiche un tableau dans `el`.
 * cols : [{ label, get(row) (valeur de tri), text(row) (texte filtré, par défaut get), html(row), cls, num, nosort, nofilter }]
 * opts : { key, empty, actions(row) (html de la dernière colonne), sort: { i, dir } par défaut }
 */
export function dataTable(el, cols, rows, opts) {
  if (!STATE.has(opts.key)) STATE.set(opts.key, { sort: opts.sort || null, f: {} });
  const st = STATE.get(opts.key);
  if (!rows.length) { el.innerHTML = `<div class="empty">${opts.empty}</div>`; return; }
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const arrow = i => (st.sort?.i === i ? (st.sort.dir > 0 ? ' ▲' : ' ▼') : '');
  const aria = i => (st.sort?.i === i ? (st.sort.dir > 0 ? 'ascending' : 'descending') : 'none');
  const body = () => {
    const shown = applyTable(cols, rows, st);
    return shown.length ? shown.map(r => `<tr>${cols.map(c => `<td class="${c.cls || ''}" data-l="${esc(c.label)}">${c.html ? c.html(r) : esc(c.get(r))}</td>`).join('')}${opts.actions ? `<td class="a">${opts.actions(r)}</td>` : ''}</tr>`).join('')
      : `<tr><td colspan="${cols.length + (opts.actions ? 1 : 0)}" class="note dt-none">Aucune ligne ne correspond aux filtres.</td></tr>`;
  };
  const nf = Object.values(st.f).filter(Boolean).length;
  el.innerHTML = `<table class="stack dt"><thead><tr class="dt-h">${cols.map((c, i) => `<th class="${c.cls || ''}" aria-sort="${aria(i)}">${c.nosort ? esc(c.label) : `<button type="button" class="dt-sort" data-dts="${i}">${esc(c.label)}${arrow(i)}</button>`}</th>`).join('')}${opts.actions ? '<th></th>' : ''}</tr>
    <tr class="dt-f">${cols.map((c, i) => `<td class="${c.cls || ''}">${c.nofilter ? '' : `<input data-dtf="${i}" value="${esc(st.f[i] || '')}" placeholder="${esc(c.label)}${c.num ? ' (>2, =0…)' : '…'}" aria-label="Filtrer ${esc(c.label)}" title="Filtrer la colonne ${esc(c.label)}">`}</td>`).join('')}${opts.actions ? `<td class="a">${nf ? '<button type="button" class="sm ghost" data-dtclear>Effacer les filtres</button>' : ''}</td>` : ''}</tr></thead><tbody>${body()}</tbody></table>`;
  const redraw = () => dataTable(el, cols, rows, opts);
  el.onclick = e => {
    const s = e.target.closest('[data-dts]');
    if (s) { const i = +s.dataset.dts; st.sort = st.sort?.i === i ? (st.sort.dir > 0 ? { i, dir: -1 } : null) : { i, dir: 1 }; redraw(); el.querySelector(`[data-dts="${i}"]`)?.focus(); }
    if (e.target.closest('[data-dtclear]')) { st.f = {}; redraw(); }
  };
  el.oninput = e => {
    const f = e.target.closest('[data-dtf]'); if (!f) return;
    st.f[f.dataset.dtf] = f.value;
    el.querySelector('tbody').innerHTML = body(); // on garde le champ et le curseur en place
    const c = el.querySelector('.dt-f td.a'); const n = Object.values(st.f).filter(Boolean).length;
    if (c) c.innerHTML = n ? '<button type="button" class="sm ghost" data-dtclear>Effacer les filtres</button>' : '';
  };
}
