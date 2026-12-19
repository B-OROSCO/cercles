// Portraits d'une personne (galerie datée) et chronologies comparées par âge.
import { uid, dateLabel, DT, ET, normBirth } from '../model.js';
import { putFile, deleteFiles, fileURL, forgetURL, persist, MAX_SIZE } from '../files.js';
import { normPortraits, normPDate, pdateText, pdateField, ageAt, ageText, ageGrid, bucketText, folderImages, dateHints, fileDate, HINT_SRC } from '../portraits.js';
import { keep } from '../keep.js';
import { commit } from '../main.js';
import { $, D, avatar, dayText, esc, fm, modal, pById, plural } from './core.js';
import { toPhoto } from './formulaires.js';
import { exifDateOf } from '../exif.js';
import { openMorph } from './morph.js';

const canEdit = p => !p._o || p._w;
// Choix d'un dossier entier (Chrome, Edge, Firefox, Safari sur ordinateur ; absent sur iPhone).
const DIR_OK = typeof document !== 'undefined' && 'webkitdirectory' in document.createElement('input') && !/iPhone|iPad|Android/i.test(navigator.userAgent);

/** Réduit une image à `max` px de côté (JPEG), sans la recadrer. */
async function shrink(file, max = 1200) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    if (k === 1 && /^image\/jpe?g$/i.test(file.type) && file.size < 600_000) return file;
    const cv = document.createElement('canvas'); cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    return await new Promise(res => cv.toBlob(b => res(b || file), 'image/jpeg', 0.86));
  } finally { URL.revokeObjectURL(url); }
}
/** Remplit les vignettes [data-fid] (blob local ou serveur). */
async function hydrate(root, local = new Map()) {
  for (const a of root.querySelectorAll('[data-fid]')) {
    const id = a.dataset.fid, u = local.get(id) || await fileURL(id).catch(() => '');
    if (!u) { a.classList.add('por-miss'); a.title = 'Image absente de ce navigateur'; continue; }
    if (a.tagName === 'A') a.href = u;
    const img = a.querySelector('img') || (a.tagName === 'IMG' ? a : null); if (img) img.src = u;
  }
}

/* ---------- fiche : galerie de la personne ---------- */
function portraitsBox(p) {
  const ps = p.portraits || [];
  if (!ps.length && !canEdit(p)) return '';
  const cap = x => [p.nom, ageText(ageAt(p.naissance, x.date)), pdateText(x.date), x.legende].filter(Boolean).join(' · ');
  return `<div class="box"><h3>Portraits${ps.length ? ` (${ps.length})` : ''}</h3>
    ${ps.length ? `<div class="gallery por">${ps.map((x, i) => `<a data-fid="${esc(x.id)}" data-slide="${i}" data-cap="${esc(cap(x))}" title="${esc(cap(x))}"><img alt="${esc(cap(x))}"><span class="por-age">${esc(ageText(ageAt(p.naissance, x.date)) || pdateText(x.date) || 'non daté')}</span></a>`).join('')}</div>` : '<p class="note" style="margin-top:0">Ajoutez des photos datées de cette personne à différents âges pour les comparer avec d\'autres.</p>'}
    <div class="btns">${canEdit(p) ? `<button type="button" class="sm" data-por="edit" data-id="${esc(p.id)}">${ps.length ? 'Gérer les portraits' : 'Ajouter des portraits'}</button>` : ''}${ps.length ? `<button type="button" class="sm" data-por="ages" data-id="${esc(p.id)}">Comparer par âge</button>` : ''}${ps.length > 1 ? `<button type="button" class="sm" data-por="morph" data-id="${esc(p.id)}" title="Passer d'un portrait à l'autre en fondu déformé, du plus ancien au plus récent">Morphing</button>` : ''}</div></div>`;
}

/* ---------- fenêtre : ajouter, dater, retirer ---------- */
function formPortraits(p, back = false) {
  if (!canEdit(p)) return;
  const list = (p.portraits || []).map(x => ({ ...x, date: pdateField(x.date) })), added = new Map(), urls = new Map(), removed = new Set();
  let photo = null; // nouvelle photo de profil (data URL), si choisie
  const born = normBirth(p.naissance) && !normBirth(p.naissance).startsWith('--');
  modal(`<h3>Portraits de ${esc(p.nom)}</h3>
    <p class="note" style="margin-top:0">${born ? `Né${p.genre === 'f' ? 'e' : p.genre === 'h' ? '' : '·e'} le ${esc(dayText(p.naissance))}. L'âge de chaque portrait se calcule d'après sa date.` : 'Ajoutez la date de naissance dans la fiche pour connaître l\'âge sur chaque portrait.'} Une année seule suffit (« 1987 »), ou « 06/1987 », ou « 12/06/1987 ».</p>
    <div id="porex"></div><div id="porl" class="porl"></div>
    <div class="pfold" id="pfold" hidden></div>
    <label class="dropzone" id="pdrop">Ajouter des portraits<span class="note">ou glissez les images ici · elles sont réduites à 1200 px · une date est proposée d'après la prise de vue, le nom ou la date du fichier</span><input type="file" id="pin" accept="image/*" multiple hidden></label>
    ${DIR_OK ? `<div class="btns pfbtn"><button type="button" class="sm" id="pdirb">📁 Choisir dans un dossier de l'ordinateur…</button><input type="file" id="pdir" webkitdirectory multiple hidden><span class="note">Les images du dossier s'affichent en vignettes : cochez celles à importer.</span></div>` : ''}
    <p class="msg" id="err"></p>`,
  async () => {
    const out = [];
    for (const r of fm.querySelectorAll('[data-prow]')) {
      const x = list.find(y => y.id === r.dataset.prow); if (!x) continue;
      const raw = r.querySelector('[data-pd]').value.trim(), d = normPDate(raw);
      if (raw && !d) { $('#err').textContent = `Date non reconnue : « ${raw} ». Écrivez par exemple 1987, 06/1987 ou 12/06/1987.`; r.querySelector('[data-pd]').focus(); return false; }
      out.push({ ...x, date: d, legende: r.querySelector('[data-pl]').value });
    }
    try {
      for (const [id, blob] of added) if (out.some(x => x.id === id)) await putFile(id, blob, p._o);
      if (removed.size) await deleteFiles([...removed]);
    } catch { $('#err').textContent = 'Les images n\'ont pas pu être enregistrées : l\'espace est peut-être plein.'; return false; }
    for (const id of removed) forgetURL(id);
    for (const u of urls.values()) URL.revokeObjectURL(u);
    if (added.size) persist();
    p.portraits = normPortraits(out);
    if (photo) p.photo = photo;
    commit();
    if (back) setTimeout(() => openAges());
  }, 'Enregistrer', true);

  const draw = () => {
    const el = $('#porl');
    el.innerHTML = list.length ? list.map(x => {
      const a = ageAt(p.naissance, normPDate(x.date));
      return `<div class="porw" data-prow="${esc(x.id)}"><a data-fid="${esc(x.id)}" class="porth" target="_blank" rel="noopener"><img alt=""></a>
        <div class="porf"><label class="f">Date<input data-pd value="${esc(x.date)}" placeholder="1987, 06/1987, 12/06/1987" inputmode="numeric" autocomplete="off"></label>
        <label class="f">Légende<input data-pl value="${esc(x.legende)}" placeholder="Lieu, circonstance…"></label>
        <p class="note pora">${a ? `Âge : ${esc(ageText(a))}` : x.date ? (born ? 'Avant la naissance ?' : '') : '<b>À dater</b>'}</p>
        ${exifHint(x)}
        <div class="btns" style="margin:0"><button type="button" class="sm ghost" data-pprof="${esc(x.id)}">Photo de profil</button><button type="button" class="sm ghost danger" data-prm="${esc(x.id)}">Retirer</button></div></div></div>`;
    }).join('') : '<p class="empty">Aucun portrait pour l\'instant.</p>';
    hydrate(el, urls);
    drawBulk();
    lookExif();
  };
  // Dates proposées (prise de vue EXIF, date écrite dans le nom du fichier, date du fichier), jamais imposées :
  // une photo ancienne numérisée porte la date du scan.
  const others = x => dateHints(x, p.naissance).hints.filter(h => h.date !== normPDate(x.date));
  const best = x => { const b = dateHints(x, p.naissance).best; return b && b.date !== normPDate(x.date) ? b : null; };
  function exifHint(x) {
    const hs = others(x); if (!hs.length) return '';
    return `<div class="note porex">${hs.map(h => {
      const a = ageAt(p.naissance, h.date), [ic, lab] = HINT_SRC[h.src];
      return `<span class="porh"><span aria-hidden="true">${ic}</span> ${lab} : <b>${esc(pdateText(h.date))}</b>${a ? ` (${esc(ageText(a))})` : h.before ? ' · avant la naissance' + (h.src === 'nom' ? '' : ' : sans doute une numérisation') : ''} <button type="button" class="sm ghost" data-pex="${esc(x.id)}" data-pexd="${esc(h.date)}" aria-label="${esc(`${x.date ? 'Remplacer par' : 'Utiliser'} ${pdateText(h.date)} (${lab.toLowerCase()})`)}">${x.date ? 'Remplacer' : 'Utiliser'}</button></span>`;
    }).join('')}</div>`;
  }
  function drawBulk() {
    const n = list.filter(x => best(x) && !normPDate(x.date)).length;
    $('#porex').innerHTML = n > 1 ? `<p class="note porex">${plural(n, 'portrait non daté a', 'portraits non datés ont')} une date proposée (prise de vue, nom ou date du fichier). <button type="button" class="sm" data-pexall>Utiliser ces dates</button></p>` : '';
  }
  // Portraits déjà enregistrés : on relit leur image une fois (les grandes photos réduites ont perdu leurs métadonnées).
  const looked = new Set();
  async function lookExif() {
    for (const x of list) {
      if (x.exif || looked.has(x.id) || added.has(x.id)) continue;
      looked.add(x.id);
      const u = await fileURL(x.id).catch(() => ''); if (!u) continue;
      const d = await fetch(u).then(r => r.blob()).then(exifDateOf).catch(() => '');
      if (d && list.includes(x)) { x.exif = d; sync(); draw(); return; }
    }
  }
  const useDate = (x, d) => { x.date = pdateField(d); };
  // Les dates et légendes saisies restent dans `list` quand on redessine.
  const sync = () => { for (const r of fm.querySelectorAll('[data-prow]')) { const x = list.find(y => y.id === r.dataset.prow); if (x) { x.date = r.querySelector('[data-pd]').value; x.legende = r.querySelector('[data-pl]').value; } } };
  const add = async (files, step) => {
    sync();
    let k = 0;
    for (const f of files) {
      step?.(++k, files.length);
      if (!/^image\//.test(f.type)) continue;
      if (f.size > MAX_SIZE) { $('#err').textContent = `${f.name} : trop volumineux (25 Mo maximum).`; continue; }
      try {
        const exif = await exifDateOf(f), fdate = fileDate(f.lastModified), blob = await shrink(f), id = uid();
        added.set(id, blob); urls.set(id, URL.createObjectURL(blob));
        list.push({ id, date: '', legende: '', nom: f.name.replace(/\.[^.]+$/, '') + '.jpg', type: blob.type || 'image/jpeg', taille: blob.size, ...(exif ? { exif } : {}), ...(fdate ? { fdate } : {}) });
      } catch { $('#err').textContent = `${f.name} n'a pas pu être lue.`; }
    }
    draw();
    fm.querySelector('[data-prow]:last-of-type [data-pd]')?.focus();
  };
  $('#porex').addEventListener('click', e => {
    if (!e.target.closest('[data-pexall]')) return;
    sync(); for (const x of list) if (!normPDate(x.date) && best(x)) useDate(x, best(x).date);
    draw(); fm.querySelector('[data-pd]')?.focus();
  });
  $('#pin').addEventListener('change', e => { add([...e.target.files]); e.target.value = ''; });
  if (DIR_OK) folderPicker(p, () => { sync(); return list.map(x => x.nom); }, add);
  const dz = $('#pdrop');
  dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('over'); });
  dz.addEventListener('dragleave', () => dz.classList.remove('over'));
  dz.addEventListener('drop', e => { e.preventDefault(); dz.classList.remove('over'); add([...e.dataTransfer.files]); });
  $('#porl').addEventListener('input', e => {
    const r = e.target.closest('[data-prow]'); if (!r || !e.target.matches('[data-pd]')) return;
    const v = e.target.value.trim(), d = normPDate(v), a = ageAt(p.naissance, d);
    r.querySelector('.pora').innerHTML = a ? `Âge : ${esc(ageText(a))}` : !v ? '<b>À dater</b>' : !d ? 'Date non reconnue' : born ? 'Avant la naissance ?' : '';
  });
  $('#porl').addEventListener('click', async e => {
    const rm = e.target.closest('[data-prm]'), pr = e.target.closest('[data-pprof]'), ex = e.target.closest('[data-pex]');
    if (ex) { sync(); const x = list.find(y => y.id === ex.dataset.pex); if (x) useDate(x, ex.dataset.pexd); draw(); fm.querySelector(`[data-prow="${CSS.escape(ex.dataset.pex)}"] [data-pd]`)?.focus(); return; }
    if (rm) {
      sync(); const id = rm.dataset.prm, i = list.findIndex(x => x.id === id); if (i < 0) return;
      list.splice(i, 1);
      if (added.has(id)) { added.delete(id); URL.revokeObjectURL(urls.get(id)); urls.delete(id); } else removed.add(id);
      draw();
    }
    if (pr) {
      const img = pr.closest('[data-prow]').querySelector('img');
      if (!img?.src) return;
      try { photo = await toPhoto(img.src); for (const b of fm.querySelectorAll('[data-pprof]')) b.textContent = 'Photo de profil'; pr.textContent = '✓ Photo de profil'; $('#err').textContent = ''; } catch { $('#err').textContent = 'Cette image n\'a pas pu servir de photo de profil.'; }
    }
  });
  draw();
}

/* ---------- choix des portraits dans un dossier de l'ordinateur ---------- */
// Les vignettes sont les images d'origine (chargées à l'affichage seulement) ; rien n'est importé
// avant « Importer la sélection ». Shift+clic coche ou décoche toute une plage.
function folderPicker(p, names, add) {
  const box = $('#pfold'), inp = $('#pdir');
  let items = [], urls = [], run = 0, last = -1, q = '', hideKnown = false, folder = '';
  const close = () => { run++; for (const u of urls) URL.revokeObjectURL(u); urls = []; items = []; box.hidden = true; box.innerHTML = ''; };
  const shown = () => items.filter(x => (!hideKnown || !x.known) && (!q || x.path.toLowerCase().includes(q)));
  const count = () => {
    const n = items.filter(x => x.on).length, go = box.querySelector('[data-pfgo]');
    if (go) { go.disabled = !n; go.textContent = n ? `Importer ${plural(n, 'portrait', 'portraits')}` : 'Cochez des vignettes'; }
    const c = box.querySelector('.pfcount'); if (c) c.textContent = `${n} / ${items.length} cochée${n > 1 ? 's' : ''}`;
  };
  // Vignette : la date la plus sûre parmi prise de vue, nom et date du fichier.
  const bestOf = x => dateHints({ exif: x.exif, nom: x.name, fdate: fileDate(x.f.lastModified) }, p.naissance).best;
  const dateOf = x => { const b = bestOf(x); if (!b) return ''; const a = ageAt(p.naissance, b.date); return `${HINT_SRC[b.src][0]} ${pdateText(b.date)}${a ? ` · ${ageText(a)}` : ''}`; };
  const srcOf = x => HINT_SRC[bestOf(x)?.src]?.[1] || '';
  // Affichage par pages (un dossier peut contenir des milliers de photos) ; la position de défilement est gardée.
  const PAGE = 120;
  let lim = PAGE;
  const grid = (keepScroll = true) => {
    const g = box.querySelector('.pfgrid'), v = shown(), top = keepScroll ? g.scrollTop : 0, vis = v.slice(0, lim);
    let dir = null;
    g.innerHTML = vis.length ? vis.map(x => {
      const i = items.indexOf(x), h = x.dir !== dir && items.some(y => y.dir) ? `<p class="pfdir">${esc(x.dir || '(dossier principal)')}</p>` : '';
      dir = x.dir;
      return `${h}<label class="pft${x.on ? ' on' : ''}${x.known ? ' known' : ''}" title="${esc(x.path)}"><input type="checkbox" data-pfi="${i}" ${x.on ? 'checked' : ''}><span class="pfim"><img loading="lazy" decoding="async" alt="" src="${x.url}"></span><span class="pfn">${esc(x.name)}</span><span class="pfd" title="${esc(srcOf(x))}">${esc(dateOf(x))}</span>${x.known ? '<span class="pfk">déjà importé</span>' : ''}</label>`;
    }).join('') + (v.length > lim ? `<p class="pfmore"><button type="button" class="sm" data-pfmore>Afficher ${Math.min(PAGE, v.length - lim)} images de plus (${v.length - lim} restantes)</button></p>` : '') : '<p class="empty">Aucune image ne correspond.</p>';
    g.scrollTop = top;
    count();
    readDates(vis);
  };
  // Dates de prise de vue des vignettes affichées, lues une à une en arrière-plan.
  let reading = false;
  async function readDates(vis) {
    if (reading) return; reading = true;
    const r = run;
    try {
      for (let x; (x = vis.find(y => !y.read));) {
        x.read = true;
        x.exif = await exifDateOf(x.f).catch(() => '');
        if (r !== run) return;
        const d = box.querySelector(`[data-pfi="${items.indexOf(x)}"]`)?.closest('.pft')?.querySelector('.pfd'); if (d) { d.textContent = dateOf(x); d.title = srcOf(x); }
      }
    } finally { reading = false; }
    if (r === run) { const v = shown().slice(0, lim); if (v.some(y => !y.read)) readDates(v); }
  }
  const open = files => {
    close();
    folder = (files[0]?.webkitRelativePath || '').split('/')[0];
    items = folderImages(files, names()).map(x => ({ ...x, on: false }));
    if (!items.length) { $('#err').textContent = `Aucune image dans le dossier « ${folder} ».`; return; }
    $('#err').textContent = '';
    for (const x of items) { x.url = URL.createObjectURL(x.f); urls.push(x.url); }
    const known = items.filter(x => x.known).length;
    q = ''; last = -1; hideKnown = false; lim = PAGE;
    box.hidden = false;
    box.innerHTML = `<div class="pfhead"><h4>📁 ${esc(folder)} <span class="note">${plural(items.length, 'image', 'images')}${known ? ` · ${known} déjà importée${known > 1 ? 's' : ''}` : ''}</span></h4>
      <button type="button" class="sm ghost" data-pfx aria-label="Fermer le dossier" title="Fermer le dossier">✕</button></div>
      <div class="pftools"><input type="search" data-pfq placeholder="Filtrer par nom ou sous-dossier" aria-label="Filtrer les images par nom">
      ${known ? '<label class="ck"><input type="checkbox" data-pfhk>Masquer les déjà importées</label>' : ''}
      <button type="button" class="sm ghost" data-pfall>Tout cocher${known ? ' sauf les déjà importées' : ''}</button><button type="button" class="sm ghost" data-pfnone>Tout décocher</button></div>
      <div class="pfgrid" role="group" aria-label="Images du dossier ${esc(folder)}"></div>
      <div class="pffoot"><span class="note pfcount"></span><span class="note pfst" aria-live="polite"></span><button type="button" class="sm pri" data-pfgo disabled></button></div>`;
    grid(false);
    box.querySelector('[data-pfq]').focus();
  };
  $('#pdirb').addEventListener('click', () => inp.click());
  inp.addEventListener('change', e => { open([...e.target.files]); e.target.value = ''; });
  box.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('[data-pfq]')) e.preventDefault(); });
  box.addEventListener('input', e => { if (e.target.matches('[data-pfq]')) { q = e.target.value.trim().toLowerCase(); lim = PAGE; grid(false); } });
  box.addEventListener('click', e => {
    const c = e.target.closest('[data-pfi]');
    if (c) {
      const i = +c.dataset.pfi, on = c.checked;
      if (e.shiftKey && last >= 0) { const v = shown(), a = v.indexOf(items[last]), b = v.indexOf(items[i]); if (a >= 0 && b >= 0) for (const x of v.slice(Math.min(a, b), Math.max(a, b) + 1)) x.on = on; }
      items[i].on = on; last = i;
      for (const el of box.querySelectorAll('[data-pfi]')) { const x = items[+el.dataset.pfi]; el.checked = x.on; el.closest('.pft').classList.toggle('on', x.on); }
      count(); return;
    }
    if (e.target.closest('[data-pfx]')) { close(); $('#pdirb')?.focus(); return; }
    // « Tout cocher » laisse de côté les images déjà importées (on les coche une à une si on veut un doublon).
    if (e.target.closest('[data-pfall]')) { for (const x of shown()) if (!x.known) x.on = true; grid(); return; }
    if (e.target.closest('[data-pfnone]')) { for (const x of shown()) x.on = false; grid(); return; }
    if (e.target.closest('[data-pfmore]')) { lim += PAGE; grid(); return; }
  });
  box.addEventListener('change', e => { if (e.target.matches('[data-pfhk]')) { hideKnown = e.target.checked; lim = PAGE; grid(false); } });
  box.addEventListener('click', async e => {
    const go = e.target.closest('[data-pfgo]'); if (!go) return;
    const pick = items.filter(x => x.on).map(x => x.f); if (!pick.length) return;
    go.disabled = true; for (const b of box.querySelectorAll('button,input')) b.disabled = true;
    const st = box.querySelector('.pfst');
    await add(pick, (k, n) => { st.textContent = `Import ${k} / ${n}…`; });
    close();
  });
}

/* ---------- chronologies comparées par âge ---------- */
const AG = keep('portraits-ages', { ids: [], step: 5, ev: true, all: true });
const STEPS = [[1, '1 an'], [2, '2 ans'], [5, '5 ans'], [10, '10 ans']];

/** Évènements et dates d'une personne, pour les placer à leur âge. */
function lifeEvents(p) {
  const out = [];
  for (const e of D.evenements) if (e.date && e.participants.includes(p.id)) out.push({ date: e.date, titre: e.titre, icon: ET.get(e.type)?.icone || '📌' });
  for (const d of p.dates || []) if (!d.date.startsWith('--')) out.push({ date: d.date, titre: dateLabel(d), icon: DT.get(d.type)?.icon || '📌' });
  if (p.deces && !normBirth(p.deces).startsWith('--')) out.push({ date: normBirth(p.deces), titre: 'Décès', icon: '†' });
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
/** Ouvre la comparaison ; `ids` ajoute ces personnes à celles déjà choisies (ou les remplace si `only`). */
function openAges(ids = [], only = false) {
  if (only) AG.ids = [...ids]; else for (const id of ids) if (!AG.ids.includes(id)) AG.ids.push(id);
  modal('<div id="agbox"></div>', null, 'Fermer', true);
  fm.classList.add('agefull');
  fm.setAttribute('aria-label', 'Chronologies comparées par âge');
  drawAges();
}
function drawAges() {
  const box = $('#agbox'); if (!box) return;
  const Pm = pById();
  AG.ids = AG.ids.filter(id => Pm.has(id));
  const people = AG.ids.map(id => Pm.get(id));
  const withPor = D.personnes.filter(p => (p.portraits || []).length).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  const others = [...D.personnes].filter(p => !AG.ids.includes(p.id)).sort((a, b) => ((b.portraits || []).length > 0) - ((a.portraits || []).length > 0) || a.nom.localeCompare(b.nom, 'fr'));
  const G = ageGrid(people.map(p => ({ ...p, evts: lifeEvents(p) })), { step: AG.step, events: AG.ev, all: AG.all });
  const yearOf = p => +normBirth(p.naissance).slice(0, 4);
  let slide = 0;
  const cell = (r, b) => {
    const c = r.cells.get(b), p = r.p, y = r.noBirth ? '' : `${yearOf(p) + b}${AG.step > 1 ? `–${yearOf(p) + b + AG.step - 1}` : ''}`;
    if (!c) return `<td class="ag-c ag-e"${y ? ` title="${esc(p.nom)} · ${y}"` : ''}></td>`;
    const ph = c.ph.map(x => { const cap = [p.nom, ageText(x.a), pdateText(x.date), x.legende].filter(Boolean).join(' · '); return `<a data-fid="${esc(x.id)}" data-slide="${slide++}" data-cap="${esc(cap)}" title="${esc(cap)}"><img alt="${esc(cap)}"><span class="por-age">${esc(ageText(x.a))}</span></a>`; }).join('');
    const ev = c.ev.map(x => `<li title="${esc(`${x.titre} · ${pdateText(x.date)} · ${ageText(x.a)}`)}"><span aria-hidden="true">${esc(x.icon)}</span> ${esc(x.titre)} <small>${esc(pdateText(x.date).slice(-4))}</small></li>`).join('');
    return `<td class="ag-c"${y ? ` title="${esc(p.nom)} · ${y}"` : ''}>${ph ? `<div class="ag-ph">${ph}</div>` : ''}${ev ? `<ul class="ag-ev">${ev}</ul>` : ''}</td>`;
  };
  box.innerHTML = `<div class="ag-head"><h3>Chronologies comparées par âge</h3>
      <div class="ag-tools"><span class="note">Tranches</span><div class="seg" role="group" aria-label="Largeur des tranches d'âge">${STEPS.map(([v, l]) => `<button type="button" data-agstep="${v}" aria-pressed="${AG.step === v}">${l}</button>`).join('')}</div>
      <label class="ck"><input type="checkbox" data-agev ${AG.ev ? 'checked' : ''}>Évènements et dates</label>
      <label class="ck"><input type="checkbox" data-agall ${AG.all ? 'checked' : ''}>Âges sans rien</label></div></div>
    <div class="ag-who">${people.map(p => `<span class="chip">${avatar(p, 22)}${esc(p.nom)}<button type="button" class="sm ghost" data-agx="${esc(p.id)}" aria-label="Retirer ${esc(p.nom)}" title="Retirer">✕</button></span>`).join('')}
      <select data-agadd aria-label="Ajouter une personne"><option value="">＋ Ajouter une personne…</option>${others.map(p => `<option value="${esc(p.id)}">${esc(p.nom)}${(p.portraits || []).length ? ` (${plural(p.portraits.length, 'portrait', 'portraits')})` : ''}</option>`).join('')}</select>
      ${withPor.some(p => !AG.ids.includes(p.id)) ? `<button type="button" class="sm" data-agporall>Toutes celles qui ont des portraits (${withPor.length})</button>` : ''}${people.length ? '<button type="button" class="sm ghost" data-agnone>Vider</button>' : ''}</div>
    ${!people.length ? '<p class="empty">Choisissez au moins une personne. Les portraits se rangent alors dans la colonne de l\'âge qu\'elle avait, pour comparer les vies d\'une personne à l\'autre au même âge.</p>'
    : !G.cols.length ? '<p class="empty">Rien à placer : il faut une date de naissance et des portraits (ou des évènements) datés.</p>'
    : `<div class="box ag-scroll"><table class="agegrid"><thead><tr><th class="ag-p" scope="col">Personne</th>${G.cols.map(b => `<th scope="col">${esc(bucketText(b, AG.step))}</th>`).join('')}</tr></thead>
      <tbody>${G.rows.map(r => `<tr><th class="ag-p" scope="row"><button type="button" class="link" data-act="show" data-id="${esc(r.p.id)}">${avatar(r.p, 32)}<span>${esc(r.p.nom)}</span></button><small>${r.noBirth ? 'naissance inconnue' : `née ${esc(dayText(r.p.naissance))}`.replace(/^née/, r.p.genre === 'f' ? 'née' : r.p.genre === 'h' ? 'né' : 'né·e')}${r.undated ? ` · ${plural(r.undated, 'portrait', 'portraits')} sans âge` : ''}</small>${canEdit(r.p) ? `<button type="button" class="sm ghost" data-por="edit" data-id="${esc(r.p.id)}">Portraits</button>` : ''}</th>${G.cols.map(b => cell(r, b)).join('')}</tr>`).join('')}</tbody></table></div>`}`;
  hydrate(box);
}
// Réglages et choix des personnes dans la comparaison.
document.addEventListener('click', e => {
  const t = e.target;
  const por = t.closest('[data-por]');
  if (por && !por.dataset.id) { openAges(); return; }
  if (por) { const p = D.personnes.find(x => x.id === por.dataset.id); if (!p) return; if (por.dataset.por === 'edit') formPortraits(p, !!$('#agbox')); else if (por.dataset.por === 'morph') openMorph(p); else openAges([p.id]); return; }
  if (!$('#agbox')?.contains(t)) return;
  const s = t.closest('[data-agstep]'), x = t.closest('[data-agx]');
  if (s) { AG.step = +s.dataset.agstep; drawAges(); $(`[data-agstep="${AG.step}"]`)?.focus(); }
  else if (x) { AG.ids = AG.ids.filter(id => id !== x.dataset.agx); drawAges(); $('[data-agadd]')?.focus(); }
  else if (t.closest('[data-agporall]')) { for (const p of D.personnes) if ((p.portraits || []).length && !AG.ids.includes(p.id)) AG.ids.push(p.id); drawAges(); }
  else if (t.closest('[data-agnone]')) { AG.ids = []; drawAges(); }
});
document.addEventListener('change', e => {
  if (!$('#agbox')?.contains(e.target)) return;
  if (e.target.matches('[data-agadd]') && e.target.value) { AG.ids.push(e.target.value); drawAges(); $('[data-agadd]')?.focus(); }
  if (e.target.matches('[data-agev]')) { AG.ev = e.target.checked; drawAges(); $('[data-agev]')?.focus(); }
  if (e.target.matches('[data-agall]')) { AG.all = e.target.checked; drawAges(); $('[data-agall]')?.focus(); }
});

export { drawAges, formPortraits, openAges, portraitsBox };
