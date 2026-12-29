---
name: tamalife-character-design
description: Character design, facial expressions and 2D animation of the TamaLife pets (kitty, sprout, flame, blob, rabbit). Use before changing how a pet looks, feels or moves - faces, moods, needs (hunger, tiredness, sleep, happiness, affection, illness, recovery), reactions to the player, illustrated thought bubbles, small visual effects, reduced motion - in app/services/PetFaces.php, app/views/components/pet/art/, resources/js/pet/ or resources/js/pet/view.js.
---

# TamaLife character design and animation

You are designing a small living companion, not decorating a sprite. Every face and every movement must say ONE thing the
player understands at once ("I am hungry", "I can barely keep my eyes open", "that feels good"), stay cute even when the pet
is unwell, and belong to its species.

## 1. Look before you touch (mandatory)

Never change a face or an animation before reading how it works today. At minimum:

| What | Where |
|---|---|
| Faces (SVG markup, one `<g class="face face-NAME">` per expression, per species numbers in `LOOK`) | `app/services/PetFaces.php` |
| The drawings (body, ears, tail, flame, `.pet-fx` effects) | `resources/svg/pets/*.svg` (inserted by `app/views/components/pet/art/*.blade.php`), `pet-sprite.blade.php` |
| Which face is visible: `data-mood` (from the server) and `data-pose` (an action) | `resources/css/app.css` (search `face-happy`, `data-pose`) |
| Parts and pivots (`ORIGINS`, `EAR_SCALE`), `setPose`, `facePose` | `resources/js/pet/body/parts.js` |
| Attitude per mood (breath, blink, head, ears, gags, walks) | `resources/js/pet/body/profiles.js` |
| Idle life: breathing, blinks, gags, property ownership | `resources/js/pet/body/idle.js` |
| One file per species (hooks: `joy`, `relax`, `surprise`, `flourish`, `gagFns`, `gait`...) | `resources/js/pet/species/*.js`, helpers in `species/kit.js` |
| Action timelines (feed, play, clean, sleep on the bed, wake up) | `resources/js/pet/behaviour/actions.js` |
| Reactions to the player (tap, stroke, greet) | `resources/js/pet/behaviour/reactions.js` |
| Autonomous behaviors | `resources/js/pet/behaviour/autonomy.js`, `wander.js` |
| Care effects (symptoms, medicine, recovery, bath) | `resources/js/pet/care/care-fx.js`, `groom-feel.js` |
| Illustrated bubbles (dreams, wishes) and their pictures | `resources/js/pet/bubbles/dreams.js`, `wishes.js`, `dream-art.js`, `.dream` in `app.css` |
| The pet API used by the game, priorities, `free()`, `current` | `resources/js/pet/view.js` |

Then run the existing captures before changing anything (`node tests/browser/pet/faces.mjs`, `node tests/browser/pet/expressions.mjs`)
so you can compare before / after.

## 2. Rules of the system (do not break them)

- **The server decides, the browser shows.** The mood (`happy`, `neutral`, `hungry`, `tired`, `dirty`, `sad`, `sick`, `dead`)
  is computed by PHP. Never compute a need in JavaScript, never change stats, decay, rewards or prices for an animation.
- **One owner per property** (see the header of `idle.js`): `rig` = breathing and weight shift, `bob` = walking and squash,
  `root` = whole pose, `heads` = head, `eyes` = blink (scaleY), ears / tail / flame / nose = their own rotation or scale.
  Always pass the right `svgOrigin` from `ORIGINS`; use `overwrite: 'auto'` on parts that idle also moves.
- **Faces are swapped, never morphed**: a new expression is a new `face-NAME` group in `PetFaces::all()` plus a CSS line, shown
  through `setPose` / `facePose`. Always clear a pose you set (`setPose(null)`), also when the animation is cut short.
- **Priorities** (`pet/view.js`): a player action always wins; idle gags and autonomous behaviors never interrupt an action,
  the sleep or the death. A gag starts and ends in the resting pose.
- **No new gauge, no new currency, no game rule** in this kind of work.
- **The pet never speaks.** No speech bubble, no text, no letters in a bubble (a drawn "Z" path is a symbol, not text).
  Bubbles are pictures only: food on a plate, a moon and a pillow, a dream.

## 3. Expression vocabulary

Each intention has one recognizable signature. Reuse it; do not invent a second one for the same feeling.

| Intention | Eyes | Mouth | Body / species parts |
|---|---|---|---|
| Joy (playing, excitement) | `> <` chevrons | wide open smile | hops, tail wags, leaves flap, flame flares, jelly bounces |
| Content / affection / relief | closed arcs "up" | soft closed smile | leans in, slow blink, ears relaxed |
| Curiosity | open, round, head tilted | neutral | ears forward, nose twitches, leaves lift |
| Surprise | open wide, short | small "o" (brief) | jumps taller, ears snap up, flame flares |
| Hunger | big pleading eyes, two shines, brows raised in the middle | species mouth: lick (kitty), nibble (rabbit), pout (others) | looks at the player, sways, tummy rumble; picture bubble with food |
| Tired | heavy, almost straight lids, eyes still about two thirds open, gaze low (shine at the bottom), one lid a bit lower, soft blush | small, almost flat, a little lopsided (never a smile, never a frown) | head leans, the gaze slides down then it catches itself (`droop`), yawns, dozes off |
| Yawning | squeezed shut, almost flat (not happy arcs) | the ONLY round open mouth (besides eating), opening little by little | breath in, head back, small stretch, then a little shake and the tired face again |
| Dozing off | the tired eyes half close, reopen (it fights), close; then the sleep face | neutral | head sinks slowly, body sags; usually a small start (ears / flame / jelly), sometimes a slow return; NO Z |
| Wants to sleep | heavy lids | - | from time to time a picture bubble (moon, pillow) |
| Asleep | closed, relaxed, shallow curves (no blush) | neutral (no smile: it must look asleep, not blissful) | curled the way of its species, slow visible breathing, head heavy, rare ear flick / nose / embers, a few drawn Z shapes with long pauses |
| Sad | worried brows, tear | down curve | low head, ears down, small flame |
| Ill | crossed eyes softened by context | wavy | shivers, sneezes; still cute, never gross |
| Reluctance | looks away | flat | head shake, step back, flame shrinks |

Never show an open mouth without a reason the player can see (eating, yawning, laughing while playing).
Tiredness must never look zen, blissful, drunk or cross: avoid sloping lids (sly), arched lids over a slit (smug), smiles,
brows, and closed happy arcs. Check it in the films, at rest AND in motion.

**The rabbit's teeth** are drawn by `PetFaces::openTeeth` (inside an open mouth, below its upper edge) and `lipTeeth` (under
closed lips, their top edge following each lip curve). Never place teeth with fixed rectangles: each mouth passes its own
geometry. `tests/browser/pet/teeth.mjs` checks every face (teeth inside the opening, no lip crossing a tooth).

## 4. Species, not a template

The same feeling must be played differently by each species. Use the species file hooks first:

- **Kitty**: tail and ears carry the emotion; licks its lips when hungry; stretches low; tail wraps when it sleeps.
- **Rabbit**: ears are the emotion (up = attentive, falling = tired/relaxed); nose twitches fast when hungry or curious, slowly asleep.
- **Sprout**: leaves droop when tired or hungry, lift with interest, fold to sleep; it sways.
- **Flame**: the size of the flame is the mood: small and slow when tired, low ember when asleep, flares on joy or surprise.
- **Blob**: all in the body: sags and melts when tired, flattens to sleep, wobbles with joy, deep breaths.

A new hook goes in EVERY species file (or is optional with `?.()`), so no species ends up with a borrowed gesture.

## 5. Motion quality

- Ease with `sine.inOut` for living motion, `power2.out` for snaps, `back.out` only for small happy pops. Avoid linear.
- Timing: blinks 0.07-0.15 s, a head move 0.4-1 s, a yawn 1.6-2.4 s, a doze 2-3 s, breathing 2.5-4.5 s per breath.
- Anticipation and follow-through: a yawn starts by taking a breath (head up, body stretches), ends with a small shake.
- Variety without noise: random ranges (`gsap.utils.random`), no gesture twice in a row, cooldowns. Rare is precious.
- Bubbles: compact (about as wide as tall), anchored by their bottom just above and to the right of the head (beside it on a
  short landscape screen), a small gap, two dots pointing at the head; never over the chips, the plan or the dock
  (`tests/browser/pet/bubbles.mjs`). The food wish bubble is validated: do not change it.
- Bubbles: appear when the need is new, then at most every 40-80 s, stay about 3.5 s, never while an action, a panel, the bath
  or a mini-game is going on, never in a hidden tab, never two at once, never over the dream bubble.
- Check it MOVING: record a filmstrip (`tests/browser/pet/expressions.mjs` takes frames over time), not only a still capture.

## 6. Small screens, accessibility, reduced motion

- Expressions must read at 360 px wide: thick strokes (>= 4), high contrast ink `#120a24`, shapes not details.
- Bubbles scale with the pet (`%` of the pet layer), have a minimum size, and stay inside the room.
- `prefers-reduced-motion`: idle gags, yawns and dozes do not run; the face of the mood and a static bubble still tell the
  state. Nothing may depend on an animation to be understood.
- Bubbles are `aria-hidden`; the state is already said in words by the mood chip and its tooltip.

## 6b. Rooms and decor (same rules for every room)

- Every room has the same arched double door (`resources/svg/house/door.svg`); the pet walks onto the mat, the leaves
  turn on their hinges, it walks INTO the doorway getting smaller (`exitThrough`) and comes out of the next room's doorway (`enterRoom`).
- A touchable object must DO something visible (a game, a care, a reaction, a memory). Otherwise it is decor: no zone, no hand cursor.
- Living decor (fish, butterfly, leaves) stays inside its own area: clip it (the pond water is a clip-path) and pick targets inside a
  smaller shape; write one computed transform rather than chaining tweens around a reused svgOrigin (they drift).
- Nothing glued to the top edge of a room picture (it is cropped on most screens). The full audit: `docs/conception/audit-qualite.md`.

## 6c. The game screen (interface around the room)

- ONE grid around the room (`.house-board`, pages/game.blade.php): the interface has its own cells; nothing over the pet or the floor.
- No care button: the five need rings lead to the place that answers them (they keep the old dock hooks `data-action`, `data-fill`...).
- On a phone the room pans: the view follows the pet only when the PET moves, never while a finger is on the room nor for 4 s after the
  player panned; activities that use the whole room call `focusRoom()` (the room fits the width) BEFORE they measure anything.
- An overlay positioned in pixels over the pet (the brushing layer) must re-place itself when the room changes size (ResizeObserver).
- The controller (`resources/js/pad/`, `docs/manette.md`) has no game logic: confirm = the key Enter on the selected element, back =
  Escape, the hand = mouse Pointer Events. A new interaction stays playable with a pad if it is focusable and answers Enter (or is a
  button), closes with Escape, and reads `clientX/clientY` of Pointer Events (never `isTrusted`, never a touch-only path). A new window
  or panel that must keep the selection goes in `LAYERS` (pad/focus.js); an activity made only of gestures goes in `AUTO_HAND` (pad/index.js).

## 7. Do not

- Add text, letters, speech or dialogue to the pet.
- Use sweat drops for hunger or sleepiness, or any symbol that means something else (a drop reads as "stress").
- Stack effects (sparkles + bubble + hearts at once); pick the one that carries the meaning.
- Add a dependency, a sprite sheet or a bitmap image: every drawing is vector SVG, one file per drawing in `resources/svg/`.
- Start a global visual redesign of the interface: it is a separate project.

## 8. Verify

1. `php -l app/services/PetFaces.php` and a page load without PHP warnings.
2. `node tests/browser/pet/faces.mjs` (still gallery of every face, five species) and `node tests/browser/pet/expressions.mjs W H species touch [rm]`
   (states, poses, bubbles, timings, no overlapping gestures, filmstrips) on desktop, phone and with reduced motion; then
   `node tests/browser/pet/strips.mjs [species]` turns the films into images (out/expr_*.png). `teeth.mjs` and `bubbles.mjs` as above.
   The idle module names the gesture that plays on the pet (`data-gag`): use it to film a gesture from its very start.
   Never write .html files in the project from a test: Vite reloads every open page.
3. Regressions that touch the pet: `journey`, `feeding`, `bathroom`, `illness`, `states`, `finish`, `activities` in `tests/browser/`.
4. Look at the captures yourself and judge them: is the feeling obvious, is it cute, is it this species?
