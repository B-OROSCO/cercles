import { describe, it, expect } from 'vitest';
import { buildFamily, kin, relatives, proposable } from '../src/kinship.js';
import { photoSrc } from '../src/photourl.js';

// Familles aléatoires mais reproductibles, avec des personnes sans aucun lien.
function family(n, seed = 7) {
  let s = seed; const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  const personnes = Array.from({ length: n }, (_, i) => ({ id: 'p' + i, nom: 'p' + i, genre: rnd() < .5 ? 'h' : 'f' }));
  const liens = [];
  for (let i = 1; i < n * .7; i++) liens.push({ id: 'l' + i, a: 'p' + Math.floor(rnd() * i), b: 'p' + i, type: 'parent' });
  for (let i = 0; i < n / 6; i++) liens.push({ id: 'c' + i, a: 'p' + Math.floor(rnd() * n), b: 'p' + Math.floor(rnd() * n), type: rnd() < .7 ? 'conjoint' : 'fratrie' });
  return { personnes, liens };
}

describe('parentés : recherche limitée aux personnes reliées', () => {
  it('donne exactement les mêmes parentés que le parcours de tout le monde', () => {
    const D = family(160), K = buildFamily(D);
    for (const p of D.personnes) {
      const brut = [...K.ids].map(b => ({ id: b, label: kin(K, p.id, b) })).filter(r => proposable(r.label));
      const vite = relatives(K, p.id);
      expect(new Set(vite.map(r => r.id + ':' + r.label))).toEqual(new Set(brut.map(r => r.id + ':' + r.label)));
    }
  });
});

describe('photos de profil affichées par adresse blob:', () => {
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
  it('une adresse courte, la même à chaque appel', () => {
    const u = photoSrc(png);
    expect(u.startsWith('blob:')).toBe(true);
    expect(photoSrc(png)).toBe(u);
  });
  it('rien ou autre chose : inchangé', () => {
    expect(photoSrc('')).toBe('');
    expect(photoSrc('https://exemple.fr/a.png')).toBe('https://exemple.fr/a.png');
  });
});
