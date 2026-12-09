import { describe, it, expect } from 'vitest';
import { sortByOrder } from '../src/blocks.js';
describe('ordre des blocs', () => {
  it('applique l\'ordre gardé et place les nouveaux blocs ensuite', () => {
    expect(sortByOrder(['Cercles', 'Visibilité', 'Affichage', 'Période'], ['Période', 'Cercles'])).toEqual(['Période', 'Cercles', 'Visibilité', 'Affichage']);
    expect(sortByOrder(['A', 'B'], [])).toEqual(['A', 'B']);
  });
});
