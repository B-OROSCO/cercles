import { describe, it, expect } from 'vitest';
import { normPerson, birthNameText, searchText } from '../src/model.js';
import { parseCSV, parseVCard } from '../src/contacts.js';
import { applyTable, EMPTY } from '../src/table.js';

describe('nom de naissance', () => {
  it('est gardé s\'il diffère du nom de famille', () => {
    const p = normPerson({ prenoms: 'Claire', nomFamille: 'Martin', nomNaissance: ' Dupont ', genre: 'f' });
    expect(p.nomNaissance).toBe('Dupont');
    expect(birthNameText(p)).toBe('née Dupont');
    expect(searchText(p)).toContain('Dupont');
    expect(normPerson({ nomFamille: 'Martin', nomNaissance: 'martin' }).nomNaissance).toBe('');
  });
  it('vient des contacts (CSV et vCard)', () => {
    const [c] = parseCSV('First Name,Last Name,Maiden Name,Anniversary\nClaire,Martin,Dupont,1999-06-12\n');
    expect(c.nomNaissance).toBe('Dupont');
    expect(c.dates).toEqual([{ type: 'mariage', date: '1999-06-12' }]);
    const [v] = parseVCard('BEGIN:VCARD\nVERSION:3.0\nN:Martin;Claire;;;\nX-MAIDENNAME:Dupont\nEND:VCARD\n');
    expect(v.nomNaissance).toBe('Dupont');
  });
});

describe('filtre par liste', () => {
  const cols = [{ label: 'Genre', choices: true, get: r => r.g }];
  const rows = [{ g: 'Homme' }, { g: 'Femme' }, { g: '' }];
  it('valeur exacte, ou cases vides', () => {
    expect(applyTable(cols, rows, { f: { 0: 'Homme' } })).toEqual([{ g: 'Homme' }]);
    expect(applyTable(cols, rows, { f: { 0: EMPTY } })).toEqual([{ g: '' }]);
    expect(applyTable(cols, rows, { f: {} })).toHaveLength(3);
  });
});

describe('colonnes Conjoint et Parents', () => {
  it('sont lues pour créer les liens après l\'import', () => {
    const [c] = parseCSV('Prénom;Nom;Conjoint;Parents\nDenis;Varoquier;Brigitte Varoquier;Pascal Varoquier et Marie-Thérèse Varoquier\n');
    expect(c.conjoint).toBe('Brigitte Varoquier');
    expect(c.parents).toEqual(['Pascal Varoquier', 'Marie-Thérèse Varoquier']);
  });
});
