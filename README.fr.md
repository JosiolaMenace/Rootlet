<div align="center">

<img src="assets/icon-512.png" width="96" alt="Logo Rootlet">

[English](README.md) · **Français**

# Rootlet · logiciel de généalogie gratuit et hors ligne

**L'arbre généalogique de MyHeritage, mais gratuit, sans compte et sans limite de 250 personnes.**
Plus clair qu'Ahnenblatt, plus simple qu'Ancestris ou Gramps. Disponible pour Windows, macOS et Linux.

[**⬇ Télécharger Rootlet**](../../releases/latest) · [Langues](#disponible-en-7-langues) · [Fonctionnalités](#fonctionnalités) · [Comparatif](#rootlet-face-aux-autres-logiciels-de-généalogie) · [Carte](#carte-de-la-famille) · [Impression](#impression-darbres-généalogiques) · [Soutenir](#soutenir-rootlet) · [English](README.md)

[![Soutenir Rootlet sur Ko-fi](https://img.shields.io/badge/Ko--fi-Offrir%20un%20caf%C3%A9-FF5E5B?logo=kofi&logoColor=white)](https://ko-fi.com/josiolamenace)

![Arbre généalogique interactif Rootlet : vue famille sur plusieurs générations](docs/vue-famille.png)

</div>

Rootlet est un **logiciel d'arbre généalogique gratuit** qui s'installe sur votre ordinateur, comme un vrai logiciel. Vous construisez votre généalogie avec un **arbre interactif** inspiré de « Mon arbre » de MyHeritage. Vous **importez votre fichier GEDCOM** depuis MyHeritage, Geneanet, Ancestry, Heredis, Ahnenblatt, Ancestris ou Gramps. Vous **imprimez des arbres modernes** sur autant de générations que vous voulez. Tout reste **sur votre ordinateur** : pas d'abonnement, pas de compte, pas de publicité, et aucune donnée envoyée sur Internet.

## Disponible en 7 langues

| | | | |
|---|---|---|---|
| 🇬🇧 **English** | 🇫🇷 **Français** | 🇪🇸 **Español** | 🇩🇪 **Deutsch** |
| 🇮🇹 **Italiano** | 🇵🇹 **Português** | 🇵🇱 **Polski** | |

Rootlet s'ouvre dans la langue de votre ordinateur ou de votre téléphone, et en anglais sinon. Vous pouvez en changer à tout moment avec le bouton drapeau en haut à droite, sur l'écran d'accueil ou dans les paramètres. Les dates, les noms des mois, les liens de parenté et les arbres imprimés suivent la langue choisie. L'installeur Windows est traduit lui aussi.

## Télécharger et installer

| Système | Fichier à télécharger | Installation |
|---|---|---|
| **Windows 10 / 11** | `Rootlet_x.y.z_x64-setup.exe` | Double-cliquez sur l'installeur, sans droits administrateur. Un fichier `.msi` est aussi proposé. |
| **macOS 10.15 et plus** (Intel et Apple Silicon) | `Rootlet_x.y.z_universal.dmg` | Ouvrez le `.dmg` et glissez Rootlet dans Applications. |
| **Linux** | `.AppImage`, `.deb` ou `.rpm` | `.deb` pour Ubuntu et Debian, `.rpm` pour Fedora, ou l'AppImage à lancer directement. |
| **Sans installation** | `Rootlet.html` | Un seul fichier à ouvrir dans le navigateur, pratique sur un ordinateur où l'on ne peut rien installer. |

👉 Tous les fichiers sont sur la page **[Dernière version](../../releases/latest)**.

> Les installeurs ne sont pas encore signés numériquement. Windows peut afficher « Windows a protégé votre ordinateur » : cliquez sur **Informations complémentaires**, puis **Exécuter quand même**. Sur macOS, faites un **clic droit sur Rootlet → Ouvrir** la première fois, ou allez dans Réglages → Confidentialité et sécurité → **Ouvrir quand même**.

## Mises à jour

Rootlet demande une fois s'il peut rechercher une nouvelle version à chaque ouverture. Le menu ☰ contient un encart **Mises à jour** : votre version, un bouton pour vérifier à nouveau, et un bouton **Mettre à jour** quand une nouvelle version est sortie. Sous Windows, macOS et Linux (AppImage), la mise à jour se télécharge, s'installe et relance Rootlet ; les mises à jour sont signées, donc seules les versions publiées par le projet sont installées. La seule requête envoyée est adressée à GitHub, pour lire le numéro de la dernière version.

## Vos arbres sont des fichiers, sur votre ordinateur

- Chaque arbre est **enregistré automatiquement** dans `Documents/Rootlet/Trees` (ou `Arbres` si vous utilisiez déjà Rootlet), sous la forme d'un fichier `.rootlet` qui contient aussi les photos.
- Vous pouvez **copier ces fichiers** sur une clé USB, un disque externe, OneDrive, Dropbox ou Google Drive. En double-cliquant sur un fichier `.rootlet` ou `.ged`, il s'ouvre dans Rootlet.
- Un arbre supprimé n'est pas effacé : il est déplacé dans la corbeille de Rootlet (`Documents/Rootlet/Trash`, ou `Corbeille` si vous utilisiez déjà Rootlet).
- Rootlet ouvre aussi les fichiers **GEDCOM**, le format standard de la généalogie, et exporte dans ce même format, pour que vous ne soyez jamais prisonnier d'un logiciel.

## Fonctionnalités

### Arbre généalogique interactif
- **Vue famille** : ancêtres, frères et sœurs, oncles et tantes, cousins, conjoints et descendants autour d'une personne, avec **autant de générations que vous voulez** (de 1 à 20, ou toutes).
- **Vue ascendance** (arbre de pedigree horizontal) sur **30 générations ou plus**.
- **Vue descendance** de n'importe quel ancêtre.
- **Vue éventail** de 2 à 12 générations, en demi-cercle ou en cercle complet, colorée par branche.
- **Liste** de toutes les personnes, avec tri, filtres et recherche instantanée.
- Navigation fluide (déplacement, zoom, animations), **thème sombre**, raccourcis clavier, et **rapide même sur 20 000 personnes**.

### Fiches individuelles et saisie rapide
- Des boutons **« + »** sur chaque fiche pour ajouter le père, la mère, un frère, une sœur, un conjoint, un fils ou une fille.
- **Plus de 40 types d'événements** : naissance, baptême, mariage, décès, inhumation, profession, domicile, recensement, service militaire, etc.
- **Dates approximatives** (vers, avant, après, entre… et…) et lieux avec autocomplétion.
- Photos, biographie, notes de recherche et sources (actes, registres, archives).
- Adoptions, familles recomposées, demi-frères et demi-sœurs, divorces et remariages.
- **Annuler / rétablir** sans limite.

### Outils pour le généalogiste
- **Vérificateur de cohérence** : naissance après le décès, parent trop jeune, personne qui serait son propre ancêtre… (21 contrôles).
- **Faits manquants** dans la lignée directe, **détection et fusion de doublons**.
- **Calcul du lien de parenté** : cousin issu de germain, grand-oncle, beau-frère, etc.
- **Statistiques** : patronymes et lieux les plus fréquents, naissances par décennie, âge moyen.

### Sources vérifiées, y compris par les agents IA
- Chaque fait peut citer ses sources, avec leur qualité (preuve directe, preuve indirecte, douteuse, peu fiable).
- Un fait vérifié sur sa source reçoit une marque discrète : **validé par vous**, ou **vérifié par IA** quand un agent IA (Claude, ChatGPT, Gemini, Grok…) l'a contrôlé. Les faits vérifiés par IA se valident d'un clic dans Outils → Sources vérifiées.
- La marque voyage dans les fichiers GEDCOM. Chaque GEDCOM exporté par Rootlet décrit la convention dans son en-tête : un agent IA à qui vous donnez le fichier sait comment marquer les faits qu'il vérifie, et Rootlet les affiche comme vérifiés au retour.
- Garde-fous : une marque sans source citée est ignorée, et un fait modifié après sa vérification repasse « à revérifier ».
- La convention est ouverte et documentée : [convention de vérification GEDCOM](https://rootlet-dev.github.io/Rootlet/spec/verified/) (en anglais).

## Carte de la famille

La vue **Carte** montre où votre famille a vécu, sur un fond **OpenStreetMap**, comme le FamilyMap de MyHeritage, avec plus de filtres :

- **Événements** : naissances, mariages, décès, ou autres faits (domicile, métier…), et une période de dates.
- **Personnes affichées** : lignée directe (la personne et ses ancêtres seulement, sans frères, sœurs, oncles ni tantes), lignée directe et descendants (avec enfants et petits-enfants), famille élargie ou tout l'arbre, sur le nombre de générations choisi.
- **Épingles** regroupées avec le nombre d'événements, **carte de chaleur**, ou les deux.
- **Migrations** : une courbe relie le lieu de naissance de chaque parent à celui de son enfant.
- Fond **épuré**, **plan** ou **satellite**, et liste des lieux par pays. Un clic sur un lieu affiche les personnes qui y sont nées, mariées ou décédées.
- Les lieux sont **localisés automatiquement** (OpenStreetMap Nominatim) puis enregistrés dans l'arbre. Un lieu mal placé se corrige en le recherchant ou en cliquant sur la carte. Les coordonnées sont importées et exportées en GEDCOM (`MAP` / `LATI` / `LONG`).
- **Carte à imprimer** en A4 ou A3, au style épuré ou satellite, en PDF, en PNG haute définition ou en SVG. Au style épuré, le SVG se retouche entièrement dans Illustrator, Figma ou Inkscape : eau, rivières, frontières, routes et noms sont des formes vectorielles rangées en calques nommés, dont on peut changer toutes les couleurs, avec titre et légende.

Le fond de carte et la localisation des lieux demandent une connexion Internet. Tout le reste de Rootlet fonctionne hors ligne.

![Carte des lieux de la famille à imprimer, style épuré](docs/carte-familiale.jpg)

## Impression d'arbres généalogiques

Rootlet génère des **arbres à imprimer au style moderne et épuré**, prêts pour un poster, un livret de famille ou une réunion de cousins. Vous pouvez les exporter en **PDF, en PNG haute définition ou en SVG** (vectoriel, pour l'imprimeur).

| Modèle | Usage |
|---|---|
| **Arbre ascendant** (vertical ou horizontal) | Tous les ancêtres d'une personne, sur jusqu'à 20 générations |
| **Arbre descendant** (vertical ou horizontal) | La descendance d'un ancêtre, avec les conjoints |
| **Arbre sablier** | Les ancêtres au-dessus et les descendants en dessous |
| **Graphique solaire** | Les descendants disposés en anneaux, idéal pour les grandes familles |
| **Arbre circulaire** | Une roue d'ascendance sur 360°, jusqu'à 10 générations |

Pour chaque arbre, vous choisissez le titre, le nombre de générations, les informations affichées (années, dates, lieux) et la palette de couleurs.

| Éventail interactif | Arbre circulaire imprimable | Thème sombre |
|---|---|---|
| ![Vue éventail de l'arbre généalogique](docs/vue-eventail.png) | ![Arbre généalogique circulaire à imprimer](docs/graphique-circulaire.png) | ![Thème sombre de Rootlet](docs/theme-sombre.png) |

## Rootlet face aux autres logiciels de généalogie

| | **Rootlet** | MyHeritage (forfait gratuit) | Ahnenblatt | Ancestris | Gramps |
|---|---|---|---|---|---|
| Prix | **Gratuit** | Gratuit jusqu'à 250 personnes | Payant (version de démonstration gratuite) | Gratuit | Gratuit |
| Nombre de personnes | **Illimité** | 250 | Illimité | Illimité | Illimité |
| Compte en ligne | **Aucun** | Obligatoire | Aucun | Aucun | Aucun |
| Où sont vos données | **Sur votre ordinateur** | En ligne | Sur votre ordinateur | Sur votre ordinateur | Sur votre ordinateur |
| Windows / macOS / Linux | **Oui / Oui / Oui** | Dans le navigateur | Windows uniquement | Oui, avec Java | Oui |
| Prise en main | **Arbre interactif moderne, boutons « + »** | Moderne | Interface classique | Complet mais technique | Complet mais technique |
| Arbres à imprimer | **5 modèles modernes, PDF / PNG / SVG** | Oui | Oui | Oui | Oui |
| Carte des lieux | **Épingles, chaleur, migrations, carte à imprimer** | Oui (FamilyMap) | Non | Oui | Oui |
| GEDCOM | **Import et export** | Import et export | Import et export | Format natif | Import et export |

En résumé :

- **Vous venez de MyHeritage ?** Rootlet reprend l'ergonomie de « Mon arbre » (vue famille, boutons « + », fiche latérale), sans abonnement ni limite de taille. Le forfait gratuit de MyHeritage s'arrête à 250 personnes, et au-delà on ne peut plus en ajouter. Exportez votre GEDCOM depuis MyHeritage, puis importez-le dans Rootlet.
- **Vous utilisez Ahnenblatt ?** Rootlet propose une interface plus claire et plus visuelle, et fonctionne aussi sur Mac et Linux.
- **Vous trouvez Ancestris ou Gramps trop complexes ?** Rootlet se concentre sur l'essentiel, avec une saisie rapide et un arbre lisible, sans Java à installer.

Les découvertes automatiques dans les archives et les correspondances ADN de MyHeritage ne sont pas proposées, car elles dépendent de leurs bases de données en ligne.

## Raccourcis clavier

| Touche | Action |
|---|---|
| `Ctrl` + `K` ou `/` | Rechercher une personne |
| `1` à `6` | Vue famille, ascendance, descendance, éventail, liste, carte |
| Flèches | Passer d'une personne à l'autre |
| `Entrée` | Centrer l'arbre sur la personne sélectionnée |
| `E` | Modifier la personne sélectionnée |
| `+` / `-` / `0` / `H` | Zoomer, dézoomer, tout afficher, revenir au centre |
| `Ctrl` + `Z` / `Ctrl` + `Y` | Annuler / rétablir |

## Questions fréquentes

**Rootlet est-il vraiment gratuit ?** Oui. Il n'y a ni version payante, ni abonnement, ni publicité, ni limite de personnes.

**Comment transférer mon arbre MyHeritage vers Rootlet ?** Sur MyHeritage, exportez votre arbre au format GEDCOM (menu Arbre → Gérer les arbres, puis l'export GEDCOM). Dans Rootlet, cliquez sur « Importer un GEDCOM ». Personnes, familles, événements, lieux et notes sont repris.

**Mes données sont-elles envoyées sur Internet ?** Non. Rootlet fonctionne entièrement hors ligne et n'a aucun serveur. Seuls le fond de carte et la localisation automatique des lieux utilisent Internet, quand vous ouvrez la vue Carte.

**Dans quelles langues Rootlet existe-t-il ?** Anglais, français, espagnol, allemand, italien, portugais et polonais. Rootlet suit la langue de votre appareil et vous pouvez la changer avec le bouton drapeau.

**Comment sauvegarder mon arbre ?** Il est enregistré automatiquement dans `Documents/Rootlet`. Copiez ce dossier où vous voulez (clé USB, cloud). Le menu ☰ → Exporter / sauvegarder permet aussi d'enregistrer une copie ou un GEDCOM.

---

## Soutenir Rootlet

Rootlet est gratuit et open source, et le restera : pas de version payante, pas de compte, pas de publicité, pas de limite de personnes. Il est développé sur du temps libre, pour tous ceux qui veulent garder leur histoire familiale chez eux.

Si Rootlet vous aide dans vos recherches, vous pouvez offrir un café sur **[Ko-fi](https://ko-fi.com/josiolamenace)** ☕

Pas d'humeur à donner ? Une ⭐ sur cette page, un signalement de bug ou un mot à un autre généalogiste aident tout autant.

[![Soutenir Rootlet sur Ko-fi](https://img.shields.io/badge/Ko--fi-Offrir%20un%20caf%C3%A9-FF5E5B?logo=kofi&logoColor=white)](https://ko-fi.com/josiolamenace)

## Développement

Cette partie ne concerne que les personnes qui modifient le code.

```bash
npm install
npm test               # tests (modèle, GEDCOM, mises en page, graphiques)
npm run build          # dist/Rootlet.html (fichier unique) et dist/web (version installable)
npm run desktop        # application de bureau en mode développement (Rust requis)
npm run desktop:build  # installeur pour le système courant
```

L'interface est écrite en TypeScript et [Preact](https://preactjs.com). L'application de bureau utilise [Tauri](https://tauri.app), qui s'appuie sur le moteur web du système : l'installeur ne pèse que quelques Mo.

- `src/model` : données, annulation, stockage, dates, recherche, vérifications
- `src/gedcom` : lecture et écriture GEDCOM (UTF-8, ANSEL, Windows-1252)
- `src/views` : mises en page et rendu canvas des arbres
- `src/charts` : graphiques SVG imprimables
- `src/ui` : interface
- `src/i18n` : traductions (textes source en français, un dictionnaire JSON par langue)
- `src-tauri` : application de bureau (fenêtre, fichiers dans Documents/Rootlet, association des fichiers .ged et .rootlet)

### Publier une nouvelle version

Augmentez le champ `version` de `package.json` (par exemple `1.2.0`), puis envoyez le code sur `main`. GitHub Actions crée alors la release avec les installeurs Windows, macOS et Linux et `Rootlet.html`, et utilise `RELEASE_NOTES.md` comme description.

Licence MIT.
