import { describe, it, expect } from 'vitest';
import { syncUnions, unionMismatches, fillMissingUnions, setUnionDates } from '../src/unions.js';
import { inconsistencies } from '../src/quality.js';

const mk = () => ({ personnes: [{ id: 'a', nom: 'A', dates: [] }, { id: 'b', nom: 'B', dates: [] }, { id: 'c', nom: 'C', dates: [] }], liens: [], ignores: [] });
const P = (D, id) => D.personnes.find(p => p.id === id);
const of = (p, t) => p.dates.filter(d => d.type === t).map(d => `${d.date}>${d.avec}`);

describe('dates de couple', () => {
  it('reporte un mariage et un divorce saisis sur une fiche', () => {
    const D = mk(); const a = P(D, 'a');
    a.dates = [{ id: '1', type: 'mariage', date: '1990-06-12', avec: 'b' }, { id: '2', type: 'divorce', date: '2005-01-03', avec: '' }];
    syncUnions(D, a, []);
    expect(of(a, 'divorce')).toEqual(['2005-01-03>b']); // divorce rattaché au seul conjoint
    expect(of(P(D, 'b'), 'mariage')).toEqual(['1990-06-12>a']);
    expect(of(P(D, 'b'), 'divorce')).toEqual(['2005-01-03>a']);
  });
  it('reporte une date changée ou retirée', () => {
    const D = mk(); const a = P(D, 'a');
    a.dates = [{ id: '1', type: 'mariage', date: '1990-06-12', avec: 'b' }]; syncUnions(D, a, []);
    const before = a.dates; a.dates = [{ id: '1', type: 'mariage', date: '1991-06-12', avec: 'b' }]; syncUnions(D, a, before);
    expect(of(P(D, 'b'), 'mariage')).toEqual(['1991-06-12>a']);
    const b2 = a.dates; a.dates = []; syncUnions(D, a, b2);
    expect(P(D, 'b').dates).toEqual([]);
  });
  it("ne touche pas à la fiche du conjoint si la date n'a pas changé", () => {
    const D = mk(); P(D, 'a').dates = [{ id: '1', type: 'mariage', date: '1990-06-12', avec: 'b' }]; P(D, 'b').dates = [{ id: '2', type: 'mariage', date: '1990-06-13', avec: 'a' }];
    expect(syncUnions(D, P(D, 'a'), P(D, 'a').dates)).toBe(0);
    expect(of(P(D, 'b'), 'mariage')).toEqual(['1990-06-13>a']);
  });
  it("à l'import, complète sans écraser", () => {
    const D = mk(); P(D, 'a').dates = [{ id: '1', type: 'mariage', date: '1990-06-12', avec: 'b' }, { id: '3', type: 'pacs', date: '2010-02-02', avec: 'c' }]; P(D, 'b').dates = [{ id: '2', type: 'mariage', date: '1990-06-13', avec: 'a' }];
    syncUnions(D, P(D, 'a'), null);
    expect(of(P(D, 'b'), 'mariage')).toEqual(['1990-06-13>a']);
    expect(of(P(D, 'c'), 'pacs')).toEqual(['2010-02-02>a']);
  });
  it('repère, signale et corrige les écarts', () => {
    const D = mk(); P(D, 'a').dates = [{ id: '1', type: 'mariage', date: '1990-06-12', avec: 'b' }, { id: '4', type: 'divorce', date: '2001-01-01', avec: 'b' }]; P(D, 'b').dates = [{ id: '2', type: 'mariage', date: '1990-06-13', avec: 'a' }];
    const m = unionMismatches(D);
    expect(m.map(x => x.type).sort()).toEqual(['divorce', 'mariage']);
    const inc = inconsistencies(D).filter(x => x.key.startsWith('union|'));
    expect(inc.find(x => x.union.type === 'mariage').niveau).toBe('erreur');
    expect(inc.find(x => x.union.type === 'divorce').union.copy).toBe('a');
    expect(inc.find(x => x.union.type === 'divorce').texte).toContain('date de divorce');
    expect(fillMissingUnions(D)).toBe(1);
    expect(of(P(D, 'b'), 'divorce')).toEqual(['2001-01-01>a']);
    setUnionDates(D, 'a', 'b', 'mariage', ['1990-06-12']);
    expect(unionMismatches(D)).toEqual([]);
  });
});
