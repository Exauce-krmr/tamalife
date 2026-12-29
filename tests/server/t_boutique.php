<?php
// Shop and decoration (GameEngine::buy, placeDecor, removeDecor; ShopController).
// History: phase 4 (63 old checks: achat et consommation, jouet acheté une seule fois, solde insuffisant, récompense non
// achetable, valeurs de mauvais type, sans jeton ou sans connexion ; décorations : achat, installation, mauvais emplacement,
// objet non possédé, remplacement, retrait ; achats simultanés).

$items = items();
$room = App\Services\Catalog::roomSlots();

$p = Player::create('kitty');
exec_sql('UPDATE users SET coins = 100 WHERE id = ?', [$p->id]);

// ---- a consumable: bought as many times as wanted, price paid each time ----
$a0 = $p->qty('apple');
[$s, $r] = $p->json('/shop/buy', ['item' => 'apple']);
check("acheter une pomme : −{$items['apple']['price']} pièces, +1 pomme", $s === 200 && $p->coins() === 100 - $items['apple']['price'] && $p->qty('apple') === $a0 + 1, 'regle', "statut $s, " . $p->coins());
$p->json('/shop/buy', ['item' => 'apple']);
check('une seconde pomme : achetée aussi', $p->qty('apple') === $a0 + 2, 'regle');

// ---- a toy: once only, kept ----
$c0 = $p->coins();
[$s] = $p->json('/shop/buy', ['item' => 'ball']);
check('acheter la balle (jouet) : payée une fois', $s === 200 && $p->coins() === $c0 - $items['ball']['price'] && $p->qty('ball') === 1, 'regle', "statut $s");
check('premier jouet acheté : un souvenir', (int) q1("SELECT COUNT(*) FROM pet_memories WHERE pet_id = ? AND memory_key = 'first_toy_bought'", [$p->petId]) === 1, 'historique');
$c0 = $p->coins();
[$s] = $p->json('/shop/buy', ['item' => 'ball']);
check('acheter deux fois le même jouet : refusé, solde inchangé', $s === 422 && $p->coins() === $c0 && $p->qty('ball') === 1, 'historique', "statut $s");

// ---- not enough coins; unknown items; bad types; no session; no token ----
exec_sql('UPDATE users SET coins = 3 WHERE id = ?', [$p->id]);
[$s] = $p->json('/shop/buy', ['item' => 'cake']);
check('pas assez de pièces : refusé, rien n\'est donné', $s === 422 && $p->coins() === 3 && $p->qty('cake') === 0, 'regle', "statut $s");
foreach (['un objet inconnu' => ['item' => 'dragon'], 'un objet en tableau' => ['item' => ['apple']], 'sans objet' => []] as $label => $body) {
    [$s] = $p->json('/shop/buy', $body);
    check("achat refusé : $label", $s === 422, 'securite', "statut $s");
}
[$s] = $p->json('/shop/buy', ['item' => 'apple'], 'faux');
check('achat sans le bon jeton : refusé (403)', $s === 403, 'securite');
[$s] = (new Player())->json('/shop/buy', ['item' => 'apple']);
check('achat sans être connecté : refusé (401)', $s === 401, 'securite');

// ---- decorations: buy, install, wrong slot, not owned, replace, remove ----
exec_sql('UPDATE users SET coins = 200 WHERE id = ?', [$p->id]);
[$s] = $p->json('/shop/buy', ['item' => 'rug_sun']);
check('acheter une décoration : payée, dans l\'inventaire', $s === 200 && $p->qty('rug_sun') === 1, 'regle', "statut $s");
[$s, $r] = $p->json('/room/place', ['item' => 'rug_sun']);
check('installer le tapis : il est à son emplacement', $s === 200 && ($r['decor']['rug'] ?? '') === 'rug_sun', 'historique', json_encode($r['decor'] ?? null));
check('première décoration installée : un souvenir', (int) q1("SELECT COUNT(*) FROM pet_memories WHERE pet_id = ? AND memory_key = 'first_decor_placed'", [$p->petId]) === 1, 'historique');
[$s] = $p->json('/room/place', ['item' => 'rug_sun', 'slot' => 'curtains']);
check('installer à un mauvais emplacement : refusé', $s === 422, 'regle', "statut $s");
[$s] = $p->json('/room/place', ['item' => 'rug_rose']);
check('installer une décoration non possédée : refusé', $s === 422, 'regle', "statut $s");
[$s] = $p->json('/room/place', ['item' => 'apple']);
check('installer un objet qui n\'est pas une décoration : refusé', $s === 422, 'regle', "statut $s");
$p->json('/shop/buy', ['item' => 'rug_rose']);
[$s, $r] = $p->json('/room/place', ['item' => 'rug_rose']);
check('remplacer : le nouveau tapis prend la place, l\'ancien reste dans l\'inventaire', ($r['decor']['rug'] ?? '') === 'rug_rose' && $p->qty('rug_sun') === 1, 'historique', json_encode($r['decor'] ?? null));
[$s, $r] = $p->json('/room/remove', ['slot' => 'rug']);
check('retirer : l\'emplacement est vide, la décoration est gardée', $s === 200 && !isset($r['decor']['rug']) && $p->qty('rug_rose') === 1, 'historique', "statut $s");
[$s] = $p->json('/room/remove', ['slot' => 'rug']);
check('retirer un emplacement vide : refusé', $s === 422, 'regle', "statut $s");
[$s] = $p->json('/room/remove', ['slot' => 'plafond']);
check('retirer d\'un emplacement inconnu : refusé', $s === 422, 'securite', "statut $s");
check('sept emplacements de décoration dans la chambre', count($room) === 7, 'historique', count($room) . ' : ' . implode(', ', array_keys($room)));

// ---- simultaneous purchases: never more than the coins allow ----
$q = Player::create('blob');
exec_sql('UPDATE users SET coins = ? WHERE id = ?', [$items['burger']['price'], $q->id]);
$codes = simultaneous($q, 8, '/shop/buy', ['item' => 'burger']);
check('8 achats simultanés avec de quoi en payer un seul : un seul burger, solde à 0', $q->qty('burger') === 1 && $q->coins() === 0 && count(array_filter($codes, fn ($c) => $c === 200)) === 1, 'historique', 'codes ' . implode(',', $codes));
$q2 = Player::create('flame');
exec_sql('UPDATE users SET coins = 500 WHERE id = ?', [$q2->id]);
simultaneous($q2, 6, '/shop/buy', ['item' => 'console']);
check('6 achats simultanés du même jouet : acheté et payé une seule fois', $q2->qty('console') === 1 && $q2->coins() === 500 - $items['console']['price'], 'historique', $q2->coins() . ' pièces');

// ---- the pages show the catalogue ----
[$s, $html] = $p->get('/shop');
$missing = array_filter(array_keys(array_filter($items, fn ($i) => isset($i['price']))), fn ($k) => !str_contains($html, $items[$k]['name']) && !str_contains($html, htmlspecialchars($items[$k]['name'], ENT_QUOTES)));
check('la boutique montre tous les objets achetables', $s === 200 && !$missing, 'regle', $missing ? 'manquent : ' . implode(', ', $missing) : '');
