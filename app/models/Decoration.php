<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Ce qui est propre à une décoration (table decorations) : son emplacement, la place de son dessin ou ses couleurs. */
class Decoration extends Model
{
    protected $table = 'decorations';
    protected $primaryKey = 'item_key';
    protected $keyType = 'string';
    public $incrementing = false;

    public function item(): BelongsTo
    {
        return $this->belongsTo(Item::class, 'item_key', 'key');
    }

    public function slot(): BelongsTo
    {
        return $this->belongsTo(RoomSlot::class, 'slot_key', 'key');
    }
}
