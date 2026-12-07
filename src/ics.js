// Agenda iCal des anniversaires (naissances, mariages et PACS sans divorce), à importer dans n'importe quel agenda.
// Fonction pure, sans DOM. Le serveur en produit un équivalent pour l'abonnement (api/suivi.php).
import { normBirth } from './model.js';

const esc = s => String(s).replace(/[\;,]/g, c => '\\' + c).replace(/\n/g, '\\n');
const fold = l => { const out = []; let s = l; while (s.length > 74) { out.push(s.slice(0, 74)); s = ' ' + s.slice(74); } out.push(s); return out.join('\r\n'); };
const hash = s => { let h = 5381; for (const c of s) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return h.toString(16); };

/** Texte .ics : un évènement annuel par anniversaire, avec un rappel la veille à 9 h. */
export function icsCalendar(personnes, now = new Date()) {
  const P = new Map(personnes.map(p => [p.id, p])), L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Cercles//Anniversaires//FR', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Anniversaires (Cercles)'];
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const ev = (uid, date, titre, desc) => {
    const known = !date.startsWith('--'), y = known ? date.slice(0, 4) : '2000';
    let md = (known ? date.slice(5) : date.slice(2)).replace('-', '');
    if (md === '0229') md = '0228';
    L.push('BEGIN:VEVENT', `UID:${uid}@cercles`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${y}${md}`, 'RRULE:FREQ=YEARLY', `SUMMARY:${esc(titre)}`, ...(desc ? [`DESCRIPTION:${esc(desc)}`] : []), 'TRANSP:TRANSPARENT',
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT15H', `DESCRIPTION:${esc(titre)}`, 'END:VALARM', 'END:VEVENT');
  };
  const seen = new Set();
  for (const p of personnes) {
    if (p.deces) continue;
    const b = normBirth(p.naissance);
    if (b) ev(hash('n' + p.id), b, `Anniversaire de ${p.nom}`, b.startsWith('--') ? '' : `Né·e en ${b.slice(0, 4)}`);
    for (const d of p.dates || []) {
      if ((d.type !== 'mariage' && d.type !== 'pacs') || !normBirth(d.date)) continue;
      const o = d.avec && P.get(d.avec); if (o?.deces) continue;
      if ((p.dates || []).some(x => x.type === 'divorce' && (!d.avec || !x.avec || x.avec === d.avec))) continue;
      if (o && (o.dates || []).some(x => x.type === 'divorce' && (!x.avec || x.avec === p.id))) continue;
      const k = d.type + [p.id, d.avec || p.id].sort().join('|'); if (seen.has(k)) continue; seen.add(k);
      const qui = o ? `${p.nom} et ${o.nom}` : p.nom, dt = normBirth(d.date);
      ev(hash('u' + k), dt, `Anniversaire ${d.type === 'pacs' ? 'de PACS' : 'de mariage'} de ${qui}`, dt.startsWith('--') ? '' : `Depuis ${dt.slice(0, 4)}`);
    }
  }
  L.push('END:VCALENDAR');
  return L.map(fold).join('\r\n') + '\r\n';
}
