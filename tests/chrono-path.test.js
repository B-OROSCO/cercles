import { describe, it, expect } from 'vitest';
import { timeline } from '../src/timeline.js';
import { shortestPath } from '../src/path.js';

const D = {
  cercles: [{ id: 'fam', nom: 'Famille', parent: '' }, { id: 'pro', nom: 'Travail', parent: '' }],
  personnes: [
    { id: 'a', nom: 'A', cercles: ['fam'], naissance: '1950-03-02', deces: '', dates: [{ type: 'mariage', date: '1975-06-12', avec: 'b' }] },
    { id: 'b', nom: 'B', cercles: ['fam'], naissance: '--04-05', deces: '2020-01-01', dates: [{ type: 'mariage', date: '1975-06-12', avec: 'a' }] },
    { id: 'c', nom: 'C', cercles: ['fam'], naissance: '1980-01-01', dates: [] },
    { id: 'd', nom: 'D', cercles: ['pro'], naissance: '', dates: [{ type: 'emmenagement', date: '2010-09-01' }] },
    { id: 'e', nom: 'E', cercles: [], dates: [] },
  ],
  liens: [{ id: 'l1', a: 'a', b: 'c', type: 'parent' }, { id: 'l2', a: 'a', b: 'b', type: 'conjoint' }],
  evenements: [{ id: 'ev', titre: 'Pot', date: '2015-05-05', participants: ['c', 'd'], cercle: 'pro' }],
};
describe('chronologie', () => {
  it('liste les dates connues une seule fois, dans l\'ordre', () => {
    const t = timeline(D);
    expect(t.map(x => `${x.annee} ${x.kind}`)).toEqual(['1950 naissance', '1975 union', '1980 naissance', '2010 vie', '2015 evenement', '2020 deces']);
  });
  it('filtre par cercle, personne et type', () => {
    expect(timeline(D, { cer: 'pro' }).map(x => x.kind)).toEqual(['vie', 'evenement']);
    expect(timeline(D, { personne: 'b' }).map(x => x.kind)).toEqual(['union', 'deces']);
    expect(timeline(D, { kinds: new Set(['naissance']) })).toHaveLength(2);
  });
});
describe('chemin entre deux personnes', () => {
  it('passe par les liens puis les évènements', () => {
    const s = shortestPath(D, 'b', 'd');
    expect(s.map(x => `${x.from}>${x.to}:${x.lien ? 'lien' : 'ev'}`)).toEqual(['b>a:lien', 'a>c:lien', 'c>d:ev']);
    expect(shortestPath(D, 'a', 'e')).toBe(null);
    expect(shortestPath(D, 'a', 'a')).toEqual([]);
    expect(shortestPath(D, 'b', 'd', { evenements: false })).toBe(null);
  });
});
