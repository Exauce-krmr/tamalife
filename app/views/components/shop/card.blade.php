{{--
    Component: one item of the shop. Parameters: $key, $item, $owned (key => quantity), $decor (slot => key), $tiers.
    States: buyable (price button) | owned (toy, decoration: bought once) | installed | locked reward (affection tier).
--}}
@php
    $labels = ['hunger'=>'Faim','happiness'=>'Bonheur','energy'=>'Énergie','cleanliness'=>'Propreté','health'=>'Santé'];
    $category = ['consumable' => 'Consommable', 'toy' => 'Jouet réutilisable', 'decor' => 'Décoration'][$item['category']];
    $qty = $owned[$key] ?? 0;
    $isOwned = $qty > 0;
    $installed = ($item['category'] === 'decor') && (($decor[$item['slot']] ?? null) === $key);
    $reward = isset($item['unlock_tier']);
@endphp
<div class="card flex items-start gap-4 p-4" data-anim data-card="{{ $key }}">
    <div class="grid h-16 min-w-16 shrink-0 place-items-center rounded-xl border-2 border-line bg-sand px-1 {{ $reward && !$isOwned ? 'opacity-60' : '' }}">
        @include('components.shop.item-preview', ['key' => $key, 'item' => $item, 'class' => 'max-h-full max-w-full'])
    </div>
    <div class="min-w-0 flex-1">
        <p class="font-extrabold leading-tight">{{ $item['name'] }}</p>
        <p class="text-[11px] font-bold uppercase tracking-wide text-muted">{{ $category }}@if($item['category'] === 'decor') · {{ $slots[$item['slot']]['label'] ?? '' }}@endif</p>
        <p class="text-[13px] text-ink/85">{{ $item['desc'] }}</p>
        @if(!empty($item['effects']))
            <p class="text-xs text-muted">
                @foreach($item['effects'] as $stat => $v){{ $v > 0 ? '+' : '' }}{{ $v }} {{ $labels[$stat] }}{{ !$loop->last ? ' · ' : '' }}@endforeach
                @if($item['category'] === 'toy') (à chaque partie)@endif
            </p>
        @endif
        @if($item['category'] === 'consumable')
            <p class="text-xs text-muted">Possédés : <span data-owned="{{ $key }}">{{ $qty }}</span></p>
        @endif
        <div class="mt-2" data-state="{{ $key }}">
        @if($reward)
            @php $tier = $tiers[$item['unlock_tier'] - 1]; @endphp
            @if($isOwned)
                <span class="inline-flex items-center gap-1 rounded-full bg-coral/30 px-3 py-1 text-sm font-extrabold"><i data-lucide="heart" class="size-4"></i>Débloqué</span>
            @else
                <p class="flex items-start gap-1 text-left text-xs font-bold text-muted"><i data-lucide="lock" class="mt-0.5 size-3.5 shrink-0"></i><span>Se débloque au palier « {{ $tier['name'] }} » ({{ $tier['at'] }} points d'affection)</span></p>
            @endif
        @elseif($item['category'] !== 'consumable' && $isOwned)
            <span class="inline-flex items-center gap-1 rounded-full bg-teal/30 px-3 py-1 text-sm font-extrabold text-teal-deep"><i data-lucide="check" class="size-4"></i>{{ $installed ? 'Installé' : 'Possédé' }}</span>
        @else
            <button data-buy="{{ $key }}" data-category="{{ $item['category'] }}" class="btn !px-3 !py-2 text-sm" style="--btn:#f6c445" aria-label="Acheter {{ $item['name'] }}">@include('components.ui.coin', ['class' => 'size-5']){{ $item['price'] }}</button>
        @endif
    </div>
    </div>
</div>
