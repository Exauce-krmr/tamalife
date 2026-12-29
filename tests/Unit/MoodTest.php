<?php
// The mood shown on screen (GameEngine::mood): it is checked in an order of priority, with the rounded values the player sees.
use App\Services\GameEngine;

/**
 * Given : Un compagnon dont tous les besoins sont bons, mais qui n'est plus en vie.
 * When  : On demande son humeur.
 * Then  : Son humeur est « dead », avant toute autre règle.
 */
test('Mood_WhenPetIsNotAlive_IsDead', function () {
    // Arrange : un compagnon mort, aux besoins pleins.
    $pet = aPet(['is_alive' => 0, 'hunger' => 100.0]);

    // Act : lire son humeur.
    $mood = GameEngine::mood($pet, 0);

    // Assert : l'humeur est « dead ».
    $this->assertSame('dead', $mood);
});

/**
 * Given : Un compagnon dont la santé est à 20 (sous 30).
 * When  : On demande son humeur.
 * Then  : Il est malade, même s'il a faim.
 */
test('Mood_WhenHealthUnder30_IsSickBeforeHungry', function () {
    // Arrange : santé basse et faim basse en même temps.
    $pet = aPet(['health' => 20.0, 'hunger' => 10.0]);

    // Act : lire son humeur.
    $mood = GameEngine::mood($pet, 0);

    // Assert : la santé passe avant la faim.
    $this->assertSame('sick', $mood);
});

/**
 * Given : Un compagnon qui a faim (20) et qui est sale (10).
 * When  : On demande son humeur.
 * Then  : La faim passe avant la saleté : il a faim.
 */
test('Mood_WhenHungryAndDirty_IsHungry', function () {
    // Arrange : deux besoins sous 30.
    $pet = aPet(['hunger' => 20.0, 'cleanliness' => 10.0]);

    // Act : lire son humeur.
    $mood = GameEngine::mood($pet, 0);

    // Assert : la faim est prioritaire.
    $this->assertSame('hungry', $mood);
});

/**
 * Given : Un compagnon à 29,6 de faim, que le joueur voit arrondi à 30.
 * When  : On demande son humeur.
 * Then  : Il n'est pas affamé (l'humeur suit la valeur affichée) : il est neutre.
 */
test('Mood_WhenHungerRoundsUpTo30_IsNotHungry', function () {
    // Arrange : une faim juste sous le seuil, mais affichée à 30.
    $pet = aPet(['hunger' => 29.6]);

    // Act : lire son humeur.
    $mood = GameEngine::mood($pet, 0);

    // Assert : « neutral », pas « hungry ».
    $this->assertSame('neutral', $mood);
});

/**
 * Given : Un compagnon heureux (75) et rassasié (60), sans autre besoin.
 * When  : On demande son humeur.
 * Then  : Il est content.
 */
test('Mood_WhenHappyAndFed_IsHappy', function () {
    // Arrange : bonheur 75, faim 60.
    $pet = aPet(['happiness' => 75.0, 'hunger' => 60.0]);

    // Act : lire son humeur.
    $mood = GameEngine::mood($pet, 0);

    // Assert : « happy ».
    $this->assertSame('happy', $mood);
});

/**
 * Given : Un compagnon au bonheur moyen (50), sans besoin urgent.
 * When  : On demande son humeur.
 * Then  : Il est neutre.
 */
test('Mood_WhenNothingStandsOut_IsNeutral', function () {
    // Arrange : bonheur 50.
    $pet = aPet(['happiness' => 50.0]);

    // Act : lire son humeur.
    $mood = GameEngine::mood($pet, 0);

    // Assert : « neutral ».
    $this->assertSame('neutral', $mood);
});
