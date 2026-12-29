<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Chaque gain d'affection (table `affection_log`). Sert à rendre moins généreux un même geste répété
 * et à appliquer la limite quotidienne d'affection.
 */
class AffectionLog extends Model
{
    protected $table = 'affection_log';
    protected $casts = [
        'pet_id' => 'integer',
        'points' => 'integer',
        'occurred_at' => 'integer',
    ];

    public function pet(): BelongsTo
    {
        return $this->belongsTo(Pet::class);
    }
}
