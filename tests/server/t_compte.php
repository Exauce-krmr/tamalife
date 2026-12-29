<?php
// « Mon compte » (AccountController): change the password, delete the account. Only on the isolated test database.

// ---- password ----
$p = Player::create('kitty');
[$s] = $p->json('/account/password', ['current' => 'faux', 'password' => 'nouveau12', 'confirm' => 'nouveau12']);
check('mot de passe : refusé si l\'actuel est faux (422)', $s === 422, 'securite', "statut $s");
[$s] = $p->json('/account/password', ['current' => 'secret12', 'password' => 'court', 'confirm' => 'court']);
check('mot de passe : refusé si trop court', $s === 422, 'regle', "statut $s");
[$s] = $p->json('/account/password', ['current' => 'secret12', 'password' => 'nouveau12', 'confirm' => 'nouveau13']);
check('mot de passe : refusé si la confirmation diffère', $s === 422, 'regle', "statut $s");
[$s] = $p->json('/account/password', ['current' => 'secret12', 'password' => 'nouveau12', 'confirm' => 'nouveau12'], 'mauvais-jeton');
check('mot de passe : refusé sans le bon jeton CSRF (403)', $s === 403, 'securite', "statut $s");
$hash0 = q1('SELECT password_hash FROM users WHERE id = ?', [$p->id]);
[$s, $b] = $p->json('/account/password', ['current' => 'secret12', 'password' => 'nouveau12', 'confirm' => 'nouveau12']);
$hash1 = q1('SELECT password_hash FROM users WHERE id = ?', [$p->id]);
check('mot de passe : changé avec l\'actuel correct, stocké haché (jamais en clair)', $s === 200 && $hash1 !== $hash0 && password_verify('nouveau12', $hash1) && !str_contains($hash1, 'nouveau12'), 'regle', "statut $s");
$l = new Player(); $l->get('/login');
[$s, , $to] = $l->form('/login', ['username' => $p->name, 'password' => 'nouveau12']);
check('mot de passe : on se connecte avec le nouveau', $s === 302 && str_ends_with($to, '/game'), 'regle', "$s → $to");
$l2 = new Player(); $l2->get('/login');
[$s, , $to] = $l2->form('/login', ['username' => $p->name, 'password' => 'secret12']);
check('mot de passe : l\'ancien ne marche plus', $s === 302 && str_ends_with($to, '/login'), 'securite', "$s → $to");

// ---- deletion ----
$other = Player::create('blob');
$d = Player::create('rabbit');
$d->act('feed', 'apple');
[$s] = $d->json('/account/delete', ['password' => 'faux', 'confirm' => $d->name]);
check('suppression : refusée si le mot de passe est faux', $s === 422 && (int) q1('SELECT COUNT(*) FROM users WHERE id = ?', [$d->id]) === 1, 'securite', "statut $s");
[$s] = $d->json('/account/delete', ['password' => 'secret12', 'confirm' => $other->name]);
check('suppression : refusée si le pseudo écrit n\'est pas le sien (impossible de viser un autre compte)', $s === 422 && (int) q1('SELECT COUNT(*) FROM users WHERE id IN (?, ?)', [$d->id, $other->id]) === 2, 'securite', "statut $s");
[$s, $b] = $d->json('/account/delete', ['password' => 'secret12', 'confirm' => $d->name]);
$left = (int) q1('SELECT COUNT(*) FROM users WHERE id = ?', [$d->id]) + (int) q1('SELECT COUNT(*) FROM pets WHERE user_id = ?', [$d->id])
      + (int) q1('SELECT COUNT(*) FROM inventory WHERE user_id = ?', [$d->id]) + (int) q1('SELECT COUNT(*) FROM action_logs WHERE pet_id = ?', [$d->petId]);
check('suppression : le compte, le compagnon, le sac et l\'historique disparaissent', $s === 200 && ($b['ok'] ?? false) && $left === 0, 'regle', "statut $s, restes $left");
check('suppression : l\'autre compte est intact', (int) q1('SELECT COUNT(*) FROM users WHERE id = ?', [$other->id]) === 1, 'securite');
[$s, , $to] = $d->get('/game');
check('suppression : la session est fermée (le jeu renvoie vers la connexion)', $s === 302 && str_ends_with($to, '/login'), 'securite', "$s → $to");
$v = new Player();
[$s] = $v->json('/account/delete', ['password' => 'x', 'confirm' => 'x']);
check('suppression : un visiteur est refusé (401)', $s === 401, 'securite', "statut $s");
