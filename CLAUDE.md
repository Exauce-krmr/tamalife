# TamaLife — consignes du projet

Projet scolaire : Tamagotchi en temps réel (PHP 8.5, Leaf, Blade, MariaDB, Docker, Vite, Tailwind, GSAP). Réponses en français.

## Méthode de conception (obligatoire pour toute décision qui change l'expérience)

Lire `docs/conception/methode-conception.md`. Quatre skills de `.claude/skills/` travaillent ensemble :
`tamalife-product-director` (le besoin et la valeur), `tamalife-ux-designer` (les interactions et les parcours),
`tamalife-art-director` (l'intégration visuelle), `tamalife-experience-auditor` (l'expérience réelle).
`tamalife-character-design` reste la référence pour les animaux.

- Une demande est un problème d'expérience à résoudre, pas une liste à cocher.
- Pas de code avant la conception quand la décision est importante ; proposer avant de remplacer une interface.
- Une fonctionnalité n'est pas « réussie » parce que ses tests passent : dire le niveau atteint (technique, utilisable, agréable, fini).
- Petites corrections techniques sans effet sur le joueur : pas besoin des quatre rôles.

## Règles qui ne changent pas

- Ne jamais lancer `docker compose down -v`. Préserver les données et les sauvegardes SQL (`database/backups`, empreintes sha256).
- Git : dépôt `git@github.com:Exauce-krmr/tamalife.git` ; commit et push seulement sur demande. Ne rien publier d'autre.
- Ne pas modifier les statistiques, l'économie ou l'équilibrage sans décision explicite. Pas de dépendance ni de migration inutile.
- L'animal ne parle jamais (pas de bulle de texte).
- Comptes de test uniquement ; garder `.env` en `APP_ENV=local` après les tests de production.
- Tests navigateur : `tests/browser/*/*.mjs` (Chromium piloté) ; sous zsh, utiliser `bash -c` pour les boucles.
