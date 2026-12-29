<?php

namespace App\Models;

/**
 * Les connexions ratées d'un pseudo (table `login_attempts`). Après MAX échecs en WINDOW secondes, la connexion
 * de ce pseudo est refusée un moment, même avec le bon mot de passe : essayer des mots de passe les uns après
 * les autres devient très lent. Une connexion réussie les efface.
 */
class LoginAttempt extends Model
{
    public const MAX = 5;
    public const WINDOW = 900;          // 15 minutes

    /** Longueurs des colonnes : un pseudo ou une adresse trop longs sont coupés plutôt que refusés par la base. */
    private const USERNAME_COLUMN_LENGTH = 20;
    private const IP_COLUMN_LENGTH = 45;

    protected $table = 'login_attempts';

    public static function tooMany(string $username, int $now): bool
    {
        $recentFailures = static::query()
            ->where('username', $username)
            ->where('attempted_at', '>', $now - self::WINDOW)
            ->count();

        return $recentFailures >= self::MAX;
    }

    public static function record(string $username, string $ipAddress, int $now): void
    {
        static::query()->create([
            'username' => mb_substr($username, 0, self::USERNAME_COLUMN_LENGTH),
            'ip' => mb_substr($ipAddress, 0, self::IP_COLUMN_LENGTH),
            'attempted_at' => $now,
        ]);
    }

    public static function clear(string $username): void
    {
        static::query()->where('username', $username)->delete();
    }
}
