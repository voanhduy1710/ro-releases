import { parseSave, type GameState, type SaveError } from '@ro-idle/game-core'
import { getGameData } from '../data/game-data.ts'
import { readEnvelope } from './envelope.ts'

/** Why a text could not be imported: it is no save at all, a save that is cut or damaged, or one from a newer game. */
export type ImportFailure = 'notASave' | 'damaged' | 'newerVersion'

export type ImportResult =
  | { ok: true; state: GameState }
  /** `message` is for the screen; `detail` (what exactly was wrong) is for the log. */
  | { ok: false; reason: ImportFailure; message: string; detail: string }

/** Every save text starts like this: the first bytes of gzip, in base64. */
const SAVE_START = 'H4sI'
/** What `parseSave` ignores too: white space and the invisible characters chat apps add. */
const PADDING = /[\s​-‍⁠﻿]+/g

const NOT_A_SAVE = `This is not a save text. A save text starts with "${SAVE_START}". Copy the whole exported text and paste it again.`
const NEWER = 'This save was made by a newer version of the game. Update the game, then import it again.'

/** What the player is told for each way the rules library refuses a text that does start like a save. */
const DAMAGED: Record<Exclude<SaveError, 'newerVersion'>, string> = {
  notBase64: 'The save text is incomplete: a part is missing, or it was changed when it was copied. Copy the whole text again.',
  notGzip: 'The save text is cut short or damaged. Copy the whole text again.',
  notJson: 'The save text is whole, but it does not hold a game. It cannot be loaded.',
  invalid: 'The save text is whole, but the game in it is not one this version can read. It cannot be loaded.'
}

/**
 * Checks a pasted text completely and gives back the game in it. Nothing is changed here: the caller swaps the
 * game in only on `ok`. White space and line breaks in or around the text do not matter. The text may also be
 * a whole save file (the envelope), as copied from a start that could not load it.
 */
export function importSave(text: string): ImportResult {
  const cleaned = typeof text === 'string' ? text.replace(PADDING, '') : ''
  if (cleaned.startsWith('{')) return importFile(text)

  const parsed = parseSave(cleaned, undefined, getGameData())
  if ('state' in parsed) return { ok: true, state: parsed.state }
  if (parsed.error === 'newerVersion') return { ok: false, reason: 'newerVersion', message: NEWER, detail: parsed.detail }
  // The error's name is not enough to tell a cut paste from plain wrong text (both can be `notBase64`); the start is.
  if (!cleaned.startsWith(SAVE_START)) return { ok: false, reason: 'notASave', message: NOT_A_SAVE, detail: `${parsed.error}: ${parsed.detail}` }
  return { ok: false, reason: 'damaged', message: DAMAGED[parsed.error], detail: `${parsed.error}: ${parsed.detail}` }
}

/** A whole save file pasted as text: its envelope is checked, then the save inside goes the ordinary way. */
function importFile(text: string): ImportResult {
  const opened = readEnvelope(text.trim())
  if ('envelope' in opened) return importSave(opened.envelope.save)
  if (opened.problem === 'newer') return { ok: false, reason: 'newerVersion', message: NEWER, detail: opened.detail }
  // Only a text that names the fields of a save file is a damaged one; any other JSON is simply not a save.
  return text.includes('"savedAtWallMs"')
    ? { ok: false, reason: 'damaged', message: DAMAGED.notGzip, detail: opened.detail }
    : { ok: false, reason: 'notASave', message: NOT_A_SAVE, detail: opened.detail }
}
