<?php

use Illuminate\Database\Capsule\Manager as DB;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;

/** The affection earned, by kind and time: the gains of a day decrease (app/services/Bond.php). */
return new class extends Migration {
    public function up(): void
    {
        DB::schema()->create('affection_log', function (Blueprint $t) {
            $t->increments('id');
            $t->unsignedInteger('pet_id');
            $t->string('kind', 20);
            $t->unsignedSmallInteger('points');
            $t->unsignedInteger('occurred_at');
            $t->index(['pet_id', 'kind', 'occurred_at'], 'idx_pet_kind_time');
            $t->foreign('pet_id')->references('id')->on('pets')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        DB::schema()->dropIfExists('affection_log');
    }
};
