<?php

use Illuminate\Database\Capsule\Manager as DB;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;

/** What the companion does by itself, counted: a habit becomes a memory after a few times (app/services/Bond.php). */
return new class extends Migration {
    public function up(): void
    {
        DB::schema()->create('pet_habits', function (Blueprint $t) {
            $t->unsignedInteger('pet_id');
            $t->string('habit', 16);
            $t->unsignedInteger('n')->default(0);
            $t->unsignedInteger('last_at')->default(0);
            $t->primary(['pet_id', 'habit']);
            $t->foreign('pet_id')->references('id')->on('pets')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        DB::schema()->dropIfExists('pet_habits');
    }
};
