<?php

namespace App\Controllers;

use App\Models\LoginAttempt;
use App\Models\User;
use App\Services\GameEngine;
use App\Validation\InputCheck;
use App\Validation\Rules;

/**
 * Inscription, connexion et déconnexion des joueurs.
 *
 * Les formulaires sont classiques (pas de JSON) : une erreur renvoie au formulaire avec un message flash,
 * et le pseudo est gardé pour ne pas avoir à le retaper. Les mots de passe ne sont jamais gardés.
 */
class AuthController extends Controller
{
    /** Code SQLSTATE d'une violation de contrainte : ici, le pseudo UNIQUE vient d'être pris. */
    private const DUPLICATE_ENTRY_CODE = '23000';

    public function showRegister()
    {
        $this->render('pages.register', [
            'error' => flash('error'),
            'old' => flash('old'),
            'user' => current_user(),
            'pet' => null,
            'kind' => '',
        ]);
    }

    public function register()
    {
        $this->checkCsrf();

        // 1. format (Rules::registration), 2. règle métier : le pseudo doit être libre. Jamais de confiance au navigateur.
        $formatError = InputCheck::firstError($_POST, Rules::registration($_POST));
        if ($formatError) {
            $this->refuseRegistration(trim($this->text($_POST['username'] ?? '')), $formatError->message);
        }
        $username = trim($_POST['username']);
        $password = $_POST['password'];
        if (User::where('username', $username)->exists()) {
            $this->refuseRegistration($username, 'Ce pseudo est déjà pris.');
        }

        // Le mot de passe est enregistré HACHÉ, jamais en clair.
        $config = GameEngine::config();
        try {
            $user = User::create([
                'username' => $username,
                'password_hash' => password_hash($password, PASSWORD_DEFAULT),
                'coins' => $config['start_coins'],
            ]);
        } catch (\PDOException $exception) {
            // Deux inscriptions simultanées avec le même pseudo : la base refuse la seconde.
            if ($exception->getCode() !== self::DUPLICATE_ENTRY_CODE) {
                throw $exception;
            }
            $this->refuseRegistration($username, 'Ce pseudo est déjà pris.');
        }

        foreach ($config['start_items'] as $itemKey => $quantity) {
            $user->addItem($itemKey, $quantity);
        }

        session_regenerate_id(true);
        $_SESSION['user_id'] = $user->id;
        flash('success', 'Bienvenue ' . $username . ' ! Ton compagnon t\'attend.');
        $this->redirectTo('/pet/create');
    }

    public function showLogin()
    {
        $this->render('pages.login', [
            'error' => flash('error'),
            'old' => flash('old'),
            'user' => current_user(),
            'pet' => null,
            'kind' => '',
        ]);
    }

    public function login()
    {
        $this->checkCsrf();
        $formatError = InputCheck::firstError($_POST, Rules::login());
        if ($formatError) {
            $this->refuseLogin(trim($this->text($_POST['username'] ?? '')), $formatError->message);
        }
        $username = trim($_POST['username']);
        $password = $_POST['password'];
        $now = time();

        // Trop d'échecs récents pour ce pseudo : la connexion est refusée un moment, même avec le bon mot de passe,
        // pour qu'essayer des mots de passe à la chaîne devienne très lent (LoginAttempt).
        if (LoginAttempt::tooMany($username, $now)) {
            $this->refuseLogin($username, "Trop d'essais pour ce pseudo. Réessaie dans quelques minutes.");
        }

        $user = User::where('username', $username)->first();
        $passwordMatches = $user !== null && password_verify($password, $user->password_hash);
        if (!$passwordMatches) {
            LoginAttempt::record($username, $_SERVER['REMOTE_ADDR'] ?? '', $now);
            $this->refuseLogin($username, 'Pseudo ou mot de passe incorrect.');
        }

        LoginAttempt::clear($username);
        session_regenerate_id(true);   // protège contre la fixation de session
        $_SESSION['user_id'] = $user->id;
        $this->redirectTo('/game');
    }

    public function logout()
    {
        $this->checkCsrf();
        $_SESSION = [];
        session_destroy();
        $this->redirectTo('/');
    }

    /** Retour au formulaire d'inscription avec un message ; le pseudo est gardé (jamais le mot de passe). */
    private function refuseRegistration(string $username, string $message): never
    {
        flash('error', $message);
        flash('old', $username);
        $this->redirectTo('/register');
        exit;
    }

    /** Retour au formulaire de connexion avec un message ; le pseudo est gardé (jamais le mot de passe). */
    private function refuseLogin(string $username, string $message): never
    {
        flash('error', $message);
        flash('old', $username);
        $this->redirectTo('/login');
        exit;
    }
}
