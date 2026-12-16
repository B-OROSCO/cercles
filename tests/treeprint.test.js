import { describe, it, expect } from 'vitest';
import { familyLayout } from '../src/familytree.js';
import { FRAMES, LINKS, PAGES, PALETTES, pageSVG, linkPath, pickOrient, frameThumb, linkThumb } from '../src/treeprint.js';

const P = ['pi', 'ma', 'he', 'ja', 'cl', 'th'].map(id => ({ id, nom: id.toUpperCase() + ' <x>' }));
const L = [['pi', 'ma', 'conjoint'], ['pi', 'he', 'parent'], ['ma', 'he', 'parent'], ['he', 'ja', 'conjoint'], ['he', 'cl', 'parent'], ['ja', 'cl', 'parent'], ['he', 'th', 'parent'], ['ja', 'th', 'parent']]
  .map(([a, b, type], i) => ({ id: 'l' + i, a, b, type }));
const D = { personnes: P, liens: L };
const T = { ...familyLayout(D, 'cl'), rootId: 'cl', people: Object.fromEntries(P.map(p => [p.id, { nom: p.nom, kin: 'parent', years: '1950 – ', color: '#3a6bd4', ini: 'X' }])) };

describe('impression de l\'arbre en A4', () => {
  it('produit une page pour chaque cadre, lien, cadre de page et palette', () => {
    for (const f of FRAMES) for (const l of LINKS) for (const pg of PAGES) for (const k of PALETTES) {
      const r = pageSVG(T, { frame: f.id, link: l.id, page: pg.id, palette: k.id, title: 'Arbre' });
      expect(r.svg.startsWith('<svg')).toBe(true);
      expect(r.svg).not.toMatch(/NaN|undefined/);
      expect(r.pt).toBeGreaterThan(0);
    }
  });
  it('échappe les noms', () => {
    const { svg } = pageSVG(T, { title: 'A & B' });
    expect(svg).toContain('&lt;x&gt;');
    expect(svg).toContain('A &amp; B');
    expect(svg).not.toContain('<x>');
  });
  it('dessine une case par personne et un lien par filiation', () => {
    const { svg } = pageSVG(T, { frame: 'moderne', link: 'courbe' });
    expect((svg.match(/<g transform="translate/g) || []).length).toBe(P.length + 1); // + le groupe de mise à l'échelle
    expect((svg.match(/\dC-?\d/g) || []).length).toBe(T.filiations.length);
  });
  it('trace les liens selon le style', () => {
    expect(linkPath('coude', 0, 0, 100, 100, 40)).toBe('M0,0V80H100V100');
    expect(linkPath('droit', 0, 0, 100, 100)).toBe('M0,0L100,100');
    expect(linkPath('courbe', 0, 0, 100, 100)).toMatch(/^M0,0C/);
    expect(linkPath('arrondi', 0, 0, 100, 100, 40)).toMatch(/Q/);
    expect(linkPath('arrondi', 0, 0, 0, 100, 40)).toBe('M0,0V80H0V100');
  });
  it('choisit l\'orientation selon la forme de l\'arbre', () => {
    expect(pickOrient('auto', { w: 3000, h: 400 })).toBe('paysage');
    expect(pickOrient('auto', { w: 400, h: 3000 })).toBe('portrait');
    expect(pickOrient('portrait', { w: 3000, h: 400 })).toBe('portrait');
  });
  it('fournit des vignettes', () => {
    for (const f of FRAMES) expect(frameThumb(f.id)).toMatch(/^<svg/);
    for (const l of LINKS) expect(linkThumb(l.id, 'sepia')).toMatch(/^<svg/);
  });
});
