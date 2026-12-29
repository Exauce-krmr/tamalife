<?php

namespace App\Console;

use App\Services\Database;
use Leaf\Sprout\Command;

/**
 * php leaf db:migrate : applique les migrations de database/migrations/ qui ne le sont pas encore (comme  php artisan migrate).
 * Lancée par le conteneur « app » à chaque démarrage ; elle ne supprime jamais de données.
 */
class DbMigrateCommand extends Command
{
    protected $signature = 'db:migrate';
    protected $description = 'Applique les migrations qui ne le sont pas encore';

    protected function handle()
    {
        $applied = Database::migrator()->run([Database::MIGRATIONS]);
        foreach ($applied as $file) {
            $this->writeln('appliquée : ' . basename($file, '.php'));
        }
        $this->info('La base est à jour.');
        return 0;
    }
}
