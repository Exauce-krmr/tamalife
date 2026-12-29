<?php

namespace App\Controllers;

use App\Validation\Rules;
use App\Models\Pet;
use App\Services\GameEngine;
use App\Services\GameException;

/**
 * La page du jeu et les adresses JSON qui valident chaque geste du joueur.
 *
 * Le contrôleur ne fait que lire la requête et répondre : les règles sont dans GameEngine. Une règle du jeu
 * non respectée (GameException) devient une réponse 422 avec le message à montrer au joueur.
 */
class GameController extends Controller
{
    private const SECONDS_PER_DAY = 86400;

    public function show()
    {
        $user = $this->requireLogin();
        $userId = (int) $user['id'];

        // Les récompenses des paliers d'affection sont données une fois pour toutes, puis le temps passé
        // depuis la dernière visite est rattrapé avant d'afficher l'animal.
        GameEngine::unlockRewards($userId);
        $state = GameEngine::sync($userId);
        if (!$state) {
            $this->redirectTo('/pet/create');
        }

        $this->render('pages.game', [
            'state' => $state,
            'daysTogether' => $this->daysTogether($userId),
            'cfg' => GameEngine::config(),
            'items' => GameEngine::items(),
        ]);
    }

    /** GET /game/state => l'état actuel (JSON). Demandé par la page ouverte chaque minute et quand l'onglet redevient visible. */
    public function state()
    {
        $user = $this->requireJsonLogin();
        $state = GameEngine::sync((int) $user['id']);
        if (!$state) {
            $this->json(['error' => "Tu n'as pas d'animal."], 404);
        }

        $this->json($state);
    }

    /** POST /game/interact { "kind": "tap" | "caress" | "object" | "autonomy", "object": "...", "event": "..." } => état + réaction */
    public function interact()
    {
        $user = $this->requireJsonLogin();
        $this->checkCsrf();
        $input = $this->input();
        $this->requireValidJson($input, Rules::interaction());

        $details = [
            'object' => $this->text($input['object'] ?? ''),
            'event' => $this->text($input['event'] ?? ''),
            'item' => $this->text($input['item'] ?? ''),
            'seconds' => is_numeric($input['seconds'] ?? null) ? (int) $input['seconds'] : 0,
        ];

        try {
            $state = GameEngine::interact((int) $user['id'], $this->text($input['kind'] ?? ''), $details);
            $this->json($state);
        } catch (GameException $exception) {
            $this->json(['error' => $exception->getMessage()], 422);
        }
    }

    /** POST /game/dream { "event": n } => état + « dispelled » (le joueur a touché la bulle d'un cauchemar) */
    public function dream()
    {
        $user = $this->requireJsonLogin();
        $this->checkCsrf();
        $input = $this->input();

        $this->requireValidJson($input, Rules::dream());

        try {
            $this->json(GameEngine::dispelNightmare((int) $user['id'], (int) $input['event']));
        } catch (GameException $exception) {
            $this->json(['error' => $exception->getMessage()], 422);
        }
    }

    /** POST /game/action { "action": "feed" | "play" | "clean" | "sleep" | "wake", "item": "apple" } => nouvel état (JSON) */
    public function act()
    {
        $user = $this->requireJsonLogin();
        $this->checkCsrf();
        $input = $this->input();

        // « item » est facultatif ; s'il est envoyé, c'est la clé d'un objet (jamais un tableau, qui ferait planter le moteur).
        $this->requireValidJson($input, Rules::gameAction());
        $itemKey = ($input['item'] ?? '') === '' ? null : $input['item'];

        try {
            $state = GameEngine::play((int) $user['id'], $input['action'], $itemKey);
            $this->json($state);
        } catch (GameException $exception) {
            $this->json(['error' => $exception->getMessage()], 422);
        }
    }

    /** POST /game/care { "care": "tisane" | "compress" | "syrup" } => nouvel état (un soin gratuit de l'armoire à pharmacie, pour un animal malade) */
    public function care()
    {
        $user = $this->requireJsonLogin();
        $this->checkCsrf();
        $input = $this->input();

        $this->requireValidJson($input, Rules::care());

        try {
            $this->json(GameEngine::care((int) $user['id'], $input['care']));
        } catch (GameException $exception) {
            $this->json(['error' => $exception->getMessage()], 422);
        }
    }

    /**
     * Depuis combien de jours le joueur et son animal vivent ensemble (au moins 1, le jour de l'adoption compte).
     * Affiché sur la carte d'adieu si l'animal s'en va ; c'est une date, donc lue une seule fois ici.
     */
    private function daysTogether(int $userId): int
    {
        $pet = Pet::activeOf($userId)->first();
        $adoptedAt = strtotime((string) ($pet['created_at'] ?? 'now'));
        $fullDaysSinceAdoption = (int) floor((time() - $adoptedAt) / self::SECONDS_PER_DAY);

        return max(1, $fullDaysSinceAdoption + 1);
    }
}
