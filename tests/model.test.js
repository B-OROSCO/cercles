import { describe, it, expect } from 'vitest';
import { norm, normBirth, birthInfo, guessType, linkLabel, nameKey, sample } from '../src/model.js';

describe('modèle', () => {
  it('migre un ancien export : liens typés d’après leur libellé, nouveaux champs vides', () => {
    const d = norm({ cercles: [{ id: 'f', nom: 'Famille', couleur: '#e0533c' }], personnes: [{ id: 'a', nom: 'A', cercles: ['f'] }, { id: 'b', nom: 'B' }],
      evenements: [], liens: [{ id: 'l', a: 'a', b: 'b', libelle: 'mère / fille' }, { id: 'm', a: 'a', b: 'b', libelle: 'conjoints' }] });
    expect(d.liens.map(l => l.type)).toEqual(['parent', 'conjoint']);
    expect(d.personnes[0]).toMatchObject({ email: '', tel: '', naissance: '', adresse: '', photo: '' });
  });

  it('refuse une photo qui n’est pas une image intégrée', () => {
    expect(norm({ personnes: [{ nom: 'x', photo: 'javascript:alert(1)' }] }).personnes[0].photo).toBe('');
  });

  it('normalise les dates de naissance', () => {
    expect(normBirth('1990-03-14')).toBe('1990-03-14');
    expect(normBirth('19900314')).toBe('1990-03-14');
    expect(normBirth('14/03/1990')).toBe('1990-03-14');
    expect(normBirth('14/03')).toBe('--03-14');
    expect(normBirth('--0314')).toBe('--03-14');
    expect(normBirth('1604-03-14')).toBe('--03-14');
    expect(normBirth('n’importe quoi')).toBe('');
  });

  it('calcule l’âge et le prochain anniversaire', () => {
    const now = new Date(2026, 11, 5);
    expect(birthInfo('1993-12-02', now)).toMatchObject({ age: 33, jours: 362 });
    expect(birthInfo('1990-12-25', now)).toMatchObject({ age: 35, jours: 20 });
    expect(birthInfo('--12-05', now)).toMatchObject({ age: null, jours: 0 });
  });

  it('lit un lien orienté selon le point de vue', () => {
    const l = { a: 'he', b: 'cl', type: 'parent', libelle: 'mère / fille' };
    expect(linkLabel(l, 'he')).toBe('parent de · mère / fille');
    expect(linkLabel(l, 'cl')).toBe('enfant de · mère / fille');
    expect(guessType('Cousin')).toBe('famille');
  });

  it('repère les doublons de noms', () => {
    expect(nameKey('Hélène  MARTIN')).toBe(nameKey('Martin Helene'));
  });

  it('fournit un exemple valide', () => {
    const s = sample();
    expect(norm(s).liens).toHaveLength(s.liens.length);
  });
});

import { guessEventType } from '../src/model.js';
describe('types d’évènements', () => {
  it('devine le type des anciens évènements', () => {
    expect(guessEventType('Mariage de Lucie')).toBe('mariage');
    expect(guessEventType('Anniversaire de Claire')).toBe('anniversaire');
    expect(guessEventType('Noël en famille')).toBe('fete');
    expect(guessEventType('Crémaillère de Sami')).toBe('fete');
    expect(guessEventType('Pot de départ de Marc')).toBe('fete');
    expect(guessEventType('Séminaire d’équipe')).toBe('reunion');
    expect(guessEventType('Week-end randonnée')).toBe('sortie');
    expect(guessEventType('Assemblée de l’association')).toBe('association');
    expect(guessEventType('Truc')).toBe('autre');
  });
  it('conserve un type valide et migre les autres', () => {
    expect(norm({ evenements: [{ titre: 'Mariage', type: 'fete' }, { titre: 'Mariage', type: 'zzz' }] }).evenements.map(e => e.type)).toEqual(['fete', 'mariage']);
  });
});

import { normPerson, displayName } from '../src/model.js';
describe('noms', () => {
  it('découpe les anciens noms complets', () => {
    expect(normPerson({ nom: 'Hélène Martin' })).toMatchObject({ prenoms: 'Hélène', nomFamille: 'Martin', nom: 'Hélène Martin', surnom: '' });
    expect(normPerson({ nom: 'Gérard de La Fontaine' })).toMatchObject({ prenoms: 'Gérard', nomFamille: 'de La Fontaine' });
    expect(normPerson({ nom: 'Madonna' })).toMatchObject({ prenoms: 'Madonna', nomFamille: '', nom: 'Madonna' });
  });
  it('affiche le premier prénom et le nom de famille', () => {
    expect(normPerson({ prenoms: 'Claire  Marie Louise', nomFamille: 'Martin', surnom: 'Clacla', nom: 'ignoré' })).toMatchObject({ nom: 'Claire Martin', prenoms: 'Claire Marie Louise', surnom: 'Clacla' });
    expect(displayName({ surnom: 'Mamie' })).toBe('Mamie');
  });
});

import { ageOf, lifeYears } from '../src/model.js';
describe('décès', () => {
  it('calcule l’âge au décès et les années de vie', () => {
    const now = new Date(2026, 11, 6);
    expect(ageOf({ naissance: '1932-04-10', deces: '2020-04-02' }, now)).toBe(87);
    expect(ageOf({ naissance: '1990-03-14' }, now)).toBe(36);
    expect(ageOf({ naissance: '--03-14' }, now)).toBe(null);
    expect(lifeYears(normPerson({ nom: 'a', naissance: '1932-04-10', deces: '02/04/2020' }))).toBe('1932 – 2020');
    expect(lifeYears({ deces: '2001-01-01' })).toBe('† 2001');
    expect(lifeYears({ naissance: '1990-01-01' })).toBe('1990');
  });
});
