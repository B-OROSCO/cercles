import { describe, it, expect } from 'vitest';
import { circleTree, inCircle, normDates, norm, dateLabel } from '../src/model.js';
import { unionsIn } from '../src/calendar.js';

const C = [{ id: 'fam' }, { id: 'mart', parent: 'fam' }, { id: 'dur', parent: 'fam' }, { id: 'cous', parent: 'mart' }, { id: 'pro' }];

describe('cercles imbriqués', () => {
  it('ordre, profondeur, descendants, ancêtres', () => {
    const T = circleTree(C);
    expect(T.order.map(c => c.id)).toEqual(['fam', 'mart', 'cous', 'dur', 'pro']);
    expect(T.depth('cous')).toBe(2);
    expect([...T.desc('fam')].sort()).toEqual(['cous', 'dur', 'fam', 'mart']);
    expect(T.anc('cous')).toEqual(['mart', 'fam']);
    expect(inCircle(T, { cercles: ['cous'] }, 'fam')).toBe(true);
    expect(inCircle(T, { cercles: ['pro'] }, 'fam')).toBe(false);
  });
  it('ignore les boucles et les parents inconnus', () => {
    const T = circleTree([{ id: 'a', parent: 'b' }, { id: 'b', parent: 'a' }, { id: 'c', parent: 'zz' }]);
    expect(T.order.map(c => c.id).sort()).toEqual(['a', 'b', 'c']);
    expect(T.parent('c')).toBe('');
  });
  it('garde le parent à la normalisation', () => {
    expect(norm({ cercles: [{ id: 'x', parent: 'y' }] }).cercles[0].parent).toBe('y');
  });
});

describe('autres dates', () => {
  it('normalise et trie, ignore les types inconnus', () => {
    const d = normDates([{ type: 'diplome', date: '01/07/2010' }, { type: 'mariage', date: '1999-06-12', avec: 'p2' }, { type: 'zz', date: '2000-01-01' }, { type: 'autre', date: '03/04', libelle: ' Arrivée ' }]);
    expect(d.map(x => x.type)).toEqual(['mariage', 'diplome', 'autre']);
    expect(d[0].avec).toBe('p2');
    expect(dateLabel(d[2])).toBe('Arrivée');
  });
  it('anniversaires de mariage : une fois par couple, pas après divorce ou décès', () => {
    const P = [
      { id: 'a', dates: [{ type: 'mariage', date: '2000-06-10', avec: 'b' }] },
      { id: 'b', dates: [{ type: 'mariage', date: '2000-06-10', avec: 'a' }] },
      { id: 'c', dates: [{ type: 'mariage', date: '1990-05-01', avec: 'd' }, { type: 'divorce', date: '2005-01-01', avec: 'd' }] },
      { id: 'd' },
      { id: 'e', deces: '2010-01-01', dates: [{ type: 'mariage', date: '1960-01-01' }] },
    ];
    const u = unionsIn(P, 2026);
    expect(u).toHaveLength(1);
    expect(u[0]).toMatchObject({ date: '2026-06-10', ans: 26 });
  });
});
