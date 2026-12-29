<?php
// Real time: needs that go down, floors during an absence, health, sleep, automatic sleep, death (GameEngine::advance / catchUp).
// History: phase 2 "temps réel et sommeil" (53 old checks: after 5 min, 1 h, 8 h, 24 h, 48 h, 10 days, floors, health unchanged
// while away, death then adoption, manual and automatic sleep, early wake-up, complete sleep, bonus and coins).

$cfg = rules();
$t = $cfg['time'];
$sl = $cfg['sleep'];
$near = fn ($a, $b, $eps = 0.05) => abs((float) $a - (float) $b) <= $eps;

// ---- one hour while the player is away: each need goes down by its rate (no floor reached) ----
$p = Player::create('kitty');
$p->setPet(['hunger' => 80, 'happiness' => 80, 'energy' => 80, 'cleanliness' => 80, 'health' => 100, 'last_tick_at' => time()]);
$p->rewind(3600);
$p->state();
$pet = $p->pet();
foreach ($t['decay_per_hour'] as $stat => $rate) {
    check("1 h : $stat baisse de $rate", $near($pet[$stat], 80 - $rate), 'regle', (string) $pet[$stat]);
}
check('1 h, besoins bons : la santé ne baisse pas', (float) $pet['health'] >= 99.99, 'regle', (string) $pet['health']);

// ---- ten days away: needs stop at their floor, health never goes down while away, the pet is alive ----
$p = Player::create('blob');
$p->setPet(['hunger' => 80, 'happiness' => 80, 'energy' => 80, 'cleanliness' => 80, 'health' => 60, 'last_tick_at' => time()]);
$p->rewind(10 * 86400);
$p->state();
$pet = $p->pet();
foreach ($t['absence_floor'] as $stat => $floor) {
    check("10 jours d'absence : $stat s'arrête au plancher ($floor)", $near($pet[$stat], $floor, 0.01), 'historique', (string) $pet[$stat]);
}
check("10 jours d'absence : la santé ne baisse pas", (float) $pet['health'] >= 60, 'historique', (string) $pet['health']);
check("10 jours d'absence : toujours vivant", (int) $pet['is_alive'] === 1, 'historique');
check("10 jours : le calcul est à jour (last_tick_at = maintenant)", abs((int) $pet['last_tick_at'] - time()) <= 3, 'regle');

// ---- longer than the limit of simulation (30 days): no error, alive, up to date ----
$p = Player::create('flame');
$p->setPet(['last_tick_at' => time()]);
$p->rewind(45 * 86400);
[$s] = $p->get('/game/state');
check('45 jours d\'absence : réponse normale, animal vivant', $s === 200 && (int) $p->pet()['is_alive'] === 1, 'historique', "statut $s");

// ---- health: it goes down only while the player is present, with needs in a critical state ----
$p = Player::create('sprout');
$p->setPet(['hunger' => 5, 'happiness' => 5, 'energy' => 50, 'cleanliness' => 5, 'health' => 40, 'last_tick_at' => time(), 'auto_sleep_after' => time() + 86400]);
$p->rewind(5 * 3600);                                      // away: no loss
$p->state();
check('absent avec des besoins critiques : la santé ne baisse pas', (float) $p->pet()['health'] >= 40, 'historique', (string) $p->pet()['health']);
$p->setPet(['hunger' => 5, 'happiness' => 5, 'cleanliness' => 5, 'health' => 40]);
$p->rewind(300);                                           // present (under presence_gap_seconds)
$p->state();
$loss = 40 - (float) $p->pet()['health'];
$expected = 3 * $t['health']['loss_per_hour_per_need'] * 300 / 3600;   // three needs critical (under critical_below)
check('présent avec trois besoins critiques : la santé baisse de 3 × ' . $t['health']['loss_per_hour_per_need'] . ' par heure', $near($loss, $expected, 0.02), 'regle', round($loss, 3) . ' pour ' . round($expected, 3));

// ---- death (very rare) and a new adoption ----
$p = Player::create('rabbit');
$p->setPet(['hunger' => 1, 'happiness' => 1, 'energy' => 50, 'cleanliness' => 1, 'health' => 0.05, 'last_tick_at' => time(), 'auto_sleep_after' => time() + 86400]);
$p->rewind(300);
$st = $p->state();
check('santé à zéro en présence : l\'animal part', (int) $p->pet()['is_alive'] === 0 && ($st['pet']['alive'] ?? true) === false, 'historique');
[$s, $r] = $p->act('feed');
check('animal parti : les soins sont refusés', $s === 422, 'regle', "statut $s");
$p->get('/pet/create');
$p->form('/pet', ['name' => 'Neuf', 'species' => 'kitty']);
check('animal parti : une nouvelle adoption est possible', (int) q1('SELECT COUNT(*) FROM pets WHERE user_id = ? AND is_alive = 1', [$p->id]) === 1, 'historique');

// ---- putting to bed: refused when not tired, length from the energy, wake-up ----
$p = Player::create('kitty');
$p->setPet(['energy' => 95, 'last_tick_at' => time()]);
[$s] = $p->act('sleep');
check("coucher refusé quand l'énergie est d'au moins {$sl['refuse_above']}", $s === 422 && $p->pet()['activity'] === 'none', 'regle', "statut $s");
$p->setPet(['energy' => 30, 'last_tick_at' => time()]);
[$s, $r] = $p->act('sleep');
$pet = $p->pet();
$planned = (int) round(max($sl['min_hours'], min($sl['max_hours'], (100 - 30) / $sl['energy_per_hour'])) * 3600);
check('coucher à 30 d\'énergie : il dort, durée = (100 − énergie) ÷ ' . $sl['energy_per_hour'] . ' h', $s === 200 && $pet['activity'] === 'sleep' && abs(((int) $pet['activity_ends_at'] - (int) $pet['activity_started_at']) - $planned) <= 2, 'regle', ((int) $pet['activity_ends_at'] - (int) $pet['activity_started_at']) . " s pour $planned");
[$s] = $p->act('sleep');
check('déjà endormi : un second coucher est refusé', $s === 422, 'regle');
[$s] = $p->act('feed');
check('endormi : nourrir est refusé', $s === 422, 'regle');
[$s, $r] = $p->json('/game/interact', ['kind' => 'caress']);
check('endormi : une caresse ne le réveille pas et ne rapporte rien', $s === 200 && ($r['reaction'] ?? '') === 'asleep' && (int) ($r['gain'] ?? -1) === 0 && $p->pet()['activity'] === 'sleep', 'historique', json_encode(['r' => $r['reaction'] ?? null, 'g' => $r['gain'] ?? null]));
$p->rewind(3600);
[$s] = $p->act('wake');
$pet = $p->pet();
check('réveil anticipé : il garde l\'énergie gagnée, sans bonus de sommeil complet', $s === 200 && $pet['activity'] === 'none' && $near($pet['energy'], 30 + $sl['energy_per_hour'], 0.5), 'regle', (string) $pet['energy']);
check('réveil anticipé : il ne se rendort pas seul avant ' . $sl['wake_protect_seconds'] . ' s', abs((int) $pet['auto_sleep_after'] - (time() + $sl['wake_protect_seconds'])) <= 3, 'regle');
[$s] = $p->act('wake');
check('réveiller un animal éveillé : refusé', $s === 422, 'regle');

// ---- a complete sleep: energy, small bonus, coins, affection, memory ----
$p = Player::create('sprout');
$p->setPet(['energy' => 40, 'happiness' => 60, 'health' => 80, 'hunger' => 80, 'cleanliness' => 80, 'last_tick_at' => time()]);
$coins0 = $p->coins();
$p->act('sleep');
$len = (int) $p->pet()['activity_ends_at'] - (int) $p->pet()['activity_started_at'];
$p->rewind($len + 60);
$st = $p->state();
$pet = $p->pet();
check('sommeil complet : il se réveille seul', $pet['activity'] === 'none', 'regle');
check('sommeil complet : énergie remontée (au moins 99)', (float) $pet['energy'] >= 99, 'regle', (string) $pet['energy']);
// (the bonus, then one minute awake: happiness goes down by its hourly rate for that minute; it does not go down while asleep)
$expect = 60 + $sl['complete_bonus']['happiness'] - $t['decay_per_hour']['happiness'] * 60 / 3600;
check("sommeil complet : bonus de bonheur (+{$sl['complete_bonus']['happiness']}), aucune baisse du bonheur pendant le sommeil", $near($pet['happiness'], $expect, 0.01), 'regle', $pet['happiness'] . " pour $expect");
check("sommeil complet : +{$sl['complete_coins']} pièces", $p->coins() === $coins0 + $sl['complete_coins'], 'regle', ($p->coins() - $coins0) . ' pièces');
check('sommeil complet voulu par le joueur : un peu d\'affection (gain « sleep »)', (int) q1("SELECT COALESCE(SUM(points),0) FROM affection_log WHERE pet_id = ? AND kind = 'sleep'", [$p->petId]) === $cfg['bond']['gains']['sleep']['steps'][0], 'regle');
check('sommeil complet : souvenir « première nuit complète »', (int) q1("SELECT COUNT(*) FROM pet_memories WHERE pet_id = ? AND memory_key = 'first_full_sleep'", [$p->petId]) === 1, 'historique');

// ---- exhausted: it falls asleep by itself (and a sleep it took alone gives no affection) ----
$p = Player::create('flame');
$p->setPet(['energy' => 9, 'hunger' => 80, 'happiness' => 80, 'cleanliness' => 80, 'last_tick_at' => time(), 'auto_sleep_after' => 0]);
$p->rewind(1200);
$p->state();
$pet = $p->pet();
check("énergie sous {$sl['auto_below']} : il s'endort tout seul", $pet['activity'] === 'sleep' && (int) $pet['activity_auto'] === 1, 'regle', $pet['activity']);
$len = (int) $pet['activity_ends_at'] - (int) $pet['activity_started_at'];
$p->rewind($len + 60);
$p->state();
check('un sommeil pris seul ne donne pas d\'affection', (int) q1("SELECT COUNT(*) FROM affection_log WHERE pet_id = ? AND kind = 'sleep'", [$p->petId]) === 0, 'regle');

// ---- the history keeps the sleep and the wake-up ----
check('le coucher et le réveil sont dans l\'historique des actions', (int) q1("SELECT COUNT(*) FROM action_logs WHERE pet_id = ? AND action IN ('sleep','wake')", [$p->petId]) >= 2, 'historique');
