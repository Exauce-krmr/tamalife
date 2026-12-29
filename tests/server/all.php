<?php
// Runs the server tests (started by tests/server/run.sh, which prepares the isolated database and the test web server).
// Arguments: names of files to run (e.g. "actions" for t_actions.php); none = all of them.
require __DIR__ . '/lib.php';

$files = glob(__DIR__ . '/t_*.php');
sort($files);
$only = array_slice($argv, 1);
if ($only) $files = array_values(array_filter($files, fn ($f) => in_array(substr(basename($f, '.php'), 2), $only, true)));

// Before ANY test, two checks that read only: the test web server must use the test database, or nothing runs.
//  1. it says which database its connection uses;
//  2. an account that exists ONLY in the test database can log in through it (a failed login writes nothing anywhere).
$probe = new Player();
[, $used] = $probe->get('/__test/database');
exec_sql('DELETE FROM users WHERE username = ?', ['sonde_isolement']);
exec_sql('INSERT INTO users (username, password_hash, coins) VALUES (?, ?, 0)', ['sonde_isolement', password_hash('sonde123', PASSWORD_DEFAULT)]);
$probe->get('/login');
[, , $to] = $probe->form('/login', ['username' => 'sonde_isolement', 'password' => 'sonde123']);
if (trim($used) !== $GLOBALS['TEST_DB'] || !str_ends_with($to, '/game') && !str_ends_with($to, '/pet/create')) {
    fwrite(STDERR, "REFUS : le serveur de test n'utilise pas {$GLOBALS['TEST_DB']} (il annonce « " . trim($used) . " », connexion de la sonde → $to). Aucun test lancé.\n");
    exit(2);
}
echo "Isolement vérifié : le serveur de test utilise {$GLOBALS['TEST_DB']}.\n";

$started = microtime(true);
foreach ($files as $file) {
    $GLOBALS['FILE'] = basename($file, '.php');
    $before = count($GLOBALS['RESULTS']);
    echo "-- {$GLOBALS['FILE']}\n";
    try {
        (static function (string $file): void { require $file; })($file);   // each file in its own scope
    } catch (\Throwable $e) {
        check('le fichier se termine sans erreur', false, 'securite', get_class($e) . ': ' . $e->getMessage() . ' @' . basename($e->getFile()) . ':' . $e->getLine());
    }
    $mine = array_slice($GLOBALS['RESULTS'], $before);
    printf("   %d/%d\n", count(array_filter($mine, fn ($r) => $r['ok'])), count($mine));
}

// ---- report ----
$all = $GLOBALS['RESULTS'];
$pass = array_filter($all, fn ($r) => $r['ok']);
echo "\n== Résultat : " . count($pass) . '/' . count($all) . ' vérifications en ' . round(microtime(true) - $started) . " s\n";
foreach (SOURCES as $key => $label) {
    $s = array_filter($all, fn ($r) => $r['source'] === $key);
    $ok = array_filter($s, fn ($r) => $r['ok']);
    printf("   %-26s %3d/%d prouvées aujourd'hui\n", $label, count($ok), count($s));
}
if ($fails = array_filter($all, fn ($r) => !$r['ok'])) {
    echo "\n== À vérifier (échecs : rien n'est corrigé ici, voir tests/server/README.md)\n";
    foreach ($fails as $r) echo "   [{$r['file']}] {$r['name']}" . ($r['detail'] !== '' ? "  ({$r['detail']})" : '') . "\n";
}
if (!empty($GLOBALS['UNTESTED'])) {
    echo "\n== Non vérifiable ici\n";
    foreach ($GLOBALS['UNTESTED'] as $u) echo "   [{$u['file']}] {$u['name']} : {$u['why']}\n";
}
exit(count($pass) === count($all) ? 0 : 1);
