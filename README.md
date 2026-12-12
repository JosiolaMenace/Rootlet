# Rootlet

**Un arbre généalogique local, gratuit et léger.** Rootlet reprend l'esprit de la section « Mon arbre » de MyHeritage, mais tout fonctionne sur votre ordinateur : pas de compte, pas d'abonnement, pas de limite de personnes et aucune connexion requise.

![Vue famille](docs/vue-famille.png)

## Installer et lancer Rootlet

Il n'y a rien à installer et aucun terminal à ouvrir.

1. Téléchargez **`Rootlet.html`** depuis la [dernière version](../../releases/latest) (ou depuis le dossier [`dist/`](dist/Rootlet.html)).
2. Double-cliquez dessus : l'application s'ouvre dans votre navigateur (Chrome, Edge, Firefox, Safari).
3. C'est tout. Vos arbres sont enregistrés automatiquement dans ce navigateur, sur cet ordinateur.

> **Version installable (facultatif).** Si GitHub Pages est activé sur le dépôt (Settings → Pages → Source : *GitHub Actions*), Rootlet est aussi publié en ligne. Dans Chrome ou Edge, le bouton « Installer » de la barre d'adresse l'ajoute alors comme une vraie application, qui fonctionne ensuite hors ligne.

## Fonctionnalités

**Arbre interactif**
- **Vue famille** : ancêtres, frères et sœurs, oncles et tantes, cousins, conjoints et descendants autour d'une personne. Le nombre de générations n'est pas limité (de 1 à 20, ou toutes).
- **Vue ascendance** horizontale, jusqu'à 30 générations ou plus, avec des fiches « Ajouter le père / la mère ».
- **Vue descendance** de n'importe quel ancêtre.
- **Vue éventail** de 2 à 12 générations, en demi-cercle ou en cercle complet, colorée par branche, par sexe ou en monochrome.
- **Liste** de toutes les personnes, avec tri, filtres (lettre, sexe, en vie ou décédé) et recherche.
- Navigation fluide : glisser pour se déplacer, molette ou pincement pour zoomer, transitions animées et raccourcis clavier.

**Édition**
- Boutons **« + »** sous chaque fiche : ajouter le père, la mère, un frère, une sœur, un conjoint, un fils ou une fille.
- Panneau latéral : famille immédiate, chronologie des événements avec les âges, photos et biographie.
- Fiche complète : noms (préfixe, suffixe, surnom, nom d'épouse), naissance, décès, cause, inhumation, **plus de 40 types d'événements** (profession, domicile, baptême, mariage, recensement, service militaire…), dates précises ou approximatives (vers, avant, après, entre…), lieux avec autocomplétion, biographie, notes, sources et photos.
- Liens familiaux : relier une personne existante, retirer un lien, gérer les parents (adoption, famille d'accueil), unions (marié, partenaires, divorcé…).
- **Annuler / rétablir** illimité (Ctrl+Z / Ctrl+Y).

**Données**
- **Sauvegarde automatique** et plusieurs arbres (créer, renommer, dupliquer, supprimer).
- **Import / export GEDCOM** (5.5.1, UTF-8, ANSEL, Windows-1252). Compatible avec MyHeritage, Geneanet, Ancestry, Heredis, Gramps… Les balises inconnues sont conservées à l'export.
- Export GEDCOM avec option de masquage des personnes vivantes.
- **Sauvegarde complète `.rootlet`** avec les photos, pour transférer un arbre sur un autre ordinateur.

**Outils**
- **Vérificateur de cohérence** : une vingtaine de contrôles (dates impossibles, parents trop jeunes, propre ancêtre…).
- **Faits manquants** dans la lignée directe.
- **Doublons possibles**, avec comparaison et fusion.
- **Lien de parenté** entre deux personnes (cousin issu de germain, grand-oncle…).
- **Statistiques** : noms et lieux les plus fréquents, naissances par décennie, etc.

**Graphiques imprimables** (style moderne, 4 palettes)
- Ascendant, descendant, sablier (vertical ou horizontal), solaire et circulaire.
- Impression, PDF, PNG haute définition ou SVG.

| Éventail | Graphique circulaire | Thème sombre |
|---|---|---|
| ![](docs/vue-eventail.png) | ![](docs/graphique-circulaire.png) | ![](docs/theme-sombre.png) |

## Performances

Les arbres sont dessinés sur `<canvas>`, avec masquage des parties hors écran et niveaux de détail selon le zoom. Sur un arbre de **20 000 personnes**, l'import GEDCOM et le premier affichage prennent environ 2 secondes. La vue famille avec toutes les générations (≈ 5 700 fiches) reste à 60 images par seconde pendant le déplacement.

## Vos données

- Tout est stocké dans le navigateur (IndexedDB) de l'ordinateur utilisé. Rien n'est envoyé sur Internet.
- Si vous videz les données de navigation, les arbres sont effacés : exportez régulièrement une **sauvegarde** (menu ☰ → Exporter / sauvegarder).
- Les découvertes et correspondances de MyHeritage (Record Matches) ne sont pas proposées, car elles dépendent de leurs bases de données.

## Raccourcis clavier

| Touche | Action |
|---|---|
| `Ctrl` + `K` ou `/` | Rechercher une personne |
| `1` à `5` | Famille, ascendance, descendance, éventail, liste |
| Flèches | Passer d'une personne à l'autre |
| `Entrée` | Centrer l'arbre sur la personne sélectionnée |
| `E` | Modifier la personne sélectionnée |
| `+` / `-` / `0` / `H` | Zoomer, dézoomer, tout afficher, revenir au centre |
| `Ctrl` + `Z` / `Ctrl` + `Y` | Annuler / rétablir |

## Développement

Cette partie ne concerne que les personnes qui modifient le code. Il faut Node.js 20 ou plus.

```bash
npm install
npm test          # tests (modèle, GEDCOM, mises en page, graphiques)
npm run build     # génère dist/Rootlet.html (fichier unique) et dist/web (version installable)
```

Organisation du code : TypeScript et [Preact](https://preactjs.com), avec esbuild pour produire un fichier HTML unique d'environ 250 Ko.

- `src/model` : données, transactions et annulation, stockage, dates, recherche, vérifications
- `src/gedcom` : lecture et écriture GEDCOM
- `src/views` : mises en page des arbres, rendu canvas, éventail
- `src/charts` : graphiques SVG imprimables
- `src/ui` : interface

### Publier une nouvelle version

Augmentez le champ `version` de `package.json` (par exemple `1.0.1`), puis envoyez le code sur `main`. GitHub Actions crée alors la release `v1.0.1` avec `Rootlet.html` en pièce jointe, et utilise `RELEASE_NOTES.md` comme description.
