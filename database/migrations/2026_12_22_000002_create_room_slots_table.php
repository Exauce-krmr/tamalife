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
            // même collation que les tables des joueurs : sinon MariaDB refuse les clés étrangères
            $t->collation = DB::selectOne('SELECT @@collation_database AS name')->name;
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
