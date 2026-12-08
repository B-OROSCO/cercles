import { describe, it, expect } from 'vitest';
import { buildFamily, kin, relatives } from '../src/kinship.js';

// Arbre : Pierre (h) + Marie (f) → Hélène (f), Paul (h)
//         Hélène + Jacques (h) → Claire (f), Thomas (h)
//         Paul + Anne (f) → Léo (h)
//         Claire + Karim (h) → Emma (f)
//         Thomas a un demi-frère Hugo (h) : mère Hélène, père Marc (h)
const P = [['pi', 'h'], ['ma', 'f'], ['he', 'f'], ['pa', 'h'], ['ja', 'h'], ['cl', 'f'], ['th', 'h'], ['an', 'f'], ['le', 'h'], ['ka', 'h'], ['em', 'f'], ['hu', 'h'], ['mc', 'h'], ['so', ''], ['zo', 'f']]
  .map(([id, genre]) => ({ id, nom: id, genre }));
const L = [['pi', 'ma', 'conjoint'], ['pi', 'he', 'parent'], ['ma', 'he', 'parent'], ['pi', 'pa', 'parent'], ['ma', 'pa', 'parent'],
  ['he', 'ja', 'conjoint'], ['he', 'cl', 'parent'], ['ja', 'cl', 'parent'], ['he', 'th', 'parent'], ['ja', 'th', 'parent'],
  ['pa', 'an', 'conjoint'], ['pa', 'le', 'parent'], ['an', 'le', 'parent'],
  ['cl', 'ka', 'conjoint'], ['cl', 'em', 'parent'], ['ka', 'em', 'parent'],
  ['he', 'hu', 'parent'], ['mc', 'hu', 'parent'],
  // Fratrie déclarée sans parents connus, et grand-parent déclaré directement.
  ['so', 'zo', 'fratrie'], ['pi', 'so', 'grandparent']]
  .map(([a, b, type], i) => ({ id: 'l' + i, a, b, type }));
const K = buildFamily({ personnes: P, liens: L });

describe('parenté', () => {
  it('déduit les liens directs et genrés', () => {
    expect(kin(K, 'cl', 'he')).toBe('mère');
    expect(kin(K, 'cl', 'ja')).toBe('père');
    expect(kin(K, 'he', 'th')).toBe('fils');
    expect(kin(K, 'cl', 'th')).toBe('frère');
    expect(kin(K, 'th', 'cl')).toBe('sœur');
    expect(kin(K, 'he', 'ja')).toBe('époux');
  });

  it('remonte les générations', () => {
    expect(kin(K, 'cl', 'pi')).toBe('grand-père');
    expect(kin(K, 'em', 'pi')).toBe('arrière-grand-père');
    expect(kin(K, 'pi', 'em')).toBe('arrière-petite-fille');
    expect(kin(K, 'ma', 'th')).toBe('petit-fils');
  });

  it('trouve oncles, neveux et cousins', () => {
    expect(kin(K, 'cl', 'pa')).toBe('oncle');
    expect(kin(K, 'pa', 'cl')).toBe('nièce');
    expect(kin(K, 'cl', 'le')).toBe('cousin germain');
    expect(kin(K, 'em', 'pa')).toBe('grand-oncle');
    expect(kin(K, 'em', 'th')).toBe('oncle');
    expect(kin(K, 'em', 'le')).toBe('cousin éloigné');
  });

  it('distingue les demi-frères', () => {
    expect(kin(K, 'th', 'hu')).toBe('demi-frère');
    expect(kin(K, 'hu', 'cl')).toBe('demi-sœur');
  });

  it('déduit les liens par alliance', () => {
    expect(kin(K, 'ka', 'he')).toBe('belle-mère');
    expect(kin(K, 'ka', 'th')).toBe('beau-frère');
    expect(kin(K, 'he', 'ka')).toBe('gendre');
    expect(kin(K, 'cl', 'an')).toBe('tante par alliance');
    expect(kin(K, 'ja', 'pa')).toBe('beau-frère');
  });

  it('gère une fratrie sans parents connus et un grand-parent déclaré', () => {
    expect(kin(K, 'so', 'zo')).toBe('sœur');
    expect(kin(K, 'zo', 'so')).toBe('frère ou sœur');
    expect(kin(K, 'so', 'pi')).toBe('grand-père');
    expect(kin(K, 'zo', 'pi')).toBe('grand-père');
  });

  it('liste la famille du plus proche au plus éloigné', () => {
    const r = relatives(K, 'cl').map(x => x.label);
    expect(r.slice(0, 4)).toEqual(['époux', 'mère', 'père', 'fille']);
    expect(r).toContain('cousin germain');
    expect(kin(K, 'cl', 'mc')).toBe(null);
  });
});

import { proposable } from '../src/kinship.js';
describe('parentés proposées', () => {
  it('s’arrête à deux rangs en latéral', () => {
    for (const l of ['frère', 'sœur', 'cousin germain', 'cousine germaine', 'oncle', 'tante', 'neveu', 'belle-sœur', 'beau-frère', 'belle-mère', 'beau-père', 'arrière-grand-père', 'père']) expect(proposable(l)).toBe(true);
    for (const l of ['grand-oncle', 'petite-nièce', 'cousin issu de germain', 'cousine éloignée', 'arrière-grand-tante']) expect(proposable(l)).toBe(false);
  });
});
