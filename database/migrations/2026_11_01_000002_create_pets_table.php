<?php

use Illuminate\Database\Capsule\Manager as DB;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;

/**
 * The companions. The needs keep 3 decimals (a slow decay is not lost by rounding); the times are Unix seconds (app/services/GameEngine.php).
 * A player keeps the companions that left (is_alive = 0): the album still shows them; the active one is the newest.
 */
return new class extends Migration {
    public function up(): void
    {
        DB::schema()->create('pets', function (Blueprint $t) {
            $t->increments('id');
            $t->unsignedInteger('user_id');
            $t->string('name', 20);
            $t->string('species', 20)->default('blob');
            // the five needs (0..100)
            $t->decimal('hunger', 6, 3)->unsigned()->default(80);
            $t->decimal('happiness', 6, 3)->unsigned()->default(80);
            $t->decimal('energy', 6, 3)->unsigned()->default(80);
            $t->decimal('cleanliness', 6, 3)->unsigned()->default(80);
            $t->decimal('health', 6, 3)->unsigned()->default(100);
            $t->unsignedInteger('turn_count')->default(0);              // number of logged events (internal sequence)
            // real time: the needs are up to date until last_tick_at; sleep
            $t->unsignedInteger('last_tick_at')->default(0);
            $t->string('activity', 12)->default('none');                // 'none' or 'sleep'
            $t->unsignedInteger('activity_started_at')->nullable();
            $t->unsignedInteger('activity_ends_at')->nullable();
            $t->boolean('activity_auto')->default(false);               // it fell asleep by itself
            $t->unsignedInteger('auto_sleep_after')->default(0);
            $t->unsignedInteger('nightmare_session')->nullable();        // start of the sleep in which a nightmare was dispelled
            // a rare, gentle illness (app/services/Illness.php)
            $t->string('illness_kind', 12)->nullable();
            $t->unsignedInteger('illness_started_at')->nullable();
            $t->unsignedInteger('illness_ends_at')->nullable();
            $t->unsignedInteger('illness_cared_at')->default(0);
            $t->unsignedInteger('illness_last_end')->default(0);
            // the relationship (app/services/Bond.php): affection never goes down; personality scores in JSON
            $t->unsignedInteger('affection')->default(0);
            $t->text('traits')->nullable();
            $t->unsignedInteger('last_interaction_at')->default(0);
            $t->boolean('is_alive')->default(true);
            $t->timestamp('created_at')->useCurrent();
            $t->timestamp('updated_at')->useCurrent()->useCurrentOnUpdate();
            $t->foreign('user_id')->references('id')->on('users')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        DB::schema()->dropIfExists('pets');
    }
};
