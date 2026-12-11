import { advance, applyCommand, createNewGame, parseSave, serializeSave, textChecksum, type Command, type GameData, type GameState } from '@ro-idle/game-core'
import { importSave } from './export-import.ts'
import { createSaveFile } from './save-file.ts'
import type { SaveStorage } from './save-storage.ts'

/**
 * Length and checksum of the proof state's save text on Node on the development PC. The phone and the browser
 * must give the very same text. Like the engine's self-test, any change to the rules or to the shape of the
 * state changes it: the Node test prints the new values to put here.
 */
export const SAVE_PROOF_EXPECTED = { length: 36988, checksum: 1650120439 }

/** The largest game the design allows for: every character slot filled (design: up to 30). */
const PROOF_CHARACTERS = 30
const PROOF_PIECES = 5_000
const PROOF_MAP = 'prt_fild08'
/** Item 1201 is the Knife: equipment, so each one is a piece of its own in the save. */
const PROOF_ITEM = 1201

/**
 * The state the proof saves: 30 characters, the first with a name outside ASCII, all farming; 5,000 pieces of
 * equipment in the storage beside their starter kits; and the first party in the middle of a fight.
 */
export function saveProofState(data: GameData): GameState {
  const fresh = createNewGame(7)
  let state: GameState = { ...fresh, account: { ...fresh.account, slots: PROOF_CHARACTERS } }
  const play = (command: Command): void => {
    const result = applyCommand(state, data, command)
    if (result.error !== null) throw new Error(`save proof setup: ${command.kind} was refused: ${result.error.message}`)
    state = result.state
  }
  play({ kind: 'setDebug', on: true })
  for (let n = 1; n <= PROOF_CHARACTERS; n++) {
    // This is an existing maximum-size roster fixture, not a progression test. Temporarily qualify its first
    // character for creation, then restore it exactly, preserving the save proof and checksum pins.
    const first = state.characters.c1
    if (first !== undefined) state = { ...state, characters: { ...state.characters, c1: { ...first, baseLevel: 30 } } }
    play({ kind: 'createCharacter', name: n === 1 ? 'Tên có dấu ✓' : `Novice ${n}`, gender: n % 2 === 0 ? 'Female' : 'Male', hair: { style: n, color: n % 9 } })
    if (first !== undefined) state = { ...state, characters: { ...state.characters, c1: first } }
    play({ kind: 'setPartyMap', partyId: `p${n}`, map: PROOF_MAP })
  }
  play({ kind: 'debugGiveItem', itemId: PROOF_ITEM, amount: PROOF_PIECES, refine: 4 })
  for (let second = 0; state.parties.p1?.encounter == null; second++) {
    if (second > 1_800) throw new Error('save proof setup: no fight began within half a game hour')
    state = advance(state, data, 1_000, undefined, { collectEvents: false }).state
  }
  return state
}

export interface SaveProofReport {
  /** Length and checksum of the save text made here. */
  length: number
  checksum: number
  /** True when the text is the very one the development PC made. */
  same: boolean
  /** True when the text, read back, gives the state it was made from, field by field. */
  roundTrip: boolean
  /** True when the text cut at half is refused as damaged. */
  cutRefused: boolean
  /** Real milliseconds: turning the state into text, reading the text back, and one whole save to the device. */
  serializeMs: number
  parseMs: number
  saveMs: number
}

/** The files of the proof, kept apart from the real save by their names. */
function proofStorage(storage: SaveStorage): SaveStorage {
  const named = (name: string): string => `proof-${name}`
  return {
    read: (name) => storage.read(named(name)),
    write: (name, text) => storage.write(named(name), text),
    move: (from, to) => storage.move(named(from), named(to)),
    remove: (name) => storage.remove(named(name))
  }
}

/**
 * Proof that the save works on whatever runs the app, and how long it takes there: the largest plausible game
 * is turned into text, read back and compared, cut in half and refused, and saved to the device's storage the
 * way the automatic save does it (under other file names, removed afterwards).
 */
export async function runSaveProof(data: GameData, nowMs: () => number, storage: SaveStorage): Promise<SaveProofReport> {
  const state = saveProofState(data)

  let startedAt = nowMs()
  const text = serializeSave(state)
  const serializeMs = nowMs() - startedAt

  startedAt = nowMs()
  const parsed = parseSave(text, undefined, data)
  const parseMs = nowMs() - startedAt
  const cut = importSave(text.slice(0, Math.floor(text.length / 2)))

  // The second save is the one timed: it also moves the save before it on, as every save but the first does.
  const proof = proofStorage(storage)
  const file = createSaveFile(proof, 'proof')
  await file.write(state, 0)
  startedAt = nowMs()
  await file.write(state, 1)
  const saveMs = nowMs() - startedAt
  for (const name of ['current', 'current.tmp', 'previous']) await proof.remove(name)

  const length = text.length
  const checksum = textChecksum(text)
  return {
    length,
    checksum,
    same: length === SAVE_PROOF_EXPECTED.length && checksum === SAVE_PROOF_EXPECTED.checksum,
    roundTrip: 'state' in parsed && JSON.stringify(parsed.state) === JSON.stringify(state),
    cutRefused: !cut.ok && cut.reason === 'damaged',
    serializeMs,
    parseMs,
    saveMs
  }
}
