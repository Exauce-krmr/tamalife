{{--
    A field of the entrance (docs/conception/refonte-experience.md, step 3): a sand box with its label above, no ring, no icon (the keyboard of the
    game comes by itself with a controller: resources/js/ui/text-entry.js); a password has its eye. Variables: $form (the id of the form,
    two forms live on one page), $name, $label, $type ('text' or 'password'), $auto (autocomplete), $value, $attrs (raw), $first (the
    controller starts here).
--}}
@php $id = $form . '-' . $name; $secret = ($type ?? 'text') === 'password'; @endphp
<div class="field{{ $secret ? ' is-secret' : '' }}">
    <label class="field-label" for="{{ $id }}">{{ $label }}</label>
    <div class="field-box">
        <input id="{{ $id }}" class="field-input" name="{{ $name }}" type="{{ $type ?? 'text' }}" autocomplete="{{ $auto }}" value="{{ $value ?? '' }}"
               autocapitalize="off" autocorrect="off" spellcheck="false" required {!! $attrs ?? '' !!} @if(!empty($first)) data-pad-first @endif>
        @if($secret)
            <button type="button" class="field-eye" aria-label="Afficher le mot de passe" aria-pressed="false" tabindex="-1" data-pad-skip><i data-lucide="eye"></i></button>
        @endif
    </div>
</div>
