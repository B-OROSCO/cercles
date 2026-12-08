import { describe, it, expect } from 'vitest';
import { normVis, visOf, visIcon } from '../src/visibility.js';
import { normPerson } from '../src/model.js';

describe('visibilité', () => {
  it('vaut standard par défaut', () => {
    expect(normVis('')).toBe('standard');
    expect(normVis('xx')).toBe('standard');
    expect(visOf({ visibilite: 'haute' })).toBe('haute');
    expect(normPerson({ nom: 'Anne MARTIN' }).visibilite).toBe('standard');
    expect(normPerson({ nom: 'Anne MARTIN', visibilite: 'basse' }).visibilite).toBe('basse');
  });
  it('dessine trois icônes différentes', () => {
    expect(new Set(['basse', 'standard', 'haute'].map(v => visIcon(v))).size).toBe(3);
  });
});
