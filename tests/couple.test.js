import { describe, it, expect } from 'vitest';
import { buildFamily, kin, impliedParents } from '../src/kinship.js';
import { familyEdges } from '../src/familytree.js';

const D = () => ({
  personnes: [{ id: 'pere', genre: 'h' }, { id: 'mere', genre: 'f' }, { id: 'fils', genre: 'h' }, { id: 'autre', genre: 'f' }],
  liens: [{ a: 'pere', b: 'mere', type: 'conjoint' }, { a: 'pere', b: 'fils', type: 'parent' }],
  rejets: [],
});

describe('enfants du couple', () => {
  it('l\'enfant d\'un seul parent connu est aussi celui de son conjoint', () => {
    const K = buildFamily(D());
    expect(kin(K, 'fils', 'mere')).toBe('mère');
    expect(kin(K, 'mere', 'fils')).toBe('fils');
    expect(impliedParents(D())).toEqual([['mere', 'fils']]);
    expect(familyEdges(D()).parentsOf.get('fils').has('mere')).toBe(true);
  });
  it('pas si les deux parents sont connus, ni si la parenté a été rejetée', () => {
    const d = D(); d.liens.push({ a: 'autre', b: 'fils', type: 'parent' });
    expect(impliedParents(d)).toEqual([]);
    expect(kin(buildFamily(d), 'fils', 'mere')).toBe('belle-mère');
    const r = D(); r.rejets = ['fils|mere'];
    expect(impliedParents(r)).toEqual([]);
  });
});
