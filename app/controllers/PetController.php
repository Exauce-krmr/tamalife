<?php

namespace App\Controllers;

use App\Models\User;
use App\Services\Database;
use App\Services\GameEngine;
use App\Validation\InputCheck;
use App\Validation\Rules;

/** L'adoption d'un animal : le formulaire, puis sa validation. Un joueur n'a qu'un seul animal vivant à la fois. */
class PetController extends Controller
{
    public function create()
    {
        $user = $this->requireLogin();
        $pet = $user->pet;

        $hasLivingPet = $pet && $pet['is_alive'];
        if ($hasLivingPet) {
            $this->redirectTo('/game');
        }

        $config = GameEngine::config();
        $this->render('pages.pet-create', [
            'species' => $config['species'],
            'info' => $config['species_info'],
            'previous' => $pet,   // l'animal disparu, s'il y en a un (pour un message)
            'error' => flash('error'),
        ]);
    }

    public function store()
    {
        $user = $this->requireLogin();
        $this->checkCsrf();

        $formatError = InputCheck::firstError($_POST, Rules::adoption());
        if ($formatError) {
            flash('error', $formatError->message);
            $this->redirectTo('/pet/create');
        }

        $startStats = GameEngine::config()['start_stats'];
        $this->adoptIfNoLivingPet((int) $user->id, trim($_POST['name']), $_POST['species'], $startStats);
        $this->redirectTo('/game');
    }

    /**
     * La ligne du joueur reste verrouillée pendant la vérification et la création : deux requêtes envoyées
     * au même moment (double clic, deux onglets) ne peuvent pas créer deux animaux vivants.
     */
    private function adoptIfNoLivingPet(int $userId, string $name, string $species, array $startStats): void
    {
        $connection = Database::connection();
        $connection->beginTransaction();
        try {
            $user = User::findLocked($userId);
            $currentPet = $user->pet;
            $hasLivingPet = $currentPet && $currentPet->is_alive;
            if (!$hasLivingPet) {
                $now = time();
                $user->pets()->create([
                    'name' => $name,
                    'species' => $species,
                    'last_tick_at' => $now,
                    'last_interaction_at' => $now,
                ] + $startStats);
            }
            $connection->commit();
        } catch (\Throwable $exception) {
            $connection->rollBack();
            throw $exception;
        }
    }
}
