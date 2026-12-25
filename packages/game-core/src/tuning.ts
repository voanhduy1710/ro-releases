/**
 * Every number of the game that is not a value of the reference. Each says who chose it: "owner's rule" or
 * "builder's call" (the owner can overrule those).
 */
export const tuning = {
  /** Owner 2026-12-03: roam starts at 5 minutes; kills remains an editable alternative. */
  roamDefaultKills: 25,
  roamDefaultMinutes: 5,
  /** Owner 2026-12-01: at least one existing character must reach this base level before another is made. */
  extraCharacterBaseLevel: 30,
  /** Plan default: learned cart, Peco and falcon skills always supply their rental. */
  rentalsFree: true,
  /** Plan default for fights without coordinates: Water Ball does not require water cells. */
  waterBallNeedsWater: false,
  /** Plan default: the cart counts as full (max_cart_weight, player.conf:140) for Cart Revolution / Termination. */
  cartAlwaysFull: true,
  /** Plan default: broken player gear (Over Thrust, Meltdown-like breaks) repairs itself when the party next rests. */
  gearRepairsAtRest: true,
  /** Plan default: quest skills (F_GetPlatinumSkills, npc/other/Global_Functions.txt:664) come free with the job. */
  questSkillsFree: true,
  /** Plan default: Throw Stone needs no stone (fetching stones is a chore). */
  throwStoneNeedsStone: false,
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
  chargeAttackLaterCells: 1,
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
  /**
   * Builder's call (stage 5 Task 13): how long after a fight starts the "fight start" rule condition holds, in game
   * ms. Long enough for every member's first turn, short enough that an opening buff is not cast again later.
   */
  ruleFightStartMs: 1_000,
  /** Owner 2026-12-11: new characters rest (sit) below 70% HP (first set to 50%, raised to 70% the same day). */
  startingRestHpPercent: 70,
  /**
   * Owner 2026-12-11: new characters that have First Aid (NV_FIRSTAID, skill id 142, reference db/pre-re/skill_db.yml
   * Id 142) use it below 60% HP.
   */
  startingFirstAidHpPercent: 60,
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
  /** Builder's call: most boxes one `openBoxes` command opens (the plan's "open 100 boxes" check, with room to spare). */
  maxBoxesPerCommand: 1_000,
  /** Builder's call: most lines (stacks plus pieces) one `sellMany` command sells (storage is built for 50,000 pieces). */
  maxSellManyLines: 100_000,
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
   * Builder's call, for the owner's review (stage 5 Task 15; crafting is a non-goal and these items are sold by no
   * imported shop): what every town's tool dealer sells besides its own stock, `itemId` (aegis name in the comment)
   * at `price`. `priceSource: 'reference'` is the item's own `buy` price in items.json; `'chosen'` is a price picked
   * here because the reference's is a token price for an item the player would have crafted. Yggdrasil Berry,
   * Yggdrasil Seed and Royal Jelly are deliberately not sold.
   */
  supplyShop: [
    { itemId: 716, price: 600, priceSource: 'reference' }, // Red_Gemstone
    { itemId: 715, price: 600, priceSource: 'reference' }, // Yellow_Gemstone
    // Bottle Grenade, Acid Bottle, Glistening Coat, Plant Bottle, Marine Sphere Bottle: the reference asks 200 for what
    // a Creator makes by hand from cheap parts; 10 times that keeps a Creator's restock a real cost without ruining it.
    { itemId: 7135, price: 2_000, priceSource: 'chosen' }, // Fire_Bottle (Bottle Grenade)
    { itemId: 7136, price: 2_000, priceSource: 'chosen' }, // Acid_Bottle
    { itemId: 7139, price: 2_000, priceSource: 'chosen' }, // Coating_Bottle (Glistening Coat)
    { itemId: 7137, price: 2_000, priceSource: 'chosen' }, // MenEater_Plant_Bottle (Plant Bottle)
    { itemId: 7138, price: 2_000, priceSource: 'chosen' }, // Mini_Bottle (Marine Sphere Bottle)
    { itemId: 678, price: 5_000, priceSource: 'reference' }, // Poison_Bottle
    // Holy Water: the reference's 20 is a token price; 200 makes Aspersio and the Crusader's quest cost something.
    { itemId: 523, price: 200, priceSource: 'chosen' }, // Holy_Water
    { itemId: 7134, price: 8, priceSource: 'reference' }, // Medicine_Bowl
    { itemId: 545, price: 150, priceSource: 'reference' }, // Red_Slim_Potion
    { itemId: 546, price: 600, priceSource: 'reference' }, // Yellow_Slim_Potion
    { itemId: 547, price: 1_650, priceSource: 'reference' }, // White_Slim_Potion
    { itemId: 505, price: 5_000, priceSource: 'reference' }, // Blue_Potion
    { itemId: 990, price: 1_000, priceSource: 'reference' }, // Boody_Red (Red Blood)
    { itemId: 991, price: 1_000, priceSource: 'reference' }, // Crystal_Blue
    { itemId: 992, price: 1_000, priceSource: 'reference' }, // Wind_Of_Verdure
    { itemId: 993, price: 1_000, priceSource: 'reference' }, // Yellow_Live (Green Live)
    { itemId: 1025, price: 184, priceSource: 'reference' }, // Spiderweb (Cobweb)
    // Elemental Converters: the reference's 2 is a token price; 1,500 each (Elemental Change uses one per cast).
    { itemId: 12114, price: 1_500, priceSource: 'chosen' }, // Elemental_Fire
    { itemId: 12115, price: 1_500, priceSource: 'chosen' }, // Elemental_Water
    { itemId: 12116, price: 1_500, priceSource: 'chosen' }, // Elemental_Earth
    { itemId: 12117, price: 1_500, priceSource: 'chosen' }, // Elemental_Wind
    // Embryo, for Call Homunculus (design 6.10, builder's price): the same number as `embryoPrice` below (a test checks).
    { itemId: 7142, price: 50_000, priceSource: 'chosen' } // Germination_Breed (Embryo)
  ] as readonly { itemId: number; price: number; priceSource: 'reference' | 'chosen' }[],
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
   * Reference (`mvp_exp_rate: 100`, conf/battle/exp.conf:54, applied to MvpExp at load, mob.cpp:5095): percent of an
   * MVP boss's MVP exp the MVP gets, on top of `settings.expRate` (stage 6 Task 3).
   */
  mvpExpRatePercent: 100,
  /**
   * Reference (`item_rate_mvp: 100`, conf/battle/drops.conf:93, applied to each MVP drop at load, mob.cpp:6790-6802):
   * percent of an MVP drop's chance. The reference has this separate rate for MVP items, so `settings.dropRate`
   * (the ordinary drop rate) does not change them (stage 6 Task 3, builder's call to follow the reference).
   */
  mvpItemRatePercent: 100,

  /**
   * Owner's rule (design 6.9, `JOB_CHANGE_WAIT_MS`): game time a job change waits after its items and zeny are
   * handed in: 1 hour to a 1st job, 4 hours to a 2nd job, 8 hours for Rebirth. Changes on the transcendent path
   * after Rebirth wait 0 (builder's call: the 8 hours of Rebirth cover them).
   */
  jobChangeWaitMs: { firstJob: 3_600_000, secondJob: 14_400_000, rebirth: 28_800_000 },
  /**
   * Builder's call (`jobChangeAwayDuringWait`): a character waiting for its job change leaves its party's fight when
   * the change starts and cannot be put into a party until it is done. Owner 2026-12-11: when the wait ends it
   * returns to its party by itself (wherever the party is then), unless the party is gone or full.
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
  buildPlanWaitsForCost: true,

  /**
   * Builder's call following the reference, OWNER DECISION OPEN (stage 6 "Needs the owner" 2): pets do not fight;
   * they give the bonuses of their script. Reference default `pet_attack_support: no` and `pet_damage_support: no`
   * (conf/battle/pet.conf). Nothing reads true yet (pets as fighters are not built).
   */
  petsFight: false,
  /**
   * Builder's call (stage 6 Task 4): a starved or neglected companion never runs away; pet intimacy stops at 1 and
   * homunculus intimacy at 1.00 (100), where the reference deletes them at 0 (pet.cpp:649-650, homunculus.cpp:961-962).
   * Only false is built.
   */
  companionsCanLeave: false,
  /**
   * Builder's call (stage 6 Task 4b): the engine feeds a pet when its hunger falls to this or lower
   * (`PET_HUNGRY_HUNGRY`, pet.hpp:88): the cheapest point, as any feeding at 75 or less gives the full intimacy
   * (pet.cpp:1652-1671). The reference's own autofeed waits for `feature.pet_autofeed_rate: 89` (conf/battle/feature.conf:101).
   */
  petFeedAtHunger: 25,
  /**
   * Builder's call (stage 6 Task 5): the engine feeds a homunculus when its hunger falls to this or lower, the top of
   * the 11-25 band that gives the most intimacy, +1.00 (homunculus.cpp:899-901). The reference's autofeed uses
   * `feature.homunculus_autofeed_rate: 30` (conf/battle/feature.conf:114).
   */
  homunculusFeedAtHunger: 25,
  /**
   * Builder's call, OWNER APPROVED 2026-11-25 as built (stage 6 Task 5; the reference's homunculus AI is a client-side script): a
   * homunculus uses its healing skills (Healing Touch, Chaotic Blessings) when its owner's HP is below this percent,
   * and Mental Charge (a full heal of itself) when its own HP is. Its other learned skills follow a fixed order in
   * companions/homunculus-turn.ts.
   */
  homunculusHealBelowPercent: 50,
  /**
   * Builder's call, OWNER APPROVED 2026-11-25 as built: whether a homunculus uses S.B.R.44 and Self-Destruction by itself. Both drop its
   * intimacy to 1.00 (homunculus_sbr44.cpp:12-22, homunculus_bioexplosion.cpp:21-22), so they stay unused by default.
   */
  homunculusUsesSacrificeSkills: false,
  /**
   * Builder's call, OWNER APPROVED 2026-11-25 as built (stage 6 Task 6; the reference's mercenary AI is a client-side script): whether a
   * mercenary uses Scapegoat by itself. It heals the owner by the mercenary's HP and kills the mercenary
   * (mercenary_scapegoat.cpp:12-18), which costs 1 loyalty (mercenary.cpp:313-315), so it stays unused by default.
   */
  mercenaryUsesScapegoat: false,
  /** With `mercenaryUsesScapegoat`: the owner's HP percent below which the mercenary uses Scapegoat (builder's call). */
  mercenaryScapegoatBelowPercent: 25,
  /**
   * Owner decision 2026-11-25 (batch review B3): whether a mercenary uses Berserk by itself. Berserk empties its SP
   * when it starts (status.cpp:13248-13252) and a Swordman mercenary would then spend 5 minutes with no SP for Bowling
   * Bash or Bash, so it stays unused by default, as Scapegoat.
   */
  mercenaryUsesBerserk: false,
  /**
   * Builder's call, OWNER DECISION OPEN: whether a pet's script bonuses need its accessory. False follows the
   * reference, which runs the pet's script with no accessory check (status.cpp:4205-4210); `pet_equip_required: yes`
   * (conf/battle/pet.conf) only holds back the old support bonus and the support skills (status.cpp:4211, pet.cpp:711,
   * 812). The stage 6 plan assumed the accessory was needed; true does that.
   */
  petBonusNeedsAccessory: false as boolean,
  /**
   * Builder's call (stage 6 Task 4b): the HP percent of the monster when the reserved taming item is used, at the
   * start of the fight. Read by the fight-start call site of `tryTame`, which is not wired yet.
   */
  tameAtHpPercent: 100,
  /**
   * Builder's call (stage 6 Task 6): with `autoRenew` a mercenary is hired again the moment its contract ends,
   * wherever the party is, the fee from the purse (the reference sells the scroll in town). Only true is built.
   */
  mercenaryRenewAnywhere: true,
  /** Builder's price (design 6.10, stage 6 Task 5): what the supply shop asks for an Embryo (item 7142). */
  embryoPrice: 50_000,
  /** Builder's call: most upkeep events (feedings, contract ends, tries) one `upkeep` call works out per companion. */
  maxUpkeepEventsPerCall: 100_000,

  /**
   * Builder's call (stage 4 plan, Task 2): a party member whose reach (`engageRangeCells`, else its attack range) is
   * this many cells or less stands in the front line, where monsters that join by themselves go first.
   */
  frontLineMaxCells: 3,
  /**
   * Reference (`exp_bonus_attacker: 25`, `exp_bonus_max_attacker: 12`, conf/battle/exp.conf:42-46; mob.cpp:3126-3131):
   * each attacker's share of a kill's exp is raised by 25% of itself for every further attacker, counting at most 12.
   */
  expBonusAttackerPercent: 25,
  expBonusMaxAttackers: 12,
  /**
   * Reference (`party_share_level: 15`, conf/inter_athena.conf:13; int_party.cpp:341) and owner's rule (design: exp
   * is shared only between members within 15 levels): the highest and lowest base level of a party may differ by
   * this much for the exp of its kills to be pooled and split evenly.
   */
  partyShareLevel: 15,
  /** Reference (`party_even_share_bonus: 0`, conf/battle/party.conf:54; party.cpp:1264-1273): extra exp per further member of an even share, in percent. */
  partyEvenShareBonusPercent: 0,
  /**
   * Plan's rule (stage 4 Task 2: "Provoke turns anything"), which the reference only does with `monster_ai` 0x800
   * (conf/battle/monster.conf:52-62, default off; mob.cpp:1232): a provoked monster goes for the provoker until it
   * dies, whatever its target-change flags. False = the reference default: Provoke turns it only where
   * `mob_can_changetarget` would (provoke.cpp:38-42 calls `mob_target`, mob.cpp:1296).
   */
  provokeForcesTarget: true as boolean,
  /**
   * Builder's call (stage 4 Task 2 review; the reference has no "between fights"): a buff of a rule list is recast
   * between fights (`recastBuffs`, party/buffs.ts) only on a target that lacks its status or has less than this left
   * of it. Each recast takes the caster's cast time and after-cast delay, and the fight starts when the slowest
   * caster is done.
   */
  buffRecastBelowMs: 30_000,

  /**
   * Builder's call (stage 4 Task 3, `AGGRO_JOIN_PERCENT`): of the aggressive monsters within view range
   * (`range2`, mob.cpp:1314 `mob_ai_sub_hard_activesearch`) of a fight, this share notices it and joins.
   */
  aggroJoinPercent: 50,
  /**
   * Builder's call (stage 4 Task 3, `ASSIST_JOIN_PERCENT`): of the monsters of the caller's own kind within
   * `assistRangeCells` of a monster that calls for help (unit.cpp:3293-3298, `mob_linksearch` mob.cpp:1013), this
   * share answers.
   */
  assistJoinPercent: 100,
  /** Reference (`assist_range: 11`, conf/battle/monster.conf:111-114): range in which assist monsters hear a call. */
  assistRangeCells: 11,
  /** Builder's call (`JOIN_TRIALS`): independent rolls per spawn, each with chance λ ÷ this. */
  joinTrials: 8,
  /** Builder's call (`JOIN_RECHECK_MS`): during a fight (and a rest) aggressive kinds are rolled again this often. */
  joinRecheckMs: 10_000,
  /** Builder's call (`JOIN_RECHECK_PERCENT`): a recheck rolls this share of the start's chance. */
  joinRecheckPercent: 25,
  /**
   * Builder's addition, not in the stage 4 plan; OWNER DECISION: percent of the aggressive join chance rolled every
   * `joinRecheckMs` while a party rests; 25 would match the in-fight recheck. Measured at 25 on pay_dun00 (level 30-40
   * Swordman): about 42% of rests interrupted, about 5% fewer kills per hour, no change in wipes. 0 = off: a rest
   * uses no roll.
   */
  restJoinPercent: 0 as number,
  /** Builder's call (`MAX_MONSTERS_IN_FIGHT`): no fight holds more living monsters than this; no joiner beyond it. */
  maxMonstersInFight: 12,

  /** Owner's rule (design 6.4, `WIPES_BEFORE_HOLD`): after this many wipes in a row the party stays in town, held. */
  wipesBeforeHold: 3,
  /**
   * Builder's call (stage 4 Task 4, `WIPE_STREAK_RESET_MS`): this much fighting time (time inside fights) with no
   * wipe sets the wipe streak back to 0.
   */
  wipeStreakResetMs: 600_000,

  /**
   * Builder's call (stage 4 Task 6, `MEASURE_MIN_KILLS`): a measurement of a background party's rates (a hidden run
   * of its real fights, background/measure.ts) stops at this many kills. It runs through town trips and wipes.
   */
  measureMinKills: 60,
  /**
   * Item 307 (owner 2026-12-24, away = watched): past `measureMinKills` a sample goes on until the party was refilled
   * (a rest done, a trip to town, a wipe) this many times, and ends at a refill, so that it holds whole cycles from
   * full HP and SP to full again. A party that drinks from its restock list ends by `measureRunOuts` instead.
   */
  measureMinRefills: 3,
  /**
   * Item 307: a party never refilled in its sample ends it at `measureMinKills` kills while every living member still
   * has this share of its maximum HP and SP, in percent: it uses so little that its first minutes are its whole life.
   */
  measureFullPoolPercent: 90,
  /**
   * Item 307: run-outs with not one wipe (the replays of `runOutReplays` counted, over all samples of the party) after
   * which a party is taken as safe at them: bag ends are no longer replayed, and a sample ends after
   * `measureSafeBags` bags: more of either only sharpens the chance of a wipe. 18 is two bags with their 8 replays.
   * It cuts a catch-up of 8 hours for the `spBurners` party from 850 to 276 ms; parties that lose now and then (level
   * 40 and 45 on pay_dun00, a no-sit party of three) lost as often with it as without, 40 seeds each.
   */
  measureSafeRunOuts: 18,
  measureSafeBags: 2,
  /**
   * Item 307 (review finding 2): a party with no sit rule that was not refilled in this much time on the map, and used
   * nothing of its restock list, uses its HP and SP up over hours: its first minutes say nothing about the rest of its
   * life. It is measured in stretches from the HP and SP it really has (`PartyRates.stretch`). A party that runs dry
   * sooner keeps its sample of whole cycles.
   */
  measureSlowAfterMs: 600_000,
  /**
   * Item 307: a stretch is this much time on the map played for real in a hidden sample (less for a party of more than
   * `stretchSampleMembers`, whose fights cost more time to work out and show as much in a shorter time), and then at most
   * `stretchLeapMaxMs` more paid at its rates (or `stretchLeapGrowth` × the time since the party's first measurement,
   * when that is longer, as with `rateReuseGrowth`: a long time away costs few samples): until a member has used `stretchPoolPercent` percent of its
   * maximum HP or SP, or `stretchLeftPercent` percent of what it had left, or the last but one of an item (SP under
   * `stretchEmptySpPercent` percent at both ends of the sample counts as empty, and holds nothing up). A sample
   * with a death, a wipe or a trip to town in it is paid as it was, with nothing after it.
   * Do not make the sample shorter to save time: Increase Agility and Blessing last 4 minutes, and a sample of a small
   * party that sees no new cast takes it to use no SP (2 minutes: +28% over 8 hours).
   */
  stretchSampleMs: 300_000,
  stretchSampleMembers: 5,
  stretchSampleMinMs: 120_000,
  stretchLeapMaxMs: 2_400_000,
  stretchLeapGrowth: 0.5,
  stretchPoolPercent: 20,
  stretchLeftPercent: 60,
  stretchEmptySpPercent: 5,
  /**
   * Item 307 (second review, finding 1): whole lives of a party measured in stretches (from full HP and SP to the wipe or
   * the trip to town) are noted until they fill this much time on the map; then it is paid at their mean and its next
   * lives are as long as those. One is enough for a party that lives for hours; of one that wears out in half an hour
   * the short lives must be among them, as three in a row hold it in its town.
   */
  stretchLivesMs: 14_400_000,
  /**
   * Builder's call (`MEASURE_MAX_SIM_MS`): ... or after this much game time on the map, whichever comes first. Raised
   * from 30 minutes in the review fixes, so that a sample can empty its bag `measureRunOuts` times.
   */
  measureMaxSimMs: 3_600_000,
  /**
   * Builder's call (review fix of stage 4 Task 6): a party that uses items of its restock list goes on past its
   * `measureMinKills` kills until it has emptied its bags this many times (each a whole cycle from a full bag).
   */
  measureRunOuts: 3,
  /**
   * Owner 2026-12-11 (offline = online): a homunculus still alive when a measurement's sample ends is followed on in
   * the same scratch run until it dies, or for at most this much more time out on the map (background/measure.ts), so
   * that its chance of dying by rates rests on a whole life, not on its HP at the sample's last moment. Only while the
   * party's pooled evidence for it holds less than this much time out, so a sturdy one is followed once (cost check of
   * 2026-12-11: followed at every measurement, an Amistr on pay_dun00 made 8 hours of catch-up for one party take 2.8 s
   * against 0.12 s on main; followed once, 0.69 s). Not shorter: at 10 minutes about one Lif in ten outlives the
   * follow, has no death in its evidence and never dies by rates (pay_dun00 drift 42%).
   * A mercenary out from the start is followed too (owner 2026-12-11), on the same terms: with `autoRenew` for this
   * whole time, every death counted; without, up to its first death.
   */
  measureHomunculusLifeMs: 1_800_000,
  /**
   * Builder's call (integration-s5 review fix of the rates' wipes): `measureRunOuts` for a party with no run-outs in
   * its wipe evidence yet (its first measurement in the background, or the first after a command threw its rates
   * away). The chance of a wipe at a run-out and the bag lengths of three bags alone swing so much that a party
   * held after three wipes in a row was held too early (by 2 hours 40 of 100 level 30 pay_dun00 seeds against 29
   * blow by blow; 34 with six bags first). Later measurements pool their run-outs with these.
   */
  measureFirstRunOuts: 6,
  /**
   * Builder's call (review fix of stage 4 Task 6): the end of each bag of a measured party (from `runOutBranchShare`
   * left up to the end of the fight in which a member runs out of an item of its restock list) is played again this
   * many times (background/measure.ts), so that the chance of a wipe at a run-out - where parties wipe - rests on
   * several outcomes, not one.
   */
  runOutReplays: 8,
  /**
   * Builder's call (integration-s5 review fix of the rates' wipes): the replays of `runOutReplays` start when a bag is
   * down to this share of its restock amount (rounded down: 6 of 30 potions), not at the run-out itself, whose state
   * nearly settled their outcome. 0.2 brought the level 30 pay_dun00 drift from 21.6% to under 6% over 20 and 40 seeds.
   */
  runOutBranchShare: 0.2,
  /** Builder's call (`RATE_CHUNK_MAX_MS`): no stretch of time paid out by rates (a chunk) is longer than this. */
  rateChunkMaxMs: 3_600_000,
  /**
   * Builder's call (`RATE_MIN_REUSE_MS`, review fix of stage 4 Task 6): stale rates (a level up since they were
   * measured) measured at `m` are measured again at the first chunk from `m + max(rateMinReuseMs, (m − anchor) ×
   * rateReuseGrowth)` on, where the anchor is the party's first measurement since it went into the background or a
   * command threw its rates away (`PartyBackground.anchorMs`). Both numbers are in the state, so the result does not
   * depend on how the time is cut into calls.
   *
   * Owner's call (2026-11-30, the middle setting proposed in docs/superpowers/plans/2026-11-30-catchup-8h-rootcause.md):
   * `rateReuseGrowth` 1, so the windows double: a party that keeps levelling is measured at anchor + 10, 20, 40, 80,
   * 160, 320 minutes, … (12 at most in 30 days for the bench parties). It was 2 (windows tripling: 10, 30, 90, 270,
   * then 810 minutes, at most 10 in 30 days), which left a party that kept levelling from hour 4.5 to the end of an
   * 8-hour catch-up on rates of a lower level; those drink too many potions, and the level 30 Swordman on pay_dun00
   * was paid -6.7% exp (SE 2.3%) over seeds 1-2000. Growth 1 gives -3.6% (SE 2.3%), the same gain as measuring at most
   * every 10 minutes (growth 0, option B: -3.4%), at half or less of its measures (8 h: 15 against 27 for the bench; 30 days: 12 against 59 for the busiest
   * party) and inside the wall-clock budgets (growth 0
   * took the 8-hour bench from 710 to 1904 ms against 1000; growth 1 takes 979 ms).
   */
  rateMinReuseMs: 600_000,
  rateReuseGrowth: 1,
  /**
   * Builder's call (review fix of stage 4 Task 6): the highest numbers a saved `PartyRates` may hold - kills, items
   * used, deaths and trips per hour; exp and zeny per hour (either sign) - and the most kills of one monster a save
   * may hold not yet rolled. Far above any real party (a 12-member party kills a few thousand monsters an hour); a
   * damaged save above them is refused, so no amount paid from them leaves the safe integers.
   */
  maxCountPerHour: 1_000_000,
  maxExpPerHour: 1_000_000_000_000,
  maxUnrolledKills: 1_000_000,
  /**
   * Builder's call (repair after 0.3.0): the most zeny a loaded save may still owe for one party (save/owed-zeny.ts). An
   * hour of Mammonite costs a level 90 Blacksmith about 1,000,000; a sum above this is a damaged save.
   */
  maxOwedZeny: 1_000_000_000,
  /**
   * Builder's call (stage 4 Task 6): a background party reports a `drop` event only for an item whose chance per kill
   * is at most this, out of 10,000 (100 = 1%: cards, most equipment); the rest go into the storage silently and are
   * counted in its `backgroundProgress` events.
   */
  backgroundRareDropChance: 100,
  /**
   * Stage 4 Task 6 (risk 1): `pnpm sim bench-catchup` (8 hours, 5 parties of 12, through `advanceByRates`) must
   * finish under this many milliseconds on the development PC, so that the phone stays under 5,000 ms.
   * Ratio phone ÷ PC not measured yet; assumed 5 → floor(5000 ÷ 5); stage 4 Task 6 first step is still open (owner's phone).
   */
  catchupPcBudgetMs: 1000,
  /**
   * Builder's call (stage 4 Task 11, `NOTIFY_HORIZON_MS`): `predictAlerts` looks this far ahead in game time (one
   * day); alerts further away are found the next time the app is opened.
   */
  notifyHorizonMs: 86_400_000,
  /**
   * Builder's call (stage 4 Task 11, `NOTIFY_REFRESH_MS`): while the app is open the prediction is refreshed this
   * often (and after any command that clears a party's rates), in an idle moment.
   */
  notifyRefreshMs: 300_000,
  /**
   * Builder's call (stage 6 Task 3, plan: `bossHealsBetweenFights = true`): a hunted boss is at full HP for every
   * attempt; a fight that wipes leaves it no weaker for the next. It is the only value built: each boss fight
   * begins with a fresh boss (bosses/hunt.ts), and no boss HP is kept between fights.
   */
  bossHealsBetweenFights: true,
  /**
   * Builder's call (stage 7 Task 5, `ONLINE_AUTOSAVE_INTERVAL_MS`): while signed in, the game is uploaded to the
   * online save every 20 minutes (design 8 says every 15 to 30), plus on leaving the app and on quitting the exe.
   */
  onlineAutosaveIntervalMs: 1_200_000
} as const
