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

import { divorcedPairs, linkKey } from '../src/treeprint.js';
describe('réglages case par case', () => {
  it('repère les couples divorcés', () => {
    const D2 = { personnes: [{ id: 'a', dates: [{ type: 'mariage', date: '1980-01-01', avec: 'b' }, { type: 'divorce', date: '1990-01-01', avec: 'b' }] }, { id: 'b' }, { id: 'c', dates: [{ type: 'divorce', date: '1990', avec: 'd' }, { type: 'mariage', date: '1995', avec: 'd' }] }, { id: 'd' }, { id: 'e' }, { id: 'f' }],
      liens: [{ type: 'conjoint', a: 'e', b: 'f', libelle: 'ex-épouse' }, { type: 'conjoint', a: 'a', b: 'b' }] };
    expect([...divorcedPairs(D2)].sort()).toEqual(['a|b', 'e|f']);
  });
  it('dessine autrement un couple divorcé', () => {
    const base = pageSVG(T, { link: 'coude' }).svg, div = pageSVG({ ...T, divorces: new Set(['he|ja']) }, { link: 'coude', divorce: 'pointille' }).svg;
    expect(div).toContain('stroke-dasharray="2 5"');
    expect(base).not.toContain('stroke-dasharray="2 5"');
  });
  it('n\'imprime pas les cases masquées ni leurs liens, sauf la personne centrale', () => {
    const { svg } = pageSVG(T, { cases: { th: { hide: true }, cl: { hide: true } } });
    expect(svg).not.toContain('TH &lt;x&gt;');
    expect(svg).toContain('CL &lt;x&gt;');
    expect((svg.match(/<g transform="translate/g) || []).length).toBe(P.length);
    const ed = pageSVG(T, { cases: { th: { hide: true } }, edit: true }).svg;
    expect(ed).not.toContain('data-n="th"');
  });
  it('applique un cadre et un style de lien propres', () => {
    const f = T.filiations.find(x => x.child === 'th');
    const { svg } = pageSVG(T, { frame: 'moderne', link: 'coude', cases: { th: { frame: 'medaillon' } }, liens: { [linkKey.filiation(f)]: 'courbe' } });
    expect((svg.match(/<ellipse/g) || []).length).toBe(2);
    expect((svg.match(/\dC-?\d/g) || []).length).toBe(1);
  });
});

import { FONDS, colorValue } from '../src/treeprint.js';
describe('fond et couleurs', () => {
  it('dessine chaque fond sans erreur', () => {
    for (const f of FONDS) expect(pageSVG(T, { fond: f.id }).svg).not.toMatch(/NaN|undefined/);
    expect(pageSVG(T, { fond: 'quadrille' }).svg).toContain('<pattern');
  });
  it('applique les couleurs choisies', () => {
    const { svg } = pageSVG(T, { colors: { fond: '#123456', caseFond: '#abcdef', lien: '#0f0f0f', couple: '#ff00aa' } });
    for (const c of ['#123456', '#abcdef', '#0f0f0f', '#ff00aa']) expect(svg).toContain(c);
    expect(colorValue({ palette: 'sepia', colors: {} }, 'fond', 'moderne')).toBe('#fbf5e6');
    expect(colorValue({ palette: 'sepia', colors: { fond: '#000000' } }, 'fond', 'moderne')).toBe('#000000');
  });
  it('met une flèche au bout des filiations', () => {
    const { svg } = pageSVG(T, { link: 'fleche' });
    expect((svg.match(/Z" fill="#8a93a3"/g) || []).length).toBe(T.filiations.length);
  });
});

import { compactNodes, splitName } from '../src/treeprint.js';
describe('mise en page et couleurs par élément', () => {
  it('resserre l\'arbre autour des cases retirées', () => {
    const N = compactNodes(T, new Set(['th']));
    expect(N.find(n => n.id === 'th')).toBeUndefined();
    for (const g of new Set(N.map(n => n.gen))) {
      const xs = N.filter(n => n.gen === g).map(n => n.x).sort((a, b) => a - b);
      for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeGreaterThanOrEqual(0.999);
    }
    const w = r => +r.svg.match(/scale\(([\d.]+)\)/)[1];
    expect(w(pageSVG(T, { cases: { th: { hide: true } }, orient: 'paysage' }))).toBeGreaterThanOrEqual(w(pageSVG(T, { orient: 'paysage' })));
  });
  it('colore un lien et le fond d\'une case', () => {
    const f = T.filiations[0], k = 'f:' + f.child + '<' + [...f.parents].sort().join('+');
    const { svg } = pageSVG(T, { lcol: { [k]: '#00aa11' }, cases: { th: { fond: '#ffeecc' } } });
    expect(svg).toContain('stroke="#00aa11"');
    expect(svg).toContain('fill="#ffeecc"');
  });
  it('affiche les noms longs en entier si on le demande', () => {
    expect(splitName('Jean-Marie DE LA FONTAINE')).toEqual(['Jean-Marie DE', 'LA FONTAINE']);
    const T2 = { ...T, people: { ...T.people, cl: { ...T.people.cl, nom: 'Marie-Christine DE LA ROCHEFOUCAULD' } } };
    expect(pageSVG(T2, { noms: 'couper' }).svg).toContain('…');
    const el = pageSVG(T2, { noms: 'elargir' }).svg, li = pageSVG(T2, { noms: 'ligne' }).svg;
    expect(el).toContain('Marie-Christine DE LA ROCHEFOUCAULD');
    expect(li).toContain('LA ROCHEFOUCAULD</text>');
    expect(li).toContain('>Marie-Christine DE</text>');
  });
});
