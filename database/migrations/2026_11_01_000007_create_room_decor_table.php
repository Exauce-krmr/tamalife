<?php

use Illuminate\Database\Capsule\Manager as DB;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;

/** The decorations installed in the bedroom: one item per slot (slots: the table room_slots). */
return new class extends Migration {
    public function up(): void
    {
        DB::schema()->create('room_decor', function (Blueprint $t) {
            $t->unsignedInteger('user_id');
            $t->string('slot', 20);
            $t->string('item_key', 30);
            $t->unsignedInteger('placed_at');
            $t->primary(['user_id', 'slot']);
            $t->foreign('user_id')->references('id')->on('users')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        DB::schema()->dropIfExists('room_decor');
    }
};
