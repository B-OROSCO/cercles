import { describe, it, expect } from 'vitest';
import { buildFamily, kin } from '../src/kinship.js';
import { confirmLink } from '../src/review.js';
import { guessType } from '../src/model.js';

const P = ids => ids.map(([id, genre]) => ({ id, genre }));

describe('arrière-grands-parents', () => {
  it('par une chaîne de parents', () => {
    const D = { personnes: P([['a', 'h'], ['b', 'f'], ['c', 'h'], ['d', 'f']]), liens: [{ a: 'a', b: 'b', type: 'parent' }, { a: 'b', b: 'c', type: 'parent' }, { a: 'c', b: 'd', type: 'parent' }] };
    const K = buildFamily(D);
    expect(kin(K, 'd', 'a')).toBe('arrière-grand-père');
    expect(kin(K, 'a', 'd')).toBe('arrière-petite-fille');
  });
  it('par une relation directe, sans les générations intermédiaires', () => {
    const D = { personnes: P([['m', 'h'], ['l', 'h'], ['s', 'f']]), liens: [{ a: 'm', b: 'l', type: 'arrieregp' }, { a: 'l', b: 's', type: 'fratrie' }] };
    const K = buildFamily(D);
    expect(kin(K, 'l', 'm')).toBe('arrière-grand-père');
    expect(kin(K, 's', 'm')).toBe('arrière-grand-père');
    expect(kin(K, 'm', 's')).toBe('arrière-petite-fille');
  });
  it('par un ancien libellé « Autre famille »', () => {
    const D = { personnes: P([['x', 'f'], ['y', 'h'], ['z', 'h']]), liens: [{ a: 'x', b: 'y', type: 'famille', libelle: 'arrière-arrière-grand-mère' }, { a: 'y', b: 'z', type: 'parent' }] };
    const K = buildFamily(D);
    expect(kin(K, 'y', 'x')).toBe('arrière-arrière-grand-mère');
    expect(kin(K, 'z', 'x')).toBe('arrière-arrière-arrière-grand-mère');
  });
  it('se confirme en relation directe', () => {
    expect(confirmLink('d', 'a', 'arrière-grand-père')).toEqual({ a: 'a', b: 'd', type: 'arrieregp', libelle: '' });
    expect(confirmLink('a', 'd', 'arrière-petite-fille')).toEqual({ a: 'a', b: 'd', type: 'arrieregp', libelle: '' });
    expect(guessType('arrière-grand-mère')).toBe('arrieregp');
  });
});
