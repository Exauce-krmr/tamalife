# Lancer TamaLife et faire la présentation

## 1. Lancer le projet

Sur cet ordinateur (déjà installé), dans le dossier du projet :

```bash
docker compose up -d
```

Attendre une trentaine de secondes, puis ouvrir **http://localhost:8080**. Si la page s'affiche sans couleurs, attendre encore un
peu (le conteneur `node` démarre) et recharger.

Vérifier que les trois conteneurs tournent (`app`, `db`, `node` doivent être `running`) :

```bash
docker compose ps
```

Sur un **autre ordinateur** (première fois), il faut Docker et Docker Compose :

```bash
cp .env.example .env
```

Dans `.env`, choisir `DB_PASSWORD` et `DB_ROOT_PASSWORD` (et sous Linux `HOST_UID` / `HOST_GID` = résultats de `id -u` et `id -g`),
puis :

```bash
docker compose up --build
```

Le premier lancement prend quelques minutes. La base est créée par les migrations et le contenu du jeu (objets, recettes, décors)
est rempli automatiquement.

**Arrêter** après l'oral :

```bash
docker compose stop
```

Ne jamais lancer `docker compose down -v` : cela efface la base.

## 2. Vérifier que tout marche (facultatif, 1 minute)

```bash
bash tests/run-all.sh
```

Résultat attendu (22 décembre) : Pest 88/88, Vitest 57/57, intégration 259/259.

## 3. Préparer la démonstration (le matin, 15 minutes)

Le détail est dans [demonstration.md](demonstration.md). L'essentiel :

1. Se connecter avec **ton compte de démonstration** (ou en créer un), avec un compagnon. Jouer quelques minutes avec lui pour
   que l'album ait des souvenirs.
2. Avoir **au moins une pomme** dans le sac (un compte neuf en a trois).
3. **Ne plus le nourrir une ou deux heures avant** : il refuse de manger quand sa faim dépasse 90. Un refus reste une bonne
   démonstration (« c'est la règle du serveur »).
4. Laisser le jeu ouvert dans la **chambre**, en plein écran (F11), autres onglets et notifications fermés.

## 4. Présenter

- **Support** : l'artefact Claude, https://claude.ai/artifact/EczUUnZc42fAS5Zuz7Ke35 (ouvre-le connecté à ton compte Claude ; il
  est privé). Utilise son mode présentation. Le texte à dire est dans les notes de l'orateur de chaque diapositive.
- **Secours** : si claude.ai ne s'ouvre pas, projeter `presentation/diaporama.pdf` (les mêmes 16 diapositives).
- **Deux fenêtres** : la présentation et le jeu. Alt+Tab pour passer de l'une à l'autre à la diapositive 3 (la démonstration), puis
  revenir à la diapositive 4.
- **Durée** : 7 min 15 à 7 min 30, la limite est 8 minutes. Repères : revenir de la démo à **2 min 55**, commencer « Le contenu en
  base » à **5 min 15**, « Ce que je retiens » à **7 min** ([minutage.md](minutage.md)).
- **Si la démo plante** : ne pas réparer, passer aux diapositives de secours 12 à 16 et dire les mêmes phrases.
- **Les diapositives 12 à 16** ne se présentent pas : ce sont les captures de secours.

## 5. Avant de rendre et avant l'oral

- **Compléter** la section « À compléter par moi » de `docs/AI_USAGE.md` avec tes mots (tes demandes marquantes, ce que tu as
  corrigé, ce qui reste flou pour toi). Le professeur peut te le demander.
- **Adapter** deux phrases du discours si elles ne te ressemblent pas : ta raison de choisir un Tamagotchi (diapositive 1) et ton
  bilan (diapositive 11). Elles sont marquées dans [discours.md](discours.md).
- **Répéter une fois** à voix haute avec un chronomètre, démonstration comprise.
- **Relire** [fiche-revision.md](fiche-revision.md) et [questions-probables.md](questions-probables.md).
- **Ne pas dire** que le jeu a été essayé avec une vraie manette ou sur un vrai téléphone : les tests les simulent.
