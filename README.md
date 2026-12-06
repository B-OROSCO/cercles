# Cercles de relations

Un carnet de relations personnel. On y range ses proches en **cercles** (famille, amis, professionnel, association…), on note les **évènements** partagés (repas, mariage, séminaire…) et l'application en tire un **graphe de connexions** : qui se connaît, à quel point, et par qui passent les ponts entre vos cercles.

## Fonctionnalités

- **Graphe interactif** (d3) : deux personnes sont reliées dès qu'elles ont partagé un évènement, et le trait s'épaissit avec le nombre d'évènements. Filtres par cercle (tous ou aucun d'un clic), période ou évènement, et remise à zéro des filtres. Vue « personnes et évènements ». Classement des plus connectés et des passerelles entre cercles.
- **Graphes de relations** (onglet Relations) : le réseau des liens directs, coloré par type de relation et fléché pour les liens orientés, avec la parenté déduite en option. Un arbre généalogique par générations autour de la personne choisie (toute la famille, ascendance ou descendance), avec les années de vie : un clic sur une carte recentre l'arbre. Le bouton ⊘ masque une personne, et ce masquage est mémorisé. Des cases masquent aussi les personnes décédées ou les conjoints par alliance.
- **Fiches de personnes** : nom de famille, prénoms et surnom distincts (le nom affiché est « premier prénom + nom »), photo, e-mail, téléphone, date de naissance (avec ou sans l'année), date de décès (âge au décès, plus de rappel d'anniversaire), adresse et note. Âge et anniversaires à venir.
- **Calendriers** : vue mensuelle et vue annuelle des évènements, avec les anniversaires en option. Un clic ouvre la fiche de l'évènement, et le « + » d'un jour en crée un à cette date.
- **Types d'évènements** : mariage, anniversaire, fête, repas, naissance, baptême, obsèques, vacances, sortie, réunion, vie associative, autre. Le type est deviné d'après le titre, et vous pouvez filtrer par type dans la liste, les calendriers et le graphe.
- **Évènements** : recherche des participants par prénom ou nom, tri par prénom ou par nom, filtre par cercle ou par participation. Images et documents joints à chaque évènement (stockés dans le navigateur, avec IndexedDB).
- **Parenté déduite** : à partir des liens parent / enfant, frère / sœur, grand-parent et conjoints, et du genre de chacun, la fiche liste toute la famille. Exemples : père, sœur, demi-frère, grand-mère, oncle, nièce, cousin germain, beau-frère, gendre, tante par alliance.
- **Parentés à vérifier** : chaque parenté déduite peut être confirmée (elle devient une relation enregistrée), ajustée (type et libellé modifiables avant d'enregistrer) ou rejetée si elle est fausse. Une liste de revue permet de tout passer en revue, et un bouton « Tout confirmer » est disponible.
- **Liens directs typés** : conjoints, parent / enfant, frère / sœur, grand-parent, autre famille, amis, collègues, manager, autre. Les liens orientés se lisent dans les deux sens (« parent de » ou « enfant de »), avec une précision libre en option.
- **Import de contacts** : colonnes « Conjoint » et « Parents » (noms complets) pour créer les liens familiaux en même temps ; deux homonymes nés à des dates différentes restent deux personnes. CSV (Google Contacts, Outlook, tableur, en français ou en anglais) et vCard `.vcf` (iPhone, Android, Mac, y compris vCard 2.1 en quoted-printable). Un aperçu s'affiche avant l'import. Les doublons sont détectés et leurs fiches complétées sans rien écraser. Les groupes du fichier sont rattachés aux cercles du même nom.
- **Comptes** : sur un hébergement PHP avec PostgreSQL ou MySQL, l'accès demande une connexion et les données de chaque compte sont enregistrées sur le serveur (pièces jointes comprises). Chaque compte peut se relier à sa fiche personnelle et changer son mot de passe. À la première connexion, les données déjà saisies dans le navigateur peuvent être reprises dans le compte.
- **Cercles imbriqués** : un cercle peut faire partie d'un sur-cercle (ex. « Famille élargie » qui regroupe les branches Martin et Durand, ou une entreprise et ses équipes). Les membres des sous-cercles comptent dans le sur-cercle, et cocher un sur-cercle dans les filtres coche ses sous-cercles.
- **Couples** : une date de mariage ou de PACS « avec » une personne crée la relation de conjoints et s'inscrit aussi sur sa fiche. Par défaut, l'enfant dont un seul parent est connu est aussi l'enfant du conjoint de ce parent (parenté déduite, à confirmer ou rejeter dans la revue).
- **Indicateurs** : un onglet de chiffres clés (personnes, âges, cercles, évènements, liens, parentés à vérifier, personnes isolées) et de répartitions (par cercle, par année, par type, par âge, les plus connectées, fiches à compléter).
- **Arrière-grands-parents** : déduits des chaînes parent / enfant, ou enregistrés directement (relation « Arrière-grand-parent / arrière-petit-enfant ») sans connaître les générations intermédiaires.
- **Nom de naissance** : facultatif (ex. nom de jeune fille), affiché « née Dupont » sur la fiche et dans le tableau, pris en compte par la recherche et l'import de contacts.
- **Filtre par liste** : la colonne Genre du tableau Personnes se filtre en choisissant une valeur.
- **Autres dates** : en plus de la naissance, une fiche peut porter un décès et des dates de mariage, PACS, fiançailles, divorce, baptême, diplôme, emménagement, retraite ou libres. Les anniversaires de mariage et de PACS s'affichent dans le calendrier.
- **Partage des cercles** : chaque cercle peut être partagé avec d'autres utilisateurs, en lecture ou en modification. Ils voient ses membres, ses évènements (pièces jointes comprises) et les liens entre ses membres. Ce qu'ils ajoutent dans un cercle partagé en modification est enregistré chez son propriétaire.
- **Administration** : l'administrateur crée un compte depuis la fiche d'une personne (« Créer un compte »), choisit les cercles à lui partager et obtient un lien d'invitation valable 7 jours. La liste des utilisateurs permet de renvoyer un lien (ou de réinitialiser un mot de passe), de nommer un autre administrateur ou de supprimer un compte.
- **Mode navigateur** : sans API PHP (développement, hébergement statique), tout reste dans le navigateur (`localStorage`, pièces jointes dans IndexedDB). La sauvegarde complète en JSON inclut les pièces jointes. Les anciens exports de l'artefact sont migrés automatiquement.

- **Sélection multiple** : des cases à cocher dans le tableau Personnes (la case d'en-tête coche les lignes filtrées). Actions en lot : ajouter à un cercle ou en retirer, ajouter à un évènement ou en retirer, créer un évènement avec la sélection, définir le genre, supprimer.
- **Tableaux** : tri par clic sur l'en-tête et filtre sur chaque colonne (« >2 » ou « =0 » pour les nombres).
- **Suppression depuis les fiches** : une personne, une relation ou un évènement se supprime depuis sa fiche ou son formulaire, toujours après confirmation.

## Développement

```bash
npm install
npm run dev      # serveur de développement
npm test         # tests unitaires (vitest)
npm run build    # version de production dans dist/
```

## Publication sur LWS

`npm run build` produit le dossier `dist/`, un site statique qui marche à la racine d'un domaine ou dans un sous-dossier. Deux façons de le publier :

- **À la main** : déposez le contenu de `dist/` (`index.html` et le dossier `assets/`) dans le dossier web de l'hébergement, via le gestionnaire de fichiers du panneau LWS ou un client FTP.
- **Automatiquement** : le workflow `.github/workflows/deploy-lws.yml` publie par FTP à chaque mise à jour de `main`. Renseignez une fois, dans *Settings → Secrets and variables → Actions*, les variables `FTP_SERVER`, `FTP_USERNAME` et `FTP_DIR` (dossier web, ex. `public_html/`), ainsi que le secret `FTP_PASSWORD`.

### Installation des comptes (une seule fois)

1. Dans le panneau LWS, créez une base PostgreSQL (ou MySQL) et notez le serveur, le port s'il n'est pas habituel, le nom de la base, l'utilisateur et son mot de passe.
2. Ouvrez `https://votre-site/api/install.php`, choisissez le type de base, saisissez ces informations puis l'e-mail et le mot de passe du compte administrateur.
3. La page écrit `api/config.php` sur le serveur (jamais dans le dépôt), crée les tables (préfixe `cx_`) et le dossier protégé `api/data/` des pièces jointes. Elle se désactive ensuite d'elle-même.

Les publications suivantes ne touchent ni `api/config.php` ni `api/data/`.

L'API (`api/index.php`) utilise des sessions PHP (cookie `HttpOnly`, `SameSite=Strict`), des mots de passe hachés (`password_hash`), un en-tête obligatoire contre les requêtes venues d'autres sites et une limite de 10 essais de connexion ratés par quart d'heure.

## Structure

| Fichier | Rôle |
| --- | --- |
| `index.html` | Structure de la page et des onglets |
| `src/boot.js` | Démarrage : connexion si l'API PHP répond, sinon mode navigateur |
| `src/server.js` | Appels à l'API, écran de connexion, enregistrement des changements sur le serveur |
| `public/api/` | API PHP (`index.php`), outils communs (`lib.php`), installation (`install.php`) |
| `src/main.js` | Interface : graphe, tableaux, formulaires, import |
| `src/model.js` | Modèle de données, types de liens, dates, migration |
| `src/calendar.js` | Grilles de mois et anniversaires (sans DOM) |
| `src/relations.js` | Onglet Relations : réseau des liens et arbre familial |
| `src/familytree.js` | Mise en page de l'arbre par générations (sans DOM) |
| `src/table.js` | Tableaux triables et filtrables |
| `src/review.js` | Parentés déduites : liste à vérifier, conversion en relation |
| `src/kinship.js` | Déduction de la parenté (sans DOM) |
| `src/files.js` | Pièces jointes dans IndexedDB |
| `src/contacts.js` | Lecture des fichiers CSV et vCard (sans DOM) |
| `src/style.css` | Styles (thème clair et sombre) |
| `tests/` | Tests unitaires |
