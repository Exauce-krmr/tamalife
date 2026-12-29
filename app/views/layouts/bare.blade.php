<!DOCTYPE html>
<html lang="fr">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <meta name="csrf-token" content="{{ csrf_token() }}">
    {{-- the player chose "Réduire les animations" (Réglages, resources/js/shared/motion.js): known before the first paint --}}
    <script>try { if (localStorage.getItem("tama.calm") === "1") document.documentElement.setAttribute("data-calm", ""); } catch (e) {}</script>
    <title>@yield('title', 'TamaLife')</title>
    {{-- From one screen of the entrance to the next (the account -> the companion -> the game): the browser cross-fades the two pages
         instead of a white flash, and the steps of the adoption stay in place (view-transition-name in app.css). --}}
    <style>@view-transition { navigation: auto; } ::view-transition-group(*) { animation-duration: .22s; } @media (prefers-reduced-motion: reduce) { @view-transition { navigation: none; } }</style>
    {{-- the same screen shown again (an error of the server): no fade, it would only hold the clicks back during it --}}
    <script>addEventListener('pagereveal', (e) => { const from = window.navigation?.activation?.from?.url; if (e.viewTransition && from && new URL(from).pathname === location.pathname) { const t = e.viewTransition; [t.ready, t.finished, t.updateCallbackDone].forEach((p) => p?.catch(() => {})); t.skipTransition(); } });
    // (only towards a screen of the entrance or of the adoption: the game and the pages have no transition, it would be given up)
    addEventListener('pageswap', (e) => { const t = e.viewTransition; if (!t) return; [t.ready, t.finished, t.updateCallbackDone].forEach((p) => p?.catch(() => {})); const to = e.activation?.entry?.url; if (to && !['/', '/login', '/register', '/pet/create', '/game'].includes(new URL(to).pathname)) t.skipTransition(); });</script>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link href="https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600;700&family=Nunito:wght@400;700;800;900&display=swap" rel="stylesheet">
    {!! tama_vite(array_merge(['resources/js/pages/app.js'], $pageScripts ?? [])) !!}
</head>
{{-- Layout without any site interface (no header, no navigation, no footer): the page IS the screen, used by the adoption scene. --}}
<body class="m-0 p-0">
@yield('content')
@include('components.ui.rotate-gate')
</body>
</html>
