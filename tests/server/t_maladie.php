<?php
// The illness through the real requests (GameEngine::care, Illness). The rules without a server are in tests/Unit/IllnessTest.php.
// History: phase J « illness-api.mjs 20/20 » (un animal en bonne santé, endormi ou mort n'accepte pas de soin ; trois soins
// simultanés : un seul accepté ; soin inconnu ou de mauvais type refusé ; pas de jeu quand il est malade ; fin naturelle pendant
// que le navigateur est fermé).
$I = rules()['illness'];
$ill = fn (Player $p, string $kind = 'cold', int $left = 3600) => $p->setPet(['illness_kind' => $kind, 'illness_started_at' => time() - 600, 'illness_ends_at' => time() + $left, 'illness_cared_at' => 0, 'health' => 70, 'hunger' => 80, 'energy' => 80, 'cleanliness' => 80, 'happiness' => 80, 'last_tick_at' => time(), 'activity' => 'none']);

$p = Player::create('kitty');
[$s] = $p->json('/game/care', ['care' => 'tisane']);
check('en bonne santé : aucun soin accepté', $s === 422, 'historique', "statut $s");
$ill($p, 'cold');
$end0 = (int) $p->pet()['illness_ends_at'];
[$s, $r] = $p->json('/game/care', ['care' => $I['kinds']['cold']]);
$left = (int) $p->pet()['illness_ends_at'] - time();
check('le bon soin rapproche la fin (il reste ' . ($I['right'] * 100) . ' % du temps)', $s === 200 && abs($left - ($end0 - time()) * $I['right']) <= 3, 'regle', "reste $left s");
check('un soin donne un peu de santé', (float) $p->pet()['health'] >= 70 + $I['health_gain'] - 0.1, 'regle', (string) $p->pet()['health']);
[$s] = $p->json('/game/care', ['care' => $I['kinds']['cold']]);
check("deux soins à moins de {$I['care_gap']} s : le second est refusé", $s === 422, 'regle', "statut $s");
check('un soin est écrit dans l\'historique', (int) q1("SELECT COUNT(*) FROM action_logs WHERE pet_id = ? AND action = 'care'", [$p->petId]) === 1, 'historique');

$q = Player::create('rabbit');
$ill($q, 'chill');
$codes = simultaneous($q, 3, '/game/care', ['care' => $I['kinds']['chill']]);
check('trois soins simultanés : un seul accepté', count(array_filter($codes, fn ($c) => $c === 200)) === 1 && (int) q1("SELECT COUNT(*) FROM action_logs WHERE pet_id = ? AND action = 'care'", [$q->petId]) === 1, 'historique', 'codes ' . implode(',', $codes));
foreach (['un soin inconnu' => ['care' => 'poison'], 'un soin en tableau' => ['care' => ['tisane']], 'sans soin' => []] as $label => $body) {
    [$s] = $q->json('/game/care', $body);
    check("soin refusé : $label", $s === 422, 'securite', "statut $s");
}
$z = Player::create('blob');
$ill($z, 'weary');
$z->setPet(['activity' => 'sleep', 'activity_started_at' => time() - 60, 'activity_ends_at' => time() + 7200]);
[$s] = $z->json('/game/care', ['care' => $I['kinds']['weary']]);
check('endormi : pas de soin', $s === 422, 'historique', "statut $s");
$n = Player::create('flame');
$ill($n, 'cold', 600);
$n->rewind(3 * 3600);
$st = $n->state();
check('une maladie finit d\'elle-même, même navigateur fermé', ($n->pet()['illness_kind'] ?? null) === null, 'historique', json_encode($st['illness'] ?? null));
