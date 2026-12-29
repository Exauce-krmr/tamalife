<?php

namespace App\Services;

use App\Models\Pet;

/**
 * La maladie de l'animal : rare, douce, et entièrement décidée ici (le navigateur ne fait que l'afficher).
 *
 *   début : seulement quand le JOUEUR EST LÀ (un soin pendant que la page était ouverte), quand l'animal est en mauvais
 *           état (très sale ou très fatigué), au plus une fois par jour, jamais dans les premières heures après l'adoption.
 *           Jamais parce que le navigateur était fermé.
 *   fin   : toute seule à `illness_ends_at` (même si le joueur est absent ; dormir la fait passer deux fois plus vite),
 *           ou plus tôt grâce aux soins.
 *   soin  : un soin gratuit de l'armoire à pharmacie (« tisane », « compress », « syrup »). Celui qui correspond au symptôme
 *           rapproche beaucoup la fin, un autre un peu. Au moins `care_gap` secondes entre deux soins. La fin n'est jamais
 *           immédiate.
 * Elle réutilise la santé existante (un petit gain par soin) et n'ajoute aucune statistique.
 * Elle ne baisse jamais une statistique et ne tue jamais.
 */
class Illness
{
    public static function config(): array
    {
        return (require __DIR__ . '/../config/game.php')['illness'];
    }

    public static function active(Pet $pet): bool
    {
        return !empty($pet['illness_kind']);
    }

    /** 1 = vient de tomber malade, 0 = presque guéri (le navigateur s'en sert pour l'aspect des symptômes). */
    public static function severity(Pet $pet, int $now): float
    {
        if (!self::active($pet)) {
            return 0.0;
        }
        $secondsLeft = max(0, (int) $pet['illness_ends_at'] - $now);
        return round(min(1.0, $secondsLeft / self::config()['duration']), 3);
    }

    /** Ce dont le navigateur a besoin. */
    public static function summary(Pet $pet, int $now): array
    {
        $config = self::config();
        if (!self::active($pet)) {
            return ['active' => false];
        }
        return [
            'active' => true,
            'kind' => $pet['illness_kind'],
            'severity' => self::severity($pet, $now),
            'started_at' => (int) $pet['illness_started_at'],
            'ends_at' => (int) $pet['illness_ends_at'],
            'can_care_at' => (int) $pet['illness_cared_at'] + $config['care_gap'],
            'cares' => array_values(array_unique(array_values($config['kinds']))),
        ];
    }

    /**
     * Le temps a passé : la maladie a peut-être pris fin toute seule.
     * $restSeconds = secondes dormies pendant la maladie (elles comptent double : on les retire une fois de plus de la fin).
     */
    public static function tick(Pet $pet, int $now, int $restSeconds = 0): array
    {
        if (!self::active($pet) || !$pet['is_alive']) {
            return [];
        }
        $endsAt = (int) $pet['illness_ends_at'] - max(0, $restSeconds);
        if ($endsAt > $now) {
            $pet['illness_ends_at'] = $endsAt;
            return [];
        }
        return self::finish($pet, min($now, $endsAt), 'time');
    }

    /**
     * Guérison : efface la maladie, note sa date (pour le délai avant la suivante)
     * et écrit le souvenir de la première guérison.
     */
    private static function finish(Pet $pet, int $at, string $by): array
    {
        $pet['illness_kind'] = null;
        $pet['illness_started_at'] = null;
        $pet['illness_ends_at'] = null;
        $pet['illness_last_end'] = $at;
        $events = [['type' => 'illness_end', 'by' => $by, 'at' => $at]];

        if ($pet->remember('first_recovery', $at)) {
            $events[] = ['type' => 'memory', 'memory' => Bond::describe('first_recovery', $pet['name'], $at)];
        }
        return $events;
    }

    /**
     * L'animal tombe-t-il malade maintenant ? $present = le joueur est resté là sans interruption (pas d'absence
     * depuis le dernier regard). Retourne l'événement, ou null.
     */
    public static function maybeStart(Pet $pet, int $now, bool $present, int $createdAt): ?array
    {
        $config = self::config();
        $canFallIll = $present && $pet['is_alive'] && !self::active($pet) && $pet['activity'] !== 'sleep';
        if (!$canFallIll) {
            return null;
        }
        $tooYoung = $now - $createdAt < $config['min_age'];
        $recoveredRecently = $now - (int) $pet['illness_last_end'] < $config['cooldown'];
        if ($tooYoung || $recoveredRecently) {
            return null;
        }

        $dirty = $pet['cleanliness'] < $config['bad_state']['cleanliness'];
        $tired = $pet['energy'] < $config['bad_state']['energy'];
        if (!$dirty && !$tired) {
            return null;
        }
        if (random_int(1, 1000) > (int) round($config['chance'] * 1000)) {
            return null;
        }

        $pet['illness_kind'] = self::pickKind($config, $dirty, $tired);
        $pet['illness_started_at'] = $now;
        $pet['illness_ends_at'] = $now + $config['duration'];
        $pet['illness_cared_at'] = 0;
        return ['type' => 'illness_start', 'kind' => $pet['illness_kind'], 'at' => $now];
    }

    /**
     * Le mal dépend de l'état : sale donne un rhume ou un frisson, fatigué une langueur ou un frisson,
     * les deux : n'importe lequel.
     */
    private static function pickKind(array $config, bool $dirty, bool $tired): string
    {
        if ($dirty && $tired) {
            $possibleKinds = array_keys($config['kinds']);
        } elseif ($dirty) {
            $possibleKinds = ['cold', 'chill'];
        } else {
            $possibleKinds = ['weary', 'chill'];
        }
        return $possibleKinds[random_int(0, count($possibleKinds) - 1)];
    }

    /**
     * Un soin. Lance une GameException quand il n'est pas possible (l'appelant a verrouillé la ligne).
     * Retourne les événements.
     */
    public static function care(Pet $pet, string $care, int $now): array
    {
        $config = self::config();
        self::checkCare($pet, $care, $now, $config);

        // Le bon soin rapproche beaucoup la fin, un autre un peu ; il reste toujours un minimum de temps
        $secondsLeft = max(0, (int) $pet['illness_ends_at'] - $now);
        $isRightCare = $config['kinds'][$pet['illness_kind']] === $care;
        $factor = $isRightCare ? $config['right'] : $config['other'];
        $secondsLeft = max($config['min_left'], (int) round($secondsLeft * $factor));

        $pet['illness_ends_at'] = $now + $secondsLeft;
        $pet['illness_cared_at'] = $now;
        $pet['health'] = min(100, $pet['health'] + $config['health_gain']);
        return [];
    }

    /** Refuse un soin inconnu, inutile, pendant le sommeil ou trop rapproché du précédent. */
    private static function checkCare(Pet $pet, string $care, int $now, array $config): void
    {
        $name = $pet['name'];
        if (!in_array($care, array_values($config['kinds']), true)) {
            throw new GameException('Ce soin est inconnu.');
        }
        if (!self::active($pet)) {
            throw new GameException($name . " n'est pas malade : pas besoin de soin.");
        }
        if ($pet['activity'] === 'sleep') {
            throw new GameException($name . ' dort. Laisse-le se reposer.');
        }
        if ($now - (int) $pet['illness_cared_at'] < $config['care_gap']) {
            throw new GameException('Laisse-lui un petit moment avant le prochain soin.');
        }
    }
}
