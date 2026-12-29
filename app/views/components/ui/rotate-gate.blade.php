{{-- Phones are played in landscape only (decision of 21 December): held upright, a phone shows this screen and nothing of the page
     behind it (the page stays laid out underneath, hidden, so nothing has to be rebuilt when the phone is turned). Shown by CSS alone
     (app.css, « Téléphone : paysage seulement »): a touch screen, upright, narrower than 600 px. Computers and tablets never see it.
     When the browser allows it (installed app, full screen), resources/js/ui/orientation.js also locks the landscape. --}}
<div class="rotate-gate" role="dialog" aria-modal="true" aria-labelledby="rotate-gate-title">
    <svg class="rotate-gate-art" viewBox="0 0 200 200" aria-hidden="true">{!! svg('ui/rotate-phone') !!}</svg>
    <p id="rotate-gate-title" class="rotate-gate-text">Tourne ton téléphone pour jouer</p>
</div>
