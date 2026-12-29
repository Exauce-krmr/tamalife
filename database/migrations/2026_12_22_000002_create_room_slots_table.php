<?php

use Illuminate\Database\Capsule\Manager as DB;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;

/**
 * Les emplacements de la chambre : un endroit fixe où UNE décoration peut être installée (tapis, rideaux, cadre…).
 * Contenu rempli par database/seeders/CatalogSeeder.php.
 */
return new class extends Migration {
    public function up(): void
    {
        DB::schema()->create('room_slots', function (Blueprint $t) {
            // la collation de la table des joueurs (les clés étrangères relient les deux) : sinon MariaDB les refuse
            $t->collation = DB::selectOne(
                "SELECT table_collation AS name FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'users'"
            )->name;
            $t->string('key', 20)->primary();
            $t->string('label', 40);                     // le nom montré au joueur
            $t->string('hint', 120);                     // où il se trouve, en une phrase
            $t->unsignedSmallInteger('position');        // l'ordre d'affichage
        });
    }

    public function down(): void
    {
        DB::schema()->dropIfExists('room_slots');
    }
};
