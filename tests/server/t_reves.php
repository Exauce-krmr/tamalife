<?php
// Dreams and nightmares (app/services/Dreams.php, GameEngine::dispelNightmare). Nothing is stored: the events of a sleep are
// computed from the pet and the start of the sleep. History: « t_dreams » (30 old checks: calendrier identique à une réplique,
// animal éveillé sans rêve, au plus un cauchemar par sommeil, au moins 25 min entre deux, dissiper un rêve ordinaire ne fait rien,
// dissiper un cauchemar est accepté une fois, 8 touches simultanées : une seule compte, événements invalides refusés, bonus
// unique à la fin complète du sommeil).
use App\Services\Dreams;

$D = rules()['dreams'];

// ---- the schedule: computed, the same every time, rare, spaced ----
$ok = true; $nightmares = 0; $sleeps = 0; $gaps = true;
for ($start = 1_700_000_000; $start < 1_700_000_000 + 400 * 7919; $start += 7919) {
    $end = $start + 6 * 3600;
    $a = Dreams::schedule(42, $start, $end);
    $ok = $ok && $a === Dreams::schedule(42, $start, $end);
    $n = count(array_filter($a, fn ($e) => $e['nightmare']));
    if ($n > 1) $gaps = false;
    $nightmares += $n; $sleeps++;
    $plain = array_values(array_filter($a, fn ($e) => !$e['nightmare']));
    for ($i = 1; $i < count($plain); $i++) if ($plain[$i]['at'] - $plain[$i - 1]['at'] < $D['min_gap'] * 0.6) $gaps = false;
    foreach ($a as $e) if ($e['at'] < $start + $D['first_after'] * 0.99 || $e['until'] > $end + $D['nightmare_seconds']) $gaps = false;
}
check('le calendrier d\'un sommeil est toujours le même (calculé, rien de stocké)', $ok, 'historique');
check('au plus un cauchemar par sommeil, rêves espacés, rien dans les premières minutes', $gaps, 'historique');
$rate = $nightmares / $sleeps;
check("cauchemars rares : environ {$D['nightmare_chance']} des longs sommeils", abs($rate - $D['nightmare_chance']) < 0.08, 'regle', round($rate, 3) . " sur $sleeps sommeils");
check('un sommeil court (moins d\'une heure) n\'a jamais de cauchemar', !array_filter(Dreams::schedule(42, 1_700_000_000, 1_700_000_000 + 3000), fn ($e) => $e['nightmare']), 'regle');

// ---- an awake pet has no dream; a sleeping pet gets its upcoming dreams ----
$p = Player::create('kitty');
$p->setPet(['energy' => 20, 'last_tick_at' => time()]);
check('éveillé : aucun rêve dans l\'état', ($p->state()['activity']['type'] ?? '') === 'none', 'historique');

// put it to sleep at a moment whose schedule has a nightmare happening NOW (searched with the same function as the server)
$find = function (int $petId, int $length): ?array {
    // a nightmare falls between 30 % and 75 % of the sleep: only the starts in that range can have one happening now
    for ($start = time() - (int) (0.3 * $length) + 30; $start > time() - (int) (0.75 * $length) - 200; $start--) {
        foreach (Dreams::schedule($petId, $start, $start + $length) as $e) {
            if ($e['nightmare'] && $e['at'] <= time() - 2 && $e['until'] >= time() + 30) return [$start, $e];
        }
    }
    return null;
};
$length = 6 * 3600;
[$start, $event] = $find($p->petId, $length) ?? [null, null];
if ($start === null) {
    untested('dissiper un cauchemar en cours', 'aucun calendrier trouvé avec un cauchemar maintenant (ne devrait pas arriver)');
} else {
    $p->setPet(['activity' => 'sleep', 'activity_started_at' => $start, 'activity_ends_at' => $start + $length, 'activity_auto' => 0, 'energy' => 30, 'last_tick_at' => time(), 'nightmare_session' => null]);
    $st = $p->state();
    check('endormi : les rêves à venir sont dans l\'état', isset($st['activity']['dreams']) && in_array($event['id'], array_column($st['activity']['dreams'], 'id'), true), 'regle');
    $plain = array_values(array_filter(Dreams::schedule($p->petId, $start, $start + $length), fn ($e) => !$e['nightmare']));
    if ($plain) {
        [$s, $r] = $p->json('/game/dream', ['event' => $plain[0]['id']]);
        check('dissiper un rêve ordinaire : rien ne se passe', $s === 200 && ($r['dispelled'] ?? null) === false, 'historique', json_encode($r['dispelled'] ?? $r));
    }
    $codes = simultaneous($p, 8, '/game/dream', ['event' => $event['id']]);
    check('8 touches simultanées sur le cauchemar : il est dissipé une seule fois', (int) $p->pet()['nightmare_session'] === $start && (int) q1("SELECT COUNT(*) FROM pet_memories WHERE pet_id = ? AND memory_key = 'first_nightmare'", [$p->petId]) === 1, 'historique', 'codes ' . implode(',', $codes));
    [$s, $r] = $p->json('/game/dream', ['event' => $event['id']]);
    check('le même cauchemar une seconde fois : plus rien', ($r['dispelled'] ?? null) === false, 'historique');
    // the bonus comes only with a COMPLETE sleep
    $e0 = (float) $p->pet()['energy'];
    $p->rewind($start + $length - time() + 60);
    $st = $p->state();
    $end = array_values(array_filter($st['events'] ?? [], fn ($e) => $e['type'] === 'sleep_end'))[0] ?? null;
    check('sommeil complet après un cauchemar dissipé : le petit bonus du rêve est donné', $end && !empty($end['nightmare_bonus']), 'historique', json_encode($end));
}
foreach (['un texte' => 'abc', 'un tableau' => [1], 'un nombre négatif' => -3, 'un décimal' => 3.7, 'absent' => null] as $label => $value) {
    $q = Player::create('blob');
    [$s] = $q->json('/game/dream', $value === null ? [] : ['event' => $value]);
    check("rêve demandé avec $label : réponse propre, aucun effet", in_array($s, [200, 422], true) && (int) ($q->pet()['nightmare_session'] ?? 0) === 0, 'securite', "statut $s");
}
