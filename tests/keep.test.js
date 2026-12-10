import { describe, it, expect } from 'vitest';
import { restoreInto, snapshot } from '../src/keep.js';
describe('réglages gardés', () => {
  it('garde les ensembles et ignore les champs inconnus ou de mauvais genre', () => {
    const o = { a: new Set(['x']), b: 'liste', n: 1, sel: 'p1' };
    const s = JSON.parse(JSON.stringify(snapshot({ a: new Set(['y', 'z']), b: 'mois', n: 'oops', z: 3, sel: 'p2' }, ['sel'])));
    restoreInto(o, s);
    expect([...o.a]).toEqual(['y', 'z']); expect(o.b).toBe('mois'); expect(o.n).toBe(1); expect(o.sel).toBe('p1'); expect('z' in o).toBe(false);
  });
});
