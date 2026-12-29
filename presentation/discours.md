# Discours de l'oral de TamaLife

**Durée visée : 7 min 15 à 7 min 30. Limite absolue : 8 minutes, démonstration comprise.**
Calcul à 130 mots par minute, un débit calme. Le détail, diapositive par diapositive, est dans [minutage.md](minutage.md).

Le fil de l'histoire, dans l'ordre : ce qu'est TamaLife → ce qui le rend vivant → on le voit en vrai → ce qu'il a fallu résoudre pour que ça
marche → comment c'est rangé et protégé → comment je sais que ça marche → ce que j'en retiens.

Regarde le professeur plutôt que l'écran. Les phrases sont courtes, tu peux les dire avec tes mots. Les passages entre
crochets sont des gestes, pas du texte.

---

## 1. TamaLife (0:20)

**Objectif** : en vingt secondes, le professeur sait ce qu'est le projet et pourquoi il est intéressant pour une application PHP.

**À l'écran** : la chambre en grand, le chat au milieu ; le titre « TamaLife » et une phrase.

**À dire** :
> Bonjour. Je vous présente TamaLife, mon application PHP. C'est un Tamagotchi, un petit compagnon dont on s'occupe.
> J'ai choisi ce sujet parce qu'il pose un vrai problème au serveur, puisque le compagnon doit continuer à vivre même quand la page
> est fermée.

*(Si ta vraie raison est différente, remplace la deuxième phrase par la tienne, en la gardant courte.)*

**Transition** : « Voyons ce qui le rend vivant. »

---

## 2. Un compagnon vivant (0:35)

**Objectif** : montrer ce qui fait l'intérêt du jeu avant la technique.

**À l'écran** : le chat affamé en grand, avec sa bulle ; les cinq espèces ; trois mots-clés.

**À dire** :
> On adopte un compagnon parmi cinq espèces, et chacune bouge à sa façon. Il a faim, il se fatigue, il se salit, et le temps
> passe pour de vrai.
> Il ne parle jamais. Pour dire ce qu'il veut, il a son visage et des petites bulles en image, comme ici quand il a faim.
> Plus on s'en occupe, plus il s'attache. Son affection ne redescend jamais, et on découvre son caractère au fil des jours.

**Transition** : « Le plus simple, c'est de vous le montrer. »

---

## 3. Démonstration (1:50)

**Objectif** : faire voir le jeu en vrai, sur un parcours court et sûr. Le déroulé exact est dans [demonstration.md](demonstration.md).

**À l'écran** : la diapositive annonce les quatre étapes, puis je passe au navigateur.

**À dire, pendant les gestes** :
> [Chambre] Voici mon compagnon dans sa chambre. Ses cinq besoins sont à gauche. Il n'y a pas de bouton pour le nourrir,
> chaque besoin m'emmène dans la pièce qui y répond.
>
> [Caresser] Si je le caresse, il réagit à sa manière.
>
> [Anneau Faim, cuisine, frigo] Là, il a faim, donc je vais à la cuisine. J'ouvre le frigo et je pose une pomme dans sa gamelle.
> Quand la pomme tombe, le navigateur pose la question au serveur, et c'est PHP qui décide s'il mange.
>
> [Si le repas est refusé] Il refuse parce qu'il n'a pas assez faim. Ce n'est pas un bug, c'est la règle du serveur.
>
> [Menu, Album] Dans l'album, on retrouve nos souvenirs, notre relation et ce que j'ai découvert de son caractère.

**Transition** : [revenir au diaporama] « Voyons ce qui s'est passé pendant ce repas. »

---

## 4. Le trajet d'une pomme (0:40)

**Objectif** : montrer l'organisation du serveur et la séparation entre les règles et l'affichage, sur l'exemple qu'on vient de voir.

**À l'écran** : la pomme sur la planche de la cuisine ; à côté, le trajet en quatre étapes.

**À dire** :
> Quand je pose la pomme, le navigateur n'envoie qu'une intention, nourrir avec une pomme.
> Le contrôleur vérifie d'abord que je suis connecté et que la demande est bien formée.
> Ensuite, c'est le moteur du jeu, la classe GameEngine, qui fait le travail. Il rattrape le temps écoulé, regarde si j'ai une pomme
> et s'il a faim, applique l'effet et enregistre le repas, tout ça dans une seule transaction.
> Le navigateur reçoit les nouveaux besoins et se contente de les animer.

**Transition** : « Le plus difficile, en fait, c'est ce qui se passe quand personne ne joue. »

---

## 5. Le temps passe, même page fermée (0:30)

**Objectif** : présenter un vrai problème de conception et sa solution.

**À l'écran** : la jauge de faim (100 = ventre plein) pendant deux jours d'absence. Elle descend, puis s'arrête sur un plancher.

**À dire** :
> Le compagnon vit en temps réel, mais le serveur ne fait rien tant qu'on ne lui demande rien.
> Alors à chaque visite, il rejoue l'absence par tranches de dix minutes. Sa jauge de faim descend, il s'endort, il se réveille.
> La difficulté, c'était de ne pas punir quelqu'un qui part deux jours. Pendant une absence, les besoins s'arrêtent à un plancher
> et la santé ne baisse pas.

**Transition** : « Pour que ça ait l'air vivant, il fallait aussi un vrai moteur de dessin. »

---

## 6. Des pièces dessinées par un moteur graphique (0:25)

**Objectif** : montrer le travail sur le rendu, sans liste de bibliothèques.

**À l'écran** : le jardin en grand, trois courtes étiquettes posées sur l'image.

**À dire** :
> Au départ, les pièces étaient des dessins SVG. Je les ai gardés comme images de base, et c'est maintenant PixiJS qui les affiche
> et les anime. Le compagnon est animé avec GSAP, pour sa respiration, ses gestes et son visage.
> Sans carte graphique, le jeu dessine plus simplement, et on peut réduire les animations.

**Transition** : « Je n'ai pas toujours fait le bon choix du premier coup, et la manette en est le meilleur exemple. »

---

## 7. La manette, une erreur corrigée (0:35)

**Objectif** : montrer une décision de conception difficile et ce qu'elle a appris.

**À l'écran** : à gauche, la première idée en deux mots ; à droite, la patte dans la chambre.

**À dire** :
> Ma première version de la manette reprenait le clavier. On sautait d'un bouton à l'autre, comme dans un formulaire.
> Les tests passaient tous, mais en jouant, on ne se sentait pas dans un jeu.
> J'ai tout repris. Maintenant, le joystick déplace une patte dans la pièce, et elle fait exactement ce que fait la souris.
> J'en retiens qu'un test qui passe ne dit pas si l'expérience est bonne.

**Transition** : « Une autre décision importante, c'était de savoir où ranger les données. »

---

## 8. Le contenu en base, les règles dans le code (0:30)

**Objectif** : expliquer MariaDB, Eloquent et la séparation des données et des règles.

**À l'écran** : la boutique en grand ; un petit schéma « catalogue → sac du joueur ».

**À dire** :
> Toutes les données sont dans MariaDB. Il y a les comptes, les compagnons et leurs sacs, mais aussi le contenu du jeu, comme
> les objets et leurs prix. Au début, ce catalogue était écrit dans des tableaux PHP. Je l'ai déplacé en base pour pouvoir
> ajouter un aliment sans toucher au code. Les règles, elles, restent en PHP.
> Pour lire la base, j'utilise Eloquent, et chaque table a sa migration.

**Transition** : « Comme tout passe par le serveur, il ne doit jamais croire le navigateur. »

---

## 9. Ne jamais croire le navigateur (0:30)

**Objectif** : regrouper la validation et la sécurité autour d'une idée simple.

**À l'écran** : trois filtres l'un sous l'autre (qui es-tu, est-ce bien formé, le jeu le permet-il) ; les réglages du compte.

**À dire** :
> Chaque demande passe par trois filtres. D'abord, est-ce bien moi ? C'est la connexion et le jeton de sécurité.
> Ensuite, est-ce que la demande est bien formée ? Ça, c'est Symfony Validator.
> Enfin, est-ce que le jeu le permet, par exemple si j'ai assez de pièces.
> Et bien sûr, les mots de passe sont hachés.

**Transition** : « Reste à savoir comment je vérifie que tout ça marche. »

---

## 10. Prouver que ça marche (0:35)

**Objectif** : montrer la qualité du travail et l'usage honnête de l'IA.

**À l'écran** : quatre grands chiffres ; en dessous, mon rôle et celui de l'IA.

**À dire** :
> J'ai quatre niveaux de tests. Pest pour les règles, Vitest pour le JavaScript, de vraies requêtes sur une base de test, et des
> parcours joués dans un navigateur, à la souris, au toucher et avec une manette simulée.
> J'ai aussi utilisé l'IA, Claude, qui a écrit une grande partie du code. Moi, je décidais, je testais le jeu et je refusais ce qui
> n'allait pas. Tout est noté dans le document AI_USAGE.

**Transition** : « Pour finir, ce que j'en retiens. »

---

## 11. Ce que je retiens (0:30)

**Objectif** : un bilan personnel honnête et une fin nette.

**À l'écran** : trois leçons courtes ; le compagnon dans le jardin ; « Merci ».

**À dire** :
> Ce que je retiens, d'abord, c'est qu'il faut décider où vivent les règles avant d'écrire le code.
> Ensuite, qu'un test qui passe ne remplace pas un vrai essai.
> Et puis le projet a beaucoup grandi côté JavaScript, c'est ce qui m'a pris le plus de temps.
> Dans TamaLife, c'est le serveur PHP qui décide de tout. Merci, je suis prêt pour vos questions.

*(Ces trois leçons viennent du projet. Si une autre te ressemble plus, remplace-la : c'est ton bilan.)*

---

## Diapositives de secours (12 à 16, pas présentées)

Si la démonstration ne marche pas, passer à ces diapositives et dire le même texte que pendant la démonstration :
12 la chambre et la carte du nom · 13 la cuisine et le frigo · 14 le bain · 15 l'album · 16 la boutique et le sac.
