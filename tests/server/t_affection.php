<?php
// Affection, tiers and their rewards, reunion after an absence, refusals (GameEngine::interact, app/services/Bond.php).
// History: phase 3 (« gains de caresse 3, 3, 2, 2, 1, 1 puis 0, écart minimal de 8 secondes, limite de 40 points par 24 heures,
// aucune baisse pendant 10 jours d'absence et une seule retrouvaille », « animal endormi non réveillé et sans gain »), phase 4
// (« cinq décorations exclusives débloquées par les paliers d'affection »).
//
// A touch may get an "aloof" reaction (the pet does not want it): it is a draw, wanted by the rules (Bond::reaction). The pets
// here are given a cuddly character so that it is rare, and the tests only count the touches that were not aloof.

$cfg = rules();
$B = $cfg['bond'];
$cuddly = json_encode(['playful' => 0.5, 'curious' => 0.5, 'cuddly' => 6, 'calm' => 0.5, 'independent' => 0]);
$ready = fn (Player $p) => $p->setPet(['hunger' => 80, 'happiness' => 80, 'energy' => 80, 'cleanliness' => 80, 'health' => 100, 'traits' => $cuddly, 'last_tick_at' => time(), 'last_interaction_at' => time()]);
/** One touch that is not aloof: [status, gain, reaction]. The minimal gap of the kind is waited by moving the log back in time. */
$touch = function (Player $p, string $kind, array $extra = []) {
    for ($i = 0; $i < 6; $i++) {
        [$s, $r] = $p->json('/game/interact', ['kind' => $kind] + $extra);
        if (($r['reaction'] ?? '') !== 'aloof') return [$s, (int) ($r['gain'] ?? -1), $r['reaction'] ?? '?'];
    }
    return [$s, -1, 'aloof'];
};
$gap = fn (Player $p, int $s) => exec_sql('UPDATE affection_log SET occurred_at = occurred_at - ? WHERE pet_id = ?', [$s, $p->petId]);

// ---- caresses: the steps, then nothing more in the window ----
$p = Player::create('kitty');
$ready($p);
$steps = $B['gains']['caress']['steps'];
$got = [];
for ($i = 0; $i <= count($steps); $i++) {
    [$s, $g] = $touch($p, 'caress');
    $got[] = $g;
    $gap($p, $B['gains']['caress']['min_gap'] + 1);
}
check('caresses : gains ' . implode(', ', $steps) . ' puis 0', $got === [...$steps, 0], 'historique', implode(', ', $got));
check('l\'affection totale vaut la somme des gains', (int) $p->pet()['affection'] === array_sum($steps), 'regle', (string) $p->pet()['affection']);
check('première caresse : un souvenir', (int) q1("SELECT COUNT(*) FROM pet_memories WHERE pet_id = ? AND memory_key = 'first_caress'", [$p->petId]) === 1, 'historique');

// ---- the minimal gap between two caresses ----
$p = Player::create('blob');
$ready($p);
[, $g1] = $touch($p, 'caress');
[, $g2] = $touch($p, 'caress');
check("deux caresses à moins de {$B['gains']['caress']['min_gap']} s : la seconde ne rapporte rien", $g1 > 0 && $g2 === 0, 'historique', "$g1 puis $g2");

// ---- the daily limit of affection ----
$p = Player::create('rabbit');
$ready($p);
exec_sql("INSERT INTO affection_log (pet_id, kind, points, occurred_at) VALUES (?, 'feed', ?, ?)", [$p->petId, $B['daily_cap'] - 1, time() - 7200]);
[, $g] = $touch($p, 'caress');
check("plafond de {$B['daily_cap']} points par 24 h : il ne restait qu'un point", $g === 1, 'historique', "gain $g");
$gap($p, 60);
[, $g] = $touch($p, 'tap');
check('plafond atteint : plus aucun gain', $g === 0, 'historique', "gain $g");

// ---- needs in a bad state: a touch is welcome but brings no affection ----
$p = Player::create('flame');
$ready($p);
$p->setPet(['hunger' => 20]);
[$s, $g, $reaction] = $touch($p, 'caress');
check('affamé : réaction « needy », aucun gain', $reaction === 'needy' && $g === 0, 'regle', "$reaction, $g");

// ---- an object of the room, and the refusals ----
$p = Player::create('sprout');
$ready($p);
[$s, $g] = $touch($p, 'object', ['object' => 'blocks']);
check('toucher les cubes : un gain « object »', $s === 200 && $g === $B['gains']['object']['steps'][0], 'regle', "gain $g");
foreach (['un objet inconnu' => ['kind' => 'object', 'object' => 'piano'], 'une interaction inconnue' => ['kind' => 'gifle'], 'un type de mauvais genre' => ['kind' => ['caress']]] as $label => $body) {
    [$s] = $p->json('/game/interact', $body);
    check("interaction refusée : $label", $s === 422, 'securite', "statut $s");
}
[$s] = $p->json('/game/interact', ['kind' => 'autonomy', 'event' => 'voler']);
check('événement autonome inconnu : refusé', $s === 422, 'securite', "statut $s");

// ---- tiers and the decorations that cannot be bought ----
$p = Player::create('kitty');
$ready($p);
$first = $B['tiers'][0]['at'];
$p->setPet(['affection' => $first - 1]);
[, $g] = $touch($p, 'caress');
$st = $p->state();
$reward = array_key_first(array_filter(items(), fn ($i) => ($i['unlock_tier'] ?? 0) === 1));
check("palier 1 atteint à $first points : souvenir et récompense « $reward » donnée", (int) q1("SELECT COUNT(*) FROM pet_memories WHERE pet_id = ? AND memory_key = 'tier_1'", [$p->petId]) === 1 && $p->qty($reward) === 1, 'historique', 'affection ' . $p->pet()['affection']);
[$s] = $p->json('/shop/buy', ['item' => $reward]);
check('une récompense de palier ne s\'achète pas', $s === 422, 'regle', "statut $s");
$p->setPet(['affection' => $B['tiers'][4]['at']]);
$p->get('/game');
$all = array_keys(array_filter(items(), fn ($i) => isset($i['unlock_tier'])));
check('au dernier palier, les ' . count($all) . ' décorations exclusives sont données (à la visite du jeu), une seule fois chacune', array_sum(array_map(fn ($k) => $p->qty($k), $all)) === count($all), 'historique', json_encode(array_map(fn ($k) => $p->qty($k), $all)));
$p->get('/game');
check('une seconde visite ne les donne pas une seconde fois', array_sum(array_map(fn ($k) => $p->qty($k), $all)) === count($all), 'regle');

// ---- absence: the affection never goes down; one reunion ----
$p = Player::create('rabbit');
$ready($p);
$p->setPet(['affection' => 50]);
$p->rewind(10 * 86400);
$st = $p->state();
check("10 jours d'absence : l'affection ne baisse pas", (int) $p->pet()['affection'] >= 50, 'historique', (string) $p->pet()['affection']);
$reunions = (int) q1("SELECT COUNT(*) FROM affection_log WHERE pet_id = ? AND kind = 'reunion'", [$p->petId]);
check("retour après plus de " . ($B['reunion_after'] / 3600) . " h : une retrouvaille", $reunions === 1, 'historique', "$reunions");
$p->state();
$p->state();
check('plusieurs regards au retour : toujours une seule retrouvaille', (int) q1("SELECT COUNT(*) FROM affection_log WHERE pet_id = ? AND kind = 'reunion'", [$p->petId]) === 1, 'historique');
check('retour : l\'animal accueille le joueur (événement « welcome_back »)', in_array('welcome_back', array_column($st['events'] ?? [], 'type'), true), 'regle');

// ---- simultaneous caresses: the steps are counted once ----
$p = Player::create('blob');
$ready($p);
simultaneous($p, 8, '/game/interact', ['kind' => 'caress']);
$rows = (int) q1("SELECT COUNT(*) FROM affection_log WHERE pet_id = ? AND kind = 'caress'", [$p->petId]);
check('8 caresses simultanées : une seule compte (écart minimal)', $rows <= 1, 'historique', "$rows gains enregistrés");

// (the proportion of « pas envie » by character is a draw: checked on 20 000 draws without a server, tests/Unit/BondTest.php)
