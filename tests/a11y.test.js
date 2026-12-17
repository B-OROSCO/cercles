import { describe, it, expect } from 'vitest';
import { nearestInDirection } from '../src/a11y.js';

describe('nearestInDirection', () => {
  const o = { x: 0, y: 0 }, r = { x: 100, y: 5 }, rFar = { x: 300, y: 0 }, d = { x: 0, y: 80 }, diag = { x: 60, y: 60 };
  const pts = [o, r, rFar, d, diag];
  it('choisit le plus proche dans l\'axe', () => {
    expect(nearestInDirection(o, pts, [1, 0])).toBe(r);
    expect(nearestInDirection(o, pts, [0, 1])).toBe(d);
  });
  it('ignore ce qui est derrière', () => {
    expect(nearestInDirection(o, pts, [-1, 0])).toBeNull();
    expect(nearestInDirection(rFar, pts, [1, 0])).toBeNull();
  });
  it('préfère l\'axe à une diagonale un peu plus proche', () => {
    expect(nearestInDirection(o, [o, { x: 50, y: 45 }, { x: 70, y: 0 }], [1, 0])).toEqual({ x: 70, y: 0 });
  });
});
