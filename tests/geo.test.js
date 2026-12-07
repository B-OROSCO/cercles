import { describe, it, expect } from 'vitest';
import { splitAddress, normAddress, deptOfCP, regionOfCP, geoIndex, locate, foldPlace } from '../src/geo.js';
import { normPerson } from '../src/model.js';
import { parseContacts } from '../src/contacts.js';
import { matchFilter } from '../src/table.js';

describe('adresses', () => {
  it('découpe une adresse française', () => {
    expect(splitAddress('56 rue Ferdinand Buisson, 78800 Houilles')).toEqual({ voie: '56 rue Ferdinand Buisson', cp: '78800', ville: 'Houilles', region: '', pays: '' });
    expect(splitAddress('Grand\'rue, 51800 Dommartin-sous-Hans, Grand Est, France')).toMatchObject({ cp: '51800', ville: 'Dommartin-sous-Hans', region: 'Grand Est', pays: 'France' });
    expect(splitAddress('Rue sans code')).toMatchObject({ voie: 'Rue sans code', cp: '' });
  });
  it('région et pays déduits du code postal', () => {
    expect(deptOfCP('20090')).toBe('2A'); expect(deptOfCP('20600')).toBe('2B'); expect(deptOfCP('97411')).toBe('974');
    expect(regionOfCP('51460')).toBe('Grand Est');
    const p = normPerson({ nom: 'A B', adresse: '7 bis rue Principale, 51460 Saint-Étienne-au-Temple' });
    expect(p).toMatchObject({ voie: '7 bis rue Principale', cp: '51460', ville: 'Saint-Étienne-au-Temple', region: 'Grand Est', pays: 'France', adresse: '7 bis rue Principale, 51460 Saint-Étienne-au-Temple' });
  });
  it('adresse étrangère', () => {
    const a = normAddress({ voie: 'Via Roma 3', ville: 'Milan', pays: 'Italie' });
    expect(a).toMatchObject({ region: '', pays: 'Italie', adresse: 'Via Roma 3, Milan, Italie' });
  });
  it('import CSV avec colonnes séparées', () => {
    const [c] = parseContacts('Prénom;Nom;Voie;Code postal;Ville;Région;Pays\nAnne;Roux;3 rue X;69001;Lyon;;France\n', 'a.csv');
    expect(normPerson(c)).toMatchObject({ voie: '3 rue X', cp: '69001', ville: 'Lyon', region: 'Auvergne-Rhône-Alpes', pays: 'France' });
  });
});

describe('carte', () => {
  const G = geoIndex([['78', 'houilles', 48.92, 2.19], ['51', 'courtisols', 48.98, 4.51], ['51', 'sainte menehould', 49.09, 4.89]], [['380', 'IT', ['Italie', 'Italy']], ['250', 'FR', ['France']]], new Map([['380', [12, 42]]]));
  it('ville, département ou pays', () => {
    expect(locate({ cp: '78800', ville: 'Houilles' }, G)).toMatchObject({ niveau: 'ville', lonlat: [2.19, 48.92] });
    expect(locate({ cp: '51800', ville: 'Ste Menehould' }, G)).toMatchObject({ niveau: 'ville' });
    expect(locate({ cp: '51800', ville: 'Dommartin-sous-Hans' }, G)).toMatchObject({ niveau: 'departement' });
    expect(locate({ ville: 'Milan', pays: 'Italie' }, G)).toMatchObject({ niveau: 'pays', lonlat: [12, 42] });
    expect(locate({ ville: '' }, G)).toBe(null);
    expect(foldPlace('Saint-Étienne')).toBe(foldPlace('St Etienne'));
  });
});

describe('filtre par tranche', () => {
  it('min-max', () => {
    expect(matchFilter(30, '20-40', true)).toBe(true);
    expect(matchFilter(41, '20-40', true)).toBe(false);
    expect(matchFilter(18, '-20', true)).toBe(true);
    expect(matchFilter('', '20-', true)).toBe(false);
  });
});
describe('arrondissements et cedex', () => {
  const G = geoIndex([['69', 'lyon', 45.75, 4.85], ['92', 'nanterre', 48.89, 2.2]], [], new Map());
  it('Lyon 3e, Nanterre Cedex', () => {
    expect(locate({ cp: '69003', ville: 'Lyon 3e' }, G)).toMatchObject({ niveau: 'ville' });
    expect(locate({ cp: '92000', ville: 'Nanterre Cedex 9' }, G)).toMatchObject({ niveau: 'ville' });
  });
});

import { placeCase } from '../src/geo.js';
describe('noms de lieux et département', () => {
  it('met en forme villes, départements et régions', () => {
    expect(placeCase('HOUILLES')).toBe('Houilles');
    expect(placeCase('DOMMARTIN-SOUS-HANS')).toBe('Dommartin-sous-Hans');
    expect(placeCase("PROVENCE-ALPES-CÔTE D'AZUR")).toBe("Provence-Alpes-Côte d'Azur");
    expect(placeCase('l’haÿ-les-roses')).toBe("L'Haÿ-les-Roses");
    expect(placeCase('LE ROURET')).toBe('Le Rouret');
    expect(placeCase('île-de-france')).toBe('Île-de-France');
    expect(placeCase('Paris 15e')).toBe('Paris 15e');
    for (const s of ['Côte-d\'Or', 'Grand Est', 'Pays de la Loire', 'Polynésie française']) expect(placeCase(s)).toBe(s);
  });
  it('déduit le département du code postal', () => {
    const a = normAddress({ cp: '51800', ville: 'DOMMARTIN-SOUS-HANS' });
    expect(a).toMatchObject({ ville: 'Dommartin-sous-Hans', departement: 'Marne', region: 'Grand Est', pays: 'France' });
    expect(normAddress({ cp: '20000', ville: 'AJACCIO' }).departement).toBe('Corse-du-Sud');
    expect(normAddress({ cp: '75001', departement: 'seine', ville: 'paris' }).departement).toBe('Seine');
    expect(normAddress({ ville: 'LONDON', pays: 'Royaume-Uni' }).departement).toBe('');
  });
});
