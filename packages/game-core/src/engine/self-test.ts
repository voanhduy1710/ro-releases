import type { Stat } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import { serializeSave } from '../save/serialize.ts'
import type { GameState } from '../state/types.ts'
import { advance } from './advance.ts'
import type { Command } from './command-types.ts'
import { applyCommand } from './commands.ts'
import { createNewGame } from './new-game.ts'

/** Game time the self-test plays: one hour. */
export const SELF_TEST_MS = 3_600_000

/**
 * What `selfTest` gives on Node on the development PC. The phone and the exe must give the very same text
 * (contract A2), so their self-test screen compares against this. Any change to the rules or to the shape of the
 * state changes it: the Node test prints the new values to put here.
 */
export const SELF_TEST_EXPECTED = { length: 964, checksum: 1415676740 }

/** Stats bought with the level's points, so that the hour holds some sixty fights, won and lost. */
const SELF_TEST_STATS: [Stat, number][] = [['str', 30], ['vit', 20], ['dex', 15]]

/** The state the self-test plays from: a level 30 Swordman with a Blade, sent from Prontera to `pay_dun00`. */
export function selfTestStart(data: GameData): GameState {
  const blade = data.itemByName('Blade')
  if (blade === undefined) throw new Error('self-test setup: the data has no Blade')
  let state = createNewGame(1)
  const play = (command: Command): void => {
    const result = applyCommand(state, data, command)
    if (result.error !== null) throw new Error(`self-test setup: ${command.kind} was refused: ${result.error.message}`)
    state = result.state
  }
  play({ kind: 'setDebug', on: true })
  play({ kind: 'createCharacter', name: 'Selftest', gender: 'Male', hair: { style: 1, color: 1 } })
  play({ kind: 'debugSetLevel', characterId: 'c1', baseLevel: 30, jobLevel: 20, job: 'Swordman' })
  for (const [stat, value] of SELF_TEST_STATS) {
    for (let at = 1; at < value; at++) play({ kind: 'raiseStat', characterId: 'c1', stat })
  }
  play({ kind: 'debugGiveItem', itemId: blade.id })
  const pieceId = Object.values(state.account.storage.pieces).find((piece) => piece.itemId === blade.id)?.id
  if (pieceId === undefined) throw new Error('self-test setup: the Blade was not stored')
  play({ kind: 'equip', characterId: 'c1', pieceId })
  play({ kind: 'setPartyMap', partyId: 'p1', map: 'pay_dun00' })
  return state
}

/**
 * Plays a fixed hour of the game and returns the save text of where it ended. The text depends on every rule
 * that ran (rolls, damage, exp, drops, trips), so two machines that give the same text worked the game out the
 * same way. It needs no clock and no files: it runs on Node, in the browser and on the phone alike.
 */
export function selfTest(data: GameData): string {
  return serializeSave(advance(selfTestStart(data), data, SELF_TEST_MS, undefined, { collectEvents: false }).state)
}

/** A 32-bit checksum of a text (FNV-1a over its character codes), to compare two long texts by one number. */
export function textChecksum(text: string): number {
  let hash = 0x811c9dc5
  for (let at = 0; at < text.length; at++) hash = Math.imul(hash ^ text.charCodeAt(at), 0x01000193)
  return hash >>> 0
}
