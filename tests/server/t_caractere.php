<?php
// Personality, habits, memories, the journal (Bond: traits, habit, remember; GameEngine::interact 'autonomy'; PageController).
// History: phase 3 (« personnalité qui se découvre progressivement », « journal de souvenirs côté serveur »), phase 6 (« habitudes
// comptées seulement si l'écart est respecté, souvenirs d'habitude, de décoration remarquée et de geste signature créés une seule
// fois et refusés si l'objet n'est pas réellement installé ou n'est pas celui de l'espèce, événement autonome ignoré pour un animal
// endormi ou mort, gains de traits plafonnés, carte du journal »), phase 7 (« souvenir du battement de patte du lapin créé une fois
// et refusé aux autres espèces »).
$B = rules()['bond'];
$mem = fn (Player $p, string $key) => (int) q1('SELECT COUNT(*) FROM pet_memories WHERE pet_id = ? AND memory_key = ?', [$p->petId, $key]);
$auto = fn (Player $p, string $event, string $item = '') => $p->json('/game/interact', ['kind' => 'autonomy', 'event' => $event, 'item' => $item]);
$ready = fn (Player $p) => $p->setPet(['hunger' => 80, 'happiness' => 80, 'energy' => 80, 'cleanliness' => 80, 'health' => 100, 'last_tick_at' => time(), 'activity' => 'none']);

// ---- the character of each species at the start ----
foreach ($B['traits']['species'] as $species => $strong) {
    $p = Player::create($species);
    $t = $p->state()['bond']['tendencies'] ?? [];
    arsort($t);
    check("caractère de départ de l'espèce $species : " . implode(' et ', array_keys($strong)) . ' dominent', array_slice(array_keys($t), 0, count($strong)) == array_keys(array_slice($strong, 0, count($strong), true)) || !array_diff(array_keys($strong), array_slice(array_keys($t), 0, count($strong))), 'regle', json_encode($t));
}

// ---- a habit: counted only when the gap is respected, then one memory ----
$p = Player::create('kitty');
$ready($p);
$rule = $B['habits']['window'];
for ($i = 0; $i < $rule['times'] + 2; $i++) { $auto($p, 'window'); }
check("habitude : des répétitions trop rapprochées ne comptent qu'une fois (écart de {$rule['gap']} s)", $mem($p, 'habit_window') === 0, 'historique', 'n = ' . q1("SELECT n FROM pet_habits WHERE pet_id = ? AND habit = 'window'", [$p->petId]));
for ($i = 0; $i < $rule['times']; $i++) { exec_sql("UPDATE pet_habits SET last_at = last_at - ? WHERE pet_id = ?", [$rule['gap'] + 5, $p->petId]); $auto($p, 'window'); }
check("habitude : après {$rule['times']} fois espacées, un souvenir (une seule fois)", $mem($p, 'habit_window') === 1, 'historique');

// ---- signature gesture: only the one of its species ----
$r = Player::create('rabbit');
$ready($r);
$auto($r, 'signature', $B['signatures']['kitty']);
check('geste signature d\'une autre espèce : aucun souvenir', $mem($r, 'signature_rabbit') === 0, 'historique');
$auto($r, 'signature', $B['signatures']['rabbit']);
$auto($r, 'signature', $B['signatures']['rabbit']);
check('battement de patte du lapin : un souvenir, une seule fois', $mem($r, 'signature_rabbit') === 1, 'historique');

// ---- a decoration noticed: only if it is really installed ----
$d = Player::create('blob');
$ready($d);
$auto($d, 'decor', 'rug_sun');
check('décoration « remarquée » sans être installée : aucun souvenir', $mem($d, 'first_decor_noticed') === 0, 'historique');
exec_sql("INSERT INTO inventory (user_id, item_key, quantity) VALUES (?, 'rug_sun', 1)", [$d->id]);
$d->json('/room/place', ['item' => 'rug_sun']);
$auto($d, 'decor', 'rug_sun');
check('décoration installée puis remarquée : un souvenir', $mem($d, 'first_decor_noticed') === 1, 'historique');

// ---- asleep: the autonomous events are ignored ----
$s = Player::create('sprout');
$ready($s);
$s->setPet(['activity' => 'sleep', 'activity_started_at' => time() - 60, 'activity_ends_at' => time() + 7200]);
$auto($s, 'discover');
check('endormi : un événement autonome n\'a aucun effet', $mem($s, 'first_discovery') === 0, 'historique');

// ---- traits: the gain of an autonomous event is limited in its window; a trait discovered at its level ----
$c = Player::create('flame');
$ready($c);
$steps = count($B['gains']['~discover']['steps']);
$t0 = $c->state()['bond']['tendencies']['curious'] ?? 0;
for ($i = 0; $i < $steps + 4; $i++) $auto($c, 'discover');
$rows = (int) q1("SELECT COUNT(*) FROM affection_log WHERE pet_id = ? AND kind = '~discover'", [$c->petId]);
check("traits : un même événement ne nourrit un trait que $steps fois par fenêtre", $rows === $steps, 'historique', "$rows fois");
check('les événements autonomes ne donnent pas d\'affection', (int) $c->pet()['affection'] === 0, 'regle', (string) $c->pet()['affection']);
$c->setPet(['traits' => json_encode(['playful' => 2, 'curious' => $B['traits']['discover_at'] - 0.2, 'cuddly' => 1, 'calm' => 1, 'independent' => 1])]);
exec_sql("DELETE FROM affection_log WHERE pet_id = ?", [$c->petId]);
$auto($c, 'discover');
check("un trait atteint {$B['traits']['discover_at']} : il est découvert (souvenir)", $mem($c, 'trait_curious') === 1 && in_array('curious', $c->state()['bond']['discovered'] ?? [], true), 'historique');

// ---- the journal shows real memories and the character card ----
[$st, $html] = $c->get('/journal');
check('le journal montre les souvenirs réels', $st === 200 && str_contains($html, htmlspecialchars((require __DIR__ . '/../../app/config/memories.php')['trait_curious']['title'] ?? 'xx', ENT_QUOTES)), 'historique');
check('le journal a la carte « Son caractère »', str_contains($html, 'Son caractère'), 'historique');
[$st, $html] = (Player::create('kitty'))->get('/journal');
check('journal d\'un nouvel animal : aucun souvenir inventé', $st === 200 && !str_contains($html, htmlspecialchars((require __DIR__ . '/../../app/config/memories.php')['trait_curious']['title'] ?? 'xx', ENT_QUOTES)), 'historique');
