// Page « Confidentialité » : information des utilisateurs et des personnes enregistrées (RGPD, articles 13 et 14).
// Sans DOM : testée dans tests/privacy.test.js.

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** remote : mode serveur (comptes) ou mode navigateur ; contact : e-mail de l'administrateur, s'il est connu. */
export function privacyHTML({ remote = true, contact = null } = {}) {
  const qui = contact ? `l'administrateur de ce site, joignable à <a href="mailto:${esc(contact)}">${esc(contact)}</a>` : 'l\'administrateur de ce site (la personne qui vous a invité)';
  if (!remote) {
    return `<h3>Confidentialité</h3>
      <p>Dans ce mode, tout reste dans ce navigateur, sur cet appareil : rien n'est envoyé sur un serveur, et aucune donnée n'est transmise à des tiers. Le téléchargement des données et des fichiers (onglet Données) vous en donne une copie ; effacer les données du site dans le navigateur les supprime.</p>
      <p><b>Bon usage.</b> N'enregistrez sur les autres que ce qu'ils accepteraient de lire. Évitez les informations sensibles (santé, religion, opinions, orientation sexuelle) et restez prudent avec les photos d'enfants.</p>`;
  }
  return `<h3>Confidentialité</h3>
    <p><b>Qui.</b> Cercles est un outil privé et non commercial, géré par ${qui}. Seules les personnes invitées y ont accès.</p>
    <p><b>Quelles données.</b> Pour les comptes : l'adresse e-mail et le mot de passe (conservé sous forme chiffrée irréversible). Dans les fiches saisies par les utilisateurs : noms, dates (naissance, union, décès), coordonnées, réseaux sociaux, photos, évènements, liens entre personnes et pièces jointes.</p>
    <p><b>Pourquoi.</b> Garder la mémoire des liens familiaux, amicaux et professionnels et la partager entre proches. Pas de publicité, pas de revente, pas de mesure d'audience : les seuls cookies servent à rester connecté (session, et « Se souvenir de moi » pendant 30 jours si vous le cochez ; l'appareil est alors noté par son navigateur et son système, rien de plus).</p>
    <p><b>Où.</b> Sur un serveur de l'hébergeur LWS, en France. Aucune donnée n'est transmise à des tiers, et les polices de caractères sont servies par le site lui-même.</p>
    <p><b>Qui voit quoi.</b> Chaque utilisateur voit ses propres données et les cercles que d'autres ont choisi de partager avec lui, en lecture ou en modification.</p>
    <p><b>Combien de temps.</b> Les données restent tant que le compte qui les a saisies existe, et sont effacées avec lui. L'historique des modifications est gardé 90 jours, les sauvegardes automatiques de chaque compte (30 dernières) sont effacées avec le compte. Les rappels par e-mail ne partent qu'aux comptes qui les ont demandés. Une invitation jamais acceptée est effacée après 6 mois ; les essais de connexion (adresse IP) après 15 minutes. La session se ferme après 4 heures sans activité ; un appareil mémorisé est oublié après 30 jours sans visite, à la déconnexion ou depuis Mon compte. Les liens envoyés par e-mail (mot de passe oublié, connexion) servent une seule fois et expirent après 1 heure ou 15 minutes.</p>
    <p><b>Vos droits.</b> Copie de vos données : onglet Données, « Sauvegarde complète ». Correction : modifiez les fiches. Effacement : Mon compte, « Supprimer mon compte ». Une personne qui figure dans une fiche sans avoir de compte peut demander à ${contact ? `<a href="mailto:${esc(contact)}">l'administrateur</a>` : 'l\'administrateur'} de voir ce qui la concerne, de le corriger ou de l'effacer. En cas de désaccord, vous pouvez saisir la CNIL (<a href="https://www.cnil.fr/fr/plaintes" target="_blank" rel="noopener noreferrer">cnil.fr</a>).</p>
    <p><b>Bon usage.</b> N'enregistrez sur les autres que ce qu'ils accepteraient de lire. Évitez les informations sensibles (santé, religion, opinions, orientation sexuelle) et restez prudent avec les photos d'enfants.</p>`;
}
