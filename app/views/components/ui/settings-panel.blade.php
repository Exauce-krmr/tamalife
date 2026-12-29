{{-- THE RÉGLAGES (the menu of the game ▸ Réglages): a card of the house, two tabs. « Jeu »: move less, the controls of the controller.
     « Compte »: the pseudo, change the password, log out, delete the account (two steps: the password, then the pseudo typed again).
     Everything is checked by the server (AccountController); resources/js/ui/settings.js drives the card. --}}
<div id="settings" class="settings" role="dialog" aria-modal="true" aria-labelledby="settings-title" hidden>
    <div class="settings-card">
        <div class="settings-head">
            <h2 id="settings-title" class="settings-title"><i data-lucide="settings" aria-hidden="true"></i> Réglages</h2>
            <button type="button" class="settings-close" data-settings-close aria-label="Fermer les réglages"><i data-lucide="x"></i></button>
        </div>
        <div class="settings-tabs" role="tablist">
            <button type="button" role="tab" id="tab-game" aria-controls="pane-game" aria-selected="true" data-tab="game"><i data-lucide="gamepad-2" aria-hidden="true"></i> Jeu</button>
            <button type="button" role="tab" id="tab-account" aria-controls="pane-account" aria-selected="false" data-tab="account"><i data-lucide="user" aria-hidden="true"></i> Compte</button>
        </div>

        <section id="pane-game" class="settings-pane" role="tabpanel" aria-labelledby="tab-game">
            <button type="button" class="settings-row" role="switch" aria-checked="false" data-setting-calm>
                <span><span class="settings-row-title">Moins d'animations</span><span class="settings-row-help">Le décor et le compagnon bougent moins.</span></span>
                <span class="menu-switch" aria-hidden="true"></span>
            </button>
            <button type="button" class="settings-row" data-pad-help>
                <span><span class="settings-row-title">Commandes de la manette</span><span class="settings-row-help">Les boutons et ce qu'ils font.</span></span>
                <i data-lucide="gamepad-2" aria-hidden="true"></i>
            </button>
        </section>

        <section id="pane-account" class="settings-pane" role="tabpanel" aria-labelledby="tab-account" hidden>
            <p class="settings-who"><i data-lucide="user" aria-hidden="true"></i> Connecté en tant que <strong>{{ $username }}</strong></p>

            <form class="settings-form" data-account="password" novalidate>
                <h3>Changer le mot de passe</h3>
                <label class="field"><span>Mot de passe actuel</span><input type="password" name="current" autocomplete="current-password" required></label>
                <label class="field"><span>Nouveau mot de passe <small>(6 à 72 caractères)</small></span><input type="password" name="password" autocomplete="new-password" minlength="6" maxlength="72" required></label>
                <label class="field"><span>Confirmer le nouveau</span><input type="password" name="confirm" autocomplete="new-password" required></label>
                <p class="settings-msg" role="status" aria-live="polite"></p>
                <button type="submit" class="btn">Changer le mot de passe</button>
            </form>

            <form method="post" action="/logout" class="settings-logout">
                <input type="hidden" name="_token" value="{{ csrf_token() }}">
                <button type="submit" class="btn btn-soft"><i data-lucide="log-out" class="size-5"></i> Se déconnecter</button>
            </form>

            <div class="settings-danger">
                <h3>Supprimer mon compte</h3>
                <p>C'est définitif : ton compte, {{ $petName }} et ses souvenirs, ton sac, tes décorations, tes pièces et toute ta progression
                   sont effacés. Rien ne pourra être récupéré.</p>
                <button type="button" class="btn btn-soft settings-danger-open" data-account-delete-open>Je veux supprimer mon compte</button>
                <form class="settings-form" data-account="delete" hidden novalidate>
                    <label class="field"><span>Ton mot de passe</span><input type="password" name="password" autocomplete="current-password" required></label>
                    <label class="field"><span>Écris ton pseudo <strong>{{ $username }}</strong> pour confirmer</span><input type="text" name="confirm" autocomplete="off" spellcheck="false" required></label>
                    <p class="settings-msg" role="status" aria-live="polite"></p>
                    <button type="submit" class="btn settings-danger-btn">Supprimer définitivement</button>
                </form>
            </div>
        </section>
    </div>
</div>
