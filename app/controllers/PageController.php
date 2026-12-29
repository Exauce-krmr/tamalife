<?php

namespace App\Controllers;

use App\Services\Bond;
use App\Services\GameEngine;

/** Les pages simples : l'accueil, « à propos », l'album (journal) et l'ancienne adresse de l'historique. */
class PageController extends Controller
{
    /** Le fil des jours ne raconte que les dernières actions. */
    private const MAX_MOMENTS = 40;

    /** Les soins de l'armoire à pharmacie, tels qu'ils sont racontés dans le fil des jours. */
    private const CARE_NAMES = [
        'tisane' => 'une tisane',
        'compress' => 'une compresse chaude',
        'syrup' => 'du sirop',
    ];

    private const MONTH_NAMES = [
        'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
        'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre',
    ];

    /**
     * L'entrée du jeu. Un joueur déjà connecté y retrouve SON compagnon vivant (« Retrouver Mochi »).
     * Cette page ne fait que lire : le temps n'est pas rattrapé ici.
     */
    public function home()
    {
        $user = current_user();
        $pet = $user?->pet;
        if ($pet && !$pet['is_alive']) {
            $pet = null;
        }
        $kind = $pet ? (GameEngine::config()['species_info'][$pet['species']]['kind'] ?? '') : '';

        $this->render('pages.home', [
            'user' => $user,
            'pet' => $pet,
            'kind' => $kind,
            'error' => null,
            'old' => null,
        ]);
    }

    public function about()
    {
        $this->render('pages.about');
    }

    /**
     * L'album (GET /journal) : les souvenirs de l'animal (seulement des événements réels), sa relation avec le joueur,
     * ce qu'on a découvert de sa personnalité, et le fil des jours (les dernières actions racontées avec des mots,
     * sans graphique ni tableau : décision de docs/conception/conception-globale.md §7.3).
     */
    public function journal()
    {
        $user = $this->requireLogin();
        $pet = $user->pet;
        $memories = [];
        $bond = null;
        $days = [];

        if ($pet) {
            $newestMemories = $pet->memories()->orderByDesc('occurred_at')->orderByDesc('id')->get();
            foreach ($newestMemories as $memory) {
                $memories[] = Bond::describe($memory->memory_key, $pet->name, $memory->occurred_at);
            }
            $bond = Bond::summary($pet, time());
            // les 60 dernières actions, dans l'ordre chronologique
            $lastActions = $pet->actions()
                ->orderByDesc('occurred_at')
                ->orderByDesc('id')
                ->limit(60)
                ->get()
                ->reverse()
                ->values()
                ->toArray();
            $days = $this->threadOfDays($lastActions, $pet->name);
        }

        $this->render('pages.journal', [
            'pet' => $pet,
            'memories' => $memories,
            'bond' => $bond,
            'days' => $days,
            'tiers' => GameEngine::config()['bond']['tiers'],
            'persona' => require __DIR__ . '/../config/personality.php',
            'items' => GameEngine::items(),
        ]);
    }

    /** L'ancienne page d'historique est devenue un onglet de l'album : son adresse fonctionne toujours. */
    public function history()
    {
        $this->requireLogin();
        $this->redirectTo('/journal#fil-des-jours');
    }

    /**
     * Les dernières actions (40 au plus, la plus récente d'abord), regroupées par jour,
     * chacune racontée en une phrase avec les besoins qu'elle a laissés.
     *
     * @return array<int, array{label: string, moments: array<int, array{time: string, text: string, icon: string, needs: string}>}>
     */
    private function threadOfDays(array $logs, string $petName): array
    {
        $items = GameEngine::items();
        $config = GameEngine::config();
        $newestLogs = array_slice(array_reverse($logs), 0, self::MAX_MOMENTS);

        $days = [];
        foreach ($newestLogs as $log) {
            $occurredAt = (int) $log['occurred_at'];
            [$icon, $text] = $this->describeAction($log, $petName, $items, $config);

            $day = date('Y-m-d', $occurredAt);
            $days[$day] ??= ['label' => $this->dayLabel($occurredAt), 'moments' => []];
            $days[$day]['moments'][] = [
                'time' => date('H:i', $occurredAt),
                'text' => $text,
                'icon' => $icon,
                'needs' => $this->needsSummary($log, $config['stat_labels']),
            ];
        }

        return array_values($days);
    }

    /**
     * L'icône et la phrase d'une action du fil des jours.
     *
     * @return array{0: string, 1: string} [icône, texte]
     */
    private function describeAction(array $log, string $petName, array $items, array $config): array
    {
        $itemKey = $log['item_key'] ?? null;

        return match ($log['action']) {
            'feed' => ['utensils', "Repas de {$petName}" . ($itemKey ? ' : ' . $this->itemName($items, $itemKey) : '')],
            'play' => ['smile', "Un moment de jeu avec {$petName}"],
            'clean' => ['droplets', "Toilette de {$petName}" . ($itemKey ? ' (' . $this->itemName($items, $itemKey) . ')' : '')],
            'sleep' => ['moon', "{$petName} va dormir"],
            'wake' => ['sun', "Réveil de {$petName}"],
            'minigame' => ['puzzle', 'Une partie de ' . mb_strtolower($this->gameName($config, $itemKey))],
            'care' => ['heart-pulse', "{$petName} a reçu " . $this->careName($itemKey)],
            default => ['circle', ucfirst((string) $log['action'])],
        };
    }

    /** Le nom d'un mini-jeu (« jeu » si la ligne n'en garde aucun). */
    private function gameName(array $config, ?string $gameKey): string
    {
        if ($gameKey === null) {
            return 'jeu';
        }
        return $config['minigames']['games'][$gameKey]['name'] ?? 'jeu';
    }

    /** Le nom d'un soin (« un soin » si la ligne n'en garde aucun). */
    private function careName(?string $careKey): string
    {
        if ($careKey === null) {
            return 'un soin';
        }
        return self::CARE_NAMES[$careKey] ?? 'un soin';
    }

    /** Le nom d'un objet du catalogue en minuscules (sa clé s'il n'existe plus). */
    private function itemName(array $items, string $itemKey): string
    {
        return mb_strtolower($items[$itemKey]['name'] ?? $itemKey);
    }

    /** Les besoins après l'action, par exemple « faim 80 · bonheur 65 · … ». */
    private function needsSummary(array $log, array $statLabels): string
    {
        $parts = [];
        foreach ($statLabels as $stat => $label) {
            $parts[] = mb_strtolower($label) . ' ' . (int) $log[$stat];
        }

        return implode(' · ', $parts);
    }

    /** « Aujourd'hui », « Hier », ou la date en toutes lettres. */
    private function dayLabel(int $timestamp): string
    {
        $day = date('Y-m-d', $timestamp);
        if ($day === date('Y-m-d')) {
            return "Aujourd'hui";
        }
        if ($day === date('Y-m-d', strtotime('-1 day'))) {
            return 'Hier';
        }

        return self::longDate($timestamp);
    }

    /** « 21 décembre 2026 » */
    private static function longDate(int $timestamp): string
    {
        $monthName = self::MONTH_NAMES[date('n', $timestamp) - 1];

        return date('j', $timestamp) . ' ' . $monthName . ' ' . date('Y', $timestamp);
    }
}
