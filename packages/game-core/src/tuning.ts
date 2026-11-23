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
  /** Builder's default for owner review: rest before another fight unless HP is near full; fresh Novices have little margin. */
  startingRestHpPercent: 90,
  /** Builder's default for owner review: also rest between fights when SP is low. */
  startingRestSpPercent: 20,
  /** Builder's default for owner review: use a carried Red Potion (reference item 501) below 30% HP. No potions are granted. */
  startingPotion: { itemId: 501, hpPercent: 30 },

  /** Owner's rule (design 6.5, `TRAVEL_MS_PER_MAP`): travel takes 2 minutes for every map on the shortest route. */
  travelMsPerMap: 120_000,
  /**
   * Builder's call, stage 3: which kinds of connection in `warps.json` a party may use. An `npc` warp counts as
   * an ordinary free connection, although the NPC may ask for zeny, an item or a quest (the data does not say).
   * Stage 4 adds the Kafra routes with their prices.
   */
  travelWarpKinds: ['portal', 'npc'] as readonly string[],
  /** Builder's call (`TOWN_SERVICE_MS`): how long a party stays in town to be healed and restocked. */
  townServiceMs: 10_000,
  /**
   * Builder's call (`TOWN_SHOP_HOPS`): a town's shops are those on the town map and on maps without monsters
   * this many warps away (the Tool Dealers stand indoors, on maps such as `prt_in`).
   */
  townShopHops: 1,
  /**
   * Builder's call: a town only becomes a party's town when its shops sell this item (Red Potion, which every
   * Tool Dealer has). Without it `pay_arche` and `umbala`, which have no Tool Dealer in the data, would be the
   * town of 17 maps and every restock there would fail.
   */
  townStapleItemId: 501,
  /**
   * Builder's call (`RESTOCK_MAX_WEIGHT_PERCENT`): restocking never loads a character past this share of its
   * weight limit, because from 50% on nothing regenerates.
   */
  restockMaxWeightPercent: 49,
  /** Builder's call: longest restock list a character can have. */
  maxRestockRules: 20,
  /** Builder's call: most of one plain item a command carries, buys or sells at once. */
  maxItemAmount: 30_000,
  /** Builder's call: most boxes one `openBoxes` command opens (the plan's "open 100 boxes" check, with room to spare). */
  maxBoxesPerCommand: 1_000,
  /** Builder's call: most pieces of equipment one `buy` command makes (each becomes a piece of its own). */
  maxPiecesBought: 100,
  /** Builder's call: most rules an auto-sell list can have. */
  maxAutoSellRules: 200,
  /** Builder's call: highest `keep` of an auto-sell rule. */
  maxAutoSellKeep: 1_000_000_000,

  /** Owner's rule: character slots of a new account (design: 12, later up to 30). */
  startingSlots: 12,
  /**
   * Builder's call, for the owner's review: the arrow type every account has unlocked from the start, so that a new
   * archer can shoot at all. Item 1750 is the plain Arrow.
   */
  startingArrow: 1750,
  /**
   * Builder's default: what every new character owns and wears from the start, so that a level 1 Novice survives its
   * first fights. The reference's own starter kit (`start_items_pre`): Knife (1201) and Cotton Shirt (2301).
   */
  starterKit: [1201, 2301],
  /** Builder's call: the town a new character's party belongs to. */
  startingTown: 'prontera',
  /** Builder's call: longest character name, in characters (the reference's NAME_LENGTH leaves room for 23). */
  maxNameLength: 23,
  /** Builder's call: highest value the exp and drop rate settings accept, in percent (1,000×). */
  maxRatePercent: 100_000,

  /** Owner's rule (design: up to 30 slots): most character slots an account can own. */
  maxSlots: 30,
  /** Owner's rule: zeny paid for each further character slot. */
  slotPriceZeny: 1_000_000,
  /** Reference (`MAX_PARTY`): most characters in one party. */
  maxPartyMembers: 12,

  /**
   * Builder's call following the reference, OWNER DECISION OPEN (stage 6 "Needs the owner" 1): what a failed refine
   * try past the safe limit does. `destroy`: the piece and its cards are gone, as in the reference (`breakRate`
   * 10,000 in db/pre-re/refine.yml; `failedrefitem`, script.cpp:9817-9820). `downgrade`: the piece loses one refine
   * level. `keep`: nothing is lost but the fee and the ore.
   */
  refineFailure: 'destroy' as 'destroy' | 'downgrade' | 'keep',
  /**
   * Reference price (npc/merchants/refine.txt:163, 186, 224): ores the refine command buys on the spot, one per try,
   * when the storage has none. Oridecon and Elunium are not sold; they come from drops and `combineOre`.
   */
  refineOreShopPrice: { 1010: 200, 1011: 1000 } as Readonly<Record<number, number>>,
  /**
   * Builder's call, as in the reference (`pc_insert_card` has no way back): a slotted card stays in its piece for
   * good. False = there is no command to take a card out (stage 6 Task 2).
   */
  cardRemoval: false,

  /**
   * Owner's rule (design 6.9, `JOB_CHANGE_WAIT_MS`): game time a job change waits after its items and zeny are
   * handed in: 1 hour to a 1st job, 4 hours to a 2nd job, 8 hours for Rebirth. Changes on the transcendent path
   * after Rebirth wait 0 (builder's call: the 8 hours of Rebirth cover them).
   */
  jobChangeWaitMs: { firstJob: 3_600_000, secondJob: 14_400_000, rebirth: 28_800_000 },
  /**
   * Builder's call (`jobChangeAwayDuringWait`): a character waiting for its job change leaves its party when the
   * change starts and cannot be put into one until it is done; the player puts it back by hand afterwards.
   */
  jobChangeAwayDuringWait: true as boolean,
  /**
   * Reference (`transcendent_status_points: 52`, conf/battle/player.conf:125): stat points a character of the
   * transcendent tier earns on top of statpoints.json at every base level (pc.cpp:9361-9363, `pc_resetstate`).
   * Rebirth's 100 points are the level 1 entry (48) plus these (pc.cpp:9270).
   */
  transcendentStatPoints: 52,

  /** Builder's call: most stat steps a build plan may hold (there are 6 stats; room for "STR to 30, DEX to 60, ..." chains). */
  maxBuildPlanStatSteps: 32,
  /** Builder's call: most skill steps a build plan may hold (a job tree has well under 100 skills). */
  maxBuildPlanSkillSteps: 128,
  /**
   * Builder's call, deviates from the plan's literal wording: true = a stat step whose only obstacle is cost (next
   * point costs more stat points than the character has) WAITS: stat spending stops there and the points are kept
   * for it. Reason: skipping to a later step leaks points into it every time the earlier stat is not yet affordable,
   * which breaks "STR until 99, then DEX". false = the old rule, the next affordable step gets the points.
   */
  buildPlanWaitsForCost: true
} as const
