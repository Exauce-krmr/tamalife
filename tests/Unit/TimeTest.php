<?php
// The needs in real time (GameEngine::advance): the pet lives even when the page is closed. The numbers come from app/config/game.php,
// read here, so a test states the RULE (« an hour costs its rate ») and not a copy of today's numbers.
use App\Services\GameEngine;

const HOUR = 3600;

/**
 * Given : Un compagnon éveillé à 80 de faim, le joueur présent (moins de 10 minutes entre deux regards).
 * When  : Cinq minutes passent.
 * Then  : Sa faim baisse de son taux horaire multiplié par 5/60.
 */
test('Advance_WhenPlayerPresentFiveMinutes_HungerDropsByItsRate', function () {
    // Arrange : le taux de la faim, un compagnon à 80.
    $rate = GameEngine::config()['time']['decay_per_hour']['hunger'];
    $pet = aPet(['hunger' => 80.0]);

    // Act : 5 minutes de jeu.
    $after = GameEngine::advance($pet, 0, 300)['pet'];

    // Assert : 80 moins le taux pour 5 minutes.
    $this->assertEqualsWithDelta(80 - $rate * 300 / HOUR, $after['hunger'], 0.001);
});

/**
 * Given : Un compagnon à 80 de faim, laissé seul trois jours.
 * When  : Le joueur revient.
 * Then  : Sa faim s'est arrêtée à son plancher d'absence (jamais en dessous).
 */
test('Advance_WhenPlayerAwayThreeDays_HungerStopsAtItsFloor', function () {
    // Arrange : le plancher de la faim pendant une absence.
    $floor = GameEngine::config()['time']['absence_floor']['hunger'];
    $pet = aPet(['hunger' => 80.0, 'energy' => 100.0]);

    // Act : trois jours d'absence.
    $after = GameEngine::advance($pet, 0, 3 * 24 * HOUR)['pet'];

    // Assert : la faim est au plancher.
    $this->assertEqualsWithDelta($floor, $after['hunger'], 0.001);
});

/**
 * Given : Un compagnon en bonne santé (100), laissé seul trois jours.
 * When  : Le joueur revient.
 * Then  : Sa santé n'a pas baissé : une absence ne le rend jamais malade.
 */
test('Advance_WhenPlayerAway_HealthNeverDrops', function () {
    // Arrange : santé pleine.
    $pet = aPet(['health' => 100.0]);

    // Act : trois jours d'absence.
    $after = GameEngine::advance($pet, 0, 3 * 24 * HOUR)['pet'];

    // Assert : santé toujours à 100.
    $this->assertEqualsWithDelta(100.0, $after['health'], 0.001);
});

/**
 * Given : Un compagnon endormi à 30 d'énergie, réveil prévu dans 8 heures.
 * When  : Une heure passe.
 * Then  : Son énergie a remonté de l'énergie gagnée par heure de sommeil.
 */
test('Advance_WhenAsleepOneHour_EnergyRisesByItsRate', function () {
    // Arrange : un sommeil commencé maintenant.
    $gain = GameEngine::config()['sleep']['energy_per_hour'];
    $pet = aPet(['energy' => 30.0, 'activity' => 'sleep', 'activity_started_at' => 0, 'activity_ends_at' => 8 * HOUR]);

    // Act : une heure de sommeil (le joueur présent).
    $after = GameEngine::advance($pet, 0, 600)['pet'];
    $after = GameEngine::advance($after, 600, HOUR)['pet'];

    // Assert : 30 plus le gain d'une heure.
    $this->assertEqualsWithDelta(30 + $gain, $after['energy'], 0.001);
});

/**
 * Given : Un compagnon éveillé dont l'énergie est sous le seuil d'épuisement.
 * When  : Le temps passe un peu.
 * Then  : Il s'endort tout seul (un événement « sleep_start » automatique).
 */
test('Advance_WhenEnergyUnderExhaustion_FallsAsleepByItself', function () {
    // Arrange : énergie sous le seuil.
    $below = GameEngine::config()['sleep']['auto_below'];
    $pet = aPet(['energy' => $below - 1.0]);

    // Act : dix minutes.
    $events = GameEngine::advance($pet, 0, 600)['events'];

    // Assert : le premier événement est un endormissement automatique.
    $this->assertSame(['sleep_start', true], [$events[0]['type'] ?? null, $events[0]['auto'] ?? null]);
});

/**
 * Given : Un compagnon dont la faim vaut 1.
 * When  : Le joueur reste présent une heure.
 * Then  : Sa faim ne descend jamais sous 0.
 */
test('Advance_WhenHungerAtOne_NeverGoesUnderZero', function () {
    // Arrange : faim presque nulle.
    $pet = aPet(['hunger' => 1.0]);

    // Act : une heure de présence, regardée toutes les 10 minutes (comme la page ouverte) : 3 points de faim à perdre.
    $after = $pet;
    for ($t = 0; $t < HOUR; $t += 600) {
        $after = GameEngine::advance($after, $t, $t + 600)['pet'];
    }

    // Assert : 0, pas un nombre négatif.
    $this->assertEqualsWithDelta(0.0, $after['hunger'], 0.001);
});
