import { describe, it, expect } from 'vitest';
import { familyLayout } from '../src/familytree.js';

const P = ['pi', 'ma', 'he', 'pa', 'ja', 'cl', 'th', 'an', 'le', 'ka', 'em', 'x', 'so', 'zo'].map(id => ({ id, nom: id }));
const L = [['pi', 'ma', 'conjoint'], ['pi', 'he', 'parent'], ['ma', 'he', 'parent'], ['pi', 'pa', 'parent'], ['ma', 'pa', 'parent'],
  ['he', 'ja', 'conjoint'], ['he', 'cl', 'parent'], ['ja', 'cl', 'parent'], ['he', 'th', 'parent'], ['ja', 'th', 'parent'],
  ['pa', 'an', 'conjoint'], ['pa', 'le', 'parent'], ['an', 'le', 'parent'], ['cl', 'ka', 'conjoint'], ['cl', 'em', 'parent'], ['ka', 'em', 'parent'],
  ['cl', 'x', 'collegue'], ['so', 'zo', 'fratrie']].map(([a, b, type], i) => ({ id: 'l' + i, a, b, type }));
const D = { personnes: P, liens: L };

describe('arbre familial', () => {
  const T = familyLayout(D, 'cl');
  const at = id => T.nodes.find(n => n.id === id);
  it('range chacun dans sa génération', () => {
    expect(at('cl').gen).toBe(0);
    expect([at('he').gen, at('ja').gen, at('pa').gen]).toEqual([-1, -1, -1]);
    expect([at('pi').gen, at('ma').gen]).toEqual([-2, -2]);
    expect([at('th').gen, at('ka').gen, at('le').gen]).toEqual([0, 0, 0]);
    expect(at('em').gen).toBe(1);
  });
  it('ignore les liens non familiaux et les autres familles', () => {
    expect(at('x')).toBeUndefined();
    expect(at('so')).toBeUndefined();
  });
  it('garde les couples côte à côte et sans chevauchement', () => {
    for (const [a, b] of T.couples) expect(Math.abs(at(a).x - at(b).x)).toBeLessThanOrEqual(1.0001);
    for (const g of new Set(T.nodes.map(n => n.gen))) {
      const xs = T.nodes.filter(n => n.gen === g).map(n => n.x).sort((a, b) => a - b);
      for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeGreaterThanOrEqual(0.999);
    }
  });
  it('trace un seul trait par enfant d’un couple', () => {
    expect(T.filiations.filter(f => f.child === 'cl')).toEqual([{ parents: ['he', 'ja'], child: 'cl' }]);
    expect(T.couples).toContainEqual(['he', 'ja']);
  });
  it('limite le nombre de générations', () => {
    expect(familyLayout(D, 'em', 1, 1).nodes.some(n => n.id === 'he')).toBe(false);
  });
  it('relie une fratrie sans parents connus', () => {
    expect(familyLayout(D, 'so').fratries).toEqual([['so', 'zo']]);
  });
});
