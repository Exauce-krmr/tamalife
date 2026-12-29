<?php
// Entry of the TEST web server only (php -S 127.0.0.1:8099 tests/server/router.php, see tests/server/run.sh). The application is
// the same; only its database connection is opened HERE, on the isolated database, before the application starts.
//
// Why not a simple environment variable: outside production, Leaf (Core::loadApplicationEnv) erases the variables of $_ENV and
// reads .env again, so the application ended up on the database of the site (an incident while this tool was written: one test
// account, with no pet, was created in that database before the safety check of all.php stopped everything). The application
// opens its connection once per request (App\Services\Database::connection(), a singleton) and then reuses it: opening it here, first,
// makes every query of the request go to the test database, whatever happens to the environment afterwards.
const TEST_DB = 'tamalife_test';
require __DIR__ . '/../../vendor/autoload.php';
putenv('DB_DATABASE=' . TEST_DB);
$db = \App\Services\Database::connection()->selectOne('SELECT DATABASE() AS name')->name;
if ($db !== TEST_DB) { http_response_code(500); exit('REFUS : la connexion de test ne vise pas ' . TEST_DB); }

// a check for tests/server/all.php: the database of the connection the application will use
if (parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH) === '/__test/database') {
    header('Content-Type: text/plain');
    echo $db;
    return true;
}
return require __DIR__ . '/../../public/index.php';
