// Génère public/geo/europe-villes.json : villes d'Europe (hors France, qui a ses communes dans fr-villes.json)
// d'au moins 1 000 habitants, pour la vue Europe de la carte. Source : GeoNames (CC BY 4.0), via le paquet npm
// all-the-cities (cities.pbf décodé en JSON : [{ name, country, fc, pop, lat, lon }]).
// Usage : node scripts/build-europe.mjs <cities.json>
// Sortie : [[codePays, nom, lat, lon]], des plus peuplées aux moins peuplées.
import { readFileSync, writeFileSync } from 'node:fs';

const EU = new Set('AD AL AT BA BE BG BY CH CY CZ DE DK EE ES FI FO GB GG GI GR HR HU IE IM IS IT JE LI LT LU LV MC MD ME MK MT NL NO PL PT RO RS SE SI SK SM UA VA XK RU TR'.split(' '));
const r3 = x => Math.round(x * 1000) / 1000;
const all = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const out = all.filter(c => EU.has(c.country) && c.lat > 34 && c.lon > -25 && c.lon < 45 && !/^PPL(X|H|Q|W)$/.test(c.fc))
  .sort((a, b) => b.pop - a.pop).map(c => [c.country, c.name, r3(c.lat), r3(c.lon)]);
writeFileSync(new URL('../public/geo/europe-villes.json', import.meta.url), JSON.stringify(out));
console.log(`${out.length} villes`);
