<?php

namespace App\Services;

use App\Models\Pet;
use App\Models\User;

/**
 * Le moteur du jeu : les règles de la vie de l'animal et des actions du joueur.
 *
 * L'animal vit en TEMPS RÉEL et le SERVEUR est la seule source de vérité : le JavaScript ne fait que demander et afficher.
 *
 * Rien ne tourne en arrière-plan. Chaque fois que le serveur regarde l'animal (page ouverte, onglet de nouveau visible,
 * rafraîchissement chaque minute, une action), il calcule d'abord ce qui s'est passé depuis `last_tick_at` (advance),
 * l'enregistre, et seulement ensuite fait ce qui est demandé. Cela marche même si le navigateur est resté fermé des jours.
 *
 *   sync()   regarder l'animal : rattraper le temps, renvoyer l'état (page, rafraîchissement)
 *   play()   rattraper le temps, puis faire une action (nourrir, jouer, laver, coucher, réveiller)
 *   buy()    la boutique
 *
 * Protection contre le double calcul : tout se passe dans une transaction qui VERROUILLE la ligne de l'animal
 * (SELECT ... FOR UPDATE). Deux onglets ou deux requêtes au même moment s'attendent ; la seconde trouve
 * `last_tick_at` déjà avancé et n'a plus rien à calculer.
 * Quand une action est refusée (GameException), le rattrapage du temps, lui, est quand même enregistré (commit).
 * Tous les chiffres (vitesses, planchers, sommeil) sont dans app/config/game.php.
 */
class GameEngine
{
    /** Les besoins de l'animal (la santé n'en fait pas partie : elle dépend d'eux). */
    private const NEEDS = ['hunger', 'happiness', 'energy', 'cleanliness'];

    /** Toutes les statistiques simulées par advance(). */
    private const STATS = ['hunger', 'happiness', 'energy', 'cleanliness', 'health'];

    /** Ce que fait bouger, dans le caractère, chaque chose que l'animal fait tout seul : [trait, quantité]. */
    private const AUTONOMY_NUDGES = [
        'toy' => ['playful', 0.5],
        'discover' => ['curious', 0.5],
        'window' => ['calm', 0.3],
        'rest' => ['calm', 0.3],
        'approach' => ['cuddly', 0.3],
        'decor' => ['curious', 0.5],
    ];

    /** Habitude du journal que nourrit chaque chose que l'animal fait tout seul. */
    private const AUTONOMY_HABITS = [
        'toy' => 'play',
        'window' => 'window',
        'rest' => 'rest',
        'approach' => 'close',
    ];

    /** Tolérance pour les différences d'horloge entre le navigateur et le serveur (cauchemars). */
    private const NIGHTMARE_GRACE_SECONDS = 5;

    public static function config(): array
    {
        static $config = null;
        return $config ??= require __DIR__ . '/../config/game.php';
    }

    /** Le catalogue des objets, lu dans MariaDB (voir App\Services\Catalog). */
    public static function items(): array
    {
        return Catalog::items();
    }

    /** Heure actuelle (secondes Unix). */
    public static function now(): int
    {
        return time();
    }

    /** Garde une valeur entre 0 et 100. */
    private static function clamp(float $value): float
    {
        return max(0.0, min(100.0, $value));
    }

    /** Une statistique telle que le joueur la voit (nombre entier arrondi). */
    private static function shown(Pet $pet, string $stat): int
    {
        return (int) round($pet[$stat]);
    }

    /**
     * Ajoute des effets aux besoins d'un animal (nourriture, savon, jouet, l'action elle-même), chaque besoin restant
     * entre 0 et 100. Fonction pure : pas de base de données (testée dans tests/Unit/CareTest.php).
     */
    public static function applyEffects(Pet $pet, array ...$effectSets): Pet
    {
        foreach ($effectSets as $effects) {
            foreach ($effects as $stat => $delta) {
                $pet[$stat] = self::clamp($pet[$stat] + $delta);
            }
        }
        return $pet;
    }

    /**
     * Pourquoi un soin (nourrir, jouer, laver) est refusé maintenant, avec les mots que lit le joueur ; null s'il est accepté.
     * Les règles sont celles de app/config/game.php (requires, refuse_above). Fonction pure (tests/Unit/CareTest.php).
     */
    public static function refusalOf(Pet $pet, string $action): ?string
    {
        $rules = self::config()['actions'][$action];
        $name = $pet['name'];
        if ($pet['activity'] === 'sleep') {
            return $name . ' dort. Réveille-le d\'abord.';
        }
        if ($action === 'play' && Illness::active($pet)) {
            return $name . " est patraque : pas de jeu aujourd'hui. Un soin, et du repos.";
        }
        foreach ($rules['requires'] as $stat => $minimum) {
            if ($pet[$stat] < $minimum) {
                return $name . ' est trop fatigué pour jouer. Laisse-le dormir !';
            }
        }
        foreach ($rules['refuse_above'] as $stat => $maximum) {
            if (self::shown($pet, $stat) >= $maximum) {
                return match ($action) {
                    'feed' => $name . " n'a plus faim.",
                    'clean' => $name . ' est déjà tout propre.',
                    default => $name . " n'a pas envie de jouer pour le moment.",
                };
            }
        }
        return null;
    }

    /** Humeur affichée, vérifiée par ordre de priorité (avec les valeurs arrondies que voit le joueur). */
    public static function mood(Pet $pet, ?int $now = null): string
    {
        if (!$pet['is_alive']) {
            return 'dead';
        }
        $health = self::shown($pet, 'health');
        $hunger = self::shown($pet, 'hunger');
        $energy = self::shown($pet, 'energy');
        $cleanliness = self::shown($pet, 'cleanliness');
        $happiness = self::shown($pet, 'happiness');

        if ($health < 30) {
            return 'sick';
        }
        // Un animal malade a l'air malade, puis fatigué, puis de nouveau bien à mesure que la maladie s'en va
        if (Illness::active($pet)) {
            return Illness::severity($pet, $now ?? self::now()) > 0.45 ? 'sick' : 'tired';
        }
        if ($hunger < 30) {
            return 'hungry';
        }
        if ($energy < 30) {
            return 'tired';
        }
        if ($cleanliness < 30) {
            return 'dirty';
        }
        if ($happiness < 30) {
            return 'sad';
        }
        if ($happiness >= 70 && $hunger >= 50) {
            return 'happy';
        }
        return 'neutral';
    }

    /** Ce que fait l'animal en ce moment (pour le navigateur). */
    private static function activityState(Pet $pet, int $now): array
    {
        if ($pet['activity'] !== 'sleep') {
            return ['type' => 'none'];
        }
        $start = (int) $pet['activity_started_at'];
        $end = (int) $pet['activity_ends_at'];
        $nightmareDone = (int) ($pet['nightmare_session'] ?? 0) === $start;
        return [
            'type' => 'sleep',
            'started_at' => $start,
            'ends_at' => $end,
            'auto' => (bool) $pet['activity_auto'],
            'progress' => round(max(0, min(1, ($now - $start) / max(1, $end - $start))), 3),
            // Rêves et cauchemars encore à venir dans ce sommeil (calculés, rien d'enregistré : voir app/services/Dreams.php)
            'dreams' => Dreams::upcoming((int) $pet['id'], $start, $end, $now, $nightmareDone),
            'nightmare_done' => $nightmareDone,
        ];
    }

    /**
     * État complet envoyé au navigateur (JSON) et utilisé par les vues.
     * Le JavaScript ne fait qu'AFFICHER ces valeurs.
     */
    public static function state(Pet $pet, User $user, ?int $now = null): array
    {
        $now ??= self::now();
        return [
            'bond' => Bond::summary($pet, $now),
            'pet' => [
                'id' => (int) $pet['id'],
                'name' => $pet['name'],
                'species' => $pet['species'],
                'hunger' => self::shown($pet, 'hunger'),
                'happiness' => self::shown($pet, 'happiness'),
                'energy' => self::shown($pet, 'energy'),
                'cleanliness' => self::shown($pet, 'cleanliness'),
                'health' => self::shown($pet, 'health'),
                'alive' => (bool) $pet['is_alive'],
                'mood' => self::mood($pet, $now),
            ],
            'activity' => self::activityState($pet, $now),
            'illness' => Illness::summary($pet, $now),
            'limits' => self::careLimits(),
            'coins' => $user->coins,
            'inventory' => $user->ownedItems(),   // par exemple ['apple' => 3]
            // Décorations installées (par exemple ['rug' => 'rug_sun']) et celles installées dans les dernières 24 heures
            'room' => [
                'decor' => $user->installedDecor(),
                'recent' => $user->decorPlacedSince($now - 86400),
            ],
            'minigames' => self::miniGamesState($user, $now),
            'server_time' => $now,
        ];
    }

    /**
     * Niveaux au-dessus desquels l'animal refuse un soin. Le navigateur s'en sert seulement pour ne pas commencer
     * un geste pour rien ; le serveur vérifie à nouveau.
     */
    private static function careLimits(): array
    {
        $actions = self::config()['actions'];
        return [
            'feed_above' => $actions['feed']['refuse_above']['hunger'],
            'clean_above' => $actions['clean']['refuse_above']['cleanliness'],
            'play_above' => $actions['play']['refuse_above']['happiness'],
            'play_energy' => $actions['play']['requires']['energy'],
            'sleep_above' => self::config()['sleep']['refuse_above'],
        ];
    }

    /** Énergie minimum de chaque mini-jeu et pièces encore à gagner aujourd'hui avec les mini-jeux. */
    private static function miniGamesState(User $user, int $now): array
    {
        $miniGamesConfig = self::config()['minigames'];
        $coinsWonToday = MiniGames::wonSince($user, $now - 86400)[0];
        return [
            'energy_min' => array_map(fn ($game) => $game['energy_min'], $miniGamesConfig['games']),
            'coins_left' => max(0, $miniGamesConfig['daily_coin_cap'] - $coinsWonToday),
        ];
    }

    // ==================================================================
    // Le temps : ce qui s'est passé depuis le dernier regard
    // ==================================================================

    /** Durée prévue d'un sommeil qui commence avec cette énergie, en secondes. */
    private static function sleepSeconds(float $energy): int
    {
        $sleepConfig = self::config()['sleep'];
        $hours = ($sleepConfig['energy_per_hour'] > 0)
            ? (100 - $energy) / $sleepConfig['energy_per_hour']
            : $sleepConfig['max_hours'];
        return (int) round(max($sleepConfig['min_hours'], min($sleepConfig['max_hours'], $hours)) * 3600);
    }

    /**
     * Simule le temps de $from à $to (secondes Unix) et retourne l'animal tel qu'il est à $to, avec les
     * événements qui ont eu lieu (il s'est endormi, s'est réveillé, est mort). Ne touche PAS à la base de données.
     *
     * Règles (chiffres dans app/config/game.php) :
     *  - éveillé : faim, bonheur, propreté et énergie baissent, à vitesse constante par heure ;
     *  - endormi : l'énergie remonte, les autres besoins baissent plus lentement ; à la fin prévue l'animal se
     *    réveille et un sommeil complet donne un petit bonus ;
     *  - un animal éveillé à l'énergie très basse s'endort tout seul ;
     *  - quand le joueur était ABSENT (le dernier regard date de plus de « presence_gap_seconds »), faim, bonheur
     *    et propreté s'arrêtent à leur plancher, et la santé ne peut pas baisser ;
     *  - la santé baisse doucement seulement pendant que le joueur est PRÉSENT et qu'un besoin est critique, et
     *    remonte quand tous les besoins sont bons.
     * Le temps est calculé par petits pas : une longue absence donne le même résultat que beaucoup de petites visites.
     */
    public static function advance(Pet $pet, int $from, int $to): array
    {
        $config = self::config();
        $timeConfig = $config['time'];
        $sleepConfig = $config['sleep'];
        $events = [];

        $attended = ($to - $from) <= $timeConfig['presence_gap_seconds'];
        if ($to - $from > $timeConfig['max_simulated_seconds']) {
            $from = $to - $timeConfig['max_simulated_seconds'];
        }

        $stats = [];
        foreach (self::STATS as $stat) {
            $stats[$stat] = (float) $pet[$stat];
        }
        $sleeping = $pet['activity'] === 'sleep';
        $sleepStart = $pet['activity_started_at'];
        $sleepEnd = $pet['activity_ends_at'];
        $autoSleep = (int) $pet['activity_auto'];
        $autoSleepAfter = (int) $pet['auto_sleep_after'];
        $alive = (bool) $pet['is_alive'];

        $moment = $from;
        while ($moment < $to && $alive) {
            $stepSeconds = min($timeConfig['step_seconds'], $to - $moment);
            if ($sleeping) {
                // S'arrêter exactement à la fin du sommeil
                $stepSeconds = min($stepSeconds, max(1, $sleepEnd - $moment));
            }
            $hours = $stepSeconds / 3600;

            self::decayNeeds($stats, $sleeping, $hours, $attended);
            $moment += $stepSeconds;
            self::updateHealth($stats, $hours, $attended);

            if ($stats['health'] <= 0) {
                $stats['health'] = 0;
                $alive = false;
                $sleeping = false;
                $sleepStart = $sleepEnd = null;
                $pet['nightmare_session'] = null;
                $events[] = ['type' => 'death', 'at' => $moment];
                break;
            }

            if ($sleeping && $moment >= $sleepEnd) {
                // Le sommeil prévu est fini : l'animal se réveille tout seul, avec un petit bonus
                // (et un bonus de plus s'il a été délivré d'un cauchemar pendant CE sommeil)
                $nightmareDispelled = (int) ($pet['nightmare_session'] ?? 0) === (int) $sleepStart && $sleepStart !== null;
                self::applySleepEndBonus($stats, $nightmareDispelled);
                $pet['nightmare_session'] = null;
                $events[] = [
                    'type' => 'sleep_end',
                    'complete' => true,
                    'at' => $sleepEnd,
                    'coins' => $sleepConfig['complete_coins'],
                    'auto' => (bool) $autoSleep,
                    'nightmare_bonus' => $nightmareDispelled,
                ];
                $sleeping = false;
                $sleepStart = $sleepEnd = null;
                $autoSleep = 0;
            } elseif (!$sleeping && $stats['energy'] <= $sleepConfig['auto_below'] && $moment >= $autoSleepAfter) {
                // Épuisé : il s'endort tout seul
                $sleeping = true;
                $sleepStart = $moment;
                $sleepEnd = $moment + self::sleepSeconds($stats['energy']);
                $autoSleep = 1;
                $events[] = ['type' => 'sleep_start', 'auto' => true, 'at' => $moment];
            }
        }

        foreach (self::STATS as $stat) {
            $pet[$stat] = $stats[$stat];
        }
        $pet['is_alive'] = $alive ? 1 : 0;
        $pet['activity'] = $sleeping ? 'sleep' : 'none';
        $pet['activity_started_at'] = $sleeping ? $sleepStart : null;
        $pet['activity_ends_at'] = $sleeping ? $sleepEnd : null;
        $pet['activity_auto'] = $sleeping ? $autoSleep : 0;
        $pet['auto_sleep_after'] = $autoSleepAfter;
        $pet['last_tick_at'] = $to;

        return ['pet' => $pet, 'events' => $events];
    }

    /** Un pas de temps sur les besoins : en dormant l'énergie remonte et le reste baisse moins vite. */
    private static function decayNeeds(array &$stats, bool $sleeping, float $hours, bool $attended): void
    {
        $config = self::config();
        $decayPerHour = $config['time']['decay_per_hour'];

        if ($sleeping) {
            $sleepConfig = $config['sleep'];
            $stats['energy'] = min(100, $stats['energy'] + $sleepConfig['energy_per_hour'] * $hours);
            foreach ($sleepConfig['decay_factor'] as $stat => $factor) {
                self::lowerNeed($stats, $stat, $decayPerHour[$stat] * $factor * $hours, $attended);
            }
            return;
        }

        foreach ($decayPerHour as $stat => $rate) {
            self::lowerNeed($stats, $stat, $rate * $hours, $attended);
        }
    }

    /** Baisse un besoin, mais pas sous son plancher pendant que le joueur est absent. */
    private static function lowerNeed(array &$stats, string $stat, float $loss, bool $attended): void
    {
        $floor = $attended ? 0 : (self::config()['time']['absence_floor'][$stat] ?? 0);
        if ($stats[$stat] > $floor) {
            $stats[$stat] = max($floor, $stats[$stat] - $loss);
        }
    }

    /**
     * La santé : seul le joueur PRÉSENT peut la voir baisser (un besoin critique la fait baisser),
     * et elle remonte quand tous les besoins sont bons.
     */
    private static function updateHealth(array &$stats, float $hours, bool $attended): void
    {
        $healthConfig = self::config()['time']['health'];

        $criticalNeeds = 0;
        foreach (self::NEEDS as $stat) {
            if ($stats[$stat] < $healthConfig['critical_below']) {
                $criticalNeeds++;
            }
        }

        if ($criticalNeeds > 0) {
            if ($attended) {
                $stats['health'] -= $criticalNeeds * $healthConfig['loss_per_hour_per_need'] * $hours;
            }
            return;
        }

        $lowestNeed = min($stats['hunger'], $stats['happiness'], $stats['energy'], $stats['cleanliness']);
        if ($lowestNeed >= $healthConfig['good_level']) {
            $stats['health'] = min(100, $stats['health'] + $healthConfig['gain_per_hour'] * $hours);
        }
    }

    /**
     * Bonus d'un sommeil allé à son terme. Un cauchemar chassé pendant ce sommeil donne un petit bonus en plus,
     * seulement parce que le sommeil est allé jusqu'au bout.
     */
    private static function applySleepEndBonus(array &$stats, bool $nightmareDispelled): void
    {
        $config = self::config();
        foreach ($config['sleep']['complete_bonus'] as $stat => $bonus) {
            $stats[$stat] = self::clamp($stats[$stat] + $bonus);
        }
        if ($nightmareDispelled) {
            foreach ($config['dreams']['bonus'] as $stat => $bonus) {
                $stats[$stat] = self::clamp($stats[$stat] + $bonus);
            }
        }
    }

    /** Pièces que le joueur peut encore gagner aujourd'hui par les soins, au plus $wanted. */
    private static function allowedCoins(User $user, int $wanted, int $at): int
    {
        // les pièces gagnées par les soins de tous ses animaux, ces dernières 24 heures
        $coinsToday = (int) $user->actions()->where('occurred_at', '>=', $at - 86400)->sum('coins');
        $left = self::config()['rewards']['daily_cap'] - $coinsToday;
        return max(0, min($wanted, $left));
    }

    /**
     * Rattrape le temps (à appeler DANS une transaction, avec la ligne de l'animal verrouillée).
     * Enregistre le nouvel état et les événements (début / fin de sommeil) dans l'historique. Retourne [animal, événements].
     */
    public static function catchUp(Pet $pet, int $now): array
    {
        if (!$pet['is_alive']) {
            return [$pet, []];
        }
        $from = $pet['last_tick_at'] > 0 ? $pet['last_tick_at'] : $now;
        if ($now <= $from) {
            // Déjà à jour (ou l'horloge a reculé) : rien à calculer, sauf une maladie dont la fin est arrivée
            $ended = Illness::tick($pet, $now, 0);
            if ($ended) {
                $pet->save();
            }
            return [$pet, $ended];
        }

        $secondsAway = $now - $from;
        // Secondes de sommeil pendant la maladie : le repos la fait passer deux fois plus vite
        $sleepingWhileIll = $pet['activity'] === 'sleep' && Illness::active($pet);
        $restSeconds = $sleepingWhileIll ? max(0, min($now, (int) $pet['activity_ends_at']) - $from) : 0;

        ['pet' => $pet, 'events' => $events] = self::advance($pet, $from, $now);
        array_push($events, ...Illness::tick($pet, $now, $restSeconds));

        $extraEvents = [];
        foreach ($events as $index => $event) {
            $coins = 0;
            if ($event['type'] === 'sleep_end') {
                $coins = self::allowedCoins($pet->user, (int) $event['coins'], $event['at']);
                if ($coins > 0) {
                    $pet->user->addCoins($coins);
                }
                $events[$index]['coins'] = $coins;
                array_push($extraEvents, ...self::sleepEndBondEvents($pet, $event));
            }
            if ($event['type'] === 'sleep_start' || $event['type'] === 'sleep_end') {
                $pet->turn_count++;
                $loggedAction = $event['type'] === 'sleep_start' ? 'sleep' : 'wake';
                $pet->logAction($loggedAction, null, $event['at'], $coins);
            }
        }

        array_push($extraEvents, ...self::welcomeBackEvents($pet, $secondsAway, $now));

        $pet->save();
        return [$pet, array_merge($events, $extraEvents)];
    }

    /**
     * Une nuit où le joueur a couché l'animal est un bon moment ensemble : un peu d'affection, un animal plus calme.
     * (Un sommeil que l'animal a pris tout seul pendant l'absence du joueur ne donne pas d'affection.)
     * Dans les deux cas : un souvenir.
     */
    private static function sleepEndBondEvents(Pet $pet, array $sleepEnd): array
    {
        $events = [];
        if (!$sleepEnd['auto']) {
            [$points, $events] = Bond::reward($pet, 'sleep', $sleepEnd['at']);
            if ($points > 0) {
                array_push($events, ...Bond::bump($pet, 'calm', 1, $sleepEnd['at']));
            }
        }
        self::addMemory($events, $pet, 'first_full_sleep', $sleepEnd['at']);
        return $events;
    }

    /**
     * Le joueur revient après un moment : l'animal l'accueille (et une longue absence est des « retrouvailles »).
     * L'affection ne baisse jamais à cause d'une absence.
     */
    private static function welcomeBackEvents(Pet $pet, int $secondsAway, int $now): array
    {
        $bondConfig = self::config()['bond'];
        if (!$pet['is_alive'] || $secondsAway < $bondConfig['welcome_back_after']) {
            return [];
        }

        $events = [['type' => 'welcome_back']];
        if ($secondsAway >= $bondConfig['reunion_after']) {
            [, $reunionEvents] = Bond::reward($pet, 'reunion', $now);
            array_push($events, ...$reunionEvents);
            // Souvent laissé seul : il s'habitue à faire les choses par lui-même
            $leftAloneLong = $secondsAway >= 8 * 3600;
            if ($leftAloneLong && Bond::gain($pet, '~alone', $now) > 0) {
                array_push($events, ...Bond::bump($pet, 'independent', 0.5, $now));
            }
        }
        return $events;
    }

    /** Ajoute l'événement d'un souvenir à la liste s'il vient d'être écrit (un souvenir n'existe qu'une fois). */
    private static function addMemory(array &$events, Pet $pet, string $memoryKey, int $now): void
    {
        $memory = Bond::remember($pet, $memoryKey, $now);
        if ($memory) {
            $events[] = $memory;
        }
    }

    /**
     * Regarde l'animal : rattrape le temps et renvoie l'état. Utilisé par la page du jeu et par son
     * rafraîchissement. Retourne null si le joueur n'a pas d'animal.
     */
    public static function sync(int $userId): ?array
    {
        $database = Database::connection();
        $database->beginTransaction();
        try {
            $pet = Pet::activeOf($userId)->lockForUpdate()->first();
            if (!$pet) {
                $database->commit();
                return null;
            }
            $now = self::now();
            [$pet, $events] = self::catchUp($pet, $now);
            $database->commit();
        } catch (\Throwable $exception) {
            $database->rollBack();
            throw $exception;
        }

        $state = self::state($pet, $pet->user, $now);
        $state['events'] = $events;
        return $state;
    }

    // ==================================================================
    // Les actions
    // ==================================================================

    /** L'animal actif du joueur, avec sa ligne verrouillée (FOR UPDATE) : deux requêtes simultanées ne se chevauchent pas. */
    private static function lockedPet(int $userId): Pet
    {
        $pet = Pet::activeOf($userId)->lockForUpdate()->first();
        if (!$pet) {
            throw new GameException("Tu n'as pas d'animal.");
        }
        return $pet;
    }

    private static function checkAlive(Pet $pet): void
    {
        if (!$pet['is_alive']) {
            throw new GameException('Ton animal est parti... adopte-en un nouveau.');
        }
    }

    /** Vérifie l'objet facultatif d'une action : il doit exister, convenir à l'action et être possédé (pas encore consommé). */
    private static function checkItem(?string $itemKey, string $type, User $user): ?array
    {
        if ($itemKey === null || $itemKey === '') {
            return null;
        }
        $items = self::items();
        if (!isset($items[$itemKey]) || $items[$itemKey]['type'] !== $type) {
            throw new GameException("Cet objet ne convient pas à l'action.");
        }
        if (!$user->owns($itemKey)) {
            throw new GameException("Tu ne possèdes pas cet objet.");
        }
        return $items[$itemKey];
    }

    /** Heures et minutes en français, pour un message (environ « 5 h 30 »). */
    private static function duration(int $seconds): string
    {
        $totalMinutes = (int) round($seconds / 60);
        $hours = intdiv($totalMinutes, 60);
        $minutes = $totalMinutes % 60;
        if ($hours <= 0) {
            return $minutes . ' min';
        }
        $minutesText = $minutes > 0 ? ' ' . str_pad((string) $minutes, 2, '0', STR_PAD_LEFT) : '';
        return $hours . ' h' . $minutesText;
    }

    /**
     * Joue une action : rattrape le temps, puis fait l'action. Lance une GameException si une règle n'est pas
     * respectée ; le rattrapage du temps est alors gardé, mais rien de l'action.
     * $action : feed | play | clean | sleep (coucher) | wake (réveiller)
     */
    public static function play(int $userId, string $action, ?string $itemKey): array
    {
        if ($action !== 'wake' && !isset(self::config()['actions'][$action])) {
            throw new GameException('Action inconnue.');
        }

        $database = Database::connection();
        $database->beginTransaction();
        try {
            $pet = self::lockedPet($userId);
            $now = self::now();
            // Moment du dernier regard avant ce rattrapage : sert à savoir si le joueur est présent (Illness::maybeStart)
            $lastTickBefore = $pet['last_tick_at'];
            // Le temps écoulé est enregistré même si l'action est refusée plus bas
            [$pet, $events] = self::catchUp($pet, $now);
            self::checkAlive($pet);

            $earned = 0;
            if ($action === 'wake') {
                self::wakeUp($pet, $now);
            } elseif ($action === 'sleep') {
                self::putToBed($pet, $itemKey, $now);
            } else {
                [$earned, $careEvents] = self::giveCare($pet, $action, $itemKey, $now, $lastTickBefore);
                array_push($events, ...$careEvents);
            }
            $pet['last_interaction_at'] = $now;

            $pet->turn_count++;
            $pet->save();
            $pet->logAction($action, $itemKey, $now, $earned);
            $database->commit();
        } catch (GameException $exception) {
            // Seul le rattrapage (valide) du temps a été écrit : on le garde
            $database->commit();
            throw $exception;
        } catch (\Throwable $exception) {
            // Tout annuler si quoi que ce soit échoue
            $database->rollBack();
            throw $exception;
        }

        $state = self::state($pet, $pet->user, $now);
        $state['earned'] = $earned;
        $state['events'] = $events;
        $state['message'] = self::actionMessage($pet, $action, $now);
        return $state;
    }

    /** Réveillé avant la fin : il garde l'énergie gagnée jusque-là, mais pas de bonus de sommeil complet. */
    private static function wakeUp(Pet $pet, int $now): void
    {
        if ($pet['activity'] !== 'sleep') {
            throw new GameException($pet['name'] . ' ne dort pas.');
        }
        $pet['activity'] = 'none';
        $pet['activity_started_at'] = null;
        $pet['activity_ends_at'] = null;
        $pet['activity_auto'] = 0;
        // Pendant un moment, il ne se rendort pas tout seul
        $pet['auto_sleep_after'] = $now + self::config()['sleep']['wake_protect_seconds'];
        // Réveillé trop tôt : un cauchemar chassé ne donne pas de bonus
        $pet['nightmare_session'] = null;
    }

    /** Coucher l'animal, avec un objet de lit facultatif. La durée du sommeil dépend de son énergie. */
    private static function putToBed(Pet $pet, ?string $itemKey, int $now): void
    {
        $name = $pet['name'];
        if ($pet['activity'] === 'sleep') {
            throw new GameException($name . ' dort déjà.');
        }
        if (self::shown($pet, 'energy') >= self::config()['sleep']['refuse_above']) {
            throw new GameException($name . " n'est pas fatigué pour le moment.");
        }

        $item = self::checkItem($itemKey, 'bed', $pet->user);
        if ($item) {
            if ($item['category'] === 'consumable') {
                $pet->user->useItem($itemKey);
            }
            self::applyEffects($pet, $item['effects']);
        }
        $pet['activity'] = 'sleep';
        $pet['activity_started_at'] = $now;
        $pet['activity_ends_at'] = $now + self::sleepSeconds($pet['energy']);
        $pet['activity_auto'] = 0;
    }

    /**
     * Un soin (feed, play, clean), avec un objet facultatif. Retourne [pièces gagnées, événements].
     * $lastTickBefore = dernier regard avant le rattrapage de cette requête.
     */
    private static function giveCare(Pet $pet, string $action, ?string $itemKey, int $now, $lastTickBefore): array
    {
        $config = self::config();
        $rules = $config['actions'][$action];
        $refusal = self::refusalOf($pet, $action);
        if ($refusal) {
            throw new GameException($refusal);
        }
        $item = self::checkItem($itemKey, $rules['type'], $pet->user);

        // Les pièces dépendent de l'état AVANT l'action : un soin n'est récompensé que s'il était nécessaire
        $careWasNeeded = self::careWasNeeded($pet, $rules);
        // La nourriture et l'hygiène s'épuisent ; un jouet est réutilisable et reste dans l'inventaire
        if ($item && $item['category'] === 'consumable') {
            $pet->user->useItem($itemKey);
        }

        self::applyEffects($pet, $rules['effects'], $item['effects'] ?? []);
        $earned = 0;
        if ($careWasNeeded) {
            $earned = self::allowedCoins($pet->user, $rules['coins'], $now);
            if ($earned > 0) {
                $pet->user->addCoins($earned);
            }
        }

        // Un animal en mauvais état (très sale ou très fatigué) peut tomber malade, rarement, et seulement si le joueur est là
        $events = [];
        $playerPresent = ($now - $lastTickBefore) <= $config['time']['presence_gap_seconds'];
        $illness = Illness::maybeStart($pet, $now, $playerPresent, (int) strtotime($pet['created_at']));
        if ($illness) {
            $events[] = $illness;
        }

        array_push($events, ...self::careBondEvents($pet, $action, $item, $itemKey, $now));
        return [$earned, $events];
    }

    /** Vrai si chaque statistique concernée était sous son seuil de récompense avant le soin. */
    private static function careWasNeeded(Pet $pet, array $rules): bool
    {
        foreach ($rules['reward_below'] as $stat => $limit) {
            if (self::shown($pet, $stat) >= $limit) {
                return false;
            }
        }
        return true;
    }

    /**
     * Prendre soin, c'est aussi du temps passé ensemble : un peu d'affection (de moins en moins quand on répète).
     * Jouer nourrit le côté joueur ; un jouet réutilisable donne un souvenir à la première partie, nourrit son trait,
     * et un jouet préféré peut apparaître.
     */
    private static function careBondEvents(Pet $pet, string $action, ?array $item, ?string $itemKey, int $now): array
    {
        [$points, $events] = Bond::reward($pet, $action, $now);
        if ($action !== 'play') {
            return $events;
        }

        if ($points > 0) {
            array_push($events, ...Bond::bump($pet, 'playful', 1, $now));
        }
        self::addMemory($events, $pet, 'first_play', $now);

        if ($item && $item['category'] === 'toy') {
            if ($points > 0) {
                array_push($events, ...Bond::bump($pet, $item['toy']['trait'], 0.5, $now));
            }
            self::addMemory($events, $pet, 'toy_' . $itemKey, $now);
            $favorite = Bond::discoverFavorite($pet, $itemKey, $now);
            if ($favorite) {
                $events[] = $favorite;
            }
        }
        return $events;
    }

    /** Le message affiché après une action. */
    private static function actionMessage(Pet $pet, string $action, int $now): string
    {
        $name = $pet['name'];
        if ($action === 'sleep') {
            return $name . " s'endort pour environ " . self::duration($pet['activity_ends_at'] - $now) . '.';
        }
        if ($action === 'wake') {
            $stillTired = self::shown($pet, 'energy') < 60;
            return $name . ' se réveille.' . ($stillTired ? " Il n'a pas fini de se reposer." : '');
        }
        return self::message($pet, $action);
    }

    /**
     * Un soin de l'armoire à pharmacie pour un animal malade : « tisane », « compress » ou « syrup »
     * (gratuit, voir app/services/Illness.php). Verrouillé, validé (malade, éveillé, pas deux fois de suite),
     * enregistré et journalisé dans une seule transaction : un double clic ou deux requêtes simultanées donnent UN soin.
     */
    public static function care(int $userId, string $care): array
    {
        $database = Database::connection();
        $database->beginTransaction();
        try {
            $pet = self::lockedPet($userId);
            $now = self::now();
            [$pet, $events] = self::catchUp($pet, $now);
            self::checkAlive($pet);

            array_push($events, ...Illness::care($pet, $care, $now));
            $pet['last_interaction_at'] = $now;
            $pet->turn_count++;
            $pet->save();
            $pet->logAction('care', $care, $now);
            $database->commit();
        } catch (GameException $exception) {
            // Seul le rattrapage du temps est gardé
            $database->commit();
            throw $exception;
        } catch (\Throwable $exception) {
            $database->rollBack();
            throw $exception;
        }

        $state = self::state($pet, $pet->user, $now);
        $state['events'] = $events;
        $state['message'] = $pet['name'] . ' a pris son soin.'
            . (Illness::active($pet) ? ' Il se sent un peu mieux.' : ' Il est guéri !');
        return $state;
    }

    /**
     * Le joueur touche l'animal ou un objet de la chambre (l'animal n'a pas besoin de le demander).
     * $kind : tap (un clic ou un toucher) | caress (une caresse) | object (cubes, peluche) | autonomy (l'animal a fait
     * quelque chose tout seul). Le serveur décide de la réaction et de l'affection : le navigateur dit seulement ce qui
     * s'est passé. Un animal endormi n'est pas réveillé et ne gagne rien (il réagit seulement à une présence, à l'écran).
     */
    public static function interact(int $userId, string $kind, array $data = []): array
    {
        $autonomyEvent = (string) ($data['event'] ?? '');
        self::checkInteraction($kind, (string) ($data['object'] ?? ''), $autonomyEvent);

        $database = Database::connection();
        $database->beginTransaction();
        try {
            $pet = self::lockedPet($userId);
            $now = self::now();
            [$pet, $events] = self::catchUp($pet, $now);
            self::checkAlive($pet);

            $reaction = 'asleep';
            $gain = 0;
            if ($pet['activity'] !== 'sleep') {
                if ($kind === 'autonomy') {
                    array_push($events, ...self::autonomyEvents($pet, $autonomyEvent, $data, $now));
                    $reaction = 'none';
                } else {
                    [$reaction, $gain, $touchEvents] = self::touch($pet, $kind, $data, $now);
                    array_push($events, ...$touchEvents);
                }
                $pet->save();
            }
            $database->commit();
        } catch (GameException $exception) {
            $database->commit();
            throw $exception;
        } catch (\Throwable $exception) {
            $database->rollBack();
            throw $exception;
        }

        $state = self::state($pet, $pet->user, $now);
        $state['reaction'] = $reaction;
        $state['gain'] = $gain;
        $state['events'] = $events;
        return $state;
    }

    /** Refuse un type d'interaction, un objet ou un comportement autonome inconnus. */
    private static function checkInteraction(string $kind, string $object, string $autonomyEvent): void
    {
        if (!in_array($kind, ['tap', 'caress', 'object', 'autonomy'], true)) {
            throw new GameException('Interaction inconnue.');
        }
        if ($kind === 'object' && !in_array($object, ['blocks', 'plush'], true)) {
            throw new GameException('Objet inconnu.');
        }
        $knownAutonomyEvents = ['toy', 'discover', 'window', 'rest', 'approach', 'decor', 'signature'];
        if ($kind === 'autonomy' && !in_array($autonomyEvent, $knownAutonomyEvents, true)) {
            throw new GameException('Interaction inconnue.');
        }
    }

    /**
     * Quelque chose que l'animal a fait tout seul (le navigateur l'a vu). Chaque type a un petit effet, toujours limité :
     * le caractère bouge un peu (quelques fois par 6 heures au plus), une habitude peut apparaître après plusieurs
     * occasions espacées, et certaines premières fois sont des souvenirs. Rien ici ne donne de pièces ni d'affection.
     */
    private static function autonomyEvents(Pet $pet, string $autonomyEvent, array $data, int $now): array
    {
        $events = [];

        $nudge = self::AUTONOMY_NUDGES[$autonomyEvent] ?? null;
        if ($nudge && Bond::gain($pet, '~' . $autonomyEvent, $now) > 0) {
            [$trait, $amount] = $nudge;
            array_push($events, ...Bond::bump($pet, $trait, $amount, $now));
        }

        $habitName = self::AUTONOMY_HABITS[$autonomyEvent] ?? null;
        if ($habitName) {
            $habit = Bond::habit($pet, $habitName, $now);
            if ($habit) {
                $events[] = $habit;
            }
        }

        if ($autonomyEvent === 'toy' || $autonomyEvent === 'discover') {
            $firstKey = $autonomyEvent === 'toy' ? 'first_toy' : 'first_discovery';
            self::addMemory($events, $pet, $firstKey, $now);
        }

        // Il a regardé une décoration vraiment installée dans la chambre du joueur
        if ($autonomyEvent === 'decor' && self::decorIsInstalled($pet->user, (string) ($data['item'] ?? ''))) {
            self::addMemory($events, $pet, 'first_decor_noticed', $now);
        }

        // Le geste signature de son espèce (rare) : la première fois est un souvenir
        $signature = self::config()['bond']['signatures'][$pet['species']] ?? null;
        if ($autonomyEvent === 'signature' && ($data['item'] ?? '') === $signature) {
            self::addMemory($events, $pet, 'signature_' . $pet['species'], $now);
        }

        // Il a joué avec un jouet de la boutique (que le joueur possède) : la première fois est un souvenir à part
        $toyKey = (string) ($data['item'] ?? '');
        if ($autonomyEvent === 'toy' && self::ownsToy($pet->user, $toyKey)) {
            self::addMemory($events, $pet, 'toy_' . $toyKey, $now);
        }
        return $events;
    }

    private static function decorIsInstalled(User $user, string $itemKey): bool
    {
        return in_array($itemKey, $user->installedDecor(), true);
    }

    private static function ownsToy(User $user, string $itemKey): bool
    {
        $item = self::items()[$itemKey] ?? null;
        return $item && $item['category'] === 'toy' && $user->owns($itemKey);
    }

    /**
     * Le joueur touche l'animal (tap, caress) ou un objet (object). Retourne [réaction, affection gagnée, événements].
     * Malade ou affamé, il a besoin de soins, pas de caresses : rien n'est gagné.
     */
    private static function touch(Pet $pet, string $kind, array $data, int $now): array
    {
        // Demandé AVANT que ce contact ne remette l'attente à zéro
        $wantedAttention = Bond::wantsAttention($pet, $now);
        $reaction = Bond::reaction($pet);
        $pet['last_interaction_at'] = $now;

        if (in_array($reaction, ['weak', 'needy'], true)) {
            return [$reaction, 0, []];
        }

        $events = [];
        if ($reaction === 'aloof') {
            if (Bond::gain($pet, '~aloof', $now) > 0) {
                array_push($events, ...Bond::bump($pet, 'independent', 0.5, $now));
            }
            return [$reaction, 0, $events];
        }

        [$gain, $events] = Bond::reward($pet, $kind, $now);
        // Une caresse alors qu'il la réclamait : une demande entendue
        if ($kind === 'caress' && $wantedAttention) {
            [$answeredGain, $answeredEvents] = Bond::reward($pet, 'answered', $now);
            $gain += $answeredGain;
            array_push($events, ...$answeredEvents);
            if ($answeredGain > 0) {
                self::addMemory($events, $pet, 'first_ask', $now);
            }
        }
        if ($gain > 0) {
            array_push($events, ...self::touchTraitEvents($pet, $kind, $data, $now));
        }
        self::addMemory($events, $pet, $kind === 'caress' ? 'first_caress' : 'first_tap', $now);
        return [$reaction, $gain, $events];
    }

    /** Le trait que nourrit un contact : caresse = câlin (et calme si elle dure), objet = curieux, tape = un peu curieux. */
    private static function touchTraitEvents(Pet $pet, string $kind, array $data, int $now): array
    {
        if ($kind === 'caress') {
            $events = Bond::bump($pet, 'cuddly', 1, $now);
            $longCaress = (int) ($data['seconds'] ?? 0) >= 6;
            if ($longCaress) {
                array_push($events, ...Bond::bump($pet, 'calm', 0.5, $now));
            }
            return $events;
        }
        if ($kind === 'object') {
            return Bond::bump($pet, 'curious', 1, $now);
        }
        return Bond::bump($pet, 'curious', 0.3, $now);
    }

    /**
     * Le joueur touche la bulle d'un cauchemar. Le serveur vérifie tout : l'animal dort vraiment, cet événement est bien
     * un cauchemar de ce sommeil, il est encore en cours (un cauchemar s'efface tout seul), et rien n'a encore été chassé
     * pendant ce sommeil. Il ENREGISTRE seulement la délivrance : le bonus vient quand le sommeil se termine complet
     * (voir advance), donc réveiller l'animal plus tôt ou toucher à nouveau ne donne rien.
     * Retourne l'état, avec 'dispelled' = true seulement la première fois.
     */
    public static function dispelNightmare(int $userId, int $eventId): array
    {
        $database = Database::connection();
        $database->beginTransaction();
        try {
            $pet = self::lockedPet($userId);
            $now = self::now();
            [$pet, $events] = self::catchUp($pet, $now);
            self::checkAlive($pet);

            $dispelled = false;
            if ($pet['activity'] === 'sleep') {
                $sleepStart = (int) $pet['activity_started_at'];
                $dreamEvent = self::findDreamEvent($pet, $sleepStart, $eventId);
                if (self::canDispel($pet, $dreamEvent, $sleepStart, $now)) {
                    $pet['nightmare_session'] = $sleepStart;
                    $dispelled = true;
                    self::addMemory($events, $pet, 'first_nightmare', $now);
                    $pet->save();
                }
            }
            $database->commit();
        } catch (GameException $exception) {
            $database->commit();
            throw $exception;
        } catch (\Throwable $exception) {
            $database->rollBack();
            throw $exception;
        }

        $state = self::state($pet, $pet->user, $now);
        $state['dispelled'] = $dispelled;
        $state['events'] = $events;
        return $state;
    }

    /** L'événement $eventId du sommeil en cours (recalculé comme pour le navigateur), ou null. */
    private static function findDreamEvent(Pet $pet, int $sleepStart, int $eventId): ?array
    {
        $found = null;
        foreach (Dreams::schedule((int) $pet['id'], $sleepStart, (int) $pet['activity_ends_at']) as $dreamEvent) {
            if ($dreamEvent['id'] === $eventId) {
                $found = $dreamEvent;
            }
        }
        return $found;
    }

    /** Un cauchemar encore visible (à la tolérance d'horloge près), et rien de chassé pendant ce sommeil. */
    private static function canDispel(Pet $pet, ?array $dreamEvent, int $sleepStart, int $now): bool
    {
        if (!$dreamEvent || !$dreamEvent['nightmare']) {
            return false;
        }
        $grace = self::NIGHTMARE_GRACE_SECONDS;
        $stillShown = $now >= $dreamEvent['at'] - $grace && $now <= $dreamEvent['until'] + $grace;
        $alreadyDispelled = (int) ($pet['nightmare_session'] ?? 0) === $sleepStart;
        return $stillShown && !$alreadyDispelled;
    }

    /** Achète un objet de la boutique (transaction). Les consommables se rachètent ; jouets et décorations une seule fois. */
    public static function buy(int $userId, string $itemKey): array
    {
        $items = self::items();
        if (!isset($items[$itemKey])) {
            throw new GameException('Objet inconnu.');
        }
        $item = $items[$itemKey];
        if (!isset($item['price'])) {
            throw new GameException("Cet objet ne s'achète pas : il se débloque avec l'affection.");
        }

        $database = Database::connection();
        $database->beginTransaction();
        try {
            // Verrouille le joueur : deux achats en même temps s'attendent
            $user = User::findLocked($userId);
            if ($item['category'] !== 'consumable' && $user->owns($itemKey)) {
                throw new GameException('Tu possèdes déjà cet objet.');
            }
            if ($user->coins < $item['price']) {
                throw new GameException('Pas assez de pièces. Continue à prendre soin de ton animal pour en gagner !');
            }
            $user->addCoins(-$item['price']);
            $user->addItem($itemKey, 1);

            // Premier jouet / première décoration achetés : un souvenir de l'animal (seulement si le joueur en a un)
            $events = [];
            $pet = $user->pet;
            if ($pet) {
                $firstBoughtKey = ['toy' => 'first_toy_bought', 'decor' => 'first_decor_bought'][$item['category']] ?? null;
                if ($firstBoughtKey) {
                    self::addMemory($events, $pet, $firstBoughtKey, self::now());
                }
            }
            $database->commit();
        } catch (\Throwable $exception) {
            $database->rollBack();
            throw $exception;
        }

        return [
            'coins' => $user->coins,
            'inventory' => $user->ownedItems(),
            'events' => $events,
            'message' => 'Tu as acheté : ' . $item['name'] . '.',
        ];
    }

    /**
     * Installe une décoration à son emplacement (elle remplace celle qui y était). Le serveur vérifie tout :
     * l'objet doit être une décoration, possédée par le joueur, et faite pour cet emplacement. $slot peut être omis.
     */
    public static function placeDecor(int $userId, string $itemKey, string $slot = ''): array
    {
        $item = self::items()[$itemKey] ?? null;
        if (!$item || $item['category'] !== 'decor') {
            throw new GameException("Cet objet ne peut pas être installé dans la chambre.");
        }
        if ($slot !== '' && $slot !== $item['slot']) {
            throw new GameException("Cet objet ne va pas à cet emplacement.");
        }

        $database = Database::connection();
        $database->beginTransaction();
        try {
            // Un seul changement de la chambre à la fois
            $user = User::findLocked($userId);
            if (!$user->owns($itemKey)) {
                throw new GameException("Tu ne possèdes pas cet objet.");
            }
            // un seul objet par emplacement : il remplace celui qui s'y trouvait
            $user->decorations()->updateOrCreate(
                ['slot' => $item['slot']],
                ['item_key' => $itemKey, 'placed_at' => self::now()]
            );

            $events = [];
            $pet = $user->pet;
            if ($pet) {
                self::addMemory($events, $pet, 'first_decor_placed', self::now());
            }
            $database->commit();
        } catch (\Throwable $exception) {
            $database->rollBack();
            throw $exception;
        }
        return ['decor' => $user->installedDecor(), 'events' => $events, 'message' => $item['name'] . ' installé.'];
    }

    /** Vide un emplacement : la décoration retourne dans l'inventaire (elle est toujours possédée). */
    public static function removeDecor(int $userId, string $slot): array
    {
        if (!isset(Catalog::roomSlots()[$slot])) {
            throw new GameException('Emplacement inconnu.');
        }

        $database = Database::connection();
        $database->beginTransaction();
        try {
            $user = User::findLocked($userId);
            $removedRows = $user->decorations()->where('slot', $slot)->delete();
            if ($removedRows !== 1) {
                throw new GameException('Rien à retirer à cet emplacement.');
            }
            $database->commit();
        } catch (\Throwable $exception) {
            $database->rollBack();
            throw $exception;
        }
        return [
            'decor' => $user->installedDecor(),
            'events' => [],
            'message' => 'Décoration retirée : elle est dans ton inventaire.',
        ];
    }

    /**
     * Donne les récompenses des paliers d'affection atteints par les animaux du joueur. Elles sont données pour de bon
     * (jamais retirées, même si l'animal est parti) et ne s'achètent pas. Ne fait rien pour celles déjà possédées.
     * Retourne les clés des récompenses données à l'instant.
     */
    public static function unlockRewards(int $userId): array
    {
        $user = User::find($userId);
        $bestAffection = (int) ($user->pets()->max('affection') ?? 0);
        $tier = Bond::tier($bestAffection);

        $given = [];
        foreach (self::items() as $key => $item) {
            $reached = isset($item['unlock_tier']) && $item['unlock_tier'] <= $tier;
            if ($reached && $user->grantItem($key)) {
                $given[] = $key;
            }
        }
        return $given;
    }

    /** Court message affiché après un soin, selon l'humeur. */
    private static function message(Pet $pet, string $action): string
    {
        $verbs = ['feed' => 'a mangé', 'play' => "s'est amusé", 'clean' => 'est tout propre'];
        $hints = [
            'hungry' => " Mais il a très faim !",
            'tired' => " Mais il est épuisé.",
            'dirty' => " Mais il est sale...",
            'sad' => " Mais il est triste.",
            'sick' => " Attention, il est malade !",
            'happy' => " Il est ravi !",
            'neutral' => '',
        ];
        return $pet['name'] . ' ' . $verbs[$action] . '.' . ($hints[self::mood($pet)] ?? '');
    }
}
