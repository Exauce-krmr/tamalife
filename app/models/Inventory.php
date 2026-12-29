<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Une ligne du sac d'un joueur (table `inventory`) : une clé d'objet et une quantité. La clé de la ligne est le joueur ET
 * l'objet. Le catalogue lui-même (noms, prix, effets) est dans les tables items, toys… : voir App\Services\Catalog.
 * On passe par le joueur : $user->ownedItems(), $user->addItem(), $user->useItem(), $user->grantItem().
 */
class Inventory extends Model
{
    protected $table = 'inventory';
    protected $primaryKey = 'item_key';
    protected $keyType = 'string';
    public $incrementing = false;
    protected array $compositeKey = ['user_id', 'item_key'];

    protected $casts = [
        'user_id' => 'integer',
        'quantity' => 'integer',
    ];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function item(): BelongsTo
    {
        return $this->belongsTo(Item::class, 'item_key', 'key');
    }
}
