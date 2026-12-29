{{-- Bathroom foreground: a bath mat, a stool with a brush. Drawn over the pet. --}}
<svg class="room-svg room-front" data-room-layer="bathroom" viewBox="0 0 800 600" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
    {!! svg('house/bathroom-front') !!}
</svg>

{{-- The front of the tub, drawn OVER the pet while it sits in the tub (class .is-in-tub on the frame, see bathroom/bath.js): the water in
     front of it (the same surface as behind, cut at the pet's waterline), a soft ripple line on its body, then the front lip of the rim
     and the front wall. Exactly the drawing of bathroom-back.blade.php at the same place, so it appears without any jump. Its own
     evening light (.room-tint, clipped to the tub) instead of the dimming of the actors, so it matches the back layer. --}}
<svg class="room-svg room-tub-front" data-room-layer="bathroom" viewBox="0 0 800 600" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
    {!! svg('house/bathroom-tub-front') !!}
</svg>
