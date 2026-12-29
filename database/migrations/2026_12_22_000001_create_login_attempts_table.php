<?php

use Illuminate\Database\Capsule\Manager as DB;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;

/** The failed logins, to slow down whoever tries passwords (App\Models\LoginAttempt, AuthController::login). */
return new class extends Migration {
    public function up(): void
    {
        DB::schema()->create('login_attempts', function (Blueprint $t) {
            $t->increments('id');
            $t->string('username', 20);
            $t->string('ip', 45);
            $t->unsignedInteger('attempted_at');
            $t->index(['username', 'attempted_at'], 'idx_username_time');
        });
    }

    public function down(): void
    {
        DB::schema()->dropIfExists('login_attempts');
    }
};
