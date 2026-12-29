@php $pageScripts = ['resources/js/pages/entry.js']; @endphp
@extends('layouts.bare')
@section('title', 'Adopter mon compagnon — TamaLife')
@section('content')
{{-- The entrance (docs/conception/refonte-experience.md §12): one scene, two panels opened in place (components/entry/scene, components/entry/panels). --}}
@include('components.entry.scene', ['panel' => 'register'])
@if(!$user)@include('components.entry.panels', ['panel' => 'register'])@endif
@endsection
