<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

/**
 * Un objet du catalogue (table items) : aliment, savon, oreiller, jouet ou décoration.
 * Ce qui est propre à une sorte d'objet est dans une table liée : ses effets, son jouet, sa décoration, sa recette.
 * Le jeu ne lit pas ce modèle directement : il passe par App\Services\Catalog, qui charge tout le catalogue une seule fois.
 */
class Item extends Model
{
    protected $table = 'items';
    protected $primaryKey = 'key';
    protected $keyType = 'string';
    public $incrementing = false;

    public function effects(): HasMany
    {
        return $this->hasMany(ItemEffect::class, 'item_key', 'key');
    }

    public function toy(): HasOne
    {
        return $this->hasOne(Toy::class, 'item_key', 'key');
    }

    public function decoration(): HasOne
    {
        return $this->hasOne(Decoration::class, 'item_key', 'key');
    }

    public function recipe(): HasOne
    {
        return $this->hasOne(Recipe::class, 'item_key', 'key');
    }
}
