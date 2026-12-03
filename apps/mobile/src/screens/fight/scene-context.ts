import { computeDerived, type Character, type GameData, type GameState } from '@ro-idle/game-core'
import { actionForWeapon } from '../../render/action-map.ts'
import { bodySheetOf } from './sheets.ts'
import type { SceneContext } from './scene-model.ts'

/** A character's swing and the attack action its weapon calls for. */
interface Swing {
  interval: number
  ranged: boolean
  ms: number
  group: string
}

/** Worked out once per character object: the engine hands back the same object until the character changes. */
const swings = new WeakMap<Character, Swing>()

function swingOf(character: Character, state: GameState, data: GameData): Swing {
  const known = swings.get(character)
  if (known !== undefined) return known
  const derived = computeDerived(character, state, data)
  const body = bodySheetOf(character.job, character.gender)
  const made = { ms: derived.attackMotionMs, interval: derived.attackDelayMs, ranged: derived.attackRangeCells > 3, group: body === null ? 'attack2' : actionForWeapon(body.json, derived.weaponType) }
  swings.set(character, made)
  return made
}

/** The numbers the scene model asks for, read from the game data and the state as it is when asked. */
export function makeSceneContext(data: GameData, readState: () => GameState): SceneContext {
  const swing = (id: string): Swing => {
    const state = readState()
    const character = state.characters[id]
    return character === undefined ? { ms: 500, interval: 1000, group: 'attack2', ranged: false } : swingOf(character, state, data)
  }
  return {
    mobHp: (mobId) => data.mob(mobId)?.hp ?? 1,
    mobAttackMs: (mobId) => data.mob(mobId)?.attackMotion ?? 500,
    mobHurtMs: (mobId) => Math.min(500, Math.max(200, data.mob(mobId)?.damageMotion ?? 300)),
    swingMs: (id) => swing(id).ms,
    attackGroup: (id) => swing(id).group,
    staysAtRange: (id) => swing(id).ranged,
    attackIntervalMs: (id) => swing(id).interval
  }
}
