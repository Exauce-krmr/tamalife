@php $pageScripts = ['resources/js/pages/pet-create.js']; @endphp
@extends('layouts.bare')
@section('title', 'Choisis ton compagnon — TamaLife')
@section('content')
{{--
    Adoption: a casting scene (docs/conception/historique-des-decisions.md, maquette 1_selection). The five companions live in the room of the entrance; the one
    in front steps forward in a soft light, the others step back. A plate says its name, what it is like, its place in the row and ONE
    action. Then its name, written in the plate (« Au hasard » proposes one, for every device). Behaviour: resources/js/pages/pet-create.js.
    The form sent to the server is unchanged (POST /pet: name + species).
--}}
@php $tints = ['blob' => '#3f86c2', 'flame' => '#d4742a', 'sprout' => '#4f9a52', 'kitty' => '#cf5f8c', 'rabbit' => '#7d6cc4']; @endphp
<div id="creator" class="scene casting" data-step="choose">
    @include('components.entry.backdrop')

    <h1 id="creator-title" class="scene-title">{{ $previous ? 'Un nouveau départ' : 'Choisis ton compagnon' }}</h1>
    @if($previous)<p class="scene-sub">{{ $previous['name'] }} nous a quittés. Un nouveau compagnon t'attend.</p>@endif
    @php flash('success'); @endphp
    {{-- the three steps of the adoption (the account is done): the same element as on the screen of the account --}}
    <div class="casting-steps">@include('components.entry.steps', ['now' => 2])</div>

    <form method="post" action="/pet" id="creator-form" class="scene-form">
        <input type="hidden" name="_token" value="{{ csrf_token() }}">
        <input type="hidden" name="species" id="creator-species" value="">

        <noscript>
            <div class="scene-plain">
                <label>Nom <input class="input" name="name" required minlength="2" maxlength="20"></label>
                @foreach($species as $key => $label)
                    <label><input type="radio" name="species" value="{{ $key }}" {{ $loop->first ? 'checked' : '' }}> {{ $info[$key]['kind'] }}</label>
                @endforeach
                <button class="btn">Adopter</button>
            </div>
        </noscript>

        <div id="creator-stage" class="scene-stage" aria-label="Les cinq compagnons">
            @foreach($species as $key => $label)
                <button type="button" class="creature" data-species="{{ $key }}" data-kind="{{ $info[$key]['kind'] }}" data-desc="{{ $info[$key]['desc'] }}" style="--tint: {{ $tints[$key] ?? '#c0563f' }}"
                        aria-label="{{ $info[$key]['kind'] }}">
                    <span class="creature-glow" aria-hidden="true"></span>
                    <span class="creature-shadow" aria-hidden="true"></span>
                    <span class="creature-art">
                        @include('components.pet.sprite', ['species' => $key, 'mood' => 'neutral', 'dirty' => false, 'size' => 'w-full', 'id' => '', 'label' => $info[$key]['kind']])
                    </span>
                </button>
            @endforeach
        </div>

        {{-- The plate: the companion in front (step 1), then its name (step 2) --}}
        <div id="creator-plate" class="casting-plate" aria-live="polite">
            <div class="plate-choose">
                <p id="plate-name" class="plate-name"></p>
                <p id="plate-desc" class="plate-desc"></p>
                <ol class="plate-dots" aria-hidden="true">@foreach($species as $key => $label)<li data-dot="{{ $key }}"></li>@endforeach</ol>
                <button type="button" id="creator-pick" class="scene-btn"><i data-lucide="heart"></i> <span id="creator-pick-label">Choisir</span></button>
            </div>
            <div class="plate-name-step">
                <p id="plate-kind" class="plate-name"></p>
                <p id="plate-kind-sub" class="plate-kind-sub" aria-hidden="true"></p>
                @if($error)<p class="entry-error" role="alert"><i data-lucide="triangle-alert"></i>{{ $error }}</p>@endif
                <div class="field">
                    <label class="field-label" for="creator-input">Son prénom (2 à 20 lettres)</label>
                    <div class="field-box">
                        <input id="creator-input" class="field-input" name="name" required minlength="2" maxlength="20" autocomplete="off" autocapitalize="words" spellcheck="false" data-pad-first>
                    </div>
                </div>
                <button type="button" class="vkb-optin" data-vkb-optin>Écrire avec le clavier de TamaLife</button>
                <div class="plate-actions">
                    <button type="button" id="creator-random" class="scene-btn is-soft"><i data-lucide="shuffle"></i> Au hasard</button>
                    <button id="creator-adopt" class="scene-btn"><i data-lucide="paw-print"></i> Adopter</button>
                </div>
            </div>
        </div>
        <button type="button" id="creator-back" class="scene-back" aria-label="Changer de compagnon"><i data-lucide="arrow-left"></i><span>Changer</span></button>
    </form>
</div>
@endsection
