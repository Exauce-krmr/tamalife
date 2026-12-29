<?php

namespace App\Console;

use App\Services\Database;
use Leaf\Sprout\Command;

/** php leaf db:status : chaque migration, appliquée [x] ou non [ ] (comme  php artisan migrate:status). */
class DbStatusCommand extends Command
{
    protected $signature = 'db:status';
    protected $description = 'Montre les migrations appliquées et celles qui restent';

    protected function handle()
    {
        $migrator = Database::migrator();
        $applied = $migrator->getRepository()->getRan();
        foreach (array_keys($migrator->getMigrationFiles([Database::MIGRATIONS])) as $name) {
            $this->writeln((in_array($name, $applied, true) ? '[x] ' : '[ ] ') . $name);
        }
        return 0;
    }
}
