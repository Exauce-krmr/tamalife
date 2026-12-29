@php $pageScripts = ['resources/js/pages/inventory.js']; @endphp
@extends('layouts.place')
@section('title', 'Sac — TamaLife')
@section('place', 'bag')
@section('place-icon', 'backpack')
@section('place-title', 'Le sac')
@section('content')
@include('components.shop.item-art')
@php
    $has = fn($key) => ($owned[$key] ?? 0) > 0;
    $consumables = array_filter($items, fn($i, $k) => $i['category'] === 'consumable' && $has($k), ARRAY_FILTER_USE_BOTH);
    $toys = array_filter($items, fn($i, $k) => $i['category'] === 'toy' && $has($k), ARRAY_FILTER_USE_BOTH);
@endphp
<div id="inventory" data-items="{{ json_encode($items) }}" data-decor="{{ json_encode($decor) }}">
<nav class="place-tabs" role="tablist" aria-label="Poches du sac">
    @foreach([['provisions', 'Provisions', 'cookie'], ['jouets', 'Jouets', 'puzzle'], ['chambre', 'La chambre', 'lamp']] as $i => [$id, $label, $icon])
        <button type="button" class="place-tab" role="tab" data-tab="{{ $id }}" id="tab-{{ $id }}" aria-controls="{{ $id }}" aria-selected="{{ $i ? 'false' : 'true' }}" tabindex="{{ $i ? -1 : 0 }}"><i data-lucide="{{ $icon }}"></i>{{ $label }}</button>
    @endforeach
</nav>

<section id="provisions" class="place-section" role="tabpanel" aria-labelledby="tab-provisions">
<h2>Provisions</h2>
@if(empty($consumables))
    <div class="card p-6 text-center">
        <p class="mb-3 text-muted">Tu n'as plus de nourriture ni de savon, mais tu peux toujours nourrir et laver ton animal sans objet.</p>
        <a href="/shop#consommables" class="btn"><i data-lucide="store" class="size-5"></i> Aller à la boutique</a>
    </div>
@else
    <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        @foreach($consumables as $key => $item)
            <div class="card flex items-center gap-4 p-4">
                <div class="grid size-14 place-items-center rounded-xl border-2 border-line bg-sand">@include('components.shop.item-preview', ['key' => $key, 'item' => $item])</div>
                <p class="flex-1 font-extrabold">{{ $item['name'] }}</p>
                <span class="rounded-full bg-coral px-3 py-1 font-black text-ink">×{{ $owned[$key] }}</span>
            </div>
        @endforeach
    </div>
    <p class="mt-3 text-sm text-muted">Ils servent dans la maison : touche un besoin ou l'objet qui y répond (le frigo, l'étagère de la salle de bain).</p>
@endif
</section>

<section id="jouets" class="place-section" role="tabpanel" aria-labelledby="tab-jouets" hidden>
<h2>Jouets</h2>
@if(empty($toys))
    <div class="card p-6 text-center">
        <p class="mb-3 text-muted">Aucun jouet acheté pour l'instant. La balle, les cubes et la peluche de la chambre sont gratuits.</p>
        <a href="/shop#jouets" class="btn"><i data-lucide="store" class="size-5"></i> Voir les jouets</a>
    </div>
@else
    <p class="mb-3 text-sm text-muted">Ils sont dans la chambre pour toujours : touche-les pour jouer avec ton compagnon.</p>
    <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        @foreach($toys as $key => $item)
            <div class="card flex items-center gap-4 p-4">
                <div class="grid h-16 min-w-16 place-items-center rounded-xl border-2 border-line bg-sand px-1">@include('components.shop.item-preview', ['key' => $key, 'item' => $item, 'class' => 'max-h-full max-w-full'])</div>
                <div class="min-w-0 flex-1"><p class="font-extrabold">{{ $item['name'] }}</p><p class="text-xs text-muted">{{ $item['desc'] }}</p></div>
            </div>
        @endforeach
    </div>
@endif

</section>

{{-- Decorations: install, replace or remove, with a live preview of the room --}}
<section id="chambre" class="place-section" role="tabpanel" aria-labelledby="tab-chambre" hidden>
<h2>La chambre</h2>
<p class="mb-3 text-sm text-muted">Chaque décoration a son emplacement. Installe-en une pour changer la chambre, remplace-la par une autre, ou retire-la : elle reste à toi.</p>
<div class="grid gap-5 lg:grid-cols-2">
    <div class="lg:sticky lg:top-12 lg:self-start">
        <div class="room-frame" id="room-preview" data-room="bedroom" aria-label="Aperçu de la chambre">
            @include('components.house.bedroom-back', ['items' => $items, 'decor' => $decor])
        </div>
    </div>
    <div class="space-y-4">
        @foreach($slots as $slot => $info)
            @php $mine = array_filter($items, fn($i, $k) => $i['category'] === 'decor' && $i['slot'] === $slot && $has($k), ARRAY_FILTER_USE_BOTH); @endphp
            <section class="card p-4" data-slot-panel="{{ $slot }}">
                <h3 class="text-lg">{{ $info['label'] }} <span class="text-sm font-normal text-muted">· {{ $info['hint'] }}</span></h3>
                @if(empty($mine))
                    <p class="mt-1 text-sm text-muted">Pas encore de décoration pour cet emplacement. <a class="font-bold text-sky-deep underline" href="/shop#decorations">Boutique</a></p>
                @else
                    <div class="mt-3 grid gap-3 sm:grid-cols-2">
                        @foreach($mine as $key => $item)
                            <div class="flex items-center gap-3 rounded-xl border-2 border-line bg-surface p-2" data-decor-card="{{ $key }}">
                                <div class="grid h-14 min-w-14 shrink-0 place-items-center rounded-lg bg-sand px-1">@include('components.shop.item-preview', ['key' => $key, 'item' => $item, 'class' => 'max-h-full max-w-full'])</div>
                                <div class="min-w-0 flex-1">
                                    <p class="text-sm font-extrabold leading-tight">{{ $item['name'] }}</p>
                                    <button class="btn btn-soft mt-1 !px-3 !py-1 text-xs" data-place="{{ $key }}" data-slot="{{ $slot }}">Installer</button>
                                    <button class="btn btn-soft mt-1 !px-3 !py-1 text-xs hidden" data-remove="{{ $slot }}" data-remove-of="{{ $key }}">Retirer</button>
                                    <span class="mt-1 hidden items-center gap-1 text-xs font-extrabold text-teal-deep" data-installed-badge><i data-lucide="check" class="size-3.5"></i>Installé</span>
                                </div>
                            </div>
                        @endforeach
                    </div>
                @endif
            </section>
        @endforeach
    </div>
</div>
</section>
</div>
@endsection
