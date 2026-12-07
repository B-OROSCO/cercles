import { describe, it, expect } from 'vitest';
import { capName, upperName, casingChanges, duplicates, mergePersons, inconsistencies } from '../src/quality.js';
import { norm } from '../src/model.js';

const P = (id, prenoms, nomFamille, x = {}) => ({ id, prenoms, nomFamille, cercles: [], ...x });
const L = (a, b, type) => ({ id: `${a}-${b}-${type}`, a, b, type, libelle: '' });
const data = o => norm({ cercles: [], evenements: [], liens: [], ...o });

describe('casse des noms', () => {
  it('prénoms composés et noms', () => {
    expect(capName('jean-MARIE')).toBe('Jean-Marie');
    expect(capName('marie thérèse')).toBe('Marie Thérèse');
    expect(capName("d'artagnan")).toBe("D'Artagnan");
    expect(upperName('de la Fontaine')).toBe('DE LA FONTAINE');
    expect(upperName('Métairie')).toBe('MÉTAIRIE');
  });
  it('liste les fiches à modifier', () => {
    const D = data({ personnes: [P('a', 'claire', 'Martin'), P('b', 'Paul', 'DURAND')] });
    expect(casingChanges(D).map(x => x.apres)).toEqual(['Claire MARTIN']);
  });
});

describe('doublons', () => {
  it('même nom, accents et tirets ignorés ; homonymes nés à des dates différentes écartés', () => {
    const D = data({ personnes: [P('a', 'Jean-Marie', 'Varoquier'), P('b', 'jean marie', 'VAROQUIER'), P('c', 'Brigitte', 'Varoquier', { naissance: '1950-01-01' }), P('d', 'Brigitte', 'Varoquier', { naissance: '1980-01-01' }), P('e', 'Hélène', 'Martin'), P('f', 'Helene', 'Martin')] });
    expect(duplicates(D).map(x => x.key).sort()).toEqual(['a|b', 'e|f']);
  });
  it('nom de naissance et prénom proche', () => {
    const D = data({ personnes: [P('a', 'Brigitte', 'Dupont', { nomNaissance: 'Varoquier' }), P('b', 'Brigitte', 'Varoquier'), P('c', 'Mathieu', 'Métairie'), P('d', 'Matthieu', 'Métairie')] });
    expect(duplicates(D).map(x => x.key).sort()).toEqual(['a|b', 'c|d']);
  });
  it('paire écartée ou déjà reliée : plus proposée', () => {
    const D = data({ personnes: [P('a', 'Paul', 'Roux'), P('b', 'Paul', 'Roux'), P('c', 'Léa', 'Roux'), P('d', 'Léa', 'Roux')], liens: [L('c', 'd', 'fratrie')], ignores: ['doublon:a|b'] });
    expect(duplicates(D)).toEqual([]);
  });
  it('fusion : champs, cercles, évènements, relations', () => {
    const D = data({ personnes: [P('a', 'Claire', 'Martin', { cercles: ['x'] }), P('b', 'Claire Marie', 'Martin', { naissance: '1990-02-03', cercles: ['y'] }), P('c', 'Paul', 'Martin')],
      evenements: [{ id: 'e', titre: 'Repas', participants: ['a', 'b', 'c'] }], liens: [L('c', 'a', 'parent'), L('c', 'b', 'parent'), L('a', 'b', 'autre')], rejets: ['b|c'] });
    mergePersons(D, 'a', 'b');
    const a = D.personnes.find(p => p.id === 'a');
    expect(D.personnes.length).toBe(2);
    expect(a.prenoms).toBe('Claire Marie'); expect(a.naissance).toBe('1990-02-03'); expect(a.cercles).toEqual(['x', 'y']);
    expect(D.evenements[0].participants).toEqual(['a', 'c']);
    expect(D.liens.map(l => `${l.a}>${l.b}:${l.type}`)).toEqual(['c>a:parent']);
    expect(D.rejets).toEqual(['a|c']);
  });
});

describe('incohérences', () => {
  const base = [P('gp', 'Louis', 'A', { naissance: '1930-01-01', genre: 'h' }), P('p', 'Jean', 'A', { naissance: '1960-01-01', genre: 'h' }), P('e', 'Luc', 'A', { naissance: '1990-01-01' }), P('f', 'Zoé', 'A', { naissance: '1992-01-01' })];
  const ok = [L('gp', 'p', 'parent'), L('p', 'e', 'parent'), L('p', 'f', 'parent'), L('e', 'f', 'fratrie'), L('gp', 'e', 'grandparent')];
  it('arbre cohérent : rien à signaler', () => {
    expect(inconsistencies(data({ personnes: base, liens: ok }))).toEqual([]);
  });
  it('parent plus jeune que l’enfant', () => {
    const r = inconsistencies(data({ personnes: base, liens: [L('e', 'p', 'parent')] }));
    expect(r.some(x => x.key.startsWith('age|') && x.niveau === 'erreur')).toBe(true);
  });
  it('génération contradictoire : frère et grand-parent', () => {
    const r = inconsistencies(data({ personnes: base.map(p => ({ ...p, naissance: '' })), liens: [...ok, L('gp', 'f', 'fratrie')] }));
    expect(r.filter(x => x.key.startsWith('gen|')).length).toBe(1);
  });
  it('cycle parent', () => {
    const r = inconsistencies(data({ personnes: base.map(p => ({ ...p, naissance: '' })), liens: [L('gp', 'p', 'parent'), L('p', 'e', 'parent'), L('e', 'gp', 'parent')] }));
    expect(r.some(x => x.key.startsWith('gen|'))).toBe(true);
  });
  it('décès avant naissance, enfant posthume, ignorés', () => {
    const ps = [P('m', 'Anne', 'B', { naissance: '1950-01-01', deces: '1980-01-01', genre: 'f' }), P('k', 'Eva', 'B', { naissance: '1985-01-01' }), P('z', 'Max', 'B', { naissance: '2000-01-01', deces: '1999-01-01' })];
    const r = inconsistencies(data({ personnes: ps, liens: [L('m', 'k', 'parent')] }));
    expect(r.map(x => x.key.split('|')[0]).sort()).toEqual(['deces', 'posth']);
    expect(inconsistencies(data({ personnes: ps, liens: [L('m', 'k', 'parent')], ignores: r.map(x => 'incoh:' + x.key) }))).toEqual([]);
  });
});

import { duplicateLinks, cleanLinks } from '../src/quality.js';
describe('liens en double', () => {
  const base = () => ({ personnes: ['a', 'b', 'c'].map(id => ({ id, nom: id.toUpperCase(), dates: [] })), ignores: [], liens: [
    { id: '1', a: 'a', b: 'b', type: 'conjoint', libelle: '' },
    { id: '2', a: 'b', b: 'a', type: 'conjoint', libelle: 'mariés' },
    { id: '3', a: 'a', b: 'b', type: 'famille', libelle: '' },
    { id: '4', a: 'a', b: 'c', type: 'parent', libelle: '' },
    { id: '5', a: 'c', b: 'a', type: 'parent', libelle: '' }, // contradiction : laissée aux incohérences
    { id: '6', a: 'b', b: 'c', type: 'ami', libelle: '' },
    { id: '7', a: 'b', b: 'c', type: 'collegue', libelle: '' },
  ] });
  it('repère les doublons et les liens vagues redondants', () => {
    const g = duplicateLinks(base());
    expect(g).toHaveLength(1);
    expect(g[0].garder.map(l => l.id)).toEqual(['2']);
    expect(g[0].retirer.map(x => x.lien.id).sort()).toEqual(['1', '3']);
  });
  it('retire les liens en trop et respecte « garder tels quels »', () => {
    const D = base(); expect(cleanLinks(D)).toBe(2);
    expect(D.liens.map(l => l.id)).toEqual(['2', '4', '5', '6', '7']);
    const E = base(); E.ignores = ['lien:a|b']; expect(duplicateLinks(E)).toEqual([]);
  });
  it('ne retire pas un lien partagé en lecture seule', () => {
    const D = base(); D.liens[0]._o = 9; D.liens[1]._o = 9;
    const g = duplicateLinks(D)[0];
    expect(g.retirer.map(x => x.lien.id)).toEqual(['3']);
  });
});
