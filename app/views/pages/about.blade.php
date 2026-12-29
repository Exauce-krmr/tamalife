@extends('layouts.place')
@section('title', 'À propos — TamaLife')
@section('place', 'about')
@section('place-icon', 'info')
@section('place-title', 'À propos')
@section('content')

<div class="grid gap-4 md:grid-cols-2">
    <section class="card p-5">
        <h2 class="mb-3 text-xl text-teal-deep">Le projet</h2>
        <p class="text-ink/85">TamaLife est un projet scolaire : un Tamagotchi virtuel qui vit en temps réel. Toutes les règles sont calculées et validées par le serveur PHP ; le JavaScript sert uniquement à afficher et animer.</p>
    </section>

    <section class="card p-5">
        <h2 class="mb-3 text-xl text-sun-deep">Technologies</h2>
        <ul class="space-y-1 text-ink/85">
            <li>• Backend : PHP, Leaf MVC, Blade, Eloquent</li>
            <li>• Base de données : MariaDB</li>
            <li>• Frontend : Vite, Tailwind CSS, GSAP, Lucide</li>
            <li>• Infrastructure : Docker et Docker Compose</li>
        </ul>
    </section>

    <section class="card p-5">
        <h2 class="mb-3 text-xl text-sky-deep">Architecture MVC</h2>
        <ul class="space-y-1 text-ink/85">
            <li>• <b>Routes</b> : app/routes/_app.php</li>
            <li>• <b>Contrôleurs</b> : app/controllers</li>
            <li>• <b>Modèles</b> : app/models (Eloquent)</li>
            <li>• <b>Vues</b> : app/views (Blade)</li>
            <li>• <b>Règles du jeu</b> : app/services/GameEngine.php</li>
        </ul>
    </section>

    <section class="card p-5">
        <h2 class="mb-3 text-xl text-coral-deep">Utilisation de l'IA</h2>
        <p class="text-ink/85">Ce projet a été réalisé avec l'aide de l'assistant IA Claude (Anthropic) : architecture, génération du code, documentation. Le détail des demandes et des vérifications est dans <code class="rounded bg-sand px-1.5">docs/AI_USAGE.md</code>.</p>
    </section>

    <section class="card p-5 md:col-span-2">
        <h2 class="mb-3 text-xl text-berry-deep">Comment jouer</h2>
        <p class="text-ink/85">Ton animal vit même quand tu fermes le site : la faim, le bonheur, l'énergie et la propreté baissent doucement avec le temps. Après une longue absence il a besoin de soins, mais ton absence ne le met jamais en danger. Nourris-le, joue avec lui et nettoie-le (il refuse quand il n'en a pas besoin), et couche-le quand il est fatigué : il dort plusieurs heures et récupère son énergie, tu peux le réveiller plus tôt mais il aura moins récupéré. Les soins utiles te rapportent quelques pièces, dans la limite de 40 par jour, pour acheter des objets dans la boutique.</p>
    </section>

    {{-- Controls of the controller (resources/js/pad/). The symbols are drawn by resources/js/pad/hints.js for the pad in use. --}}
    @php
        $padRows = [
            ['ls', 'Joystick gauche', 'Dans la maison : déplacer la patte (plus tu inclines, plus elle va vite). Dans une fenêtre : choisir'],
            ['dpad', 'Croix', 'Petits pas précis de la patte ; dans une fenêtre ou une page : choisir'],
            ['a', 'Bouton du bas (A sur Xbox, Croix sur PlayStation)', 'Toucher, valider ; maintenir pour caresser, prendre, porter, frotter'],
            ['b', 'Bouton de droite (B, Rond)', 'Lâcher ce que tu tiens, fermer, arrêter une activité'],
            ['x', 'Bouton de gauche (X, Carré)', 'À l\'adoption : proposer un prénom'],
            ['lb rb', 'Gâchettes hautes (LB / RB, L1 / R1)', 'Pièce précédente, pièce suivante ; sections des autres pages'],
            ['rs', 'Joystick droit', 'Faire défiler la page, une liste, la pièce sur un petit écran'],
            ['menu', 'Menu (Options)', 'Menu du jeu : boutique, sac, journal…'],
            ['view', 'Affichage (Create)', 'La fenêtre des commandes, dans le jeu'],
        ];
    @endphp
    <section id="manette" class="card p-5 md:col-span-2">
        <h2 class="mb-3 text-xl text-teal-deep">Jouer à la manette</h2>
        <p class="mb-3 text-ink/85">Branche une manette Xbox, PlayStation ou une manette PC compatible, puis appuie sur un de ses boutons : le navigateur ne la montre au jeu qu'après ce premier appui. Les symboles ci-dessous suivent ta manette (<span data-pad-family>compatible</span>). La souris, le clavier et le tactile marchent toujours, et tu peux passer de l'un à l'autre à tout moment.</p>
        <ul class="grid gap-2 text-ink/85">
            @foreach($padRows as [$keys, $name, $what])
                <li class="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span class="inline-flex min-w-16 gap-1 text-lg" data-pad-glyph="{{ $keys }}" aria-hidden="true"></span>
                    <b class="min-w-0">{{ $name }}</b><span>— {{ $what }}</span>
                </li>
            @endforeach
        </ul>
        <h3 class="mt-4 mb-2 text-lg text-teal-deep">Au clavier, sans souris</h3>
        <p class="mb-2 text-ink/85">Dans la maison, les <b>flèches</b> ou <b>W A S D</b> (<b>Z Q S D</b> sur un clavier français) déplacent la même patte : un petit appui pour viser, maintenues elles accélèrent. <b>Entrée</b> ou <b>Espace</b> touche ; maintenus, ils caressent, prennent, portent ou frottent. <b>Échap</b> lâche ce que tu tiens ou ferme. Les touches <b>1</b> à <b>5</b> changent de pièce. <b>Tab</b> reste possible : l'objet atteint s'allume, Entrée l'utilise.</p>
        <p class="mt-3 text-sm text-muted">Le texte d'un prénom, d'un pseudo ou d'un mot de passe s'écrit au clavier : le navigateur n'offre pas de clavier à l'écran pour la manette.</p>
    </section>
</div>
@endsection
