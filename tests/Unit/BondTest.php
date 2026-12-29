<?php
// The affection (Bond): five tiers, it never goes down.
use App\Services\Bond;
use App\Services\GameEngine;

/**
 * Given : Une affection d'un point sous le premier seuil.
 * When  : On calcule le palier.
 * Then  : Le palier est 0 (pas encore de lien).
 */
test('Tier_WhenJustUnderFirstThreshold_IsZero', function () {
    // Arrange : le premier seuil.
    $first = GameEngine::config()['bond']['tiers'][0]['at'];

    // Act : un point en dessous.
    $tier = Bond::tier($first - 1);

    // Assert : palier 0.
    $this->assertSame(0, $tier);
});

/**
 * Given : Une affection exactement au premier seuil.
 * When  : On calcule le palier.
 * Then  : Le palier est 1.
 */
test('Tier_WhenExactlyAtFirstThreshold_IsOne', function () {
    // Arrange : le premier seuil.
    $first = GameEngine::config()['bond']['tiers'][0]['at'];

    // Act : au seuil.
    $tier = Bond::tier($first);

    // Assert : palier 1.
    $this->assertSame(1, $tier);
});

/**
 * Given : Une affection immense, bien au-delà du dernier seuil.
 * When  : On calcule le palier.
 * Then  : Le palier reste 5, le plus haut.
 */
test('Tier_WhenFarBeyondLastThreshold_StaysAtFive', function () {
    // Arrange : une affection énorme.
    $affection = 1000000;

    // Act : calculer le palier.
    $tier = Bond::tier($affection);

    // Assert : palier 5.
    $this->assertSame(5, $tier);
});

/**
 * Given : Un compagnon très faible (santé 20).
 * When  : Le joueur le touche.
 * Then  : Il réagit « faible », sans tirage au sort.
 */
test('Reaction_WhenHealthVeryLow_IsWeak', function () {
    // Arrange : santé 20.
    $pet = aPet(['health' => 20.0]);

    // Act : sa réaction à un contact.
    $reaction = Bond::reaction($pet);

    // Assert : « weak ».
    $this->assertSame('weak', $reaction);
});

/** The share of « aloof » answers to a touch for a pet with these traits (20 000 draws). */
function aloofRate(array $traits): float
{
    $pet = aPet(['health' => 90.0, 'traits' => $traits]);
    return shareOf(20000, fn () => Bond::reaction($pet) === 'aloof');
}

/**
 * Given : Un compagnon très indépendant.
 * When  : Le joueur le touche (20 000 fois).
 * Then  : Il refuse souvent, sans dépasser le plafond prévu.
 */
test('Reaction_WhenVeryIndependent_RefusesOftenUnderTheCap', function () {
    // Arrange : le plafond prévu.
    $max = GameEngine::config()['bond']['aloof']['max'];

    // Act : la part de refus.
    $rate = aloofRate(['playful' => 0.5, 'curious' => 0.5, 'cuddly' => 0.5, 'calm' => 0.5, 'independent' => 8]);

    // Assert : plus d'un quart des contacts, au plus le plafond.
    $this->assertTrue($rate > 0.25 && $rate <= $max + 0.01, "refus : $rate");
});

/**
 * Given : Un compagnon très câlin.
 * When  : Le joueur le touche (20 000 fois).
 * Then  : Il refuse rarement, jamais sous le plancher prévu.
 */
test('Reaction_WhenVeryCuddly_RarelyRefuses', function () {
    // Arrange : le plancher prévu.
    $min = GameEngine::config()['bond']['aloof']['min'];

    // Act : la part de refus.
    $rate = aloofRate(['playful' => 0.5, 'curious' => 0.5, 'cuddly' => 8, 'calm' => 0.5, 'independent' => 0.5]);

    // Assert : moins de 6 %, au moins le plancher.
    $this->assertTrue($rate < 0.06 && $rate >= $min - 0.01, "refus : $rate");
});
