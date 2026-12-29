<?php

use Illuminate\Database\Capsule\Manager as DB;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;

/**
 * Ce qui est propre à une décoration : son emplacement dans la chambre, et SOIT la place de son dessin, SOIT ses deux couleurs
 * (les rideaux gardent leur forme et changent de couleur).
 */
return new class extends Migration {
    public function up(): void
    {
        DB::schema()->create('decorations', function (Blueprint $t) {
            // la collation de la table des joueurs (les clés étrangères relient les deux) : sinon MariaDB les refuse
            $t->collation = DB::selectOne(
                "SELECT table_collation AS name FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'users'"
            )->name;
            $t->string('item_key', 30)->primary();
            $t->string('slot_key', 20);
            $t->unsignedSmallInteger('art_x')->nullable();
            $t->unsignedSmallInteger('art_y')->nullable();
            $t->unsignedSmallInteger('art_width')->nullable();
            $t->unsignedSmallInteger('art_height')->nullable();
            $t->char('main_color', 7)->nullable();       // « #8ec5ea »
            $t->char('fold_color', 7)->nullable();
            $t->foreign('item_key')->references('key')->on('items')->cascadeOnDelete()->cascadeOnUpdate();
            $t->foreign('slot_key')->references('key')->on('room_slots')->restrictOnDelete()->cascadeOnUpdate();
        });
    }

    public function down(): void
    {
        DB::schema()->dropIfExists('decorations');
    }
};
