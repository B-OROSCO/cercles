import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { SKINS } from '../src/prefs.js';

const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
/** Variables d'un skin, séparées en clair et en sombre. */
function vars(id) {
  const m = css.match(new RegExp(`\\[data-skin=${id}\\]\\{([^}]*)\\}`));
  const out = { light: {}, dark: {} };
  for (const d of (m?.[1] || '').split(';')) {
    const i = d.indexOf(':'), k = d.slice(2, i), v = d.slice(i + 1), ld = v.match(/^light-dark\((.*),(.*)\)$/);
    out.light[k] = ld ? ld[1] : v; out.dark[k] = ld ? ld[2] : v;
  }
  return out;
}
const lum = h => { const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

describe('skins', () => {
  const ref = Object.keys(vars('origine').light).sort();
  it.each(SKINS.map(s => s.id))('%s : toutes les variables, textes lisibles en clair et en sombre', id => {
    const V = vars(id);
    expect(Object.keys(V.light).sort()).toEqual(ref);
    for (const v of [V.light, V.dark]) {
      const min = id === 'contraste' ? 7 : 4.5;
      for (const [t, f] of [['ink', 'bg'], ['ink', 'panel'], ['mute', 'bg'], ['mute', 'panel'], ['mute', 'fig'], ['acc', 'bg'], ['acc', 'panel'], ['on', 'acc'], ['btxt', 'deep'], ['bmute', 'deep']]) {
        expect(ratio(v[t], v[f]), `${id} ${t}/${f}`).toBeGreaterThanOrEqual(min);
      }
    }
  });
  it('chaque skin du style est proposé dans la liste', () => {
    expect([...css.matchAll(/^(?::root,)?\[data-skin=(\w+)\]\{/gm)].map(m => m[1])).toEqual(SKINS.map(s => s.id));
  });
});
