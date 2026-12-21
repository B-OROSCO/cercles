import { describe, it, expect } from 'vitest';
import { deflateRawSync } from 'node:zlib';
import { makeZip, readZip, crc32 } from '../src/zip.js';

const enc = new TextEncoder(), dec = new TextDecoder();

describe('archives ZIP', () => {
  it('relit ce qu\'elle écrit, noms accentués compris', async () => {
    const z = await makeZip([{ name: 'fichiers/ab12__Été 1987.jpg', data: enc.encode('photo') }, { name: 'fichiers/cd34__acte.pdf', data: new Blob(['pdf']) }]);
    const r = await readZip(z);
    expect(r.map(x => x.name)).toEqual(['fichiers/ab12__Été 1987.jpg', 'fichiers/cd34__acte.pdf']);
    expect(dec.decode(r[0].data)).toBe('photo');
    expect(dec.decode(r[1].data)).toBe('pdf');
  });
  it('lit une archive compressée (deflate), comme celles de Windows ou macOS', async () => {
    const data = enc.encode('bonjour '.repeat(50)), comp = deflateRawSync(data), name = enc.encode('a.txt');
    const h = new DataView(new ArrayBuffer(30)); h.setUint32(0, 0x04034b50, true); h.setUint16(8, 8, true); h.setUint32(14, crc32(data), true); h.setUint32(18, comp.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true);
    const c = new DataView(new ArrayBuffer(46)); c.setUint32(0, 0x02014b50, true); c.setUint16(10, 8, true); c.setUint32(20, comp.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true);
    const e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(10, 1, true); e.setUint32(12, 46 + name.length, true); e.setUint32(16, 30 + name.length + comp.length, true);
    const r = await readZip(new Blob([h.buffer, name, comp, c.buffer, name, e.buffer]));
    expect(dec.decode(r[0].data)).toBe('bonjour '.repeat(50));
  });
  it('refuse un fichier qui n\'est pas une archive', async () => {
    await expect(readZip(new Blob(['pas un zip']))).rejects.toThrow(/ZIP/);
  });
});
