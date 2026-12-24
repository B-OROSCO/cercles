// Démarrage : mode serveur (connexion obligatoire) si l'API PHP répond, sinon mode navigateur.
// Polices servies par le site lui-même (aucune requête vers Google Fonts : l'adresse IP des visiteurs reste chez nous).
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/sora/latin-500.css';
import '@fontsource/sora/latin-600.css';
import '@fontsource/inter/latin-ext-400.css';
import '@fontsource/inter/latin-ext-500.css';
import '@fontsource/inter/latin-ext-600.css';
import '@fontsource/sora/latin-ext-500.css';
import '@fontsource/sora/latin-ext-600.css';
// Titres du skin Parchemin : le navigateur ne télécharge cette police que si ce skin est utilisé.
import '@fontsource/source-serif-4/latin-600.css';
import '@fontsource/source-serif-4/latin-ext-600.css';
import { applyLook, applySkin } from './prefs.js';
import { S, detect, api, loginScreen, invitationScreen, linkScreen, notInstalledScreen } from './server.js';

async function start() {
  applyLook(); // avant la connexion : l'écran de connexion a déjà le thème et le skin de cet appareil
  if (await detect()) {
    if (!S.installed) { notInstalledScreen(); return; }
    // Liens reçus par e-mail : le jeton est dans l'ancre (#…), jamais envoyé au serveur dans l'adresse ni gardé dans l'historique.
    const h = location.hash.match(/^#(invitation|reinit|connexion)=([a-f0-9]{48})$/);
    if (h) history.replaceState(null, '', location.pathname + location.search);
    if (h?.[1] === 'invitation') await invitationScreen(h[2]);
    else if (h && (h[1] === 'reinit' || !S.user)) await linkScreen(h[1], h[2]);
    else if (!S.user) await loginScreen();
    S.data = await api('data');
    applySkin(S.data.skin);
  }
  document.documentElement.classList.toggle('remote', S.remote);
  await import('./main.js');
}
// Application installable (PWA) : le service worker garde le site pour un usage hors ligne (HTTPS uniquement).
if ('serviceWorker' in navigator && !import.meta.env.DEV) {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  // Fichiers déjà chargés par cette visite : le service worker les garde pour la suivante, même hors ligne.
  navigator.serviceWorker.ready.then(r => setTimeout(() => r.active?.postMessage({ garder: performance.getEntriesByType('resource').map(e => e.name.split('#')[0]) }), 3000)).catch(() => {});
}
start().catch(e => {
  document.body.insertAdjacentHTML('afterbegin', `<p class="msg" style="padding:16px">Chargement impossible : ${String(e.message || e).replace(/[<>&]/g, '')}. Rechargez la page.</p>`);
});
