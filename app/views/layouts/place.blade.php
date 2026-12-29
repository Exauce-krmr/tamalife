<!DOCTYPE html>
<html lang="fr">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <meta name="csrf-token" content="{{ csrf_token() }}">
    {{-- the player chose "Réduire les animations" (Réglages, resources/js/shared/motion.js): known before the first paint --}}
    <script>try { if (localStorage.getItem("tama.calm") === "1") document.documentElement.setAttribute("data-calm", ""); } catch (e) {}</script>
    <title>@yield('title', 'TamaLife')</title>
    {{-- from the house to a place and back: the browser cross-fades the two pages (as for the entrance), no white flash --}}
    <style>@view-transition { navigation: auto; } ::view-transition-group(*) { animation-duration: .22s; } @media (prefers-reduced-motion: reduce) { @view-transition { navigation: none; } }</style>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link href="https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600;700&family=Nunito:wght@400;700;800;900&display=swap" rel="stylesheet">
    {!! tama_vite(array_merge(['resources/js/pages/app.js', 'resources/js/pages/place.js'], $pageScripts ?? [])) !!}
</head>
{{--
    A PLACE OF THE GAME (the shop, the bag, the album): never a page of a web site. The soft room of the entrance behind, the bar of the
    game on top (the way home, the name of the place, the coins), and one panel dressed as the place (an awning, the flap of a bag, the
    spine of a book). Sections are tabs inside the panel. Escape (B on a controller) goes home (resources/js/pages/place.js).
    Decision: docs/conception/conception-globale.md §6 step 5 and §7.3 (the history becomes a living album).
--}}
@php $user = current_user(); @endphp
<body class="place-body" data-place-kind="@yield('place')">
<div class="scene place-scene" aria-hidden="true">@include('components.entry.backdrop')</div>

<header class="place-bar">
    <a class="place-home" href="/game" data-place-home><i data-lucide="arrow-left"></i><span>Maison</span></a>
    <h1 class="place-title"><span class="place-title-icon" aria-hidden="true"><i data-lucide="@yield('place-icon')"></i></span>@yield('place-title')</h1>
    @if($user)
        <span class="place-coins" aria-label="Pièces d'or">@include('components.ui.coin', ['class' => 'size-5']) <span data-coins>{{ $user['coins'] }}</span></span>
    @endif
</header>

<main class="place-panel">
    @if($msg = flash('success'))
        <div class="place-flash" role="status">{{ $msg }}</div>
    @endif
    @yield('content')
</main>
@include('components.ui.rotate-gate')
</body>
</html>
