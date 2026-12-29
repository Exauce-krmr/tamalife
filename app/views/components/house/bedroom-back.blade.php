{{--
    Component: the bedroom scene (decor only, pure SVG, no image file).
    - viewBox 800x600, anchored at the bottom: on wide and short frames the top of the wall is cropped, never the floor.
    - The light of the room changes with the time of day. Everything that changes (sky, hills, sun, moon, stars,
      tint, light beam, lamp, window bars) is driven by CSS variables written by resources/js/room/daylight.js.
      Their default values (see .room-frame in app.css) are the daylight look: without JavaScript the room stays like that.
    - Ids starting with "room-" are hooks for the animation code. Do not rename them.
    - Small ambient movements (curtains, leaves, tree, clouds, lamp halo, light beam) are CSS animations, see
      "Ambient life" in app.css. They only run without prefers-reduced-motion. Each moving part is wrapped in its own
      <g> so the animation never replaces a transform attribute of the drawing.
    - Decorations (catalogue in MariaDB: room_slots, items, decorations): the default drawing stays, and every decoration of a slot is
      drawn above it with <use> (see room-decor-layer.blade.php), shown only if installed. The curtains change color with
      CSS variables (they keep their breeze animation). Variables: $items, $decor (slot => item key).
    - The pet is NOT drawn here: it is an HTML layer placed on top of this scene (see game.blade.php).
    - The toys and the food bowl are in room-front.blade.php: that layer is drawn OVER the pet, so the pet
      walks behind them.
--}}
<svg class="room-svg room-back" data-room-layer="bedroom" viewBox="0 0 800 600" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
    {!! svg('house/bedroom-back', ['decor-frame' => view('components.house.decor-layer', ['slot' => 'frame', 'items' => $items ?? [], 'decor' => $decor ?? []]), 'decor-wall_right' => view('components.house.decor-layer', ['slot' => 'wall_right', 'items' => $items ?? [], 'decor' => $decor ?? []]), 'decor-hanging' => view('components.house.decor-layer', ['slot' => 'hanging', 'items' => $items ?? [], 'decor' => $decor ?? []]), 'decor-bedding' => view('components.house.decor-layer', ['slot' => 'bedding', 'items' => $items ?? [], 'decor' => $decor ?? []]), 'decor-rug' => view('components.house.decor-layer', ['slot' => 'rug', 'items' => $items ?? [], 'decor' => $decor ?? []]), 'decor-corner' => view('components.house.decor-layer', ['slot' => 'corner', 'items' => $items ?? [], 'decor' => $decor ?? []])]) !!}
</svg>
