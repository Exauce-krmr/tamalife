<?php
// Accounts, adoption, pages, protection of the requests (AuthController, PetController, Controller).
// History: phase F "t_pages" (pages 200, no PHP warning), audit "~60 requêtes" (CSRF, validations, isolation), phase 7 "t_species".

$cfg = rules();
$noWarning = fn (string $html) => !preg_match('/(Warning|Notice|Deprecated|Fatal error|Stack trace)\b.*\bon line\b|Uncaught/i', $html);

// ---- a visitor ----
$v = new Player();
foreach (['/', '/about', '/login', '/register'] as $page) {
    [$s, $b] = $v->get($page);
    check("visiteur : $page répond (200) sans avertissement PHP", $s === 200 && $noWarning($b), 'historique', "statut $s");
}
foreach (['/game', '/shop', '/inventory', '/journal', '/history', '/pet/create'] as $page) {
    [$s, , $to] = $v->get($page);
    check("visiteur : $page renvoie vers la connexion", $s === 302 && str_ends_with($to, '/login'), 'securite', "$s → $to");
}
[$s] = $v->get('/game/state');
check('visiteur : /game/state refusé en JSON (401)', $s === 401, 'securite');
[$s] = $v->json('/game/action', ['action' => 'feed']);
check('visiteur : une action est refusée (401)', $s === 401, 'securite');

// ---- registration: validations (nothing created when refused) ----
$count = fn () => (int) q1('SELECT COUNT(*) FROM users');
$cases = [
    'pseudo trop court' => ['ab', 'secret12', 'secret12'],
    'pseudo trop long' => [str_repeat('a', 21), 'secret12', 'secret12'],
    'pseudo avec un caractère interdit' => ['ab cd!', 'secret12', 'secret12'],
    'mot de passe trop court' => ['okname1', '12345', '12345'],
    'mot de passe trop long (73)' => ['okname2', str_repeat('x', 73), str_repeat('x', 73)],
    'confirmation différente' => ['okname3', 'secret12', 'secret13'],
];
foreach ($cases as $label => [$u, $pw, $conf]) {
    $n0 = $count();
    $r = new Player(); $r->get('/register');
    [$s, , $to] = $r->form('/register', ['username' => $u, 'password' => $pw, 'password_confirm' => $conf]);
    check("inscription refusée : $label", $s === 302 && str_ends_with($to, '/register') && $count() === $n0, 'regle', "$s → $to");
}
$r = new Player(); $r->get('/register');
[$s] = $r->form('/register', ['username' => 'sanstoken', 'password' => 'secret12', 'password_confirm' => 'secret12'], false);
check('inscription sans jeton CSRF : refusée (403), rien de créé', $s === 403 && !q1('SELECT id FROM users WHERE username = ?', ['sanstoken']), 'securite', "statut $s");
$r = new Player(); $r->get('/register');
[$s] = $r->http('POST', '/register', ['username' => ['a'], 'password' => ['x'], 'password_confirm' => 'x', '_token' => $r->token()]);
check('inscription avec des tableaux au lieu de textes : pas d\'erreur 500', $s !== 500, 'securite', "statut $s");

// ---- a valid registration ----
$p = new Player(); $p->get('/register');
$name = 'u' . substr(bin2hex(random_bytes(5)), 0, 9);
[$s, , $to] = $p->form('/register', ['username' => $name, 'password' => 'secret12', 'password_confirm' => 'secret12']);
$user = q('SELECT * FROM users WHERE username = ?', [$name])[0] ?? null;
check('inscription valide : compte créé, direction l\'adoption', $user && $s === 302 && str_ends_with($to, '/pet/create'), 'regle', "$s → $to");
check('mot de passe haché (jamais en clair)', $user && $user['password_hash'] !== 'secret12' && password_verify('secret12', $user['password_hash']), 'securite');
check("pièces de départ : {$cfg['start_coins']}", $user && (int) $user['coins'] === $cfg['start_coins'], 'regle', (string) ($user['coins'] ?? '?'));
$inv = $user ? array_column(q('SELECT item_key, quantity FROM inventory WHERE user_id = ?', [$user['id']]), 'quantity', 'item_key') : [];
check('objets de départ : ' . json_encode($cfg['start_items']), array_map('intval', $inv) == $cfg['start_items'], 'regle', json_encode($inv));
$p2 = new Player(); $p2->get('/register');
[$s, , $to] = $p2->form('/register', ['username' => $name, 'password' => 'secret12', 'password_confirm' => 'secret12']);
check('pseudo déjà pris : refusé', str_ends_with($to, '/register') && (int) q1('SELECT COUNT(*) FROM users WHERE username = ?', [$name]) === 1, 'regle');

// ---- adoption ----
$p->id = (int) $user['id'];
[$s, , $to] = $p->get('/game');
check('connecté sans animal : /game mène à l\'adoption', $s === 302 && str_ends_with($to, '/pet/create'), 'regle', "$s → $to");
foreach (['nom d\'une lettre' => ['G', 'kitty'], 'nom trop long' => [str_repeat('n', 21), 'kitty'], 'espèce inconnue' => ['Gigi', 'dragon']] as $label => [$n, $sp]) {
    $p->get('/pet/create');
    $p->form('/pet', ['name' => $n, 'species' => $sp]);
    check("adoption refusée : $label", (int) q1('SELECT COUNT(*) FROM pets WHERE user_id = ?', [$p->id]) === 0, 'regle');
}
$p->get('/pet/create');
[$s] = $p->http('POST', '/pet', ['name' => 'Gigi', 'species' => ['kitty'], '_token' => $p->token()]);
check('adoption avec une espèce en tableau : pas d\'erreur 500, rien de créé', $s !== 500 && (int) q1('SELECT COUNT(*) FROM pets WHERE user_id = ?', [$p->id]) === 0, 'securite', "statut $s");
foreach (array_keys($cfg['species']) as $sp) {
    $a = Player::create($sp, 'Momo');
    $pet = $a->petId ? $a->pet() : null;
    $stats = $pet ? array_map(fn ($k) => (int) round((float) $pet[$k]), array_keys($cfg['start_stats'])) : [];
    check("adoption de l'espèce $sp : besoins de départ identiques", $pet && $pet['species'] === $sp && $stats === array_values($cfg['start_stats']), 'historique', json_encode($stats));
}
// two adoptions at the same moment: one living pet only
$d = Player::create(null);
$d->get('/pet/create');
$mh = curl_multi_init(); $hs = [];
for ($i = 0; $i < 6; $i++) {
    $c = curl_init($GLOBALS['BASE'] . '/pet');
    curl_setopt_array($c, [CURLOPT_RETURNTRANSFER => true, CURLOPT_COOKIEFILE => $d->jar, CURLOPT_POST => true, CURLOPT_POSTFIELDS => http_build_query(['name' => "Duo$i", 'species' => 'blob', '_token' => $d->token()])]);
    curl_multi_add_handle($mh, $c); $hs[] = $c;
}
do { curl_multi_exec($mh, $running); curl_multi_select($mh); } while ($running);
check('six adoptions simultanées : un seul animal vivant', (int) q1('SELECT COUNT(*) FROM pets WHERE user_id = ? AND is_alive = 1', [$d->id]) === 1, 'historique');

// ---- login, logout ----
$l = new Player(); $l->get('/login');
[$s, , $to] = $l->form('/login', ['username' => $name, 'password' => 'mauvais1']);
check('connexion avec un mauvais mot de passe : refusée', str_ends_with($to, '/login'), 'regle', "$s → $to");
[$s, , $to] = $l->form('/login', ['username' => 'inconnu_' . random_int(1, 99999), 'password' => 'secret12']);
check('connexion avec un pseudo inconnu : refusée (même message)', str_ends_with($to, '/login'), 'regle');
[$s, , $to] = $l->form('/login', ['username' => $name, 'password' => 'secret12']);
check('connexion valide : direction le jeu', str_ends_with($to, '/game'), 'regle', "$s → $to");
[$s] = $l->http('POST', '/logout', ['_token' => 'faux']);
check('déconnexion sans le bon jeton : refusée (403)', $s === 403, 'securite');
[$s, , $to] = $l->form('/logout', []);
[$s2] = $l->get('/game/state');
check('déconnexion : la session est fermée', str_ends_with($to, '/') && $s2 === 401, 'securite', "$to, état $s2");

// ---- the pages of a player with a pet, and isolation between players ----
$a = Player::create('rabbit', 'Lili');
$b = Player::create('flame', 'Fifi');
foreach (['/game', '/shop', '/inventory', '/journal', '/about'] as $page) {
    [$s, $html] = $a->get($page);
    check("joueur : $page répond (200) sans avertissement PHP", $s === 200 && $noWarning($html), 'historique', "statut $s");
}
// the old history is a tab of the album now (docs/conception/conception-globale.md §7.3): its address still leads there
[$s, , $to] = $a->get('/history');
check('joueur : /history mène à l\'onglet « Le fil des jours » de l\'album', $s === 302 && str_ends_with($to, '/journal#fil-des-jours'), 'regle', "$s → $to");
check('chaque joueur ne voit que son animal', ($a->state()['pet']['name'] ?? '') === 'Lili' && ($b->state()['pet']['name'] ?? '') === 'Fifi', 'securite');
[$s] = $a->json('/game/action', ['action' => 'feed'], 'faux-jeton');
check('action avec un mauvais jeton CSRF : refusée (403)', $s === 403, 'securite', "statut $s");
[$s, $res] = $a->json('/game/action', '{pas du json');
check('corps illisible : réponse propre (pas de 500)', $s !== 500, 'securite', "statut $s");
[$s] = $a->json('/game/action', ['action' => 'feed', 'item' => ['apple']]);
check('objet en tableau : refusé proprement (422)', $s === 422, 'securite', "statut $s");
[$s] = $a->json('/game/action', ['action' => 'voler']);
check('action inconnue : refusée (422)', $s === 422, 'regle', "statut $s");
foreach (['/.env', '/composer.json', '/database/seeders/DatabaseSeeder.php', '/app/config/game.php'] as $secret) {
    [$s, $body] = $v->get($secret);
    check("fichier sensible non servi : $secret", $s !== 200 || !preg_match('/DB_PASSWORD|"require"|CREATE TABLE|start_coins/', $body), 'securite', "statut $s");
}

// ---- trying passwords: after 5 failures within 15 minutes, the pseudo is locked for a while ----
$target = Player::create(null);
$attacker = new Player(); $attacker->get('/login');
for ($i = 0; $i < 5; $i++) {
    $attacker->form('/login', ['username' => $target->name, 'password' => 'mauvais' . $i]);
}
[$s, , $to] = $attacker->form('/login', ['username' => $target->name, 'password' => 'secret12']);
check('connexion : après 5 échecs, même le bon mot de passe est refusé un moment', $s === 302 && str_ends_with($to, '/login'), 'securite', "$s → $to");
exec_sql('DELETE FROM login_attempts WHERE username = ?', [$target->name]);
[$s, , $to] = $attacker->form('/login', ['username' => $target->name, 'password' => 'secret12']);
check('connexion : une fois le délai passé, le bon mot de passe ouvre la session', $s === 302 && str_ends_with($to, '/game'), 'securite', "$s → $to");
