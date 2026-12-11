import type { GameData, GameState, Party } from '@ro-idle/game-core'
import { jobChangeRows } from '@ro-idle/game-core'
import { checklist } from '../character/job-change-view.ts'

const TRAINING_MAP = /^new_1-[1-4]$/
const TRAINING_MAPS = ['new_1-1', 'new_1-2', 'new_1-3', 'new_1-4']

/** True when the party stands on a training ground map (one it travels from counts only through its `location`) and `map` is not one. */
export function leavesTrainingGround(party: Party, map: string): boolean {
  return TRAINING_MAP.test(party.location) && !TRAINING_MAP.test(map)
}

/** Whether any monster on a training map drops the item. */
function dropsOnTraining(data: GameData, itemId: number): boolean {
  return TRAINING_MAPS.some((map) => data.spawnsOn(map).some((spawn) => data.mob(spawn.mobId)?.drops.some((drop) => drop.itemId === itemId && drop.rate > 0)))
}

/** The warning before leaving: no way back, and which job hand-in items of the members still drop on the training maps. */
export function trainingWarning(state: GameState, data: GameData, party: Party): string {
  const base = 'You cannot come back to the training ground.'
  const sentences: string[] = []
  for (const id of party.members) {
    const character = state.characters[id]
    const goal = character?.jobGoal ?? null
    if (character === undefined || goal === null) continue
    const offer = jobChangeRows(character, data, state).find((candidate) => candidate.row.toJob === goal)
    if (offer === undefined) continue
    const items = checklist(character, offer, data, state)
      .filter((row) => row.itemId !== undefined && !row.ok && dropsOnTraining(data, row.itemId))
      .map((row) => `${Number(row.need) - Number(row.have)} ${row.label}`)
    if (items.length > 0) sentences.push(`${data.job(goal)?.displayName ?? goal} needs ${items.join(' and ')} — they drop here.`)
  }
  return sentences.length === 0 ? base : `${base} ${sentences.join(' ')}`
}
