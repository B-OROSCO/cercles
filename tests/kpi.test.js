import { describe, it, expect } from 'vitest';
import { kpis } from '../src/kpi.js';
import { sample } from '../src/model.js';

describe('indicateurs', () => {
  it('compte personnes, cercles, évènements et liens de l\'exemple', () => {
    const D = sample(), K = kpis(D, new Date(2026, 11, 6));
    expect(K.tuiles.personnes).toBe(D.personnes.length);
    expect(K.tuiles.evenements).toBe(D.evenements.length);
    expect(K.tuiles.liens).toBe(D.liens.length);
    expect(K.tuiles.femmes + K.tuiles.hommes).toBeLessThanOrEqual(D.personnes.length);
    expect(K.parCercle).toHaveLength(D.cercles.length);
    expect(K.parAnnee.reduce((n, x) => n + x.n, 0)).toBe(D.evenements.filter(e => e.date).length);
    expect(K.connectes.length).toBeLessThanOrEqual(8);
  });
  it('fonctionne sur des données vides', () => {
    const K = kpis({ cercles: [], personnes: [], evenements: [], liens: [], rejets: [] });
    expect(K.tuiles.ageMoyen).toBeNull();
    expect(K.parAnnee).toEqual([]);
  });
});
