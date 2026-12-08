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

describe('localisation par code postal', () => {
  const G = geoIndex([['78', 'Houilles', 48.93, 2.19, '78800'], ['51', 'Dommartin-sous-Hans', 49.12, 4.79, '51800'], ['13', 'Marseille', 43.3, 5.4, '13001 13002'], ['78', 'Chatou', 48.89, 2.16, '78400'], ['78', 'Montesson', 48.9, 2.15, '78360']], [['250', 'FR', ['France']]], new Map());
  it('trouve une commune mal écrite ou manquante grâce au code postal', () => {
    expect(locate({ cp: '78800', ville: 'Houiles' }, G)).toMatchObject({ niveau: 'cp', commune: 'Houilles' });
    expect(locate({ cp: '13002' }, G)).toMatchObject({ niveau: 'cp', commune: 'Marseille' });
    expect(locate({ cp: '51800', ville: 'DOMMARTIN-SOUS-HANS' }, G)).toMatchObject({ niveau: 'ville' });
  });
  it('repère un code postal qui ne correspond pas à la ville', () => {
    expect(locate({ cp: '78400', ville: 'Marseille' }, G)).toMatchObject({ niveau: 'autredept', commune: 'Marseille' });
  });
  it('remet en forme les codes postaux', () => {
    expect(normAddress({ cp: '78 800', ville: 'Houilles' }).cp).toBe('78800');
    expect(normAddress({ cp: '1000', ville: 'Bourg-en-Bresse', pays: 'France' }).cp).toBe('01000');
    expect(normAddress({ cp: '1000', ville: 'Bruxelles', pays: 'Belgique' }).cp).toBe('1000');
  });
});
describe('ville seule', () => {
  it('place une ville française sans code postal ni pays', () => {
    const G = geoIndex([['78', 'Houilles', 48.93, 2.19, '78800']], [['250', 'FR', ['France']]], new Map());
    expect(locate({ ville: 'houilles' }, G)).toMatchObject({ niveau: 'nomseul', commune: 'Houilles' });
    expect(locate({ ville: 'Trifouillis' }, G)).toBe(null);
  });
});
describe('pays', () => {
  it('met les pays en forme, sigles compris', () => {
    for (const [x, y] of [['FRANCE', 'France'], ['ÉTATS-UNIS', 'États-Unis'], ["côte d'ivoire", "Côte d'Ivoire"], ['USA', 'USA'], ['royaume-uni', 'Royaume-Uni'], ['TRINITÉ-ET-TOBAGO', 'Trinité-et-Tobago']]) expect(normAddress({ pays: x }).pays).toBe(y);
  });
});

import { addEurope } from '../src/geo.js';
describe('villes d’Europe', () => {
  const G = addEurope(geoIndex([], [['056', 'BE', ['Belgique', 'Belgium']], ['276', 'DE', ['Allemagne', 'Germany']]], new Map([['056', [4.6, 50.6]], ['276', [10, 51]]])),
    [['BE', 'Brussels', 50.85, 4.349], ['DE', 'Köln', 50.933, 6.95], ['BE', 'Liège', 50.633, 5.567]]);
  it('place une ville européenne, y compris sous son nom français', () => {
    expect(locate({ ville: 'Bruxelles', pays: 'Belgique' }, G)).toMatchObject({ niveau: 'ville', nom: 'Bruxelles', commune: 'Brussels', lonlat: [4.349, 50.85] });
    expect(locate({ ville: 'Cologne', pays: 'Allemagne' }, G)).toMatchObject({ niveau: 'ville', commune: 'Köln' });
    expect(locate({ ville: 'LIEGE', pays: 'Belgique' }, G)).toMatchObject({ niveau: 'ville', nom: 'Liege', commune: 'Liège' });
  });
  it('se replie sur le centre du pays pour une ville inconnue', () => {
    expect(locate({ ville: 'Nullepart', pays: 'Belgique' }, G)).toMatchObject({ niveau: 'pays', lonlat: [4.6, 50.6] });
  });
});
