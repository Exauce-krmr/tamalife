<?php

namespace App\Services;

use App\Models\Item;
use App\Models\RoomSlot;

/**
 * LE CATALOGUE DU JEU, lu dans MariaDB (tables items, item_effects, toys, decorations, recipes, room_slots).
 * C'est le seul endroit qui lit ces tables : contrôleurs, règles (GameEngine, Bond) et vues passent par ici.
 * Le catalogue est chargé une seule fois par requête (quatre requêtes SQL au total), puis gardé en mémoire.
 *
 * items() rend chaque objet sous la forme que le jeu utilise depuis le début (et que la page passe au JavaScript) :
 *   'apple' => ['category' => 'consumable', 'type' => 'food', 'name' => 'Pomme', 'icon' => 'apple', 'desc' => '…',
 *               'price' => 5, 'effects' => ['hunger' => 10], 'recipe' => 'cut']
 *   un jouet a en plus 'toy' => ['spot', 'trait'] et 'art' => ['x', 'y', 'w', 'h'] ;
 *   une décoration a 'slot' et 'art' (ou 'colors' => ['main', 'fold']) ; une récompense d'affection a 'unlock_tier' et pas de prix.
 * Le contenu de départ est dans database/seeders/CatalogSeeder.php.
 */
class Catalog
{
    private static ?array $items = null;
    private static ?array $roomSlots = null;

    /** Tous les objets, dans l'ordre de la boutique, indexés par leur clé. */
    public static function items(): array
    {
        if (self::$items === null) {
            self::$items = [];
            $rows = Item::with(['effects', 'toy', 'decoration', 'recipe'])->orderBy('position')->get();
            foreach ($rows as $item) {
                self::$items[$item->key] = self::describeItem($item);
            }
        }
        return self::$items;
    }

    /** Les emplacements de la chambre : clé => ['label' => …, 'hint' => …]. */
    public static function roomSlots(): array
    {
        if (self::$roomSlots === null) {
            self::$roomSlots = [];
            foreach (RoomSlot::orderBy('position')->get() as $slot) {
                self::$roomSlots[$slot->key] = ['label' => $slot->label, 'hint' => $slot->hint];
            }
        }
        return self::$roomSlots;
    }

    /** Oublie le catalogue chargé (après le seeder, ou entre deux tests). */
    public static function forget(): void
    {
        self::$items = null;
        self::$roomSlots = null;
    }

    private static function describeItem(Item $item): array
    {
        $described = [
            'category' => $item->category,
            'name' => $item->name,
            'icon' => $item->icon,
            'type' => $item->type,
            'effects' => self::effectsOf($item),
            'desc' => $item->description,
        ];
        if ($item->price !== null) {
            $described['price'] = (int) $item->price;
        }
        if ($item->unlock_tier !== null) {
            $described['unlock_tier'] = (int) $item->unlock_tier;
        }
        if ($item->recipe) {
            $described['recipe'] = $item->recipe->preparation;
        }
        if ($item->toy) {
            $described['toy'] = ['spot' => $item->toy->spot, 'trait' => $item->toy->trait];
            $described['art'] = self::drawingPlace($item->toy);
        }
        if ($item->decoration) {
            $described += self::decorationOf($item->decoration);
        }
        return $described;
    }

    private static function effectsOf(Item $item): array
    {
        $effects = [];
        foreach ($item->effects as $effect) {
            $effects[$effect->stat] = (int) $effect->amount;
        }
        return $effects;
    }

    private static function decorationOf($decoration): array
    {
        $described = ['slot' => $decoration->slot_key];
        if ($decoration->art_x !== null) {
            $described['art'] = self::drawingPlace($decoration);
        }
        if ($decoration->main_color !== null) {
            $described['colors'] = ['main' => $decoration->main_color, 'fold' => $decoration->fold_color];
        }
        return $described;
    }

    /** La place du dessin dans la chambre (dessin de 800×600). */
    private static function drawingPlace($row): array
    {
        return [
            'x' => (int) $row->art_x,
            'y' => (int) $row->art_y,
            'w' => (int) $row->art_width,
            'h' => (int) $row->art_height,
        ];
    }
}
