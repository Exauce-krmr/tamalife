<?php
// Tools of the server tests (tests/server/run.sh starts everything; see tests/server/README.md).
//
// Every check says WHERE its expected behaviour comes from, so that the report can tell what is proven from what is only
// written somewhere:
//   'regle'      the rule as it is written in the code today (app/config/*.php, the services): the test proves the code does it
//   'historique' a behaviour described in the history of the project (docs/AI_USAGE.md, README.md) and once checked by the old
//                HTTP scripts that are not in the project any more: the test checks it is still true
//   'securite'   what a web application must do (refuse without a session, without a CSRF token, bad types...)
// A check that passes is PROVEN today. A check that fails is NOT corrected here (step A changes no rule): it is reported.

require __DIR__ . '/../../vendor/autoload.php';

use App\Services\GameEngine;

const SOURCES = ['regle' => 'règle du code', 'historique' => "décrit dans l'historique", 'securite' => 'sécurité attendue'];

// ---- safety: the tests only ever talk to a database whose name ends with _test (never the database of the site) ----
$GLOBALS['TEST_DB'] = getenv('DB_DATABASE') ?: '';
if (!str_ends_with($GLOBALS['TEST_DB'], '_test') || $GLOBALS['TEST_DB'] === (getenv('REAL_DB') ?: 'tamalife')) {
    fwrite(STDERR, "REFUS : les tests serveur ne tournent que sur une base *_test (reçu : '{$GLOBALS['TEST_DB']}').\n");
    exit(2);
}
$GLOBALS['BASE'] = rtrim(getenv('TEST_URL') ?: 'http://127.0.0.1:8099', '/');

/** The test database (its own connection; checked once more by asking the server which database it uses). */
function db(): PDO
{
    static $pdo = null;
    if ($pdo === null) {
        $pdo = new PDO(sprintf('mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4', getenv('DB_HOST') ?: 'db', getenv('DB_PORT') ?: '3306', $GLOBALS['TEST_DB']),
            getenv('DB_USERNAME') ?: '', getenv('DB_PASSWORD') ?: '', [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
        if ($pdo->query('SELECT DATABASE()')->fetchColumn() !== $GLOBALS['TEST_DB']) { fwrite(STDERR, "REFUS : mauvaise base.\n"); exit(2); }
    }
    return $pdo;
}
function q(string $sql, array $args = []): array { $s = db()->prepare($sql); $s->execute($args); return $s->fetchAll(); }
function q1(string $sql, array $args = []): mixed { $r = q($sql, $args); return $r ? array_values($r[0])[0] : null; }
function exec_sql(string $sql, array $args = []): void { db()->prepare($sql)->execute($args); }

// ---- the report ----
$GLOBALS['RESULTS'] = [];
/** One check. $source: 'regle' | 'historique' | 'securite'. */
function check(string $name, bool $ok, string $source, string $detail = ''): void
{
    $GLOBALS['RESULTS'][] = ['file' => $GLOBALS['FILE'] ?? '?', 'name' => $name, 'ok' => $ok, 'source' => $source, 'detail' => $detail];
    if (!$ok) echo "  ÉCHEC [" . SOURCES[$source] . "] $name" . ($detail !== '' ? "  ($detail)" : '') . "\n";
}
/** Something that could not be checked here (and why): listed apart, never counted as proven. */
function untested(string $name, string $why): void
{
    $GLOBALS['UNTESTED'][] = ['file' => $GLOBALS['FILE'] ?? '?', 'name' => $name, 'why' => $why];
}

// ---- a player: a browser with its own cookies ----
final class Player
{
    public string $jar;
    public ?int $id = null;
    public ?int $petId = null;
    public string $name = '';
    private string $token = '';
    public function __construct() { $this->jar = tempnam(sys_get_temp_dir(), 'tama'); }
    public function __destruct() { @unlink($this->jar); }

    /** One HTTP request. Returns [status, body, location]. Redirections are NOT followed (their target is checked). */
    public function http(string $method, string $path, array|string|null $body = null, array $headers = []): array
    {
        $c = curl_init($GLOBALS['BASE'] . $path);
        curl_setopt_array($c, [CURLOPT_RETURNTRANSFER => true, CURLOPT_HEADER => true, CURLOPT_COOKIEJAR => $this->jar,
            CURLOPT_COOKIEFILE => $this->jar, CURLOPT_CUSTOMREQUEST => $method, CURLOPT_TIMEOUT => 20]);
        if ($body !== null) curl_setopt($c, CURLOPT_POSTFIELDS, is_array($body) ? http_build_query($body) : $body);
        if ($headers) curl_setopt($c, CURLOPT_HTTPHEADER, $headers);
        $raw = curl_exec($c);
        $status = curl_getinfo($c, CURLINFO_HTTP_CODE);
        $size = curl_getinfo($c, CURLINFO_HEADER_SIZE);
        $head = substr((string) $raw, 0, $size); $text = substr((string) $raw, $size);
        preg_match('/^Location:\s*(\S+)/mi', $head, $m);
        if (preg_match('/name="csrf-token" content="([a-f0-9]+)"/', $text, $t)) $this->token = $t[1];
        return [$status, $text, $m[1] ?? ''];
    }
    public function get(string $path): array { return $this->http('GET', $path); }
    /** A form, as a browser sends it (with the token of the page, unless $withToken is false). */
    public function form(string $path, array $fields, bool $withToken = true): array
    {
        if ($withToken) { if ($this->token === '') $this->get('/about'); $fields['_token'] = $this->token; }
        return $this->http('POST', $path, $fields);
    }
    /** A JSON request, as the game sends it (fetch with X-CSRF-Token). Returns [status, decoded body]. */
    public function json(string $path, array|string $data, ?string $token = null): array
    {
        if ($this->token === '') $this->get('/about');
        [$s, $b] = $this->http('POST', $path, is_string($data) ? $data : json_encode($data),
            ['Content-Type: application/json', 'X-CSRF-Token: ' . ($token ?? $this->token)]);
        return [$s, json_decode($b, true) ?? ['_raw' => $b]];
    }
    public function token(): string { if ($this->token === '') $this->get('/about'); return $this->token; }

    /** A new account (and its pet if $species is given), like a new player. */
    public static function create(?string $species = 'kitty', string $petName = 'Gigi'): self
    {
        $p = new self();
        $p->name = 't' . substr(bin2hex(random_bytes(6)), 0, 10);
        $p->get('/register');
        $p->form('/register', ['username' => $p->name, 'password' => 'secret12', 'password_confirm' => 'secret12']);
        $p->id = (int) q1('SELECT id FROM users WHERE username = ?', [$p->name]);
        if ($species !== null) {
            $p->get('/pet/create');
            $p->form('/pet', ['name' => $petName, 'species' => $species]);
            $p->petId = (int) q1('SELECT id FROM pets WHERE user_id = ? AND is_alive = 1 ORDER BY id DESC LIMIT 1', [$p->id]);
        }
        return $p;
    }
    /** The pet as the server stores it. */
    public function pet(): array { return q('SELECT * FROM pets WHERE id = ?', [$this->petId])[0]; }
    /** Changes the pet directly in the test database (to put it in a situation), then the server catches up from now. */
    public function setPet(array $values): void
    {
        $sets = implode(', ', array_map(fn ($k) => "$k = ?", array_keys($values)));
        exec_sql("UPDATE pets SET $sets WHERE id = ?", [...array_values($values), $this->petId]);
    }
    /** Time passes: every moment stored for this pet goes back by $seconds (the server sees that much time gone). */
    public function rewind(int $seconds): void
    {
        foreach (['last_tick_at', 'activity_started_at', 'activity_ends_at', 'auto_sleep_after', 'illness_started_at', 'illness_ends_at', 'illness_cared_at', 'illness_last_end', 'last_interaction_at', 'nightmare_session'] as $col) {
            exec_sql("UPDATE pets SET $col = GREATEST(0, $col - ?) WHERE id = ? AND $col IS NOT NULL AND $col > 0", [$seconds, $this->petId]);
        }
        exec_sql('UPDATE pets SET created_at = created_at - INTERVAL ? SECOND WHERE id = ?', [$seconds, $this->petId]);
        foreach (['affection_log' => 'occurred_at', 'action_logs' => 'occurred_at', 'pet_memories' => 'occurred_at', 'pet_habits' => 'last_at'] as $t => $col) {
            exec_sql("UPDATE $t SET $col = GREATEST(0, $col - ?) WHERE pet_id = ? AND $col > 0", [$seconds, $this->petId]);
        }
        exec_sql('UPDATE minigame_sessions SET started_at = GREATEST(0, started_at - ?), finished_at = IF(finished_at IS NULL, NULL, GREATEST(0, finished_at - ?)) WHERE pet_id = ?', [$seconds, $seconds, $this->petId]);
    }
    public function coins(): int { return (int) q1('SELECT coins FROM users WHERE id = ?', [$this->id]); }
    public function qty(string $item): int { return (int) (q1('SELECT quantity FROM inventory WHERE user_id = ? AND item_key = ?', [$this->id, $item]) ?? 0); }
    public function state(): array { [, $b] = $this->http('GET', '/game/state'); return json_decode($b, true) ?? []; }
    public function act(string $action, ?string $item = null): array { return $this->json('/game/action', array_filter(['action' => $action, 'item' => $item], fn ($v) => $v !== null)); }
}

/** Runs several requests AT THE SAME TIME (curl_multi), as several tabs or a double click would. Returns the statuses. */
function simultaneous(Player $p, int $n, string $path, array $data): array
{
    $mh = curl_multi_init(); $hs = [];
    for ($i = 0; $i < $n; $i++) {
        $c = curl_init($GLOBALS['BASE'] . $path);
        curl_setopt_array($c, [CURLOPT_RETURNTRANSFER => true, CURLOPT_COOKIEFILE => $p->jar, CURLOPT_POST => true, CURLOPT_POSTFIELDS => json_encode($data),
            CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'X-CSRF-Token: ' . $p->token()], CURLOPT_TIMEOUT => 20]);
        curl_multi_add_handle($mh, $c); $hs[] = $c;
    }
    do { curl_multi_exec($mh, $running); curl_multi_select($mh); } while ($running);
    $out = array_map(fn ($c) => curl_getinfo($c, CURLINFO_HTTP_CODE), $hs);
    foreach ($hs as $c) curl_multi_remove_handle($mh, $c);
    curl_multi_close($mh);
    return $out;
}

/** The rules of the game, read from the code (app/config/game.php): the tests take their numbers there, never invent them. */
function rules(): array { return GameEngine::config(); }
function items(): array { return GameEngine::items(); }
