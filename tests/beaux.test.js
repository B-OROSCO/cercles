import { describe, it, expect } from 'vitest';
import { impliedParents } from '../src/kinship.js';
import { parseContacts } from '../src/contacts.js';

describe('beaux-parents', () => {
  it('colonne Beaux-parents lue', () => {
    const [c] = parseContacts('Prénom;Nom;Parents;Beaux-parents\nEléonore;Mainsant;Saltanat Dootalieva;Olivier Mainsant\n', 'x.csv');
    expect(c.parents).toEqual(['Saltanat Dootalieva']);
    expect(c.beaux).toEqual(['Olivier Mainsant']);
  });
  it('un beau-parent enregistré n’est pas déduit comme parent', () => {
    const D = { personnes: [{ id: 's' }, { id: 'o' }, { id: 'e' }], liens: [{ a: 's', b: 'o', type: 'conjoint' }, { a: 's', b: 'e', type: 'parent' }] };
    expect(impliedParents(D)).toEqual([['o', 'e']]);
    D.liens.push({ a: 'e', b: 'o', type: 'famille', libelle: 'beau-père' });
    expect(impliedParents(D)).toEqual([]);
  });
});
