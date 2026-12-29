<?php

namespace App\Controllers;

use App\Validation\Rules;
use App\Models\User;
use App\Services\Catalog;
use App\Services\GameEngine;
use App\Services\GameException;

/** La boutique, le sac du joueur et les décorations de la chambre. */
class ShopController extends Controller
{
    public function shop()
    {
        $user = $this->requireLogin();
        // Les récompenses des paliers d'affection déjà atteints doivent être dans le sac avant l'affichage.
        GameEngine::unlockRewards((int) $user['id']);
        $this->render('pages.shop', $this->catalogPageData($user));
    }

    public function inventory()
    {
        $user = $this->requireLogin();
        GameEngine::unlockRewards((int) $user['id']);
        $this->render('pages.inventory', $this->catalogPageData($user));
    }

    /** POST /shop/buy { "item": "apple" } => { coins, inventory, events, message } */
    public function buy()
    {
        $user = $this->requireJsonLogin();
        $this->checkCsrf();
        $input = $this->input();
        $this->requireValidJson($input, Rules::purchase());
        $itemKey = $input['item'];

        try {
            $this->json(GameEngine::buy((int) $user['id'], $itemKey));
        } catch (GameException $exception) {
            $this->json(['error' => $exception->getMessage()], 422);
        }
    }

    /** POST /room/place { "item": "rug_sun", "slot": "rug" (facultatif) } => { decor, events, message } */
    public function place()
    {
        $user = $this->requireJsonLogin();
        $this->checkCsrf();
        $input = $this->input();
        $this->requireValidJson($input, Rules::decorPlacement());
        $itemKey = $input['item'];
        $slot = $this->text($input['slot'] ?? '');

        try {
            $this->json(GameEngine::placeDecor((int) $user['id'], $itemKey, $slot));
        } catch (GameException $exception) {
            $this->json(['error' => $exception->getMessage()], 422);
        }
    }

    /** POST /room/remove { "slot": "rug" } => { decor, events, message } */
    public function remove()
    {
        $user = $this->requireJsonLogin();
        $this->checkCsrf();
        $input = $this->input();
        $this->requireValidJson($input, Rules::decorRemoval());
        $slot = $input['slot'];

        try {
            $this->json(GameEngine::removeDecor((int) $user['id'], $slot));
        } catch (GameException $exception) {
            $this->json(['error' => $exception->getMessage()], 422);
        }
    }

    /** Ce dont la boutique et le sac ont besoin : le catalogue, ce que possède le joueur et sa chambre. */
    private function catalogPageData(User $user): array
    {
        return [
            'items' => GameEngine::items(),
            'owned' => $user->ownedItems(),
            'decor' => $user->installedDecor(),
            'slots' => Catalog::roomSlots(),
            'tiers' => GameEngine::config()['bond']['tiers'],
        ];
    }
}
