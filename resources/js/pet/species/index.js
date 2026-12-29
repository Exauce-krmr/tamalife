// The five species. Each file of this folder describes ONE species: what it does when it is idle, how it moves, how it
// is happy, how it rests... The rest of resources/js/pet/ asks "what does this species do for X?" through `speciesOf`
// and never tests the name of a species. To add a sixth species: a drawing (app/views/components/pet/art/), a face
// (app/services/PetFaces.php), a file here and its name in the list below.
//
// What a species can define (everything is optional, a missing hook does nothing):
//   speed, signature, breath, curl, stretch        numbers and names (see each file)
//   gags (weights) + gagFns(ctx)                    small spontaneous animations when idle
//   ambient(ctx) / behaviors(ctx)                   endless movements (flame flicker, leaves) / timers (ear flicks, nose)
//   gait(tl, parts, { duration, direction })        how it travels (walk, hop, glide...)
//   joy, stroke, aloof, attention, relax, surprise  how it shows its feelings
//   gaze, gazeEnd, discover, rest, approach         touches added to the autonomous behaviors (Phase 6)
//   flourish { feed, play, clean, sleep }           touches added to the action animations
import blob from './blob.js';
import flame from './flame.js';
import kitty from './kitty.js';
import rabbit from './rabbit.js';
import sprout from './sprout.js';

const SPECIES = { blob, flame, kitty, rabbit, sprout };

/** The description of a species (an unknown one behaves like the jelly). */
export const speciesOf = (name) => SPECIES[name] ?? SPECIES.blob;
