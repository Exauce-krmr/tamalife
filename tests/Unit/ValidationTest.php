<?php
// The FORMAT rules of the data sent to the server (App\Validation\Rules, checked by InputCheck with Symfony Validator).
// Missing fields, wrong types, limits of length and unknown values. The rules of the game (enough coins, pet awake…) are
// tested elsewhere: they are not format rules.
use App\Validation\InputCheck;
use App\Validation\Rules;

/** The first error as [field, message], or null when the data is accepted. */
function firstFormatError(array $input, array $rules): ?array
{
    $error = InputCheck::firstError($input, $rules);
    return $error ? [$error->field, $error->message] : null;
}

const USERNAME_MESSAGE = 'Pseudo : 3 à 20 caractères (lettres, chiffres, _).';
const PASSWORD_MESSAGE = 'Mot de passe : entre 6 et 72 caractères.';

// ---------------- Inscription ----------------

/**
 * Given : Un pseudo, un mot de passe et une confirmation corrects (le pseudo a des espaces autour).
 * When  : On vérifie l'inscription.
 * Then  : Aucune erreur.
 */
test('Registration_WhenEverythingIsCorrect_IsAccepted', function () {
    // Arrange
    $input = ['username' => ' Mochi_1 ', 'password' => 'secret1', 'password_confirm' => 'secret1'];

    // Act
    $error = firstFormatError($input, Rules::registration($input));

    // Assert
    $this->assertNull($error);
});

/**
 * Given : Une inscription dont le pseudo est absent, vide, un tableau, trop court, trop long ou avec un caractère interdit.
 * When  : On vérifie l'inscription.
 * Then  : Le pseudo est refusé avec le message du pseudo.
 */
test('Registration_WhenUsernameIsInvalid_RefusesUsername', function (mixed $username) {
    // Arrange
    $input = ['password' => 'secret1', 'password_confirm' => 'secret1'];
    if ($username !== 'ABSENT') {
        $input['username'] = $username;
    }

    // Act
    $error = firstFormatError($input, Rules::registration($input));

    // Assert
    $this->assertSame(['username', USERNAME_MESSAGE], $error);
})->with([
    'absent' => ['ABSENT'],
    'vide' => [''],
    'espaces' => ['   '],
    'tableau' => [['mochi']],
    'nombre' => [12345],
    '2 caractères' => ['ab'],
    '21 caractères' => [str_repeat('a', 21)],
    'tiret' => ['mo-chi'],
    'accent' => ['éléonore'],
]);

/**
 * Given : Un pseudo de 3 ou de 20 caractères (les deux limites).
 * When  : On vérifie l'inscription.
 * Then  : Aucune erreur.
 */
test('Registration_WhenUsernameIsAtALimit_IsAccepted', function (string $username) {
    // Arrange
    $input = ['username' => $username, 'password' => 'secret1', 'password_confirm' => 'secret1'];

    // Act
    $error = firstFormatError($input, Rules::registration($input));

    // Assert
    $this->assertNull($error);
})->with(['3 caractères' => ['abc'], '20 caractères' => [str_repeat('a', 20)]]);

/**
 * Given : Un mot de passe trop court, trop long (en octets, comme bcrypt), absent ou qui n'est pas du texte.
 * When  : On vérifie l'inscription.
 * Then  : Le mot de passe est refusé.
 */
test('Registration_WhenPasswordHasWrongLength_RefusesPassword', function (mixed $password) {
    // Arrange
    $input = ['username' => 'mochi', 'password' => $password, 'password_confirm' => $password];

    // Act
    $error = firstFormatError($input, Rules::registration($input));

    // Assert
    $this->assertSame(['password', PASSWORD_MESSAGE], $error);
})->with([
    '5 caractères' => ['12345'],
    '73 octets' => [str_repeat('a', 73)],
    '37 « é » = 74 octets' => [str_repeat('é', 37)],
    'absent' => [null],
    'tableau' => [['secret1']],
]);

/**
 * Given : Un mot de passe de 6 caractères ou de 72 octets (les deux limites).
 * When  : On vérifie l'inscription.
 * Then  : Aucune erreur.
 */
test('Registration_WhenPasswordIsAtALimit_IsAccepted', function (string $password) {
    // Arrange
    $input = ['username' => 'mochi', 'password' => $password, 'password_confirm' => $password];

    // Act
    $error = firstFormatError($input, Rules::registration($input));

    // Assert
    $this->assertNull($error);
})->with(['6 caractères' => ['123456'], '72 octets' => [str_repeat('é', 36)]]);

/**
 * Given : Une confirmation différente du mot de passe.
 * When  : On vérifie l'inscription.
 * Then  : La confirmation est refusée.
 */
test('Registration_WhenConfirmationDiffers_RefusesConfirmation', function () {
    // Arrange
    $input = ['username' => 'mochi', 'password' => 'secret1', 'password_confirm' => 'secret2'];

    // Act
    $error = firstFormatError($input, Rules::registration($input));

    // Assert
    $this->assertSame(['password_confirm', 'Les mots de passe ne correspondent pas.'], $error);
});

// ---------------- Connexion et compte ----------------

/**
 * Given : Une connexion sans mot de passe, ou avec un pseudo qui est un tableau.
 * When  : On vérifie la connexion.
 * Then  : Le même message qu'un mauvais mot de passe (on ne dit pas ce qui est faux).
 */
test('Login_WhenFieldIsMissingOrNotText_GivesTheUsualMessage', function (array $input) {
    // Act
    $error = firstFormatError($input, Rules::login());

    // Assert
    $this->assertSame('Pseudo ou mot de passe incorrect.', $error[1]);
})->with([
    'mot de passe absent' => [['username' => 'mochi']],
    'pseudo tableau' => [['username' => ['mochi'], 'password' => 'secret1']],
    'pseudo trop long' => [['username' => str_repeat('a', 21), 'password' => 'secret1']],
]);

/**
 * Given : Un nouveau mot de passe identique à l'actuel.
 * When  : On vérifie le nouveau mot de passe.
 * Then  : Il est refusé.
 */
test('NewPassword_WhenSameAsCurrent_RefusesPassword', function () {
    // Arrange
    $input = ['current' => 'secret1', 'password' => 'secret1', 'confirm' => 'secret1'];

    // Act
    $error = firstFormatError($input, Rules::newPassword($input));

    // Assert
    $this->assertSame(['password', "Le nouveau mot de passe doit être différent de l'actuel."], $error);
});

/**
 * Given : Une confirmation qui ne correspond pas au nouveau mot de passe.
 * When  : On vérifie le nouveau mot de passe.
 * Then  : La confirmation est refusée.
 */
test('NewPassword_WhenConfirmationDiffers_RefusesConfirm', function () {
    // Arrange
    $input = ['current' => 'secret1', 'password' => 'secret2', 'confirm' => 'secret3'];

    // Act
    $error = firstFormatError($input, Rules::newPassword($input));

    // Assert
    $this->assertSame(['confirm', 'La confirmation ne correspond pas au nouveau mot de passe.'], $error);
});

/**
 * Given : Une demande de suppression sans le pseudo retapé.
 * When  : On vérifie la suppression du compte.
 * Then  : Le pseudo est demandé.
 */
test('AccountDeletion_WhenConfirmIsMissing_RefusesConfirm', function () {
    // Act
    $error = firstFormatError(['password' => 'secret1'], Rules::accountDeletion());

    // Assert
    $this->assertSame(['confirm', 'Écris exactement ton pseudo pour confirmer.'], $error);
});

// ---------------- Compagnon et jeu ----------------

/**
 * Given : Un nom d'une lettre (espaces autour ignorés), de 21 lettres ou absent.
 * When  : On vérifie l'adoption.
 * Then  : Le nom est refusé.
 */
test('Adoption_WhenNameHasWrongLength_RefusesName', function (mixed $name) {
    // Act
    $error = firstFormatError(['name' => $name, 'species' => 'kitty'], Rules::adoption());

    // Assert
    $this->assertSame(['name', 'Le nom doit faire entre 2 et 20 caractères.'], $error);
})->with(['1 lettre' => [' a '], '21 lettres' => [str_repeat('é', 21)], 'absent' => [null]]);

/**
 * Given : Une espèce qui n'existe pas.
 * When  : On vérifie l'adoption.
 * Then  : L'espèce est refusée.
 */
test('Adoption_WhenSpeciesIsUnknown_RefusesSpecies', function () {
    // Act
    $error = firstFormatError(['name' => 'Mochi', 'species' => 'dragon'], Rules::adoption());

    // Assert
    $this->assertSame(['species', 'Espèce invalide.'], $error);
});

/**
 * Given : Une action de jeu inconnue, absente ou envoyée comme un tableau.
 * When  : On vérifie l'action.
 * Then  : L'action est refusée.
 */
test('GameAction_WhenActionIsInvalid_RefusesAction', function (array $input) {
    // Act
    $error = firstFormatError($input, Rules::gameAction());

    // Assert
    $this->assertSame(['action', 'Action inconnue.'], $error);
})->with([
    'inconnue' => [['action' => 'fly']],
    'absente' => [[]],
    'tableau' => [['action' => ['feed']]],
]);

/**
 * Given : Les cinq actions connues, sans objet.
 * When  : On vérifie l'action.
 * Then  : Aucune erreur.
 */
test('GameAction_WhenActionIsKnown_IsAccepted', function (string $action) {
    // Act
    $error = firstFormatError(['action' => $action], Rules::gameAction());

    // Assert
    $this->assertNull($error);
})->with(['feed', 'play', 'clean', 'sleep', 'wake']);

/**
 * Given : Un objet envoyé comme un tableau, ou qui n'a pas la forme d'une clé.
 * When  : On vérifie l'action « nourrir ».
 * Then  : L'objet est refusé (le moteur ne reçoit jamais autre chose qu'une clé).
 */
test('GameAction_WhenItemIsNotAKey_RefusesItem', function (mixed $item) {
    // Act
    $error = firstFormatError(['action' => 'feed', 'item' => $item], Rules::gameAction());

    // Assert
    $this->assertSame(['item', "Cet objet ne convient pas à l'action."], $error);
})->with(['tableau' => [['apple']], 'majuscules' => ['APPLE'], 'trop long' => [str_repeat('a', 31)]]);

/**
 * Given : Un numéro de rêve qui n'est pas un nombre.
 * When  : On vérifie le geste sur le cauchemar.
 * Then  : Il est refusé.
 */
test('Dream_WhenEventIsNotANumber_RefusesEvent', function (mixed $event) {
    // Act
    $error = firstFormatError(['event' => $event], Rules::dream());

    // Assert
    $this->assertSame(['event', 'Rêve inconnu.'], $error);
})->with(['texte' => ['abc'], 'absent' => [null], 'tableau' => [[1]]]);

/**
 * Given : Un jeton de mini-jeu trop court.
 * When  : On vérifie la fin de partie.
 * Then  : Le jeton est refusé sans chercher la partie.
 */
test('MiniGameFinish_WhenTokenHasWrongForm_RefusesToken', function () {
    // Act
    $error = firstFormatError(['token' => 'abc', 'result' => []], Rules::miniGameFinish());

    // Assert
    $this->assertSame('token', $error[0]);
});

/**
 * Given : Un achat sans objet.
 * When  : On vérifie l'achat.
 * Then  : L'objet est refusé.
 */
test('Purchase_WhenItemIsMissing_RefusesItem', function () {
    // Act
    $error = firstFormatError([], Rules::purchase());

    // Assert
    $this->assertSame(['item', 'Objet inconnu.'], $error);
});
