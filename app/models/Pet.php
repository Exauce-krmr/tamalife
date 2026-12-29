<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * Un animal (table `pets`). Un joueur peut avoir eu plusieurs animaux : le plus récent est l'animal actif ($user->pet).
 *
 * Les règles du jeu (App\Services\GameEngine, Bond, Illness, MiniGames) reçoivent CE modèle, le modifient, puis
 * l'enregistrent avec $pet->save(). Les casts transforment le texte de la base en nombres (les besoins sont décimaux, les
 * heures entières) et la personnalité en tableau.
 */
class Pet extends Model
{
    /** Les besoins : enregistrés avec 3 décimales (le temps réel les fait baisser par petits morceaux). */
    private const NEEDS = ['hunger', 'happiness', 'energy', 'cleanliness', 'health'];

    protected $casts = [
        'id' => 'integer',
        'user_id' => 'integer',
        'is_alive' => 'integer',
        'turn_count' => 'integer',
        'affection' => 'integer',
        'hunger' => 'float',
        'happiness' => 'float',
        'energy' => 'float',
        'cleanliness' => 'float',
        'health' => 'float',
        'last_tick_at' => 'integer',
        'last_interaction_at' => 'integer',
        'activity_auto' => 'integer',
        'auto_sleep_after' => 'integer',
        'activity_started_at' => 'integer',
        'activity_ends_at' => 'integer',
        'nightmare_session' => 'integer',
        'illness_started_at' => 'integer',
        'illness_ends_at' => 'integer',
        'illness_cared_at' => 'integer',
        'illness_last_end' => 'integer',
        'traits' => 'array',
    ];

    protected static function booted(): void
    {
        // avant chaque enregistrement : les besoins arrondis à 3 décimales
        static::saving(function (Pet $pet) {
            foreach (self::NEEDS as $need) {
                if ($pet->{$need} !== null) {
                    $pet->{$need} = round($pet->{$need}, 3);
                }
            }
        });
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function memories(): HasMany
    {
        return $this->hasMany(Memory::class);
    }

    public function actions(): HasMany
    {
        return $this->hasMany(ActionLog::class);
    }

    public function habits(): HasMany
    {
        return $this->hasMany(PetHabit::class);
    }

    public function affectionLogs(): HasMany
    {
        return $this->hasMany(AffectionLog::class);
    }

    public function miniGames(): HasMany
    {
        return $this->hasMany(MiniGame::class);
    }

    /**
     * L'animal actif d'un joueur : Pet::activeOf($userId)->first().
     * Dans une transaction, ->lockForUpdate() verrouille sa ligne : deux requêtes au même moment s'attendent.
     */
    public function scopeActiveOf(Builder $query, int $userId): Builder
    {
        return $query->where('user_id', $userId)->orderByDesc('id');
    }

    /** La personnalité découverte (['calm' => 12.5, ...]), vide au début. */
    public function traitScores(): array
    {
        return $this->traits ?? [];
    }

    /** Le journal : une action avec les besoins APRÈS elle, arrondis comme le joueur les voit. */
    public function logAction(string $action, ?string $itemKey, int $occurredAt, int $coins = 0): void
    {
        $this->actions()->create([
            'turn_number' => $this->turn_count,
            'action' => $action,
            'item_key' => $itemKey ?: null,
            'hunger' => (int) round($this->hunger),
            'happiness' => (int) round($this->happiness),
            'energy' => (int) round($this->energy),
            'cleanliness' => (int) round($this->cleanliness),
            'health' => (int) round($this->health),
            'occurred_at' => $occurredAt,
            'coins' => $coins,
        ]);
    }

    /**
     * Écrit un souvenir. Rend true seulement s'il est NOUVEAU : la clé unique (animal, souvenir) empêche de l'écrire deux fois
     * (createOrFirst : s'il existe déjà, il est seulement relu).
     */
    public function remember(string $memoryKey, int $occurredAt): bool
    {
        return $this->memories()
            ->createOrFirst(['memory_key' => $memoryKey], ['occurred_at' => $occurredAt])
            ->wasRecentlyCreated;
    }

    /** Ce dont l'animal se souvient déjà : les clés de ses souvenirs. */
    public function memoryKeys(): array
    {
        return $this->memories()->pluck('memory_key')->all();
    }
}
