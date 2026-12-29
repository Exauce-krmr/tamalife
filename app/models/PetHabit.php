<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Les habitudes que prend un animal (table `pet_habits`) : combien de fois (colonne `n`), et la dernière fois (`last_at`).
 */
class PetHabit extends Model
{
    protected $table = 'pet_habits';
    protected $primaryKey = 'habit';
    protected $keyType = 'string';
    public $incrementing = false;
    // la clé de la ligne : l'animal ET l'habitude
    protected array $compositeKey = ['pet_id', 'habit'];

    protected $casts = [
        'pet_id' => 'integer',
        'n' => 'integer',
        'last_at' => 'integer',
    ];

    public function pet(): BelongsTo
    {
        return $this->belongsTo(Pet::class);
    }
}
