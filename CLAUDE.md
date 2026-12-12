# Rootlet

Application d'arbre généalogique locale (TypeScript, Preact, esbuild). Voir README.md.

## Git

- Avant chaque tâche : `git pull --ff-only`.
- Après chaque modification testée (`npm run typecheck` et `npm test`) : commiter et pousser sans redemander.
- Un push sur `main` lance le build GitHub Actions ; une release est publiée si la version de `package.json` change.

## Données personnelles

- `tree/` contient l'arbre généalogique réel du propriétaire. Ne jamais le commiter, ni en copier le contenu dans les tests, les exemples ou les messages de commit.
