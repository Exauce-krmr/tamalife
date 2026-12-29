<?php

/**
 * GAME RULES (data stored in PHP)
 * -------------------------------
 * Everything that balances the game is here: to change the difficulty, edit these numbers.
 * No controller code needs to change.
 *
 * TamaLife lives in REAL TIME. The server computes what happened since the last time it looked at the pet
 * (see GameEngine::advance). The 5 stats go from 0 to 100:
 *  - hunger      : 100 = full belly, 0 = starving
 *  - happiness
 *  - energy      : goes down while awake, comes back while sleeping
 *  - cleanliness
 *  - health      : at 0 the pet dies (very rare, see "health" below)
 */
return [

    // Stats of a newly adopted pet
    'start_stats' => [
        'hunger' => 80, 'happiness' => 80, 'energy' => 80,
        'cleanliness' => 80, 'health' => 100,
    ],

    // Coins and items given at registration
    'start_coins' => 30,
    'start_items' => ['apple' => 3, 'soap' => 1],

    // ------------------------------------------------------------------
    // Time
    // ------------------------------------------------------------------
    'time' => [
        // The time that passed is simulated in small steps (a long absence is not computed in one jump,
        // so that sleeping, waking up and thresholds happen at the right moment).
        'step_seconds' => 600,

        // If the server last saw the pet less than this long ago, the player is considered PRESENT
        // (the open page asks for the state every minute). Longer = the player was AWAY.
        'presence_gap_seconds' => 600,

        // Safety: never simulate more than this. Beyond it the pet is simply at its floors anyway.
        'max_simulated_seconds' => 30 * 86400,

        // Points lost per hour while awake. About 17 hours (hunger) to 33 hours (happiness) of absence
        // are needed to get from 80 to the floor: it takes more than a day to get a really needy pet.
        'decay_per_hour' => [
            'hunger' => 3, 'happiness' => 1.5, 'cleanliness' => 2, 'energy' => 2.5,
        ],

        // While the player is AWAY, hunger, happiness and cleanliness never go below these values:
        // coming back after days, the pet needs care but is never in a catastrophic state.
        // (They are above the "critical" level of the health, so being away never hurts health.)
        'absence_floor' => ['hunger' => 15, 'happiness' => 25, 'cleanliness' => 20],

        // Health: it is NOT reduced by an absence. It only goes down while the player is PRESENT and a need
        // is critical (below "critical_below"), slowly. It goes up when every need is good.
        // The pet dies only if the page stays open for days with a need at nearly 0.
        'health' => [
            'critical_below' => 10,
            'loss_per_hour_per_need' => 1.0,
            'gain_per_hour' => 2.0,
            'good_level' => 50,
        ],
    ],

    // ------------------------------------------------------------------
    // Sleep (a real activity that lasts)
    // ------------------------------------------------------------------
    'sleep' => [
        'energy_per_hour' => 14,       // energy won back per hour of sleep
        'min_hours' => 0.75,           // shortest planned sleep
        'max_hours' => 8,              // longest planned sleep (from a very low energy: ~6 h)
        // While asleep the needs decay slower (1 = normal speed, 0 = no change)
        'decay_factor' => ['hunger' => 0.5, 'happiness' => 0, 'cleanliness' => 0.3],
        'auto_below' => 10,            // an awake pet with this energy or less falls asleep by itself
        'refuse_above' => 90,          // not tired enough to be put to bed
        // Small gift for a COMPLETE sleep (not for a sleep cut short). Never required.
        'complete_bonus' => ['happiness' => 5, 'health' => 5],
        'complete_coins' => 3,
        // After the player woke the pet up, it does not fall asleep by itself again before this delay
        'wake_protect_seconds' => 1800,
    ],

    // ------------------------------------------------------------------
    // Dreams and nightmares while the pet sleeps (app/services/Dreams.php). Purely visual, and RARE: an event is shown
    // only if the player happens to be looking, nothing is sent and nothing is expected when the player is away.
    //  - first_after / min_gap : seconds after the start of the sleep for the first one, and between two events
    //  - chance               : probability that a free slot holds a dream
    //  - nightmare_chance     : probability that a sleep (of at least nightmare_min_sleep seconds) has ONE nightmare
    //  - dream_seconds / nightmare_seconds : how long the bubble stays (a nightmare fades by itself, no penalty)
    //  - bonus                : given ONLY when the sleep in which the player dispelled a nightmare ends complete (once per sleep)
    // ------------------------------------------------------------------
    'dreams' => [
        'first_after' => 600, 'min_gap' => 1500, 'chance' => 0.55,
        'nightmare_chance' => 0.3, 'nightmare_min_sleep' => 3600,
        'dream_seconds' => 16, 'nightmare_seconds' => 150,
        'bonus' => ['energy' => 3, 'happiness' => 4],
    ],

    // ------------------------------------------------------------------
    // A rare, gentle illness (app/services/Illness.php). It never kills (it does not touch the needs or the health rates), it never
    // starts during an absence, and the player's care brings the end closer. Only the SERVER decides when it starts and ends.
    //  - kinds       : the symptom shown by the pet and the care that suits it best
    //  - chance      : probability, at one care action of a PRESENT player, that a pet in a bad state falls ill
    //  - bad_state   : "in a bad state" = very dirty or very tired (so the cause is visible and can be prevented)
    //  - min_age / cooldown : never in the first hours after the adoption, never twice in a day
    //  - duration    : planned length without any care (seconds); sleep makes it pass twice as fast; it also passes while the player is away
    //  - care_gap    : minimum delay between two cares (and the protection against a double use)
    //  - right / other : what is left of the remaining time after a suitable care / another care; min_left : never instant
    //  - health_gain : small health bonus per care
    // ------------------------------------------------------------------
    'illness' => [
        'kinds' => ['cold' => 'tisane', 'chill' => 'compress', 'weary' => 'syrup'],
        'chance' => 0.06, 'bad_state' => ['cleanliness' => 35, 'energy' => 25],
        'min_age' => 6 * 3600, 'cooldown' => 24 * 3600,
        'duration' => 3 * 3600, 'care_gap' => 90,
        'right' => 0.3, 'other' => 0.7, 'min_left' => 120, 'health_gain' => 4,
    ],

    // ------------------------------------------------------------------
    // Coins. Care gives a few coins ONLY when the pet needed it, and the total is limited per day,
    // so repeating the same action never gives endless coins.
    // ------------------------------------------------------------------
    'rewards' => [
        'daily_cap' => 40,             // maximum coins earned by care in 24 hours
    ],

    // The care actions (instant, free, no turns).
    //  - effects      : base effect of the action
    //  - type         : category of item that can be used with the action
    //  - coins        : coins earned, if the stat in "reward_below" is under that value
    //  - refuse_above : the pet refuses when this stat is already at least this high
    //  - requires     : minimum stat value needed to do the action
    // The sleep (type "bed") has its own block above: it starts a long activity instead of an instant effect.
    'actions' => [
        'feed'  => [
            'label' => 'Nourrir', 'type' => 'food',
            'effects' => ['hunger' => 15, 'cleanliness' => -3],
            'coins' => 2, 'reward_below' => ['hunger' => 70],
            'refuse_above' => ['hunger' => 90], 'requires' => [],
        ],
        'play'  => [
            'label' => 'Jouer', 'type' => 'toy',
            'effects' => ['happiness' => 15, 'energy' => -12, 'hunger' => -4, 'cleanliness' => -4],
            'coins' => 3, 'reward_below' => ['happiness' => 85],
            'refuse_above' => ['happiness' => 95], 'requires' => ['energy' => 12],
        ],
        'clean' => [
            'label' => 'Nettoyer', 'type' => 'soap',
            'effects' => ['cleanliness' => 35, 'happiness' => -2],
            'coins' => 2, 'reward_below' => ['cleanliness' => 70],
            'refuse_above' => ['cleanliness' => 90], 'requires' => [],
        ],
        'sleep' => [
            'label' => 'Dormir', 'type' => 'bed',
        ],
    ],

    // ------------------------------------------------------------------
    // Relationship with the pet (see app/services/Bond.php)
    // ------------------------------------------------------------------
    'bond' => [
        // Affection (long-term bond, in points). It never goes down, also not during an absence.
        // Five tiers: each one unlocks a more affectionate behavior in the room (resources/js/pet/behaviour/reactions.js).
        'tiers' => [
            ['at' => 20,  'name' => 'Apprivoisé'],
            ['at' => 60,  'name' => 'Confiant'],
            ['at' => 120, 'name' => 'Attaché'],
            ['at' => 200, 'name' => 'Complice'],
            ['at' => 300, 'name' => 'Inséparable'],
        ],

        // At most this many points per 24 hours, all gestures together: the relationship is built over days.
        'daily_cap' => 40,

        // Each gesture gives less and less when it is repeated:
        //  - steps   : points of the 1st, 2nd, 3rd... gesture inside the window (0 after the last step)
        //  - window  : seconds during which the gestures are counted
        //  - min_gap : a gesture closer than this to the previous rewarded one counts for nothing
        //  - trait_only : no affection, it only lets the personality move (autonomous behaviors)
        'gains' => [
            'tap'       => ['steps' => [1, 1],              'window' => 3600,  'min_gap' => 20],
            'caress'    => ['steps' => [3, 3, 2, 2, 1, 1],  'window' => 3600,  'min_gap' => 8],
            'answered'  => ['steps' => [2],                 'window' => 21600, 'min_gap' => 60],   // caress after the pet asked for attention
            'object'    => ['steps' => [1, 1],              'window' => 3600,  'min_gap' => 15],
            'feed'      => ['steps' => [1, 1],              'window' => 3600,  'min_gap' => 0],
            'clean'     => ['steps' => [2, 1],              'window' => 3600,  'min_gap' => 0],
            'play'      => ['steps' => [2, 2, 1],           'window' => 3600,  'min_gap' => 0],
            'sleep'     => ['steps' => [2],                 'window' => 43200, 'min_gap' => 0],    // a complete sleep
            'reunion'   => ['steps' => [2],                 'window' => 43200, 'min_gap' => 0],    // back after a long absence
            'minigame'  => ['steps' => [2, 2, 1, 1],        'window' => 21600, 'min_gap' => 120],  // a good mini-game with the pet
            '~toy'      => ['steps' => [1, 1, 1],           'window' => 21600, 'min_gap' => 0, 'trait_only' => true],
            '~discover' => ['steps' => [1, 1, 1],           'window' => 21600, 'min_gap' => 0, 'trait_only' => true],
            '~window'   => ['steps' => [1, 1],              'window' => 21600, 'min_gap' => 0, 'trait_only' => true],
            '~rest'     => ['steps' => [1, 1],              'window' => 21600, 'min_gap' => 0, 'trait_only' => true],
            '~approach' => ['steps' => [1, 1],              'window' => 21600, 'min_gap' => 0, 'trait_only' => true],
            '~decor'    => ['steps' => [1, 1],              'window' => 21600, 'min_gap' => 0, 'trait_only' => true],
            '~aloof'    => ['steps' => [1, 1, 1, 1],        'window' => 21600, 'min_gap' => 0, 'trait_only' => true],
            '~alone'    => ['steps' => [1],                 'window' => 86400, 'min_gap' => 0, 'trait_only' => true],
        ],

        // Things the pet does by itself that become habits: after "times" occurrences, at least "gap" seconds apart,
        // the habit is written in the journal (memory "habit_<name>"). A few times, spread over time: not a counter to fill.
        'habits' => [
            'play'   => ['times' => 6, 'gap' => 1800],
            'window' => ['times' => 6, 'gap' => 1800],
            'rest'   => ['times' => 6, 'gap' => 1800],
            'close'  => ['times' => 6, 'gap' => 1800],
        ],
        // The signature gesture of each species (it is rare, and the first time is a memory).
        'signatures' => ['kitty' => 'pounce', 'blob' => 'bounce', 'sprout' => 'light', 'flame' => 'crackle', 'rabbit' => 'thump'],

        'reunion_after' => 4 * 3600,          // an absence at least this long gives a "reunion" gain
        'welcome_back_after' => 1800,         // an absence at least this long: the pet greets the player

        // The pet comes to ask for attention when nobody touched it for a while (shorter if it is cuddly,
        // longer if it is independent). The page shows it at most twice and never insists.
        'attention' => ['after_hours' => 4, 'min_hours' => 1.5, 'min_needs' => 40],

        // Chance that the pet does not feel like being touched: base + share of independence - share of cuddliness
        'aloof' => ['base' => 0.08, 'independent' => 0.35, 'cuddly' => 0.1, 'min' => 0.02, 'max' => 0.5],

        // Personality: scores that grow with what the player does. Nothing is chosen at adoption: each
        // species starts with a slight leaning, and a trait is only DISCOVERED (shown in the journal)
        // once its score reaches "discover_at".
        'traits' => [
            'list' => ['playful', 'curious', 'cuddly', 'calm', 'independent'],
            'discover_at' => 10,
            'base' => 0.5,
            'species' => [
                'kitty'  => ['playful' => 3,   'independent' => 2],
                'flame'  => ['playful' => 2.5, 'curious' => 1.5],
                'sprout' => ['calm' => 3,      'cuddly' => 1.5],
                'blob'   => ['curious' => 3,   'cuddly' => 1],
                'rabbit' => ['cuddly' => 2.5,  'curious' => 1.5],
            ],
        ],
    ],

    // ------------------------------------------------------------------
    // The four mini-games (see app/services/MiniGames.php)
    // They are optional, short, and free. The server starts every game and checks every result:
    // the rewards below are maximums, scaled by the quality of the game (0 to 1) which the server computes.
    // ------------------------------------------------------------------
    'minigames' => [
        'max_seconds' => 300,          // a result older than this is refused (the game is over for the server)
        'daily_coin_cap' => 24,        // at most this many coins from mini-games per 24 hours (care has its own limit)
        'food_daily_cap' => 3,         // at most this many treats won per 24 hours
        // Repeating the same game gives less and less: coins of the 1st, 2nd, 3rd... game of the same kind inside the window
        'coin_steps' => [1, 0.7, 0.4, 0.2],
        'coin_window' => 10800,
        'min_quality_for_coin' => 0.15,   // below this the game gives no coin (the pet is still happier)
        'win_quality' => 0.8,             // a "great" game (memory: the first one is kept)

        'games' => [
            // ball: catch the ball when it passes near the pet. Score: 3 points per perfect timing, 1 per correct timing.
            'ball'   => ['name' => 'Attrape la balle',   'seconds' => 45, 'min_seconds' => 25, 'energy_min' => 25, 'energy_cost' => 8,
                         'coins' => 6, 'happiness' => 10, 'trait' => 'playful', 'full_points' => 36],
            // memory: find the pairs. Score: few moves and a good time. The level scales the coins.
            'memory' => ['name' => 'Jeu de mémoire',     'min_seconds_per_pair' => 2, 'energy_min' => 10, 'energy_cost' => 2,
                         'coins' => 5, 'happiness' => 7, 'trait' => 'curious',
                         'levels' => ['easy' => ['pairs' => 4, 'mult' => 0.6], 'medium' => ['pairs' => 6, 'mult' => 1.0], 'hard' => ['pairs' => 8, 'mult' => 1.5]]],
            // treats: catch the falling treats with the basket. Score: 1 per treat, 3 per rare one, -2 per object to avoid.
            'treats' => ['name' => 'Attrape les friandises', 'seconds' => 45, 'min_seconds' => 25, 'energy_min' => 20, 'energy_cost' => 6,
                         'coins' => 6, 'happiness' => 8, 'trait' => 'playful', 'food' => 3, 'full_points' => 40],
            // groom: calm game, no hurry. Score: clean spots (half), regular strokes, bubbles. Cleans the pet.
            'groom'  => ['name' => 'Petit toilettage',   'min_seconds' => 20, 'energy_min' => 0, 'energy_cost' => 1,
                         'coins' => 5, 'happiness' => 6, 'trait' => 'cuddly', 'clean' => 25, 'spots' => 6],
        ],
    ],

    // Stat names shown to the player (French text is allowed for display)
    'stat_labels' => [
        'hunger' => 'Faim', 'happiness' => 'Bonheur', 'energy' => 'Énergie',
        'cleanliness' => 'Propreté', 'health' => 'Santé',
    ],

    // Species available when adopting a pet (key => displayed name)
    'species' => [
        'blob'   => 'Blobby',
        'flame'  => 'Flammy',
        'sprout' => 'Pousse',
        'kitty'  => 'Minou',
        'rabbit' => 'Lapinou',
    ],

    // What the player sees on the adoption screen: the kind of animal and a short description of its look and its nature.
    // Nothing here changes the game: the five species are equal (same needs, same rewards, only a slight leaning of
    // personality, see bond.traits.species, which the player discovers little by little).
    'species_info' => [
        'kitty'  => ['kind' => 'Le chat',   'desc' => "Des oreilles pointues, une longue queue et des moustaches. Il s'étire, guette et bondit sur la balle."],
        'sprout' => ['kind' => 'La pousse', 'desc' => "Une petite graine à grandes feuilles. Elle se balance doucement et se tourne vers la lumière."],
        'flame'  => ['kind' => 'La flamme', 'desc' => "Une flammèche chaleureuse qui danse. Plus elle est heureuse, plus sa flamme est haute."],
        'blob'   => ['kind' => 'Le blob',   'desc' => "Une gelée toute douce qui rebondit, s'écrase et s'étire. Rien ne la rend rigide."],
        'rabbit' => ['kind' => 'Le lapin',  'desc' => "De longues oreilles expressives, de petits bonds et un nez qui frémit. Il se pelotonne pour se reposer."],
    ],
];
