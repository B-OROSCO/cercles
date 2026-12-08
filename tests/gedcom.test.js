import { describe, it, expect } from 'vitest';
import { toGedcom, parseGedcom, toGedDate, fromGedDate } from '../src/gedcom.js';

const D = {
  personnes: [
    { id: 'j', prenoms: 'Jacques', nomFamille: 'MARTIN', genre: 'h', naissance: '1958-08-30', deces: '', dates: [{ type: 'mariage', date: '1985-06-01', avec: 'h' }] },
    { id: 'h', prenoms: 'Hélène', nomFamille: 'MARTIN', nomNaissance: 'DURAND', genre: 'f', naissance: '1961-02-11', deces: '', dates: [] },
    { id: 'c', prenoms: 'Claire', nomFamille: 'MARTIN', genre: 'f', naissance: '--03-14', deces: '', dates: [] },
  ],
  liens: [{ a: 'j', b: 'h', type: 'conjoint' }, { a: 'j', b: 'c', type: 'parent' }, { a: 'h', b: 'c', type: 'parent' }],
};
describe('GEDCOM', () => {
  it('convertit les dates', () => {
    expect(toGedDate('1961-02-11')).toBe('11 FEB 1961');
    expect(toGedDate('--03-14')).toBe('14 MAR');
    expect(fromGedDate('11 FEB 1961')).toEqual({ date: '1961-02-11' });
    expect(fromGedDate('ABT 1930')).toEqual({ date: '', texte: 'vers 1930' });
  });
  it('exporte puis relit personnes, couple, mariage et filiation', () => {
    const g = toGedcom(D, { now: new Date('2026-12-09') });
    expect(g).toContain('1 NAME Hélène /MARTIN/');
    expect(g).toContain('1 HUSB @I1@');
    const r = parseGedcom(g);
    expect(r.personnes.map(p => [p.prenoms, p.nomFamille, p.genre, p.naissance])).toEqual([['Jacques', 'MARTIN', 'h', '1958-08-30'], ['Hélène', 'MARTIN', 'f', '1961-02-11'], ['Claire', 'MARTIN', 'f', '']]);
    expect(r.personnes[1].nomNaissance).toBe('DURAND');
    expect(r.couples).toEqual([{ a: '@I1@', b: '@I2@', mariage: '1985-06-01' }]);
    expect(r.parents).toHaveLength(2);
  });
  it('lit un GEDCOM d’un autre logiciel', () => {
    const r = parseGedcom('0 HEAD\n0 @P1@ INDI\n1 NAME Marie /Curie/\n1 SEX F\n1 BIRT\n2 DATE 7 NOV 1867\n1 DEAT\n2 DATE 4 JUL 1934\n0 @P2@ INDI\n1 NAME Pierre /Curie/\n1 SEX M\n0 @F1@ FAM\n1 HUSB @P2@\n1 WIFE @P1@\n0 TRLR');
    expect(r.personnes[0]).toMatchObject({ prenoms: 'Marie', nomFamille: 'Curie', genre: 'f', naissance: '1867-11-07', deces: '1934-07-04' });
    expect(r.couples).toEqual([{ a: '@P2@', b: '@P1@', mariage: '' }]);
  });
});
