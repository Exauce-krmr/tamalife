{{--
    Component: foreground of the bedroom (pure SVG), same viewBox as room.blade.php so both layers line up.
    It is drawn OVER the pet: whatever is here (toys, food bowl) is in front of the pet, so the pet never walks over it.
    The floor area where the pet may walk ends above the bottom of these objects (see resources/js/pet/body/motion.js).
--}}
<svg class="room-svg room-front" data-room-layer="bedroom" viewBox="0 0 800 600" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
    {!! svg('house/bedroom-front', ['toys' => view('components.house.toys', ['items' => $items ?? [], 'owned' => $owned ?? []])]) !!}
</svg>
