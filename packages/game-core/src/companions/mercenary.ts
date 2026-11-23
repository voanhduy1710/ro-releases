import type { Mercenary as MercenaryRow } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import { characterOf, invalid, isWhole, refuse, ruleRefusal, unknownCharacter } from '../engine/command-kit.ts'
import type { CommandResult } from '../engine/command-types.ts'
import { openDraft, putCharacter, takeZeny } from '../engine/draft.ts'
import type { Draft } from '../engine/draft.ts'
import type { Character, GameState } from '../state/types.ts'
import type { CompanionCommand } from './command-types.ts'
import type { MercenaryLeftEvent } from './events.ts'
import { loyaltyOf, mercenaryOf, mercenaryOrderOf } from './fields.ts'
import { MERCENARY_TYPES } from './types.ts'
import type { Mercenary, MercenaryLoyalty, MercenaryOrder, MercenaryType, UpkeepStopReason } from './types.ts'
import { dueTime, stopUpkeep } from './upkeep-kit.ts'
import type { UpkeepActor, UpkeepRun } from './upkeep-kit.ts'

/**
 * Mercenary contracts (stage 6 Task 6), from the hiring NPC (npc/other/mercenary_rent.txt) and the scrolls it sells
 * (db/pre-re/item_db_usable.yml). Only the account side is built: hiring, renewing, loyalty. Mercenaries as
 * fighters need the companion combatant, which is not built yet.
 */

/** A contract lasts 30 minutes (`mercenary_create <id>,1800000`, db/pre-re/item_db_usable.yml:4013 and every scroll). */
export const MERCENARY_CONTRACT_MS = 1_800_000
/** Loyalty stays inside 0 to 32,767 (`cap_value(*faith, 0, SHRT_MAX)`, mercenary.cpp:169). */
const LOYALTY_MAX = 32_767
/** Highest grade. Grades 1 to 9 are hired in the NPC's first menu, grade 10 in its own (mercenary_rent.txt:37, 45). */
export const MAX_GRADE = 10

/** What a grade asks: base level, zeny fee, loyalty with the guild, and loyalty paid. */
export type GradeRule = { baseLevel: number; zeny: number; loyalty: number; loyaltyCost: number }

export function gradeRule(grade: number): GradeRule {
  if (grade >= MAX_GRADE) {
    // ref: npc/other/mercenary_rent.txt:155-156 (no zeny fee), 183 (500 loyalty), 192 (base level 90),
    // 207 (`mercenary_set_faith …,-400`: the hire costs 400 loyalty)
    return { baseLevel: 90, zeny: 0, loyalty: 500, loyaltyCost: 400 }
  }
  // ref: npc/other/mercenary_rent.txt:48-49. Line 49 means to cap the level at 90 but tests `.@val`, a variable never
  // set, so the reference asks 95 for grade 9; the cap is applied here as the script intends (stage 6 plan).
  const baseLevel = Math.min(5 + grade * 10, 90)
  // ref: npc/other/mercenary_rent.txt:50, 101 (`Zeny = Zeny - (.@ZenyCost * 1000)`)
  const zeny = 7 * grade * 1000
  // ref: npc/other/mercenary_rent.txt:51-52 (`setarray .@FaithCost[7], 50,100,300;` indexed by grade: 7, 8, 9)
  const loyalty = grade === 7 ? 50 : grade === 8 ? 100 : grade === 9 ? 300 : 0
  return { baseLevel, zeny, loyalty, loyaltyCost: 0 }
}

const AEGIS_PREFIX: Record<MercenaryType, string> = { Archer: 'MER_ARCHER', Lancer: 'MER_LANCER', Swordman: 'MER_SWORDMAN' }

/**
 * The data row a scroll of `type` and `grade` calls: `MER_ARCHER01` … `MER_ARCHER10` (6017-6026, Bow scrolls
 * item_db_usable.yml:4013-4157), `MER_SWORDMAN01` … (6037-6046, :4173-4317), `MER_LANCER01` … (6027-6036, :4333-4477).
 */
export function mercenaryRow(data: GameData, type: MercenaryType, grade: number): MercenaryRow | undefined {
  return data.mercenaryByName(`${AEGIS_PREFIX[type]}${String(grade).padStart(2, '0')}`)
}

/** The guild a mercenary row belongs to, from its internal name; null for the special mercenaries. */
export function mercenaryTypeOf(data: GameData, mercId: number): MercenaryType | null {
  const name = data.mercenary(mercId)?.aegisName ?? ''
  for (const type of MERCENARY_TYPES) if (name.startsWith(AEGIS_PREFIX[type])) return type
  return null
}

function withLoyalty(character: Character, type: MercenaryType, change: number): MercenaryLoyalty {
  const loyalty = { ...loyaltyOf(character) }
  loyalty[type] = Math.min(Math.max(loyalty[type] + change, 0), LOYALTY_MAX)
  return loyalty
}

/** What stops the character hiring the grade now, in the NPC's order (loyalty, base level, zeny); null when nothing. */
function hireProblem(
  character: Character,
  zeny: number,
  type: MercenaryType,
  grade: number
): { reason: UpkeepStopReason; need: number; have: number } | null {
  const rule = gradeRule(grade)
  const loyalty = loyaltyOf(character)[type]
  // ref: npc/other/mercenary_rent.txt:69 (grades 7-9), 183 (grade 10)
  if (rule.loyalty > 0 && loyalty < rule.loyalty) return { reason: 'loyaltyTooLow', need: rule.loyalty, have: loyalty }
  // ref: npc/other/mercenary_rent.txt:78, 192
  if (character.baseLevel < rule.baseLevel) return { reason: 'baseLevelTooLow', need: rule.baseLevel, have: character.baseLevel }
  // ref: npc/other/mercenary_rent.txt:86
  if (zeny < rule.zeny) return { reason: 'noZeny', need: rule.zeny, have: zeny }
  return null
}

/** Pays for the grade and puts a fresh mercenary under contract from `atMs`; HP and SP start full from the data. */
function hire(draft: Draft, character: Character, row: MercenaryRow, order: MercenaryOrder, atMs: number, run: UpkeepRun | null): Character {
  const rule = gradeRule(order.grade)
  if (rule.zeny > 0) takeZeny(draft, rule.zeny)
  const mercenary: Mercenary = { mercId: row.id, hp: row.hp, sp: row.sp, contractEndsAtMs: atMs + MERCENARY_CONTRACT_MS, kills: 0 }
  run?.events?.push({
    kind: 'mercenaryHired',
    atMs,
    characterId: character.id,
    mercId: row.id,
    contractEndsAtMs: mercenary.contractEndsAtMs,
    fee: rule.zeny,
    loyaltyCost: rule.loyaltyCost
  })
  return {
    ...character,
    mercenary,
    mercenaryOrder: { ...order, retryAtMs: null, upkeepStopped: null },
    mercenaryLoyalty: withLoyalty(character, order.type, -rule.loyaltyCost)
  }
}

/**
 * The contract of the character's mercenary, for `upkeep`. At the end of a contract the mercenary leaves and
 * loyalty with its guild rises by 1 (`mercenary_delete(md, 0)`, mercenary.cpp:281, 308-310); with `autoRenew` the
 * same grade is hired again at that moment (`tuning.mercenaryRenewAnywhere`), by the engine: the owner's HP is not
 * read. A renewal that cannot be made (no zeny, the level or loyalty short) keeps the order and is tried again
 * `MERCENARY_CONTRACT_MS` later, and so on: every retry falls on the failure time plus a whole number of contract
 * lengths, in the state, so it does not depend on how time is sliced.
 */
export function mercenaryActor(characterId: string): UpkeepActor {
  return {
    dueAt: (run) => {
      const character = run.draft.state.characters[characterId]
      return character === undefined ? Infinity : mercenaryExchangeAt(character)
    },
    step: (run, t) => contractTick(run, characterId, t)
  }
}

/** The game time of the character's next contract end or renewal try; every one is a step of its own (zeny, events). */
export function mercenaryExchangeAt(character: Character): number {
  const mercenary = mercenaryOf(character)
  if (mercenary !== null) return dueTime(mercenary.contractEndsAtMs)
  const order = mercenaryOrderOf(character)
  return order !== null && order.autoRenew ? dueTime(order.retryAtMs) : Infinity
}

function contractTick(run: UpkeepRun, characterId: string, t: number): void {
  const draft = run.draft
  let character = draft.state.characters[characterId]
  if (character === undefined) return
  const mercenary = mercenaryOf(character)
  let order = mercenaryOrderOf(character)
  if (mercenary !== null) {
    const type = mercenaryTypeOf(run.data, mercenary.mercId)
    // ref: src/map/mercenary.cpp:308-310 (+1 loyalty when the contract ends; the mercenary is alive to see it)
    const loyalty = type !== null && mercenary.hp > 0 ? withLoyalty(character, type, 1) : loyaltyOf(character)
    run.events?.push({ kind: 'mercenaryLeft', atMs: t, characterId, mercId: mercenary.mercId, reason: 'contractEnded' })
    character = { ...character, mercenary: null, mercenaryLoyalty: { ...loyalty } }
    if (order === null || !order.autoRenew) {
      putCharacter(draft, { ...character, mercenaryOrder: null })
      return
    }
  }
  if (order === null || !order.autoRenew) return
  const row = mercenaryRow(run.data, order.type, order.grade)
  if (row === undefined) {
    // An order naming a grade the data lacks can never be met; it is dropped.
    putCharacter(draft, { ...character, mercenaryOrder: null })
    return
  }
  const problem = hireProblem(character, draft.state.account.zeny, order.type, order.grade)
  if (problem === null) {
    putCharacter(draft, hire(draft, character, row, order, t, run))
    return
  }
  order = {
    ...order,
    retryAtMs: t + MERCENARY_CONTRACT_MS,
    upkeepStopped: stopUpkeep(run, order.upkeepStopped, problem.reason, characterId, 'mercenary', t)
  }
  putCharacter(draft, { ...character, mercenaryOrder: order })
}

/**
 * The mercenary died: loyalty with its guild falls by 1 (`mercenary_delete(md, 1)`, mercenary.cpp:445, 313-315) and
 * it leaves. With `autoRenew` a new one is tried at the next upkeep (the plan's "next fight start", which needs the
 * fights). Not wired yet: mercenaries do not fight before the companion combatant is built.
 */
export function onMercenaryDied(draft: Draft, data: GameData, characterId: string): MercenaryLeftEvent | null {
  const character = draft.state.characters[characterId]
  const mercenary = character === undefined ? null : mercenaryOf(character)
  if (character === undefined || mercenary === null) return null
  const type = mercenaryTypeOf(data, mercenary.mercId)
  const order = mercenaryOrderOf(character)
  putCharacter(draft, {
    ...character,
    mercenary: null,
    mercenaryLoyalty: type === null ? { ...loyaltyOf(character) } : withLoyalty(character, type, -1),
    mercenaryOrder: order !== null && order.autoRenew ? { ...order, retryAtMs: draft.state.clockMs } : null
  })
  return { kind: 'mercenaryLeft', atMs: draft.state.clockMs, characterId, mercId: mercenary.mercId, reason: 'died' }
}

// Commands

type Of<K extends CompanionCommand['kind']> = Extract<CompanionCommand, { kind: K }>

export function hireMercenary(state: GameState, data: GameData, command: Of<'hireMercenary'>): CommandResult {
  const character = characterOf(state, command.characterId)
  if (character === undefined) return unknownCharacter(state, command.characterId)
  if (!MERCENARY_TYPES.includes(command.type)) return invalid(state, 'type', 'The type is Archer, Lancer or Swordman.')
  if (!isWhole(command.grade, 1, MAX_GRADE)) return invalid(state, 'grade', `The grade is 1 to ${MAX_GRADE}.`)
  if (typeof command.autoRenew !== 'boolean') return invalid(state, 'autoRenew', 'autoRenew is true or false.')
  if (mercenaryOf(character) !== null) return ruleRefusal(state, { kind: 'hasMercenary', message: `${character.name} already has a mercenary.` })
  const row = mercenaryRow(data, command.type, command.grade)
  if (row === undefined) return invalid(state, 'grade', `There is no grade ${command.grade} ${command.type} in the data.`)

  // The hire itself is made by the character at the guild's NPC, so it must be alive (renewals are the engine's).
  if (character.hp <= 0) return ruleRefusal(state, { kind: 'ownerDead', message: `${character.name} is dead.` })
  const problem = hireProblem(character, state.account.zeny, command.type, command.grade)
  if (problem !== null) {
    switch (problem.reason) {
      case 'loyaltyTooLow':
        return refuse(state, {
          kind: 'loyaltyTooLow',
          need: problem.need,
          have: problem.have,
          message: `Grade ${command.grade} needs ${problem.need} loyalty with the ${command.type} guild; ${character.name} has ${problem.have}.`
        })
      case 'baseLevelTooLow':
        return refuse(state, {
          kind: 'baseLevelTooLow',
          need: problem.need,
          have: problem.have,
          message: `Grade ${command.grade} needs base level ${problem.need}; ${character.name} is ${problem.have}.`
        })
      default:
        return refuse(state, {
          kind: 'notEnoughZeny',
          need: problem.need,
          have: problem.have,
          message: `Grade ${command.grade} costs ${problem.need} zeny; the purse holds ${problem.have}.`
        })
    }
  }
  const draft = openDraft(state)
  const order: MercenaryOrder = { type: command.type, grade: command.grade, autoRenew: command.autoRenew, retryAtMs: null, upkeepStopped: null }
  const events: MercenaryHiredEventList = []
  putCharacter(draft, hire(draft, character, row, order, state.clockMs, { draft, data, toMs: state.clockMs, events }))
  return { state: draft.state, error: null, events }
}

type MercenaryHiredEventList = NonNullable<UpkeepRun['events']>

export function dismissMercenary(state: GameState, command: Of<'dismissMercenary'>): CommandResult {
  const character = characterOf(state, command.characterId)
  if (character === undefined) return unknownCharacter(state, command.characterId)
  const mercenary = mercenaryOf(character)
  if (mercenary === null && mercenaryOrderOf(character) === null) {
    return ruleRefusal(state, { kind: 'noMercenary', message: `${character.name} has no mercenary.` })
  }
  const draft = openDraft(state)
  // ref: src/map/clif.cpp:18371 (`mercenary_delete(sd->md, 2)`: sent away, no loyalty change)
  putCharacter(draft, { ...character, mercenary: null, mercenaryOrder: null })
  const events =
    mercenary === null
      ? []
      : [{ kind: 'mercenaryLeft' as const, atMs: state.clockMs, characterId: character.id, mercId: mercenary.mercId, reason: 'dismissed' as const }]
  return { state: draft.state, error: null, events }
}
