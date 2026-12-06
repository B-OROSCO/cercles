import { describe, it, expect } from 'vitest';
import { parseCSV, parseVCard, parseContacts, splitCSV } from '../src/contacts.js';

describe('CSV', () => {
  it('lit un export Google Contacts', () => {
    const csv = '﻿First Name,Middle Name,Last Name,Birthday,Notes,Labels,E-mail 1 - Label,E-mail 1 - Value,Phone 1 - Label,Phone 1 - Value,Address 1 - Formatted,Address 1 - City\n' +
      'Hélène,,Martin,1961-02-11,"Aime le jardin\net les livres",* myContacts ::: Famille,Home,helene@exemple.fr ::: h.martin@exemple.fr,Mobile,+33 6 12 34 56 78,"12 rue des Lilas\n69003 Lyon",Lyon\n' +
      'Sami,,Haddad,--06-19,,Amis,,,,,,\n';
    const r = parseCSV(csv);
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ nom: 'Hélène Martin', prenoms: 'Hélène', nomFamille: 'Martin', email: 'helene@exemple.fr', tel: '+33 6 12 34 56 78', naissance: '1961-02-11', adresse: '12 rue des Lilas, 69003 Lyon', note: 'Aime le jardin\net les livres', categories: ['Famille'] });
    expect(r[1]).toMatchObject({ nom: 'Sami Haddad', naissance: '--06-19', categories: ['Amis'] });
  });

  it('lit un tableur français séparé par des points-virgules', () => {
    const r = parseCSV('Civilité;Prénom;Nom;Téléphone;Date de naissance;Courriel\nMme;Julie;Moreau;06 11 22 33 44;14/03/1990;julie@exemple.fr\n');
    expect(r[0]).toMatchObject({ nom: 'Julie Moreau', genre: 'f', tel: '06 11 22 33 44', naissance: '1990-03-14', email: 'julie@exemple.fr' });
  });

  it('traite « Nom » seul comme le nom complet', () => {
    expect(parseCSV('Nom,Email\nMarc Lefèvre,marc@ex.fr\n')[0].nom).toBe('Marc Lefèvre');
  });

  it('lit un export Outlook sans prendre le nom d’affichage pour l’e-mail', () => {
    const r = parseCSV('First Name,Last Name,E-mail Address,E-mail Display Name,Mobile Phone,Home Street,Home City\nKarim,Diallo,karim@ex.fr,Karim Diallo (karim@ex.fr),0700000000,3 place Bellecour,Lyon\n');
    expect(r[0]).toMatchObject({ nom: 'Karim Diallo', email: 'karim@ex.fr', tel: '0700000000', adresse: '3 place Bellecour, Lyon' });
  });

  it('ignore les lignes vides et gère les guillemets doublés', () => {
    expect(splitCSV('a,b\n\n"x ""y""",z\n')).toEqual([['a', 'b'], ['x "y"', 'z']]);
  });
});

describe('vCard', () => {
  it('lit une vCard 3.0 avec photo, plusieurs numéros et lignes repliées', () => {
    const v = ['BEGIN:VCARD', 'VERSION:3.0', 'DEATHDATE:20200402', 'N:Martin;Claire;Marie;;', 'FN:Claire Martin', 'NICKNAME:Clacla', 'GENDER:F', 'TEL;TYPE=HOME:04 00 00 00 00', 'TEL;TYPE=CELL,PREF:06 00 00 00 0',
      ' 1', 'EMAIL;TYPE=INTERNET:claire@ex.fr', 'BDAY:1990-03-14', 'ADR;TYPE=HOME:;;5 rue Neuve;Lyon;;69002;France', 'NOTE:Sœur de Thomas\\, adore le ski',
      'CATEGORIES:Famille,Amis', 'PHOTO;ENCODING=b;TYPE=JPEG:/9j/4AAQ', ' SkZJRg==', 'END:VCARD'].join('\r\n');
    const [c] = parseVCard(v);
    expect(c).toMatchObject({ nom: 'Claire Martin', prenoms: 'Claire Marie', nomFamille: 'Martin', surnom: 'Clacla', deces: '2020-04-02', genre: 'f', tel: '06 00 00 00 01', email: 'claire@ex.fr', naissance: '1990-03-14', adresse: '5 rue Neuve, 69002 Lyon, France', note: 'Sœur de Thomas, adore le ski', categories: ['Famille', 'Amis'], photo: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==' });
  });

  it('lit une vCard 2.1 Android en quoted-printable, sans FN', () => {
    const v = 'BEGIN:VCARD\nVERSION:2.1\nN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:L=C3=A9vy;=C3=89lodie;;;\nTEL;CELL:0611\nBDAY:19850704\nEND:VCARD\nBEGIN:VCARD\nVERSION:4.0\nFN:Gérard Fontaine\nBDAY:--1017\nEND:VCARD\n';
    const r = parseVCard(v);
    expect(r.map(c => c.nom)).toEqual(['Élodie Lévy', 'Gérard Fontaine']);
    expect(r[0].naissance).toBe('1985-07-04');
    expect(r[1].naissance).toBe('--10-17');
  });

  it('choisit le bon format automatiquement', () => {
    expect(parseContacts('BEGIN:VCARD\nFN:A B\nEND:VCARD')[0].nom).toBe('A B');
    expect(parseContacts('Name\nA B\n')[0].nom).toBe('A B');
  });
});
