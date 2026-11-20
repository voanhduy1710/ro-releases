import { advance, computeDerived } from '@ro-idle/game-core'
import type { GameData } from '@ro-idle/game-core'
import { buildCharacter, CHARACTER_ID } from './build-character.ts'
import type { SimOptions } from './options.ts'
import { summarize } from './report.ts'
import type { ReportNumbers } from './report.ts'

const HOUR_MS = 3_600_000

/**
 * Builds the character, plays the hours with `advance`, and reads the result from the events and from the state
 * before and after. `nowMs` is the caller's clock; only the calculation itself is timed, not the building.
 */
export function simulate(data: GameData, options: SimOptions, nowMs: () => number): { numbers: ReportNumbers; calcMs: number } {
  const before = buildCharacter(data, options)
  const start = before.characters[CHARACTER_ID]
  if (start === undefined) throw new Error('the built game has no character')

  const startedAt = nowMs()
  const { state: after, events } = advance(before, data, options.hours * HOUR_MS)
  const calcMs = nowMs() - startedAt

  const end = after.characters[CHARACTER_ID]
  if (end === undefined) throw new Error('the character vanished during the run')
  const d = computeDerived(end, after, data)
  const baseTable = data.expTable(end.job, 'base')
  const needed = baseTable?.exp[end.baseLevel - 1]
  const numbers = summarize({
    data,
    map: options.map,
    hours: options.hours,
    events,
    characterId: CHARACTER_ID,
    derived: { maxHp: d.maxHp, baseAtk: d.baseAtk, weaponAtk: d.weaponAtk, hit: d.hit, flee: d.flee, aspd: d.aspd, def: d.def, def2: d.def2 },
    baseLevelsGained: end.baseLevel - start.baseLevel,
    jobLevelsGained: end.jobLevel - start.jobLevel,
    baseExpMissing: needed === undefined ? null : Math.max(0, needed - end.baseExp),
    carried: end.carried
  })
  return { numbers, calcMs }
}
