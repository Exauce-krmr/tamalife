<?php

use Illuminate\Database\Capsule\Manager as DB;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;

/** Ce qui est propre à un jouet : où l'animal va jouer, le trait qu'il nourrit, où il est dessiné dans la chambre. */
return new class extends Migration {
    public function up(): void
    {
        DB::schema()->create('toys', function (Blueprint $t) {
            // la collation de la table des joueurs (les clés étrangères relient les deux) : sinon MariaDB les refuse
            $t->collation = DB::selectOne(
                "SELECT table_collation AS name FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'users'"
            )->name;
            $t->string('item_key', 30)->primary();
            $t->string('spot', 20);                      // la place de l'animal (SPOTS dans resources/js/pet/motion.js)
            $t->string('trait', 20);                     // le trait de caractère qu'il nourrit (playful, curious, cuddly…)
            $this->addDrawingPlace($t);
            $t->foreign('item_key')->references('key')->on('items')->cascadeOnDelete()->cascadeOnUpdate();
        });
    }

    /** La place du dessin dans la chambre (dessin de 800×600). */
    private function addDrawingPlace(Blueprint $t): void
    {
        $t->unsignedSmallInteger('art_x');
        $t->unsignedSmallInteger('art_y');
        $t->unsignedSmallInteger('art_width');
        $t->unsignedSmallInteger('art_height');
    }

    public function down(): void
    {
        DB::schema()->dropIfExists('toys');
    }
};
