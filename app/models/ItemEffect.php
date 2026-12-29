<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Le bonus d'un objet sur un besoin (table item_effects) : « la pomme donne +10 de faim ». */
class ItemEffect extends Model
{
    protected $table = 'item_effects';
    protected $primaryKey = 'stat';
    protected $keyType = 'string';
    public $incrementing = false;
    // la clé de la ligne : l'objet ET le besoin
    protected array $compositeKey = ['item_key', 'stat'];

    public function item(): BelongsTo
    {
        return $this->belongsTo(Item::class, 'item_key', 'key');
    }
}
