{{--
    Component: the picture of an item (shop and inventory). Parameters: $key, $item, $class (size of the picture).
      - toys and decorations: their drawing (the same symbol as in the room, see item-art.blade.php)
      - curtains: a small pair of curtains in the color of the item
      - consumables: their Lucide icon
--}}
@php $class = $class ?? 'h-14 w-14'; @endphp
@if(isset($item['art']))
    {{-- wide drawings (rugs, garlands) get a wider picture so they stay readable --}}
    <svg viewBox="0 0 {{ $item['art']['w'] }} {{ $item['art']['h'] }}" class="{{ $item['art']['w'] / $item['art']['h'] > 2 ? 'w-24' : 'h-14 w-auto' }}" role="img" aria-label="{{ $item['name'] }}"><use href="#art-{{ $key }}"/></svg>
@elseif(isset($item['colors']))
    <svg viewBox="0 0 80 60" class="{{ $class }}" role="img" aria-label="{{ $item['name'] }}">{!! svg('items/curtains', ['main' => $item['colors']['main'], 'fold' => $item['colors']['fold']]) !!}</svg>
@else
    <i data-lucide="{{ $item['icon'] }}" class="size-7 text-coral-deep"></i>
@endif
