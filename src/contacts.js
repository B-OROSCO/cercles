// Lecture de fichiers de contacts : CSV (Google, Outlook, Apple, tableur) et vCard (.vcf).
// Fonctions pures, sans DOM : testées dans tests/contacts.test.js.
import { normBirth, normGenre } from './model.js';
import { RESEAUX, normReseaux, guessReseau } from './social.js';

/** Contact importé, avant rattachement à une personne. */
const blank = () => ({ conjoint: '', parents: [], beaux: [], reseaux: [], nomNaissance: '', dates: [], deces: '', nom: '', prenoms: '', nomFamille: '', surnom: '', genre: '', email: '', tel: '', naissance: '', adresse: '', note: '', photo: '', categories: [] });

/* ====================== CSV ====================== */

/** Découpe un texte CSV en lignes de cellules (guillemets, retours à la ligne dans les cellules, BOM). */
export function splitCSV(text, sep) {
  text = String(text).replace(/^﻿/, '');
  sep = sep || detectSep(text);
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"' && cell === '') q = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = ''; rows.push(row); row = [];
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim() !== ''));
}
function detectSep(text) {
  const first = text.split(/\r?\n/)[0] || '';
  const n = s => first.split(s).length;
  return [';', '\t', ','].reduce((best, s) => (n(s) > n(best) ? s : best), ',');
}

const key = h => h.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// Colonnes reconnues : on teste chaque en-tête (sans accents, en minuscules) contre ces motifs.
const COLS = {
  full: /^(name|full name|display name|nom complet|nom d affichage|nom et prenom|prenom et nom|contact)$/,
  first: /^(first name|given name|prenom|firstname)$/,
  nick: /^(nickname|surnom|pseudo|diminutif)$/,
  maiden: /^(maiden name|birth name|nom de jeune fille|nom de naissance)$/,
  conjoint: /^(conjoint|conjointe|epoux|epouse|spouse|partner|partenaire)$/,
  beaux: /^(beaux parents|beau parent|beaux parent|beau pere|belle mere|beau pere et belle mere|step ?parents?|stepfather|stepmother)$/,
  parents: /^(parents?|pere et mere|parent 1|parent 2|pere|mere|father|mother)$/,
  middle: /^(middle name|additional name|deuxieme prenom|autre prenom)$/,
  last: /^(last name|family name|surname|nom de famille|lastname|nom)$/,
  email: /(e ?mail|courriel|adresse electronique)/,
  tel: /(phone|telephone|tel|mobile|portable|cellulaire|gsm)/,
  death: /(deces|death|deathdate|date of death)/,
  mariage: /^(anniversary|wedding anniversary|wedding|date de mariage|mariage)$/,
  birth: /(birthday|date of birth|naissance|anniversaire|birth date)/,
  adresse: /(address|adresse|street|rue|voie)/,
  cp: /^(code postal|cp|zip|zip code|postal code|(home|business|other|address \d+) (postal code|zip))$/,
  departement: /^(departement|dept|county|(home|business|other|address \d+) county)$/,
  region: /^(region|state|province|etat|(home|business|other|address \d+) (region|state))$/,
  pays: /^(pays|country|country region|(home|business|other|address \d+) country( region)?)$/,
  city: /^(home city|city|ville|address 1 city|business city)$/,
  note: /^(notes?|commentaires?|remarques?)$/,
  genre: /^(gender|genre|sexe|civilite|title|titre|name prefix)$/,
  web: /^(site|site web|site internet|web|web ?page|page web|website|url|website \d+ value|web page \d*|reseaux sociaux|reseau social|reseaux|profils?|social|social profiles?)$/,
  groups: /(group membership|groups?|categories|groupes?|labels?|etiquettes?)/,
};

function mapHeader(header) {
  const m = {};
  header.forEach((h, i) => {
    const k = key(h);
    if (!k) return;
    // On ignore les colonnes « type » / « label » des exports Google (ex. « E-mail 1 - Type »).
    if (/ (type|label)$/.test(k) && !COLS.groups.test(k.replace(/ (type|label)$/, ''))) return;
    if (COLS.city.test(k)) { (m.city ??= []).push(i); return; }
    for (const f of ['cp', 'departement', 'region', 'pays']) if (COLS[f].test(k)) { (m[f] ??= []).push(i); return; }
    // Une colonne par réseau : « Facebook », « LinkedIn », « Twitter / X »…
    const rs = RESEAUX.find(r => r.id !== 'site' && (k === r.id || k === key(r.nom) || k.replace(/ (url|value|profil|profile|lien)$/, '') === r.id || (r.id === 'x' && /^(twitter|x twitter|twitter x)$/.test(k))));
    if (rs) { (m['rs:' + rs.id] ??= []).push(i); return; }
    if (COLS.web.test(k)) { (m.web ??= []).push(i); return; }
    for (const f of ['death', 'mariage', 'maiden', 'conjoint', 'beaux', 'parents', 'genre', 'nick', 'full', 'first', 'middle', 'last', 'note', 'birth', 'groups', 'email', 'tel', 'adresse']) {
      if (COLS[f].test(k) && !(f === 'adresse' && COLS.email.test(k))) { (m[f] ??= []).push(i); return; }
    }
  });
  // Google : si une adresse « formatée » existe, on ne garde qu'elle.
  const fmt = (m.adresse || []).filter(i => / formatted$/.test(key(header[i])));
  if (fmt.length) { m.adresse = fmt; delete m.city; delete m.cp; delete m.region; delete m.pays; }
  // « Nom » seul (sans colonne prénom) désigne le nom complet.
  if (m.last && !m.first && !m.full) { m.full = m.last; delete m.last; }
  return m;
}

export function parseCSV(text) {
  const rows = splitCSV(text);
  if (rows.length < 2) return [];
  const m = mapHeader(rows[0]);
  const pick = (r, f, join = ' ') => (m[f] || []).map(i => (r[i] || '').trim()).filter(Boolean).join(join);
  const firstOf = (r, f) => (m[f] || []).map(i => (r[i] || '').split(/\s*:::\s*/)[0].trim()).find(Boolean) || '';
  return rows.slice(1).map(r => {
    const c = blank();
    c.prenoms = [pick(r, 'first'), pick(r, 'middle')].filter(Boolean).join(' ');
    c.nomFamille = pick(r, 'last');
    c.surnom = pick(r, 'nick');
    c.nom = pick(r, 'full') || [c.prenoms, c.nomFamille].filter(Boolean).join(' ');
    c.genre = normGenre(pick(r, 'genre'));
    c.email = (m.email || []).map(i => (r[i] || '').split(/\s*:::\s*/)[0].trim()).find(v => v.includes('@')) || '';
    c.tel = firstOf(r, 'tel');
    c.naissance = normBirth(pick(r, 'birth'));
    c.deces = normBirth(pick(r, 'death'));
    c.nomNaissance = pick(r, 'maiden');
    // Liens à créer après l'import : noms complets d'autres personnes (du fichier ou déjà présentes).
    c.conjoint = pick(r, 'conjoint');
    c.parents = (m.parents || []).flatMap(i => (r[i] || '').split(/\s*(?:;|\+|\bet\b|&)\s*/)).map(x => x.trim()).filter(Boolean);
    c.beaux = (m.beaux || []).flatMap(i => (r[i] || '').split(/\s*(?:;|\+|\bet\b|&)\s*/)).map(x => x.trim()).filter(Boolean);
    { const m2 = normBirth(pick(r, 'mariage')); if (m2) c.dates = [{ type: 'mariage', date: m2 }]; }
    c.adresse = [pick(r, 'adresse', ', '), [pick(r, 'cp'), pick(r, 'city')].filter(Boolean).join(' '), pick(r, 'region'), pick(r, 'pays')].filter(Boolean).join(', ').replace(/\s*\n\s*/g, ', ');
    c.departement = pick(r, 'departement');
    c.note = pick(r, 'note', '\n');
    c.reseaux = normReseaux([
      ...Object.keys(m).filter(f => f.startsWith('rs:')).flatMap(f => m[f].flatMap(i => (r[i] || '').split(/\s*(?::::|;|\s)\s*/)).filter(Boolean).map(v => ({ type: f.slice(3), v }))),
      ...(m.web || []).flatMap(i => (r[i] || '').split(/\s*(?::::|;|\s)\s*/)).filter(Boolean).map(v => ({ type: guessReseau(v) || 'site', v })),
    ]);
    c.categories = (m.groups || []).flatMap(i => (r[i] || '').split(/\s*(?::::|;|,)\s*/)).map(s => s.replace(/^\*\s*/, '').trim())
      .filter(s => s && !/^(mycontacts|starred|mes contacts|my contacts)$/i.test(s));
    if (!c.nom) c.nom = c.email || c.tel;
    return c;
  }).filter(c => c.nom);
}

/* ====================== vCard ====================== */

function decodeQP(s, charset = 'utf-8') {
  s = s.replace(/=\r?\n/g, '');
  const bytes = [];
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '=' && /^[0-9A-F]{2}$/i.test(s.substr(i + 1, 2))) { bytes.push(parseInt(s.substr(i + 1, 2), 16)); i += 2; }
    else bytes.push(s.charCodeAt(i) & 0xff);
  }
  try { return new TextDecoder(charset).decode(new Uint8Array(bytes)); } catch { return new TextDecoder().decode(new Uint8Array(bytes)); }
}
const unesc = s => s.replace(/\\n/gi, '\n').replace(/\\([,;:\\])/g, '$1');
/** Découpe sur `sep` en respectant les échappements « \; ». */
const splitEsc = (s, sep) => s.split(new RegExp(`(?<!\\\\)${sep}`)).map(unesc);

/** Déplie les lignes (RFC 6350 §3.2 et lignes « soft break » quoted-printable de vCard 2.1). */
function unfold(text) {
  const out = [];
  for (const line of String(text).replace(/^﻿/, '').split(/\r?\n/)) {
    if (/^[ \t]/.test(line) && out.length) out[out.length - 1] += line.slice(1);
    else if (out.length && /ENCODING=QUOTED-PRINTABLE/i.test(out[out.length - 1].split(':')[0]) && /=$/.test(out[out.length - 1])) out[out.length - 1] = out[out.length - 1].slice(0, -1) + line;
    else out.push(line);
  }
  return out;
}

function parseLine(line) {
  const i = line.search(/:(?=(?:[^"]*"[^"]*")*[^"]*$)/);
  if (i < 0) return null;
  const [name, ...params] = line.slice(0, i).split(';');
  const p = {};
  for (const x of params) {
    const [k, v] = x.includes('=') ? x.split('=') : ['TYPE', x];
    p[k.toUpperCase()] = (p[k.toUpperCase()] ? p[k.toUpperCase()] + ',' : '') + (v || '').replace(/"/g, '');
  }
  let value = line.slice(i + 1);
  if (/quoted-printable/i.test(p.ENCODING || '')) value = decodeQP(value, p.CHARSET || 'utf-8');
  return { name: name.replace(/^item\d+\./i, '').toUpperCase(), p, value };
}

export function parseVCard(text) {
  const out = []; let c = null, pref = {};
  for (const line of unfold(text)) {
    const l = parseLine(line); if (!l) continue;
    const { name, p, value } = l;
    if (name === 'BEGIN' && /vcard/i.test(value)) { c = blank(); c._n = ''; pref = {}; continue; }
    if (!c) continue;
    if (name === 'END') { if (!c.nom) c.nom = c._n || c.email || c.tel; delete c._n; if (c.nom) out.push(c); c = null; continue; }
    const isPref = /pref/i.test(p.TYPE || '') || p.PREF === '1';
    switch (name) {
      case 'FN': c.nom = unesc(value).trim(); break;
      case 'N': { const [fam, giv, add] = splitEsc(value, ';').map(s => (s || '').trim()); c.nomFamille = fam || ''; c.prenoms = [giv, add].filter(Boolean).join(' '); c._n = [c.prenoms, c.nomFamille].filter(Boolean).join(' '); break; }
      case 'NICKNAME': c.surnom = splitEsc(value, ',')[0].trim(); break;
      case 'EMAIL': if (!c.email || (isPref && !pref.email)) { c.email = unesc(value).trim(); pref.email = isPref; } break;
      case 'TEL': if (!c.tel || (isPref && !pref.tel)) { c.tel = unesc(value).replace(/^tel:/i, '').trim(); pref.tel = isPref; } break;
      case 'ANNIVERSARY': case 'X-ANNIVERSARY': { const m2 = normBirth(value.replace(/T.*$/, '')); if (m2) c.dates = [{ type: 'mariage', date: m2 }]; break; }
      case 'URL': c.reseaux = normReseaux([...c.reseaux, { type: guessReseau(unesc(value).trim(), p.TYPE) || 'site', v: unesc(value).trim() }]); break;
      case 'X-SOCIALPROFILE': { const v = unesc(value).replace(/^x-apple:/i, '').trim(); c.reseaux = normReseaux([...c.reseaux, { type: guessReseau(v, p.TYPE || p['X-SERVICE-TYPE']) || 'site', v }]); break; }
      case 'X-MAIDENNAME': c.nomNaissance = unesc(value).trim(); break;
      case 'DEATHDATE': c.deces = normBirth(value.replace(/T.*$/, '')); break;
      case 'BDAY': c.naissance = normBirth(value.replace(/T.*$/, '')); break;
      case 'ADR': if (!c.adresse || isPref) { const [, ext, rue, ville, region, cp, pays] = splitEsc(value, ';'); const t = s => (s || '').replace(/\s*\n\s*/g, ', ').trim(); Object.assign(c, { voie: [ext, rue].map(t).filter(Boolean).join(', '), cp: t(cp), ville: t(ville), region: t(region), pays: t(pays) }); c.adresse = [c.voie, [c.cp, c.ville].filter(Boolean).join(' '), c.region, c.pays].filter(Boolean).join(', '); } break;
      case 'GENDER': case 'X-GENDER': c.genre = normGenre(value.split(';')[0]); break;
      case 'NOTE': c.note = unesc(value).trim(); break;
      case 'CATEGORIES': c.categories.push(...splitEsc(value, ',').map(s => s.trim()).filter(Boolean)); break;
      case 'PHOTO': {
        const v = value.trim();
        if (/^data:image\//i.test(v)) c.photo = v;
        else if (/^(b|base64)$/i.test(p.ENCODING || '') || p.BASE64 !== undefined || /base64/i.test(p.TYPE || '')) {
          const t = ((p.TYPE || '').split(',').find(x => /jpe?g|png|gif|webp/i.test(x)) || 'jpeg').toLowerCase().replace('jpg', 'jpeg').replace(/^image\//, '');
          c.photo = `data:image/${t};base64,${v.replace(/\s+/g, '')}`;
        }
        break;
      }
    }
  }
  return out;
}

/** Choisit le bon lecteur selon le contenu (et l'extension si fournie). */
export function parseContacts(text, filename = '') {
  if (/BEGIN:VCARD/i.test(text) || /\.vcf$/i.test(filename)) return parseVCard(text);
  return parseCSV(text);
}
