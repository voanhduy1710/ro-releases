import type {
  Element,
  EquipSlot,
  MonsterClass,
  Race,
  Size,
  Stat,
  Stats,
  WeaponType
} from '@ro-idle/game-data'
import type { BonusSet } from '../equipment/bonus-set.ts'
import type { Homunculus, Mercenary, MercenaryLoyalty, MercenaryOrder, Pet, TameOrder } from '../companions/types.ts'
import type { Zone } from '../skills/zones.ts'
import type { BossList, BossQueue } from '../bosses/queue-types.ts'
import type { Loadout, SavedParty } from '../presets.ts'
import type { Roam } from '../roam.ts'

/**
 * The whole game as plain data. The save is exactly this object, so nothing in here may be a class, a Map, a Date
 * or a function, and nothing that can be recomputed (derived stats) is stored.
 *
 * Names are fixed by the shared contract (docs/superpowers/plans/2026-11-20-roadmap-and-contract.md, A3).
 * Fields may be added by later stages, each with a save migration.
 */

/** 'c1', 'c2' … */
export type CharacterId = string
/** 'p1', 'p2' … */
export type PartyId = string
/** 'i1', 'i2' … One per unique piece of equipment. */
export type ItemInstanceId = string

export type GameState = {
  /** Save format version, for migrations. */
  version: number
  /** Milliseconds of game time since this save was created. The engine is told how much time passes. */
  clockMs: number
  /** State of the seeded random source; every roll in the game advances it. */
  rngState: number
  /** Next number to use for a new character, party and equipment piece id. */
  nextIds: { character: number; party: number; piece: number }
  settings: Settings
  account: Account
  characters: Record<CharacterId, Character>
  parties: Record<PartyId, Party>
  /**
   * Key: `${map}:${mobId}`, one per fixed MVP spawn (stage 6 Task 3, `bosses/timers.ts`). Timers are written lazily:
   * a boss spawn with no entry here is alive and was never killed, so a new game starts with `{}`.
   */
  bosses: Record<string, BossTimer>
}

export type Settings = {
  /** Percent of normal experience; 100 is the real game rate. */
  expRate: number
  /** Percent of normal drop chance; 100 is the real game rate. */
  dropRate: number
  /** Allows the debug commands (set level, give item). */
  debug: boolean
  /**
   * Where the two rates came from: the server's `ragnarok_game_settings.updated_at` text when the app last applied the
   * owner's rates from the online database. Left out when they never came from it (a save from before, or rates
   * set back to 100/100). Optional; save v4 without it reads as "never".
   */
  ratesFrom?: string
}

export type Account = {
  savedParties?: SavedParty[]
  bossLists?: BossList[]
  /** One purse for every character. */
  zeny: number
  /** Character slots owned: 12 at the start, up to 30. */
  slots: number
  storage: Storage
  /** Item ids of arrow types that were crafted once and are now unlimited. */
  unlockedArrows: number[]
  autoSellRules: AutoSellRule[]
  /**
   * Pets the account owns (stage 6 Task 4b), by `Pet.id`; one is out with a character through `Character.petId`.
   * Left out (read as none) in a state made before stage 6; `createNewGame` and the save migration put it in.
   */
  pets?: Record<string, Pet>
  /** Taming items reserved for a monster (stage 6 Task 4b). Left out: none. */
  tameOrders?: TameOrder[]
}

/** The one storage shared by all characters. It has no size limit. */
export type Storage = {
  /** Plain items: item id to amount. */
  stacks: Record<number, number>
  /** Equipment, one entry per piece, including pieces a character is wearing. */
  pieces: Record<ItemInstanceId, EquipmentPiece>
}

export type EquipmentPiece = {
  id: ItemInstanceId
  itemId: number
  /** 0 to 10. */
  refine: number
  /** Item ids of the cards in its slots, in slot order. */
  cards: number[]
}

/** Sell every drop of this item to an NPC as it arrives. Fields are fixed in stage 4. */
export type AutoSellRule = {
  itemId: number
  /** Everything above this amount is sold; 0 sells it all. */
  keep: number
}

export type Character = {
  loadouts?: Loadout[]
  currentLoadout?: string
  id: CharacterId
  name: string
  gender: 'Male' | 'Female'
  hair: { style: number; color: number }
  /**
   * Clothes dye: the client's body palette number for the character's job and sex (stage 6 Task 8). Absent means 0,
   * the sheet's own colours, so saves written before it need no migration.
   */
  clothesColor?: number
  /** Job name as in `jobs.json`: `Novice`, `Swordman`, `Lord_Knight`. */
  job: string
  baseLevel: number
  jobLevel: number
  /** Experience gathered toward the next base level. */
  baseExp: number
  /** Experience gathered toward the next job level. */
  jobExp: number
  /** Stats as raised with stat points, without job or gear bonuses. */
  stats: Stats
  /** Unspent stat points. */
  statPoints: number
  /** Unspent skill points. */
  skillPoints: number
  /** Learned skills: skill id to level. */
  skills: Record<number, number>
  /** What is worn where. A two-handed weapon is listed under `rightHand` only. */
  equipment: Partial<Record<WornSlot, ItemInstanceId>>
  /** Consumables carried into the field: item id to amount. Their weight counts. */
  carried: Record<number, number>
  /**
   * Item id of the ammunition type in use (an arrow type from `account.unlockedArrows`); null for none. An unlocked
   * type is unlimited and weighs nothing, so it is not a piece of equipment: `equipment.ammo` is never used.
   */
  ammo: number | null
  hp: number
  sp: number
  /**
   * Timed buffs on the character, by status name. A fight works on its own copy (`Combatant.statuses`), which is
   * written back here whenever it changes, so a buff outlasts the fight it was cast in. Entries past their
   * `endsAtMs` are dropped at the next fight action, rest tick or start of a fight.
   */
  statuses: Record<string, CombatantStatus>
  buildPlan: BuildPlan
  skillRules: SkillRule[]
  restock: RestockRule[]
  partyId: PartyId | null
  /**
   * The job change being waited for (stage 5 Task 14): items and zeny are paid, the character is out of every
   * party (it goes back to the one in `JobChange.partyId` when done, owner 2026-12-11), and at `readyAtMs` (game
   * time) it becomes `toJob`. Null, or left out (a character made before stage 5),
   * when none is under way.
   */
  jobChange?: JobChange | null
  /**
   * For a character that went through Rebirth: the normal 2nd job it had (`Knight`), which fixes its transcendent
   * 2nd job (`Lord_Knight`), as `ADVJOB` does in the reference (npc/jobs/valkyrie.txt:148). Null or left out
   * otherwise.
   */
  rebornFrom?: string | null
  /**
   * The job the player chose to work toward (`chooseJob`, owner 2026-11-30): its checklist is shown, and it is
   * cleared when a job change finishes. Null or left out (every save before it): none chosen.
   */
  jobGoal?: string | null
  /**
   * Plagiarism (stage 5 Task 11): the last player skill a monster hit the Rogue with, usable in its rule list.
   * Null or left out when there is none.
   */
  copiedSkill?: { skillId: number; level: number } | null
  /** Stage 6 Task 4b: id of the account's pet out with this character. Null or left out: none. */
  petId?: string | null
  /** Stage 6 Task 5: the character's homunculus (Alchemist, Creator). Null or left out: none. */
  homunculus?: Homunculus | null
  /** Stage 6 Task 6: the mercenary under contract. Null or left out: none. */
  mercenary?: Mercenary | null
  /** Stage 6 Task 6: the mercenary to hire (again). Null or left out: none. */
  mercenaryOrder?: MercenaryOrder | null
  /** Stage 6 Task 6: loyalty with each mercenary guild. Left out: 0 with each. */
  mercenaryLoyalty?: MercenaryLoyalty
}

/**
 * A job change under way: the job the character becomes, and the game time at which it does. `partyId` (owner
 * 2026-12-11): the party the character left when the wait started, which it is put back in when the wait ends if
 * that party still exists and has room, or is made again from `party` when it was the only member (jobs/job-change.ts
 * `finishJobChanges`). Left out (saves from before it, a character that was in no party, or one the player took out
 * with `assignToParty` to no party): it stays in none.
 */
export type JobChange = { toJob: string; readyAtMs: number; partyId?: PartyId; party?: JobChangePartySnapshot }

/**
 * Owner 2026-12-11 (fix round 1): the settings of a party the character was the only member of, kept in
 * `JobChange.party` when the wait starts, because the emptied party is removed then (empty parties never stay,
 * 2026-12-02). When the wait ends the party is made again from it under the same id (`account/party-admin.ts`
 * `recreateParty`). Only what the player set is kept: no fight, rates, hunt or wipe streak.
 */
export type JobChangePartySnapshot = {
  id: PartyId
  name: string
  targetMap: string | null
  town: string
  location: string
  useKafra: boolean
  roam?: Roam | null
  bossQueue?: BossQueue | null
}

/** A place on the character. Unlike `EquipSlot`, the two accessory places are told apart. */
export type WornSlot = Exclude<EquipSlot, 'accessory'> | 'accessoryLeft' | 'accessoryRight'

/** Order in which points gained on level up are spent automatically. Fields are fixed in stage 4. */
export type BuildPlan = {
  stats: { stat: Stat; upTo: number }[]
  skills: { skillId: number; upTo: number }[]
}

/**
 * One line of a character's "when to do what" list. On each of its turns the first rule whose condition holds and
 * whose action is possible is used; when none is, the character makes a normal attack. `id` is the editor's handle
 * for reordering and deleting, unique inside one list.
 */
export type SkillRule = {
  id: string
  /** Absent on v4 saves means enabled. */
  enabled?: boolean
  when: RuleCondition
  then: RuleAction
}

/** Percentages are of the character's own maximum, 0 to 100. */
export type RuleCondition =
  | { kind: 'all' | 'any'; conditions: RuleCondition[] }
  | { kind: 'targetIsBoss' | 'targetCasting' | 'fightStart' }
  | { kind: 'targetRaceIs'; race: Race }
  | { kind: 'targetElementIs'; element: Element }
  | { kind: 'targetSizeIs'; size: Size }
  | { kind: 'targetHasStatus' | 'targetLacksStatus'; status: string }
  | { kind: 'spheresAtLeast'; count: number }
  | { kind: 'inCombo' | 'zoneAbsent' | 'partnerAvailable'; skillId: number }
  | { kind: 'always' }
  | { kind: 'selfHpBelow'; percent: number }
  | { kind: 'selfSpBelow'; percent: number }
  | { kind: 'selfSpAtLeast'; percent: number }
  /** Living monsters in the fight. */
  | { kind: 'monstersAtLeast'; count: number }
  /** The character is not under this status (a name from `statuses.json`, such as `Blessing`). */
  | { kind: 'selfLacksStatus'; status: string }
  /**
   * Stage 4 Task 2, conditions about the party (the character itself counts as one of its allies). A living ally
   * is below `percent` of its maximum HP; the ally aimed at is the one with the lowest share.
   */
  | { kind: 'allyHpBelow'; percent: number }
  /** A living ally is not under this status; the ally aimed at is the first such in the party's order. */
  | { kind: 'allyLacksStatus'; status: string }
  /** An ally in the fight is dead; the ally aimed at is the first such in the party's order. */
  | { kind: 'allyDead' }

/**
 * Which ally or monster a skill rule picks (stage 5 Task 13, `fight/row-pick.ts`); left out, the usual one.
 * `tank`: the member the most monsters go for (an ally aim only). `frontRow` / `backRow`: an ally aim picks among
 * the members of that row, an enemy aim goes at a monster of that row. A self aim ignores it. `tank` needs
 * `target: 'ally'`, a row `target: 'ally'` or `'enemy'` (`skillRulesProblem`).
 */
export type RulePick = 'tank' | 'frontRow' | 'backRow'

export type RuleAction =
  /**
   * Use a learned skill at `level` (its learned level or lower). `target` is whom to aim it at; left out, attack
   * skills go at the enemy, others at the ally an ally condition found, and everything else at the character
   * itself. Naming `enemy` for Heal uses it against Undead; `ally` (stage 4) aims it at the ally the rule's
   * condition found, else at the living ally with the lowest HP share.
   */
  | { kind: 'skill'; skillId: number; level: number; target?: 'self' | 'enemy' | 'ally'; selectedSkillId?: number; pick?: RulePick }
  /**
   * Use one carried item. `target` (stage 4): left out, a reviving item (Yggdrasil Leaf) goes at a dead ally and
   * everything else at the character itself.
   */
  | { kind: 'item'; itemId: number; target?: 'self' | 'ally' }
  /** Sit down to regenerate. Only between fights. */
  | { kind: 'sit' }
  /** A normal attack: ends the list early. */
  | { kind: 'attack' }

/** Carry this many of an item; top up in town. */
export type RestockRule = {
  itemId: number
  amount: number
}

export type Party = {
  roam?: Roam | null
  bossQueue?: BossQueue | null
  id: PartyId
  name: string
  /** 1 to 12 characters. */
  members: CharacterId[]
  /** Map being farmed; null when the party has nowhere to go. */
  targetMap: string | null
  /** Town the party returns to: the closest town with a Tool Dealer to `targetMap`. */
  town: string
  /** The map the party is on now; while it travels, the map it set out from. It starts as the party's town. */
  location: string
  activity: PartyActivity
  /** The fight in progress; null between fights. */
  encounter: Encounter | null
  /** Wipes in a row; 3 puts the party on hold (stage 4 Task 4, party/wipe.ts). */
  wipeStreak: number
  /**
   * Stage 4 Task 4: time spent inside fights since the last wipe (or since the streak was last set back), in game
   * ms; at `tuning.wipeStreakResetMs` the streak returns to 0. Left out (read as 0) in a party made before.
   */
  wipeFreeFightMs?: number
  /** Whether trips may use Kafra teleports, paid for by every member (default true). */
  useKafra: boolean
  /**
   * Stage 4 Task 6 (background/): what the party needs to be advanced by measured rates while nobody watches it.
   * Left out (read as `emptyBackground`) in a party that was never in the background; the save migration of
   * version 3 puts the empty record in.
   */
  background?: PartyBackground
  /**
   * Stage 6 Task 3 (`bosses/hunt.ts`): the boss this party was sent to hunt, null (or left out, in a party made
   * before) when none. The save migration of version 3 puts the null in.
   */
  bossOrder?: BossOrder | null
}

/**
 * A boss hunt (stage 6 Task 3, design 6.8): `key` is the boss spawn's `${map}:${mobId}`, `thenMap` the map the
 * party farmed when it was sent (null: none) and goes back to after the kill, `auto` (builder's call, off by
 * default) keeps the party on the boss's map, farming it, to fight the boss again at each respawn.
 */
export type BossOrder = { key: string; thenMap: string | null; auto: boolean }

/** Amounts of base and job exp. */
export type ExpPair = { base: number; job: number }

/**
 * What a party gets per hour of game time on its map, measured from a hidden run of its real fights
 * (`measureRates`, background/measure.ts). Every number is per hour of the sample's game time.
 */
export type PartyRates = {
  /** Game time of the measurement. */
  measuredAtMs: number
  /**
   * Game time the sample spent on the party's map (fighting, searching, resting): whole cycles from full HP and SP to
   * full again with at least 60 kills, or an hour (background/measure.ts).
   * The time of its town trips and of its returns after a wipe is not in it: in the background those trips are made
   * by the real trip code, so every per-hour number below is per hour on the map.
   */
  sampleMs: number
  /** Monster id to kills. */
  killsPerHour: Record<number, number>
  /** Exp each member gained, net of what its deaths cost (the deaths of the sample's wipes included; it may be below 0). */
  expPerHour: Record<CharacterId, ExpPair>
  /**
   * Final review F3: exp each homunculus gained in the sample (0 or more), by its owner's id, per hour that it was
   * alive and out on the map with its owner standing: paid to it while it is so in the background (background/apply.ts).
   * An entry for every homunculus that was out in the sample; left out when none was (the record is then as before
   * it), and in saves from before it. A homunculus alive in the background with no entry has its rates measured again
   * at the next chunk.
   */
  homunculusExpPerHour?: Record<CharacterId, number>
  /**
   * Final review F3: for each key of `homunculusExpPerHour`, the sample's time on the map that homunculus was out and
   * its deaths in it. Owner 2026-12-11: one out from the start and alive at the sample's end is followed on until it
   * dies, at most `tuning.measureHomunculusLifeMs` more out (background/measure.ts), and that time and death are
   * counted too. One not followed adds its wear at the sample's end (the share of its max HP lost, `homunculusWear`).
   * They are pooled into `PartyBackground.homunculusEvidence`, from which it dies in the background.
   */
  homunculusSample?: Record<CharacterId, HomunculusEvidence>
  /**
   * Owner 2026-12-11 (offline rewards = online rewards): for each member whose mercenary was out in the sample (its
   * owner standing), the time on the map it was out and its deaths, by owner id. A mercenary out from the start and
   * alive at the sample's end is followed on until it dies, at most `tuning.measureHomunculusLifeMs` more out
   * (background/measure.ts). Pooled into `PartyBackground.mercenaryEvidence`, from which it dies in the background.
   * Left out when no mercenary was out, and in saves from before it.
   */
  mercenarySample?: Record<CharacterId, HomunculusEvidence>
  /** Carried items each member used (really taken out of what it carried in the sample): item id to amount. */
  usedPerHour: Record<CharacterId, Record<number, number>>
  /**
   * Zeny the fights themselves moved (skills that cost zeny, such as Mammonite): 0 or below. Zeny from loot comes
   * from the drops, which are rolled from the kills, through the auto-sell rules.
   */
  zenyPerHour: number
  /**
   * Repair after 0.3.0: items stolen, monster id to item id to amount (Steal, Gank). Each is the summed chance of every
   * try in the sample, so that a rare item is as rare as it is and not what a few minutes happened to give. Left out
   * when nothing was tried, and in saves of 0.3.0 and before, which stole nothing by rates (they skip this field).
   */
  stolenPerHour?: Record<number, Record<number, number>>
  /** Zeny stolen (Mug), above 0; apart from `zenyPerHour`, which 0.3.0 refuses above 0. Left out when none. */
  stolenZenyPerHour?: number
  /** Member deaths (wipes included), for the summary; their exp cost is already in `expPerHour`. */
  deathsPerHour: number
  /** Share of the sample's time on the map spent inside fights, 0 to 1. */
  fightShare: number
  /** Wipes in the sample (it runs through them, background/measure.ts) with no member out of a restock item. */
  wipes: number
  /**
   * Times in the sample a living member ran out of an item of its restock list (the fight it ran out in ended in a
   * town trip, or in a wipe), and how many of those ended in a wipe.
   */
  runOuts: number
  runOutWipes: number
  /** Game time the sample spent inside fights (`sampleMs × fightShare`, whole): the time its `wipes` are counted over. */
  fightMs: number
  /** Town trips to restock the sample made (not those after a wipe), per hour on the map; for the summary. */
  tripsPerHour: number
  /**
   * Set when a member was down as the sample began and stood up in it (at the sample's first rest, or in town): the
   * sample's time on the map until then. A member still down in the background stands up that long after the
   * measurement (background/apply.ts); null when nobody was down or nobody stood.
   */
  standsAfterMs: number | null
  /**
   * Time on the map of each whole bag of the sample (from a full bag to the run-out that ended it in a town trip or
   * a wipe), in the order they came. In the background each new bag lasts as long as one of these drawn at random,
   * scaled to the rates (`PartyBackground.bagScale`). Absent in saves from before it (read as none).
   */
  bagMs?: number[]
  /**
   * Review L7: time on the map of each bag of the sample cut short before it ran out, by a plain wipe (the town
   * filled it again) or by the sample's end: each lasted at least that long. The bag scale is drawn from the whole
   * and the cut bags together (background/chunk.ts `drawBagScale`), so that long bags, the ones most often cut short,
   * are not under-counted. Empty when the sample has no whole bag; absent in saves from before it (read as none).
   */
  cutBagMs?: number[]
  /** Item 307: set for a party measured in stretches; its wipes then come where its samples or its lives end. Absent otherwise. */
  stretch?: RateStretch
}

/**
 * Item 307 (review finding 2): what the rates of a party measured in stretches also say. Such a party has no sit rule
 * and uses its HP and SP up over hours, so its rates hold for a while only, and its members' HP and SP really change
 * while it is paid by them (background/apply.ts `payTo`).
 */
export type RateStretch = {
  /** Game time up to which the rates hold; the next stretch is measured then, from the HP and SP of that moment. */
  untilMs: number
  /** What each living member's HP and SP change by per hour (below 0: used up), level ups left out. */
  poolsPerHour: Record<CharacterId, { hp: number; sp: number }>
  /** The members who died in the sample, in a stretch that ends with it: they are down from `untilMs` on. */
  downs: CharacterId[]
  /** The sample ended in a wipe: the party wipes at `untilMs`. */
  wipe: boolean
  /** The members' statuses at the stretch's end (their times count from `untilMs`): the next one starts with them. */
  statuses: Record<CharacterId, Record<string, CombatantStatus>>
  /**
   * What the party was paid since it was last at full HP and SP, everybody standing (absent when it has not been so
   * since it is measured in stretches). When it is refilled (a wipe, a trip to town) this is one whole life of it.
   */
  life?: StretchLife
  /**
   * The whole lives seen so far. Once they fill `tuning.stretchLivesMs` on the map (one is enough when it lasts for
   * hours), the party is paid at their mean (background/apply.ts `lifeEnded`), so that a long time away costs the
   * samples of those lives only.
   */
  seen?: SeenLives
  /**
   * Set when the rates are the mean of whole lives. They hold like those of a sample of whole cycles. Each time the
   * party stands full a new life begins, `ms` long on the map, as long as one of `lives` drawn at random: its HP and SP go
   * down evenly by `lost` until `untilMs`, and it wipes there if that life ended in a wipe (`wipe`). Second review, finding
   * 1: the lives of a party that wears out are much of a length. Wipes drawn at any moment came close together three
   * times in a row far too often, and held the party in its town.
   */
  whole?: { ms: number; lives: SeenLife[]; lost: SeenLives['lost'] }
}

/** Item 307: how long one whole life of a party was on the map, and whether a wipe ended it (or a trip to town). */
export type SeenLife = { ms: number; wiped: boolean }

/** Item 307: whole lives of a party, with what it was paid in them and its members' HP and SP below full at their ends, summed up. */
export type SeenLives = { lives: SeenLife[]; sum: StretchLife; lost: Record<CharacterId, { hp: number; sp: number }> }

/** Item 307: sums over a party's life so far; the amounts are what its rates owed, fractions included. */
export type StretchLife = {
  onMapMs: number
  fightMs: number
  exp: Record<CharacterId, ExpPair>
  homunculusExp: Record<CharacterId, number>
  kills: Record<number, number>
  used: Record<CharacterId, Record<number, number>>
  zeny: number
  deaths: number
  /** What was stolen, as `PartyRates.stolenPerHour` and `stolenZenyPerHour`; left out when nothing was. */
  stolen?: Record<number, Record<number, number>>
  stolenZeny?: number
}

/**
 * One stretch of time paid out by rates. Everything owed is worked out from the start: by game time `t` the party
 * has been paid `trunc(carry + rate × (t − startMs) ÷ 1 h)` of each amount, so the result does not depend on how
 * often it was paid in between.
 */
export type RateChunk = {
  startMs: number
  /** When it ends: a level up, an item running out, a wipe, a re-measurement falling due, a member standing up, or one hour. */
  endMs: number
  /** Game time up to which it has been paid. */
  paidToMs: number
  /**
   * The wipe drawn for this chunk when it began (background/chunk.ts `drawWipe`), which is then its `endMs`; null
   * when none was drawn. Kept in the state, so the draw does not depend on how the time is cut into calls.
   */
  wipeAtMs: number | null
  /**
   * Final review F3: the homunculus death drawn for this chunk when it began (background/chunk.ts
   * `drawHomunculusDeath`), whose moment is then its `endMs`; left out when none was drawn.
   */
  homunculusDeath?: { ownerId: CharacterId; atMs: number }
  /**
   * Owner 2026-12-11: the mercenary death drawn for this chunk when it began (background/chunk.ts
   * `drawCompanionDeath`), whose moment is then its `endMs`; left out when none was drawn.
   */
  mercenaryDeath?: { ownerId: CharacterId; atMs: number }
}

/** The wipes of a party's samples since its rates were last thrown away by a command, pooled. */
export type WipeEvidence = {
  /** Game time its samples spent inside fights, added up. */
  sampledFightMs: number
  /** Wipes in them with nobody out of a restock item, added up (drawn per chunk, chunk.ts `drawWipe`). */
  wipes: number
  /** Run-outs of a restock item in them, and those that ended in a wipe (drawn at each run-out, apply.ts). */
  runOuts: number
  runOutWipes: number
  /**
   * Item 307: true when every sample in it was one of whole cycles, from full HP and SP to full again
   * (background/measure.ts). A version from before it samples 60 kills only, which hides wipes, and writes the four
   * fields above alone, so the mark is absent whenever such a version measured: the evidence and any rates with it
   * are then thrown away and measured again at the next chunk (background/apply.ts `startChunk`).
   */
  wholeCycles?: boolean
}

/** Final review F3: time on the map a homunculus was out (alive, its owner standing, whole ms) and its deaths in it (a number, 0 or more). */
export type HomunculusEvidence = { outMs: number; deaths: number }

/** The fractions not yet paid out (at the start of the open chunk, or now when none is open). */
export type RateCarry = {
  exp: Record<CharacterId, ExpPair>
  /** Final review F3: the homunculi's exp fractions, by owner id (left out when none, and in saves from before it). */
  homunculusExp?: Record<CharacterId, number>
  kills: Record<number, number>
  used: Record<CharacterId, Record<number, number>>
  zeny: number
  deaths: number
  /**
   * Items stolen up to the last closed chunk and not in the storage yet, monster id to item id to the amount expected
   * (fractions included): they come with the drops of the next chunk's end. Left out when there are none.
   */
  stolen?: Record<number, Record<number, number>>
}

export type PartyBackground = {
  rates: PartyRates | null
  /** A level up (or an item without a restock rule running out, or a member standing up) happened since the rates were measured. */
  stale: boolean
  carry: RateCarry
  chunk: RateChunk | null
  /** Whole kills paid whose drops are not rolled yet (they are rolled when the chunk ends): monster id to kills. */
  unrolledKills: Record<number, number>
  /**
   * Game time of the first measurement since the party went into the background or its rates were thrown away
   * (null until then): the reuse window of stale rates grows with the time since (background/chunk.ts
   * `reuseWindowMs`, `tuning.rateReuseGrowth`).
   */
  anchorMs: number | null
  /** The wipes of its samples, from which its chance of a wipe in the background is drawn (background/chunk.ts). */
  wipeEvidence: WipeEvidence
  /**
   * Final review F3: the homunculi's `PartyRates.homunculusSample`s pooled, by owner id, as `wipeEvidence` is (and
   * thrown away with it): each dies in the background at `deaths ÷ outMs` per ms it is out (background/chunk.ts),
   * drawn per chunk as wipes are, and stays down until its owner's next town service, as in a watched fight. Left out when no sample had a homunculus out, and in saves from before it.
   */
  homunculusEvidence?: Record<CharacterId, HomunculusEvidence>
  /**
   * Owner 2026-12-11: the mercenaries' `PartyRates.mercenarySample`s pooled by owner id, as `homunculusEvidence` is
   * (and thrown away with it): each dies in the background at `deaths ÷ outMs` per ms it is out, and then leaves as
   * one dying in a watched fight does (loyalty −1; with `autoRenew` a new one is hired at the next chunk start, the
   * fee paid). Left out when no sample had a mercenary out, and in saves from before it.
   */
  mercenaryEvidence?: Record<CharacterId, HomunculusEvidence>
  /** The party's own random seed for its samples, wipe draws and drop rolls, fixed when the record is made. */
  seed: number
  /** How many times its rates were measured (for tests and the time-away budget). */
  measures: number
  /**
   * The length of the bag being used now over the mean bag of the rates' sample (`PartyRates.bagMs`): the items are
   * used at `usedPerHour ÷ bagScale` until the bag is filled again. Drawn when the first chunk of a bag begins and
   * cleared when the bag is filled again in the background (a trip to town, a wipe); kept when the rates are dropped
   * or the party is watched for a while (review L7). Null (or absent, in saves from before it) when no bag is drawn,
   * which counts as 1.
   */
  bagScale?: number | null
  /**
   * Owner decision O3 (2026-11-30): the `fightShare` of the last rates thrown away (`withoutRates`) and the members
   * they were measured with (the keys of their `expPerHour`), so that a party whose rates a command just dropped
   * still loses a fight it is in when a member then leaves or it is sent away (account/party-admin.ts
   * `loseFightOnChange`); only those members were in that fight (a newcomer is not). Only read while the party has no
   * rates; absent until rates are first thrown away, and in saves from before it.
   */
  lastFight?: { share: number; members: CharacterId[] }
}

/**
 * What a party is doing. Every kind that ends by itself carries its end as a point in game time, so the game
 * plays out the same however time is sliced.
 */
export type PartyActivity =
  | { kind: 'idle' }
  /**
   * On the way along `route` (the maps still to pass when it set out, ending with where it is going), 2 minutes
   * a map; it is there at `arriveAtMs`. `to` says whether the end is its farming map or its town.
   */
  | { kind: 'travelling'; route: string[]; arriveAtMs: number; to: 'map' | 'town' }
  /** Looking for the next monster; the fight starts at `nextEncounterAtMs`. Null while a fight is on. */
  | { kind: 'fighting'; nextEncounterAtMs: number | null }
  /**
   * Sitting between two fights since `sinceMs`. The next regeneration tick is due at `nextTickAtMs`; both are
   * points in game time, so the rest plays out the same however time is sliced. The party stands when every
   * member is full.
   */
  | { kind: 'resting'; sinceMs: number; nextTickAtMs: number }
  /** In town, being served: at `doneAtMs` everyone is healed and restocked, then the party sets out again. */
  | { kind: 'restocking'; doneAtMs: number }
  /**
   * Waiting in town for the player. `restockFailed`: an item of a restock list could not be had at all; a later
   * `setRestock`, `buy` or `setPartyMap` lets the party try again. `wipes`: three wipes in a row (stage 4).
   */
  | { kind: 'held'; reason: 'wipes' | 'restockFailed' }

/** The timer of one fixed MVP spawn (stage 6 Task 3). All times are game time. */
export type BossTimer = {
  map: string
  mobId: number
  /** When the boss comes back; null while it is alive. */
  respawnAtMs: number | null
  /** When it was last killed; null when never. */
  lastKilledAtMs: number | null
  /** Who got the MVP award at the last kill; null when never killed or nobody got it. */
  lastMvp: CharacterId | null
  /** The player asked to be told when it comes back. */
  watched: boolean
}

/**
 * One fighter in a fight: a character, a monster, or (later) a pet, homunculus or mercenary. Damage rules take
 * two of these and only ask which kind it is where the reference does.
 *
 * All values are final for the fight: gear, job bonuses and (later) statuses are already in them.
 */
export type Combatant = {
  /** Reference's shared pre-renewal Storm Gust hit counter and NoOverlap unit tick windows. */
  stormGustHits?:number
  unitHitAt?:Record<number,number>
  /** The performer's last song, dance or ensemble, for Encore (skill.cpp:4347-4348). Absent: none yet. */
  lastDance?:{skillId:number;level:number}
  /** A monster killed under Rich Man Kim: its exp is raised by this percent (mob.cpp:3087-3088). */
  expBonusPercent?:number
  /** Monsters only: 1 once an item was stolen (or stealing gave up), 2 once zeny was (mob state steal_flag / steal_coin_flag). Absent: neither. */
  stolen?:number
  kind:'player' | 'monster' | 'pet' | 'homunculus' | 'mercenary'
  /** Player job for class-dependent combat effects; absent on older encounters and non-players. */
  job?: string
  /** A `CharacterId` for players; `m1`, `m2` … for monsters, unique inside the fight. */
  id: string
  /** Monster id for monsters; null for players. */
  mobId: number | null
  level: number
  hp: number
  sp: number
  maxHp: number
  maxSp: number
  stats: Stats
  hit: number
  flee: number
  /** Critical chance times 10, as the reference stores it (110 = 11%). 0 for fighters that cannot crit. */
  critical: number
  /** Perfect dodge times 10. 0 for fighters that have none. */
  perfectDodge: number
  /** Hard defence: a percentage taken off physical damage. */
  def: number
  /** Soft defence: the VIT part, subtracted after the percentage. */
  def2: number
  mdef: number
  mdef2: number
  /** Weapon damage range before base attack: for monsters `attackMin` to `attackMax`, for players 0 to weapon attack. */
  atkMin: number
  atkMax: number
  /** Status attack (from STR, DEX, LUK), added after the weapon roll. */
  baseAtk: number
  matkMin: number
  matkMax: number
  weapon: CombatantWeapon
  /** Second weapon of a dual wielder; null otherwise. */
  leftWeapon: CombatantWeapon | null
  /**
   * Attack of the worn ammunition. Bows and guns roll it on top of the weapon roll (battle.cpp:2577); it is not
   * part of `weapon.atk`. Left out (meaning 0) for fighters without ammunition.
   */
  arrowAtk?: number
  /** Defending element and its level (1 to 4). */
  element: Element
  elementLevel: number
  race: Race
  size: Size
  monsterClass: MonsterClass
  /** Time between two of its normal attacks. */
  attackDelayMs: number
  /** How long one attack animation takes; the damage lands at its end. */
  attackMotionMs: number
  /** Reach of its normal attack in cells. */
  attackRangeCells: number
  bonuses: BonusSet
  /**
   * Active statuses by name. The object is never changed in place: a change puts a new object here, which is how
   * the engine notices that the fighter's numbers must be worked out again.
   */
  statuses: Record<string, CombatantStatus>
  /** How many enemies are attacking it right now; drives the Flee and defence penalties. */
  attackersCount: number
  /**
   * Set for a player holding a bow or gun with no ammunition worn: it cannot make a normal attack at all
   * (battle.cpp:7163-7200), and the fight engine gives it no attacks. Left out for everyone else.
   */
  outOfAmmo?: true
  /**
   * Set for a player carrying 90% or more of its weight limit: it can neither attack nor use skills
   * (`pc_is90overweight`, pc.hpp). Left out for everyone else.
   */
  overweight?: true
  /**
   * Learned skill levels of a player (the character's own `skills` object), for the passive skills the damage
   * rules read: masteries, Double Attack, Divine Protection. Left out for everyone else.
   */
  skills?: Readonly<Record<number, number>>
  /** The skill being cast; it lands when the fighter's entry in `Encounter.next` comes up. Left out when not casting. */
  casting?: PendingCast
  /** Skill id to the game time from which that skill can be used again (its cooldown). Left out when none runs. */
  cooldowns?: Record<number, number>
  /** Game time from which the next normal attack is allowed; a skill may come sooner. Left out before the first action. */
  attackReadyAtMs?: number
  /** Global skill-only delay from an automatic spell; normal attacks can continue. */
  skillReadyAtMs?:number
  /** Pending companion skill-only delay; consumed after the pipeline schedules its normal attack. */
  companionSkillDelayUntilMs?: number
  soulChanged?:boolean
  /** Spirit spheres held for Monk skills. Absent on older saves means zero. */
  spheres?: number
  /** End times of the timed spirit spheres, soonest first (`skills/spheres.ts`); left out when none is timed. */
  sphereEndsAtMs?: number[]
  /**
   * How far away the fighter starts a fight, in cells: the longer of its attack reach and the reach of the attack
   * skills in its rule list. A melee monster needs time to walk up to it. Left out: `attackRangeCells`.
   */
  engageRangeCells?: number
  /**
   * Monsters only (stage 4 Task 2, `fight/monster-target.ts`): the player fighter it goes for; null when it has
   * none (it lost its target and waits to be attacked). Left out in a fight begun before stage 4: then it goes for
   * the first living player, the old rule.
   */
  targetId?: string | null
  /** Monsters only: the character that provoked it (`forceTarget`); it keeps that target until it dies. */
  provokedBy?: string
  /**
   * Monsters only: where its walk to its target began, when that is not the fight's `engageCells` from the start of
   * the fight - it goes for a member with another reach, or it turned to a new target. It started `cells` away at
   * game time `fromMs`.
   */
  approach?: { fromMs: number; cells: number }
  /**
   * Monsters only (stage 4 Task 3, `fight/joiners.ts`): a monster that joined a fight under way is still on its way
   * until this game time. Before it, it takes no action, is not attacked and counts for nobody. Left out for
   * monsters that are there.
   */
  arrivesAtMs?: number
  /** Monsters only: skill line index to the game time it may be tried again (`skilldelay`). Absent: none waits. */
  skillDelays?: Record<number, number>
  /** Monsters only: game time of its last skill check (`last_skillcheck`). Absent: none yet. */
  skillCheckAtMs?: number
  /** Monsters only: the fighter id of the monster that summoned it as a slave. Absent: no master. */
  masterId?: string
  /** Monsters only: the last skill it used (`ud.skill_id`, for the after-skill lines). Absent: none yet. */
  lastSkillId?: number
}

/** A skill between the start of its cast and the moment it takes effect. */
export type PendingCast = {
  skillId: number
  level: number
  /** Combatant id the skill is aimed at (the caster's own id for a skill on itself). */
  targetId: string
  startedAtMs: number
  /** Hard DEF lost while this cast is in progress (status.cpp:9094). */
  defenseReduction?: number
  /** Present for Free Cast's independent attack/cast scheduling. */
  endsAtMs?:number
  selectedSkillId?:number
  /** A monster's cast: whether a hit breaks it, from its skill line. Absent: the skill's own rule. */
  interruptible?: boolean
  /** A monster's cast: the index of the skill line it came from, for the line delays. */
  line?: number
}

export type CombatantWeapon = {
  atk: number
  /** 1 to 4; 0 for bare hands. */
  level: number
  type: WeaponType
  /** Attacking element. */
  element: Element
  /** Refine level of the weapon, for refine damage. */
  refine: number
}

/** One timed status on a fighter or a character. What it does is the status handler's business (`src/statuses/`). */
export type CombatantStatus = {
  /** Game time at which it runs out. */
  endsAtMs: number
  /** Level of the skill that gave it. */
  level: number
  /** For a status that ends after a number of hits taken (Endure): hits left. Left out for the others. */
  hitsLeft?: number
  /** Source combatant, if the status has one. Legacy buffs omit the new stage-5 fields. */
  sourceId?: string | null
  /** Reference val1..val4 and any explicitly documented handler state; plain integer JSON only. */
  vals?: number[]
  /** Next periodic status event, or null for a status with no ticks. */
  nextTickAtMs?: number | null
}

/** A fight in progress, as plain data. Stage 2 Task 9 owns the rules that move it forward. */
export type Encounter = {
  /** Stage-5 ground effects. Absent on older saves means no zones. */
  zones?: Zone[]
  zoneSerial?: number
  /** Skills whose handlers failed in this encounter; older saves have none. */
  disabledSkills?: number[]
  /** Game time (`GameState.clockMs` scale) at which the fight began. */
  startedAtMs: number
  /** Game time the fight has been worked out to: when its latest action happened, or the start if none has. */
  nowMs: number
  players: Combatant[]
  monsters: Combatant[]
  /**
   * Combatant id to the game time of its next action: for a normal attack the moment the blow lands, for a
   * fighter that is casting the moment the skill takes effect. A fighter with no entry takes no actions (the
   * dead, monsters that never attack or never reach their target, an archer without arrows).
   */
  next: Record<string, number>
  /**
   * Cells between the players and the monsters when the fight began, for a fight that starts at a distance (the
   * reach of a bow or a spell); a monster that walks closes it at its walk speed. Left out for a fight at close
   * quarters, and removed when the players walk in themselves.
   */
  engageCells?: number
  /** `damageBy[monsterId][characterId]`: damage that character dealt to that monster. */
  damageBy: Record<string, Record<CharacterId, number>>
  /** `tankedBy[monsterId][characterId]`: damage that monster dealt to that character. */
  tankedBy: Record<string, Record<CharacterId, number>>
  /**
   * `livingAtKill[monsterId]`: the player fighters alive at the moment that monster died, who share its exp
   * (stage 4 Task 2). An entry also means that kill has been paid (exp and loot are given at the kill). Left out for
   * monsters still alive; a dead monster without an entry is a kill from an older save, paid when the fight is won.
   */
  livingAtKill?: Record<string, CharacterId[]>
  /**
   * Stage 4 Task 3 (`fight/joiners.ts`): the next roll for aggressive monsters wandering in, at game time `atMs`,
   * with the map they come from. It is part of the fight's own schedule, so it falls at the same moment however
   * time is sliced. Left out on maps with no aggressive kind (and in fights saved before stage 4 Task 3).
   */
  joinCheck?: { atMs: number; map: string }
  /**
   * Stage 6 Task 3 (`bosses/hunt.ts`): set on the fight of a boss hunt, with the boss spawn's key and the boss's
   * fighter id. Its kill gives the MVP award and starts the timer. Left out on every other fight.
   */
  boss?: { key: string; monsterId: string }
}

/** Why a rule refused something. Rules return this instead of throwing. */
export type RuleError = {
  kind: string
  message: string
}
