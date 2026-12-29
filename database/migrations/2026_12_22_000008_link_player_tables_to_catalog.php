<?php

use Illuminate\Database\Capsule\Manager as DB;
use Illuminate\Database\Migrations\Migration;
use Database\Seeders\CatalogSeeder;
use Illuminate\Database\Schema\Blueprint;

/**
 * Relie les tables des joueurs au catalogue : un sac ou une chambre ne peut garder qu'un objet qui existe, et un objet possédé
 * par un joueur ne peut pas être retiré du catalogue. Les colonnes et les données ne changent pas ; down() retire les liens.
 * Le catalogue est rempli juste avant (database/seeders/CatalogSeeder.php) : les objets déjà possédés doivent y exister.
 */
return new class extends Migration {
    public function up(): void
    {
        (new CatalogSeeder())->run();
        DB::schema()->table('inventory', function (Blueprint $t) {
            $t->foreign('item_key')->references('key')->on('items')->restrictOnDelete()->cascadeOnUpdate();
        });
        DB::schema()->table('room_decor', function (Blueprint $t) {
            $t->foreign('item_key')->references('key')->on('items')->restrictOnDelete()->cascadeOnUpdate();
            $t->foreign('slot')->references('key')->on('room_slots')->restrictOnDelete()->cascadeOnUpdate();
        });
    }

    public function down(): void
    {
        DB::schema()->table('room_decor', function (Blueprint $t) {
            $t->dropForeign(['item_key']);
            $t->dropForeign(['slot']);
        });
        DB::schema()->table('inventory', function (Blueprint $t) {
            $t->dropForeign(['item_key']);
        });
    }
};
