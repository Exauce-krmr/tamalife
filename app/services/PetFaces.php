<?php

namespace App\Services;

/**
 * THE FACES OF THE PETS
 * ---------------------
 * Every species has its own face: its own eyes (size, shape, distance), its own mouth, and its own details
 * (whiskers and a pink nose for the kitty, a nose with two small teeth for the rabbit, small round eyes for the sprout,
 * tall oval eyes for the flame, big shiny eyes for the jelly). Every species has the same thirteen faces:
 * the eight moods (happy, neutral, hungry, tired, sad, sick, dead + "dirty" which shows the neutral one), the faces of the
 * action animations (eat, joy, clean, sleep, nightmare) and the yawn of a tired pet. The CSS (app.css) shows one at a time.
 * Hunger is said with pleading eyes and the species' own mouth (LOOK 'hunger'), tiredness with heavy eyelids: never with a
 * sweat drop. Guidelines: .claude/skills/tamalife-character-design/SKILL.md
 *
 * The pet never speaks: everything is said with eyes, mouth, brows and (in JavaScript) ears, tail, leaves and posture.
 * All the numbers are in the "LOOK" table: change a number there to move the eyes or the mouth of one species.
 */
class PetFaces
{
    /**
     * ex = distance of each eye from the center, ey = height of the eyes, r = radius, sy = height of the eye (1 = round),
     * my = height of the mouth, w = half width of the mouth, style = how the nose and mouth are drawn,
     * cheek = [distance, height, size, color] or null, halo = [cx, cy, rx] of the halo when dead.
     */
    private const LOOK = [
        'blob'   => ['ex' => 30, 'ey' => 102, 'r' => 10,  'sy' => 1.0,  'my' => 130, 'w' => 17, 'style' => 'smile', 'cheek' => [50, 126, 8, '#ff9fc0'], 'halo' => [100, 54, 34], 'z' => [140, 62], 'hunger' => 'lick'],
        'sprout' => ['ex' => 24, 'ey' => 108, 'r' => 7.5, 'sy' => 1.15, 'my' => 134, 'w' => 11, 'style' => 'smile', 'cheek' => [44, 128, 7, '#ff9fc0'], 'halo' => [100, 12, 30], 'z' => [142, 56], 'hunger' => 'pout'],
        'kitty'  => ['ex' => 29, 'ey' => 102, 'r' => 9,   'sy' => 1.0,  'my' => 134, 'w' => 12, 'style' => 'cat',   'cheek' => [50, 124, 8, '#ff9fc0'], 'halo' => [100, 28, 30], 'z' => [140, 50], 'hunger' => 'lick'],
        'flame'  => ['ex' => 21, 'ey' => 116, 'r' => 7.5, 'sy' => 1.35, 'my' => 144, 'w' => 11, 'style' => 'smile', 'cheek' => null,                   'halo' => [100, 22, 28], 'z' => [132, 66], 'hunger' => 'pout'],
        'rabbit' => ['ex' => 27, 'ey' => 104, 'r' => 8.5, 'sy' => 1.0,  'my' => 132, 'w' => 11, 'style' => 'rabbit', 'cheek' => [49, 126, 8, '#ffb3cc'], 'halo' => [100, 30, 20], 'z' => [140, 62], 'hunger' => 'nibble'],
    ];

    private const INK = '#120a24';

    public static function species(): array
    {
        return array_keys(self::LOOK);
    }

    /** The twelve faces of a species, as SVG markup (an unknown species gets the jelly face). */
    public static function all(string $species): string
    {
        $l = self::LOOK[$species] ?? self::LOOK['blob'];
        $faces = [];
        foreach (['happy', 'neutral', 'hungry', 'tired', 'sad', 'sick', 'dead', 'eat', 'joy', 'clean', 'sleep', 'nightmare', 'yawn'] as $name) {
            $faces[] = '<g class="face face-' . $name . '">' . self::face($name, $l) . '</g>';
        }
        return implode("\n        ", $faces);
    }

    // ------------------------------------------------------------------

    private static function face(string $name, array $l): string
    {
        $i = self::INK;
        $x1 = 100 - $l['ex'];
        $x2 = 100 + $l['ex'];
        $cheeks = '';
        if ($l['cheek'] && in_array($name, ['happy', 'eat', 'joy', 'clean', 'hungry', 'tired'], true)) {
            [$cx, $cy, $cr, $cc] = $l['cheek'];
            $o = $name === 'joy' || $name === 'clean' ? '.75' : ($name === 'tired' ? '.4' : '.6');   // a soft blush when tired: touching, not blasé
            $cheeks = sprintf('<circle cx="%s" cy="%s" r="%s" fill="%s" opacity="%s"/><circle cx="%s" cy="%s" r="%s" fill="%s" opacity="%s"/>',
                100 - $cx, $cy, $cr, $cc, $o, 100 + $cx, $cy, $cr, $cc, $o);
        }
        $details = self::details($name, $l);          // whiskers, nose, teeth...

        switch ($name) {
            case 'happy':   return self::eyes($l, 1.0, true) . self::mouth('happy', $l) . $cheeks . $details;
            case 'neutral': return self::eyes($l, 0.92, false) . self::mouth('neutral', $l) . $details;
            // Hungry: big pleading eyes (two shines, brows raised in the middle) and the species' own way of wanting food. No sweat drop.
            case 'hungry':  return self::pleadEyes($l) . self::wantMouth($l) . $cheeks . $details;
            // Tired: heavy eyelids (half-closed eyes), a small soft mouth. The yawns and the dozing are animations (idle.js).
            // Tired: eyes still a little open under heavy lids that curve down, the gaze low (the shine is at the bottom), one lid a bit
            // lower than the other (clumsy, touching), a small neutral mouth. No brows (they read as cross), no smile (it reads as zen).
            case 'tired':   return self::sleepyEyes($l) . self::mouth('drowsy', $l) . $cheeks . $details;
            // Yawning (a short pose of the tired pet): eyes squeezed shut, a tall open mouth with its tongue.
            // Yawning: eyes squeezed shut and the round open mouth (the ONLY face with a round open mouth that is not eating).
            case 'yawn':    return self::arcs($l, 'squeeze', 5.5) . self::yawnMouth($l) . $details;
            case 'sad':
                $tear = sprintf('<path d="M%s %s q-6 14 0 20 q6 -6 0 -20" fill="#6ec6ff"/>', $x1 + 2, $l['ey'] + 12);
                $brows = sprintf('<path d="M%s %s L%s %s M%s %s L%s %s" stroke="%s" stroke-width="5" stroke-linecap="round"/>',
                    $x1 - 14, $l['ey'] - 10, $x1 + 12, $l['ey'] - 20, $x2 + 14, $l['ey'] - 10, $x2 - 12, $l['ey'] - 20, $i);   // inner ends higher: worried, not angry
                return self::eyes($l, 1.0, false, 4) . $brows . self::mouth('sad', $l) . $tear . $details;
            case 'sick':
                return self::cross($l) . self::mouth('sick', $l) . $details;
            case 'dead':
                [$hx, $hy, $hr] = $l['halo'];
                return self::cross($l) . self::mouth('dead', $l) . self::dets($name, $l)
                    . sprintf('<ellipse cx="%s" cy="%s" rx="%s" ry="8" fill="none" stroke="#ffe66d" stroke-width="6"/>', $hx, $hy, $hr);
            case 'eat':     return self::arcs($l, 'up', 5) . '<g class="mouth">' . self::mouth('eat', $l) . '</g>' . $cheeks . $details;
            case 'joy':     return self::chevrons($l) . self::mouth('joy', $l) . $cheeks . $details;
            case 'clean':   return self::arcs($l, 'up', 5) . self::mouth('clean', $l) . $cheeks . $details;
            case 'nightmare':
                $brows = sprintf('<path d="M%s %s L%s %s M%s %s L%s %s" stroke="%s" stroke-width="4" stroke-linecap="round"/>',
                    $x1 - 12, $l['ey'] - 9, $x1 + 10, $l['ey'] - 18, $x2 + 12, $l['ey'] - 9, $x2 - 10, $l['ey'] - 18, $i);
                $sweat = sprintf('<path d="M%s %s q7 11 0 17 q-7 -6 0 -17" fill="#9fd6ff" stroke="%s" stroke-width="1.5"/>', $x2 + 22, $l['ey'] - 4, $i);
                return self::arcs($l, 'sleep', 4.5) . $brows . self::mouth('nightmare', $l) . $sweat . $details;
            // Asleep (and dozing off): closed, relaxed lids, a neutral mouth: really asleep, not blissful (no smile, no blush).
            default:        return self::arcs($l, 'sleep', 4.5) . self::mouth('sleep', $l) . $details;
        }
    }

    /** Open eyes: a dark oval with a small white shine (the shine makes them alive). */
    private static function eyes(array $l, float $size, bool $shine, int $lower = 0): string
    {
        $out = '<g class="eyes">';
        foreach ([100 - $l['ex'], 100 + $l['ex']] as $x) {
            $rx = $l['r'] * $size;
            $ry = $l['r'] * $l['sy'] * $size;
            $y = $l['ey'] + $lower;
            $out .= sprintf('<ellipse cx="%s" cy="%s" rx="%s" ry="%s" fill="%s"/>', $x, $y, round($rx, 1), round($ry, 1), self::INK);
            $out .= sprintf('<circle cx="%s" cy="%s" r="%s" fill="#fff"/>', round($x + $rx * 0.34, 1), round($y - $ry * 0.34, 1), round($rx * 0.34, 1));
        }
        return $out . '</g>';
    }

    /** Pleading eyes: a little bigger, a big and a small shine (shiny, begging), soft brows raised in the middle. */
    private static function pleadEyes(array $l): string
    {
        $out = '<g class="eyes">';
        foreach ([100 - $l['ex'], 100 + $l['ex']] as $x) {
            $rx = $l['r'] * 1.2;
            $ry = $l['r'] * $l['sy'] * 1.2;
            $y = $l['ey'] + 1;
            $out .= sprintf('<ellipse cx="%s" cy="%s" rx="%s" ry="%s" fill="%s"/>', $x, $y, round($rx, 1), round($ry, 1), self::INK);
            $out .= sprintf('<circle cx="%s" cy="%s" r="%s" fill="#fff"/>', round($x + $rx * 0.3, 1), round($y - $ry * 0.32, 1), round($rx * 0.42, 1));
            $out .= sprintf('<circle cx="%s" cy="%s" r="%s" fill="#fff"/>', round($x - $rx * 0.38, 1), round($y + $ry * 0.4, 1), round($rx * 0.2, 1));
        }
        $out .= '</g>';
        $x1 = 100 - $l['ex']; $x2 = 100 + $l['ex']; $by = $l['ey'] - $l['r'] * $l['sy'] * 1.2 - 7;
        return $out . sprintf('<path d="M%s %s Q%s %s %s %s M%s %s Q%s %s %s %s" fill="none" stroke="%s" stroke-width="4" stroke-linecap="round"/>',
            $x1 - 9, $by + 2, $x1, $by + 1, $x1 + 8, $by - 5, $x2 + 9, $by + 2, $x2, $by + 1, $x2 - 8, $by - 5, self::INK);
    }

    /**
     * Sleepy eyes: still open (about two thirds of the eye shows) under a heavy, almost straight lid whose outer end sags a little;
     * the shine sits low (the gaze goes down). The right lid is a little lower than the left one: clumsy and touching, never sly.
     */
    private static function sleepyEyes(array $l): string
    {
        $out = '<g class="eyes">';
        foreach ([[100 - $l['ex'], -1, 0.0], [100 + $l['ex'], 1, 1.3]] as [$x, $side, $lower]) {
            $rx = $l['r'] * 1.1;
            $ry = $l['r'] * $l['sy'] * 1.1;
            $y = $l['ey'] + 2;
            $yl = $y - $ry * 0.34 + $lower;                                   // the edge of the lid: a third of the eye is covered
            $xl = $rx * sqrt(max(0, 1 - (($yl - $y) / $ry) ** 2));
            // (the open part is MORE than half the eye: the large arc, going round by the bottom)
            $out .= sprintf('<path d="M%s %s A%s %s 0 1 0 %s %s Z" fill="%s"/>', round($x - $xl, 1), round($yl, 1), round($rx, 1), round($ry, 1), round($x + $xl, 1), round($yl, 1), self::INK);
            // the lid: straight, its outer end a little lower
            $xi = $x - $side * ($xl + 2); $xo = $x + $side * ($xl + 2.5);
            $out .= sprintf('<path d="M%s %s L%s %s" stroke="%s" stroke-width="4.5" stroke-linecap="round"/>', round($xi, 1), round($yl, 1), round($xo, 1), round($yl + 1.6, 1), self::INK);
            $out .= sprintf('<circle cx="%s" cy="%s" r="%s" fill="#fff"/>', round($x - $side * $rx * 0.05, 1), round($y + $ry * 0.52, 1), round($rx * 0.24, 1));
        }
        return $out . '</g>';
    }

    /** How each species shows it wants food: licks its lips (kitty, blob), nibbles (rabbit), pouts (sprout, flame). */
    private static function wantMouth(array $l): string
    {
        $i = self::INK; $m = $l['my']; $w = $l['w'];
        $line = fn(string $d) => sprintf('<path d="%s" fill="none" stroke="%s" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>', $d, $i);
        $tongue = fn(float $x, float $y) => sprintf('<path d="M%s %s q0 9 6 9 q6 0 6 -9 Z" fill="#ff7a9c" stroke="%s" stroke-width="2.6" stroke-linejoin="round"/>', $x - 6, $y, $i);
        if ($l['style'] === 'cat' || $l['style'] === 'rabbit') {
            $top = $m - 6;
            $fork = sprintf('M100 %s V%s M100 %s Q%s %s %s %s M100 %s Q%s %s %s %s', $top, $top + 6, $top + 6, 95, $top + 13, 90, $top + 9, $top + 6, 105, $top + 13, 110, $top + 9);
            if ($l['hunger'] === 'nibble') {                 // rabbit: a small open mouth that nibbles, front teeth
                // (the teeth hang inside the opening: see openTeeth)
                return sprintf('<g class="want-mouth"><ellipse class="mouth-open" cx="100" cy="%s" rx="7" ry="6" fill="%s"/>%s</g>', $top + 10, $i, self::openTeeth($top + 5.6, 3.6, 4.6));
            }
            return '<g class="want-mouth">' . $line($fork) . $tongue(104, $top + 9) . '</g>';            // kitty: the tip of the tongue licks the lip
        }
        if ($l['hunger'] === 'lick') {                       // blob: a smile with the tongue out at one corner
            return '<g class="want-mouth">' . $line(sprintf('M%s %s Q100 %s %s %s', 100 - $w, $m + 2, $m + 12, 100 + $w, $m + 2)) . $tongue(100 + $w * 0.45, $m + 6) . '</g>';
        }
        // sprout, flame: a small round pout, lips pushed forward (asking)
        return sprintf('<g class="want-mouth"><ellipse cx="100" cy="%s" rx="6" ry="5" fill="#ff7a9c" stroke="%s" stroke-width="4"/></g>', $m + 6, $i);
    }

    /** The open mouth of a yawn (in a .mouth group so the animation can open and close it), with the rabbit's teeth. */
    private static function yawnMouth(array $l): string
    {
        $i = self::INK;
        $cy = ($l['style'] === 'cat' || $l['style'] === 'rabbit') ? $l['my'] + 8 : $l['my'] + 6;
        $teeth = $l['style'] === 'rabbit' ? self::openTeeth($cy + 2 - 15 + 2.2, 4.6, 6.4) : '';          // inside the top of the opening
        return sprintf('<g class="mouth yawn-mouth"><ellipse class="mouth-open" cx="100" cy="%s" rx="11" ry="15" fill="%s"/><ellipse cx="100" cy="%s" rx="7" ry="5" fill="#ff7a9c"/>%s</g>', $cy + 2, $i, $cy + 10, $teeth);
    }

    /**
     * The rabbit's two front teeth inside an OPEN mouth: they hang from a straight edge at $y (just under the upper edge of the
     * opening, inside its outline), $tw wide each and $th tall, rounded at the bottom. Marked .teeth (tests/browser/pet/teeth.mjs).
     */
    private static function openTeeth(float $y, float $tw, float $th, float $stroke = 0): string
    {
        $r = min(1.8, $tw / 2.5);
        $tooth = fn(float $a, float $b) => sprintf('M%s %s H%s V%s Q%s %s %s %s H%s Q%s %s %s %s Z',
            $a, $y, $b, $y + $th - $r, $b, $y + $th, $b - ($b > $a ? $r : -$r), $y + $th, $a + ($b > $a ? $r : -$r), $a, $y + $th, $a, $y + $th - $r);
        // in a dark mouth the white is enough (an ink outline would eat the small teeth); on a pink mouth a thin outline
        return sprintf('<g class="teeth" fill="#fff" stroke="%s" stroke-width="%s" stroke-linejoin="round"><path d="%s"/><path d="%s"/></g>',
            $stroke > 0 ? self::INK : 'none', $stroke, $tooth(100 - $tw, 100), $tooth(100, 100 + $tw));
    }

    /**
     * The rabbit's two front teeth under CLOSED lips (the "fork" of the mouth): their top edge follows each lip curve, just below
     * its stroke, so no lip ever crosses a tooth. The lip from the junction (100, $y0) is the curve used by the fork:
     * x = 100 - dx t, y = y0 + 2 t (1 - t) dy + t^2 end (end = dy / 2 - 2 for the usual mouth, lower for a pout).
     */
    private static function lipTeeth(float $y0, float $dx, float $dy, float $tw, float $th, ?float $end = null): string
    {
        $off = 3.3;                                                    // half the lip stroke + half the tooth stroke
        $end ??= $dy / 2 - 2;                                          // height of the end of the lip (below the junction)
        $lipY = fn(float $t) => $y0 + 2 * $t * (1 - $t) * $dy + $t * $t * $end;
        $tEnd = $tw / $dx;
        $bottom = $lipY($tEnd) + $off + $th;
        $paths = [];
        foreach ([-1, 1] as $side) {
            $pts = [];
            for ($k = 0; $k <= 4; $k++) { $t = $tEnd * $k / 4; $pts[] = sprintf('%s %s', round(100 + $side * $dx * $t, 2), round($lipY($t) + $off, 2)); }
            $xo = 100 + $side * $tw; $r = 1.6;
            $paths[] = sprintf('M%s L%s V%s Q%s %s %s %s H100 Z', $pts[0], implode(' L', array_slice($pts, 1)), round($bottom - $r, 2), $xo, round($bottom, 2), round($xo - $side * $r, 2), round($bottom, 2));
        }
        return sprintf('<g class="teeth" fill="#fff" stroke="%s" stroke-width="2" stroke-linejoin="round"><path d="%s"/><path d="%s"/></g>', self::INK, $paths[0], $paths[1]);
    }

    /** Closed eyes: happy arcs (up), sleeping arcs (down) or tired lines (flat). */
    private static function arcs(array $l, string $kind, float $stroke): string
    {
        $y = $l['ey'];
        $w = $l['r'] + 4;
        $d = '';
        foreach ([100 - $l['ex'], 100 + $l['ex']] as $x) {
            $d .= match ($kind) {
                'up'   => sprintf('M%s %s Q%s %s %s %s ', $x - $w, $y + 2, $x, $y - 12, $x + $w, $y + 2),
                'down' => sprintf('M%s %s Q%s %s %s %s ', $x - $w, $y, $x, $y + 9, $x + $w, $y),
                'sleep' => sprintf('M%s %s Q%s %s %s %s ', $x - $w, $y + 2, $x, $y + 9, $x + $w, $y + 2),          // closed and relaxed: a shallow curve
                'squeeze' => sprintf('M%s %s Q%s %s %s %s ', $x - $w + 1, $y + 2, $x, $y - 1, $x + $w - 1, $y + 2),  // shut tight (yawn): almost flat, not a happy arc
                default => sprintf('M%s %s H%s ', $x - $w - 4, $y, $x + $w + 4),
            };
        }
        return sprintf('<path d="%s" fill="none" stroke="%s" stroke-width="%s" stroke-linecap="round"/>', trim($d), self::INK, $stroke);
    }

    /** Eyes closed in joy ("> <"). */
    private static function chevrons(array $l): string
    {
        $y = $l['ey'];
        $w = $l['r'] + 3;
        $x1 = 100 - $l['ex'];
        $x2 = 100 + $l['ex'];
        $d = sprintf('M%s %s L%s %s L%s %s M%s %s L%s %s L%s %s', $x1 - $w, $y - 9, $x1 + $w, $y, $x1 - $w, $y + 9, $x2 + $w, $y - 9, $x2 - $w, $y, $x2 + $w, $y + 9);
        return sprintf('<path d="%s" fill="none" stroke="%s" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>', $d, self::INK);
    }

    /** Crossed eyes (ill, dead). */
    private static function cross(array $l): string
    {
        $y = $l['ey'];
        $d = '';
        foreach ([100 - $l['ex'], 100 + $l['ex']] as $x) {
            $d .= sprintf('M%s %s L%s %s M%s %s L%s %s ', $x - 10, $y - 10, $x + 10, $y + 10, $x + 10, $y - 10, $x - 10, $y + 10);
        }
        return sprintf('<path d="%s" stroke="%s" stroke-width="5.5" stroke-linecap="round"/>', trim($d), self::INK);
    }

    /** The mouth of a face. The nose of the kitty and the rabbit is drawn in dets(). */
    private static function mouth(string $kind, array $l): string
    {
        $i = self::INK;
        $m = $l['my'];
        $w = $l['w'];
        $style = $l['style'];

        if ($style === 'cat' || $style === 'rabbit') {
            // The lips start under the nose, which is at $m - 10
            $top = $m - 6;
            $fork = fn(int $dx, int $dy) => sprintf('M100 %s Q%s %s %s %s M100 %s Q%s %s %s %s', $top + 6,
                100 - $dx / 2, $top + 6 + $dy, 100 - $dx, $top + 4 + $dy / 2, $top + 6, 100 + $dx / 2, $top + 6 + $dy, 100 + $dx, $top + 4 + $dy / 2);
            $line = fn(string $d) => sprintf('<path d="%s" fill="none" stroke="%s" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>', $d, $i);
            // The rabbit's front teeth: inside the opening of an open mouth (openTeeth), under the lips of a closed one (lipTeeth).
            $rabbit = $style === 'rabbit';
            $lips = fn(int $dx, int $dy) => sprintf('<path class="lips" d="%s" fill="none" stroke="%s" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>', $fork($dx, $dy), $i)
                . ($rabbit ? self::lipTeeth($top + 6, $dx, $dy, $dy >= 6 ? 5.4 : 5, $dy >= 6 ? 7 : 5.8) : '');
            return match ($kind) {
                'happy', 'joy' => sprintf('<path class="mouth-open" d="M%s %s Q100 %s %s %s Z" fill="#ff5d8f" stroke="%s" stroke-width="4.5" stroke-linejoin="round"/>', 100 - $w - 4, $top + 6, $m + 26, 100 + $w + 4, $top + 6, $i)
                    . ($rabbit ? self::openTeeth($top + 7.8, 5, 7.5, 1.4) : '') . $line(sprintf('M100 %s V%s', $top, $top + 6)),
                'eat'          => sprintf('<ellipse class="mouth-open" cx="100" cy="%s" rx="11" ry="9" fill="%s"/><ellipse cx="100" cy="%s" rx="6" ry="3.5" fill="#ff7a9c"/>', $m + 12, $i, $m + 16)
                    . ($rabbit ? self::openTeeth($m + 4.6, 4.4, 5.6) : ''),
                'sad'          => $line(sprintf('M100 %s V%s M100 %s Q86 %s 80 %s M100 %s Q114 %s 120 %s', $top, $top + 6, $top + 6, $top - 2, $top + 14, $top + 6, $top - 2, $top + 14)),
                'sick'         => $line(sprintf('M%s %s q6 -8 12 0 q6 8 12 0 q6 -8 12 0', 100 - 18, $m + 6)),
                'dead'         => $line(sprintf('M%s %s H%s', 100 - $w, $m + 8, 100 + $w)),
                'tired'        => $line(sprintf('M%s %s Q100 %s %s %s', 100 - $w, $m + 10, $m + 4, 100 + $w, $m + 10)),
                'drowsy'       => $line(sprintf('M100 %s V%s', $top, $top + 6))                     // lips going a little down: a small lost pout
                    . sprintf('<path class="lips" d="M100 %1$s Q%2$s %3$s %4$s %5$s M100 %1$s Q%6$s %3$s %7$s %5$s" fill="none" stroke="%8$s" stroke-width="4.5" stroke-linecap="round"/>', $top + 6, 94, $top + 8.5, 88, $top + 9, 106, 112, $i)
                    . ($rabbit ? self::lipTeeth($top + 6, 12, 2.5, 4.8, 5.4, 3) : ''),
                'sleep'        => $line(sprintf('M100 %s V%s', $top, $top + 6)) . $lips(14, 2),      // relaxed, neutral (no smile)
                'nightmare'    => $line(sprintf('M100 %s V%s M%s %s q4 -5 8 0 q4 5 8 0 q4 -5 8 0', $top, $top + 4, 100 - 12, $top + 10)),
                'clean'        => $line(sprintf('M100 %s V%s', $top, $top + 6)) . $lips(22, 8),
                default        => $line(sprintf('M100 %s V%s', $top, $top + 6)) . $lips(20, 6),   // neutral
            };
        }

        // Round mouths (jelly, sprout, flame)
        $line = fn(string $d, float $sw = 5) => sprintf('<path d="%s" fill="none" stroke="%s" stroke-width="%s" stroke-linecap="round" stroke-linejoin="round"/>', $d, $i, $sw);
        return match ($kind) {
            'happy', 'joy' => sprintf('<path d="M%s %s Q100 %s %s %s Z" fill="#ff5d8f" stroke="%s" stroke-width="5" stroke-linejoin="round"/>', 100 - $w - 5, $m - 4, $m + 28, 100 + $w + 5, $m - 4, $i),
            'eat'          => sprintf('<ellipse cx="100" cy="%s" rx="13" ry="11" fill="%s"/><ellipse cx="100" cy="%s" rx="7" ry="4" fill="#ff7a9c"/>', $m + 6, $i, $m + 12),
            'sad'          => $line(sprintf('M%s %s Q100 %s %s %s', 100 - $w - 4, $m + 12, $m - 4, 100 + $w + 4, $m + 12)),
            'sick'         => $line(sprintf('M%s %s q6 -8 12 0 q6 8 12 0 q6 -8 12 0', 100 - 18, $m + 6)),
            'dead'         => $line(sprintf('M%s %s H%s', 100 - $w, $m + 8, 100 + $w)),
            'tired'        => $line(sprintf('M%s %s Q100 %s %s %s', 100 - $w + 2, $m + 8, $m, 100 + $w - 2, $m + 8)),
            'drowsy'       => $line(sprintf('M%s %s Q100 %s %s %s', 100 - 6, $m + 7, $m + 6, 100 + 6, $m + 7.5), 4.5),   // small, almost flat, a little lopsided: a bit lost
            'sleep'        => $line(sprintf('M%s %s Q100 %s %s %s', 100 - 6, $m + 6, $m + 8, 100 + 6, $m + 6), 4),    // relaxed and neutral (no smile)
            'nightmare'    => $line(sprintf('M%s %s q4 -5 8 0 q4 5 8 0 q4 -5 8 0', 100 - 12, $m + 6), 4),
            'clean'        => $line(sprintf('M%s %s Q100 %s %s %s', 100 - $w - 3, $m, $m + 20, 100 + $w + 3, $m)),
            default        => $line(sprintf('M%s %s Q100 %s %s %s', 100 - $w, $m + 2, $m + 8, 100 + $w, $m + 2)),   // neutral
        };
    }

    /** Details that belong to the species: whiskers and pink nose (kitty), pink nose (rabbit). */
    private static function details(string $name, array $l): string
    {
        return $name === 'dead' ? '' : self::dets($name, $l);
    }

    private static function dets(string $name, array $l): string
    {
        $i = self::INK;
        $m = $l['my'];
        if ($l['style'] === 'cat') {
            $nose = sprintf('<path class="pet-nose" d="M93 %1$s H107 L100 %2$s Z" fill="#ff8fb1" stroke="%3$s" stroke-width="3" stroke-linejoin="round"/>', $m - 16, $m - 8, $i);
            $whisk = '<g class="whiskers" fill="none" stroke="' . $i . '" stroke-width="3" stroke-linecap="round" opacity=".8">'
                . sprintf('<path d="M44 %1$s L18 %2$s M44 %3$s L16 %3$s M44 %4$s L20 %5$s"/>', $m - 10, $m - 20, $m - 2, $m + 8, $m + 14)
                . sprintf('<path d="M156 %1$s L182 %2$s M156 %3$s L184 %3$s M156 %4$s L180 %5$s"/>', $m - 10, $m - 20, $m - 2, $m + 8, $m + 14)
                . '</g>';
            return $nose . $whisk;
        }
        if ($l['style'] === 'rabbit') {
            return sprintf('<path class="pet-nose" d="M93 %1$s Q100 %2$s 107 %1$s Q105 %3$s 100 %4$s Q95 %3$s 93 %1$s Z" fill="#ff9fb8" stroke="%5$s" stroke-width="3" stroke-linejoin="round"/>', $m - 16, $m - 21, $m - 11, $m - 7, $i);
        }
        return '';
    }
}
