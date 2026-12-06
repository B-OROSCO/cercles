import { describe, it, expect } from 'vitest';
import { snapshot, diff, chunks, applySent } from '../src/server.js';

const base = () => ({ cercles: [{ id: 'c1', nom: 'Famille' }], personnes: [{ id: 'p1', nom: 'Anne' }, { id: 'p2', nom: 'Paul' }], evenements: [], liens: [], masques: [], rejets: [] });

describe('synchronisation', () => {
  it('ne renvoie rien sans changement', () => {
    const D = base(); expect(diff(snapshot(D), D)).toBeNull();
  });
  it('repère ajouts, modifications, suppressions et préférences', () => {
    const D = base(), s = snapshot(D);
    D.personnes[0].nom = 'Anne M.'; D.personnes.splice(1, 1); D.liens.push({ id: 'l1', a: 'p1', b: 'p3' }); D.masques.push('p9');
    const d = diff(s, D);
    expect(d.upsert.personnes.map(p => p.id)).toEqual(['p1']);
    expect(d.upsert.liens.map(p => p.id)).toEqual(['l1']);
    expect(d.delete.personnes).toEqual(['p2']);
    expect(d.prefs).toEqual({ masques: ['p9'], rejets: [], ignores: [] });
    applySent(s, d);
    expect(diff(s, D)).toBeNull();
  });
  it('découpe les gros envois sans rien perdre', () => {
    const D = base(), s = snapshot({ ...base(), personnes: [], cercles: [] });
    for (let i = 0; i < 10; i++) D.personnes.push({ id: 'x' + i, photo: 'a'.repeat(1000) });
    const parts = chunks(diff(s, D), 2500);
    expect(parts.length).toBeGreaterThan(3);
    for (const p of parts) applySent(s, p);
    expect(diff(s, D)).toBeNull();
  });
});
