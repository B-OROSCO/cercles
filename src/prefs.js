// Préférences d'affichage gardées dans le navigateur : thème (automatique, clair, sombre) et affichage compact.
const TH = [
  { id: 'auto', icon: '◐', nom: 'Thème automatique (celui de l\'appareil)' },
  { id: 'light', icon: '☀', nom: 'Thème clair' },
  { id: 'dark', icon: '☾', nom: 'Thème sombre' },
];
const get = (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
const set = (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignoré */ } };

function applyTheme(id) {
  const r = document.documentElement;
  r.style.colorScheme = id === 'auto' ? '' : id;
  r.dataset.theme = id;
  const t = TH.find(x => x.id === id), b = document.getElementById('th-btn');
  if (b) { b.textContent = `${t.icon}`; b.title = `${t.nom} : cliquer pour changer`; }
}
function applyCompact(on) {
  document.documentElement.classList.toggle('compact', on);
  document.getElementById('cp-btn')?.setAttribute('aria-pressed', String(on));
}
export function initPrefs() {
  let th = get('cercles-theme', 'auto'); if (!TH.some(x => x.id === th)) th = 'auto';
  applyTheme(th); applyCompact(get('cercles-compact', '') === '1');
  document.getElementById('th-btn')?.addEventListener('click', () => {
    th = TH[(TH.findIndex(x => x.id === th) + 1) % TH.length].id; set('cercles-theme', th); applyTheme(th);
    dispatchEvent(new Event('resize'));
  });
  document.getElementById('cp-btn')?.addEventListener('click', () => {
    const on = !document.documentElement.classList.contains('compact'); set('cercles-compact', on ? '1' : ''); applyCompact(on);
  });
}
