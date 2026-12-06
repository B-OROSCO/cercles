// Démarrage : mode serveur (connexion obligatoire) si l'API PHP répond, sinon mode navigateur.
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
