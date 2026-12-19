import { describe, it, expect } from 'vitest';
import { exifDate, exifDateToISO } from '../src/exif.js';
import { affine, apply, CANON, TRIS, layout, normPts, timeline, duration, defaultPts } from '../src/morph.js';
import { normPortraits } from '../src/portraits.js';

/** JPEG minimal : SOI + APP1 Exif (IFD0 → sous-IFD Exif avec DateTimeOriginal) + SOS. */
function jpegWithExif(date, le = true, tag = 0x9003) {
  const str = date + '\0'; // 20 octets
  const tiff = [];
  const w16 = v => (le ? tiff.push(v & 255, v >> 8) : tiff.push(v >> 8, v & 255));
  const w32 = v => (le ? tiff.push(v & 255, (v >> 8) & 255, (v >> 16) & 255, v >>> 24) : tiff.push(v >>> 24, (v >> 16) & 255, (v >> 8) & 255, v & 255));
  tiff.push(...(le ? [0x49, 0x49, 0x2a, 0] : [0x4d, 0x4d, 0, 0x2a])); w32(8);
  // IFD0 à 8 : une entrée (pointeur Exif)
  w16(1); w16(0x8769); w16(4); w32(1); w32(26); w32(0);
  // IFD Exif à 26 : une entrée (date, ASCII, 20 octets à l'offset 44)
  w16(1); w16(tag); w16(2); w32(str.length); w32(44); w32(0);
  for (const ch of str) tiff.push(ch.charCodeAt(0));
  const app1 = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff], len = app1.length + 2;
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xe1, len >> 8, len & 255, ...app1, 0xff, 0xda, 0, 2]);
}

describe('date EXIF', () => {
  it('lit DateTimeOriginal (Intel et Motorola)', () => {
    expect(exifDate(jpegWithExif('1987:06:12 14:03:00'))).toBe('1987-06-12');
    expect(exifDate(jpegWithExif('2004:12:31 08:00:00', false))).toBe('2004-12-31');
    expect(exifDate(jpegWithExif('2010:01:02 08:00:00', true, 0x9004))).toBe('2010-01-02');
  });
  it('ignore les dates vides et les fichiers sans EXIF', () => {
    expect(exifDate(jpegWithExif('0000:00:00 00:00:00'))).toBe('');
    expect(exifDate(new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2]))).toBe('');
    expect(exifDate(new Uint8Array(40))).toBe('');
    expect(exifDateToISO('1987:13:01')).toBe('');
  });
  it('trouve le bloc EXIF dans un autre format', () => {
    const j = jpegWithExif('1999:09:09 09:09:09'), i = j.indexOf(0x45, 8); // « Exif »
    const other = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63, ...j.slice(i)]);
    expect(exifDate(other)).toBe('1999-09-09');
  });
});

describe('morphing', () => {
  it('le maillage couvre exactement le cadre', () => {
    const P = [...CANON, [0, 0], [0.5, 0], [1, 0], [1, 0.5], [1, 1], [0.5, 1], [0, 1], [0, 0.5]];
    const area = ([a, b, c]) => ((P[b][0] - P[a][0]) * (P[c][1] - P[a][1]) - (P[c][0] - P[a][0]) * (P[b][1] - P[a][1])) / 2;
    const areas = TRIS.map(area);
    expect(areas.every(x => x < 0) || areas.every(x => x > 0)).toBe(true); // même sens : aucun triangle retourné
    expect(Math.abs(areas.reduce((s, x) => s + Math.abs(x), 0) - 1)).toBeLessThan(1e-9);
  });
  it('transformation affine par trois points', () => {
    const s = [[0, 0], [10, 0], [0, 10]], d = [[5, 5], [25, 5], [5, 25]], m = affine(s, d);
    expect(apply(m, [10, 10])).toEqual([25, 25]);
    expect(affine([[0, 0], [1, 1], [2, 2]], d)).toBe(null);
  });
  it('aligne les yeux et la bouche sur la position commune', () => {
    const pts = [[0.3, 0.3], [0.5, 0.3], [0.4, 0.4], [0.4, 0.5], [0.4, 0.6]];
    const L = layout(pts, 1000, 800, 400, 500);
    expect(L.src).toHaveLength(13);
    for (const i of [0, 1, 3]) { expect(L.dst[i][0]).toBeCloseTo(CANON[i][0] * 400); expect(L.dst[i][1]).toBeCloseTo(CANON[i][1] * 500); }
    expect(L.dst[5]).toEqual([0, 0]);
  });
  it('sans repères : recadrage centré', () => {
    const L = layout(null, 800, 1000, 400, 500);
    expect(L.src[5][0]).toBeCloseTo(0); expect(L.src[9][1]).toBeCloseTo(1000);
    expect(defaultPts(800, 1000)[0][0]).toBeCloseTo(0.37);
  });
  it('déroulé : pause puis fondu', () => {
    expect(timeline(3, 0)).toEqual({ i: 0, t: 0, end: false });
    expect(timeline(3, 0.8 + 0.8).i).toBe(0);
    expect(timeline(3, 0.8 + 0.8).t).toBeCloseTo(0.5);
    expect(timeline(3, 2.5).i).toBe(1);
    expect(timeline(3, duration(3)).end).toBe(true);
  });
  it('les portraits gardent date EXIF et repères valides', () => {
    const pts = [[0.3, 0.3], [0.5, 0.3], [0.4, 0.4], [0.4, 0.5], [0.4, 0.6]];
    const [a, b] = normPortraits([{ id: 'a', date: '1990', exif: '1990-05-04', pts }, { id: 'b', exif: 'x', pts: [[2, 0]] }]);
    expect(a.exif).toBe('1990-05-04'); expect(a.pts).toEqual(pts);
    expect(b.exif).toBeUndefined(); expect(b.pts).toBeUndefined();
    expect(normPts([[0, 0], [1, 1], [0, 1], [1, 0], [2, 0]])).toBe(null);
  });
});
