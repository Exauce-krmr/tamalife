<?php

use Illuminate\Database\Capsule\Manager as DB;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;

/** The bag of each player: how many of each item (the catalog itself is the table items). */
return new class extends Migration {
    public function up(): void
    {
        DB::schema()->create('inventory', function (Blueprint $t) {
            $t->unsignedInteger('user_id');
            $t->string('item_key', 30);
            $t->unsignedInteger('quantity')->default(0);
            $t->primary(['user_id', 'item_key']);
            $t->foreign('user_id')->references('id')->on('users')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        DB::schema()->dropIfExists('inventory');
    }
};
