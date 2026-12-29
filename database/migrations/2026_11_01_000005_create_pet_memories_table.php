<?php

use Illuminate\Database\Capsule\Manager as DB;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;

/** The memories of the album: each one at most once per companion (texts: app/config/memories.php). */
return new class extends Migration {
    public function up(): void
    {
        DB::schema()->create('pet_memories', function (Blueprint $t) {
            $t->increments('id');
            $t->unsignedInteger('pet_id');
            $t->string('memory_key', 40);
            $t->unsignedInteger('occurred_at');
            $t->unique(['pet_id', 'memory_key'], 'uniq_pet_memory');
            $t->foreign('pet_id')->references('id')->on('pets')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        DB::schema()->dropIfExists('pet_memories');
    }
};
