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

  /** Owner's rule (design 6.3, `SIT_REGEN_DELAY_MS`): a sitting character regenerates nothing for this long. */
  sitRegenDelayMs: 10_000,
  /** Owner's rule (design 6.3): one regeneration tick per second of sitting after the delay. */
  sitRegenTickMs: 1_000,
  /**
   * Owner's rule (design 6.3, `SIT_REGEN_PERCENT_PER_SEC` = 4): share of max HP and of max SP a tick gives, in
   * hundredths of a percent (400 = 4%), so a full rest takes 10 + 25 seconds.
   */
  sitRegenBasisPoints: 400,
  /**
   * Builder's call (`RECOVERY_SKILL_BONUS_BP_PER_LEVEL`): what each level of Increase HP Recovery adds to the HP
   * share and each level of Increase SP Recovery to the SP share: 0.2 percentage points, so 6% at level 10.
   */
  recoverySkillBonusBasisPointsPerLevel: 20,
  /**
   * Builder's call (`ENGAGE_MAX_CELLS`): no fight starts from farther away than this, whatever the reach of the
   * attacker; 14 cells is the edge of the screen and the longest skill range the reference allows.
   */
  engageMaxCells: 14,
  /**
   * Builder's call: how many items a character may use on one of its turns before it attacks or casts. The
   * reference puts no delay on potions; this stands for how fast a player can press the key.
   */
  itemUsesPerTurn: 3,
  /** Builder's call: longest skill-rule list a character can have. */
  maxSkillRules: 30,

  /** Owner's rule: character slots of a new account (design: 12, later up to 30). */
  startingSlots: 12,
  /**
   * Builder's call, for the owner's review: the arrow type every account has unlocked from the start, so that a new
   * archer can shoot at all. Item 1750 is the plain Arrow.
   */
  startingArrow: 1750,
  /** Builder's call: the town a new character's party belongs to. */
  startingTown: 'prontera',
  /** Builder's call: longest character name, in characters (the reference's NAME_LENGTH leaves room for 23). */
  maxNameLength: 23,
  /** Builder's call: highest value the exp and drop rate settings accept, in percent (1,000×). */
  maxRatePercent: 100_000
} as const
