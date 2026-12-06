import { describe, it, expect } from 'vitest';
import { privacyHTML } from '../src/privacy.js';

describe('page Confidentialité', () => {
  it('donne le contact de l\'administrateur, échappé', () => {
    const h = privacyHTML({ contact: 'a<b>@x.fr' });
    expect(h).toContain('a&lt;b&gt;@x.fr');
    expect(h).not.toContain('a<b>');
  });
  it('sans contact, renvoie vers l\'administrateur', () => {
    expect(privacyHTML({})).toContain('la personne qui vous a invité');
  });
  it('explique les droits et les durées de conservation', () => {
    const h = privacyHTML({ contact: 'admin@x.fr' });
    for (const t of ['Supprimer mon compte', 'Sauvegarde complète', '6 mois', 'CNIL', 'LWS']) expect(h).toContain(t);
  });
  it('mode navigateur : rien sur un serveur', () => {
    expect(privacyHTML({ remote: false })).toContain('rien n\'est envoyé');
  });
});
