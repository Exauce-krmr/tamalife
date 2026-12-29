<?php
// The illnesses (App\Services\Illness): rare, never while the player is away, cured faster by the right care.
use App\Services\GameException;
use App\Models\Pet;
use App\Services\Illness;

const NOW = 1_800_000_000;
const ADOPTED = NOW - 3 * 86400;

/** A very dirty pet, adopted three days ago, in good health otherwise: the case where an illness may start. */
function aDirtyPet(array $with = []): Pet
{
    return aPet(array_merge(['cleanliness' => 10.0, 'health' => 90.0, 'activity' => 'none'], $with));
}

/** How often an illness starts for this pet (a share of 4000 draws). */
function illnessRate(Pet $pet, bool $present, int $adopted = ADOPTED, int $tries = 4000): float
{
    return shareOf($tries, function () use ($pet, $present, $adopted) { $p = clone $pet; return (bool) Illness::maybeStart($p, NOW, $present, $adopted); });
}

/** A pet that has just fallen ill (drawn until it happens). */
function anIllPet(): Pet
{
    do { $p = aDirtyPet(); Illness::maybeStart($p, NOW, true, ADOPTED); } while (!$p['illness_kind']);
    return $p;
}

/**
 * Given : Un compagnon très sale, le joueur absent.
 * When  : Le temps passe (4000 tirages).
 * Then  : Il ne tombe jamais malade : une absence ne punit pas.
 */
test('MaybeStart_WhenPlayerAway_NeverIll', function () {
    // Arrange : sale, joueur absent.
    $pet = aDirtyPet();

    // Act : la part de maladies.
    $rate = illnessRate($pet, false);

    // Assert : jamais.
    $this->assertSame(0.0, $rate);
});

/**
 * Given : Un compagnon propre (80), le joueur présent.
 * When  : Le temps passe.
 * Then  : Il ne tombe jamais malade.
 */
test('MaybeStart_WhenPetInGoodState_NeverIll', function () {
    // Arrange : propre.
    $pet = aDirtyPet(['cleanliness' => 80.0]);

    // Act : la part de maladies.
    $rate = illnessRate($pet, true);

    // Assert : jamais.
    $this->assertSame(0.0, $rate);
});

/**
 * Given : Un compagnon sale adopté il y a une heure.
 * When  : Le temps passe.
 * Then  : Il ne tombe pas malade les premiers jours.
 */
test('MaybeStart_WhenAdoptedOneHourAgo_NeverIll', function () {
    // Arrange : adopté il y a une heure.
    $pet = aDirtyPet();

    // Act : la part de maladies.
    $rate = illnessRate($pet, true, NOW - 3600);

    // Assert : jamais.
    $this->assertSame(0.0, $rate);
});

/**
 * Given : Un compagnon sale, guéri il y a une heure.
 * When  : Le temps passe.
 * Then  : Pas de nouvelle maladie moins d'un jour après la précédente.
 */
test('MaybeStart_WhenIllLessThanADayAgo_NeverIll', function () {
    // Arrange : dernière maladie finie il y a une heure.
    $pet = aDirtyPet(['illness_last_end' => NOW - 3600]);

    // Act : la part de maladies.
    $rate = illnessRate($pet, true);

    // Assert : jamais.
    $this->assertSame(0.0, $rate);
});

/**
 * Given : Un compagnon sale qui dort.
 * When  : Le temps passe.
 * Then  : Il ne tombe pas malade en dormant.
 */
test('MaybeStart_WhenAsleep_NeverIll', function () {
    // Arrange : endormi.
    $pet = aDirtyPet(['activity' => 'sleep']);

    // Act : la part de maladies.
    $rate = illnessRate($pet, true);

    // Assert : jamais.
    $this->assertSame(0.0, $rate);
});

/**
 * Given : Un compagnon très sale, le joueur présent.
 * When  : Le temps passe (20 000 tirages).
 * Then  : Il tombe malade rarement, à la chance prévue (à 1,2 point près).
 */
test('MaybeStart_WhenPresentAndVeryDirty_IsRareAtTheSetChance', function () {
    // Arrange : la chance prévue.
    $chance = Illness::config()['chance'];

    // Act : la part de maladies.
    $rate = illnessRate(aDirtyPet(), true, ADOPTED, 20000);

    // Assert : proche de la chance prévue.
    $this->assertEqualsWithDelta($chance, $rate, 0.012);
});

/**
 * Given : Un compagnon sale qui vient de tomber malade.
 * When  : On regarde la fin prévue de sa maladie.
 * Then  : Elle dure exactement la durée prévue.
 */
test('MaybeStart_WhenIll_LastsThePlannedTime', function () {
    // Arrange : la durée prévue.
    $duration = Illness::config()['duration'];

    // Act : tomber malade.
    $pet = anIllPet();

    // Assert : fin = maintenant + durée.
    $this->assertSame(NOW + $duration, $pet['illness_ends_at']);
});

/**
 * Given : Un compagnon qui vient de tomber malade.
 * When  : On mesure la gravité.
 * Then  : Elle vaut 1 (le plus fort).
 */
test('Severity_WhenJustIll_IsOne', function () {
    // Arrange : malade à l'instant.
    $pet = anIllPet();

    // Act : la gravité.
    $severity = Illness::severity($pet, NOW);

    // Assert : 1.
    $this->assertSame(1.0, $severity);
});

/**
 * Given : Un compagnon malade et le soin qui convient à sa maladie.
 * When  : On le soigne 10 secondes après le début.
 * Then  : Il ne reste que la part prévue de la maladie.
 */
test('Care_WhenRightCare_LeavesTheSetShareOfTheTime', function () {
    // Arrange : le bon soin.
    $cfg = Illness::config(); $pet = anIllPet(); $right = $cfg['kinds'][$pet['illness_kind']];

    // Act : soigner.
    Illness::care($pet, $right, NOW + 10);

    // Assert : la part prévue du temps restant (à une seconde près).
    $this->assertEqualsWithDelta(($cfg['duration'] - 10) * $cfg['right'], $pet['illness_ends_at'] - (NOW + 10), 1);
});

/**
 * Given : Deux compagnons malades de la même façon.
 * When  : L'un reçoit le bon soin, l'autre un autre soin.
 * Then  : L'autre soin aide moins : sa maladie dure plus longtemps.
 */
test('Care_WhenAnotherCare_HelpsLess', function () {
    // Arrange : deux copies du même malade.
    $cfg = Illness::config(); $pet = anIllPet(); $right = $cfg['kinds'][$pet['illness_kind']];
    $other = array_values(array_diff(array_values($cfg['kinds']), [$right]))[0];
    $good = clone $pet; $less = clone $pet;

    // Act : les deux soins.
    Illness::care($good, $right, NOW + 10); Illness::care($less, $other, NOW + 10);

    // Assert : l'autre soin laisse plus de temps.
    $this->assertTrue($less['illness_ends_at'] > $good['illness_ends_at']);
});

/**
 * Given : Un compagnon malade à 90 de santé.
 * When  : On le soigne.
 * Then  : Sa santé gagne le petit bonus prévu.
 */
test('Care_WhenGiven_AddsALittleHealth', function () {
    // Arrange : le bonus prévu.
    $cfg = Illness::config(); $pet = anIllPet();

    // Act : soigner.
    Illness::care($pet, $cfg['kinds'][$pet['illness_kind']], NOW + 10);

    // Assert : 90 plus le bonus (au plus 100).
    $this->assertSame(min(100.0, 90.0 + $cfg['health_gain']), $pet['health']);
});

/**
 * Given : Un compagnon soigné il y a 10 secondes.
 * When  : On le soigne de nouveau.
 * Then  : C'est refusé : deux soins trop rapprochés.
 */
test('Care_WhenTwoCaresTooClose_IsRefused', function () {
    // Arrange : un premier soin.
    $cfg = Illness::config(); $pet = anIllPet(); $right = $cfg['kinds'][$pet['illness_kind']];
    Illness::care($pet, $right, NOW + 10);

    // Act + Assert : le second soin lève une erreur du jeu.
    expect(fn () => Illness::care($pet, $right, NOW + 20))->toThrow(GameException::class);
});

/**
 * Given : Un compagnon presque guéri (30 secondes restantes).
 * When  : On le soigne.
 * Then  : La guérison n'est jamais instantanée : il reste au moins le minimum prévu.
 */
test('Care_WhenAlmostCured_NeverInstant', function () {
    // Arrange : 30 secondes restantes.
    $cfg = Illness::config(); $pet = anIllPet();
    $pet['illness_ends_at'] = NOW + 130; $pet['illness_cared_at'] = 0;

    // Act : soigner.
    Illness::care($pet, $cfg['kinds'][$pet['illness_kind']], NOW + 100);

    // Assert : au moins le minimum.
    $this->assertTrue($pet['illness_ends_at'] - (NOW + 100) >= $cfg['min_left']);
});

/**
 * Given : Un compagnon en bonne santé.
 * When  : On veut le soigner.
 * Then  : C'est refusé.
 */
test('Care_WhenPetIsHealthy_IsRefused', function () {
    // Arrange : en bonne santé, un soin quelconque.
    $pet = aDirtyPet(); $care = array_values(Illness::config()['kinds'])[0];

    // Act + Assert : refusé.
    expect(fn () => Illness::care($pet, $care, NOW))->toThrow(GameException::class);
});

/**
 * Given : Un compagnon malade qui dort.
 * When  : On veut le soigner.
 * Then  : C'est refusé (on ne réveille pas pour soigner).
 */
test('Care_WhenAsleep_IsRefused', function () {
    // Arrange : malade et endormi.
    $pet = anIllPet(); $pet['activity'] = 'sleep'; $care = Illness::config()['kinds'][$pet['illness_kind']];

    // Act + Assert : refusé.
    expect(fn () => Illness::care($pet, $care, NOW + 10))->toThrow(GameException::class);
});

/**
 * Given : Un compagnon malade.
 * When  : On veut lui donner un soin qui n'existe pas.
 * Then  : C'est refusé.
 */
test('Care_WhenUnknownCare_IsRefused', function () {
    // Arrange : malade.
    $pet = anIllPet();

    // Act + Assert : « poison » n'est pas un soin.
    expect(fn () => Illness::care($pet, 'poison', NOW + 10))->toThrow(GameException::class);
});
