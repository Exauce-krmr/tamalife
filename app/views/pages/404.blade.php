@extends('layouts.place')
@section('title', 'Page introuvable — TamaLife')
@section('place', 'lost')
@section('place-icon', 'compass')
@section('place-title', 'Perdu')
@section('content')
<div class="album-empty">
    <p class="font-display text-6xl font-semibold text-coral-deep">404</p>
    <p>Cette page s'est perdue comme un Tamagotchi sans pile…</p>
    <a href="/" class="btn">Retour à l'accueil</a>
</div>
@endsection
