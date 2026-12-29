<?php
// The cares (feed, play, clean): their effects on the needs (GameEngine::applyEffects) and the reasons to refuse them
// (GameEngine::refusalOf). The numbers come from the catalogue in MariaDB (App\Services\Catalog) and app/config/game.php, read here.
use App\Services\GameEngine;

/**
 * Given : Un compagnon à 40 de faim et une pomme (qui donne de la faim, d'après le catalogue).
 * When  : On applique les effets de la pomme.
 * Then  : Sa faim monte exactement de l'effet de la pomme.
 */
test('ApplyEffects_WhenApple_RaisesHungerByItsEffect', function () {
    // Arrange : la pomme du catalogue, un compagnon à 40.
    $apple = GameEngine::items()['apple']['effects'];
    $pet = aPet(['hunger' => 40.0]);

    // Act : manger la pomme.
    $after = GameEngine::applyEffects($pet, $apple);

    // Assert : 40 plus l'effet.
    $this->assertEqualsWithDelta(40 + $apple['hunger'], $after['hunger'], 0.001);
});

/**
 * Given : Un compagnon à 95 de faim.
 * When  : On lui donne 20 points de faim.
 * Then  : Sa faim s'arrête à 100.
 */
test('ApplyEffects_WhenOverflowing_StopsAt100', function () {
    // Arrange : faim 95.
    $pet = aPet(['hunger' => 95.0]);

    // Act : +20.
    $after = GameEngine::applyEffects($pet, ['hunger' => 20]);

    // Assert : 100.
    $this->assertEqualsWithDelta(100.0, $after['hunger'], 0.001);
});

/**
 * Given : Un compagnon à 3 de propreté et un burger qui salit (-5).
 * When  : On applique les effets.
 * Then  : Sa propreté s'arrête à 0, jamais en négatif.
 */
test('ApplyEffects_WhenGoingUnderZero_StopsAt0', function () {
    // Arrange : propreté 3.
    $pet = aPet(['cleanliness' => 3.0]);

    // Act : -5.
    $after = GameEngine::applyEffects($pet, ['cleanliness' => -5]);

    // Assert : 0.
    $this->assertEqualsWithDelta(0.0, $after['cleanliness'], 0.001);
});

/**
 * Given : Un compagnon rassasié, juste au seuil de refus du repas.
 * When  : On veut le nourrir.
 * Then  : C'est refusé : il n'a plus faim.
 */
test('RefusalOf_WhenFeedingAtTheFullThreshold_SaysNotHungry', function () {
    // Arrange : la faim au seuil de refus.
    $full = GameEngine::config()['actions']['feed']['refuse_above']['hunger'];
    $pet = aPet(['hunger' => (float) $full]);

    // Act : la raison du refus.
    $why = GameEngine::refusalOf($pet, 'feed');

    // Assert : « n'a plus faim ».
    $this->assertSame("Gigi n'a plus faim.", $why);
});

/**
 * Given : Un compagnon qui a faim (40).
 * When  : On veut le nourrir.
 * Then  : Aucun refus.
 */
test('RefusalOf_WhenFeedingAHungryPet_IsNull', function () {
    // Arrange : faim 40.
    $pet = aPet(['hunger' => 40.0]);

    // Act : la raison du refus.
    $why = GameEngine::refusalOf($pet, 'feed');

    // Assert : aucune.
    $this->assertSame(null, $why);
});

/**
 * Given : Un compagnon endormi qui a faim.
 * When  : On veut le nourrir.
 * Then  : C'est refusé : il faut d'abord le réveiller.
 */
test('RefusalOf_WhenAsleep_SaysWakeItFirst', function () {
    // Arrange : endormi, faim 20.
    $pet = aPet(['hunger' => 20.0, 'activity' => 'sleep']);

    // Act : la raison du refus.
    $why = GameEngine::refusalOf($pet, 'feed');

    // Assert : le réveiller d'abord.
    $this->assertSame("Gigi dort. Réveille-le d'abord.", $why);
});

/**
 * Given : Un compagnon malade, qui s'ennuie.
 * When  : On veut jouer avec lui.
 * Then  : C'est refusé : la maladie passe avant l'envie de jouer.
 */
test('RefusalOf_WhenPlayingWithAnIllPet_SaysIll', function () {
    // Arrange : malade, bonheur 20.
    $pet = aPet(['happiness' => 20.0, 'illness_kind' => 'cold']);

    // Act : la raison du refus.
    $why = GameEngine::refusalOf($pet, 'play');

    // Assert : patraque.
    $this->assertSame("Gigi est patraque : pas de jeu aujourd'hui. Un soin, et du repos.", $why);
});

/**
 * Given : Un compagnon qui s'ennuie mais dont l'énergie est sous le minimum pour jouer.
 * When  : On veut jouer avec lui.
 * Then  : C'est refusé : il est trop fatigué.
 */
test('RefusalOf_WhenPlayingWithoutEnergy_SaysTooTired', function () {
    // Arrange : énergie sous le minimum.
    $min = GameEngine::config()['actions']['play']['requires']['energy'];
    $pet = aPet(['happiness' => 20.0, 'energy' => $min - 1.0]);

    // Act : la raison du refus.
    $why = GameEngine::refusalOf($pet, 'play');

    // Assert : trop fatigué.
    $this->assertSame('Gigi est trop fatigué pour jouer. Laisse-le dormir !', $why);
});
