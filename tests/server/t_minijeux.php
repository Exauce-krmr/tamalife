<?php
// Mini-games: sessions opened by the server, results judged by the server, rewards decreasing and capped (MiniGames).
// History: phase 5 (69 old checks: une seule session par animal, partie valide récompensée, partie terminée deux fois refusée et
// payée une fois, appel sans session, jeton mal formé, résultats impossibles, plafonds), phase E (la balle « rapporte » : une
// requête « start » et une « finish » avec {perfect, good, miss}), phase H (le mémoire de la table jugé par le serveur).

$M = rules()['minigames'];
$G = $M['games'];
$ready = fn (Player $p) => $p->setPet(['hunger' => 80, 'happiness' => 50, 'energy' => 80, 'cleanliness' => 80, 'health' => 100, 'last_tick_at' => time(), 'illness_kind' => null]);
$start = fn (Player $p, string $game, string $level = '') => $p->json('/minigame/start', ['game' => $game, 'level' => $level]);
$finish = fn (Player $p, string $token, array $result) => $p->json('/minigame/finish', ['token' => $token, 'result' => $result]);
$age = fn (Player $p, int $s) => exec_sql('UPDATE minigame_sessions SET started_at = started_at - ? WHERE pet_id = ?', [$s, $p->petId]);

// ---- starting ----
$p = Player::create('kitty');
$ready($p);
[$s, $r] = $start($p, 'memory', 'easy');
check('démarrer le mémoire facile : un jeton, ' . $G['memory']['levels']['easy']['pairs'] . ' paires', $s === 200 && strlen($r['token'] ?? '') === 32 && ($r['settings']['pairs'] ?? 0) === $G['memory']['levels']['easy']['pairs'], 'regle', "statut $s");
[$s, $r2] = $start($p, 'memory', 'impossible');
check('niveau inconnu : ramené à « moyen »', $s === 200 && ($r2['level'] ?? '') === 'medium', 'historique', $r2['level'] ?? '?');
check('une seule partie ouverte par animal (la précédente est abandonnée)', (int) q1("SELECT COUNT(*) FROM minigame_sessions WHERE pet_id = ? AND status = 'open'", [$p->petId]) === 1, 'historique');
foreach (['un jeu inconnu' => ['game' => 'poker'], 'un jeu en tableau' => ['game' => ['ball']]] as $label => $body) {
    [$s] = $p->json('/minigame/start', $body);
    check("démarrage refusé : $label", $s === 422, 'securite', "statut $s");
}
$p->setPet(['energy' => $G['ball']['energy_min'] - 1]);
[$s] = $start($p, 'ball');
check("balle refusée sous {$G['ball']['energy_min']} d'énergie", $s === 422, 'regle', "statut $s");
$ready($p);
$p->setPet(['illness_kind' => 'chill', 'illness_started_at' => time() - 60, 'illness_ends_at' => time() + 3600]);
[$s] = $start($p, 'memory', 'easy');
check('malade : aucun jeu', $s === 422, 'historique', "statut $s");
$ready($p);
$p->act('sleep');
[$s] = $start($p, 'memory', 'easy');
check('endormi : aucun jeu', $s === 422, 'regle', "statut $s");

// ---- a valid memory game: judged and rewarded by the server ----
$p = Player::create('rabbit');
$ready($p);
[, $r] = $start($p, 'memory', 'easy');
$pairs = $G['memory']['levels']['easy']['pairs'];
$age($p, 20);
$c0 = $p->coins(); $h0 = (float) $p->pet()['happiness'];
[$s, $res] = $finish($p, $r['token'], ['completed' => true, 'pairs' => $pairs, 'moves' => $pairs]);
// the expected reward, from the rules of the code: quality = 0.65 × efficiency + 0.35 × speed, coins = round(coins × mult × quality × step)
$speed = max(0, min(1, 1 - (20 - $pairs * 3) / ($pairs * 12)));
$quality = 0.65 + 0.35 * $speed;
$coins = max(1, (int) round($G['memory']['coins'] * $G['memory']['levels']['easy']['mult'] * $quality * $M['coin_steps'][0]));
check('mémoire terminé sans erreur : partie acceptée, qualité calculée par le serveur', $s === 200 && abs(($res['result']['quality'] ?? 0) - $quality) < 0.02, 'regle', json_encode($res['result']['quality'] ?? $res));
check("mémoire : $coins pièce(s) gagnée(s)", $p->coins() === $c0 + $coins, 'regle', ($p->coins() - $c0) . ' pièce(s)');
check('mémoire : le bonheur monte, l\'énergie baisse', (float) $p->pet()['happiness'] > $h0 && (float) $p->pet()['energy'] < 80, 'regle');
check('mémoire : souvenir « premier jeu de mémoire »', (int) q1("SELECT COUNT(*) FROM pet_memories WHERE pet_id = ? AND memory_key = 'first_game_memory'", [$p->petId]) === 1, 'historique');
[$s] = $finish($p, $r['token'], ['completed' => true, 'pairs' => $pairs, 'moves' => $pairs]);
check('la même partie terminée deux fois : refusée, payée une seule fois', $s === 422 && $p->coins() === $c0 + $coins, 'historique', "statut $s");

// ---- impossible or incomplete results; too short; too old; bad tokens ----
$cases = [
    'partie trop courte' => [2, ['completed' => true, 'pairs' => $pairs, 'moves' => $pairs]],
    'partie non terminée' => [20, ['completed' => false, 'pairs' => $pairs, 'moves' => 8]],
    'moins de coups que de paires' => [20, ['completed' => true, 'pairs' => $pairs, 'moves' => 1]],
    'partie trop ancienne' => [$M['max_seconds'] + 10, ['completed' => true, 'pairs' => $pairs, 'moves' => $pairs]],
];
foreach ($cases as $label => [$ageSeconds, $result]) {
    $q = Player::create('blob');
    $ready($q);
    [, $r] = $start($q, 'memory', 'easy');
    $age($q, $ageSeconds);
    $c0 = $q->coins();
    [$s] = $finish($q, $r['token'], $result);
    check("mémoire refusé : $label (rien gagné, la partie est close)", $s === 422 && $q->coins() === $c0 && (int) q1("SELECT COUNT(*) FROM minigame_sessions WHERE pet_id = ? AND status = 'open'", [$q->petId]) === 0, 'historique', "statut $s");
}
$q = Player::create('flame');
$ready($q);
[$s] = $finish($q, str_repeat('a', 32), ['completed' => true]);
check('terminer sans partie ouverte : refusé', $s === 422, 'historique', "statut $s");
[$s] = $finish($q, 'court', []);
check('jeton mal formé : refusé', $s === 422, 'securite', "statut $s");
$other = Player::create('kitty');
$ready($other);
[, $r] = $start($other, 'memory', 'easy');
$age($other, 20);
[$s] = $finish($q, $r['token'], ['completed' => true, 'pairs' => $pairs, 'moves' => $pairs]);
check('le jeton de la partie d\'un autre joueur : refusé', $s === 422, 'securite', "statut $s");

// ---- the ball of the room (« rapporte »): perfect / good / miss ----
$b = Player::create('sprout');
$ready($b);
[, $r] = $start($b, 'ball');
$age($b, 30);
$c0 = $b->coins();
[$s, $res] = $finish($b, $r['token'], ['perfect' => 4, 'good' => 2, 'miss' => 1]);
check('balle « rapporte » : partie acceptée et récompensée', $s === 200 && $b->coins() > $c0, 'historique', "statut $s, " . ($b->coins() - $c0) . ' pièce(s)');
[, $r] = $start($b, 'ball');
$age($b, 30);
[$s] = $finish($b, $r['token'], ['perfect' => 80, 'good' => 0, 'miss' => 0]);
check('balle : 80 lancers parfaits en 30 s, impossible : refusé', $s === 422, 'historique', "statut $s");

// ---- decreasing rewards, then the daily cap ----
$d = Player::create('rabbit');
$ready($d);
$won = [];
for ($i = 0; $i < count($M['coin_steps']) + 1; $i++) {
    $ready($d);
    [, $r] = $start($d, 'memory', 'hard');
    $age($d, 40);
    $c0 = $d->coins();
    $finish($d, $r['token'], ['completed' => true, 'pairs' => 8, 'moves' => 8]);
    $won[] = $d->coins() - $c0;
}
check('parties répétées : récompenses dégressives (' . implode(' → ', $M['coin_steps']) . ' puis plus rien)', $won[0] > 0 && array_reduce(array_keys($won), fn ($ok, $i) => $ok && ($i === 0 || $won[$i] <= $won[$i - 1]), true) && $won[1] < $won[0] && end($won) === 0, 'historique', implode(', ', $won));
exec_sql("INSERT INTO minigame_sessions (pet_id, game, level, token, started_at, finished_at, status, quality, coins, food) VALUES (?, 'ball', '', ?, ?, ?, 'done', 1, ?, 0)", [$d->petId, bin2hex(random_bytes(16)), time() - 20000, time() - 19000, $M['daily_coin_cap']]);
exec_sql('UPDATE minigame_sessions SET finished_at = finished_at - 20000 WHERE pet_id = ? AND game = ?', [$d->petId, 'memory']);
$ready($d);
[, $r] = $start($d, 'memory', 'hard');
$age($d, 40);
$c0 = $d->coins();
$finish($d, $r['token'], ['completed' => true, 'pairs' => 8, 'moves' => 8]);
check("plafond de {$M['daily_coin_cap']} pièces par jour pour les mini-jeux : plus rien", $d->coins() === $c0, 'regle', ($d->coins() - $c0) . ' pièce(s)');

// ---- simultaneous finishes of the same game: paid once ----
$e = Player::create('kitty');
$ready($e);
[, $r] = $start($e, 'memory', 'easy');
$age($e, 20);
$c0 = $e->coins();
$codes = simultaneous($e, 8, '/minigame/finish', ['token' => $r['token'], 'result' => ['completed' => true, 'pairs' => $pairs, 'moves' => $pairs]]);
check('8 fins simultanées de la même partie : une seule acceptée et payée', count(array_filter($codes, fn ($c) => $c === 200)) === 1 && (int) q1("SELECT COUNT(*) FROM minigame_sessions WHERE pet_id = ? AND status = 'done'", [$e->petId]) === 1, 'historique', 'codes ' . implode(',', $codes));

untested('les anciens jeux « attrape les friandises » et « petit toilettage »', 'retirés de l\'interface (phases D et E) ; le serveur les accepte encore, non testés ici en détail (décision d\'abandon : AI_USAGE phases D et E)');
