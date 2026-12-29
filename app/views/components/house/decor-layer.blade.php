{{--
    Component: the decorations of ONE slot of the room, drawn in the room SVG. Parameters: $slot, $items, $decor.
    Every decoration of the slot is in the page (only the installed one is shown): the browser can change the decor
    without reloading the page (resources/js/room/decor.js). Without JavaScript the server-side choice is shown.
--}}
@foreach($items as $key => $item)
    @if(($item['category'] ?? '') === 'decor' && ($item['slot'] ?? '') === $slot && isset($item['art']))
        <use class="room-decor-item" data-slot="{{ $slot }}" data-item="{{ $key }}" href="#art-{{ $key }}" x="{{ $item['art']['x'] }}" y="{{ $item['art']['y'] }}" width="{{ $item['art']['w'] }}" height="{{ $item['art']['h'] }}"@if(($decor[$slot] ?? null) !== $key) style="display:none"@endif/>
    @endif
@endforeach
