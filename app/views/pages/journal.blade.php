@extends('layouts.place')
@section('title', 'Album — TamaLife')
@section('place', 'album')
@section('place-icon', 'book-heart')
@section('place-title', $pet ? "L'album de {$pet['name']}" : "L'album")
@section('content')
@php
    $months = ['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
    $when = fn($t) => date('j', $t) . ' ' . $months[date('n', $t) - 1] . ' ' . date('Y', $t) . ', ' . date('H:i', $t);
@endphp
@if(!$pet)
    <div class="album-empty">
        <p>Tu n'as pas encore de compagnon.</p>
        <a href="/pet/create" class="btn"><i data-lucide="paw-print" class="size-5"></i> Adopter un compagnon</a>
    </div>
@else
    <nav class="place-tabs" role="tablist" aria-label="Pages de l'album">
        @foreach([['souvenirs', 'Souvenirs', 'sparkles'], ['relation', 'Votre relation', 'heart'], ['fil-des-jours', 'Le fil des jours', 'calendar-days']] as $i => [$id, $label, $icon])
            <button type="button" class="place-tab" role="tab" data-tab="{{ $id }}" id="tab-{{ $id }}" aria-controls="{{ $id }}" aria-selected="{{ $i ? 'false' : 'true' }}" tabindex="{{ $i ? -1 : 0 }}"><i data-lucide="{{ $icon }}"></i>{{ $label }}</button>
        @endforeach
    </nav>

    {{-- Memories: only real events, the newest first --}}
    <section id="souvenirs" class="place-section" role="tabpanel" aria-labelledby="tab-souvenirs">
        <p>Les souvenirs de {{ $pet['name'] }} arrivent ici tout seuls, au fil des moments passés ensemble. Rien à remplir : c'est juste pour le plaisir de s'en souvenir.</p>
        @if(empty($memories))
            <div class="album-empty">
                <p>Pas encore de souvenir. Ils viendront tout seuls : une caresse, une partie, une nuit tranquille…</p>
                <a href="/game" class="btn"><i data-lucide="play" class="size-5"></i> Retrouver {{ $pet['name'] }}</a>
            </div>
        @else
            <ol class="album-memories">
                @foreach($memories as $m)
                    <li class="album-memory">
                        <span class="album-memory-icon" aria-hidden="true"><i data-lucide="{{ $m['icon'] }}"></i></span>
                        <div class="min-w-0">
                            <p class="album-memory-title">{{ $m['title'] }}</p>
                            <p class="album-memory-text">{{ $m['text'] }}</p>
                            <p class="album-memory-when">{{ $when($m['at']) }}</p>
                        </div>
                    </li>
                @endforeach
            </ol>
        @endif
    </section>

    {{-- The relationship and the character: only what the player has really discovered, in a few kind sentences (no score) --}}
    <section id="relation" class="place-section" role="tabpanel" aria-labelledby="tab-relation" hidden>
        <h2>Votre relation</h2>
        <p class="album-bond-sentence">
            @if($bond['tier'] > 0) {{ $pet['name'] }} est <strong>{{ mb_strtolower($bond['tier_name']) }}</strong>.
            @else {{ $pet['name'] }} apprend encore à te connaître.
            @endif
        </p>
        <ol class="album-tiers">
            @foreach($tiers as $i => $t)
                <li class="{{ $bond['tier'] > $i ? 'is-reached' : '' }}"><i data-lucide="{{ $bond['tier'] > $i ? 'heart' : 'star' }}"></i>{{ $bond['tier'] > $i ? $t['name'] : '???' }}</li>
            @endforeach
        </ol>
        @php
            $known = $bond['discovered'] ?? [];
            $habits = array_filter($persona['habits'], fn($text, $key) => in_array($key, $bond['habits'] ?? [], true), ARRAY_FILTER_USE_BOTH);
            $favorite = $bond['favorite'] ? ($items[$bond['favorite']]['name'] ?? null) : null;
        @endphp
        <h2 class="mt-6">Son caractère</h2>
        @if(empty($known) && empty($habits) && !$favorite)
            <p>Son caractère se découvre peu à peu, en jouant et en passant du temps ensemble.</p>
        @else
            <ul class="album-traits">
                @foreach($known as $trait)
                    <li><p class="font-extrabold">{{ $persona['traits'][$trait]['name'] }}</p>
                        <p class="text-sm text-ink/85">{{ str_replace('{name}', $pet['name'], $persona['traits'][$trait]['text']) }}</p></li>
                @endforeach
                @if($favorite)
                    <li><p class="font-extrabold">Un jouet préféré</p><p class="text-sm text-ink/85">{{ $pet['name'] }} a un faible pour : {{ $favorite }}.</p></li>
                @endif
                @foreach($habits as $text)
                    <li><p class="text-sm text-ink/85">{{ $text }}</p></li>
                @endforeach
            </ul>
        @endif
    </section>

    {{-- The thread of the days: the last actions, told in words (the history of the actions, without chart nor table) --}}
    <section id="fil-des-jours" class="place-section" role="tabpanel" aria-labelledby="tab-fil-des-jours" hidden>
        <p>Les derniers moments passés avec {{ $pet['name'] }}, du plus récent au plus ancien, et l'état de ses besoins juste après.</p>
        @if(empty($days))
            <div class="album-empty"><p>Aucun moment pour l'instant.</p><a href="/game" class="btn"><i data-lucide="play" class="size-5"></i> Aller jouer</a></div>
        @else
            @foreach($days as $day)
                <h3>{{ $day['label'] }}</h3>
                <ol class="album-thread">
                    @foreach($day['moments'] as $m)
                        <li>
                            <span class="album-thread-time">{{ $m['time'] }}</span>
                            <span class="album-thread-icon" aria-hidden="true"><i data-lucide="{{ $m['icon'] }}"></i></span>
                            <span class="min-w-0"><span class="album-thread-text">{{ $m['text'] }}</span><span class="album-thread-needs">{{ $m['needs'] }}</span></span>
                        </li>
                    @endforeach
                </ol>
            @endforeach
        @endif
    </section>
@endif
@endsection
