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
  /** Key: `${map}:${mobId}`. Empty until stage 6 defines boss timers. */
  bosses: Record<string, BossTimer>
}

export type Settings = {
  /** Percent of normal experience; 100 is the real game rate. */
  expRate: number
  /** Percent of normal drop chance; 100 is the real game rate. */
  dropRate: number
  /** Allows the debug commands (set level, give item). */
  debug: boolean
}

export type Account = {
  /** One purse for every character. */
  zeny: number
  /** Character slots owned: 12 at the start, up to 30. */
  slots: number
  storage: Storage
  /** Item ids of arrow types that were crafted once and are now unlimited. */
  unlockedArrows: number[]
  autoSellRules: AutoSellRule[]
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
}

export type Character = {
  id: CharacterId
  name: string
  gender: 'Male' | 'Female'
  hair: { style: number; color: number }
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
  hp: number
  sp: number
  buildPlan: BuildPlan
  skillRules: SkillRule[]
  restock: RestockRule[]
  partyId: PartyId | null
}

/** A place on the character. Unlike `EquipSlot`, the two accessory places are told apart. */
export type WornSlot = Exclude<EquipSlot, 'accessory'> | 'accessoryLeft' | 'accessoryRight'

/** Order in which points gained on level up are spent automatically. Fields are fixed in stage 4. */
export type BuildPlan = {
  stats: { stat: Stat; upTo: number }[]
  skills: { skillId: number; upTo: number }[]
}

/** One line of a character's "when to do what" list. Fields are fixed in stage 3. */
export type SkillRule = {
  id: string
}

/** Carry this many of an item; top up in town. */
export type RestockRule = {
  itemId: number
  amount: number
}

export type Party = {
  id: PartyId
  name: string
  /** 1 to 12 characters. */
  members: CharacterId[]
  /** Map being farmed; null when the party has nowhere to go. */
  targetMap: string | null
  /** Town the party returns to. */
  town: string
  activity: PartyActivity
  /** The fight in progress; null between fights. */
  encounter: Encounter | null
  /** Wipes in a row; 3 puts the party on hold (stage 4). */
  wipeStreak: number
}

/** What a party is doing. Later stages add kinds (travelling, resting, restocking, held). */
export type PartyActivity =
  | { kind: 'idle' }
  /** Looking for the next monster; the fight starts at `nextEncounterAtMs`. Null while a fight is on. */
  | { kind: 'fighting'; nextEncounterAtMs: number | null }

/** Fields are fixed in stage 6. */
export type BossTimer = {
  respawnAtMs: number
}

/**
 * One fighter in a fight: a character, a monster, or (later) a pet, homunculus or mercenary. Damage rules take
 * two of these and only ask which kind it is where the reference does.
 *
 * All values are final for the fight: gear, job bonuses and (later) statuses are already in them.
 */
export type Combatant = {
  kind: 'player' | 'monster' | 'pet' | 'homunculus' | 'mercenary'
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
  /** Active statuses by name. Empty until stage 3 adds the first ones. */
  statuses: Record<string, CombatantStatus>
  /** How many enemies are attacking it right now; drives the Flee and defence penalties. */
  attackersCount: number
  /**
   * Set for a player holding a bow or gun with no ammunition worn: it cannot make a normal attack at all
   * (battle.cpp:7163-7200), and the fight engine gives it no attacks. Left out for everyone else.
   */
  outOfAmmo?: true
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

/** Fields are fixed in stage 3. */
export type CombatantStatus = {
  endsAtMs: number
}

/** A fight in progress, as plain data. Stage 2 Task 9 owns the rules that move it forward. */
export type Encounter = {
  /** Game time (`GameState.clockMs` scale) at which the fight began. */
  startedAtMs: number
  /** Game time the fight has been worked out to: when its latest action happened, or the start if none has. */
  nowMs: number
  players: Combatant[]
  monsters: Combatant[]
  /**
   * Combatant id to the game time of its next action, which for a normal attack is the moment the blow lands.
   * A fighter with no entry takes no actions (the dead, monsters that never attack, an archer without arrows).
   */
  next: Record<string, number>
  /** `damageBy[monsterId][characterId]`: damage that character dealt to that monster. */
  damageBy: Record<string, Record<CharacterId, number>>
  /** `tankedBy[monsterId][characterId]`: damage that monster dealt to that character. */
  tankedBy: Record<string, Record<CharacterId, number>>
}

/** Why a rule refused something. Rules return this instead of throwing. */
export type RuleError = {
  kind: string
  message: string
}
