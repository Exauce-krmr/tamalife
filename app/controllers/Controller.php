<?php

namespace App\Controllers;

use App\Models\User;

use App\Validation\InputCheck;

/**
 * Contrôleur de base : les outils communs à tous les contrôleurs (redirection, connexion obligatoire,
 * vérification du jeton CSRF, lecture de la requête et réponse JSON).
 *
 * Les méthodes qui répondent (redirectTo, json) arrêtent le script : le code placé après elles ne s'exécute pas.
 */
class Controller extends \Leaf\Controller
{
    /** Redirige vers une autre adresse puis arrête le script. */
    protected function redirectTo(string $path): void
    {
        header('Location: ' . $path);
        exit;
    }

    /** À appeler en haut d'une page privée : rend le joueur connecté, sinon renvoie vers /login. */
    protected function requireLogin(): User
    {
        $user = current_user();
        if (!$user) {
            flash('error', 'Connecte-toi pour continuer.');
            $this->redirectTo('/login');
        }

        return $user;
    }

    /** Comme requireLogin(), mais pour les requêtes JSON : répond 401 au lieu de rediriger. */
    protected function requireJsonLogin(): User
    {
        $user = current_user();
        if (!$user) {
            $this->json(['error' => 'Non connecté.'], 401);
        }

        return $user;
    }

    /**
     * Vérifie le jeton CSRF (champ de formulaire « _token » ou en-tête « X-CSRF-Token »).
     * Une requête envoyée par fetch() reçoit une réponse JSON, un formulaire classique un court texte.
     */
    protected function checkCsrf(): void
    {
        $sentToken = $_POST['_token'] ?? $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
        $tokenIsValid = is_string($sentToken) && hash_equals(csrf_token(), $sentToken);
        if ($tokenIsValid) {
            return;
        }

        $message = 'Session expirée, recharge la page.';
        $sentByFetch = isset($_SERVER['HTTP_X_CSRF_TOKEN']);
        if ($sentByFetch) {
            $this->json(['error' => $message], 403);
        }

        http_response_code(403);
        exit($message);
    }

    /**
     * Une valeur de formulaire ou de JSON sous forme de texte. Ce qui n'est pas une chaîne (par exemple « name[]=x »
     * envoyé à la main, que PHP transforme en tableau) devient '' : la validation normale le refuse ensuite.
     */
    protected function text(mixed $value): string
    {
        return is_string($value) ? $value : '';
    }

    /**
     * Vérifie la forme des données d'une route JSON (règles de App\Validation\Rules). Au premier champ en faute, répond 422
     * avec le message et le nom du champ, puis arrête le script.
     */
    protected function requireValidJson(array $input, array $rules): void
    {
        $error = InputCheck::firstError($input, $rules);
        if ($error) {
            $this->json(['error' => $error->message, 'field' => $error->field], 422);
        }
    }

    /** Lit le corps de la requête : le JSON envoyé par fetch(), sinon le formulaire classique. */
    protected function input(): array
    {
        $body = file_get_contents('php://input') ?: '';
        $decodedJson = json_decode($body, true);

        return is_array($decodedJson) ? $decodedJson : $_POST;
    }

    /** Envoie une réponse JSON puis arrête le script. */
    protected function json(array $data, int $code = 200): void
    {
        http_response_code($code);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode($data, JSON_UNESCAPED_UNICODE);
        exit;
    }
}
