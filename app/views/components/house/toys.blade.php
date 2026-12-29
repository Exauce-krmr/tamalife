{{-- Les jouets achetés dans la boutique, posés dans la chambre (repère « toys » de resources/svg/house/bedroom-front.svg). $items, $owned --}}
@foreach(($items ?? []) as $key => $item)
    @if(($item['category'] ?? '') === 'toy' && isset($item['art']))
        <g id="room-toy-{{ $key }}" class="room-toy" data-item="{{ $key }}"@if(!isset(($owned ?? [])[$key])) style="display:none"@endif>
            <use href="#art-{{ $key }}" x="{{ $item['art']['x'] }}" y="{{ $item['art']['y'] }}" width="{{ $item['art']['w'] }}" height="{{ $item['art']['h'] }}"/>
        </g>
    @endif
@endforeach
