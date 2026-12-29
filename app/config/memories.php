<?php

/**
 * MEMORIES (the journal of the pet)
 * ---------------------------------
 * Only real events become memories, once each (see app/services/Bond.php). {name} is replaced by the pet's name.
 *  - title / text : French text shown in the journal
 *  - icon         : Lucide icon
 */
return [
    'first_tap'       => ['icon' => 'eye',        'title' => 'Première rencontre',        'text' => "{name} t'a remarqué et t'a regardé."],
    'first_caress'    => ['icon' => 'hand-heart', 'title' => 'Première caresse',          'text' => "{name} s'est laissé caresser."],
    'first_play'      => ['icon' => 'circle-dot', 'title' => 'Première partie',           'text' => "Tu as joué avec {name} pour la première fois."],
    'first_full_sleep'=> ['icon' => 'moon',       'title' => 'Première nuit complète',    'text' => "{name} a dormi tout son soûl et s'est réveillé de lui-même."],
    'first_recovery'  => ['icon' => 'heart-pulse', 'title' => 'Bien remis',                'text' => "{name} a été patraque, tu l'as soigné : il va de nouveau très bien."],
    'first_toy'       => ['icon' => 'gamepad-2',  'title' => 'Premier jouet découvert',   'text' => "{name} s'est amusé tout seul avec un jouet."],
    'first_discovery' => ['icon' => 'compass',    'title' => 'Première découverte',       'text' => "{name} a fouiné dans un coin de la chambre."],
    'first_ask'       => ['icon' => 'heart',      'title' => 'Une caresse demandée',      'text' => "{name} est venu réclamer ton attention, et tu as répondu."],

    'first_toy_bought'  => ['icon' => 'gamepad-2', 'title' => 'Premier jouet acheté',        'text' => "Un nouveau jouet est arrivé dans la chambre de {name}."],
    'first_decor_bought'=> ['icon' => 'sparkles',  'title' => 'Première décoration achetée', 'text' => "La chambre de {name} va changer."],
    'first_decor_placed'=> ['icon' => 'sparkles',  'title' => 'Première décoration installée', 'text' => "La chambre de {name} a un nouveau décor."],
    // Memories that depend on an object ({item} is the name of the toy)
    'toy_*'      => ['icon' => 'gamepad-2', 'title' => 'Un nouveau jouet', 'text' => "{name} a joué avec {item} pour la première fois."],
    'favorite_*' => ['icon' => 'heart',     'title' => 'Un jouet préféré', 'text' => "{name} a un faible pour {item} : c'est son jouet préféré."],

    // Mini-games (each one is a real first time; "win" and "perfect" only if the game really was)
    'first_game_ball'   => ['icon' => 'circle-dot', 'title' => 'Première partie de balle',     'text' => "{name} a couru après la balle avec toi."],
    'first_game_memory' => ['icon' => 'sparkles',   'title' => 'Première partie de mémoire',   'text' => "{name} t'a regardé retrouver les paires."],
    'first_game_treats' => ['icon' => 'cake-slice', 'title' => 'Première pluie de friandises', 'text' => "Le panier de {name} s'est bien rempli."],
    'first_game_groom'  => ['icon' => 'bath',       'title' => 'Premier toilettage',           'text' => "{name} s'est laissé brosser, tout détendu."],
    'first_win'         => ['icon' => 'star',       'title' => 'Une belle victoire',           'text' => "Toi et {name} avez fait une superbe partie."],
    'first_perfect'     => ['icon' => 'star',       'title' => 'Une partie parfaite',          'text' => "Sans une seule faute : {name} était fier de toi."],

    // Habits (after several times, spread over time) and small discoveries of behavior
    'habit_play'   => ['icon' => 'gamepad-2', 'title' => 'Un joueur solitaire',        'text' => "{name} s'amuse souvent tout seul avec ses jouets."],
    'habit_window' => ['icon' => 'eye',       'title' => 'Une habitude à la fenêtre',   'text' => "{name} aime s'installer devant la fenêtre pour regarder dehors."],
    'habit_rest'   => ['icon' => 'moon',      'title' => 'Un coin tranquille',          'text' => "{name} aime se poser pour se reposer dans la chambre."],
    'habit_close'  => ['icon' => 'heart',     'title' => 'Toujours près de toi',        'text' => "{name} vient souvent se placer devant toi."],
    'first_decor_noticed' => ['icon' => 'sparkles', 'title' => 'Un nouveau décor remarqué', 'text' => "{name} est allé inspecter son nouveau décor."],
    'signature_kitty'  => ['icon' => 'sparkles', 'title' => 'Un geste de chat',      'text' => "{name} s'est tapi, puis a bondi sur son jouet."],
    'signature_blob'   => ['icon' => 'sparkles', 'title' => 'Un petit rebond',       'text' => "{name} a rebondi dans la chambre, tout joyeux."],
    'signature_sprout' => ['icon' => 'sparkles', 'title' => 'Face à la lumière',     'text' => "{name} a tourné ses feuilles vers la lumière de la fenêtre."],
    'signature_flame'  => ['icon' => 'sparkles', 'title' => 'Un pétillement',        'text' => "{name} a fait pétiller sa flamme."],
    'first_nightmare'  => ['icon' => 'moon', 'title' => 'Un mauvais rêve dissipé', 'text' => "{name} a fait un cauchemar, tu l'as chassé d'un geste et il s'est rendormi tranquille."],
    'signature_rabbit' => ['icon' => 'sparkles', 'title' => 'Un petit battement',    'text' => "{name} a frappé le sol de sa patte arrière, les oreilles bien droites."],

    'tier_1' => ['icon' => 'star', 'title' => 'Apprivoisé',   'text' => "{name} commence à te reconnaître."],
    'tier_2' => ['icon' => 'star', 'title' => 'Confiant',     'text' => "{name} se sent en confiance avec toi."],
    'tier_3' => ['icon' => 'star', 'title' => 'Attaché',      'text' => "{name} s'est attaché à toi."],
    'tier_4' => ['icon' => 'star', 'title' => 'Complice',     'text' => "Toi et {name}, vous vous comprenez sans un mot."],
    'tier_5' => ['icon' => 'star', 'title' => 'Inséparable',  'text' => "{name} et toi êtes inséparables."],

    'trait_playful'     => ['icon' => 'sparkles', 'title' => 'Un petit joueur',   'text' => "{name} adore jouer : il revient sans cesse vers ses jouets."],
    'trait_curious'     => ['icon' => 'sparkles', 'title' => 'Un curieux',        'text' => "{name} s'intéresse à tout ce qui l'entoure."],
    'trait_cuddly'      => ['icon' => 'sparkles', 'title' => 'Un câlin',          'text' => "{name} adore les caresses."],
    'trait_calm'        => ['icon' => 'sparkles', 'title' => 'Un tempérament calme', 'text' => "{name} aime le calme et les moments tranquilles."],
    'trait_independent' => ['icon' => 'sparkles', 'title' => 'Un indépendant',    'text' => "{name} aime faire les choses à son rythme."],
];
