// Génère public/geo/fr-villes.json : toutes les communes françaises (actuelles, déléguées, associées,
// arrondissements) avec leur centre et leurs codes postaux, pour placer les adresses sur la carte.
// Sources (Licence Ouverte) : contours Admin Express IGN simplifiés (github.com/gregoiredavid/france-geojson,
// communes-version-simplifiee.geojson) et @etalab/decoupage-administratif (data/communes.json).
// Les villes GeoNames (CC BY 4.0) déjà présentes complètent les manques.
// Usage : node scripts/build-communes.mjs <contours.geojson> <communes.json> <villes-geonames.json>
// (villes-geonames.json : [[dept, nomPlié, lat, lon]], l'ancien fr-villes.json)
import { readFileSync, writeFileSync } from 'node:fs';
import { geoCentroid } from 'd3';
import { foldPlace } from '../src/geo.js';

const [geoFile, comFile, gnFile] = process.argv.slice(2);
const geo = JSON.parse(readFileSync(geoFile, 'utf8')), communes = JSON.parse(readFileSync(comFile, 'utf8'));
const old = gnFile ? JSON.parse(readFileSync(gnFile, 'utf8')) : [];
const r3 = x => Math.round(x * 1000) / 1000;
const centre = new Map(geo.features.map(f => { const [lon, lat] = geoCentroid(f); return [f.properties.code, [r3(lat), r3(lon)]]; }));
// Communes nouvelles absentes des contours : moyenne des communes déléguées qui en ont un.
const parts = new Map();
for (const c of communes) if (c.chefLieu && centre.has(c.code)) { const l = parts.get(c.chefLieu) || []; l.push(centre.get(c.code)); parts.set(c.chefLieu, l); }
const where = c => centre.get(c.code) || (parts.get(c.code) && [r3(parts.get(c.code).reduce((s, x) => s + x[0], 0) / parts.get(c.code).length), r3(parts.get(c.code).reduce((s, x) => s + x[1], 0) / parts.get(c.code).length)]) || (c.chefLieu && centre.get(c.chefLieu)) || (c.commune && centre.get(c.commune));
const byCode = new Map(communes.map(c => [c.code, c]));
const out = new Map(); let manque = 0;
for (const c of communes) {
  const ll = where(c); if (!ll) { manque++; continue; }
  const dept = c.departement || byCode.get(c.chefLieu || c.commune)?.departement; if (!dept) continue;
  const cps = c.codesPostaux || byCode.get(c.chefLieu || c.commune)?.codesPostaux || [];
  const k = `${dept}|${foldPlace(c.nom)}`;
  const prev = out.get(k);
  if (!prev || c.type === 'commune-actuelle') out.set(k, [dept, c.nom, ll[0], ll[1], [...new Set([...(prev?.[4] ? prev[4].split(' ') : []), ...cps])].join(' ')]);
}
let ajout = 0;
for (const [d, n, lat, lon] of old) if (!out.has(`${d}|${foldPlace(n)}`)) { out.set(`${d}|${n}`, [d, n, lat, lon, '']); ajout++; }
writeFileSync(new URL('../public/geo/fr-villes.json', import.meta.url), JSON.stringify([...out.values()]));
console.log(`${out.size} lieux (${manque} communes sans position, ${ajout} repris de GeoNames)`);
