// Démarrage : mode serveur (connexion obligatoire) si l'API PHP répond, sinon mode navigateur.
import { S, detect, api, loginScreen, notInstalledScreen } from './server.js';

async function start() {
  if (await detect()) {
    if (!S.installed) { notInstalledScreen(); return; }
    if (!S.user) await loginScreen();
    S.data = await api('data');
  }
  document.documentElement.classList.toggle('remote', S.remote);
  await import('./main.js');
}
start().catch(e => {
  document.body.insertAdjacentHTML('afterbegin', `<p class="msg" style="padding:16px">Chargement impossible : ${String(e.message || e).replace(/[<>&]/g, '')}. Rechargez la page.</p>`);
});
