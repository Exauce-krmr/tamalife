<!DOCTYPE html>
<html lang="fr">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="csrf-token" content="{{ csrf_token() }}">
    {{-- the player chose "Réduire les animations" (Réglages, resources/js/shared/motion.js): known before the first paint --}}
    <script>try { if (localStorage.getItem("tama.calm") === "1") document.documentElement.setAttribute("data-calm", ""); } catch (e) {}</script>
    <title>@yield('title', 'TamaLife')</title>
    @yield('head')
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link href="https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600;700&family=Nunito:wght@400;700;800;900&display=swap" rel="stylesheet">
    {{-- Vite: Tailwind CSS + shared JS (+ page specific scripts) --}}
    {!! tama_vite(array_merge(['resources/js/pages/app.js'], $pageScripts ?? [])) !!}
</head>
{{-- The layout of the game screen only (pages/game.blade.php): the game has its own bar and menu. The other screens are places of the
     game (layouts/place.blade.php) or scenes of the entrance (layouts/bare.blade.php). --}}
<body class="house-body">

<main>
    @if($msg = flash('success'))
        {{-- On the game screen a message must not push the room down: it floats and fades by itself --}}
        <div class="flash-float font-bold text-leaf-deep" role="status">{{ $msg }}</div>
    @endif
    @yield('content')
</main>
@include('components.ui.rotate-gate')

</body>
</html>
