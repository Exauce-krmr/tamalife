{{--
    The two panels of the entrance, on every page of the entrance (docs/conception/refonte-experience.md §12): « Adopter mon compagnon » (a new
    account, the first of the three steps of an adoption) and « Retrouver mon compagnon » (log in). Both are real forms sent to the
    server as before (the password managers keep working). resources/js/pages/entry.js opens, closes and switches them IN PLACE (no page
    loaded, no flash): the veil fades in, the panel rises; from one to the other the panel changes its height and its content cross-fade.
    Variables: $panel (null, 'login', 'register'), $error, $old (the pseudo kept after an error, never a password).
--}}
<div class="entry-veil" aria-hidden="true"></div>
<div class="entry-stack" data-panel-stack>
    <form method="post" action="/register" class="entry-panel" id="panel-register" data-panel="register" aria-labelledby="register-title" @if($panel !== 'register') hidden @endif>
        <a class="entry-close" href="/" aria-label="Retour à l'entrée" data-entry-close><i data-lucide="arrow-left"></i></a>
        <h1 id="register-title" class="entry-title">Adopter mon compagnon</h1>
        @include('components.entry.steps', ['now' => 1])
        <p class="entry-lead">Ton compte garde ton compagnon d'une visite à l'autre.</p>
        <input type="hidden" name="_token" value="{{ csrf_token() }}">
        @if($error && $panel === 'register')<p class="entry-error" role="alert"><i data-lucide="triangle-alert"></i>{{ $error }}</p>@endif
        @include('components.entry.field', ['form' => 'register', 'name' => 'username', 'label' => 'Pseudo (3 à 20 lettres, chiffres ou _)', 'type' => 'text', 'auto' => 'username', 'value' => $panel === 'register' ? $old : '', 'attrs' => 'minlength="3" maxlength="20"', 'first' => !($panel === 'register' && $old)])
        @include('components.entry.field', ['form' => 'register', 'name' => 'password', 'label' => 'Mot de passe (6 caractères ou plus)', 'type' => 'password', 'auto' => 'new-password', 'attrs' => 'minlength="6" maxlength="72"', 'first' => $panel === 'register' && $old])
        @include('components.entry.field', ['form' => 'register', 'name' => 'password_confirm', 'label' => 'Le même mot de passe', 'type' => 'password', 'auto' => 'new-password', 'attrs' => 'maxlength="72"'])
        <button class="scene-btn entry-go">Continuer : choisir mon compagnon <i data-lucide="chevron-right"></i></button>
        <button type="button" class="vkb-optin" data-vkb-optin>Écrire avec le clavier de TamaLife</button>
        <p class="entry-switch">J'ai déjà un compagnon ? <a href="/login" data-entry-switch="login">Le retrouver</a></p>
    </form>
    <form method="post" action="/login" class="entry-panel" id="panel-login" data-panel="login" aria-labelledby="login-title" @if($panel !== 'login') hidden @endif>
        <a class="entry-close" href="/" aria-label="Retour à l'entrée" data-entry-close><i data-lucide="arrow-left"></i></a>
        <h1 id="login-title" class="entry-title">Retrouver mon compagnon</h1>
        <p class="entry-lead">Entre ton pseudo et ton mot de passe.</p>
        <input type="hidden" name="_token" value="{{ csrf_token() }}">
        @if($error && $panel === 'login')<p class="entry-error" role="alert"><i data-lucide="triangle-alert"></i>{{ $error }}</p>@endif
        @include('components.entry.field', ['form' => 'login', 'name' => 'username', 'label' => 'Pseudo', 'type' => 'text', 'auto' => 'username', 'value' => $panel === 'login' ? $old : '', 'first' => !($panel === 'login' && $old)])
        @include('components.entry.field', ['form' => 'login', 'name' => 'password', 'label' => 'Mot de passe', 'type' => 'password', 'auto' => 'current-password', 'first' => $panel === 'login' && $old])
        <button class="scene-btn entry-go">Me connecter <i data-lucide="chevron-right"></i></button>
        <button type="button" class="vkb-optin" data-vkb-optin>Écrire avec le clavier de TamaLife</button>
        <p class="entry-switch">Pas encore de compagnon ? <a href="/register" data-entry-switch="register">L'adopter</a></p>
    </form>
</div>
