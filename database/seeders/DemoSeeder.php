<?php

namespace Database\Seeders;

use App\Models\User;
use App\Services\GameEngine;
use Illuminate\Database\Seeder;

/**
 * Un compte de démonstration pour essayer le jeu tout de suite :  php leaf db:seed DemoSeeder
 *   pseudo « demo », mot de passe « demo1234 », un chaton nommé Mochi et le sac de départ d'un nouveau joueur.
 * C'est un compte de test (jamais un vrai joueur) ; relancé, le seeder ne crée rien de plus.
 */
class DemoSeeder extends Seeder
{
    public function run(): void
    {
        $config = GameEngine::config();

        $user = User::firstOrCreate(['username' => 'demo'], [
            'password_hash' => password_hash('demo1234', PASSWORD_DEFAULT),
            'coins' => $config['start_coins'],
        ]);
        if (!$user->wasRecentlyCreated) {
            return;
        }

        foreach ($config['start_items'] as $itemKey => $quantity) {
            $user->addItem($itemKey, $quantity);
        }
        $now = time();
        $user->pets()->create([
            'name' => 'Mochi',
            'species' => 'kitty',
            'last_tick_at' => $now,
            'last_interaction_at' => $now,
        ] + $config['start_stats']);
    }
}
