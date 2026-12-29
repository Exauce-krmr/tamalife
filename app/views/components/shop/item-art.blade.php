{{--
    Component: the drawings of the toys and of the decorations (SVG symbols).
    They are used twice: in the room (components/house/bedroom-back.blade.php and room-front.blade.php, placed with <use> at the
    position given by "art" in the catalogue, tables toys and decorations) and as the preview of the item in the shop and the inventory.
    The curtains are not here: they are the same shapes as the room, only their color changes (CSS variables).
    This file is generated once; each symbol has the size of its "art" (x, y, w, h) so the drawing is never stretched.
--}}
<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false">
    {!! svg('items/art') !!}
</svg>
