<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * L'historique des tours (table `action_logs`) : chaque action du joueur, avec les besoins APRÈS l'action
 * et les pièces qu'elle a rapportées.
 */
class ActionLog extends Model
{
    protected $casts = [
        'pet_id' => 'integer',
        'turn_number' => 'integer',
        'occurred_at' => 'integer',
        'coins' => 'integer',
        'hunger' => 'integer',
        'happiness' => 'integer',
        'energy' => 'integer',
        'cleanliness' => 'integer',
        'health' => 'integer',
    ];

    public function pet(): BelongsTo
    {
        return $this->belongsTo(Pet::class);
    }
}
