// Date de prise de vue lue dans les métadonnées EXIF d'une photo (JPEG, et aussi HEIC, WebP ou TIFF
// tant que le bloc EXIF est dans les premiers 512 Ko). Pas de bibliothèque : on ne lit que trois balises.
const DATE_TAGS = [0x9003, 0x9004, 0x0132]; // DateTimeOriginal, DateTimeDigitized, DateTime
const EXIF_IFD = 0x8769;

/** « 1987:06:12 14:03:00 » → « 1987-06-12 » ; vide si la date est absente ou invalide (0000:00:00…). */
export function exifDateToISO(s) {
  const m = String(s || '').match(/^(\d{4})[:\-](\d{2})[:\-](\d{2})/); if (!m) return '';
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  if (y < 1826 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return ''; // 1826 : première photographie
  return `${m[1]}-${m[2]}-${m[3]}`;
}

/** Cherche l'en-tête TIFF (« II*\0 » ou « MM\0* ») qui suit « Exif\0\0 ». */
function tiffStart(u8) {
  // JPEG : on parcourt les segments jusqu'à APP1 Exif.
  if (u8[0] === 0xff && u8[1] === 0xd8) {
    let i = 2;
    while (i + 4 < u8.length && u8[i] === 0xff) {
      const mk = u8[i + 1], len = (u8[i + 2] << 8) | u8[i + 3];
      if (mk === 0xe1 && u8[i + 4] === 0x45 && u8[i + 5] === 0x78 && u8[i + 6] === 0x69 && u8[i + 7] === 0x66 && u8[i + 8] === 0 && u8[i + 9] === 0) return i + 10;
      if (mk === 0xda || len < 2) break; // début de l'image : plus de métadonnées
      i += 2 + len;
    }
  }
  // TIFF brut.
  if ((u8[0] === 0x49 && u8[1] === 0x49 && u8[2] === 0x2a && u8[3] === 0) || (u8[0] === 0x4d && u8[1] === 0x4d && u8[2] === 0 && u8[3] === 0x2a)) return 0;
  // Autres formats (HEIC, WebP, PNG eXIf…) : on cherche la signature.
  for (let i = 0; i + 10 < u8.length; i++) {
    if (u8[i] === 0x45 && u8[i + 1] === 0x78 && u8[i + 2] === 0x69 && u8[i + 3] === 0x66 && u8[i + 4] === 0 && u8[i + 5] === 0) return i + 6;
    if (u8[i] === 0x4d && u8[i + 1] === 0x4d && u8[i + 2] === 0 && u8[i + 3] === 0x2a && u8[i + 4] === 0 && u8[i + 5] === 0 && i > 0) return i;
    if (u8[i] === 0x49 && u8[i + 1] === 0x49 && u8[i + 2] === 0x2a && u8[i + 3] === 0 && u8[i + 5] === 0 && i > 0) return i;
  }
  return -1;
}

/** Date de prise de vue (AAAA-MM-JJ) d'un ArrayBuffer ou Uint8Array, ou ''. */
export function exifDate(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const t = tiffStart(u8); if (t < 0 || t + 8 > u8.length) return '';
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const le = u8[t] === 0x49;
  const u16 = o => dv.getUint16(t + o, le), u32 = o => dv.getUint32(t + o, le);
  const ok = (o, n) => o >= 0 && t + o + n <= u8.length;
  if (!ok(4, 4)) return '';
  const tags = new Map();
  const readIFD = (off, depth = 0) => {
    if (!ok(off, 2) || depth > 2) return;
    const n = u16(off);
    for (let k = 0; k < n; k++) {
      const e = off + 2 + k * 12; if (!ok(e, 12)) return;
      const tag = u16(e), type = u16(e + 2), count = u32(e + 4);
      if (tag === EXIF_IFD) readIFD(u32(e + 8), depth + 1);
      else if (DATE_TAGS.includes(tag) && type === 2 && count >= 10 && !tags.has(tag)) {
        const at = count > 4 ? u32(e + 8) : e + 8; if (!ok(at, Math.min(count, 19))) continue;
        let s = ''; for (let j = 0; j < Math.min(count, 19); j++) s += String.fromCharCode(u8[t + at + j]);
        tags.set(tag, s);
      }
    }
  };
  try { readIFD(u32(4)); } catch { return ''; }
  for (const tag of DATE_TAGS) { const d = exifDateToISO(tags.get(tag)); if (d) return d; }
  return '';
}

/** Date de prise de vue d'un fichier ou d'un blob (lit seulement le début). */
export async function exifDateOf(blob) {
  try { return exifDate(await blob.slice(0, 512 * 1024).arrayBuffer()); } catch { return ''; }
}
