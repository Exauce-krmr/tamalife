<?php

/**
 * APPLICATION ROUTES
 * ------------------
 * Format: app()->method('/url', 'Controller@method');
 * Leaf MVC loads every file of this folder whose name starts with "_".
 * The controllers namespace is already configured by Leaf MVC.
 */

// Public pages
app()->get('/', 'PageController@home');
app()->get('/about', 'PageController@about');

// Authentication
app()->get('/register', 'AuthController@showRegister');
app()->post('/register', 'AuthController@register');
app()->get('/login', 'AuthController@showLogin');
app()->post('/login', 'AuthController@login');
app()->post('/logout', 'AuthController@logout');

// My account (the Réglages of the game): JSON, checked by the server
app()->post('/account/password', 'AccountController@password');
app()->post('/account/delete', 'AccountController@delete');

// Pet
app()->get('/pet/create', 'PetController@create');
app()->post('/pet', 'PetController@store');

// Game (the action is validated by the server: see GameEngine)
app()->get('/game', 'GameController@show');
app()->get('/game/state', 'GameController@state');
app()->post('/game/action', 'GameController@act');
app()->post('/game/interact', 'GameController@interact');
app()->post('/game/care', 'GameController@care');
app()->post('/game/dream', 'GameController@dream');
app()->post('/minigame/start', 'MiniGameController@start');
app()->post('/minigame/finish', 'MiniGameController@finish');
app()->get('/journal', 'PageController@journal');

// Shop, inventory, history
app()->get('/shop', 'ShopController@shop');
app()->post('/shop/buy', 'ShopController@buy');
app()->post('/room/place', 'ShopController@place');
app()->post('/room/remove', 'ShopController@remove');
app()->get('/inventory', 'ShopController@inventory');
app()->get('/history', 'PageController@history');

// Custom 404 page
app()->set404(function () {
    response()->markup(view('pages.404'), 404);
});
