<?php

namespace App\Validation;

use App\Services\GameEngine;
use App\Services\Illness;
use Symfony\Component\Validator\Constraint;
use Symfony\Component\Validator\Constraints as Assert;

/**
 * TOUTES LES RÈGLES DE FORMAT des données envoyées au serveur, au même endroit (vérifiées par InputCheck).
 *
 * Une règle de format dit si une donnée a la bonne FORME : présente, du texte (pas un tableau), pas trop longue, une valeur
 * connue. Elle ne dit pas si l'action est permise : ça, ce sont les règles du jeu (GameEngine…) ou du compte (le mot de passe
 * actuel est-il le bon ?). Chaque formulaire ou route a sa fonction ; elles réutilisent les briques du bas du fichier.
 * Les messages sont ceux que le joueur voit : en français, courts, sans jargon.
 */
final class Rules
{
    /** Limite de bcrypt : password_hash ignore ce qui dépasse 72 octets. */
    public const MAX_PASSWORD_BYTES = 72;
    public const MIN_PASSWORD_BYTES = 6;
    /** Au-delà, ce n'est pas un mot de passe qu'un joueur a pu choisir : refusé sans le comparer. */
    private const MAX_TYPED_PASSWORD_BYTES = 4096;
    /** La clé d'un objet ou d'un emplacement : lettres minuscules, chiffres et _ (« apple », « wall_right »). */
    private const KEY_PATTERN = '/^[a-z0-9_]{1,30}$/';

    // ---------------- Compte ----------------

    /** Inscription : pseudo, mot de passe et sa confirmation. Le pseudo libre est une règle métier (AuthController). */
    public static function registration(array $input): array
    {
        $passwordMessage = 'Mot de passe : entre 6 et 72 caractères.';
        return [
            'username' => self::requiredText('Pseudo : 3 à 20 caractères (lettres, chiffres, _).', [
                new Assert\Regex(pattern: '/^[A-Za-z0-9_]{3,20}$/', message: 'Pseudo : 3 à 20 caractères (lettres, chiffres, _).', normalizer: 'trim'),
            ]),
            'password' => self::requiredText($passwordMessage, [self::newPasswordLength($passwordMessage)]),
            'password_confirm' => self::requiredText('Les mots de passe ne correspondent pas.', [
                new Assert\IdenticalTo(value: self::compared($input, 'password'), message: 'Les mots de passe ne correspondent pas.'),
            ]),
        ];
    }

    /** Connexion : un pseudo et un mot de passe tapés. Même message que pour un mauvais mot de passe (on ne dit pas lequel). */
    public static function login(): array
    {
        $message = 'Pseudo ou mot de passe incorrect.';
        return [
            'username' => self::requiredText($message, [new Assert\Length(max: 20, maxMessage: $message, normalizer: 'trim')]),
            'password' => self::requiredText($message, [self::typedPasswordLength($message)]),
        ];
    }

    /** Changement de mot de passe, étape 1 : le mot de passe actuel a la forme d'un mot de passe (sa justesse est vérifiée ensuite). */
    public static function currentPassword(): array
    {
        $message = 'Mot de passe actuel incorrect.';
        return ['current' => self::requiredText($message, [self::typedPasswordLength($message)])];
    }

    /** Changement de mot de passe, étape 2 : le nouveau (longueur, différent de l'actuel) et sa confirmation. */
    public static function newPassword(array $input): array
    {
        $lengthMessage = 'Nouveau mot de passe : entre 6 et 72 caractères.';
        $confirmMessage = 'La confirmation ne correspond pas au nouveau mot de passe.';
        return [
            'password' => self::requiredText($lengthMessage, [
                self::newPasswordLength($lengthMessage),
                new Assert\NotIdenticalTo(value: self::compared($input, 'current'), message: "Le nouveau mot de passe doit être différent de l'actuel."),
            ]),
            'confirm' => self::requiredText($confirmMessage, [
                new Assert\IdenticalTo(value: self::compared($input, 'password'), message: $confirmMessage),
            ]),
        ];
    }

    /** Suppression du compte : le mot de passe et le pseudo retapé (leur justesse est vérifiée ensuite). */
    public static function accountDeletion(): array
    {
        $confirmMessage = 'Écris exactement ton pseudo pour confirmer.';
        return [
            'password' => self::requiredText('Mot de passe incorrect.', [self::typedPasswordLength('Mot de passe incorrect.')]),
            'confirm' => self::requiredText($confirmMessage, [new Assert\Length(max: 20, maxMessage: $confirmMessage)]),
        ];
    }

    // ---------------- Compagnon ----------------

    /** Adoption : un nom de 2 à 20 caractères (espaces du bord ignorés) et une des cinq espèces. */
    public static function adoption(): array
    {
        $nameMessage = 'Le nom doit faire entre 2 et 20 caractères.';
        return [
            'name' => self::requiredText($nameMessage, [
                new Assert\Length(min: 2, max: 20, minMessage: $nameMessage, maxMessage: $nameMessage, normalizer: 'trim'),
            ]),
            'species' => self::oneOf(array_keys(GameEngine::config()['species']), 'Espèce invalide.'),
        ];
    }

    // ---------------- Jeu ----------------

    /** POST /game/action : une action connue, et peut-être un objet du sac. */
    public static function gameAction(): array
    {
        $actions = [...array_keys(GameEngine::config()['actions']), 'wake'];
        return [
            'action' => self::oneOf($actions, 'Action inconnue.'),
            'item' => self::optionalKey("Cet objet ne convient pas à l'action."),
        ];
    }

    /** POST /game/care : un des soins de l'armoire à pharmacie. */
    public static function care(): array
    {
        return ['care' => self::oneOf(array_values(Illness::config()['kinds']), 'Ce soin est inconnu.')];
    }

    /** POST /game/dream : le numéro du cauchemar touché. */
    public static function dream(): array
    {
        return ['event' => [new Assert\Sequentially([
            new Assert\NotBlank(message: 'Rêve inconnu.'),
            new Assert\Type(type: 'numeric', message: 'Rêve inconnu.'),
        ])]];
    }

    /** POST /game/interact : le geste, et selon le geste l'objet touché ou ce que l'animal a fait. */
    public static function interaction(): array
    {
        $message = 'Interaction inconnue.';
        return [
            'kind' => self::oneOf(['tap', 'caress', 'object', 'autonomy'], $message),
            'object' => self::optionalKey($message),
            'event' => self::optionalKey($message),
            'item' => self::optionalKey($message),
            'seconds' => [new Assert\Type(type: 'numeric', message: 'Durée invalide.')],
        ];
    }

    /** POST /shop/buy : la clé d'un objet (son existence dans le catalogue est vérifiée par GameEngine::buy). */
    public static function purchase(): array
    {
        return ['item' => self::requiredKey('Objet inconnu.')];
    }

    /** POST /room/place : la décoration et, si besoin, l'emplacement. */
    public static function decorPlacement(): array
    {
        return [
            'item' => self::requiredKey('Objet inconnu.'),
            'slot' => self::optionalKey('Emplacement inconnu.'),
        ];
    }

    /** POST /room/remove : l'emplacement à vider. */
    public static function decorRemoval(): array
    {
        return ['slot' => self::requiredKey('Emplacement inconnu.')];
    }

    /** POST /minigame/start : un des mini-jeux ; le niveau est facultatif (un niveau inconnu devient le niveau moyen). */
    public static function miniGameStart(): array
    {
        return [
            'game' => self::oneOf(array_keys(GameEngine::config()['minigames']['games']), 'Jeu inconnu.'),
            'level' => self::optionalKey('Niveau inconnu.'),
        ];
    }

    /** POST /minigame/finish : le jeton de la partie (32 caractères hexadécimaux) et ce que le navigateur a compté. */
    public static function miniGameFinish(): array
    {
        $tokenMessage = 'Cette partie est introuvable ou déjà terminée : pas de récompense.';
        return [
            'token' => self::requiredText($tokenMessage, [new Assert\Regex(pattern: '/^[0-9a-f]{32}$/', message: $tokenMessage)]),
            'result' => [new Assert\Type(type: 'array', message: 'Résultat impossible pour cette partie : il est refusé.')],
        ];
    }

    // ---------------- Briques réutilisées ----------------

    /**
     * Un texte obligatoire, puis ses règles propres. « Sequentially » s'arrête à la première règle non respectée : une règle de
     * longueur n'est jamais appliquée à un tableau.
     *
     * @param list<Constraint> $rules
     * @return list<Constraint>
     */
    private static function requiredText(string $message, array $rules = []): array
    {
        return [new Assert\Sequentially([
            new Assert\NotBlank(message: $message),
            new Assert\Type(type: 'string', message: $message),
            ...$rules,
        ])];
    }

    /** Un texte obligatoire qui doit être une des valeurs connues. */
    private static function oneOf(array $choices, string $message): array
    {
        return self::requiredText($message, [new Assert\Choice(choices: $choices, message: $message)]);
    }

    /** La clé obligatoire d'un objet ou d'un emplacement. */
    private static function requiredKey(string $message): array
    {
        return self::requiredText($message, [new Assert\Regex(pattern: self::KEY_PATTERN, message: $message)]);
    }

    /** Une clé facultative : absente ou vide, c'est permis ; sinon elle doit avoir la forme d'une clé. */
    private static function optionalKey(string $message): array
    {
        return [new Assert\Sequentially([
            new Assert\Type(type: 'string', message: $message),
            new Assert\Regex(pattern: '/^([a-z0-9_]{1,30})?$/', message: $message),
        ])];
    }

    /**
     * La valeur d'un autre champ, à laquelle on compare (une confirmation). Absent, il vaut '' : Symfony refuse une comparaison à
     * null, et l'erreur de ce champ absent est de toute façon donnée avant.
     */
    private static function compared(array $input, string $field): mixed
    {
        return $input[$field] ?? '';
    }

    /** Longueur d'un nouveau mot de passe, comptée en octets comme bcrypt. */
    private static function newPasswordLength(string $message): Assert\Length
    {
        return new Assert\Length(
            min: self::MIN_PASSWORD_BYTES,
            max: self::MAX_PASSWORD_BYTES,
            minMessage: $message,
            maxMessage: $message,
            countUnit: Assert\Length::COUNT_BYTES,
        );
    }

    /** Longueur maximale d'un mot de passe tapé pour se connecter ou confirmer. */
    private static function typedPasswordLength(string $message): Assert\Length
    {
        return new Assert\Length(max: self::MAX_TYPED_PASSWORD_BYTES, maxMessage: $message, countUnit: Assert\Length::COUNT_BYTES);
    }
}
