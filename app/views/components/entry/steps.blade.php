{{--
    The three steps of an adoption, seen from the first one (docs/conception/refonte-experience.md §12): my account, my companion, its name.
    The same element on the three screens (a cross-document view transition keeps it in place between them). Variable: $now (1, 2 or 3).
--}}
<ol class="adopt-steps" aria-label="Les étapes de l'adoption">
    @foreach([1 => ['Mon compte', 'Compte'], 2 => ['Mon compagnon', 'Compagnon'], 3 => ['Son prénom', 'Prénom']] as $i => [$long, $short])
        <li class="{{ $i === $now ? 'is-now' : ($i < $now ? 'is-done' : '') }}" @if($i === $now) aria-current="step" @endif data-step-of="{{ $i }}">
            <b aria-hidden="true">@if($i < $now)<i data-lucide="check"></i>@else{{ $i }}@endif</b><span class="adopt-step-long">{{ $long }}</span><span class="adopt-step-short">{{ $short }}</span>
        </li>
    @endforeach
</ol>
