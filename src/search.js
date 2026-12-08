// Recherche globale (Ctrl+K ou ⌕ dans le bandeau) : personnes, évènements et cercles, depuis n'importe quel onglet.
const fold = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * ctx : { getD, esc, searchText(p), fdate(iso), act(action, id) (lance une action data-act) }
 * Pure côté résultats : `searchAll(D, q, searchText)` est testable sans DOM.
 */
export function searchAll(D, q, searchText = p => p.nom) {
  const words = fold(q).split(/\s+/).filter(Boolean); if (!words.length) return [];
  const hit = t => { const f = fold(t); return words.every(w => f.includes(w)); };
  const score = t => (fold(t).startsWith(words[0]) ? 0 : 1);
  const out = [
    ...D.personnes.filter(p => hit(searchText(p) + ' ' + [p.email, p.tel, p.ville].join(' '))).map(p => ({ k: 'p', id: p.id, t: p.nom, s: score(p.nom) })),
    ...D.evenements.filter(e => hit(`${e.titre} ${e.lieu || ''} ${e.date}`)).map(e => ({ k: 'e', id: e.id, t: e.titre, d: e.date, s: score(e.titre) + .5 })),
    ...D.cercles.filter(c => hit(c.nom)).map(c => ({ k: 'c', id: c.id, t: c.nom, s: score(c.nom) + .2 })),
  ];
  return out.sort((a, b) => a.s - b.s || a.t.localeCompare(b.t, 'fr')).slice(0, 30);
}

export function initSearch(ctx) {
  const { esc } = ctx;
  const box = document.createElement('div');
  box.id = 'ks'; box.hidden = true;
  box.innerHTML = '<div class="ks-in" role="dialog" aria-label="Rechercher partout"><input id="ks-q" type="search" placeholder="Personne, évènement, cercle…" aria-label="Rechercher partout" autocomplete="off"><ul id="ks-l" role="listbox"></ul><p class="note ks-h">↑ ↓ pour choisir, Entrée pour ouvrir, Échap pour fermer</p></div>';
  document.body.append(box);
  const q = box.querySelector('#ks-q'), ul = box.querySelector('#ks-l');
  let res = [], cur = 0, back = null;
  const KIND = { p: 'Personne', e: 'Évènement', c: 'Cercle' };
  const draw = () => {
    res = searchAll(ctx.getD(), q.value, ctx.searchText); cur = Math.min(cur, Math.max(0, res.length - 1));
    ul.innerHTML = res.length ? res.map((r, i) => `<li role="option" data-ki="${i}" aria-selected="${i === cur}"><span class="ks-k ks-${r.k}">${KIND[r.k]}</span><b>${esc(r.t)}</b>${r.d ? `<small>${esc(ctx.fdate(r.d))}</small>` : ''}</li>`).join('')
      : q.value.trim() ? '<li class="note ks-none">Aucun résultat.</li>' : '';
    ul.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  };
  const open = () => { back = document.activeElement; box.hidden = false; q.value = ''; cur = 0; draw(); q.focus(); };
  const close = () => { box.hidden = true; back?.focus?.(); };
  const go = r => { if (!r) return; close(); ctx.act({ p: 'show', e: 'oe', c: 'cmembers' }[r.k], r.id); };
  q.addEventListener('input', () => { cur = 0; draw(); });
  q.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); cur = Math.min(res.length - 1, cur + 1); draw(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); cur = Math.max(0, cur - 1); draw(); }
    else if (e.key === 'Enter') { e.preventDefault(); go(res[cur]); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
  });
  ul.addEventListener('click', e => { const li = e.target.closest('[data-ki]'); if (li) go(res[+li.dataset.ki]); });
  box.addEventListener('pointerdown', e => { if (e.target === box) close(); });
  document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); box.hidden ? open() : close(); } });
  document.getElementById('k-open')?.addEventListener('click', open);
}
