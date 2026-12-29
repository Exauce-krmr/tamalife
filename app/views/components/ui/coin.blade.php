{{--
    Component: the game coin, a gold coin with a paw print (drawn in the style of the pet, not a generic icon).
    Parameter: $class (Tailwind size classes, default size-4). The same drawing is in resources/js/shared/ui.js for the toasts.
--}}
<svg class="coin shrink-0 {{ $class ?? 'size-4' }}" viewBox="0 0 24 24" aria-hidden="true">{!! svg('ui/coin') !!}</svg>
