import { describe, it, expect } from 'vitest';
import { monthWeeks, birthdaysIn, byDay } from '../src/calendar.js';

describe('calendrier', () => {
  it('construit les semaines d’un mois à partir du lundi', () => {
    const w = monthWeeks(2026, 11); // décembre 2026 : commence un mardi
    expect(w[0][0]).toMatchObject({ date: '2026-11-30', dansMois: false });
    expect(w[0][1]).toMatchObject({ date: '2026-12-01', jour: 1, dansMois: true });
    expect(w.at(-1).some(d => d.date === '2026-12-31')).toBe(true);
    expect(w.every(x => x.length === 7)).toBe(true);
  });
  it('n’ajoute pas de semaine vide', () => {
    expect(monthWeeks(2021, 1)).toHaveLength(4); // février 2021 : du lundi 1er au dimanche 28
  });
  it('place les anniversaires dans l’année', () => {
    const r = birthdaysIn([{ id: 'a', naissance: '1990-03-14' }, { id: 'b', naissance: '--02-29' }, { id: 'c', naissance: '2030-01-01' }, { id: 'd', naissance: '' }, { id: 'e', naissance: '1930-05-05', deces: '2000-01-01' }], 2027);
    expect(r).toEqual([{ date: '2027-03-14', id: 'a', age: 37 }, { date: '2027-02-28', id: 'b', age: null }]);
  });
  it('regroupe par jour', () => {
    expect(byDay([{ date: '2026-01-01' }, { date: '2026-01-01' }, { date: '' }]).get('2026-01-01')).toHaveLength(2);
  });
});
