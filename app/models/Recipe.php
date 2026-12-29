<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Un aliment qui se prépare sur la planche de la cuisine (table recipes), et la préparation : couper, empiler ou décorer. */
class Recipe extends Model
{
    protected $table = 'recipes';
    protected $primaryKey = 'item_key';
    protected $keyType = 'string';
    public $incrementing = false;

    public function item(): BelongsTo
    {
        return $this->belongsTo(Item::class, 'item_key', 'key');
    }
}
