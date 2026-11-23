import { CURRENT_SAVE_VERSION, textChecksum } from '@ro-idle/game-core'

/** The envelope format this build writes and the newest it reads. */
export const ENVELOPE_FORMAT = 1

/**
 * What a save file holds: the save text and what is needed to judge the file before unpacking it. Written as
 * one line of JSON.
 */
export type SaveEnvelope = {
  format: 1
  /** The wall clock when the game was saved: on the next start, the time since then is time away. */
  savedAtWallMs: number
  /** The app that wrote it, for the log and for the player's eyes. */
  appVersion: string
  /** The save version of `save`, so a save from a newer game is recognised without unpacking it. */
  saveVersion: number
  /** Checksum of every other field (see `checksumOf`): a file cut short or changed on disk does not match. */
  checksum: number
  /** The game itself, as `serializeSave` gives it. This is also the export text. */
  save: string
}

export type EnvelopeResult = { envelope: SaveEnvelope } | { problem: 'damaged' | 'newer'; detail: string }

/** The checksum of an envelope's fields: FNV-1a over all of them joined, so no field can change unnoticed. */
function checksumOf(savedAtWallMs: number, appVersion: string, saveVersion: number, save: string): number {
  return textChecksum(`${savedAtWallMs}|${appVersion}|${saveVersion}|${save}`)
}

/** The file text for a save made now. */
export function wrapSave(save: string, savedAtWallMs: number, appVersion: string): string {
  const envelope: SaveEnvelope = {
    format: ENVELOPE_FORMAT,
    savedAtWallMs,
    appVersion,
    saveVersion: CURRENT_SAVE_VERSION,
    checksum: checksumOf(savedAtWallMs, appVersion, CURRENT_SAVE_VERSION, save),
    save
  }
  return JSON.stringify(envelope)
}

/**
 * Reads a file's text back. Never throws. `newer` means a later version of the game wrote the file (a newer
 * envelope, or a newer save inside): it must be left alone. `damaged` means the file is not a whole, unchanged
 * envelope. An intact envelope is returned without unpacking the save inside.
 */
export function readEnvelope(text: string): EnvelopeResult {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return { problem: 'damaged', detail: 'the file is cut short or is not a save file' }
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { problem: 'damaged', detail: 'the file is not a save file' }
  const { format, savedAtWallMs, appVersion, saveVersion, checksum, save } = raw as Record<string, unknown>
  // A later format may keep its fields and checksum differently, so it is judged by the format number alone.
  if (typeof format === 'number' && Number.isInteger(format) && format > ENVELOPE_FORMAT) {
    return { problem: 'newer', detail: `the file has format ${format}; this build reads up to ${ENVELOPE_FORMAT}` }
  }
  if (
    format !== ENVELOPE_FORMAT ||
    typeof savedAtWallMs !== 'number' ||
    !Number.isFinite(savedAtWallMs) ||
    typeof appVersion !== 'string' ||
    typeof saveVersion !== 'number' ||
    typeof checksum !== 'number' ||
    typeof save !== 'string'
  ) {
    return { problem: 'damaged', detail: 'the file lacks a field of a save file' }
  }
  if (checksum !== checksumOf(savedAtWallMs, appVersion, saveVersion, save)) {
    return { problem: 'damaged', detail: 'the checksum does not match: the file was cut short or changed' }
  }
  if (saveVersion > CURRENT_SAVE_VERSION) {
    return { problem: 'newer', detail: `the save is version ${saveVersion} (app ${appVersion}); this build reads up to ${CURRENT_SAVE_VERSION}` }
  }
  return { envelope: { format: ENVELOPE_FORMAT, savedAtWallMs, appVersion, saveVersion, checksum, save } }
}
