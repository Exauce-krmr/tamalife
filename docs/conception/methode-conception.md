# Méthode de conception de TamaLife

TamaLife est conçu par quatre rôles, chacun porté par un skill de `.claude/skills/`. Ce document dit **quand** les mobiliser,
**dans quel ordre**, et **comment ils se contredisent** utilement. Le but : traiter chaque demande comme un problème d'expérience à
résoudre, pas comme une liste de fonctionnalités à cocher.

| Rôle | Skill | Question qu'il pose | Ce qu'il livre |
|---|---|---|---|
| Direction produit | `tamalife-product-director` | Est-ce que cela apporte vraiment quelque chose au joueur ? | Une fiche produit : besoin réel, valeur, plus petite version complète, hors périmètre, risques |
| Design UX | `tamalife-ux-designer` | Comment le joueur le fait-il naturellement, sur chaque appareil ? | Un parcours complet, ses états, le geste naturel par périphérique |
| Direction artistique | `tamalife-art-director` | Est-ce que cela appartient au monde de TamaLife ? | Une spécification visuelle et une maquette avant intégration |
| Audit d'expérience | `tamalife-experience-auditor` | Est-ce compris, fluide, agréable et fini, en vrai ? | Un constat par niveau (technique, utilisable, agréable, fini) |

Le skill `tamalife-character-design` reste la référence pour les visages et les animations des animaux. La direction artistique
s'appuie sur lui.

## 1. Quand mobiliser les quatre rôles

**Tous les quatre**, dans l'ordre, pour :
- une nouvelle fonctionnalité, un nouveau système ou une nouvelle mécanique ;
- un changement de contrôle ou de périphérique ;
- une nouvelle pièce, un nouvel écran ou une nouvelle page ;
- toute demande qui ressemble à une liste de choses à ajouter ;
- toute reprise d'une fonctionnalité jugée « artificielle » ou « pas naturelle ».

**Un ou deux rôles** suffisent pour :
- un ajustement visuel (direction artistique, puis audit) ;
- une petite amélioration d'interaction (UX, puis audit) ;
- un arbitrage de priorités (direction produit).

**Aucun rôle** pour une correction technique qui ne change ni ce que le joueur voit ni ce qu'il fait : un bug serveur, un test,
un nettoyage. Dans ce cas, on corrige, on teste, et on rend compte.

## 2. Le déroulé d'une fonctionnalité importante

1. **Étudier l'existant.** Lire le code et les documents concernés (`README.md`, `docs/`), regarder le jeu tourner (captures à
   plusieurs tailles), lister ce qui existe déjà et pourrait être amélioré plutôt que doublé.
2. **Direction produit.** Fiche produit : quel besoin, quelle valeur, quelle plus petite version complète, ce qu'on ne fait pas.
3. **Design UX.** Le parcours, ses états et le geste naturel par périphérique, plus ce qu'on supprime.
4. **Direction artistique.** L'intégration visuelle dans le monde, avec une maquette ou des captures annotées.
4b. **Architecture d'interaction.** Dire quel état partagé l'interaction lit et modifie : qui a la main, ce qui est choisi, la pile du
   retour, le contexte de saisie (`docs/conception/refonte-experience.md` §3). Aucune interaction ne gère seule son appareil, sa sélection ou
   son retour. Écrire ses transitions (états intermédiaires, interruptions) et les enchaînements à vérifier.
5. **Revue croisée.** Chaque rôle lit les propositions des autres et peut les renvoyer, avec une raison et une meilleure piste.
   Exemples : « ce besoin est réel, mais la solution répond à un autre » ; « c'est beau, mais la cible fait 28 px » ;
   « c'est clair, mais cela ajoute un troisième bouton pour la même chose ».
6. **Audit du concept.** L'auditeur vérifie que la proposition répond au besoin et ne casse rien de ce qui est validé.
7. **Validation de l'utilisateur.** Pour tout changement visuel important ou tout remplacement d'interface, on présente la
   proposition et on attend. On ne remplace jamais un écran entier sans accord.
8. **Réalisation.** En petites étapes, en réutilisant l'existant, sans dépendance ni migration inutiles, sans toucher aux règles,
   aux statistiques ni à l'économie sans décision explicite.
9. **Audit de l'expérience réelle.** Films des transitions (pas seulement des captures fixes), enchaînements rapides et changements
   d'appareil (auditeur §2b), puis captures à plusieurs tailles, avec chaque périphérique et les cinq espèces quand le
   visuel est concerné. Le compte rendu donne le niveau atteint : technique, utilisable, agréable ou fini.
10. **Compte rendu honnête.** Ce qui est fait, ce qui reste, ce qui n'a pas pu être vérifié (vraie manette, vrai téléphone). Pas de
    « parfait » parce que les tests passent.

## 3. Règles communes

- Pas de code avant une décision de conception importante.
- Pas de fausse interactivité : tout élément qui a l'air de réagir fait quelque chose d'utile.
- Améliorer l'existant plutôt que multiplier les composants ou les systèmes.
- Vérifier le rendu réel, à plusieurs tailles, avant de dire qu'une chose est finie.
- Respecter ce qui est déjà validé :
  - l'écran « maison vivante » ;
  - la bulle de faim ;
  - les portes ;
  - les règles de `tamalife-character-design`.
- Les données sont sacrées :
  - ne jamais lancer `docker compose down -v` ;
  - garder les sauvegardes SQL et leur empreinte (`database/backups`) ;
  - utiliser uniquement des comptes de test ;
  - ne créer aucun dépôt Git et ne rien publier.

## 4. Où sont les constats

- `docs/conception/historique-des-decisions.md` : l'audit de conception (produit, UX, direction artistique, expérience) et la liste priorisée.
- `docs/conception/audit-qualite.md` : l'audit de qualité précédent (portes, étang, interface).
- `docs/manette.md` : l'intégration actuelle de la manette (technique) et ses limites.
