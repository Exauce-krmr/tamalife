<?php

namespace App\Validation;

/** Une donnée envoyée qui n'a pas la bonne forme : le champ concerné et le message à montrer au joueur. */
final readonly class FormatError
{
    public function __construct(
        public string $field,
        public string $message,
    ) {
    }
}
