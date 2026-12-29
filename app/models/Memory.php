<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Les souvenirs d'un animal (table `pet_memories`) : seulement des événements réels, chacun une seule fois.
 * Les textes des souvenirs sont dans app/config/memories.php ; la base ne garde que leur clé.
 */
class Memory extends Model
{
    protected $table = 'pet_memories';
    protected $casts = [
        'pet_id' => 'integer',
        'occurred_at' => 'integer',
    ];

    public function pet(): BelongsTo
    {
        return $this->belongsTo(Pet::class);
    }
}
