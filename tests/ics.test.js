import { describe, it, expect } from 'vitest';
import { icsCalendar } from '../src/ics.js';

describe('agenda iCal', () => {
  it('anniversaires de naissance et de mariage, sans les divorcés ni les défunts', () => {
    const t = icsCalendar([
      { id: 'a', nom: 'Anne', naissance: '1980-02-29', dates: [{ type: 'mariage', date: '2005-06-12', avec: 'b' }] },
      { id: 'b', nom: 'Paul', naissance: '--03-04', dates: [{ type: 'mariage', date: '2005-06-12', avec: 'a' }] },
      { id: 'c', nom: 'Luc', naissance: '1950-01-01', deces: '2010-01-01', dates: [] },
      { id: 'd', nom: 'Eve', naissance: '', dates: [{ type: 'mariage', date: '1990-05-05', avec: 'e' }, { type: 'divorce', date: '2000-01-01', avec: 'e' }] },
    ], new Date('2026-01-01T00:00:00Z'));
    expect(t).toContain('DTSTART;VALUE=DATE:19800228');
    expect(t).toContain('DTSTART;VALUE=DATE:20000304');
    expect(t.match(/Anniversaire de mariage de Anne et Paul/g)).toHaveLength(2); // titre + rappel, une seule fois
    expect(t).not.toContain('Luc');
    expect(t).not.toContain('Eve');
    expect(t.split('\r\n').every(l => l.length <= 75)).toBe(true);
  });
});
