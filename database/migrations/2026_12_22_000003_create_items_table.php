<?php

use Illuminate\Database\Capsule\Manager as DB;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;

/**
 * Le catalogue des objets du jeu : aliments, savons, oreiller, jouets et décorations.
 * Ce qui est propre à une sorte d'objet est dans sa table : item_effects, toys, decorations, recipes.
 * Contenu rempli par database/seeders/CatalogSeeder.php.
 */
return new class extends Migration {
    public function up(): void
    {
        DB::schema()->create('items', function (Blueprint $t) {
            // la collation de la table des joueurs (les clés étrangères relient les deux) : sinon MariaDB les refuse
            $t->collation = DB::selectOne(
                "SELECT table_collation AS name FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'users'"
            )->name;
            $t->string('key', 30)->primary();                         // la clé gardée par inventory et room_decor (« apple »)
            $t->enum('category', ['consumable', 'toy', 'decor']);     // s'use, se garde, ou s'installe dans la chambre
            $t->enum('type', ['food', 'soap', 'bed', 'toy', 'decor']); // le soin qui peut l'utiliser (ou « decor »)
            $t->string('name', 40);
            $t->string('icon', 30);                                   // icône Lucide
            $t->string('description', 160);
            $t->unsignedSmallInteger('price')->nullable();            // vide : ne s'achète pas (récompense d'affection)
            $t->unsignedTinyInteger('unlock_tier')->nullable();       // palier d'affection qui l'offre
            $t->unsignedSmallInteger('position');                     // l'ordre dans la boutique
        });
    }

    public function down(): void
    {
        DB::schema()->dropIfExists('items');
    }
};
