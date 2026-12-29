<?php
// Pest: the unit tests of the rules of the game (tests/Unit/), run with  docker compose exec -T app vendor/bin/pest
//
// Style of every test (the convention of the project):
//   /**
//    * Given : the data of the case.
//    * When  : the one action tested.
//    * Then  : the expected result.
//    */
//   test('Method_Case_ExpectedResult', function () {
//       // Arrange   // Act (one call)   // Assert (one check, the expected value first: assertSame($expected, $actual))
//   });
//
// The integration tests (HTTP and an isolated database) stay in tests/server/ (bash tests/server/run.sh).

use App\Models\Pet;

/** A pet as the database gives it: awake, alive, not ill, every need at 80 unless said otherwise. */
function aPet(array $with = []): Pet
{
    // un modèle Eloquent jamais enregistré : les règles du jeu travaillent sur le même objet que dans le jeu
    return new Pet(array_merge([
        'id' => 1, 'is_alive' => 1, 'species' => 'kitty', 'name' => 'Gigi',
        'hunger' => 80.0, 'happiness' => 80.0, 'energy' => 80.0, 'cleanliness' => 80.0, 'health' => 100.0,
        'activity' => null, 'activity_started_at' => null, 'activity_ends_at' => null, 'activity_auto' => 0, 'auto_sleep_after' => 0,
        'illness_kind' => null, 'illness_ends_at' => null, 'illness_last_end' => 0, 'illness_cared_at' => 0, 'turn_count' => 0, 'traits' => null,
    ], $with));
}

/** Runs $tries times a rule that draws lots; returns how often $hit says yes (a share between 0 and 1). */
function shareOf(int $tries, callable $hit): float
{
    $n = 0;
    for ($i = 0; $i < $tries; $i++) {
        if ($hit()) $n++;
    }
    return $n / $tries;
}
