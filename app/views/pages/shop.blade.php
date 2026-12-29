@extends('layouts.place')
@section('title', 'Boutique — TamaLife')
@section('place', 'shop')
@section('place-icon', 'store')
@section('place-title', 'La boutique')
@section('content')
@php
    $consumables = ['food' => 'Nourriture', 'soap' => 'Hygiène', 'bed' => 'Repos'];
    $tabs = [['consommables', 'Consommables', 'cookie'], ['jouets', 'Jouets', 'puzzle'], ['decorations', 'Décorations', 'lamp'], ['recompenses', 'Récompenses', 'heart']];
@endphp
@include('components.shop.item-art')
<div id="shop" data-items="{{ json_encode($items) }}">
<p class="place-lead">Les soins et les caresses sont gratuits : la boutique sert à gâter ton compagnon et à décorer sa chambre. Rien n'est obligatoire.</p>
<nav class="place-tabs" role="tablist" aria-label="Rayons de la boutique">
    @foreach($tabs as $i => [$id, $label, $icon])
        <button type="button" class="place-tab" role="tab" data-tab="{{ $id }}" id="tab-{{ $id }}" aria-controls="{{ $id }}" aria-selected="{{ $i ? 'false' : 'true' }}" tabindex="{{ $i ? -1 : 0 }}"><i data-lucide="{{ $icon }}"></i>{{ $label }}</button>
    @endforeach
</nav>

{{-- Consumables: used up --}}
<section id="consommables" class="place-section" role="tabpanel" aria-labelledby="tab-consommables">
    <p>Utilisés une fois, puis il faut en racheter. Jamais indispensables : on peut toujours nourrir, laver et coucher son compagnon sans rien acheter.</p>
    @foreach($consumables as $type => $title)
        <h3>{{ $title }}</h3>
        <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            @foreach($items as $key => $item)
                @if($item['category'] === 'consumable' && $item['type'] === $type)
                    @include('components.shop.card', ['key' => $key, 'item' => $item])
                @endif
            @endforeach
        </div>
    @endforeach
</section>

{{-- Toys: bought once, used as often as wanted --}}
<section id="jouets" class="place-section" role="tabpanel" aria-labelledby="tab-jouets" hidden>
    <p>Achetés une seule fois, ils restent dans la chambre : touche-les pour jouer. Ton compagnon peut aussi s'en servir tout seul, et finir par avoir un préféré.</p>
    <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        @foreach($items as $key => $item)
            @if($item['category'] === 'toy') @include('components.shop.card', ['key' => $key, 'item' => $item]) @endif
        @endforeach
    </div>
</section>

{{-- Decorations by slot --}}
<section id="decorations" class="place-section" role="tabpanel" aria-labelledby="tab-decorations" hidden>
    <p>Achète-les une fois, puis installe-les depuis le <a class="font-bold text-sky-deep underline" href="/inventory#chambre">sac</a> : tu peux les changer ou les retirer quand tu veux.</p>
    @foreach($slots as $slot => $info)
        @php $inSlot = array_filter($items, fn($i) => ($i['category'] === 'decor') && $i['slot'] === $slot && isset($i['price'])); @endphp
        @if($inSlot)
            <h3>{{ $info['label'] }} <span class="text-sm font-normal text-muted">· {{ $info['hint'] }}</span></h3>
            <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                @foreach($inSlot as $key => $item) @include('components.shop.card', ['key' => $key, 'item' => $item]) @endforeach
            </div>
        @endif
    @endforeach
</section>

{{-- Rewards of the affection: not for sale --}}
<section id="recompenses" class="place-section" role="tabpanel" aria-labelledby="tab-recompenses" hidden>
    <p>Ces décorations ne s'achètent pas : elles arrivent toutes seules quand la relation avec ton compagnon grandit. Une fois débloquées, elles sont à toi pour toujours.</p>
    <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        @php $rewards = array_filter($items, fn($i) => isset($i['unlock_tier'])); uasort($rewards, fn($a, $b) => $a['unlock_tier'] <=> $b['unlock_tier']); @endphp
        @foreach($rewards as $key => $item)
            @include('components.shop.card', ['key' => $key, 'item' => $item])
        @endforeach
    </div>
</section>
</div>
@endsection
