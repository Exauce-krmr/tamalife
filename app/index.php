<?php

/**
 * This file is loaded automatically by Leaf MVC on every web request,
 * before the routes. We use it for:
 *   - starting the PHP session
 *   - a few small helper functions used by the controllers and the views
 */

use App\Models\User;

// --- PHP session (keeps the player logged in) ------------------------------
if (session_status() !== PHP_SESSION_ACTIVE) {
    ini_set('session.use_strict_mode', '1');   // refuse session ids not created by the server
    session_set_cookie_params([
        'httponly' => true,    // JavaScript cannot read the session cookie
        'samesite' => 'Lax',   // the cookie is not sent on cross-site POST requests
    ]);
    session_start();
}

if (!function_exists('csrf_token')) {
    /** CSRF token: proves that a form / request comes from OUR site. */
    function csrf_token(): string
    {
        if (empty($_SESSION['csrf'])) {
            $_SESSION['csrf'] = bin2hex(random_bytes(16));
        }
        return $_SESSION['csrf'];
    }
}

if (!function_exists('current_user')) {
    /** The logged-in player (App\Models\User), or null. */
    function current_user(): ?User
    {
        static $user = false;   // false = not loaded yet
        if ($user === false) {
            $user = isset($_SESSION['user_id']) ? User::find((int) $_SESSION['user_id']) : null;
        }
        return $user;
    }
}

if (!function_exists('flash')) {
    /** One-time message. flash('key', 'text') writes it, flash('key') reads and removes it. */
    function flash(string $key, ?string $message = null): ?string
    {
        if ($message !== null) {
            $_SESSION['flash'][$key] = $message;
            return null;
        }
        $value = $_SESSION['flash'][$key] ?? null;
        unset($_SESSION['flash'][$key]);
        return $value;
    }
}

if (!function_exists('tama_vite')) {
    /**
     * Prints the <script> / <link> tags of Vite.
     *  - development (VITE_DEV_URL is set): files come from the Vite server (hot reload)
     *  - production: compiled files listed in public/build/.vite/manifest.json
     */
    function tama_vite(array $entries): string
    {
        $html = '';
        $devUrl = getenv('VITE_DEV_URL');

        if ($devUrl) {
            // The CSS is also linked here: Vite normally injects it from JavaScript after the first paint,
            // which makes the page flash without style when navigating.
            $html .= '<link rel="stylesheet" href="' . $devUrl . '/resources/css/app.css">';
            $html .= '<script type="module" src="' . $devUrl . '/@vite/client"></script>';
            foreach ($entries as $entry) {
                $html .= '<script type="module" src="' . $devUrl . '/' . $entry . '"></script>';
            }
            return $html;
        }

        $manifestFile = getcwd() . '/public/build/.vite/manifest.json';
        if (!is_file($manifestFile)) {
            return '<!-- Assets not built: run "npm run build" -->';
        }
        $manifest = json_decode(file_get_contents($manifestFile), true);
        foreach ($entries as $entry) {
            if (!isset($manifest[$entry])) {
                continue;
            }
            foreach ($manifest[$entry]['css'] ?? [] as $cssFile) {
                $html .= '<link rel="stylesheet" href="/build/' . $cssFile . '">';
            }
            $html .= '<script type="module" src="/build/' . $manifest[$entry]['file'] . '"></script>';
        }
        return $html;
    }
}

if (!function_exists('svg')) {
    /**
     * Un dessin de resources/svg/ (fichier .svg), inséré dans la page : son contenu, sans sa balise racine <svg>, que la vue
     * garde (ses classes et attributs dépendent de la page). Les ids, classes et formes restent ceux du fichier : la scène
     * PixiJS, les zones touchables et les animations les retrouvent tels quels.
     *
     * $values remplit le dessin :
     *   - un repère <!--slot:nom--> reçoit le texte donné tel quel (du SVG produit par le serveur : décor, visages, porte) ;
     *   - un champ %nom% reçoit la valeur échappée (par exemple l'id de la pièce d'une porte).
     *
     * Exemple : svg('house/kitchen-back', ['door' => svg('house/door', ['room' => 'kitchen', 'dx' => 20])])
     */
    function svg(string $name, array $values = []): string
    {
        static $drawings = [];
        if (!isset($drawings[$name])) {
            $path = __DIR__ . '/../resources/svg/' . $name . '.svg';
            $source = file_get_contents($path);
            if ($source === false) {
                throw new RuntimeException('Dessin introuvable : resources/svg/' . $name . '.svg');
            }
            $withoutRoot = preg_replace('/^.*?<svg\b[^>]*>/s', '', $source, 1);   // tout ce qui précède la racine, et la racine
            $drawings[$name] = preg_replace('/<\/svg>\s*$/', '', $withoutRoot);
        }

        $drawing = $drawings[$name];
        foreach ($values as $key => $value) {
            $drawing = str_replace('<!--slot:' . $key . '-->', (string) $value, $drawing);
            $drawing = str_replace('%' . $key . '%', htmlspecialchars((string) $value, ENT_QUOTES), $drawing);
        }
        return $drawing;
    }
}
