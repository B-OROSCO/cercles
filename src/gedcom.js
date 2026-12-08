// Échange avec les logiciels de généalogie (Geneanet, Heredis, Gramps…) au format GEDCOM 5.5.1.
// Fonctions pures, sans DOM : export des personnes et des liens familiaux, lecture d'un fichier GEDCOM.

const MOIS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const FR_MOIS = { JANV: 1, FEVR: 2, MARS: 3, AVRI: 4, MAI: 5, JUIN: 6, JUIL: 7, AOUT: 8, SEPT: 9, OCTO: 10, NOVE: 11, DECE: 12 };

/** Date de l'application (« 1961-02-11 » ou « --02-11 ») en date GEDCOM (« 11 FEB 1961 », « 11 FEB »). */
export function toGedDate(s) {
  const m = String(s || '').match(/^(\d{4}|-)-(\d{2})-(\d{2})$/); if (!m) return '';
  return `${+m[3]} ${MOIS[+m[2] - 1]}${m[1] !== '-' ? ' ' + m[1] : ''}`;
}
/**
 * Date GEDCOM en date de l'application : « 11 FEB 1961 » → « 1961-02-11 ».
 * Une date incomplète ou approchée (« ABT 1930 », « FEB 1961 ») renvoie { texte } pour la garder en note.
 */
export function fromGedDate(s) {
  s = String(s || '').trim().toUpperCase(); if (!s) return { date: '' };
  const m = s.match(/^(\d{1,2})\s+([A-Z]{3,4})\.?\s+(\d{4})$/);
  if (m) {
    const k = MOIS.indexOf(m[2]) + 1 || FR_MOIS[m[2]] || 0;
    if (k) return { date: `${m[3]}-${String(k).padStart(2, '0')}-${m[1].padStart(2, '0')}` };
  }
  return { date: '', texte: s.replace(/^ABT\b/, 'vers').replace(/^BEF\b/, 'avant').replace(/^AFT\b/, 'après').replace(/^EST\b/, 'estimée').toLowerCase() };
}

/** Fichier GEDCOM des personnes, de leurs dates et de leurs liens parent / enfant et de couple. */
export function toGedcom(D, { now = new Date() } = {}) {
  const ids = new Map(D.personnes.map((p, i) => [p.id, `@I${i + 1}@`]));
  const out = ['0 HEAD', '1 SOUR CERCLES', '2 NAME Cercles de relations', '1 GEDC', '2 VERS 5.5.1', '2 FORM LINEAGE-LINKED', '1 CHAR UTF-8', `1 DATE ${toGedDate(now.toISOString().slice(0, 10))}`];
  // Familles : un couple (lien « conjoint ») et/ou les parents connus d'un enfant.
  const fams = new Map(), fam = (a, b) => { const k = [a, b].filter(Boolean).sort().join('|'); if (!fams.has(k)) fams.set(k, { parents: [a, b].filter(Boolean), kids: new Set(), marr: '' }); return fams.get(k); };
  const parentsOf = new Map();
  for (const l of D.liens) {
    if (!ids.has(l.a) || !ids.has(l.b) || l.a === l.b) continue;
    if (l.type === 'conjoint') fam(l.a, l.b);
    else if (l.type === 'parent') { if (!parentsOf.has(l.b)) parentsOf.set(l.b, []); parentsOf.get(l.b).push(l.a); }
  }
  for (const [child, ps] of parentsOf) fam(...ps.slice(0, 2)).kids.add(child);
  for (const p of D.personnes) for (const d of p.dates || []) if (d.type === 'mariage' && d.avec && fams.has([p.id, d.avec].sort().join('|'))) fams.get([p.id, d.avec].sort().join('|')).marr = d.date;
  const G = new Map(D.personnes.map(p => [p.id, p.genre]));
  const famId = new Map([...fams.keys()].map((k, i) => [k, `@F${i + 1}@`]));
  const clean = s => String(s || '').replace(/[\r\n]+/g, ' ').trim();
  for (const p of D.personnes) {
    out.push(`0 ${ids.get(p.id)} INDI`, `1 NAME ${clean(p.prenoms)} /${clean(p.nomFamille)}/`);
    if (p.prenoms) out.push(`2 GIVN ${clean(p.prenoms)}`);
    if (p.nomFamille) out.push(`2 SURN ${clean(p.nomFamille)}`);
    if (p.surnom) out.push(`2 NICK ${clean(p.surnom)}`);
    if (p.nomNaissance) out.push(`1 NAME ${clean(p.prenoms)} /${clean(p.nomNaissance)}/`, '2 TYPE birth');
    if (p.genre === 'h' || p.genre === 'f') out.push(`1 SEX ${p.genre === 'h' ? 'M' : 'F'}`);
    if (p.naissance) out.push('1 BIRT', `2 DATE ${toGedDate(p.naissance)}`);
    if (p.deces) out.push('1 DEAT', `2 DATE ${toGedDate(p.deces)}`);
    if (p.ville || p.pays) out.push('1 RESI', `2 ADDR ${clean([p.voie, [p.cp, p.ville].filter(Boolean).join(' '), p.pays].filter(Boolean).join(', '))}`);
    for (const [k, f] of fams) { if (f.parents.includes(p.id)) out.push(`1 FAMS ${famId.get(k)}`); if (f.kids.has(p.id)) out.push(`1 FAMC ${famId.get(k)}`); }
  }
  for (const [k, f] of fams) {
    out.push(`0 ${famId.get(k)} FAM`);
    const [a, b] = f.parents, wifeFirst = G.get(a) === 'f' || G.get(b) === 'h';
    const [h, w] = wifeFirst ? [b, a] : [a, b];
    if (h) out.push(`1 HUSB ${ids.get(h)}`);
    if (w) out.push(`1 WIFE ${ids.get(w)}`);
    if (f.marr) out.push('1 MARR', `2 DATE ${toGedDate(f.marr)}`);
    for (const c of f.kids) out.push(`1 CHIL ${ids.get(c)}`);
  }
  out.push('0 TRLR');
  return out.join('\r\n') + '\r\n';
}

/**
 * Lit un fichier GEDCOM. Renvoie { personnes: [{ ref, prenoms, nomFamille, nomNaissance, surnom, genre, naissance, deces, note }],
 * couples: [{ a, b, mariage }], parents: [{ parent, enfant }] } (a, b, parent, enfant : les ref des personnes).
 */
export function parseGedcom(text) {
  const lines = String(text || '').replace(/^﻿/, '').split(/\r?\n|\r/);
  const recs = []; let cur = null, path = [];
  for (const raw of lines) {
    const m = raw.match(/^\s*(\d+)\s+(?:(@[^@]+@)\s+)?(\w+)(?:\s(.*))?$/); if (!m) continue;
    const lvl = +m[1], node = { tag: m[3], val: m[4] ?? '', ref: m[2] || '', kids: [] };
    if (lvl === 0) { cur = node; recs.push(node); path = [node]; continue; }
    if (!cur) continue;
    if (node.tag === 'CONC' || node.tag === 'CONT') { const p = path[lvl - 1]; if (p) p.val += (node.tag === 'CONT' ? '\n' : '') + node.val; continue; }
    const parent = path[lvl - 1]; if (!parent) continue;
    parent.kids.push(node); path[lvl] = node; path.length = lvl + 1;
  }
  const kid = (n, t) => n.kids.find(k => k.tag === t), kids = (n, t) => n.kids.filter(k => k.tag === t);
  const personnes = [], couples = [], parents = [];
  for (const r of recs.filter(x => x.tag === 'INDI')) {
    const names = kids(r, 'NAME'), main = names.find(n => !/birth|maiden/i.test(kid(n, 'TYPE')?.val || '')) || names[0];
    const split = v => { const m = String(v || '').match(/^(.*?)\/(.*?)\/(.*)$/); return m ? { g: (m[1] + ' ' + m[3]).trim(), s: m[2].trim() } : { g: String(v || '').trim(), s: '' }; };
    const nm = main ? split(main.val) : { g: '', s: '' };
    const birthName = names.find(n => n !== main && /birth|maiden/i.test(kid(n, 'TYPE')?.val || ''));
    const notes = [];
    const ev = t => { const e = kid(r, t); if (!e) return ''; const d = fromGedDate(kid(e, 'DATE')?.val); if (d.texte) notes.push(`${t === 'BIRT' ? 'Naissance' : 'Décès'} : ${d.texte}`); return d.date; };
    const sex = kid(r, 'SEX')?.val.trim().toUpperCase();
    const note = kids(r, 'NOTE').map(n => n.val.trim()).filter(v => v && !v.startsWith('@')).join('\n');
    personnes.push({
      ref: r.ref, prenoms: kid(main || { kids: [] }, 'GIVN')?.val.trim() || nm.g, nomFamille: kid(main || { kids: [] }, 'SURN')?.val.trim() || nm.s,
      nomNaissance: birthName ? split(birthName.val).s : '', surnom: kid(main || { kids: [] }, 'NICK')?.val.trim() || '',
      genre: sex === 'M' ? 'h' : sex === 'F' ? 'f' : '', naissance: ev('BIRT'), deces: ev('DEAT'), note: [note, ...notes].filter(Boolean).join('\n'),
    });
  }
  const known = new Set(personnes.map(p => p.ref));
  for (const f of recs.filter(x => x.tag === 'FAM')) {
    const h = kid(f, 'HUSB')?.val.trim(), w = kid(f, 'WIFE')?.val.trim();
    const ps = [h, w].filter(x => known.has(x));
    if (ps.length === 2) { const m = kid(f, 'MARR'); couples.push({ a: ps[0], b: ps[1], mariage: m ? fromGedDate(kid(m, 'DATE')?.val).date : '' }); }
    for (const c of kids(f, 'CHIL').map(k => k.val.trim()).filter(x => known.has(x))) for (const p of ps) parents.push({ parent: p, enfant: c });
  }
  return { personnes, couples, parents };
}
