<?php

namespace App\Validation;

use Symfony\Component\Validator\Validation;
use Symfony\Component\Validator\Validator\ValidatorInterface;

/**
 * Vérifie la FORME des données reçues avec Symfony Validator (composant seul, sans le framework Symfony).
 *
 * Trois sortes de vérifications, dans cet ordre, à trois endroits différents :
 *   1. autorisation : être connecté, jeton CSRF valide              -> Controller (requireLogin, checkCsrf), 401 / 403
 *   2. format       : champ présent, bon type, bonne longueur, valeur connue  -> ici, avec les règles de Rules, 422
 *   3. métier       : ce que le jeu permet (assez de pièces, animal réveillé, mot de passe actuel juste…)
 *                     -> GameEngine, MiniGames, Illness (GameException) et les contrôleurs de compte, 422
 * Le navigateur vérifie aussi certaines choses pour aider le joueur, mais le serveur ne s'y fie jamais.
 *
 * Utilisation :  $error = InputCheck::firstError($input, Rules::registration($input));
 *                if ($error) { ... $error->field, $error->message ... }
 */
final class InputCheck
{
    private static ?ValidatorInterface $validator = null;

    /**
     * Le premier champ qui ne respecte pas ses règles (dans l'ordre où les règles sont écrites), ou null si tout est correct.
     * Un champ absent vaut null : ses règles disent s'il est obligatoire.
     *
     * @param array<string, mixed> $input  les données reçues (formulaire ou JSON)
     * @param array<string, array<\Symfony\Component\Validator\Constraint>> $rules  champ => règles
     */
    public static function firstError(array $input, array $rules): ?FormatError
    {
        foreach ($rules as $field => $constraints) {
            $violations = self::validator()->validate($input[$field] ?? null, $constraints);
            if (count($violations) > 0) {
                return new FormatError($field, (string) $violations[0]->getMessage());
            }
        }
        return null;
    }

    /** Toutes les erreurs, un message par champ en faute (pour les tests et un futur formulaire qui les montrerait toutes). */
    public static function allErrors(array $input, array $rules): array
    {
        $errors = [];
        foreach ($rules as $field => $constraints) {
            $violations = self::validator()->validate($input[$field] ?? null, $constraints);
            if (count($violations) > 0) {
                $errors[$field] = (string) $violations[0]->getMessage();
            }
        }
        return $errors;
    }

    private static function validator(): ValidatorInterface
    {
        return self::$validator ??= Validation::createValidator();
    }
}
