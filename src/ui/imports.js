// Import de contacts (CSV, vCard) et GEDCOM, avec aperçu.
import { uid, normPerson, normDates, normBirth, nameKey, firstName } from '../model.js';
import { parseContacts } from '../contacts.js';
import { normReseaux } from '../social.js';
import { normAddress } from '../geo.js';
import { casedNames } from '../quality.js';
import { parseGedcom } from '../gedcom.js';
import { commit } from '../main.js';
import { $, D, F, alertBox, avatar, checked, circleOptions, esc, fm, modal, plural } from './core.js';
import { addLink } from './fiche.js';
import { alertMsg } from './donnees.js';
import { PALETTE, birthField, linkMarriages, toPhoto } from './formulaires.js';

/* ---------- import de contacts ---------- */
async function readText(file) {
  const buf = await file.arrayBuffer();
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('windows-1252').decode(buf); }
}
/* ---------- import GEDCOM ---------- */
$('#gfile').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  let g; try { g = parseGedcom(await f.text()); } catch { alertMsg('Ce fichier n\'est pas un GEDCOM lisible.'); return; }
  if (!g.personnes.length) { alertMsg('Aucune personne trouvée dans ce fichier.'); return; }
  // Une personne déjà présente (mêmes prénoms et nom, même naissance ou naissance inconnue) n'est pas recréée.
  const key = p => nameKey(`${p.prenoms} ${p.nomFamille}`);
  const found = new Map(g.personnes.map(x => [x.ref, D.personnes.find(p => !p._o && key(p) === key(x) && (!x.naissance || !p.naissance || p.naissance === x.naissance))]));
  const nNew = [...found.values()].filter(x => !x).length;
  modal(`<h3>Importer un fichier GEDCOM</h3>
    <p>${plural(g.personnes.length, 'personne', 'personnes')} dans le fichier : <b>${plural(nNew, 'nouvelle', 'nouvelles')}</b>${g.personnes.length - nNew ? `, ${plural(g.personnes.length - nNew, 'déjà présente', 'déjà présentes')} (complétée${g.personnes.length - nNew > 1 ? 's' : ''} si besoin)` : ''}.</p>
    <p>${plural(g.couples.length, 'couple', 'couples')} et ${plural(g.parents.length, 'lien parent / enfant', 'liens parent / enfant')}.</p>
    <label class="f">Ajouter les nouvelles personnes au cercle<select name="gcer"><option value="">Aucun</option>${circleOptions()}</select></label>`,
  fm2 => {
    const cer = fm2.gcer.value, ids = new Map();
    for (const x of g.personnes) {
      let p = found.get(x.ref);
      if (p) { for (const k of ['genre', 'naissance', 'deces', 'nomNaissance', 'surnom']) if (!p[k] && x[k]) p[k] = x[k]; }
      else { p = normPerson({ ...x, id: uid(), cercles: cer ? [cer] : [] }); Object.assign(p, casedNames(p)); D.personnes.push(p); }
      ids.set(x.ref, p.id);
    }
    const has = (a, b, t) => D.liens.some(l => l.type === t && ((l.a === a && l.b === b) || (t === 'conjoint' && l.a === b && l.b === a)));
    for (const c of g.couples) {
      const a = ids.get(c.a), b = ids.get(c.b); if (!has(a, b, 'conjoint')) addLink({ a, b, type: 'conjoint' });
      if (c.mariage) for (const [x, y] of [[a, b], [b, a]]) { const p = D.personnes.find(q => q.id === x); if (!(p.dates || []).some(d => d.type === 'mariage' && d.avec === y)) p.dates = normDates([...(p.dates || []), { type: 'mariage', date: c.mariage, avec: y }]); }
    }
    for (const r of g.parents) { const a = ids.get(r.parent), b = ids.get(r.enfant); if (!has(a, b, 'parent')) addLink({ a, b, type: 'parent' }); }
    commit(); setTimeout(() => modal(`<h3>Import GEDCOM terminé</h3><p>${plural(nNew, 'personne ajoutée', 'personnes ajoutées')}. Retrouvez la famille dans l'onglet <a href="#arbre">Arbre</a>.</p>`, null, 'Fermer'));
  }, 'Importer');
});
$('#cfile').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  let list;
  try { list = parseContacts(await readText(f), f.name); } catch { list = []; }
  if (!list.length) return alertBox('Aucun contact trouvé dans ce fichier. Formats acceptés : CSV avec une ligne d\'en-têtes (Google Contacts, Outlook, tableur) ou vCard .vcf.');
  importPreview(list, f.name);
});

function importPreview(list, filename) {
  // Même nom = même personne, sauf si les dates de naissance connues diffèrent (deux « Brigitte Varoquier »).
  const sameBirth = (x, y) => !x || !y || normBirth(x) === normBirth(y);
  const seen = [];
  const rows = list.map((c, i) => {
    const k = nameKey(c.nom), dup = D.personnes.find(p => nameKey(p.nom) === k && sameBirth(p.naissance, c.naissance));
    const again = seen.some(x => x.k === k && sameBirth(x.n, c.naissance)); seen.push({ k, n: c.naissance });
    return { i, c, dup, act: dup ? 'merge' : again ? 'skip' : 'new' };
  });
  const cats = [...new Set(list.flatMap(c => c.categories))];
  const Cname = new Map(D.cercles.map(c => [nameKey(c.nom), c]));
  const known = cats.filter(x => Cname.has(nameKey(x))), unknown = cats.filter(x => !Cname.has(nameKey(x)));
  const nDup = rows.filter(r => r.dup).length;
  modal(`<h3>Importer ${plural(list.length, 'contact', 'contacts')}</h3>
    <p class="note" style="margin:-6px 0 12px">${esc(filename)}${nDup ? ` · ${plural(nDup, 'personne existe', 'personnes existent')} déjà : leurs fiches seront complétées sans rien écraser.` : ''}</p>
    <div class="two"><label class="f">Ajouter tous les contacts au cercle<select name="cer"><option value="">Aucun</option>${circleOptions()}</select></label>
    <div>${cats.length ? `<p class="note" style="margin:0 0 6px">Groupes du fichier : ${cats.map(esc).join(', ')}</p>${known.length ? `<p class="note" style="margin:0 0 6px">Rattachés automatiquement aux cercles du même nom : ${known.map(esc).join(', ')}.</p>` : ''}${unknown.length ? `<label class="ck" style="font-size:14px"><input type="checkbox" name="mkc">Créer les cercles manquants (${unknown.map(esc).join(', ')})</label>` : ''}` : ''}</div></div>
    <div class="btns" style="margin:0 0 8px"><button type="button" class="sm" data-all="1">Tout cocher</button><button type="button" class="sm" data-all="0">Tout décocher</button></div>
    <div class="preview"><table><thead><tr><th></th><th>Nom</th><th>Contact</th><th>Naissance</th><th>Groupes</th><th>Action</th></tr></thead><tbody>
    ${rows.map(r => `<tr class="${r.dup ? 'dup' : ''}"><td><input type="checkbox" name="row" value="${r.i}" ${r.act !== 'skip' ? 'checked' : ''} aria-label="Importer ${esc(r.c.nom)}"></td>
      <td><div class="namecell">${avatar({ nom: r.c.nom, photo: r.c.photo, cercles: [] }, 30)}<b>${esc(r.c.nom)}</b></div></td>
      <td class="note">${[r.c.email, r.c.tel].filter(Boolean).map(esc).join('<br>')}</td>
      <td class="note">${esc(birthField(r.c.naissance))}</td>
      <td class="note">${r.c.categories.map(esc).join(', ')}</td>
      <td>${r.dup ? `<select name="act${r.i}" aria-label="Que faire de ${esc(r.c.nom)}"><option value="merge">Compléter la fiche existante</option><option value="new">Créer une nouvelle fiche</option></select>` : '<span class="note">Nouvelle fiche</span>'}</td></tr>`).join('')}
    </tbody></table></div><p class="msg" id="err"></p>`,
  async f => {
    const pick = new Set(checked('row').map(Number));
    if (!pick.size) { $('#err').textContent = 'Cochez au moins un contact.'; return false; }
    fm.querySelector('.pri').disabled = true; fm.querySelector('.pri').textContent = 'Import en cours…';
    if (f.mkc?.checked) for (const name of unknown) { const c = { id: uid(), nom: name, couleur: PALETTE[D.cercles.length % PALETTE.length] }; D.cercles.push(c); F.cer.add(c.id); Cname.set(nameKey(name), c); }
    let nNew = 0, nMerge = 0, nLinks = 0;
    const made = new Map(); // ligne du fichier → personne créée ou complétée
    for (const r of rows) {
      if (!pick.has(r.i)) continue;
      const c = r.c, act = r.dup ? f['act' + r.i].value : 'new';
      let photo = '';
      if (c.photo) try { photo = await toPhoto(c.photo); } catch { /* photo illisible : ignorée */ }
      const cer = [f.cer.value, ...c.categories.map(x => Cname.get(nameKey(x))?.id)].filter(Boolean);
      if (act === 'merge') {
        const p = r.dup;
        for (const k of ['surnom', 'nomNaissance', 'genre', 'email', 'tel', 'naissance', 'deces']) if (!p[k] && c[k]) p[k] = k === 'naissance' || k === 'deces' ? normBirth(c[k]) : c[k];
        if (!p.adresse && (c.adresse || c.ville)) Object.assign(p, normAddress(c)); // adresse du fichier seulement si la fiche n'en a pas
        for (const d of c.dates || []) if (!(p.dates || []).some(x => x.type === d.type)) p.dates = normDates([...(p.dates || []), d]);
        if (!p.photo && photo) p.photo = photo;
        if (c.reseaux?.length) p.reseaux = normReseaux([...(p.reseaux || []), ...c.reseaux]);
        if (c.note && !p.note.includes(c.note)) p.note = [p.note, c.note].filter(Boolean).join('\n');
        p.cercles = [...new Set([...p.cercles, ...cer])];
        made.set(r.i, p); nMerge++;
      } else {
        const p = normPerson({ ...c, id: uid(), photo, cercles: [...new Set(cer)] }); Object.assign(p, casedNames(p));
        D.personnes.push(p); made.set(r.i, p); nNew++;
      }
    }
    // Couples et parents indiqués dans le fichier : on cherche d'abord parmi les contacts importés, puis dans vos fiches.
    const find = name => {
      const k = nameKey(name);
      const keys = p => [p.nom, `${p.prenoms} ${p.nomFamille}`, p.nomNaissance && `${firstName(p.prenoms)} ${p.nomNaissance}`].filter(Boolean).map(nameKey);
      const hits = [...new Set([...made.values()].filter(p => keys(p).includes(k)))];
      if (hits.length === 1) return hits[0];
      const old = D.personnes.filter(p => keys(p).includes(k));
      return !hits.length && old.length === 1 ? old[0] : null;
    };
    const linked = (a, b, type) => D.liens.some(l => l.type === type && ((l.a === a && l.b === b) || (type === 'conjoint' && l.a === b && l.b === a)));
    for (const r of rows) {
      const p = made.get(r.i); if (!p) continue;
      if (r.c.conjoint) { const o = find(r.c.conjoint); if (o && o !== p) { if (!linked(p.id, o.id, 'conjoint')) { D.liens.push({ id: uid(), a: p.id, b: o.id, type: 'conjoint', libelle: '' }); nLinks++; } for (const d of p.dates || []) if ((d.type === 'mariage' || d.type === 'pacs') && !d.avec) d.avec = o.id; linkMarriages(p, null); } }
      // Beau-parent : « Autre famille » avec le libellé beau-père / belle-mère (empêche d'en faire un parent par défaut).
      for (const n of r.c.beaux || []) { const o = find(n); if (o && o !== p && !D.liens.some(l => (l.a === p.id && l.b === o.id) || (l.a === o.id && l.b === p.id))) { D.liens.push({ id: uid(), a: p.id, b: o.id, type: 'famille', libelle: o.genre === 'h' ? 'beau-père' : o.genre === 'f' ? 'belle-mère' : 'beau-parent' }); nLinks++; } }
      for (const n of r.c.parents || []) { const o = find(n); if (o && o !== p && !linked(o.id, p.id, 'parent')) { D.liens.push({ id: uid(), a: o.id, b: p.id, type: 'parent', libelle: '' }); nLinks++; } }
    }
    D.exemple = false;
    commit();
    setTimeout(() => alertBoxOk(`${plural(nNew, 'personne ajoutée', 'personnes ajoutées')}${nMerge ? `, ${plural(nMerge, 'fiche complétée', 'fiches complétées')}` : ''}${nLinks ? `, ${plural(nLinks, 'lien familial créé', 'liens familiaux créés')}` : ''}.`));
  }, 'Importer', true);
  for (const b of fm.querySelectorAll('[data-all]')) b.addEventListener('click', () => { for (const x of fm.querySelectorAll('[name=row]')) x.checked = b.dataset.all === '1'; });
}
function alertBoxOk(msg) { modal(`<h3>Import terminé</h3><p>${esc(msg)}</p>`, null); }

export { alertBoxOk };
