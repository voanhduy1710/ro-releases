/**
 * The Pre-Renewal Novice Training Grounds (owner's start of the game, 2026-11-30): a new character starts there and
 * farms it like any other map.
 *
 * - A Pre-Renewal character is made on `new_1-1` (`start_point_pre: new_1-1,53,111`, reference
 *   conf/char_athena.conf:116), and that is where it comes back to after dying there: the party's home.
 * - The field of the training is `new_1-3` (the Trainer sends the novice there, npc/pre-re/jobs/novice/novice.txt:2543),
 *   with 10 Poring, 10 Drops, 10 Lunatic, 10 Chonchon (novice.txt:4278-4281) and 5 Fabre (novice.txt:4298).
 * - No warp of any town leads in; the way out is `new_1-4` (novice.txt:2740), whose Hanson sends the novice to the
 *   town of a job guild (novice.txt:3376-3728). So a party can leave the training grounds but never go back, as in RO.
 */
export const TRAINING_GROUND = {
  /** The farming map. */
  map: 'new_1-3',
  /** The party's home: where it is healed after a wipe and served (it is not a town of the game). */
  home: 'new_1-1'
} as const
