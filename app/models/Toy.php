<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Ce qui est propre à un jouet (table toys) : où l'animal joue, le trait qu'il nourrit, la place de son dessin. */
class Toy extends Model
{
    protected $table = 'toys';
    protected $primaryKey = 'item_key';
    protected $keyType = 'string';
    public $incrementing = false;

    public function item(): BelongsTo
    {
        return $this->belongsTo(Item::class, 'item_key', 'key');
    }
}
