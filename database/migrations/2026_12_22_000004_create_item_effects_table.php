<?php

use Illuminate\Database\Capsule\Manager as DB;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;

/** Le bonus d'un objet sur un besoin (ajouté à l'effet de base du soin, voir app/config/game.php). Une ligne par besoin. */
return new class extends Migration {
    public function up(): void
    {
        DB::schema()->create('item_effects', function (Blueprint $t) {
            // la collation de la table des joueurs (les clés étrangères relient les deux) : sinon MariaDB les refuse
            $t->collation = DB::selectOne(
                "SELECT table_collation AS name FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'users'"
            )->name;
            $t->string('item_key', 30);
            $t->enum('stat', ['hunger', 'happiness', 'energy', 'cleanliness', 'health']);
            $t->smallInteger('amount');                  // peut être négatif (le burger salit)
            $t->primary(['item_key', 'stat']);
            $t->foreign('item_key')->references('key')->on('items')->cascadeOnDelete()->cascadeOnUpdate();
        });
    }

    public function down(): void
    {
        DB::schema()->dropIfExists('item_effects');
    }
};
