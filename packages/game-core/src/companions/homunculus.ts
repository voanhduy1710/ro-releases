import type { Homunculus as HomunculusRow, Stat } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import { characterOf, refuse, ruleRefusal, unknownCharacter } from '../engine/command-kit.ts'
import type { CommandResult } from '../engine/command-types.ts'
import { changeStack, openDraft, putCharacter } from '../engine/draft.ts'
import { createRng } from '../rng.ts'
import type { Rng } from '../rng.ts'
import type { Character, GameState } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import type { CompanionCommand } from './command-types.ts'
import { homunculusOf } from './fields.ts'
import { withHomunculusUnlocks } from './homunculus-unlocks.ts'
import { foodAvailable, takeFood } from './supplies.ts'
import type { Homunculus, UpkeepStopReason } from './types.ts'
import { dueTime, stopUpkeep, ticksUpTo } from './upkeep-kit.ts'
import type { UpkeepActor, UpkeepRun } from './upkeep-kit.ts'

/**
 * The homunculus (stage 6 Task 5), without fights and skills: making one, its growth on level up, evolution, and
 * its hunger and intimacy on game time (`upkeep`). Intimacy is kept times 100 and stats times 10, as the reference.
 */

/** The Embryo (`Germination_Breed`) Call Homunculus uses up to make a homunculus (db/pre-re/skill_db.yml:6653-6654). */
export const EMBRYO_ITEM_ID = 7142
/** Stone of Sage (`Stone_Of_Intelligence_`, script `homevolution;`, db/pre-re/item_db_usable.yml:2840-2841). */
export const STONE_OF_SAGE_ITEM_ID = 12040
// ref: conf/battle/homunc.conf `homunculus_max_level: 99`
export const HOMUNCULUS_MAX_LEVEL = 99
// ref: conf/battle/homunc.conf `homunculus_evo_intimacy_need: 91100`
export const EVOLUTION_INTIMACY = 91_100
// ref: conf/battle/homunc.conf `homunculus_evo_intimacy_reset: 1000`
export const EVOLUTION_INTIMACY_RESET = 1_000
// ref: src/map/homunculus.cpp:761-764 (intimacy at most 100,000)
const INTIMACY_MAX = 100_000
/** Lowest intimacy here: 1.00. The reference deletes the homunculus at 0 (homunculus.cpp:961-962); `tuning.companionsCanLeave`. */
export const HOMUNCULUS_INTIMACY_MIN = 100
// ref: conf/battle/homunc.conf `homunculus_starving_rate: 10`, `homunculus_starving_delay: 20000`
const STARVING_RATE = 10
const STARVING_DELAY_MS = 20_000
// ref: conf/battle/homunc.conf `homunculus_friendly_rate: 100`
const FRIENDLY_RATE = 100

/** Order of the level-up rolls (homunculus.cpp:526-533): HP, SP, STR, AGI, VIT, DEX, INT, LUK. */
const GROWTH_ORDER: readonly ('hp' | 'sp' | Stat)[] = ['hp', 'sp', 'str', 'agi', 'vit', 'dex', 'int', 'luk']
/** Order of the evolution rolls (homunculus.cpp:619-626): HP, SP, STR, AGI, VIT, INT, DEX, LUK. */
const EVOLUTION_ORDER: readonly ('hp' | 'sp' | Stat)[] = ['hp', 'sp', 'str', 'agi', 'vit', 'int', 'dex', 'luk']

/** Bioethics (`AM_BIOETHICS`) and Call Homunculus (`AM_CALLHOMUN`) in skills.json. */
const AM_BIOETHICS = 238
const AM_CALLHOMUN = 243

/** Homunculus passive skills read by the rules (skills.json ids, `HM_SKILLBASE` 8001 on). */
export const HLIF_BRAIN = 8003
export const HAMI_SKIN = 8007
export const HVAN_INSTRUCT = 8015
/** Instruction Change's INT and STR by level (status.cpp:5110-5115). */
export const INSTRUCT_INT: readonly number[] = [1, 2, 2, 4, 5]
export const INSTRUCT_STR: readonly number[] = [1, 1, 3, 4, 4]

/**
 * The homunculus's HP and SP maximums with its passive skills (status.cpp:5117-5121): Adamantium Skin adds
 * 2 x level % of max HP and Brain Surgery level % of max SP, each cut to a whole number. The record keeps the grown
 * maximums (`maxHp`, `maxSp`), as `hom.max_hp`; its HP and SP may go up to these.
 */
export function homunculusMaxPools(h: Homunculus): { maxHp: number; maxSp: number } {
  const skin = h.skills[HAMI_SKIN] ?? 0
  const brain = h.skills[HLIF_BRAIN] ?? 0
  return {
    maxHp: h.maxHp + Math.trunc((skin * 2 * h.maxHp) / 100),
    maxSp: h.maxSp + Math.trunc((brain * h.maxSp) / 100)
  }
}

/** The data row of a homunculus's kind. */
export function homunculusRow(data: GameData, kind: string): HomunculusRow | undefined {
  return data.homunculus.kinds.find((row) => row.class === kind)
}

/**
 * Whether the character may make a homunculus: an Alchemist or Creator who knows Bioethics and Call Homunculus
 * (Call Homunculus needs Bioethics in the skill tree; the plan asks both).
 */
export function canCreateHomunculus(character: Character): boolean {
  if (character.job !== 'Alchemist' && character.job !== 'Creator') return false
  return (character.skills[AM_BIOETHICS] ?? 0) > 0 && (character.skills[AM_CALLHOMUN] ?? 0) > 0
}

/**
 * A new homunculus of `row`'s kind (`hom_create_request`, homunculus.cpp:1242-1276): level 1, hunger 32, intimacy
 * 21.00, the kind's base HP, SP and stats (stats times 10). HP and SP start full (builder's call: the reference
 * writes HP 10 at creation, homunculus.cpp:1262, which matters only in fights that are not built yet).
 */
export function newHomunculus(row: HomunculusRow, atMs: number): Homunculus {
  const s = row.stats
  return {
    kind: row.class,
    name: row.name,
    level: 1,
    exp: 0,
    hp: s.hp.base,
    sp: s.sp.base,
    // ref: src/map/homunculus.cpp:1266-1267
    maxHp: s.hp.base,
    maxSp: s.sp.base,
    // ref: src/map/homunculus.cpp:1268-1273
    stats: { str: s.str.base * 10, agi: s.agi.base * 10, vit: s.vit.base * 10, int: s.int.base * 10, dex: s.dex.base * 10, luk: s.luk.base * 10 },
    // ref: src/map/homunculus.cpp:1259
    intimacy: 2100,
    // ref: src/map/homunculus.cpp:1258
    hunger: 32,
    skills: {},
    skillPoints: 0,
    evolved: false,
    alive: true,
    nextHungerAtMs: atMs + Math.max(row.hungryDelay, 1),
    upkeepStopped: null
  }
}

/**
 * One level more (`hom_levelup`, homunculus.cpp:483-551): a skill point every 3rd level, and per stat a roll
 * between the kind's growth minimum and maximum, the stats' rolls in tenths with the tenths dropped ("Aegis
 * discards the decimals", :535-541), HP and SP in whole points. Exp is not looked at or taken (exp comes from
 * fights, not built yet). At level 99 nothing changes.
 */
export function levelUpHomunculus(h: Homunculus, data: GameData, rng: Rng): Homunculus {
  const row = homunculusRow(data, h.kind)
  // ref: src/map/homunculus.cpp:507-510, conf/battle/homunc.conf `homunculus_max_level: 99`
  if (row === undefined || h.level >= HOMUNCULUS_MAX_LEVEL) return h
  const level = h.level + 1
  const growth: Record<string, number> = {}
  // ref: src/map/homunculus.cpp:526-533 (`rnd_value(min, max)`, in this order)
  for (const stat of GROWTH_ORDER) growth[stat] = rng.int(row.stats[stat].growthMin, row.stats[stat].growthMax)
  const whole = (n: number): number => n - (n % 10)
  const g = (stat: 'hp' | 'sp' | Stat): number => growth[stat] ?? 0
  return withHomunculusUnlocks({
    ...h,
    level,
    // ref: src/map/homunculus.cpp:515-516
    skillPoints: h.skillPoints + (level % 3 === 0 ? 1 : 0),
    // ref: src/map/homunculus.cpp:543-550
    maxHp: h.maxHp + g('hp'),
    maxSp: h.maxSp + g('sp'),
    stats: {
      str: h.stats.str + whole(g('str')),
      agi: h.stats.agi + whole(g('agi')),
      vit: h.stats.vit + whole(g('vit')),
      int: h.stats.int + whole(g('int')),
      dex: h.stats.dex + whole(g('dex')),
      luk: h.stats.luk + whole(g('luk'))
    }
  }, data)
}

/** Raises intimacy (`hom_increase_intimacy`, homunculus.cpp:755-766). */
function increaseIntimacy(intimacy: number, value: number): number {
  const v = FRIENDLY_RATE !== 100 ? Math.trunc((value * FRIENDLY_RATE) / 100) : value
  return Math.min(intimacy + v, INTIMACY_MAX)
}

/** Lowers intimacy (`hom_decrease_intimacy`, homunculus.cpp:774-783), never below 1.00 here. */
function decreaseIntimacy(intimacy: number, value: number): number {
  return Math.max(intimacy - value, Math.min(intimacy, HOMUNCULUS_INTIMACY_MIN))
}

/** Intimacy after a feeding at `hunger` (`hom_food`, homunculus.cpp:890-905). */
export function feedHomunculusIntimacy(intimacy: number, hunger: number): number {
  if (hunger >= 91) return decreaseIntimacy(intimacy, 50)
  if (hunger >= 76) return decreaseIntimacy(intimacy, 5)
  if (hunger >= 26) return increaseIntimacy(intimacy, 75)
  if (hunger >= 11) return increaseIntimacy(intimacy, 100)
  return increaseIntimacy(intimacy, 50)
}

/** Milliseconds to the tick after one that left `hunger` (homunculus.cpp:969). */
function hungerDelayAfter(hunger: number, row: HomunculusRow): number {
  return Math.max(hunger <= STARVING_RATE ? STARVING_DELAY_MS : row.hungryDelay, 1)
}

/**
 * The hunger ticks of the character's homunculus while it is alive, for `upkeep`. A tick (`hom_hungry`,
 * homunculus.cpp:928-972): hunger falls by 1; the engine feeds at `tuning.homunculusFeedAtHunger` or less; below 0
 * it is 0 and intimacy falls by 1.00; the next tick is in 20 s at hunger 10 or less, else in the kind's delay
 * (60 s). The owner's HP is not read: the engine feeds, not the owner.
 */
export function homunculusActor(characterId: string): UpkeepActor {
  return {
    dueAt: (run) => {
      const character = run.draft.state.characters[characterId]
      const h = character === undefined ? null : homunculusOf(character)
      return h === null || !h.alive ? Infinity : dueTime(h.nextHungerAtMs)
    },
    step: (run, t) => homunculusTick(run, characterId, t)
  }
}

/** Ticks from the next one that only lower hunger, staying above the feeding point and the starving rate. */
function plainTicks(h: Homunculus): number {
  return Math.max(h.hunger - Math.max(tuning.homunculusFeedAtHunger, STARVING_RATE) - 1, 0)
}

/**
 * For `advanceAcrossUpkeep`: the game time of the homunculus's next tick that is not a plain one (a feeding or a
 * try at one reads the shared food); Infinity when there is none.
 */
export function homunculusExchangeAt(h: Homunculus, data: GameData): number {
  const t = h.alive ? dueTime(h.nextHungerAtMs) : Infinity
  const row = homunculusRow(data, h.kind)
  if (row === undefined || t === Infinity) return t
  return t + plainTicks(h) * Math.max(row.hungryDelay, 1)
}

function homunculusTick(run: UpkeepRun, characterId: string, t: number): void {
  const { draft, data, toMs } = run
  let owner = draft.state.characters[characterId]
  const stored = owner === undefined ? null : homunculusOf(owner)
  if (owner === undefined || stored === null) return
  const h = withHomunculusUnlocks(stored, data)
  const row = homunculusRow(data, h.kind)
  if (row === undefined) {
    // A kind gone from the data never gets hungry; it is put to rest so its ticks stop.
    putCharacter(draft, { ...owner, homunculus: { ...h, alive: false } })
    return
  }
  const delay = Math.max(row.hungryDelay, 1)
  const put = (changed: Homunculus): void => putCharacter(draft, { ...(owner as Character), homunculus: withHomunculusUnlocks(changed, data) })
  let stopped: UpkeepStopReason | null = h.upkeepStopped
  const feedAt = tuning.homunculusFeedAtHunger
  // Ticks that only lower hunger, staying above the feeding point and the starving rate, are counted at once.
  const plain = plainTicks(h)
  if (plain > 0) {
    const n = Math.min(plain, ticksUpTo(t, toMs, delay))
    put({ ...h, hunger: h.hunger - n, nextHungerAtMs: t + n * delay, upkeepStopped: stopped })
    return
  }
  if (h.hunger === 0 && stopped === 'noFood' && foodAvailable(draft, owner, row.foodItemId) === 0) {
    // Starving with no food anywhere: every 20 s the same loss, counted at once (food cannot appear inside one call).
    const n = ticksUpTo(t, toMs, STARVING_DELAY_MS)
    put({ ...h, intimacy: decreaseIntimacy(h.intimacy, n * 100), nextHungerAtMs: t + n * STARVING_DELAY_MS })
    return
  }

  let { hunger, intimacy } = h
  // ref: src/map/homunculus.cpp:946
  hunger -= 1
  // ref: src/map/homunculus.cpp:955-957 (autofeed, at `tuning.homunculusFeedAtHunger` here)
  if (hunger <= feedAt) {
    const fed = takeFood(draft, owner, row.foodItemId)
    if (fed !== null) {
      owner = fed
      intimacy = feedHomunculusIntimacy(intimacy, hunger)
      // ref: src/map/homunculus.cpp:907-909
      hunger = Math.min(hunger + 10, 100)
      stopped = null
    } else {
      stopped = stopUpkeep(run, stopped, 'noFood', characterId, 'homunculus', t)
    }
  }
  // ref: src/map/homunculus.cpp:959-965
  if (hunger < 0) {
    hunger = 0
    intimacy = decreaseIntimacy(intimacy, 100)
  }
  // ref: src/map/homunculus.cpp:969-971
  put({ ...h, hunger, intimacy, nextHungerAtMs: t + hungerDelayAfter(hunger, row), upkeepStopped: stopped })
}

// Commands

type Of<K extends CompanionCommand['kind']> = Extract<CompanionCommand, { kind: K }>

export function createHomunculus(state: GameState, data: GameData, command: Of<'createHomunculus'>): CommandResult {
  const character = characterOf(state, command.characterId)
  if (character === undefined) return unknownCharacter(state, command.characterId)
  if (!canCreateHomunculus(character)) {
    return ruleRefusal(state, { kind: 'cannotCreateHomunculus', message: 'Only an Alchemist or Creator with Bioethics and Call Homunculus can make a homunculus.' })
  }
  // ref: src/map/skill.cpp:8701-8705 (Call Homunculus fails while one is out)
  if (homunculusOf(character) !== null) return ruleRefusal(state, { kind: 'hasHomunculus', message: `${character.name} already has a homunculus.` })
  const have = state.account.storage.stacks[EMBRYO_ITEM_ID] ?? 0
  if (have < 1) return refuse(state, { kind: 'notEnoughInStorage', itemId: EMBRYO_ITEM_ID, have, message: 'The storage has no Embryo.' })
  const kinds = data.homunculus.kinds
  if (kinds.length === 0) return ruleRefusal(state, { kind: 'cannotCreateHomunculus', message: 'The data has no homunculus.' })

  const rng = createRng(state.rngState)
  // ref: src/map/homunculus.cpp:1119 (`HM_CLASS_BASE + rnd_value(0, 7)`: one of the 8 kinds, in the data's order)
  const row = kinds[rng.int(0, kinds.length - 1)] as HomunculusRow
  const draft = openDraft(state)
  changeStack(draft, EMBRYO_ITEM_ID, -1)
  putCharacter(draft, { ...character, homunculus: newHomunculus(row, state.clockMs) })
  draft.state.rngState = rng.state()
  return { state: draft.state, error: null }
}

export function evolveHomunculus(state: GameState, data: GameData, command: Of<'evolveHomunculus'>): CommandResult {
  const character = characterOf(state, command.characterId)
  if (character === undefined) return unknownCharacter(state, command.characterId)
  const h = homunculusOf(character)
  if (h === null) return ruleRefusal(state, { kind: 'noHomunculus', message: `${character.name} has no homunculus.` })
  // ref: src/map/script.cpp:12707 (`hom_is_active`)
  if (!h.alive) return ruleRefusal(state, { kind: 'homunculusDead', message: `${h.name} is dead.` })
  const row = homunculusRow(data, h.kind)
  // ref: src/map/homunculus.cpp:600-603 (no evolution class, or already evolved)
  if (h.evolved || row === undefined) return ruleRefusal(state, { kind: 'alreadyEvolved', message: `${h.name} cannot evolve further.` })
  // ref: src/map/script.cpp:12709. The reference uses the stone up even when intimacy is too low; it is kept here.
  if (h.intimacy < EVOLUTION_INTIMACY) {
    return ruleRefusal(state, { kind: 'intimacyTooLow', message: `${h.name} needs intimacy 911.00 to evolve; it has ${(h.intimacy / 100).toFixed(2)}.` })
  }
  const have = state.account.storage.stacks[STONE_OF_SAGE_ITEM_ID] ?? 0
  if (have < 1) return refuse(state, { kind: 'notEnoughInStorage', itemId: STONE_OF_SAGE_ITEM_ID, have, message: 'The storage has no Stone of Sage.' })

  const rng = createRng(state.rngState)
  const roll: Record<string, number> = {}
  // ref: src/map/homunculus.cpp:619-626 (`rnd_value(emin, emax)`, stats times 10, in this order)
  for (const stat of EVOLUTION_ORDER) roll[stat] = rng.int(row.stats[stat].evolutionMin, row.stats[stat].evolutionMax)
  const r = (stat: 'hp' | 'sp' | Stat): number => roll[stat] ?? 0
  const evolved: Homunculus = {
    ...withHomunculusUnlocks(h, data),
    evolved: true,
    maxHp: h.maxHp + r('hp'),
    maxSp: h.maxSp + r('sp'),
    stats: {
      str: h.stats.str + 10 * r('str'),
      agi: h.stats.agi + 10 * r('agi'),
      vit: h.stats.vit + 10 * r('vit'),
      int: h.stats.int + 10 * r('int'),
      dex: h.stats.dex + 10 * r('dex'),
      luk: h.stats.luk + 10 * r('luk')
    },
    // ref: src/map/homunculus.cpp:627, conf/battle/homunc.conf `homunculus_evo_intimacy_reset: 1000`
    intimacy: EVOLUTION_INTIMACY_RESET
  }
  const draft = openDraft(state)
  changeStack(draft, STONE_OF_SAGE_ITEM_ID, -1)
  putCharacter(draft, { ...character, homunculus: withHomunculusUnlocks(evolved, data) })
  draft.state.rngState = rng.state()
  return { state: draft.state, error: null }
}
