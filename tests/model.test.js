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
