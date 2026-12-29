<?php

namespace App\Console;

use Leaf\Sprout\Command;

/**
 * php leaf db:seed [Seeder] : remplit la base avec un seeder de database/seeders/ (comme  php artisan db:seed).
 *   php leaf db:seed              DatabaseSeeder : le catalogue du jeu (relancé sans danger, aucun doublon)
 *   php leaf db:seed DemoSeeder   un compte de démonstration (demo / demo1234) avec son compagnon
 */
class DbSeedCommand extends Command
{
    protected $signature = 'db:seed
        {seeder? : Le seeder à lancer (DatabaseSeeder par défaut)}';
    protected $description = 'Remplit la base avec un seeder de database/seeders/';

    protected function handle()
    {
        $name = $this->argument('seeder') ?: 'DatabaseSeeder';
        $class = 'Database\\Seeders\\' . $name;
        if (!class_exists($class)) {
            $this->error("Seeder inconnu : $name (voir database/seeders/).");
            return 1;
        }
        (new $class())->__invoke();
        $this->info("$name : terminé.");
        return 0;
    }
}
