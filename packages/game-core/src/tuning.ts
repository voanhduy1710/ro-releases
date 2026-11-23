/**
 * Every number of the game that is not a value of the reference. Each says who chose it: "owner's rule" or
 * "builder's call" (the owner can overrule those).
 */
export const tuning = {
  /** Plan default: learned cart, Peco and falcon skills always supply their rental. */
  rentalsFree: true,
  /** Plan default for fights without coordinates: Water Ball does not require water cells. */
  waterBallNeedsWater: false,
  /** Plan default: the cart counts as full (max_cart_weight, player.conf:140) for Cart Revolution / Termination. */
  cartAlwaysFull: true,
  /** Plan default: broken player gear (Over Thrust, Meltdown-like breaks) repairs itself when the party next rests. */
  gearRepairsAtRest: true,
  /** Owner's rule (design 6.9): how long a job change waits, in game time: 1st job, 2nd job, Rebirth. */
  jobChangeWaitMs: { first: 3_600_000, second: 14_400_000, rebirth: 28_800_000 },
  /**
   * Builder's call (plan Task 14): a character waiting on a job change leaves its party and cannot fight; when the
   * wait ends it stands in a party of its own in `startingTown`, and the player sends it out again by hand.
   */
  jobChangeAwayDuringWait: true,
  /** Plan default: quest skills (F_GetPlatinumSkills, npc/other/Global_Functions.txt:664) come free with the job. */
  questSkillsFree: true,
  /** Plan default: Throw Stone needs no stone (fetching stones is a chore). */
  throwStoneNeedsStone: false,
  /** Plan default, same split as pre-renewal battle_range_type and stage-4 rows. */
  frontLineMaxCells: 3,
  /** Plan defaults: radius 0 covers one ally, 1 one row, 2 or more the party. */
  allyRowRadius: 1,
  allyPartyRadius: 2,
  /** Plan defaults for fights without coordinates. */
  knockbackIsDelay: true,
  playerWalkMsPerCell: 150,
  cellCoverLostOnKnockback: true,
  trapArmMs: 1000,
  /** Plan default: songs remain for 20 seconds after their area stops covering a member. */
  songLingerMs: 20000,
  /** Plan defaults for position-dependent Knight skills in abstract encounters. */
  bowlingBashDoubleHitAt: 2,
  chargeAttackOpeningCells: 14,
  /** Builder's call: reference Tension Relax +200% recovery translates to +8% max HP per rest tick. */
  tensionRelaxRestBonusBasisPoints: 800,
  /** Builder's call (plan rest-rate rule): Magnificat's +100% SP regeneration (status.cpp:5439-5440) is +4% max SP per rest tick. */
  magnificatRestSpBonusBasisPoints: 400,
  /** Builder's call (plan rest-rate rule): Meditatio's +3% SP regeneration per level (status.cpp:5296-5299) is 3% of the 400 basis-point rest rate per level. */
  meditatioRestSpBonusBasisPointsPerLevel: 12,
  /**
   * Builder's call (plan rest rule): Spiritual Cadence's sitting regeneration (`lv × 4 + lv × max HP / 500` HP and
   * `lv × 2 + lv × max SP / 500` SP every 10 s, status.cpp:5328-5342) has the same per-level share of the maximum as
   * Increase HP / SP Recovery, so it adds the same to both rest shares per level.
   */
  spiritualCadenceRestBonusBasisPointsPerLevel: 20,
  /**
   * Plan default (Task 12): a monster is never "rude attacked" (hit by someone it cannot reach) in a fight with no
   * map, so the rude-attacked skill lines (mostly Teleport) never fire.
   */
  rudeAttackedNeverFires: true,
  /** Plan default (Task 12): a monster's Teleport takes it out of the fight with no reward; an MVP ignores it. */
  mvpIgnoresTeleport: true,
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
  /** Builder's call: most zeny a single debug grant can add. */
  maxDebugZenyGrant: 1_000_000_000,
  /** Builder's call: most pieces of equipment one `buy` command makes (each becomes a piece of its own). */
  maxPiecesBought: 100,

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
  /**
   * Builder's call (stage 5 Task 15, plan default): the supply shop. Crafting is a non-goal, but most catalysts the
   * kept skills consume are sold by no imported shop, so every town with a Tool Dealer also sells these. Prices are
   * the reference's own buy price (item_db) where it is a real price; the ten lines marked "Builder's call" (five
   * Alchemist bottles, Holy Water, four Elemental Converters) replace a token price. Yggdrasil Berry, Yggdrasil
   * Seed and Royal Jelly stay drop-only.
   */
  supplyShop: [
    { itemId: 716, price: 600 }, // Red Gemstone (reference): Stone Curse, Venom Dust
    { itemId: 715, price: 600 }, // Yellow Gemstone (reference): Sage zones, Dispell
    { itemId: 7135, price: 2_000 }, // Bottle Grenade: Builder's call (reference 200)
    { itemId: 7136, price: 2_000 }, // Acid Bottle: Builder's call (reference 200)
    { itemId: 7139, price: 2_000 }, // Glistening Coat: Builder's call (reference 200)
    { itemId: 7137, price: 2_000 }, // Plant Bottle: Builder's call (reference 200)
    { itemId: 7138, price: 2_000 }, // Marine Sphere Bottle: Builder's call (reference 200)
    { itemId: 678, price: 5_000 }, // Poison Bottle (reference): Enchant Deadly Poison
    { itemId: 523, price: 200 }, // Holy Water: Builder's call (reference 20)
    { itemId: 7134, price: 8 }, // Medicine Bowl (reference): Alchemist's quest
    { itemId: 545, price: 150 }, // Red Slim Potion (reference): Slim Potion Pitcher
    { itemId: 546, price: 600 }, // Yellow Slim Potion (reference)
    { itemId: 547, price: 1_650 }, // White Slim Potion (reference)
    { itemId: 505, price: 5_000 }, // Blue Potion (reference): Potion Pitcher level 5
    { itemId: 990, price: 1_000 }, // Red Blood (reference): Sage endows
    { itemId: 991, price: 1_000 }, // Crystal Blue (reference)
    { itemId: 992, price: 1_000 }, // Wind of Verdure (reference)
    { itemId: 993, price: 1_000 }, // Green Live (reference)
    { itemId: 1025, price: 184 }, // Cobweb (reference): Spider Web
    { itemId: 12114, price: 1_500 }, // Elemental Converter (fire): Builder's call (reference 2)
    { itemId: 12115, price: 1_500 }, // Elemental Converter (water): Builder's call (reference 2)
    { itemId: 12116, price: 1_500 }, // Elemental Converter (earth): Builder's call (reference 2)
    { itemId: 12117, price: 1_500 } // Elemental Converter (wind): Builder's call (reference 2)
  ] as readonly { itemId: number; price: number }[]
} as const
