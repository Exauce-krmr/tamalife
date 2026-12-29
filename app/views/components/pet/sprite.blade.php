{{--
    Component: the pet (SVG). Parameters: $species, $mood, $dirty, $size (Tailwind classes), $id (default "pet", empty for the copies of the adoption screen)

    Each species has its OWN drawing (components/pet/art/<species>.blade.php): its own body, head, ears, leaves, flame, tail
    and faces (the faces come from App\Services\PetFaces). They all follow the same contract of classes, so that
    resources/js/pet/ can animate any species (nothing is animated here):
      .pet-bob        walking bounce and lean
      .pet-rig        everything that breathes (tail, ears, body, faces) and shifts its weight
      .pet-tail       tail (kitty, rabbit)
      .pet-ear-l/r    ears (kitty, rabbit), leaves (sprout), side flames (flame); .pet-ear-flame + .pet-flame-base: the flame on top
      .pet-nose       nose (kitty, rabbit), it can twitch
      .pet-foot       hind feet (rabbit): they can thump
      .pet-head-back  ears / leaves / flame   } both move together = "the head"
      .pet-head-front the faces               }
      .eyes           blinking     .mouth  chewing     .pet-fx  bubbles, crumbs, sparkles, sleep Z shapes
    One face is visible at a time: chosen by data-mood, or by data-pose while an action animation plays.
--}}
@php($art = in_array($species, \App\Services\PetFaces::species(), true) ? $species : 'blob')
<svg {!! ($id ?? 'pet') ? 'id="' . e($id ?? 'pet') . '"' : '' !!} class="pet-svg {{ $size ?? 'w-56' }}" viewBox="0 0 200 200" data-species="{{ $species }}" data-mood="{{ $mood }}" data-dirty="{{ $dirty ? 1 : 0 }}" role="img" aria-label="{{ $label ?? 'Animal virtuel' }}">
  <g class="pet-bob"><g class="pet-rig">
    @include('components.pet.art.' . $art)
  </g></g>
  @include('components.pet.art.fx')
</svg>
