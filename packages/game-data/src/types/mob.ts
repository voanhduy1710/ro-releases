import type { Element, MonsterClass, Race, Size, Stats } from './common.ts'

export type MobDrop = {
  itemId: number
  /** Chance out of 10,000 (1 = 0.01%). */
  rate: number
  /** True when the Steal skill cannot take this drop. */
  stealProtected: boolean
}

/** How a monster picks fights and targets. From its AI type plus per-monster overrides. */
export type MobBehavior = {
  canMove: boolean
  /** Uses normal attacks. Monsters without it (plants, eggs) only ever use skills. */
  canAttack: boolean
  /** Attacks players on sight. */
  aggressive: boolean
  /** Joins a fight when a monster of its own kind is being fought. */
  assist: boolean
  /** Picks up items from the ground when idle. */
  looter: boolean
  /** Has separate skill sets ("angry" / "follow") for before it was hit the first time. */
  angry: boolean
  /** Goes after whoever starts casting on it while it is idle. */
  castSensorIdle: boolean
  /** Switches to whoever starts casting on it while it is chasing. */
  castSensorChase: boolean
  /** While chasing, switches to a player who comes within attack range. */
  changeChase: boolean
  /** Switches target when hit by a normal attack while attacking someone else. */
  changeTargetMelee: boolean
  /** Switches target when hit by anything while chasing. */
  changeTargetChase: boolean
  /** Only aggressive towards players at least five levels below it. */
  targetWeak: boolean
  /** Picks a new random target in range for every normal attack. */
  randomTarget: boolean
  /** Never casts skills. */
  noCast: boolean
}

/** Things that do little or nothing to this monster. */
export type MobImmunities = {
  /** Takes 1 damage from melee physical attacks. */
  melee: boolean
  /** Takes 1 damage from ranged physical attacks. */
  ranged: boolean
  /** Takes 1 damage from magic. */
  magic: boolean
  /** Takes 1 damage from misc attacks (traps, falcon). */
  misc: boolean
  knockback: boolean
  statusEffects: boolean
  /** Skills do not affect it at all. */
  skills: boolean
}

export type Mob = {
  id: number
  /** Internal name; also the base name of the sprite. Upper case, unique. */
  aegisName: string
  name: string
  level: number
  hp: number
  sp: number
  baseExp: number
  jobExp: number
  /** Extra base exp for the character who gets the MVP award. */
  mvpExp: number
  /** Pre-Renewal attack range: each hit rolls between min and max. */
  attackMin: number
  attackMax: number
  defense: number
  magicDefense: number
  stats: Stats
  /** Reach of normal attacks, in cells. */
  attackRange: number
  /** Reach of skills, in cells. */
  skillRange: number
  /** How far it follows a target, in cells. */
  chaseRange: number
  size: Size
  race: Race
  /** Extra groups that some items single out, for example `Goblin`, `Orc`, `Golem`. */
  raceGroups: string[]
  element: Element
  /** 1 to 4; picks the level of the element table. */
  elementLevel: number
  /** Milliseconds to walk one cell (lower is faster). */
  walkSpeed: number
  /** Milliseconds between two normal attacks. Never below `attackMotion`. */
  attackDelay: number
  /** Milliseconds the attack animation takes. */
  attackMotion: number
  /** Milliseconds it is stopped after being hit. */
  damageMotion: number
  /** Percent of incoming damage it takes (100 = normal). */
  damageTaken: number
  class: MonsterClass
  /** True for MVP bosses: MVP exp and MVP drops apply, and it resists instant-death effects. */
  isMvp: boolean
  /** Sees hidden and cloaked characters. */
  detector: boolean
  /** Drop rates are not changed by any rate setting or item bonus. */
  fixedDrops: boolean
  behavior: MobBehavior
  immunities: MobImmunities
  drops: MobDrop[]
  /** Given to the MVP only; each is rolled on its own. */
  mvpDrops: MobDrop[]
}

/** What the monster is doing when a skill line may fire. */
export type MobSkillState =
  /** Any state except dead. */
  | 'any'
  | 'idle'
  | 'walk'
  | 'loot'
  | 'dead'
  /** Attacking after it was hit. */
  | 'attack'
  /** Attacking before it was ever hit (monsters with the `angry` behaviour). */
  | 'angry'
  /** Chasing after it was hit. */
  | 'chase'
  /** Chasing before it was ever hit (monsters with the `angry` behaviour). */
  | 'follow'
  /** attack, angry, chase or follow. */
  | 'anyTarget'

export type MobSkillTarget =
  | { kind: 'target' }
  | { kind: 'self' }
  /** Another monster nearby. */
  | { kind: 'friend' }
  | { kind: 'master' }
  /** Any enemy within the skill's range. */
  | { kind: 'randomEnemy' }
  /** Ground skills: a random cell within `radius` cells of the monster itself or of its target. */
  | { kind: 'area'; around: 'self' | 'target'; radius: number }

/** Status effects that mob skill conditions can test. */
export type MobSkillStatus =
  | 'anyBad'
  | 'stone'
  | 'freeze'
  | 'stun'
  | 'sleep'
  | 'poison'
  | 'curse'
  | 'silence'
  | 'confusion'
  | 'blind'
  | 'hiding'
  | 'sight'

export type MobSkillCondition =
  | { kind: 'always' }
  | { kind: 'onSpawn' }
  /** Own HP is below `percent` of maximum. */
  | { kind: 'hpBelow'; percent: number }
  /** Own HP is between the two percentages, inclusive. */
  | { kind: 'hpBetween'; minPercent: number; maxPercent: number }
  | { kind: 'friendHpBelow'; percent: number }
  | { kind: 'friendHpBetween'; minPercent: number; maxPercent: number }
  | { kind: 'masterHpBelow'; percent: number }
  | { kind: 'hasStatus'; status: MobSkillStatus }
  | { kind: 'lacksStatus'; status: MobSkillStatus }
  | { kind: 'friendHasStatus'; status: MobSkillStatus }
  | { kind: 'friendLacksStatus'; status: MobSkillStatus }
  /** More than `count` players are attacking it. */
  | { kind: 'attackersMoreThan'; count: number }
  /** `count` or more players are attacking it. */
  | { kind: 'attackersAtLeast'; count: number }
  /** It has fewer than `count` living slaves. */
  | { kind: 'slavesFewerThan'; count: number }
  /** It has `count` or fewer living slaves. */
  | { kind: 'slavesAtMost'; count: number }
  /** More than `count` other monsters are near it. */
  | { kind: 'mobsNearbyMoreThan'; count: number }
  | { kind: 'meleeAttacked' }
  | { kind: 'rangedAttacked' }
  /** Hit by a ground-targeted skill. */
  | { kind: 'groundAttacked' }
  /** A player in range started casting on it. */
  | { kind: 'castTargeted' }
  /** Attacked by someone it cannot reach or fight back. */
  | { kind: 'rudeAttacked' }
  | { kind: 'masterAttacked' }
  /** The given skill was used on it; `skillId` null means any skill. */
  | { kind: 'skillUsedOnIt'; skillId: number | null }
  /** It has just cast the given skill; `skillId` null means any skill. */
  | { kind: 'afterOwnSkill'; skillId: number | null }
  /** A single hit dealt more than `damage`. */
  | { kind: 'damagedMoreThan'; damage: number }
  /** Summoned helper (alchemist's plants and spheres) that is wounded. */
  | { kind: 'alchemist' }
  /** While it is moving through its random-move skill. */
  | { kind: 'trickCasting' }

export type MobSkill = {
  skillId: number
  level: number
  state: MobSkillState
  /** Chance out of 10,000 each time the condition holds. */
  rate: number
  /** Cast time in milliseconds. */
  castTime: number
  /** Milliseconds before the monster may try this line again. */
  delay: number
  /** True when damage can interrupt the cast. */
  interruptible: boolean
  target: MobSkillTarget
  condition: MobSkillCondition
  /**
   * The five free parameters of the line. Their meaning depends on the skill: the monster ids to summon or change
   * into, an emotion number, a mode change. Empty when the line sets none.
   */
  params: number[]
}

/** Skill lines of one monster, in the reference's order (the server tries them in turn). */
export type MobSkillSet = {
  mobId: number
  skills: MobSkill[]
}
