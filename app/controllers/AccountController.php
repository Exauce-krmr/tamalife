<?php

namespace App\Controllers;

use App\Validation\Rules;
use App\Models\User;
use App\Services\Database;

/**
 * « Mon compte », dans les Réglages du jeu (pages/game.blade.php, resources/js/ui/settings.js) : changer le mot de passe,
 * supprimer le compte. Les réponses sont en JSON pour le panneau du jeu.
 *
 * Tout est vérifié ICI (le navigateur ne fait qu'afficher) : le joueur doit être connecté, envoyer le jeton CSRF
 * et donner son mot de passe actuel avant tout changement. Seul le compte de la session peut être modifié ou supprimé.
 */
class AccountController extends Controller
{
    /** POST /account/password { current, password, confirm } */
    public function password()
    {
        $user = $this->requireJsonLogin();
        $this->checkCsrf();
        $input = $this->input();

        // L'ordre compte : le mot de passe actuel d'abord (forme, puis justesse), ensuite le nouveau.
        $this->requireValidJson($input, Rules::currentPassword());
        if (!$this->currentPasswordMatches((int) $user['id'], $input['current'])) {
            $this->json(['error' => 'Mot de passe actuel incorrect.', 'field' => 'current'], 422);
        }
        $this->requireValidJson($input, Rules::newPassword($input));

        $user->update(['password_hash' => password_hash($input['password'], PASSWORD_DEFAULT)]);
        session_regenerate_id(true);
        $this->json(['ok' => true, 'message' => 'Mot de passe changé.']);
    }

    /**
     * POST /account/delete { password, confirm }
     *
     * Deux sécurités : le mot de passe actuel, et le pseudo tapé une seconde fois.
     * La session est fermée après la suppression ; le navigateur retourne à l'accueil.
     */
    public function delete()
    {
        $user = $this->requireJsonLogin();
        $this->checkCsrf();
        $input = $this->input();
        $userId = (int) $user['id'];

        $this->requireValidJson($input, Rules::accountDeletion());
        if (!$this->currentPasswordMatches($userId, $input['password'])) {
            $this->json(['error' => 'Mot de passe incorrect.', 'field' => 'password'], 422);
        }
        if ($input['confirm'] !== $user['username']) {
            $this->json(['error' => 'Écris exactement ton pseudo pour confirmer.', 'field' => 'confirm'], 422);
        }

        $deleted = $this->deleteAccount($userId);
        if (!$deleted) {
            $this->json(['error' => 'Compte introuvable.'], 404);
        }

        $_SESSION = [];
        session_destroy();
        $this->json(['ok' => true, 'redirect' => '/']);
    }

    /**
     * Supprime le compte dans une transaction. La ligne du joueur est d'abord verrouillée :
     * aucune action du jeu ne peut s'exécuter au même moment.
     */
    private function deleteAccount(int $userId): bool
    {
        $connection = Database::connection();
        $connection->beginTransaction();
        try {
            // toutes ses lignes partent avec lui (ON DELETE CASCADE : animaux, souvenirs, sac, décorations…)
            $user = User::findLocked($userId);
            $deleted = $user !== null && $user->delete();
            $connection->commit();
        } catch (\Throwable $exception) {
            $connection->rollBack();
            throw $exception;
        }

        return $deleted;
    }

    private function currentPasswordMatches(int $userId, string $password): bool
    {
        $user = User::find($userId);

        return $user && $password !== '' && password_verify($password, $user->password_hash);
    }
}
