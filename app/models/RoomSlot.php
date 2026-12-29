<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Relations\HasMany;

/** Un emplacement de la chambre (table room_slots) où UNE décoration peut être installée : tapis, rideaux, cadre… */
class RoomSlot extends Model
{
    protected $table = 'room_slots';
    protected $primaryKey = 'key';
    protected $keyType = 'string';
    public $incrementing = false;

    public function decorations(): HasMany
    {
        return $this->hasMany(Decoration::class, 'slot_key', 'key');
    }
}
