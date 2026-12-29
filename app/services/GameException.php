<?php

namespace App\Services;

/**
 * A "normal" game error (e.g. not enough coins).
 * Its message is shown to the player (in French).
 */
class GameException extends \RuntimeException
{
}
