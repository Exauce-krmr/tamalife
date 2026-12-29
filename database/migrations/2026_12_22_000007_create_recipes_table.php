<?php

use Illuminate\Database\Capsule\Manager as DB;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;

/**
 * Les aliments qui se préparent sur la planche de la cuisine, et comment. Les gestes de chaque préparation (couper, empiler,
 * décorer) sont du code : resources/js/kitchen/kitchen.js. Un aliment sans recette va directement dans la gamelle.
 */
return new class extends Migration {
    public function up(): void
    {
        DB::schema()->create('recipes', function (Blueprint $t) {
            // la collation de la table des joueurs (les clés étrangères relient les deux) : sinon MariaDB les refuse
            $t->collation = DB::selectOne(
                "SELECT table_collation AS name FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'users'"
            )->name;
            $t->string('item_key', 30)->primary();
            $t->enum('preparation', ['cut', 'stack', 'decorate']);
            $t->foreign('item_key')->references('key')->on('items')->cascadeOnDelete()->cascadeOnUpdate();
        });
    }

    public function down(): void
    {
        DB::schema()->dropIfExists('recipes');
    }
};
