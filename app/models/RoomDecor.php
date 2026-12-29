<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Une décoration installée dans la chambre d'un joueur (table `room_decor`) : un emplacement (le tapis, le cadre…) et l'objet
 * qui s'y trouve. La clé de la ligne est le joueur ET l'emplacement : un seul objet par emplacement.
 * On passe par le joueur : $user->decorations(), $user->installedDecor().
 */
class RoomDecor extends Model
{
    protected $table = 'room_decor';
    protected $primaryKey = 'slot';
    protected $keyType = 'string';
    public $incrementing = false;
    protected array $compositeKey = ['user_id', 'slot'];

    protected $casts = [
        'user_id' => 'integer',
        'placed_at' => 'integer',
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
