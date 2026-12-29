@php $pageScripts = ['resources/js/pages/game.js']; @endphp
@extends('layouts.game')
@section('title', 'Jeu — TamaLife')
{{-- coming from the adoption: the browser cross-fades into the house instead of a white flash (the adoption opts in too) --}}
@section('head')<style>@view-transition { navigation: auto; } ::view-transition-group(*) { animation-duration: .25s; } @media (prefers-reduced-motion: reduce) { @view-transition { navigation: none; } }</style>
{{-- (leaving the house towards a page that has no fade, the shop, the journal...: no fade asked, so the browser has nothing to give up) --}}
<script>addEventListener('pageswap', (e) => { const t = e.viewTransition; if (!t) return; [t.ready, t.finished, t.updateCallbackDone].forEach((p) => p?.catch(() => {})); const to = e.activation?.entry?.url; if (!to || !['/', '/login', '/register', '/pet/create'].includes(new URL(to).pathname)) t.skipTransition(); });</script>
@endsection
@section('content')
@include('components.shop.item-art')
@php
    $pet = $state['pet'];
    $bond = $state['bond'];
    // The needs, in the order of the column: [stat, label, icon, colour, action of the dock it answers, item type, where it leads]
    $needs = [
        ['hunger', 'Faim', 'utensils', '#f2a65a', 'feed', 'food', 'Aller au frigo'],
        ['energy', 'Énergie', 'moon', '#b3a2ea', 'sleep', 'bed', 'Aller au lit'],
        ['cleanliness', 'Propreté', 'droplets', '#7ec3e6', 'clean', 'soap', 'Aller à la salle de bain'],
        ['happiness', 'Bonheur', 'smile', '#f6c445', 'play', 'toy', 'Jouer avec lui'],
        ['health', 'Santé', 'heart-pulse', '#79c48a', null, null, 'Aller à la pharmacie'],
    ];
    $rooms = [
        ['bedroom', 'Chambre', 'bed-double', '#b7a4ea'],
        ['kitchen', 'Cuisine', 'chef-hat', '#f2a65a'],
        ['bathroom', 'Salle de bain', 'bath', '#7ec3e6'],
        ['playroom', 'Salle de jeux', 'puzzle', '#f6c445'],
        ['garden', 'Jardin', 'flower-2', '#8fd09a'],
    ];
    $links = [['/shop', 'store', 'Boutique'], ['/inventory', 'backpack', 'Sac'], ['/journal', 'book-heart', 'Album']];   // (the history is a tab of the album)   // (À propos: hidden for now, 16 December; the page /about stays)
@endphp
{{--
    THE GAME SCREEN: "la maison vivante". ONE grid (.house-board) built around the room; every piece of interface has its own cell
    OUTSIDE the room, so nothing covers the pet or the floor where it lives (resources/css/app.css, "Game screen: la maison vivante").
      top bar  above the room, as wide as it: who (name + mood; opens a card: affection, the needs in words) | where (one chip:
               the room list) + coins + menu (shop, bag, journal...)
      needs    five rings beside the room (desktop, centred on its height) or under it (phone, in reach of the thumb). There is no
               care button: a need leads to the place that answers it (hunger -> the kitchen and its fridge, energy -> the bed,
               cleanliness -> the bathroom, happiness -> a game, health -> the medicine cabinet). The rings keep the hooks of the old
               dock (data-action, data-type, data-label, data-count, data-fill, data-num) so resources/js/pages/game.js drives them.
    The doors drawn in the rooms remain the other way to move around. Rules and checks: docs/conception/audit-qualite.md (5b).
--}}
<div id="game" data-state="{{ json_encode($state) }}" data-items="{{ json_encode($items) }}" class="game-screen house-scene">
  <div class="house-board">

    {{-- ===== TOP BAR ===== --}}
    <header class="hud-top" data-anim>
        <button type="button" class="hud-who" aria-expanded="false" aria-controls="who-card" data-tip-fn="mood" aria-label="{{ $pet['name'] }} : humeur, affection et besoins">
            <span id="mood-label" class="hud-who-mood"></span>
            <span class="hud-who-name">{{ $pet['name'] }}</span>
        </button>
        <div class="hud-right">
            <div class="hud-place">
                <button type="button" class="hud-room" aria-haspopup="menu" aria-expanded="false" aria-controls="room-menu" data-tip="Changer de pièce (touches 1 à 5)">
                    <span class="hud-room-icon" aria-hidden="true"><i data-lucide="bed-double"></i></span>
                    <span id="room-label" class="hud-room-name">Chambre</span>
                    <i data-lucide="chevron-down" class="hud-room-chev"></i>
                </button>
                {{-- the list of the rooms (resources/js/house/house.js drives .house-plan [data-room-go]) --}}
                <nav id="room-menu" class="room-menu house-plan" aria-label="Pièces de la maison" hidden>
                    @foreach($rooms as $i => [$id, $label, $icon, $color])
                        <button type="button" class="house-door-btn" data-room-go="{{ $id }}" style="--c: {{ $color }}" aria-label="{{ $label }} (touche {{ $i + 1 }})">
                            <span class="room-menu-icon" aria-hidden="true"><i data-lucide="{{ $icon }}"></i></span><span class="room-menu-name">{{ $label }}</span><i data-lucide="check" class="room-menu-check"></i>
                        </button>
                    @endforeach
                </nav>
            </div>
            <span class="hud-coins" aria-label="Pièces d'or">@include('components.ui.coin', ['class' => 'size-5']) <span data-coins>{{ $state['coins'] }}</span></span>
            <div class="hud-place">
                <button type="button" class="hud-menu" aria-haspopup="menu" aria-expanded="false" aria-controls="site-menu" aria-label="Menu : boutique, sac, album"><i data-lucide="menu"></i></button>
                <nav id="site-menu" class="site-menu" aria-label="Menu" hidden>
                    @foreach($links as [$href, $icon, $label])
                        <a href="{{ $href }}"><i data-lucide="{{ $icon }}"></i><span>{{ $label }}</span></a>
                    @endforeach
                    {{-- Réglages: the game (move less, the controls) and the account (components/ui/settings-panel.blade.php) --}}
                    <button type="button" data-settings-open><i data-lucide="settings"></i><span>Réglages</span></button>
                    <form method="post" action="/logout">
                        <input type="hidden" name="_token" value="{{ csrf_token() }}">
                        <button type="submit"><i data-lucide="log-out"></i><span>Déconnexion</span></button>
                    </form>
                </nav>
            </div>
        </div>
        {{-- the card of the name: affection (it never goes down), the mood in words, the needs in words (each one leads to its place) --}}
        <div id="who-card" class="who-card" hidden>
            <p class="who-card-title">{{ $pet['name'] }}</p>
            <div id="bond" class="bond who-card-bond" data-tip-fn="bond">
                <ol class="flex gap-0.5" aria-label="Affection">
                    @for($i = 1; $i <= 5; $i++)
                        <li class="bond-heart {{ $bond['tier'] >= $i ? 'is-on' : '' }}" data-heart="{{ $i }}"><i data-lucide="heart" class="size-4"></i></li>
                    @endfor
                </ol>
                <div class="bond-track"><div id="bond-fill" class="h-full rounded-full bg-coral" style="width: 0%"></div></div>
                <span id="bond-tier" class="bond-tier"></span>
            </div>
            <p id="who-phrase" class="who-card-phrase"></p>
            {{-- what was discovered of its character (the album tells more); a hint while nothing is known yet --}}
            @php $known = $bond['traits_known'] ?? []; @endphp
            <a href="/journal" class="who-card-traits" data-tip="Son caractère, dans l'album"><i data-lucide="sparkles" aria-hidden="true"></i><span id="who-traits" data-empty="Caractère : à découvrir en jouant ensemble">{{ $known ? 'Caractère : ' . implode(' · ', $known) : 'Caractère : à découvrir en jouant ensemble' }}</span></a>
            <ul>
                @foreach($needs as [$stat, $label, $icon, $color, $action, $type, $goes])
                    <li><button type="button" data-need-go="{{ $stat }}" style="--c: {{ $color }}"><span class="who-card-icon"><i data-lucide="{{ $icon }}"></i></span><span class="who-card-label">{{ $label }}</span><span class="dots" data-dots="{{ $stat }}" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span></button></li>
                @endforeach
            </ul>
        </div>
    </header>

    {{-- ===== NEEDS: five rings (no care button: a need leads to the place that answers it) ===== --}}
    <nav class="hud-needs" aria-label="Besoins" data-anim>
        @foreach($needs as [$stat, $label, $icon, $color, $action, $type, $goes])
            <button type="button" class="need" data-need="{{ $stat }}" @if($action) data-action="{{ $action }}" data-type="{{ $type }}" @else data-care-need @endif
                    data-tip-fn="stat" data-goes="{{ $goes }}" style="--c: {{ $color }}" aria-label="{{ $label }} : {{ mb_strtolower($goes) }}">
                <svg class="need-gauge" viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="15.5" class="need-track"/><circle cx="18" cy="18" r="15.5" class="need-fill" data-fill="{{ $stat }}" pathLength="100" style="--v: {{ round($pet[$stat]) }}"/></svg>
                <i data-lucide="{{ $icon }}" class="need-icon"></i>
                <span class="need-label" data-label>{{ $label }}</span>
                <span class="sr-only"><span data-num="{{ $stat }}">{{ round($pet[$stat]) }}</span> sur 100</span>
            </button>
        @endforeach
    </nav>

    {{-- ===== THE ROOM: SVG decor (back layers), the pet, the foreground; on a phone it pans sideways inside its cell ===== --}}
    <div class="room-cell">
        <section class="room-frame" data-room="bedroom" data-anim>
            @include('components.house.bedroom-back', ['items' => $items, 'decor' => $state['room']['decor']])
            {{-- The other rooms of the house (same frame, same floor: only one is shown at a time, see "The house" in app.css) --}}
            @include('components.house.kitchen-back')
            @include('components.house.bathroom-back')
            @include('components.house.playroom-back')
            @include('components.house.garden-back')

            {{-- Layer of the pet. Its position in the room is driven by resources/js/pet/body/motion.js (without JavaScript it stays centered). --}}
            <div class="room-pet">
                <span class="room-shadow"></span>
                @include('components.pet.sprite', ['species' => $pet['species'], 'mood' => $pet['mood'], 'dirty' => $pet['cleanliness'] < 40, 'size' => 'relative w-full', 'id' => 'pet'])
            </div>

            {{-- Foreground (toys, bowl): drawn over the pet, so the pet walks behind them --}}
            @include('components.house.bedroom-front', ['items' => $items, 'owned' => $state['inventory']])
            @include('components.house.kitchen-front')
            @include('components.house.bathroom-front')
            @include('components.house.playroom-front')
            @include('components.house.garden-front')

            {{-- While the pet sleeps: a small tag near the bed, until when, and a way to wake it (filled by game.js) --}}
            <div id="sleep-note" class="sleep-tag hidden"><i data-lucide="moon"></i><span class="sleep-tag-text"></span><button type="button" class="sleep-tag-wake">Réveiller</button></div>
            {{-- Choice of the item to use (a toy, the bed), over the room (filled by game.js) --}}
            <div id="picker" class="room-picker hidden gap-2 [&:not(.hidden)]:flex"></div>

            {{-- When the pet has left (very rare): a quiet farewell over the room, the pet still visible under a light veil. What they
                 lived together (days, affection, memories), the album that keeps it, and the new adoption. game.js shows it, focuses
                 the adoption and turns the needs off (nothing to care for any more). --}}
            <div id="dead-overlay" class="farewell {{ $pet['alive'] ? 'hidden' : '' }}" role="dialog" aria-modal="true" aria-labelledby="farewell-title">
                <div class="farewell-card">
                    <p class="farewell-icon" aria-hidden="true"><i data-lucide="heart-crack"></i></p>
                    <h2 id="farewell-title" class="farewell-title">{{ $pet['name'] }} est parti…</h2>
                    <ul class="farewell-facts">
                        <li><i data-lucide="sun" aria-hidden="true"></i> {{ $daysTogether }} {{ $daysTogether > 1 ? 'jours' : 'jour' }} ensemble</li>
                        <li><i data-lucide="heart" aria-hidden="true"></i> <span data-farewell-bond>{{ $bond['tier_name'] ? 'Affection : ' . $bond['tier_name'] : 'Une affection naissante' }}</span></li>
                        <li><i data-lucide="book-heart" aria-hidden="true"></i> <span data-farewell-memories>{{ count($bond['memories'] ?? []) }}</span> souvenirs gardés dans l'album</li>
                    </ul>
                    <div class="farewell-actions">
                        <a href="/pet/create" class="btn" data-farewell-adopt><i data-lucide="paw-print" class="size-5"></i> Adopter un nouveau compagnon</a>
                        <a href="/journal" class="btn btn-soft"><i data-lucide="book-heart" class="size-5"></i> Revoir l'album</a>
                    </div>
                </div>
            </div>
        </section>
    </div>
  </div>
</div>
@include('components.ui.settings-panel', ['username' => current_user()['username'] ?? '', 'petName' => $pet['name']])
@endsection
