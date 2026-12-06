import { describe, it, expect } from 'vitest';
import { guessReseau, normReseaux, reseauURL, reseauText } from '../src/social.js';
import { parseContacts } from '../src/contacts.js';
import { normPerson } from '../src/model.js';
import { upcoming, unionsIn } from '../src/calendar.js';

describe('réseaux sociaux', () => {
  it('devine le réseau depuis une adresse', () => {
    expect(guessReseau('https://www.linkedin.com/in/benoit')).toBe('linkedin');
    expect(guessReseau('instagram.com/claire')).toBe('instagram');
    expect(guessReseau('https://twitter.com/x')).toBe('x');
    expect(guessReseau('https://monsite.fr')).toBe('site');
    expect(guessReseau('@claire')).toBe('');
  });
  it('adresse cliquable depuis un pseudo', () => {
    expect(reseauURL({ type: 'instagram', v: '@claire' })).toBe('https://www.instagram.com/claire');
    expect(reseauURL({ type: 'mastodon', v: 'ben@piaille.fr' })).toBe('https://piaille.fr/@ben');
    expect(reseauURL({ type: 'site', v: 'lebonsite.net' })).toBe('https://lebonsite.net');
    expect(reseauText({ type: 'linkedin', v: 'https://www.linkedin.com/in/ben/' })).toBe('linkedin.com/in/ben');
  });
  it('fiche : réseaux nettoyés', () => {
    const p = normPerson({ nom: 'A B', reseaux: [{ type: '', v: 'https://facebook.com/ab' }, { type: 'facebook', v: 'https://facebook.com/ab' }, { type: 'x', v: '' }] });
    expect(p.reseaux).toEqual([{ type: 'facebook', v: 'https://facebook.com/ab' }]);
  });
  it('import CSV : colonnes par réseau et site web', () => {
    const [c] = parseContacts('Prénom;Nom;Facebook;LinkedIn;Twitter;Site web\nAnne;Roux;anne.roux;https://linkedin.com/in/anne;@anne;https://instagram.com/anne\n', 'a.csv');
    expect(c.reseaux.map(x => x.type)).toEqual(['facebook', 'linkedin', 'x', 'instagram']);
  });
  it('import vCard : URL et X-SOCIALPROFILE', () => {
    const [c] = parseContacts('BEGIN:VCARD\nVERSION:3.0\nFN:Anne Roux\nURL:https://www.linkedin.com/in/anne\nX-SOCIALPROFILE;type=instagram:x-apple:anne\nEND:VCARD\n', 'a.vcf');
    expect(c.reseaux).toEqual([{ type: 'linkedin', v: 'https://www.linkedin.com/in/anne' }, { type: 'instagram', v: 'anne' }]);
  });
});

describe('anniversaires', () => {
  const ps = [
    { id: 'a', naissance: '1975-12-10', dates: [{ type: 'mariage', date: '2000-12-20', avec: 'b' }] },
    { id: 'b', naissance: '1977-02-20', dates: [{ type: 'mariage', date: '2000-12-20', avec: 'a' }] },
    { id: 'c', naissance: '1950-12-08', dates: [{ type: 'mariage', date: '1975-12-09', avec: 'd' }] },
    { id: 'd', naissance: '', dates: [{ type: 'mariage', date: '1975-12-09', avec: 'c' }, { type: 'divorce', date: '1990-01-01', avec: 'c' }] },
  ];
  it('divorce enregistré chez l’un des deux : plus d’anniversaire de mariage', () => {
    expect(unionsIn(ps, 2026).map(u => u.id)).toEqual(['a']);
  });
  it('à venir, dans l’ordre, avec âge et années de mariage', () => {
    const r = upcoming(ps, new Date(2026, 11, 6), 30);
    expect(r.map(x => [x.kind, x.id, x.jours, x.n])).toEqual([['naissance', 'c', 2, 76], ['naissance', 'a', 4, 51], ['mariage', 'a', 14, 26]]);
  });
});
