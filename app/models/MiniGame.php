<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Les parties de mini-jeux (table `minigame_sessions`). Le serveur ouvre chaque partie avec un jeton, et la récompense
 * au plus une fois, quand elle est terminée (App\Services\MiniGames vérifie le résultat).
 *
 * Statuts d'une partie : « open » (en cours), « done » (terminée et récompensée), « abandoned » (plus récompensable).
 */
class MiniGame extends Model
{
    protected $table = 'minigame_sessions';
    protected $casts = [
        'pet_id' => 'integer',
        'started_at' => 'integer',
        'finished_at' => 'integer',
        'coins' => 'integer',
        'food' => 'integer',
    ];

    public function pet(): BelongsTo
    {
        return $this->belongsTo(Pet::class);
    }
}
