import { describe, it, expect } from 'vitest';
import { normPDate, pdateText, pdateField, normPortraits, ageAt, ageText, ageGrid, bucketText } from '../src/portraits.js';
import { normPerson, fileIds } from '../src/model.js';
import { mergePersons } from '../src/quality.js';

describe('dates de portrait', () => {
  it('accepte année, mois/année et date complète', () => {
    expect(normPDate('1987')).toBe('1987');
    expect(normPDate('vers 1987')).toBe('1987');
    expect(normPDate('06/1987')).toBe('1987-06');
    expect(normPDate('1987-6')).toBe('1987-06');
    expect(normPDate('12/06/1987')).toBe('1987-06-12');
    expect(normPDate('1987-06-12')).toBe('1987-06-12');
    expect(normPDate('13/1987')).toBe('');
    expect(normPDate('bientôt')).toBe('');
  });
  it('affiche et réédite', () => {
    expect(pdateText('1987-06')).toBe('juin 1987');
    expect(pdateText('1987-06-12')).toBe('12/06/1987');
    expect(pdateField('1987-06')).toBe('06/1987');
  });
});

describe('âge sur un portrait', () => {
  it('exact avec deux dates complètes', () => {
    expect(ageAt('1950-06-12', '1960-06-11')).toEqual({ age: 9, approx: false });
    expect(ageAt('1950-06-12', '1960-06-12')).toEqual({ age: 10, approx: false });
  });
  it('approché avec une année seule, ou le mois de naissance', () => {
    expect(ageAt('1950-06-12', '1960')).toEqual({ age: 10, approx: true });
    expect(ageAt('1950-06-12', '1960-06')).toEqual({ age: 10, approx: true });
    expect(ageAt('1950-06-12', '1960-05')).toEqual({ age: 9, approx: false });
    expect(ageText(ageAt('1950-06-12', '1960'))).toBe('≈ 10 ans');
  });
  it('rien sans naissance, sans année de naissance ou avant la naissance', () => {
    expect(ageAt('', '1960')).toBeNull();
    expect(ageAt('--06-12', '1960')).toBeNull();
    expect(ageAt('1950-06-12', '1949')).toBeNull();
    expect(ageAt('1950-06-12', '')).toBeNull();
  });
});

describe('fiche', () => {
  it('garde les portraits normalisés, triés par date', () => {
    const p = normPerson({ nom: 'Jean Martin', portraits: [{ id: 'b', date: '2000' }, { id: 'a', date: '12/06/1987', legende: ' plage ' }, { id: 'c' }, { date: '1990' }] });
    expect(p.portraits.map(x => x.id)).toEqual(['a', 'b', 'c']);
    expect(p.portraits[0]).toMatchObject({ date: '1987-06-12', legende: 'plage', type: 'image/jpeg' });
  });
  it('les fichiers à sauvegarder comprennent les portraits', () => {
    expect(fileIds({ evenements: [{ fichiers: [{ id: 'f1' }] }], personnes: [{ portraits: [{ id: 'p1' }] }, {}] })).toEqual(['f1', 'p1']);
  });
  it('la fusion de deux fiches réunit leurs portraits', () => {
    const D = { personnes: [normPerson({ id: 'a', nom: 'Jean Martin', portraits: [{ id: 'x', date: '2000' }] }), normPerson({ id: 'b', nom: 'Jean Martin', portraits: [{ id: 'y', date: '1990' }, { id: 'x', date: '2000' }] })], evenements: [], liens: [], masques: [], rejets: [] };
    mergePersons(D, 'a', 'b');
    expect(D.personnes.find(p => p.id === 'a').portraits.map(x => x.id)).toEqual(['y', 'x']);
  });
});

describe('chronologies comparées', () => {
  const people = [
    { id: 'a', naissance: '1950-06-12', portraits: [{ id: 'a1', date: '1955' }, { id: 'a2', date: '1972-01-01' }, { id: 'a3', date: '' }], evts: [{ date: '1975-07-01', titre: 'Mariage' }] },
    { id: 'b', naissance: '1980-01-01', portraits: [{ id: 'b1', date: '1986-05-01' }] },
    { id: 'c', naissance: '', portraits: [{ id: 'c1', date: '1990' }] },
  ];
  it('range les portraits par tranche d\'âge', () => {
    const G = ageGrid(people, { step: 5 });
    expect(G.cols).toEqual([5, 10, 15, 20, 25]);
    const [a, b, c] = G.rows;
    expect(a.cells.get(5).ph.map(x => x.id)).toEqual(['a1']);
    expect(a.cells.get(20).ph.map(x => x.id)).toEqual(['a2']);
    expect(a.cells.get(25).ev[0].titre).toBe('Mariage');
    expect(a.undated).toBe(1);
    expect(b.cells.get(5).ph[0].a).toEqual({ age: 6, approx: false });
    expect(c.noBirth).toBe(true);
    expect(c.undated).toBe(1);
  });
  it('sans évènements ni âges vides', () => {
    expect(ageGrid(people, { step: 5, events: false, all: false }).cols).toEqual([5, 20]);
    expect(ageGrid(people, { step: 10, events: false }).cols).toEqual([0, 10, 20]);
  });
  it('libellés des tranches', () => {
    expect(bucketText(5, 5)).toBe('5–9 ans');
    expect(bucketText(1, 1)).toBe('1 an');
  });
});

import { folderImages, baseName } from '../src/portraits.js';
describe('import depuis un dossier', () => {
  const F = (path, type = 'image/jpeg') => ({ name: path.split('/').pop(), webkitRelativePath: path, type });
  it('garde les images, trie par sous-dossier puis nom et repère les déjà importées', () => {
    const r = folderImages([
      F('Photos/10.jpg'), F('Photos/2.JPG'), F('Photos/notes.txt', 'text/plain'), F('Photos/.cache/x.jpg'),
      F('Photos/._2.jpg'), F('Photos/1990/a.png', 'image/png'), F('Photos/scan.heic', 'image/heic'), F('Photos/sans-type.webp', ''),
    ], ['2.jpg']);
    expect(r.map(x => x.path)).toEqual(['Photos/2.JPG', 'Photos/10.jpg', 'Photos/sans-type.webp', 'Photos/1990/a.png']);
    expect(r.map(x => x.known)).toEqual([true, false, false, false]);
    expect(r[3].dir).toBe('1990');
    expect(baseName('a/b/Été 1987.JPG')).toBe('été 1987');
  });
});

import { nameDate, fileDate, dateHints } from '../src/portraits.js';
describe('dates proposées', () => {
  it('lit la date écrite dans le nom du fichier', () => {
    expect(nameDate('IMG_20190612_143000.jpg')).toBe('2019-06-12');
    expect(nameDate('WhatsApp Image 2021-03-04 at 10.12.jpeg')).toBe('2021-03-04');
    expect(nameDate('12.06.1987.jpg')).toBe('1987-06-12');
    expect(nameDate('06-1987 noel.png')).toBe('1987-06');
    expect(nameDate('Août 1990.jpg')).toBe('1990-08');
    expect(nameDate('Noël 1987 (2).jpg')).toBe('1987-12-25');
    expect(nameDate('Été 1975.jpg')).toBe('1975');
    expect(nameDate('1er mai 1990.jpg')).toBe('1990-05-01');
    expect(nameDate('14 juillet 2001 feu.jpg')).toBe('2001-07-14');
    expect(nameDate('DSC01234.JPG')).toBe('');
    expect(nameDate('20191340.jpg')).toBe('');
  });
  it('date du fichier en heure locale', () => {
    expect(fileDate(new Date(2015, 2, 3, 12).getTime())).toBe('2015-03-03');
    expect(fileDate(0)).toBe('');
  });
  it('classe EXIF, nom puis fichier, et écarte une date avant la naissance', () => {
    let r = dateHints({ exif: '1975-03-03', nom: 'Noël 1987.jpg', fdate: '2016-01-01' }, '1980-02-01');
    expect(r.hints.map(h => [h.src, h.before])).toEqual([['exif', true], ['nom', false], ['fichier', false]]);
    expect(r.best.date).toBe('1987-12-25');
    r = dateHints({ nom: 'Été 1995.jpg', fdate: '1995-07-14' }, '1990-01-01');
    expect([r.best.src, r.best.date]).toEqual(['fichier', '1995-07-14']); // au jour près quand ça concorde
    r = dateHints({ nom: 'Été 1995.jpg', fdate: '2026-12-19' }, '1990-01-01');
    expect(r.best.date).toBe('1995'); // sinon l'année du nom reste
    r = dateHints({ exif: '2019-06-12', nom: 'IMG_20190612.jpg', fdate: '2019-06-12' }, '');
    expect(r.hints).toHaveLength(1);
    expect(dateHints({ nom: 'photo.jpg' }, '').best).toBe(null);
    expect(dateHints({ nom: 'x 1980.jpg' }, '1980-02-01').best.before).toBe(false);
  });
});
describe('nom de fichier numéroté', () => {
  it('ne prend pas un numéro de photo pour un mois', () => {
    expect(nameDate('Été 1995 2.jpg')).toBe('1995');
    expect(nameDate('1995 12.jpg')).toBe('1995');
  });
});
