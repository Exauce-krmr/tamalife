<?php

namespace App\Controllers;

use App\Validation\Rules;
use App\Services\GameException;
use App\Services\MiniGames;

/**
 * Les quatre mini-jeux : commencer une partie, puis la terminer.
 * Le navigateur ne fait que compter ; c'est le serveur (MiniGames) qui vérifie le résultat et donne la récompense.
 */
class MiniGameController extends Controller
{
    /** POST /minigame/start { "game": "ball" | "memory" | "treats" | "groom", "level": "easy" | "medium" | "hard" (memory seulement) } */
    public function start()
    {
        $user = $this->requireJsonLogin();
        $this->checkCsrf();
        $input = $this->input();
        $this->requireValidJson($input, Rules::miniGameStart());
        $game = $input['game'];
        $level = $this->text($input['level'] ?? '');

        try {
            $this->json(MiniGames::start((int) $user['id'], $game, $level));
        } catch (GameException $exception) {
            $this->json(['error' => $exception->getMessage()], 422);
        }
    }

    /** POST /minigame/finish { "token": "...", "result": { ...ce que le navigateur a compté... } } => état + résultat */
    public function finish()
    {
        $user = $this->requireJsonLogin();
        $this->checkCsrf();
        $input = $this->input();
        $this->requireValidJson($input, Rules::miniGameFinish());
        $token = $input['token'];
        $result = $input['result'] ?? [];

        try {
            $this->json(MiniGames::finish((int) $user['id'], $token, $result));
        } catch (GameException $exception) {
            $this->json(['error' => $exception->getMessage()], 422);
        }
    }
}
