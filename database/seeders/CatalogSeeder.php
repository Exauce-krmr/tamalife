<?php

namespace Database\Seeders;

use App\Models\Item;
use App\Models\RoomSlot;
use App\Services\Catalog;
use App\Services\Database;
use Illuminate\Database\Seeder;

/**
 * LE CONTENU DU JEU : objets de la boutique, jouets, décorations, recettes et emplacements de la chambre.
 * --------------------------------------------------------------------------------------------------------
 * Ce fichier remplit les tables du catalogue (items, item_effects, toys, decorations, recipes, room_slots). Après, c'est
 * MariaDB qui fait foi : le jeu lit le catalogue dans la base (app/services/Catalog.php), jamais dans ce fichier.
 *
 * Ajouter un objet : ajouter une entrée ci-dessous, puis  docker compose exec app php leaf db:seed
 * Relancer le seeder ne crée pas de doublon : chaque objet est inséré ou mis à jour d'après sa clé. Il ne supprime jamais un
 * objet de la base (un objet possédé par un joueur ne peut de toute façon pas être retiré : clé étrangère).
 *
 * Champs d'un objet :
 *  - category    : consumable (s'use, un exemplaire par utilisation), toy (se garde, apparaît dans la chambre),
 *                  decor (s'installe dans un emplacement de la chambre)
 *  - type        : le soin qui peut l'utiliser (food, soap, bed, toy) ou « decor »
 *  - name, icon (Lucide), description (une phrase de la boutique)
 *  - price       : en pièces ; absent pour une récompense d'affection, qui a alors unlock_tier (le palier qui l'offre)
 *  - effects     : bonus ajouté à l'effet de base du soin (les décorations n'en ont pas)
 *  - recipe      : aliments seulement, la préparation sur la planche de la cuisine (cut, stack, decorate)
 *  - toy         : spot (où l'animal va jouer), trait (le caractère qu'il nourrit), art [x, y, largeur, hauteur] dans la chambre
 *  - decoration  : slot (emplacement), et art [x, y, largeur, hauteur] OU colors [principale, pli] (rideaux)
 * Le DESSIN d'un nouveau jouet ou d'une nouvelle décoration reste du code : app/views/components/item-art.blade.php.
 * Les règles (effet de base des soins, prix plafonds, récompenses…) restent dans app/config/game.php.
 */
class CatalogSeeder extends Seeder
{
    private const ROOM_SLOTS = [
        'rug' => ['label' => 'Tapis', 'hint' => 'Au milieu de la chambre, là où ton animal se promène.'],
        'curtains' => ['label' => 'Rideaux', 'hint' => 'De chaque côté de la fenêtre.'],
        'bedding' => ['label' => 'Couverture du lit', 'hint' => 'Sur le lit.'],
        'frame' => ['label' => 'Cadre', 'hint' => 'Au-dessus du lit.'],
        'wall_right' => ['label' => 'Mur de droite', 'hint' => "Au-dessus de l'étagère."],
        'corner' => ['label' => 'Coin de la chambre', 'hint' => 'Par terre, à gauche du lit.'],
        'hanging' => ['label' => 'Suspension', 'hint' => 'Accrochée au mur, à gauche de la fenêtre.'],
    ];

    private const ITEMS = [
        // ---- Consommables (un exemplaire par utilisation) ----
        'apple' => [
            'category' => 'consumable',
            'type' => 'food',
            'name' => 'Pomme',
            'icon' => 'apple',
            'price' => 5,
            'effects' => ['hunger' => 10],
            'recipe' => 'cut',
            'description' => 'Un en-cas léger et sain.',
        ],
        'treat' => [
            'category' => 'consumable',
            'type' => 'food',
            'name' => 'Friandise',
            'icon' => 'sparkles',
            'price' => 6,
            'effects' => ['hunger' => 5, 'happiness' => 6],
            'description' => 'Un petit plaisir qui fait sourire.',
        ],
        'burger' => [
            'category' => 'consumable',
            'type' => 'food',
            'name' => 'Burger',
            'icon' => 'sandwich',
            'price' => 12,
            'effects' => ['hunger' => 25, 'happiness' => 5, 'cleanliness' => -5],
            'recipe' => 'stack',
            'description' => 'Un vrai repas, mais ça salit.',
        ],
        'cake' => [
            'category' => 'consumable',
            'type' => 'food',
            'name' => 'Gâteau',
            'icon' => 'cake-slice',
            'price' => 18,
            'effects' => ['hunger' => 15, 'happiness' => 15],
            'recipe' => 'decorate',
            'description' => 'Pour les grandes occasions.',
        ],
        'soap' => [
            'category' => 'consumable',
            'type' => 'soap',
            'name' => 'Savon',
            'icon' => 'droplets',
            'price' => 6,
            'effects' => ['cleanliness' => 20],
            'description' => 'Un nettoyage plus efficace.',
        ],
        'bubble_bath' => [
            'category' => 'consumable',
            'type' => 'soap',
            'name' => 'Bain moussant',
            'icon' => 'bath',
            'price' => 15,
            'effects' => ['cleanliness' => 30, 'happiness' => 8],
            'description' => 'Un vrai moment de détente.',
        ],
        'pillow' => [
            'category' => 'consumable',
            'type' => 'bed',
            'name' => 'Oreiller doux',
            'icon' => 'bed-double',
            'price' => 15,
            'effects' => ['energy' => 15, 'health' => 8],
            'description' => 'Utilisé au coucher : un sommeil plus réparateur.',
        ],
        // ---- Jouets (gardés pour toujours, visibles dans la chambre) ----
        'ball' => [
            'category' => 'toy',
            'type' => 'toy',
            'name' => 'Balle à rayures',
            'icon' => 'circle-dot',
            'price' => 8,
            'effects' => ['happiness' => 8],
            'toy' => ['spot' => 'toyBall', 'trait' => 'playful', 'art' => [480, 562, 40, 40]],
            'description' => 'Elle rebondit partout. Pour courir et jouer.',
        ],
        'top' => [
            'category' => 'toy',
            'type' => 'toy',
            'name' => 'Toupie',
            'icon' => 'circle-dot',
            'price' => 14,
            'effects' => ['happiness' => 11],
            'toy' => ['spot' => 'toyRight', 'trait' => 'curious', 'art' => [738, 548, 36, 44]],
            'description' => 'Elle tourne, tourne, tourne… et intrigue.',
        ],
        'bear' => [
            'category' => 'toy',
            'type' => 'toy',
            'name' => 'Ours en peluche',
            'icon' => 'heart',
            'price' => 18,
            'effects' => ['happiness' => 12],
            'toy' => ['spot' => 'toyBear', 'trait' => 'cuddly', 'art' => [148, 548, 52, 52]],
            'description' => 'Un doudou à câliner.',
        ],
        'console' => [
            'category' => 'toy',
            'type' => 'toy',
            'name' => 'Mini console',
            'icon' => 'gamepad-2',
            'price' => 25,
            'effects' => ['happiness' => 18, 'energy' => 6],
            'toy' => ['spot' => 'toyRight', 'trait' => 'curious', 'art' => [664, 556, 56, 36]],
            'description' => 'Le jouet préféré des curieux.',
        ],
        // ---- Décorations (une par emplacement de la chambre) ----
        'rug_sun' => [
            'category' => 'decor',
            'type' => 'decor',
            'name' => 'Tapis soleil',
            'icon' => 'sparkles',
            'price' => 25,
            'decoration' => ['slot' => 'rug', 'art' => [160, 462, 480, 112]],
            'description' => "Un tapis jaune comme un matin d'été.",
        ],
        'rug_rose' => [
            'category' => 'decor',
            'type' => 'decor',
            'name' => 'Tapis rose',
            'icon' => 'sparkles',
            'price' => 25,
            'decoration' => ['slot' => 'rug', 'art' => [160, 462, 480, 112]],
            'description' => 'Un tapis tout doux, rose pâle.',
        ],
        'rug_stars' => [
            'category' => 'decor',
            'type' => 'decor',
            'name' => 'Tapis étoilé',
            'icon' => 'star',
            'unlock_tier' => 5,
            'decoration' => ['slot' => 'rug', 'art' => [160, 462, 480, 112]],
            'description' => 'Un ciel de nuit à fouler.',
        ],
        'curtains_sky' => [
            'category' => 'decor',
            'type' => 'decor',
            'name' => 'Rideaux ciel',
            'icon' => 'sparkles',
            'price' => 20,
            'decoration' => ['slot' => 'curtains', 'colors' => ['#8ec5ea', '#6aa7d3']],
            'description' => 'Un bleu clair qui rafraîchit la pièce.',
        ],
        'curtains_sage' => [
            'category' => 'decor',
            'type' => 'decor',
            'name' => 'Rideaux sauge',
            'icon' => 'sparkles',
            'price' => 20,
            'decoration' => ['slot' => 'curtains', 'colors' => ['#a6d29c', '#82b97a']],
            'description' => 'Un vert doux, comme une plante.',
        ],
        'bed_sun' => [
            'category' => 'decor',
            'type' => 'decor',
            'name' => 'Couverture soleil',
            'icon' => 'sparkles',
            'price' => 22,
            'decoration' => ['slot' => 'bedding', 'art' => [96, 358, 188, 62]],
            'description' => 'Une couverture jaune pour de beaux rêves.',
        ],
        'bed_mint' => [
            'category' => 'decor',
            'type' => 'decor',
            'name' => 'Couverture menthe',
            'icon' => 'sparkles',
            'price' => 22,
            'decoration' => ['slot' => 'bedding', 'art' => [96, 358, 188, 62]],
            'description' => 'Une couverture fraîche, vert menthe.',
        ],
        'bed_cozy' => [
            'category' => 'decor',
            'type' => 'decor',
            'name' => 'Plaid douillet',
            'icon' => 'star',
            'unlock_tier' => 3,
            'decoration' => ['slot' => 'bedding', 'art' => [96, 358, 188, 62]],
            'description' => 'Un plaid chaud, à carreaux.',
        ],
        'frame_stars' => [
            'category' => 'decor',
            'type' => 'decor',
            'name' => 'Cadre étoilé',
            'icon' => 'sparkles',
            'price' => 18,
            'decoration' => ['slot' => 'frame', 'art' => [90, 190, 100, 76]],
            'description' => 'Une nuit étoilée au-dessus du lit.',
        ],
        'frame_sea' => [
            'category' => 'decor',
            'type' => 'decor',
            'name' => 'Cadre marin',
            'icon' => 'sparkles',
            'price' => 18,
            'decoration' => ['slot' => 'frame', 'art' => [90, 190, 100, 76]],
            'description' => 'Un petit bateau sur les vagues.',
        ],
        'frame_paw' => [
            'category' => 'decor',
            'type' => 'decor',
            'name' => 'Cadre patte',
            'icon' => 'star',
            'unlock_tier' => 1,
            'decoration' => ['slot' => 'frame', 'art' => [90, 190, 100, 76]],
            'description' => 'Une empreinte, souvenir de votre rencontre.',
        ],
        'wall_clock' => [
            'category' => 'decor',
            'type' => 'decor',
            'name' => 'Horloge murale',
            'icon' => 'sparkles',
            'price' => 20,
            'decoration' => ['slot' => 'wall_right', 'art' => [660, 112, 60, 60]],
            'description' => 'Elle donne le rythme de la chambre.',
        ],
        'wall_pennants' => [
            'category' => 'decor',
            'type' => 'decor',
            'name' => 'Guirlande de fanions',
            'icon' => 'sparkles',
            'price' => 24,
            'decoration' => ['slot' => 'wall_right', 'art' => [570, 110, 200, 50]],
            'description' => 'Une petite fête permanente.',
        ],
        'fairy_lights' => [
            'category' => 'decor',
            'type' => 'decor',
            'name' => 'Guirlande lumineuse',
            'icon' => 'star',
            'unlock_tier' => 4,
            'decoration' => ['slot' => 'wall_right', 'art' => [570, 110, 200, 50]],
            'description' => 'De petites lumières chaudes pour les soirées.',
        ],
        'pouf' => [
            'category' => 'decor',
            'type' => 'decor',
            'name' => 'Pouf douillet',
            'icon' => 'sparkles',
            'price' => 35,
            'decoration' => ['slot' => 'corner', 'art' => [40, 484, 110, 80]],
            'description' => 'Un coin pour se poser.',
        ],
        'crate' => [
            'category' => 'decor',
            'type' => 'decor',
            'name' => 'Caisse en bois',
            'icon' => 'sparkles',
            'price' => 28,
            'decoration' => ['slot' => 'corner', 'art' => [40, 484, 110, 80]],
            'description' => 'Pour ranger les trésors.',
        ],
        'pouf_heart' => [
            'category' => 'decor',
            'type' => 'decor',
            'name' => 'Pouf cœur',
            'icon' => 'star',
            'unlock_tier' => 2,
            'decoration' => ['slot' => 'corner', 'art' => [40, 484, 110, 80]],
            'description' => 'Un pouf rose avec un coussin en cœur.',
        ],
        'mobile_stars' => [
            'category' => 'decor',
            'type' => 'decor',
            'name' => "Mobile d'étoiles",
            'icon' => 'sparkles',
            'price' => 26,
            'decoration' => ['slot' => 'hanging', 'art' => [165, 110, 80, 72]],
            'description' => 'Trois étoiles suspendues au plafond.',
        ],
        'lantern' => [
            'category' => 'decor',
            'type' => 'decor',
            'name' => 'Lanterne en papier',
            'icon' => 'sparkles',
            'price' => 26,
            'decoration' => ['slot' => 'hanging', 'art' => [165, 110, 80, 72]],
            'description' => 'Une lanterne douce et colorée.',
        ],
    ];

    public function run(): void
    {
        Database::connection()->transaction(function () {
            $this->saveRoomSlots();
            $position = 0;
            foreach (self::ITEMS as $key => $item) {
                $position += 1;
                $this->saveItem($key, $item, $position);
            }
        });
        // le jeu relira le catalogue à jour
        Catalog::forget();
    }

    private function saveRoomSlots(): void
    {
        $position = 0;
        foreach (self::ROOM_SLOTS as $key => $slot) {
            $position += 1;
            RoomSlot::updateOrCreate(
                ['key' => $key],
                ['label' => $slot['label'], 'hint' => $slot['hint'], 'position' => $position]
            );
        }
    }

    /** Un objet et ses lignes propres : ses effets, son jouet, sa décoration et sa recette sont réécrits d'après ce fichier. */
    private function saveItem(string $key, array $data, int $position): void
    {
        $item = Item::updateOrCreate(['key' => $key], [
            'category' => $data['category'],
            'type' => $data['type'],
            'name' => $data['name'],
            'icon' => $data['icon'],
            'description' => $data['description'],
            'price' => $data['price'] ?? null,
            'unlock_tier' => $data['unlock_tier'] ?? null,
            'position' => $position,
        ]);

        $item->effects()->delete();
        $item->toy()->delete();
        $item->decoration()->delete();
        $item->recipe()->delete();

        foreach ($data['effects'] ?? [] as $stat => $amount) {
            $item->effects()->create(['stat' => $stat, 'amount' => $amount]);
        }
        if (isset($data['toy'])) {
            $item->toy()->create([
                'spot' => $data['toy']['spot'],
                'trait' => $data['toy']['trait'],
            ] + $this->drawingPlace($data['toy']['art']));
        }
        if (isset($data['decoration'])) {
            [$mainColor, $foldColor] = $data['decoration']['colors'] ?? [null, null];
            $item->decoration()->create([
                'slot_key' => $data['decoration']['slot'],
                'main_color' => $mainColor,
                'fold_color' => $foldColor,
            ] + $this->drawingPlace($data['decoration']['art'] ?? null));
        }
        if (isset($data['recipe'])) {
            $item->recipe()->create(['preparation' => $data['recipe']]);
        }
    }

    /** La place du dessin dans la chambre : [x, y, largeur, hauteur], ou rien (des rideaux n'ont que des couleurs). */
    private function drawingPlace(?array $art): array
    {
        [$x, $y, $width, $height] = $art ?? [null, null, null, null];
        return ['art_x' => $x, 'art_y' => $y, 'art_width' => $width, 'art_height' => $height];
    }
}
