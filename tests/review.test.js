import { describe, it, expect } from 'vitest';
import { deducedPairs, confirmLink, pairKey } from '../src/review.js';

const P = ['pi', 'he', 'pa', 'cl', 'th', 'lu'].map(id => ({ id, nom: id, genre: { pi: 'h', he: 'f', pa: 'h', cl: 'f', th: 'h', lu: 'f' }[id] }));
const L = [['pi', 'he', 'parent'], ['pi', 'pa', 'parent'], ['he', 'cl', 'parent'], ['he', 'th', 'parent'], ['th', 'lu', 'conjoint']]
  .map(([a, b, type], i) => ({ id: 'l' + i, a, b, type, libelle: '' }));

describe('revue des parentés', () => {
  it('liste chaque parenté déduite une seule fois, l’aîné en sujet', () => {
    const r = deducedPairs({ personnes: P, liens: L });
    const find = (x, y) => r.find(p => p.key === pairKey(x, y));
    expect(find('pi', 'cl')).toMatchObject({ a: 'cl', b: 'pi', label: 'grand-père' });
    expect(find('pa', 'cl')).toMatchObject({ a: 'cl', b: 'pa', label: 'oncle' }); // oncle / tante : proposé (2 rangs en latéral au plus)
    expect(find('cl', 'th').label).toMatch(/frère|sœur/);
    expect(find('he', 'lu').label).toBe('belle-mère');
    expect(r.filter(p => p.key === pairKey('pi', 'cl'))).toHaveLength(1);
  });
  it('n’affiche plus une parenté confirmée ou rejetée', () => {
    const D = { personnes: P, liens: [...L, { id: 'x', a: 'cl', b: 'th', type: 'fratrie', libelle: '' }], rejets: [pairKey('pa', 'cl')] };
    const keys = deducedPairs(D).map(p => p.key);
    expect(keys).not.toContain(pairKey('cl', 'th'));
    expect(keys).not.toContain(pairKey('pa', 'cl'));
    expect(keys).toContain(pairKey('pi', 'th'));
  });
  it('transforme une parenté en relation enregistrée', () => {
    expect(confirmLink('cl', 'pi', 'grand-père')).toEqual({ a: 'pi', b: 'cl', type: 'grandparent', libelle: '' });
    expect(confirmLink('cl', 'he', 'mère')).toEqual({ a: 'he', b: 'cl', type: 'parent', libelle: '' });
    expect(confirmLink('cl', 'th', 'frère')).toEqual({ a: 'cl', b: 'th', type: 'fratrie', libelle: '' });
    expect(confirmLink('cl', 'pa', 'oncle')).toEqual({ a: 'pa', b: 'cl', type: 'famille', libelle: 'oncle' });
    expect(confirmLink('th', 'hu', 'demi-frère')).toEqual({ a: 'th', b: 'hu', type: 'fratrie', libelle: 'demi-frère' });
  });
});
