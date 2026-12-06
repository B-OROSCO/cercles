import { describe, it, expect } from 'vitest';
import { matchFilter, compare, applyTable } from '../src/table.js';

describe('tableaux', () => {
  it('filtre sans tenir compte des accents ni de la casse', () => {
    expect(matchFilter('Hélène Martin', 'helene')).toBe(true);
    expect(matchFilter('Hélène Martin', 'paul')).toBe(false);
    expect(matchFilter('', '')).toBe(true);
  });
  it('compare les nombres d’une colonne numérique', () => {
    expect(matchFilter(3, '>2', true)).toBe(true);
    expect(matchFilter(3, '<=2', true)).toBe(false);
    expect(matchFilter(0, '=0', true)).toBe(true);
    expect(matchFilter(12, '12', true)).toBe(true);
  });
  it('trie à la française, vides en dernier', () => {
    expect(['Émile', 'eva', '', 'Zoé', 'adam'].sort(compare)).toEqual(['adam', 'Émile', 'eva', 'Zoé', '']);
    expect([10, 2, 33].sort(compare)).toEqual([2, 10, 33]);
  });
  it('combine filtres et tri', () => {
    const cols = [{ get: r => r.n }, { get: r => r.k, num: true }];
    const rows = [{ n: 'b', k: 3 }, { n: 'a', k: 1 }, { n: 'c', k: 5 }];
    expect(applyTable(cols, rows, { sort: { i: 1, dir: -1 }, f: { 1: '>1' } }).map(r => r.n)).toEqual(['c', 'b']);
    expect(applyTable(cols, rows, { sort: { i: 0, dir: 1 }, f: {} }).map(r => r.n)).toEqual(['a', 'b', 'c']);
  });
});
