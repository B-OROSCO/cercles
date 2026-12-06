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
import { S, detect, api, loginScreen, invitationScreen, notInstalledScreen } from './server.js';

async function start() {
  if (await detect()) {
    if (!S.installed) { notInstalledScreen(); return; }
    const inv = location.hash.match(/^#invitation=([a-f0-9]{48})$/);
    if (inv) { history.replaceState(null, '', location.pathname + location.search); await invitationScreen(inv[1]); }
    else if (!S.user) await loginScreen();
    S.data = await api('data');
  }
  document.documentElement.classList.toggle('remote', S.remote);
  await import('./main.js');
}
start().catch(e => {
  document.body.insertAdjacentHTML('afterbegin', `<p class="msg" style="padding:16px">Chargement impossible : ${String(e.message || e).replace(/[<>&]/g, '')}. Rechargez la page.</p>`);
});
