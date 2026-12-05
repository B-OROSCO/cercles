# Cercles de relations

Un carnet de relations personnel. On y range ses proches en **cercles** (famille, amis, professionnel, association…), on note les **évènements** partagés (repas, mariage, séminaire…) et l'application en tire un **graphe de connexions** : qui se connaît, à quel point, et par qui passent les ponts entre vos cercles.

## Fonctionnalités

- **Graphe interactif** (d3) : deux personnes sont reliées dès qu'elles ont partagé un évènement, et le trait s'épaissit avec le nombre d'évènements. Filtres par cercle, période ou évènement. Vue « personnes et évènements ». Classement des plus connectés et des passerelles entre cercles.
- **Fiches de personnes** : photo, e-mail, téléphone, date de naissance (avec ou sans l'année), adresse et note. Âge et anniversaires à venir.
- **Liens directs typés** : conjoints, parent / enfant, frère / sœur, grand-parent, autre famille, amis, collègues, manager, autre. Les liens orientés se lisent dans les deux sens (« parent de » ou « enfant de »), avec une précision libre en option.
- **Import de contacts** : CSV (Google Contacts, Outlook, tableur, en français ou en anglais) et vCard `.vcf` (iPhone, Android, Mac, y compris vCard 2.1 en quoted-printable). Un aperçu s'affiche avant l'import. Les doublons sont détectés et leurs fiches complétées sans rien écraser. Les groupes du fichier sont rattachés aux cercles du même nom.
- **Données locales** : tout reste dans le navigateur (`localStorage`). Vous pouvez exporter et importer en JSON. Les anciens exports de l'artefact sont migrés automatiquement.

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

Les données restent dans le navigateur de chaque visiteur : rien n'est envoyé au serveur.

## Structure

| Fichier | Rôle |
| --- | --- |
| `index.html` | Structure de la page et des onglets |
| `src/main.js` | Interface : graphe, tableaux, formulaires, import |
| `src/model.js` | Modèle de données, types de liens, dates, migration |
| `src/contacts.js` | Lecture des fichiers CSV et vCard (sans DOM) |
| `src/style.css` | Styles (thème clair et sombre) |
| `tests/` | Tests unitaires |
