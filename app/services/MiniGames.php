<?php

namespace App\Services;

use App\Models\MiniGame;
use App\Models\Pet;
use App\Models\User;

/**
 * Les quatre mini-jeux facultatifs (balle, mémoire, friandises, toilettage).
 *
 * Le navigateur dessine le jeu et gère les gestes. Le SERVEUR décide de tout ce qui a une valeur :
 *
 *   start()   vérifie l'état de l'animal (vivant, éveillé, assez bien, pas trop fatigué), puis ouvre une SESSION
 *             (type, heure de début, jeton secret). Une nouvelle session abandonne la précédente : un seul jeu à la fois.
 *   finish()  est le seul moyen d'être récompensé. Il faut le jeton de la session ouverte de l'animal. Il vérifie la durée
 *             (pas trop courte, pas trop ancienne), ramène le résultat envoyé par le navigateur à ce qui est possible
 *             dans ce temps, calcule la qualité de la partie, les pièces, les friandises et les effets sur l'animal,
 *             puis ferme la session. Une session ne se termine qu'une fois : redemander (ou au même moment depuis un
 *             autre onglet) est refusé.
 *
 * Appeler la route directement ne donne rien : pas de session, ou trop courte, ou des chiffres impossibles pour le temps
 * écoulé. Les chiffres des récompenses sont dans app/config/game.php (bloc « minigames »).
 * Les effets sur l'animal (énergie, bonheur) passent par la même transaction et le même rattrapage du temps réel
 * que les autres actions (GameEngine::catchUp).
 */
class MiniGames
{
    private static function config(): array
    {
        return GameEngine::config()['minigames'];
    }

    /** Garde une valeur entre 0 et 100. */
    private static function clamp(float $value): float
    {
        return max(0.0, min(100.0, $value));
    }

    /** Secondes que doit durer une partie au minimum. */
    private static function minSeconds(array $game, string $level): int
    {
        if (isset($game['levels'])) {
            return (int) $game['levels'][$level]['pairs'] * (int) $game['min_seconds_per_pair'];
        }
        return (int) $game['min_seconds'];
    }

    // ==================================================================
    // Début d'une partie
    // ==================================================================

    /** Cet animal peut-il jouer à ce jeu maintenant ? Lance une GameException avec la raison. */
    private static function checkPet(Pet $pet, string $key, array $game): void
    {
        $name = $pet['name'];
        if (!$pet['is_alive']) {
            throw new GameException('Ton animal est parti... adopte-en un nouveau.');
        }
        if ($pet['activity'] === 'sleep') {
            throw new GameException($name . ' dort. Laisse-le se reposer ou réveille-le d\'abord.');
        }
        if (Illness::active($pet)) {
            throw new GameException($name . ' est patraque : pas de jeu pour le moment. Un soin, et du repos.');
        }
        // Un animal faible peut encore être toiletté (un jeu calme), mais pas courir ni jouer
        if ($pet['health'] < 30 && $key !== 'groom') {
            throw new GameException($name . ' est trop faible pour ce jeu. Un petit toilettage lui ferait du bien.');
        }
        if ($pet['energy'] < $game['energy_min']) {
            throw new GameException($name . ' est trop fatigué pour ce jeu. Laisse-le dormir ou choisis un jeu plus calme.');
        }
    }

    /** Niveau retenu : celui demandé s'il existe, « medium » sinon, et aucun pour un jeu sans niveaux. */
    private static function chooseLevel(array $game, string $level): string
    {
        if (!isset($game['levels'])) {
            return '';
        }
        return isset($game['levels'][$level]) ? $level : 'medium';
    }

    /**
     * Ouvre une partie. Retourne ce dont le navigateur a besoin pour y jouer (les réglages du jeu et le jeton à renvoyer).
     */
    public static function start(int $userId, string $key, string $level): array
    {
        $game = self::config()['games'][$key] ?? null;
        if (!$game) {
            throw new GameException('Jeu inconnu.');
        }
        $level = self::chooseLevel($game, $level);

        $database = Database::connection();
        $database->beginTransaction();
        try {
            $pet = Pet::activeOf($userId)->lockForUpdate()->first();
            if (!$pet) {
                throw new GameException("Tu n'as pas d'animal.");
            }
            $now = GameEngine::now();
            // À jour avec le temps réel avant de regarder son état
            [$pet] = GameEngine::catchUp($pet, $now);
            self::checkPet($pet, $key, $game);

            // Un seul jeu à la fois avec le même animal
            $pet->miniGames()->where('status', 'open')->update(['status' => 'abandoned']);
            $token = bin2hex(random_bytes(16));
            $pet->miniGames()->create(['game' => $key, 'level' => $level, 'token' => $token, 'started_at' => $now]);
            $database->commit();
        } catch (GameException $exception) {
            // Seul le rattrapage du temps a été écrit : on le garde
            $database->commit();
            throw $exception;
        } catch (\Throwable $exception) {
            $database->rollBack();
            throw $exception;
        }

        $settings = [
            'seconds' => $game['seconds'] ?? null,
            'spots' => $game['spots'] ?? null,
            'pairs' => $game['levels'][$level]['pairs'] ?? null,
        ];
        return [
            'token' => $token,
            'game' => $key,
            'level' => $level,
            'settings' => $settings,
            'seed' => random_int(1, 2147483646),
        ];
    }

    // ==================================================================
    // Fin d'une partie
    // ==================================================================

    /** Entier venu du navigateur, gardé entre 0 et $max. */
    private static function whole(mixed $value, int $max): int
    {
        return is_numeric($value) ? max(0, min($max, (int) $value)) : 0;
    }

    private static function impossibleResult(): GameException
    {
        return new GameException('Résultat impossible pour cette partie : il est refusé.');
    }

    /**
     * Compare le résultat envoyé par le navigateur à ce qui est possible pendant le temps réellement écoulé
     * (mesuré par le serveur), et donne [qualité de la partie (0 à 1), partie parfaite ?, chiffres retenus].
     * Lance une GameException si les chiffres sont impossibles.
     */
    private static function judge(string $key, array $game, string $level, array $result, int $elapsed): array
    {
        return match ($key) {
            'ball' => self::judgeBall($game, $result, $elapsed),
            'memory' => self::judgeMemory($game, $level, $result, $elapsed),
            'treats' => self::judgeTreats($game, $result, $elapsed),
            default => self::judgeGroom($game, $result, $elapsed),
        };
    }

    private static function judgeBall(array $game, array $result, int $elapsed): array
    {
        $perfect = self::whole($result['perfect'] ?? 0, 100);
        $good = self::whole($result['good'] ?? 0, 100);
        $miss = self::whole($result['miss'] ?? 0, 200);

        // Pour rattraper la balle, il faut qu'elle revienne : environ une seconde entre deux prises,
        // une demi-seconde entre deux touches
        $catches = $perfect + $good;
        if ($catches > $elapsed / 1.2 + 1 || $catches + $miss > $elapsed / 0.5 + 2) {
            throw self::impossibleResult();
        }

        $points = 3 * $perfect + $good;
        $quality = min(1.0, $points / $game['full_points']);
        $isPerfect = $perfect >= 4 && $good === 0 && $miss === 0;
        return [$quality, $isPerfect, ['perfect' => $perfect, 'good' => $good, 'miss' => $miss]];
    }

    private static function judgeMemory(array $game, string $level, array $result, int $elapsed): array
    {
        $pairs = (int) $game['levels'][$level]['pairs'];
        $moves = self::whole($result['moves'] ?? 0, 500);

        if (empty($result['completed']) || self::whole($result['pairs'] ?? 0, 100) !== $pairs) {
            throw new GameException("La partie n'est pas terminée : pas de récompense.");
        }
        // Au moins un coup par paire
        if ($moves < $pairs || $moves > $pairs * 12) {
            throw self::impossibleResult();
        }

        $efficiency = $pairs / $moves;
        // Un rythme tranquille reste correct
        $speed = max(0.0, min(1.0, 1 - ($elapsed - $pairs * 3) / ($pairs * 12)));
        $quality = 0.65 * $efficiency + 0.35 * $speed;
        return [$quality, $moves === $pairs, ['moves' => $moves, 'pairs' => $pairs]];
    }

    private static function judgeTreats(array $game, array $result, int $elapsed): array
    {
        $caught = self::whole($result['caught'] ?? 0, 300);
        $rare = self::whole($result['rare'] ?? 0, 100);
        $bad = self::whole($result['bad'] ?? 0, 100);
        $missed = self::whole($result['missed'] ?? 0, 300);

        // Nombre maximum de friandises tombées, au rythme le plus rapide du jeu
        $spawned = (int) ($elapsed / 0.55) + 2;
        if ($caught + $rare + $bad > $spawned || $rare > intdiv($spawned, 4) + 1) {
            throw self::impossibleResult();
        }

        $points = max(0, $caught + 3 * $rare - 2 * $bad);
        $quality = min(1.0, $points / $game['full_points']);
        $isPerfect = $bad === 0 && $missed === 0 && $caught + $rare >= 20;
        return [$quality, $isPerfect, ['caught' => $caught, 'rare' => $rare, 'bad' => $bad]];
    }

    private static function judgeGroom(array $game, array $result, int $elapsed): array
    {
        $spots = (int) $game['spots'];
        $cleaned = self::whole($result['cleaned'] ?? 0, $spots);
        $bubbles = self::whole($result['bubbles'] ?? 0, 12);
        $rhythm = is_numeric($result['rhythm'] ?? null) ? max(0.0, min(1.0, (float) $result['rhythm'])) : 0.0;

        // Une tache demande plusieurs coups de brosse
        if ($cleaned > $elapsed / 2.5 + 1 || $bubbles > $elapsed / 1.0 + 1) {
            throw self::impossibleResult();
        }

        $quality = 0.5 * ($cleaned / $spots) + 0.2 * $rhythm + 0.3 * min(1.0, $bubbles / 6);
        $isPerfect = $cleaned === $spots && $bubbles >= 6 && $rhythm >= 0.7;
        return [$quality, $isPerfect, ['cleaned' => $cleaned, 'bubbles' => $bubbles, 'rhythm' => round($rhythm, 2)]];
    }

    /**
     * Termine une partie et donne sa récompense. $result est ce que le navigateur a compté (vérifié, jamais cru sur parole).
     * Retourne le nouvel état du jeu (JSON) plus « result » : qualité, appréciation, pièces, friandises et effets sur l'animal.
     */
    public static function finish(int $userId, string $token, array $result): array
    {
        $config = self::config();
        $database = Database::connection();
        $database->beginTransaction();
        try {
            // Le verrou met aussi en file deux requêtes du même joueur
            $pet = Pet::activeOf($userId)->lockForUpdate()->first();
            if (!$pet) {
                throw new GameException("Tu n'as pas d'animal.");
            }
            $now = GameEngine::now();
            [$pet, $events] = GameEngine::catchUp($pet, $now);

            // la partie ouverte de cet animal avec ce jeton (inconnue, déjà terminée ou abandonnée : rien)
            $session = strlen($token) === 32
                ? $pet->miniGames()->where('token', $token)->where('status', 'open')->first()
                : null;
            if (!$session) {
                throw new GameException('Cette partie est introuvable ou déjà terminée : pas de récompense.');
            }
            $key = $session['game'];
            $game = $config['games'][$key];
            $level = $session['level'];
            $elapsed = $now - (int) $session['started_at'];

            self::checkSession($pet, $session, $game, $level, $elapsed);

            try {
                [$quality, $perfect, $figures] = self::judge($key, $game, $level, $result, $elapsed);
            } catch (GameException $exception) {
                // Un résultat impossible ou incomplet ferme la partie : pas de deuxième essai
                $session->update(['status' => 'abandoned']);
                throw $exception;
            }
            $quality = max(0.0, min(1.0, $quality));

            [$coins, $food, $step] = self::giveRewards($pet->user, $key, $game, $level, $quality, $now);
            $effects = self::applyEffects($pet, $game, $quality, $figures);
            array_push($events, ...self::bondEvents($pet, $key, $game, $quality, $perfect, $now));

            $pet['last_interaction_at'] = $now;
            $pet->turn_count++;
            $pet->save();
            $pet->logAction('minigame', $key, $now);
            // finie et récompensée : elle ne pourra plus jamais l'être une seconde fois
            $session->update([
                'status' => 'done',
                'quality' => round($quality, 3),
                'coins' => $coins,
                'food' => $food,
                'finished_at' => $now,
            ]);
            $database->commit();
        } catch (GameException $exception) {
            // Le rattrapage du temps (et une session abandonnée) ont été écrits : on les garde
            $database->commit();
            throw $exception;
        } catch (\Throwable $exception) {
            $database->rollBack();
            throw $exception;
        }

        $state = GameEngine::state($pet, $pet->user, $now);
        $state['events'] = $events;
        $nothingMoreToWin = $step <= 0 || ($quality >= $config['min_quality_for_coin'] && $coins === 0);
        $state['result'] = [
            'game' => $key,
            'level' => $level,
            'quality' => round($quality, 3),
            'perfect' => $perfect,
            'rating' => self::rating($quality),
            'coins' => $coins,
            'food' => $food,
            'effects' => $effects,
            'figures' => $figures,
            'limited' => $nothingMoreToWin,
        ];
        return $state;
    }

    /**
     * Refuse (et abandonne) une partie terminée alors que l'animal dort, trop courte ou trop ancienne.
     * Un animal parti refuse la partie sans la fermer.
     */
    private static function checkSession(Pet $pet, MiniGame $session, array $game, string $level, int $elapsed): void
    {
        if (!$pet['is_alive']) {
            throw new GameException('Ton animal est parti... adopte-en un nouveau.');
        }
        if ($pet['activity'] === 'sleep') {
            $session->update(['status' => 'abandoned']);
            throw new GameException($pet['name'] . ' s\'est endormi : la partie est annulée.');
        }
        if ($elapsed < self::minSeconds($game, $level)) {
            $session->update(['status' => 'abandoned']);
            throw new GameException('Partie trop courte : pas de récompense.');
        }
        if ($elapsed > self::config()['max_seconds']) {
            $session->update(['status' => 'abandoned']);
            throw new GameException('Cette partie est trop ancienne : pas de récompense.');
        }
    }

    /**
     * Pièces et friandises : proportionnelles à la qualité, de moins en moins quand le même jeu est répété,
     * limitées par jour. Les donne au joueur et retourne [pièces, friandises, palier de répétition].
     */
    private static function giveRewards(User $user, string $key, array $game, string $level, float $quality, int $now): array
    {
        $config = self::config();
        $timesPlayed = self::finishedSince($user, $now - $config['coin_window'])->where('game', $key)->count();
        $step = $config['coin_steps'][$timesPlayed] ?? 0;
        [$coinsWonToday, $foodWonToday] = self::wonSince($user, $now - 86400);
        $levelMultiplier = $game['levels'][$level]['mult'] ?? 1.0;

        $coins = 0;
        if ($step > 0 && $quality >= $config['min_quality_for_coin']) {
            $coins = max(1, (int) round($game['coins'] * $levelMultiplier * $quality * $step));
            $coins = max(0, min($coins, $config['daily_coin_cap'] - $coinsWonToday));
        }
        $food = 0;
        if (!empty($game['food']) && $step > 0) {
            $food = max(0, min((int) round($quality * $game['food']), $config['food_daily_cap'] - $foodWonToday));
        }

        if ($coins > 0) {
            $user->addCoins($coins);
        }
        if ($food > 0) {
            $user->addItem('treat', $food);
        }
        return [$coins, $food, $step];
    }

    /**
     * [pièces, friandises] gagnées par le joueur aux mini-jeux depuis $since (limites quotidiennes).
     *
     * @return array{0: int, 1: int}
     */
    public static function wonSince(User $user, int $since): array
    {
        $coins = (int) self::finishedSince($user, $since)->sum('coins');
        $food = (int) self::finishedSince($user, $since)->sum('food');
        return [$coins, $food];
    }

    /** Les parties terminées depuis $since par l'un des animaux du joueur (une partie appartient à un animal). */
    private static function finishedSince(User $user, int $since)
    {
        return $user->miniGames()->where('status', 'done')->where('finished_at', '>=', $since);
    }

    /**
     * Effets de la partie sur l'animal (mêmes règles que les autres actions : statistiques bornées, en temps réel).
     * Retourne les changements visibles par le joueur (valeurs arrondies), par statistique.
     */
    private static function applyEffects(Pet $pet, array $game, float $quality, array $figures): array
    {
        $happinessGain = round($game['happiness'] * (0.4 + 0.6 * $quality), 1);
        $before = ['happiness' => $pet['happiness'], 'energy' => $pet['energy'], 'cleanliness' => $pet['cleanliness']];

        $pet['happiness'] = self::clamp($pet['happiness'] + $happinessGain);
        $pet['energy'] = self::clamp($pet['energy'] - $game['energy_cost']);
        if (!empty($game['clean'])) {
            $cleanedShare = $figures['cleaned'] / (int) $game['spots'];
            $pet['cleanliness'] = self::clamp($pet['cleanliness'] + $game['clean'] * $cleanedShare);
        }

        $effects = [];
        foreach (['happiness', 'energy', 'cleanliness'] as $stat) {
            $delta = (int) round($pet[$stat]) - (int) round($before[$stat]);
            if ($delta !== 0) {
                $effects[$stat] = $delta;
            }
        }
        return $effects;
    }

    /**
     * La relation : une bonne partie ensemble est un bon moment (mêmes protections que tous les autres gestes),
     * et les premières fois deviennent des souvenirs.
     */
    private static function bondEvents(Pet $pet, string $key, array $game, float $quality, bool $perfect, int $now): array
    {
        $events = [];
        if ($quality >= 0.25) {
            [$points, $events] = Bond::reward($pet, 'minigame', $now);
            if ($points > 0) {
                array_push($events, ...Bond::bump($pet, $game['trait'], 0.5, $now));
            }
        }

        $firstTimes = [
            'first_game_' . $key => true,
            'first_win' => $quality >= self::config()['win_quality'],
            'first_perfect' => $perfect,
        ];
        foreach ($firstTimes as $memoryKey => $happened) {
            if (!$happened) {
                continue;
            }
            $memory = Bond::remember($pet, $memoryKey, $now);
            if ($memory) {
                $events[] = $memory;
            }
        }
        return $events;
    }

    /** Appréciation de la partie montrée au joueur. */
    private static function rating(float $quality): string
    {
        if ($quality >= 0.8) {
            return 'great';
        }
        if ($quality >= 0.5) {
            return 'good';
        }
        if ($quality >= 0.25) {
            return 'ok';
        }
        return 'try';
    }
}
