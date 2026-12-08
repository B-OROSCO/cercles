import { describe, it, expect } from 'vitest';
import { searchAll } from '../src/search.js';

const D = { personnes: [{ id: 'a', nom: 'Hélène Martin', ville: 'Lyon' }, { id: 'b', nom: 'Thomas Martin' }], evenements: [{ id: 'e', titre: 'Mariage de Lucie', lieu: 'Mâcon', date: '2026-07-04' }], cercles: [{ id: 'c', nom: 'Famille Martin' }] };
describe('recherche globale', () => {
  it('trouve personnes, évènements et cercles, sans accents', () => {
    expect(searchAll(D, 'helene').map(r => r.id)).toEqual(['a']);
    expect(searchAll(D, 'martin').map(r => r.k).sort()).toEqual(['c', 'p', 'p']);
    expect(searchAll(D, 'macon').map(r => r.id)).toEqual(['e']);
    expect(searchAll(D, 'lyon').map(r => r.id)).toEqual(['a']);
    expect(searchAll(D, '')).toEqual([]);
  });
});
