/**
 * Every number of the game that is not a value of the reference. Each says who chose it: "owner's rule" or
 * "builder's call" (the owner can overrule those).
 */
export const tuning = {
  /** Builder's call: a fight that lasts this long in game time ends as a retreat with no reward. */
  fightTimeLimitMs: 600_000,

  /**
   * Builder's call (`RESPAWN_REFERENCE_MS` in the plan): how long a monster with no respawn timer is taken to be
   * away after a kill. A spawn with a timer counts as `count × this / (this + respawnMs)` monsters.
   */
  respawnReferenceMs: 60_000,
  /** Builder's call (`SEARCH_WALK_MS_PER_CELL`): a player walks one cell in 150 ms (the reference's default speed). */
  searchWalkMsPerCell: 150,
  /** Builder's call (`SEARCH_PATH_FACTOR`): real paths to the next monster are not straight lines. */
  searchPathFactor: 2,
  /** Builder's call (`SEARCH_MIN_MS`, `SEARCH_MAX_MS`): limits of the time between two fights. */
  searchMinMs: 500,
  searchMaxMs: 30_000,
  /** Builder's call (`SEARCH_UNKNOWN_MS`): time between fights on a map whose size is not known. */
  searchUnknownMs: 10_000,

  /** Owner's rule: character slots of a new account (design: 12, later up to 30). */
  startingSlots: 12,
  /** Builder's call: the town a new character's party belongs to. */
  startingTown: 'prontera',
  /** Builder's call: longest character name, in characters (the reference's NAME_LENGTH leaves room for 23). */
  maxNameLength: 23,
  /** Builder's call: highest value the exp and drop rate settings accept, in percent (1,000×). */
  maxRatePercent: 100_000
} as const
