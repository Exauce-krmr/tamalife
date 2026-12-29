<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;

/**
 * Le seeder principal, lancé par  php leaf db:seed  (et au démarrage du conteneur « app », après les migrations).
 * Il remplit ce dont le jeu a besoin pour fonctionner : le catalogue. Il peut être relancé sans danger (aucun doublon,
 * rien de supprimé, aucun joueur touché).
 *
 * Un compte de démonstration, pour essayer le jeu tout de suite, est à part :  php leaf db:seed DemoSeeder
 */
class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        $this->call([
            CatalogSeeder::class,
        ]);
    }
}
