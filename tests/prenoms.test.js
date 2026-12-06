import { describe, it, expect } from 'vitest';
import { normPerson, firstName } from '../src/model.js';
import { familyLayout } from '../src/familytree.js';

describe('prénoms séparés par des virgules', () => {
  it('seul le premier sert de prénom d’usage', () => {
    expect(firstName('Jean-Marie, Pierre, Louis')).toBe('Jean-Marie');
    expect(firstName('Léa Miya')).toBe('Léa');
    expect(firstName('Marie Claire, Anne')).toBe('Marie Claire');
    const p = normPerson({ prenoms: 'Benoît ,Marie,  Joseph,', nomFamille: 'OROSCO' });
    expect(p.prenoms).toBe('Benoît, Marie, Joseph');
    expect(p.nom).toBe('Benoît OROSCO');
  });
});

describe('arbre : ascendants et descendants propres', () => {
  const ids = ['gp', 'gm', 'p', 'm', 'oncle', 'cousin', 'moi', 'soeur', 'conj', 'enfant', 'neveu'];
  const L = (a, b, type) => ({ a, b, type });
  const D = { personnes: ids.map(id => ({ id })), liens: [
    L('gp', 'p', 'parent'), L('gm', 'p', 'parent'), L('gp', 'oncle', 'parent'), L('gm', 'oncle', 'parent'), L('oncle', 'cousin', 'parent'),
    L('p', 'moi', 'parent'), L('m', 'moi', 'parent'), L('p', 'soeur', 'parent'), L('m', 'soeur', 'parent'), L('soeur', 'neveu', 'parent'),
    L('moi', 'conj', 'conjoint'), L('moi', 'enfant', 'parent'), L('conj', 'enfant', 'parent'), L('gp', 'gm', 'conjoint'), L('p', 'm', 'conjoint')] };
  it('sans collatéraux', () => {
    const n = familyLayout(D, 'moi', 5, 5, { mode: 'lignee' }).nodes.map(x => x.id).sort();
    expect(n).toEqual(['conj', 'enfant', 'gm', 'gp', 'm', 'moi', 'p']);
  });
  it('sans conjoints par alliance', () => {
    const n = familyLayout(D, 'moi', 5, 5, { mode: 'lignee', allies: false }).nodes.map(x => x.id).sort();
    expect(n).toEqual(['enfant', 'gm', 'gp', 'm', 'moi', 'p']);
  });
});
