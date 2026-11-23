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
import type { Zone } from '../skills/zones.ts'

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
   * The skill Plagiarism copied last (skill.cpp:2534-2600), usable up to the Plagiarism level. Absent or null:
   * nothing copied. Optional, so saves written before stage 5 stay valid (`normalizeCopiedSkills` tidies it).
   */
  copiedSkill?: { skillId: number; level: number } | null
  /**
   * A job change under way (`startJobChange`, `rebirth`): the character becomes `toJob` when the game clock reaches
   * `readyAtMs`, also during offline catch-up. Absent or null: none. Optional, so older saves stay valid.
   */
  jobChange?: { toJob: string; readyAtMs: number } | null
  /**
   * After Rebirth, the transcendent job the old 2nd job leads to (RO's ADVJOB, npc/jobs/valkyrie.txt:148-150);
   * it fixes the High 1st job and the transcendent job on offer. Absent or null: not reborn.
   */
  advancedJob?: string | null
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
  when: RuleCondition
  then: RuleAction
}

/** Percentages are of the character's own maximum, 0 to 100. */
export type RuleCondition =
  | { kind: 'always' }
  | { kind: 'selfHpBelow'; percent: number }
  | { kind: 'selfSpBelow'; percent: number }
  | { kind: 'selfSpAtLeast'; percent: number }
  /** Living monsters in the fight. */
  | { kind: 'monstersAtLeast'; count: number }
  /** The character is not under this status (a name from `statuses.json`, such as `Blessing`). */
  | { kind: 'selfLacksStatus'; status: string }

export type RuleAction =
  /**
   * Use a learned skill at `level` (its learned level or lower). `target` is whom to aim it at; left out, attack
   * skills go at the enemy and everything else at the character itself. Naming `enemy` for Heal uses it against
   * Undead.
   */
  | { kind: 'skill'; skillId: number; level: number; target?: 'self' | 'enemy';selectedSkillId?:number }
  /** Use one carried item. */
  | { kind: 'item'; itemId: number }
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
  /** Wipes in a row; 3 puts the party on hold (stage 4 counts them). */
  wipeStreak: number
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
}

/** Why a rule refused something. Rules return this instead of throwing. */
export type RuleError = {
  kind: string
  message: string
}
