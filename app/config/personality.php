<?php

/**
 * HOW THE JOURNAL DESCRIBES THE CHARACTER OF A PET (French text, shown only for what the player discovered)
 * ---------------------------------------------------------------------------------------------------------
 * The five traits are discovered one after the other, by playing together (see Bond::discovered). Each one has a
 * short, kind description: no score, no ranking, no trait is better than another.
 * Habits are discovered when the pet did something by itself several times, on different occasions.
 * {name} is replaced by the name of the pet.
 */
return [
    'traits' => [
        'playful'     => ['name' => 'Joueur',      'text' => "{name} adore jouer. Il s'intéresse beaucoup à ses jouets et propose volontiers une partie."],
        'curious'     => ['name' => 'Curieux',     'text' => "{name} veut tout explorer. Il fouine, observe les nouveautés et va voir ce qui change dans la chambre."],
        'cuddly'      => ['name' => 'Câlin',       'text' => "{name} aime la compagnie. Il vient volontiers près de toi et savoure les caresses."],
        'calm'        => ['name' => 'Calme',       'text' => "{name} aime la tranquillité. Il se repose souvent et bouge tout en douceur."],
        'independent' => ['name' => 'Indépendant', 'text' => "{name} aime faire les choses à son rythme. Il joue seul et réclame rarement ton attention."],
    ],
    // memory key => short description of the habit
    'habits' => [
        'habit_play'   => "Il joue souvent tout seul avec ses jouets.",
        'habit_window' => "Il aime regarder par la fenêtre.",
        'habit_rest'   => "Il se pose volontiers pour se reposer.",
        'habit_close'  => "Il vient souvent se placer devant toi.",
    ],
];
