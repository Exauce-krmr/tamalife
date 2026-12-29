<?php

use Illuminate\Database\Capsule\Manager as DB;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;

/** The mini-games: the server opens a session (a token), then judges its result once (app/services/MiniGames.php). */
return new class extends Migration {
    public function up(): void
    {
        DB::schema()->create('minigame_sessions', function (Blueprint $t) {
            $t->increments('id');
            $t->unsignedInteger('pet_id');
            $t->string('game', 12);
            $t->string('level', 10)->default('');
            $t->char('token', 32)->unique('uniq_token');
            $t->unsignedInteger('started_at');
            $t->unsignedInteger('finished_at')->nullable();
            $t->string('status', 10)->default('open');               // open, done, abandoned
            $t->decimal('quality', 4, 3)->default(0);
            $t->unsignedSmallInteger('coins')->default(0);
            $t->unsignedSmallInteger('food')->default(0);
            $t->index(['pet_id', 'status'], 'idx_pet_status');
            $t->index(['pet_id', 'game', 'finished_at'], 'idx_pet_game_time');
            $t->foreign('pet_id')->references('id')->on('pets')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        DB::schema()->dropIfExists('minigame_sessions');
    }
};
