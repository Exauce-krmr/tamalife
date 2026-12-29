{{--
    The entrance of the house (docs/conception/refonte-experience.md §12): the room of the adoption, a companion who lives there, and two paths
    that say what they do — « Adopter mon compagnon » (I am new: an account, then my companion) and « Retrouver mon compagnon » (I have
    an account). A player already logged in sees ONE path: « Retrouver <name> ». The panels open over this scene (components/entry/panels).
    Behaviour: resources/js/pages/entry.js. Variables: $panel (null, 'login', 'register'), $user, $pet (the companion of the account, if any).
--}}
@php $paw = '<svg class="path-paw" viewBox="-32 -32 64 64" aria-hidden="true">' . svg('ui/path-paw') . '</svg>'; @endphp
<div id="entry" class="scene entry{{ $panel ? ' has-panel' : '' }}" data-panel="{{ $panel ?? '' }}">
    @include('components.entry.backdrop')
    <p class="entry-logo"><i data-lucide="paw-print"></i>TamaLife</p>
    <p class="entry-tagline">Un petit compagnon vit chez toi, même quand tu n'es pas là. Prends soin de lui.</p>
    <div class="entry-pet" aria-hidden="true">
        <span class="creature-shadow"></span>
        @include('components.pet.sprite', ['species' => $pet['species'] ?? 'blob', 'mood' => 'happy', 'dirty' => false, 'size' => 'w-full', 'id' => 'entry-pet', 'label' => ''])
    </div>
    <nav class="entry-paths" aria-label="Entrer dans la maison">
        @if($user && $pet)
            <a class="entry-path is-main" href="/game" data-pad-first>
                <span class="entry-path-icon">{!! $paw !!}</span>
                <span class="entry-path-text"><b>Retrouver {{ $pet['name'] }}</b><span>{{ $kind }} t'attend à la maison.</span></span>
                <i data-lucide="chevron-right" class="entry-path-go"></i>
            </a>
        @elseif($user)
            <a class="entry-path is-main" href="/pet/create" data-pad-first>
                <span class="entry-path-icon">{!! $paw !!}</span>
                <span class="entry-path-text"><b>Adopter mon compagnon</b><span>Choisis-le, puis donne-lui son prénom.</span></span>
                <i data-lucide="chevron-right" class="entry-path-go"></i>
            </a>
        @else
            <a class="entry-path is-main" href="/register" data-entry-open="register" data-pad-first>
                <span class="entry-path-icon">{!! $paw !!}</span>
                <span class="entry-path-text"><b>Adopter mon compagnon</b><span>Nouveau ici : je crée mon compte, puis je choisis mon compagnon.</span></span>
                <i data-lucide="chevron-right" class="entry-path-go"></i>
            </a>
            <a class="entry-path" href="/login" data-entry-open="login">
                <span class="entry-path-icon"><i data-lucide="house"></i></span>
                <span class="entry-path-text"><b>Retrouver mon compagnon</b><span>J'ai déjà un compte : je me connecte.</span></span>
                <i data-lucide="chevron-right" class="entry-path-go"></i>
            </a>
        @endif
    </nav>
    {{-- (À propos: hidden for now, 16 December; the page /about stays) --}}
</div>
