<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasManyThrough;
use Illuminate\Database\Eloquent\Relations\HasOne;

/**
 * Un joueur (table `users`) : pseudo, mot de passe haché, pièces d'or. Un joueur a eu un ou plusieurs animaux
 * (le plus récent est l'animal actif), possède des objets (son sac) et des décorations installées dans sa chambre.
 *
 *   $user->pet                  l'animal actif          $user->inventory    les lignes de son sac
 *   $user->ownedItems()         ['apple' => 3, ...]     $user->decorations  ce qui est installé dans sa chambre
 */
class User extends Model
{
    /** Le hachage du mot de passe n'apparaît jamais par accident dans un tableau ou une réponse JSON. */
    protected $hidden = ['password_hash'];
    protected $casts = [
        'id' => 'integer',
        'coins' => 'integer',
    ];

    public function pets(): HasMany
    {
        return $this->hasMany(Pet::class);
    }

    /** L'animal actif : le plus récent (vivant ou non). */
    public function pet(): HasOne
    {
        return $this->hasOne(Pet::class)->latestOfMany();
    }

    public function inventory(): HasMany
    {
        return $this->hasMany(Inventory::class);
    }

    public function decorations(): HasMany
    {
        return $this->hasMany(RoomDecor::class);
    }

    /** Les actions de tous ses animaux (pour les pièces gagnées par les soins). */
    public function actions(): HasManyThrough
    {
        return $this->hasManyThrough(ActionLog::class, Pet::class);
    }

    /** Les parties de mini-jeux de tous ses animaux. */
    public function miniGames(): HasManyThrough
    {
        return $this->hasManyThrough(MiniGame::class, Pet::class);
    }

    /** Le joueur, sa ligne verrouillée jusqu'à la fin de la transaction (SELECT ... FOR UPDATE) : ses achats s'attendent. */
    public static function findLocked(int $id): ?self
    {
        return static::query()->lockForUpdate()->find($id);
    }

    /** Ajoute des pièces (ou en retire si le montant est négatif) : un seul UPDATE coins = coins + montant, sûr à plusieurs. */
    public function addCoins(int $amount): void
    {
        $this->increment('coins', $amount);
    }

    // ---- Le sac ----

    /** ['apple' => 3, 'soap' => 1] : les objets possédés (quantité supérieure à 0). */
    public function ownedItems(): array
    {
        return $this->inventory()
            ->where('quantity', '>', 0)
            ->pluck('quantity', 'item_key')
            ->map(fn ($quantity) => (int) $quantity)
            ->all();
    }

    public function owns(string $itemKey): bool
    {
        return isset($this->ownedItems()[$itemKey]);
    }

    /**
     * Ajoute des exemplaires d'un objet. La ligne est créée si besoin (createOrFirst : sûr si deux requêtes la créent en même
     * temps), puis la quantité monte par un seul UPDATE quantity = quantity + n : aucun exemplaire n'est perdu.
     */
    public function addItem(string $itemKey, int $quantity): void
    {
        $row = $this->inventory()->createOrFirst(['item_key' => $itemKey], ['quantity' => 0]);
        $row->increment('quantity', $quantity);
    }

    /** Donne un objet qu'on ne possède qu'une fois (une récompense). Rend true seulement s'il vient vraiment d'être donné. */
    public function grantItem(string $itemKey): bool
    {
        $row = $this->inventory()->createOrFirst(['item_key' => $itemKey], ['quantity' => 1]);
        if ($row->wasRecentlyCreated) {
            return true;
        }
        // la ligne existait, peut-être vide (tout a été utilisé) : on la remonte à 1, une seule fois
        $updatedRows = $this->inventory()->where('item_key', $itemKey)->where('quantity', 0)->update(['quantity' => 1]);
        return $updatedRows === 1;
    }

    /** Utilise 1 exemplaire, en un seul UPDATE qui ne descend jamais sous 0. Rend false si le joueur n'en a plus. */
    public function useItem(string $itemKey): bool
    {
        $updatedRows = $this->inventory()
            ->where('item_key', $itemKey)
            ->where('quantity', '>', 0)
            ->decrement('quantity');

        return $updatedRows === 1;
    }

    // ---- La chambre ----

    /** ['rug' => 'rug_sun', 'frame' => 'frame_paw'] : les emplacements remplis. */
    public function installedDecor(): array
    {
        return $this->decorations()->pluck('item_key', 'slot')->all();
    }

    /** Les décorations posées depuis $since : elles sont « nouvelles » pour l'animal, qui peut aller les regarder. */
    public function decorPlacedSince(int $since): array
    {
        return $this->decorations()->where('placed_at', '>=', $since)->pluck('item_key', 'slot')->all();
    }
}
