import { describe, it, expect } from 'vitest';
import { sortPeople, personLabel } from '../src/psort.js';
import { LINK_TYPES, byLinkCat, linkCat } from '../src/model.js';

const P = [{ id: '1', nom: 'Zoé ARNAUD', prenoms: 'Zoé', nomFamille: 'Arnaud' }, { id: '2', nom: 'Adèle MARTIN', prenoms: 'Adèle, Marie', nomFamille: 'Martin' }, { id: '3', nom: 'Bob', prenoms: '', nomFamille: '', surnom: 'Bob' }];
describe('tri des personnes', () => {
  it('par prénom ou par nom', () => {
    expect(sortPeople(P, 'prenom').map(p => p.id)).toEqual(['2', '3', '1']);
    expect(sortPeople(P, 'nom').map(p => p.id)).toEqual(['1', '3', '2']);
    expect(personLabel(P[1], 'nom')).toBe('MARTIN Adèle');
    expect(personLabel(P[1], 'prenom')).toBe('Adèle MARTIN');
  });
});
describe('catégories de liens', () => {
  it('chaque type a une catégorie', () => {
    expect(LINK_TYPES.every(t => ['famille', 'pro', 'autre'].includes(t.cat))).toBe(true);
    expect(linkCat('manager')).toBe('pro');
    expect(byLinkCat([{ t: 'ami' }, { t: 'parent' }, { t: 'collegue' }], x => x.t).map(([c, l]) => `${c.id}:${l.length}`)).toEqual(['famille:1', 'pro:1', 'autre:1']);
  });
});
