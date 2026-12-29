<?php

use Illuminate\Database\Capsule\Manager as DB;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;

/** The players: a pseudo, a HASHED password (password_hash), their coins. */
return new class extends Migration {
    public function up(): void
    {
        DB::schema()->create('users', function (Blueprint $t) {
            $t->increments('id');
            $t->string('username', 20)->unique();
            $t->string('password_hash', 255);
            $t->unsignedInteger('coins')->default(0);
            $t->timestamp('created_at')->useCurrent();
        });
    }

    public function down(): void
    {
        DB::schema()->dropIfExists('users');
    }
};
