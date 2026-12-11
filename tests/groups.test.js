import { describe, it, expect } from 'vitest';
import { circleRep, groupLinks } from '../src/groups.js';
import { circleTree } from '../src/model.js';

describe('regroupement des hiérarchies', () => {
  const T = circleTree([{ id: 'f', nom: 'Famille' }, { id: 'p', nom: 'Paternelle', parent: 'f' }, { id: 'c', nom: 'Cousins', parent: 'p' }, { id: 'a', nom: 'Amis' }]);
  it('un sous-cercle est représenté par son plus haut ancêtre regroupé', () => {
    expect(circleRep(T, new Set())('c')).toBe('c');
    expect(circleRep(T, new Set(['p']))('c')).toBe('p');
    expect(circleRep(T, new Set(['p', 'f']))('c')).toBe('f');
    expect(circleRep(T, new Set(['f']))('a')).toBe('a');
  });
  it('fusionne les liens d\'une catégorie regroupée par paire', () => {
    const cat = t => (t === 'ami' ? 'autre' : 'famille');
    const ls = [
      { source: 'x', target: 'y', t: 'rel', lt: 'parent', ref: { id: 1 } },
      { source: 'y', target: 'x', t: 'rel', lt: 'conjoint', ref: { id: 2 } },
      { source: 'x', target: 'y', t: 'rel', lt: 'ami', ref: { id: 3 } },
      { source: 'x', target: 'y', t: 'co', w: 2 },
    ];
    expect(groupLinks(ls, new Set(), cat)).toBe(ls);
    const g = groupLinks(ls, new Set(['famille']), cat);
    expect(g).toHaveLength(3);
    const f = g.find(l => l.grp);
    expect(f.refs.map(r => r.id)).toEqual([1, 2]);
    expect(f.lts).toEqual(['parent', 'conjoint']);
  });
});
