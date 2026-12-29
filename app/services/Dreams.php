<?php

namespace App\Services;

/**
 * Les rêves et les cauchemars.
 *
 * Pendant que l'animal dort, de petites bulles illustrées peuvent apparaître au-dessus de sa tête : un rêve (rien à faire)
 * ou, plus rarement, un cauchemar que le joueur peut chasser en touchant la bulle.
 *
 * Rien ne tourne en arrière-plan et rien n'est enregistré : la liste des événements d'un sommeil est CALCULÉE à partir de
 * l'animal et du début du sommeil, donc chaque requête (et chaque onglet) obtient la même réponse. Le navigateur ne montre
 * un événement que si le joueur regarde la chambre à ce moment-là ; un joueur absent n'est jamais averti et ne perd rien.
 *
 * Seul le serveur décide ce qui est un cauchemar et quand (GameEngine::dispelNightmare le vérifie à nouveau), et le bonus
 * est donné par GameEngine::advance quand le sommeil se termine complet, une fois par sommeil.
 */
class Dreams
{
    /** Images des rêves ordinaires (« own » = la chose préférée de l'espèce, dessinée par le navigateur) et des cauchemars. */
    private const DREAMS = ['ball', 'treats', 'flowers', 'stars', 'cake', 'own', 'own'];
    private const NIGHTMARES = ['storm', 'shadow', 'bowl'];

    /** Aucun rêve dans les dernières secondes avant le réveil. */
    private const QUIET_BEFORE_WAKE_SECONDS = 90;

    private static function config(): array
    {
        return GameEngine::config()['dreams'];
    }

    /** Un nombre de 0 à 1 qui ne dépend que des arguments (même réponse à chaque fois, à chaque requête). */
    private static function unit(int $petId, int $start, string $salt): float
    {
        return hexdec(substr(md5($petId . ':' . $start . ':' . $salt), 0, 8)) / 0xFFFFFFFF;
    }

    /**
     * Les événements du sommeil qui va de $start à $end :
     * [['at' => t, 'until' => t, 'nightmare' => bool, 'art' => 'ball', 'id' => n], ...], triés par moment.
     * Au plus un cauchemar par sommeil, et seulement dans un long sommeil.
     */
    public static function schedule(int $petId, int $start, int $end): array
    {
        $config = self::config();
        $events = self::dreamEvents($petId, $start, $end, $config);

        $nightmare = self::nightmareEvent($petId, $start, $end, $config);
        if ($nightmare) {
            // Le cauchemar remplace le rêve qui se trouvait à proximité, s'il y en avait un
            $events = array_values(array_filter(
                $events,
                fn ($event) => abs($event['at'] - $nightmare['at']) > 600
            ));
            $events[] = $nightmare;
        }

        usort($events, fn ($first, $second) => $first['at'] <=> $second['at']);
        foreach (array_keys($events) as $index) {
            $events[$index]['id'] = $index;
        }
        return $events;
    }

    /**
     * Les rêves ordinaires : un créneau tous les `min_gap` secondes après `first_after`, un léger décalage dans
     * chaque créneau, et la probabilité `chance` qu'il s'y passe quelque chose.
     */
    private static function dreamEvents(int $petId, int $start, int $end, array $config): array
    {
        $events = [];
        $lastMoment = $end - self::QUIET_BEFORE_WAKE_SECONDS;

        $slot = 0;
        for ($slotStart = $start + $config['first_after']; $slotStart < $lastMoment; $slotStart += $config['min_gap'], $slot++) {
            $shift = (int) (self::unit($petId, $start, "j$slot") * $config['min_gap'] * 0.4);
            $moment = $slotStart + $shift;
            if ($moment >= $lastMoment || self::unit($petId, $start, "c$slot") > $config['chance']) {
                continue;
            }
            $art = self::DREAMS[(int) (self::unit($petId, $start, "a$slot") * count(self::DREAMS))];
            $events[] = [
                'at' => $moment,
                'until' => $moment + $config['dream_seconds'],
                'nightmare' => false,
                'art' => $art,
            ];
        }
        return $events;
    }

    /** Un cauchemar, parfois, dans la partie centrale d'un long sommeil. Retourne null s'il n'y en a pas. */
    private static function nightmareEvent(int $petId, int $start, int $end, array $config): ?array
    {
        $length = $end - $start;
        $longEnough = $length >= $config['nightmare_min_sleep'];
        if (!$longEnough || self::unit($petId, $start, 'n') >= $config['nightmare_chance']) {
            return null;
        }

        $moment = $start + (int) ($length * (0.3 + 0.45 * self::unit($petId, $start, 'nt')));
        $art = self::NIGHTMARES[(int) (self::unit($petId, $start, 'na') * count(self::NIGHTMARES))];
        return [
            'at' => $moment,
            'until' => $moment + $config['nightmare_seconds'],
            'nightmare' => true,
            'art' => $art,
        ];
    }

    /** Ce dont le navigateur a besoin : les événements qui ne sont pas encore finis (donc quelques-uns au plus). */
    public static function upcoming(int $petId, int $start, int $end, int $now, bool $nightmareDone): array
    {
        $upcoming = [];
        foreach (self::schedule($petId, $start, $end) as $event) {
            $isOver = $event['until'] < $now;
            $alreadyDispelled = $event['nightmare'] && $nightmareDone;   // déjà chassé pendant ce sommeil
            if ($isOver || $alreadyDispelled) {
                continue;
            }
            $upcoming[] = $event;
        }
        return $upcoming;
    }
}
