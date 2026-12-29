<?php

namespace App\Services;

use Illuminate\Database\Capsule\Manager as Capsule;
use Illuminate\Database\Connection;
use Illuminate\Database\ConnectionResolver;
use Illuminate\Database\Migrations\DatabaseMigrationRepository;
use Illuminate\Database\Migrations\Migrator;
use Illuminate\Filesystem\Filesystem;

/**
 * La connexion à MariaDB : UNE connexion Illuminate Database, ouverte une seule fois, que les modèles Eloquent utilisent aussi.
 * Les identifiants viennent des variables d'environnement (.env), jamais du code.
 *
 * Règle de persistance (voir docs/architecture.md, « Données ») : tout passe par les modèles Eloquent (app/models/), leurs
 * relations ($user->pet, $pet->memories()…) et leurs méthodes ; aucun SQL n'est écrit à la main. Les transactions du jeu
 * s'ouvrent sur cette connexion (Database::connection()->beginTransaction()) : elles couvrent tout ce que font les modèles.
 */
class Database
{
    private static ?Connection $connection = null;

    public static function connection(): Connection
    {
        if (self::$connection === null) {
            $capsule = new Capsule();
            $capsule->addConnection([
                'driver' => 'mysql',
                'host' => getenv('DB_HOST') ?: 'db',
                'port' => getenv('DB_PORT') ?: '3306',
                'database' => getenv('DB_DATABASE') ?: 'tamalife',
                'username' => getenv('DB_USERNAME') ?: '',
                'password' => getenv('DB_PASSWORD') ?: '',
                'charset' => 'utf8mb4',
                'collation' => 'utf8mb4_unicode_ci',
            ]);
            $capsule->setAsGlobal();
            $capsule->bootEloquent();
            self::$connection = $capsule->getConnection();
        }
        return self::$connection;
    }

    /** Le dossier des migrations (une par changement du schéma, appliquées dans l'ordre de leur nom). */
    public const MIGRATIONS = __DIR__ . '/../../database/migrations';

    /**
     * Le « migrator » d'Illuminate (le même que celui de Laravel) : il applique les migrations et les note dans la table
     * `migrations`. Utilisé par les commandes  php leaf db:migrate | db:status | db:rollback  (app/console/).
     */
    public static function migrator(): Migrator
    {
        $resolver = new ConnectionResolver(['default' => self::connection()]);
        $resolver->setDefaultConnection('default');
        $repository = new DatabaseMigrationRepository($resolver, 'migrations');
        if (!$repository->repositoryExists()) {
            $repository->createRepository();
        }
        return new Migrator($repository, $resolver, new Filesystem());
    }
}
