<?php

namespace App\Console;

use App\Services\Database;
use Leaf\Sprout\Command;

/**
 * php leaf db:rollback : annule le DERNIER lot de migrations (comme  php artisan migrate:rollback).
 * Seulement sur une base de test (DB_DATABASE se termine par _test) : un rollback supprime ce que ce lot avait créé.
 */
class DbRollbackCommand extends Command
{
    protected $signature = 'db:rollback';
    protected $description = 'Annule le dernier lot de migrations (base de test seulement)';

    protected function handle()
    {
        if (!str_ends_with((string) getenv('DB_DATABASE'), '_test')) {
            $this->error('Refusé : un rollback ne se fait que sur une base de test (DB_DATABASE=..._test).');
            return 1;
        }
        foreach (Database::migrator()->rollback([Database::MIGRATIONS]) as $file) {
            $this->writeln('annulée : ' . basename($file, '.php'));
        }
        return 0;
    }
}
