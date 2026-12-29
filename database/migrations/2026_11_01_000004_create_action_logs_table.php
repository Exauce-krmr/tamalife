<?php

use Illuminate\Database\Capsule\Manager as DB;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;

/** The history of the cares (one row per action accepted by the server), with the needs after it and the coins earned. */
return new class extends Migration {
    public function up(): void
    {
        DB::schema()->create('action_logs', function (Blueprint $t) {
            $t->increments('id');
            $t->unsignedInteger('pet_id');
            $t->unsignedInteger('turn_number');
            $t->enum('action', ['feed', 'play', 'clean', 'sleep', 'wake', 'minigame', 'care']);
            $t->string('item_key', 30)->nullable();
            foreach (['hunger', 'happiness', 'energy', 'cleanliness', 'health'] as $need) {
                $t->unsignedTinyInteger($need);
            }
            $t->timestamp('created_at')->useCurrent();
            $t->unsignedInteger('occurred_at')->default(0);
            $t->unsignedSmallInteger('coins')->default(0);
            $t->foreign('pet_id')->references('id')->on('pets')->cascadeOnDelete();
            $t->index(['pet_id', 'turn_number'], 'idx_pet_turn');
            $t->index(['pet_id', 'occurred_at'], 'idx_pet_time');
        });
    }

    public function down(): void
    {
        DB::schema()->dropIfExists('action_logs');
    }
};
