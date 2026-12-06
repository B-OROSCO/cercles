// Réseaux sociaux d'une personne : [{ type, v }] où v est une adresse (URL) ou un identifiant (@pseudo).
// Fonctions pures, sans DOM.

export const RESEAUX = [
  { id: 'facebook', nom: 'Facebook', court: 'f', dom: /(^|\.)(facebook|fb)\.com$/, url: h => `https://www.facebook.com/${h}` },
  { id: 'instagram', nom: 'Instagram', court: 'IG', dom: /(^|\.)instagram\.com$/, url: h => `https://www.instagram.com/${h}` },
  { id: 'linkedin', nom: 'LinkedIn', court: 'in', dom: /(^|\.)linkedin\.com$/, url: h => `https://www.linkedin.com/in/${h}` },
  { id: 'x', nom: 'X (Twitter)', court: 'X', dom: /(^|\.)(twitter|x)\.com$/, url: h => `https://x.com/${h}` },
  { id: 'tiktok', nom: 'TikTok', court: 'TT', dom: /(^|\.)tiktok\.com$/, url: h => `https://www.tiktok.com/@${h}` },
  { id: 'snapchat', nom: 'Snapchat', court: 'SC', dom: /(^|\.)snapchat\.com$/, url: h => `https://www.snapchat.com/add/${h}` },
  { id: 'youtube', nom: 'YouTube', court: 'YT', dom: /(^|\.)(youtube\.com|youtu\.be)$/, url: h => `https://www.youtube.com/@${h}` },
  { id: 'bluesky', nom: 'Bluesky', court: 'bsky', dom: /(^|\.)bsky\.app$/, url: h => `https://bsky.app/profile/${h.includes('.') ? h : h + '.bsky.social'}` },
  { id: 'mastodon', nom: 'Mastodon', court: 'M', dom: /mastodon|mstdn/, url: h => { const m = h.match(/^([^@]+)@(.+)$/); return m ? `https://${m[2]}/@${m[1]}` : ''; } },
  { id: 'whatsapp', nom: 'WhatsApp', court: 'WA', dom: /(^|\.)(whatsapp\.com|wa\.me)$/, url: h => `https://wa.me/${h.replace(/[^\d]/g, '').replace(/^0/, '33')}` },
  { id: 'github', nom: 'GitHub', court: 'GH', dom: /(^|\.)github\.com$/, url: h => `https://github.com/${h}` },
  { id: 'site', nom: 'Site web', court: 'www', dom: null, url: h => `https://${h}` },
];
export const RS = new Map(RESEAUX.map(r => [r.id, r]));

const host = v => { try { return new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; } };
const isUrl = v => /^https?:\/\//i.test(v) || /^[\w-]+(\.[\w-]+)+\/?/.test(v) && !v.includes('@');

/** Devine le réseau d'une adresse ou d'un identifiant (« site » si l'adresse est inconnue). */
export function guessReseau(v, hint = '') {
  hint = String(hint || '').toLowerCase();
  const byHint = RESEAUX.find(r => r.id !== 'site' && (hint.includes(r.id) || hint.includes(r.nom.toLowerCase()) || (r.id === 'x' && hint.includes('twitter'))));
  if (byHint) return byHint.id;
  if (isUrl(v)) { const h = host(v); const r = RESEAUX.find(x => x.dom && x.dom.test(h)); return r ? r.id : 'site'; }
  return '';
}

/** Nettoie une liste [{ type, v }] (type inconnu deviné, doublons retirés). */
export function normReseaux(a) {
  const out = [], seen = new Set();
  for (const x of Array.isArray(a) ? a : []) {
    const v = String(x?.v ?? x?.url ?? '').trim(); if (!v) continue;
    const type = RS.has(x.type) ? x.type : guessReseau(v, x.type) || 'site';
    const k = type + '|' + v.toLowerCase(); if (seen.has(k)) continue; seen.add(k);
    out.push({ type, v });
  }
  return out;
}

/** Adresse cliquable d'un réseau (URL telle quelle, ou construite depuis l'identifiant). */
export function reseauURL(x) {
  const v = String(x.v || '').trim(); if (!v) return '';
  if (/^https?:\/\//i.test(v)) return v;
  const r = RS.get(x.type) || RS.get('site');
  if (isUrl(v) && x.type !== 'mastodon') return `https://${v}`;
  const h = v.replace(/^@/, '');
  return r.url(h) || '';
}
/** Texte court à afficher : l'identifiant si on le connaît, sinon l'adresse sans « https://www. ». */
export function reseauText(x) {
  const v = String(x.v || '').trim();
  if (!/^https?:\/\//i.test(v) && !isUrl(v)) return v.startsWith('@') || x.type === 'site' ? v : '@' + v;
  return v.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');
}
