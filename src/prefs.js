// Préférences d'affichage : skin (enregistré avec le compte, copie dans le navigateur), et, propres à chaque appareil,
// thème (automatique, clair, sombre) et affichage compact.
export const THEMES = [
  { id: 'auto', icon: '◐', court: 'Automatique', nom: 'Thème automatique (celui de l\'appareil)' },
  { id: 'light', icon: '☀', court: 'Clair', nom: 'Thème clair' },
  { id: 'dark', icon: '☾', court: 'Sombre', nom: 'Thème sombre' },
];
// Les couleurs de chaque skin sont dans style.css, sous [data-skin=<id>].
export const SKINS = [
  { id: 'origine', nom: 'Origine', note: 'Encre et corail' },
  { id: 'lagon', nom: 'Lagon', note: 'Bleus, formes douces' },
  { id: 'foret', nom: 'Forêt', note: 'Verts, ton calme' },
  { id: 'parchemin', nom: 'Parchemin', note: 'Papier ancien, titres à empattements' },
  { id: 'prune', nom: 'Prune', note: 'Violets, très arrondi' },
  { id: 'contraste', nom: 'Contraste élevé', note: 'Lisibilité maximale' },
];
const get = (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
const set = (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignoré */ } };
const known = (list, id) => (list.some(x => x.id === id) ? id : list[0].id);
const root = () => document.documentElement;

export const theme = () => known(THEMES, get('cercles-theme', ''));
export const skin = () => known(SKINS, root().dataset.skin);
export const compact = () => get('cercles-compact', '') === '1';

function applyTheme(id) {
  root().dataset.theme = id;
  const t = THEMES.find(x => x.id === id), b = document.getElementById('th-btn');
  if (b) { b.textContent = t.icon; b.title = `${t.nom} : cliquer pour changer`; }
}
function applyCompact(on) {
  root().classList.toggle('compact', on);
  document.getElementById('cp-btn')?.setAttribute('aria-pressed', String(on));
}
/** Affiche un skin et le retient pour le prochain démarrage de cet appareil. Un nom inconnu ou vide donne Origine. */
export function applySkin(id) {
  id = known(SKINS, id);
  root().dataset.skin = id; set('cercles-skin', id);
  // Couleur de la barre du navigateur ou de l'application installée.
  const deep = getComputedStyle(root()).getPropertyValue('--deep').trim();
  if (deep) document.querySelector('meta[name=theme-color]')?.setAttribute('content', deep);
}
export function setTheme(id) { set('cercles-theme', id); applyTheme(id); dispatchEvent(new Event('resize')); }
export function setCompact(on) { set('cercles-compact', on ? '1' : ''); applyCompact(on); }

export function applyLook() { applyTheme(theme()); applyCompact(compact()); applySkin(get('cercles-skin', '')); }
export function initPrefs() {
  document.getElementById('th-btn')?.addEventListener('click', () => setTheme(THEMES[(THEMES.findIndex(x => x.id === theme()) + 1) % THEMES.length].id));
  document.getElementById('cp-btn')?.addEventListener('click', () => setCompact(!compact()));
}
