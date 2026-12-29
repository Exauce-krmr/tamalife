<?php

namespace App\Services;

use App\Models\Pet;

/**
 * Le lien entre le joueur et son animal.
 *
 *  - l'affection : un score à long terme. Il ne fait que monter, jamais pendant une absence, avec des gains
 *    qui diminuent quand un geste est répété et une limite par jour (chiffres dans app/config/game.php, bloc « bond ») ;
 *  - le caractère : les scores de cinq traits, qui grandissent avec ce que fait le joueur. Rien n'est choisi à
 *    l'adoption, l'espèce donne seulement un léger penchant. Un trait est « découvert » (journal) au bout d'un moment ;
 *  - les souvenirs : de vrais événements, écrits une seule fois chacun dans le journal.
 *
 * Tout est appelé À L'INTÉRIEUR d'une transaction qui a verrouillé la ligne de l'animal (voir GameEngine) :
 * deux requêtes au même moment ne peuvent pas donner deux fois le même gain.
 * Le navigateur dit seulement « j'ai touché l'animal » : c'est le serveur qui décide ce que cela rapporte.
 */
class Bond
{
    private static function config(): array
    {
        return GameEngine::config()['bond'];
    }

    // ------------------------------------------------------------------
    // Affection
    // ------------------------------------------------------------------

    /** Palier atteint avec ce nombre de points : de 0 (aucun encore) à 5. */
    public static function tier(int $points): int
    {
        $tier = 0;
        foreach (self::config()['tiers'] as $index => $tierRule) {
            if ($points >= $tierRule['at']) {
                $tier = $index + 1;
            }
        }
        return $tier;
    }

    /**
     * Un geste d'un certain type vient d'avoir lieu : combien de points rapporte-t-il maintenant ?
     * Compte les gestes de ce type dans la fenêtre de temps, applique le palier dégressif, l'écart minimum et la
     * limite du jour, enregistre le gain et ajoute les points à l'animal. Retourne les points donnés (0 si aucun).
     * Pour un type « trait_only », retourne 1 si le geste est permis et 0 sinon, sans ajouter d'affection.
     */
    public static function gain(Pet $pet, string $kind, int $now): int
    {
        $rule = self::config()['gains'][$kind];
        $givesAffection = empty($rule['trait_only']);

        // les gains de ce type dans la fenêtre de la règle : combien, et le dernier
        $recentGains = $pet->affectionLogs()->where('kind', $kind)->where('occurred_at', '>=', $now - $rule['window']);
        $count = $recentGains->count();
        $lastAt = (int) $recentGains->max('occurred_at');
        $allStepsUsed = $count >= count($rule['steps']);
        $tooSoon = $lastAt > 0 && $now - $lastAt < $rule['min_gap'];
        if ($allStepsUsed || $tooSoon) {
            return 0;
        }

        $points = $rule['steps'][$count];
        if ($givesAffection) {
            // les types qui commencent par « ~ » (traits seulement) ne comptent pas dans la limite du jour
            $pointsToday = (int) $pet->affectionLogs()
                ->where('occurred_at', '>=', $now - 86400)
                ->where('kind', 'not like', '~%')
                ->sum('points');
            $leftToday = self::config()['daily_cap'] - $pointsToday;
            $points = max(0, min($points, $leftToday));
        }
        if ($points <= 0) {
            return 0;
        }

        $pet->affectionLogs()->create(['kind' => $kind, 'points' => $points, 'occurred_at' => $now]);
        if ($givesAffection) {
            $pet->affection += $points;
        }
        return $points;
    }

    /**
     * Donne un gain et gère ce qu'il peut entraîner : un nouveau palier devient un souvenir et débloque sa récompense.
     * Retourne [points, événements]. Un événement vaut ['type' => 'tier_up', 'tier' => n],
     * ['type' => 'memory', 'memory' => [...]] ou ['type' => 'unlock', 'item' => clé, 'name' => nom].
     */
    public static function reward(Pet $pet, string $kind, int $now): array
    {
        $tierBefore = self::tier($pet['affection']);
        $points = self::gain($pet, $kind, $now);
        $events = [];
        $tierAfter = self::tier($pet['affection']);

        for ($tier = $tierBefore + 1; $tier <= $tierAfter; $tier++) {
            $events[] = ['type' => 'tier_up', 'tier' => $tier];
            $memory = self::remember($pet, 'tier_' . $tier, $now);
            if ($memory) {
                $events[] = $memory;
            }
            array_push($events, ...self::unlockTierRewards($pet, $tier));
        }
        return [$points, $events];
    }

    /** La récompense d'un palier (une décoration qui ne s'achète pas) est donnée pour de bon. */
    private static function unlockTierRewards(Pet $pet, int $tier): array
    {
        $events = [];
        foreach (GameEngine::items() as $key => $item) {
            $isRewardOfTier = ($item['unlock_tier'] ?? 0) === $tier;
            if ($isRewardOfTier && $pet->user->grantItem($key)) {
                $events[] = ['type' => 'unlock', 'item' => $key, 'name' => $item['name']];
            }
        }
        return $events;
    }

    // ------------------------------------------------------------------
    // Caractère
    // ------------------------------------------------------------------

    /** Scores d'un animal, créés à partir de son espèce la première fois qu'on en a besoin (aussi pour les anciens animaux). */
    public static function traits(Pet $pet): array
    {
        if (!$pet['traits']) {
            $traitsConfig = self::config()['traits'];
            $scores = [];
            foreach ($traitsConfig['list'] as $trait) {
                $scores[$trait] = $traitsConfig['species'][$pet['species']][$trait] ?? $traitsConfig['base'];
            }
            $pet['traits'] = $scores;
        }
        return $pet['traits'];
    }

    /** Le comportement du joueur fait grandir un trait. Retourne l'événement souvenir si le trait est découvert à l'instant. */
    public static function bump(Pet $pet, string $trait, float $amount, int $now): array
    {
        $scores = self::traits($pet);
        $scoreBefore = $scores[$trait];
        $scores[$trait] = round($scoreBefore + $amount, 2);
        $pet['traits'] = $scores;

        $discoverAt = self::config()['traits']['discover_at'];
        $discoveredNow = $scoreBefore < $discoverAt && $pet['traits'][$trait] >= $discoverAt;
        if (!$discoveredNow) {
            return [];
        }
        $event = self::remember($pet, 'trait_' . $trait, $now);
        return $event ? [$event] : [];
    }

    /** Part de chaque trait dans le caractère (de 0 à 1, total 1). Sert aux petites différences de comportement. */
    public static function tendencies(Pet $pet): array
    {
        $traits = self::traits($pet);
        $total = array_sum($traits) ?: 1;
        return array_map(fn ($score) => round($score / $total, 3), $traits);
    }

    /** Traits que le joueur a découverts (score assez haut). Les autres restent inconnus, aussi dans l'interface. */
    public static function discovered(Pet $pet): array
    {
        $discoverAt = self::config()['traits']['discover_at'];
        $knownTraits = array_filter(self::traits($pet), fn ($score) => $score >= $discoverAt);
        return array_values(array_keys($knownTraits));
    }

    // ------------------------------------------------------------------
    // Souvenirs
    // ------------------------------------------------------------------

    /** Écrit un souvenir s'il n'existe pas encore. Retourne l'événement à montrer, ou null s'il existait déjà. */
    public static function remember(Pet $pet, string $key, int $now): ?array
    {
        if (!$pet->remember($key, $now)) {
            return null;
        }
        return ['type' => 'memory', 'memory' => self::describe($key, $pet['name'], $now)];
    }

    /** Titre, texte et icône d'un souvenir (texte en français avec le nom de l'animal). */
    public static function describe(string $key, string $petName, int $at): array
    {
        $memories = require __DIR__ . '/../config/memories.php';
        $entry = $memories[$key] ?? null;
        $text = null;

        // Souvenirs qui dépendent d'un objet : la première partie avec un jouet, un jouet préféré
        if (!$entry && preg_match('/^(toy|favorite)_(\w+)$/', $key, $matches)) {
            $entry = $memories[$matches[1] . '_*'];
            $itemName = GameEngine::items()[$matches[2]]['name'] ?? $matches[2];
            $text = str_replace('{item}', $itemName, $entry['text']);
        }

        $entry ??= ['icon' => 'heart', 'title' => $key, 'text' => ''];
        return [
            'key' => $key,
            'icon' => $entry['icon'],
            'title' => $entry['title'],
            'text' => str_replace('{name}', $petName, $text ?? $entry['text']),
            'at' => $at,
        ];
    }

    /**
     * Le jouet préféré de l'animal : le jouet réutilisable avec lequel il a le plus joué (au moins 5 parties et
     * 2 de plus que le suivant). Rien n'est montré avant : le joueur le découvre en jouant. Retourne la clé ou null.
     */
    public static function favorite(Pet $pet): ?string
    {
        $mostPlayed = self::mostPlayedItems($pet);
        if (!$mostPlayed || $mostPlayed[0]['n'] < 5) {
            return null;
        }
        $tooCloseToSecond = isset($mostPlayed[1]) && $mostPlayed[0]['n'] - $mostPlayed[1]['n'] < 2;
        if ($tooCloseToSecond) {
            return null;
        }

        $favoriteKey = $mostPlayed[0]['item_key'];
        $category = GameEngine::items()[$favoriteKey]['category'] ?? '';
        return $category === 'toy' ? $favoriteKey : null;
    }

    /** Les deux objets les plus utilisés pour jouer : [['item_key' => clé, 'n' => nombre de parties], ...]. */
    private static function mostPlayedItems(Pet $pet): array
    {
        $playsByItem = $pet->actions()
            ->where('action', 'play')
            ->whereNotNull('item_key')
            ->pluck('item_key')
            ->countBy()
            ->sortDesc()
            ->take(2);

        $mostPlayed = [];
        foreach ($playsByItem as $itemKey => $count) {
            $mostPlayed[] = ['item_key' => $itemKey, 'n' => $count];
        }
        return $mostPlayed;
    }

    /** Après une partie avec un jouet : si un préféré vient d'apparaître, il devient un souvenir (une seule fois). */
    public static function discoverFavorite(Pet $pet, string $playedKey, int $now): ?array
    {
        $favorite = self::favorite($pet);
        if ($favorite && $favorite === $playedKey) {
            return self::remember($pet, 'favorite_' . $favorite, $now);
        }
        return null;
    }

    // ------------------------------------------------------------------
    // Réactions et demandes de l'animal (décidées par le serveur, dessinées par le navigateur)
    // ------------------------------------------------------------------

    /**
     * Comment l'animal accueille un contact : weak (malade) | needy (affamé) | aloof (pas envie) |
     * sleepy | comfort (triste, il est consolé) | welcome. weak, needy et aloof ne donnent pas d'affection.
     */
    public static function reaction(Pet $pet): string
    {
        if ($pet['health'] < 30) {
            return 'weak';
        }
        if ($pet['hunger'] < 30) {
            return 'needy';
        }

        if (mt_rand() / mt_getrandmax() < self::aloofChance($pet)) {
            return 'aloof';
        }

        if ($pet['energy'] < 25) {
            return 'sleepy';
        }
        if ($pet['happiness'] < 30) {
            return 'comfort';
        }
        return 'welcome';
    }

    /** Chance que l'animal n'ait pas envie d'un contact : plus forte s'il est indépendant, plus faible s'il est câlin. */
    private static function aloofChance(Pet $pet): float
    {
        $tendencies = self::tendencies($pet);
        $aloof = self::config()['aloof'];
        $chance = $aloof['base']
            + $aloof['independent'] * $tendencies['independent']
            - $aloof['cuddly'] * $tendencies['cuddly'];
        return max($aloof['min'], min($aloof['max'], $chance));
    }

    /** L'animal réclame-t-il de l'attention ? (personne ne l'a touché depuis un moment, et il va assez bien pour demander) */
    public static function wantsAttention(Pet $pet, int $now): bool
    {
        $attention = self::config()['attention'];
        $isFree = $pet['is_alive'] && $pet['activity'] === 'none';
        if (!$isFree || self::tier($pet['affection']) < 1) {
            return false;
        }
        if ($pet['hunger'] < $attention['min_needs'] || $pet['energy'] < $attention['min_needs']) {
            return false;
        }

        // Un animal indépendant attend plus longtemps avant de réclamer, un câlin moins longtemps
        $tendencies = self::tendencies($pet);
        $hours = max(
            $attention['min_hours'],
            $attention['after_hours'] * (1 + 2 * $tendencies['independent'] - $tendencies['cuddly'])
        );
        return $pet['last_interaction_at'] > 0 && $now - $pet['last_interaction_at'] >= $hours * 3600;
    }

    /**
     * L'animal a fait quelque chose tout seul, plusieurs fois : après plusieurs occasions (espacées dans le temps),
     * c'est une habitude du journal. Retourne l'événement souvenir si l'habitude vient d'être découverte.
     */
    public static function habit(Pet $pet, string $habit, int $now): ?array
    {
        $rule = self::config()['habits'][$habit] ?? null;
        if (!$rule) {
            return null;
        }
        $times = self::countHabit($pet, $habit, $now, $rule['gap']);
        return $times >= $rule['times'] ? self::remember($pet, 'habit_' . $habit, $now) : null;
    }

    /**
     * Compte une fois de plus, mais seulement si la dernière fois est assez ancienne : une habitude naît d'une répétition
     * dans le temps, pas de nombreux événements à la suite. Rend le nombre de fois atteint (inchangé si c'était trop tôt).
     * Appelé avec la ligne de l'animal verrouillée (GameEngine::interact) : deux requêtes ne comptent pas en même temps.
     */
    private static function countHabit(Pet $pet, string $habit, int $now, int $minGap): int
    {
        $row = $pet->habits()->firstOrNew(['habit' => $habit], ['n' => 0, 'last_at' => 0]);
        $tooSoon = $row->exists && $now - $row->last_at < $minGap;
        if ($tooSoon) {
            return $row->n;
        }
        $row->n++;
        $row->last_at = $now;
        $row->save();
        return $row->n;
    }

    /** Ce que le navigateur doit savoir de la relation. */
    public static function summary(Pet $pet, int $now): array
    {
        $tiers = self::config()['tiers'];
        $points = $pet['affection'];
        $tier = self::tier($points);

        return [
            'affection' => $points,
            'tier' => $tier,
            'tier_name' => $tier > 0 ? $tiers[$tier - 1]['name'] : null,
            'from' => $tier > 0 ? $tiers[$tier - 1]['at'] : 0,
            'to' => $tiers[$tier]['at'] ?? null,
            'tiers' => array_column($tiers, 'name'),
            'wants_attention' => self::wantsAttention($pet, $now),
            'discovered' => self::discovered($pet),
            'traits_known' => self::discoveredTraitNames($pet),
            'tendencies' => self::tendencies($pet),
            'memories' => $pet->memoryKeys(),
            'favorite' => self::favorite($pet),
            'habits' => self::discoveredHabits($pet),
        ];
    }

    /**
     * Noms français des traits découverts, pris dans app/config/personality.php
     * (la seule source : la carte du nom et l'album les affichent aussi).
     */
    private static function discoveredTraitNames(Pet $pet): array
    {
        $personality = require __DIR__ . '/../config/personality.php';
        return array_map(
            fn ($trait) => $personality['traits'][$trait]['name'] ?? $trait,
            self::discovered($pet)
        );
    }

    /** Clés des souvenirs d'habitudes déjà découvertes (« habit_... »). */
    private static function discoveredHabits(Pet $pet): array
    {
        $habitKeys = array_filter($pet->memoryKeys(), fn ($key) => str_starts_with($key, 'habit_'));
        return array_values($habitKeys);
    }
}
