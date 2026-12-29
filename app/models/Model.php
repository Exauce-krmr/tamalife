<?php

namespace App\Models;

use App\Services\Database;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model as Eloquent;

/**
 * La base des modèles de TamaLife : Eloquent (illuminate/database), sans Laravel.
 *   - Eloquent démarre la première fois qu'un modèle est utilisé (App\Services\Database::connection), sur la connexion partagée.
 *   - Les dates des tables sont gérées par MariaDB elle-même (DEFAULT current_timestamp) : Eloquent ne les écrit pas.
 *   - Toutes les colonnes peuvent être remplies : les contrôleurs ne passent jamais un formulaire tel quel à un modèle,
 *     ils le valident d'abord.
 *   - Quelques tables ont une clé faite de deux colonnes (le sac : joueur + objet). Eloquent ne connaît qu'une colonne de clé :
 *     un modèle de ces tables donne ses colonnes dans $compositeKey, et save() / delete() les utilisent toutes.
 */
abstract class Model extends Eloquent
{
    public $timestamps = false;
    protected $guarded = [];

    /** Les colonnes de la clé, quand elle en a plusieurs (sinon vide : la clé est $primaryKey). */
    protected array $compositeKey = [];

    protected static function boot(): void
    {
        Database::connection();
        parent::boot();
    }

    /** La ligne à mettre à jour ou à supprimer : toutes les colonnes de la clé, avec leurs valeurs lues dans la base. */
    protected function setKeysForSaveQuery($query): Builder
    {
        if ($this->compositeKey === []) {
            return parent::setKeysForSaveQuery($query);
        }
        foreach ($this->compositeKey as $column) {
            $query->where($column, $this->getOriginal($column) ?? $this->getAttribute($column));
        }
        return $query;
    }
}
