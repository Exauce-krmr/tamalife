<?php
// The three cares (feed, play, clean): effects, items, refusals, coins and their daily limit, simultaneous requests
// (GameEngine::play). History: phase 2 (soins libres, refus quand inutiles, limite de 40 pièces par jour), phase 4 (objets),
// phase I (« foods.mjs » : pour chaque aliment, les besoins varient exactement comme avant, une unité consommée).

$cfg = rules();
$items = items();
$A = $cfg['actions'];
$near = fn ($a, $b, $eps = 0.05) => abs((float) $a - (float) $b) <= $eps;
$fresh = fn (Player $p, array $v) => $p->setPet($v + ['hunger' => 50, 'happiness' => 50, 'energy' => 60, 'cleanliness' => 50, 'health' => 100, 'last_tick_at' => time(), 'illness_kind' => null]);

// ---- each care without an item: its base effects, its coins when it was needed ----
foreach (['feed', 'play', 'clean'] as $action) {
    $p = Player::create('kitty');
    $fresh($p, []);
    $before = $p->pet(); $c0 = $p->coins();
    [$s, $r] = $p->act($action);
    $pet = $p->pet();
    $ok = $s === 200;
    foreach ($A[$action]['effects'] as $stat => $delta) $ok = $ok && $near($pet[$stat], max(0, min(100, $before[$stat] + $delta)), 0.1);
    check("$action sans objet : effets " . json_encode($A[$action]['effects']), $ok, 'regle', json_encode(array_intersect_key($pet, $A[$action]['effects'])));
    check("$action alors que c'était utile : +{$A[$action]['coins']} pièces", $p->coins() === $c0 + $A[$action]['coins'] && (int) ($r['earned'] ?? -1) === $A[$action]['coins'], 'regle', ($p->coins() - $c0) . ' pièces');
    check("$action : une ligne dans l'historique des actions", (int) q1('SELECT COUNT(*) FROM action_logs WHERE pet_id = ? AND action = ?', [$p->petId, $action]) === 1, 'historique');
}

// ---- refused when useless; no coin when it was not needed ----
foreach (['feed' => 'hunger', 'clean' => 'cleanliness', 'play' => 'happiness'] as $action => $stat) {
    $max = $A[$action]['refuse_above'][$stat];
    $p = Player::create('blob');
    $fresh($p, [$stat => $max]);
    $c0 = $p->coins();
    [$s] = $p->act($action);
    check("$action refusé quand $stat ≥ $max (rien ne change)", $s === 422 && $p->coins() === $c0 && $near($p->pet()[$stat], $max, 0.1), 'regle', "statut $s");
    $limit = $A[$action]['reward_below'][$stat];
    $fresh($p, [$stat => $limit]);
    $c0 = $p->coins();
    [$s] = $p->act($action);
    check("$action quand $stat = $limit (pas nécessaire) : accepté, sans pièce", $s === 200 && $p->coins() === $c0, 'regle', "statut $s, " . ($p->coins() - $c0) . ' pièces');
}

// ---- play: tiredness and illness ----
$p = Player::create('rabbit');
$min = $A['play']['requires']['energy'];
$fresh($p, ['energy' => $min - 1]);
[$s] = $p->act('play');
check("jouer refusé quand l'énergie est sous $min", $s === 422, 'regle', "statut $s");
$fresh($p, ['illness_kind' => 'cold', 'illness_started_at' => time() - 60, 'illness_ends_at' => time() + 3600]);
[$s] = $p->act('play');
check('jouer refusé quand il est malade', $s === 422, 'historique', "statut $s");

// ---- items: bonus effects, a consumable is used up, a toy stays ----
foreach (['feed' => ['apple', 'treat', 'burger', 'cake'], 'clean' => ['soap', 'bubble_bath']] as $action => $keys) {
    foreach ($keys as $key) {
        $p = Player::create('sprout');
        exec_sql('INSERT INTO inventory (user_id, item_key, quantity) VALUES (?, ?, 2) ON DUPLICATE KEY UPDATE quantity = 2', [$p->id, $key]);
        $fresh($p, ['hunger' => 30, 'cleanliness' => 30, 'happiness' => 40]);
        $before = $p->pet();
        [$s] = $p->act($action, $key);
        $pet = $p->pet();
        $ok = $s === 200;
        $sum = $A[$action]['effects'];
        foreach ($items[$key]['effects'] as $st => $d) $sum[$st] = ($sum[$st] ?? 0) + $d;
        foreach ($sum as $st => $d) $ok = $ok && $near($pet[$st], max(0, min(100, $before[$st] + $d)), 0.1);
        check("$action avec « $key » : effets de base + bonus " . json_encode($items[$key]['effects']), $ok, 'regle', json_encode(array_intersect_key($pet, $sum)));
        check("« $key » est consommé (une unité)", $p->qty($key) === 1, 'historique', 'reste ' . $p->qty($key));
    }
}
$p = Player::create('kitty');
exec_sql("INSERT INTO inventory (user_id, item_key, quantity) VALUES (?, 'ball', 1)", [$p->id]);
$fresh($p, ['happiness' => 40]);
$before = $p->pet();
[$s] = $p->act('play', 'ball');
check('jouer avec un jouet : bonus de bonheur, le jouet reste', $s === 200 && $near($p->pet()['happiness'], $before['happiness'] + $A['play']['effects']['happiness'] + $items['ball']['effects']['happiness'], 0.1) && $p->qty('ball') === 1, 'historique', (string) $p->pet()['happiness']);
check('premier jeu avec ce jouet : un souvenir', (int) q1("SELECT COUNT(*) FROM pet_memories WHERE pet_id = ? AND memory_key = 'toy_ball'", [$p->petId]) === 1, 'historique');
foreach (['un objet qui ne convient pas (savon pour nourrir)' => ['feed', 'soap'], 'un objet non possédé (gâteau)' => ['feed', 'cake'], 'un objet inconnu' => ['feed', 'licorne']] as $label => [$action, $key]) {
    $fresh($p, []);
    $c0 = $p->coins();
    [$s] = $p->act($action, $key);
    check("$action refusé avec $label", $s === 422 && $p->coins() === $c0, 'regle', "statut $s");
}

// ---- the daily limit of coins earned by care ----
$cap = $cfg['rewards']['daily_cap'];
$p = Player::create('flame');
exec_sql("INSERT INTO action_logs (pet_id, turn_number, action, hunger, happiness, energy, cleanliness, health, occurred_at, coins) VALUES (?, 1, 'clean', 50, 50, 50, 50, 100, ?, ?)", [$p->petId, time() - 3600, $cap - 1]);
$fresh($p, ['hunger' => 30]);
$c0 = $p->coins();
$p->act('feed');
check("plafond de $cap pièces par 24 h : il ne restait qu'une pièce, une seule est gagnée", $p->coins() === $c0 + 1, 'historique', ($p->coins() - $c0) . ' pièce(s)');
$fresh($p, ['hunger' => 30]);
$c0 = $p->coins();
$p->act('feed');
check('plafond atteint : le soin est accepté mais ne rapporte plus rien', $p->coins() === $c0, 'historique');
exec_sql('UPDATE action_logs SET occurred_at = occurred_at - 90000 WHERE pet_id = ?', [$p->petId]);
$fresh($p, ['hunger' => 30]);
$c0 = $p->coins();
$p->act('feed');
check('24 h plus tard : les pièces reviennent', $p->coins() === $c0 + $A['feed']['coins'], 'regle');

// ---- simultaneous requests (a double click, several tabs) ----
$p = Player::create('blob');
exec_sql("INSERT INTO inventory (user_id, item_key, quantity) VALUES (?, 'cake', 1)", [$p->id]);
$fresh($p, ['hunger' => 20]);
$codes = simultaneous($p, 8, '/game/action', ['action' => 'feed', 'item' => 'cake']);
$ok = count(array_filter($codes, fn ($c) => $c === 200));
check('8 repas simultanés avec un seul gâteau : un seul accepté, le gâteau consommé une fois', $ok === 1 && $p->qty('cake') === 0 && (int) q1("SELECT COUNT(*) FROM action_logs WHERE pet_id = ? AND action = 'feed'", [$p->petId]) === 1, 'historique', 'codes ' . implode(',', $codes));
$p = Player::create('rabbit');
$fresh($p, ['hunger' => 10]);
$codes = simultaneous($p, 6, '/game/action', ['action' => 'feed']);
$n = count(array_filter($codes, fn ($c) => $c === 200));
$expect = 10 + $n * ($A['feed']['effects']['hunger']);
check("6 repas simultanés : chaque repas accepté compte exactement une fois ($n acceptés)", $near($p->pet()['hunger'], min(100, $expect), 0.2) && (int) q1("SELECT COUNT(*) FROM action_logs WHERE pet_id = ? AND action = 'feed'", [$p->petId]) === $n, 'historique', $p->pet()['hunger'] . " pour $expect");
